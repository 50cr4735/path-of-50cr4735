//! Ses kodlarından 24 kHz kayda: kodlar -> dönüştürücü -> sekiz kat sıklaştırma -> süzgeçler -> ters Fourier.

use std::f32::consts::TAU;

use rayon::prelude::*;

use crate::Frame;
use crate::block::Stack;
use crate::math::{Matrix, Norm, Weights, add, dot, gelu};

/// Fourier penceresi ve pencereler arasındaki adım (örnek).
const WINDOW: usize = 960;
const HOP: usize = 240;
const BINS: usize = WINDOW / 2 + 1;
/// Bir kare kaç Fourier karesi olur.
const DENSE: usize = 8;
/// Dönüştürücünün iki yönde gördüğü kare sayısı.
const REACH: usize = 64;
/// Kodun dört basamağının büyüklükleri.
const DIGITS: [u16; 4] = [8, 8, 8, 4];

struct Filter {
    spread: Vec<f32>,
    shift: Vec<f32>,
    norm: Norm,
    up: Matrix,
    down: Matrix,
    scale: Vec<f32>,
}

pub struct Codec {
    levels: Vec<(Vec<f32>, Vec<f32>)>,
    inp: Matrix,
    stack: Stack,
    dense: Matrix,
    dense_bias: Vec<f32>,
    filters: Vec<Filter>,
    norm: Norm,
    head: Matrix,
    silence: Frame,
    window: Vec<f32>,
    /// Ters Fourier'nin satırları: her çıkış örneği için kosinüsler, ardından sinüsler.
    waves: Vec<f32>,
}

/// `[zaman, kanal]` düzenini `[kanal, zaman]` yapar.
fn flip(x: &[f32], cols: usize) -> Vec<f32> {
    let rows = x.len() / cols;
    (0..cols).flat_map(|col| (0..rows).map(move |row| x[row * cols + col])).collect()
}

impl Codec {
    pub fn new(weights: &Weights) -> Self {
        let filter = |i: usize| {
            let name = |part: &str| format!("decoder.convnext.{i}.{part}");
            Filter {
                spread: weights.list(&name("dw.weight")),
                shift: weights.list(&name("dw.bias")),
                norm: weights.norm(&name("norm")),
                up: weights.matrix(&name("up")),
                down: weights.matrix(&name("down")),
                scale: weights.list(&name("scale")),
            }
        };
        let level = |i: usize| {
            let name = |part: &str| format!("quantizer.out.{i}.{part}");
            (weights.list(&name("weight")), weights.list(&name("bias")))
        };
        let wave = |n: usize, k: usize, of: fn(f32) -> f32| {
            // Uçtaki iki bileşenin eşi yoktur, gerisi iki kez sayılır.
            let twice = if k == 0 || k == BINS - 1 { 1.0 } else { 2.0 };
            twice / WINDOW as f32 * of(TAU * ((n * k) % WINDOW) as f32 / WINDOW as f32)
        };
        let waves = (0..WINDOW)
            .flat_map(|n| {
                let cos = (0..BINS).map(move |k| wave(n, k, f32::cos));
                cos.chain((0..BINS).map(move |k| -wave(n, k, f32::sin)))
            })
            .collect();
        let silence = weights.list("silence");
        Self {
            levels: (0..silence.len()).map(level).collect(),
            inp: weights.matrix("decoder.inp"),
            stack: Stack::new(weights, "decoder.transformer", 4, 8),
            dense: weights.matrix_only("decoder.up"),
            dense_bias: weights.list("decoder.up.bias"),
            filters: (0..8).map(filter).collect(),
            norm: weights.norm("decoder.norm"),
            head: weights.matrix("decoder.head"),
            silence: std::array::from_fn(|i| silence[i] as u16),
            window: (0..WINDOW)
                .map(|n| 0.5 - 0.5 * (TAU * n as f32 / WINDOW as f32).cos())
                .collect(),
            waves,
        }
    }

    /// Verilen süre kadar sessizliğin kareleri.
    pub fn silence(&self, frames: usize) -> Vec<Frame> {
        vec![self.silence; frames]
    }

    pub fn decode(&self, frames: &[Frame]) -> Vec<f32> {
        if frames.is_empty() {
            return Vec::new();
        }
        let width = self.inp.rows;
        let mut drafts = vec![0.0; frames.len() * width];
        for (draft, frame) in drafts.chunks_exact_mut(width).zip(frames) {
            for (&code, (weight, bias)) in frame.iter().zip(&self.levels) {
                let mut rest = code;
                let grid: [f32; 4] = DIGITS.map(|size| {
                    let digit = rest % size;
                    rest /= size;
                    let half = f32::from(size / 2);
                    (f32::from(digit) - half) / half
                });
                for ((out, weight), bias) in
                    draft.iter_mut().zip(weight.as_chunks::<4>().0).zip(bias)
                {
                    *out += weight.iter().zip(grid).map(|(w, g)| w * g).sum::<f32>() + bias;
                }
            }
        }
        // Giriş süzgeci her kareyi iki komşusuyla birlikte alır; uçlarda komşu boştur.
        let padded = [vec![0.0; width], drafts, vec![0.0; width]].concat();
        let triples: Vec<f32> = (0..frames.len())
            .flat_map(|at| padded[at * width..(at + 3) * width].iter().copied())
            .collect();
        let x = self.stack.run(self.inp.apply(&triples), &mut self.stack.caches(), Some(REACH));

        // Her kare 16 sık kareye yayılır, komşularla sekizer kare örtüşür.
        let channels = self.dense_bias.len();
        let count = frames.len() * DENSE;
        let mut dense: Vec<f32> = self.dense_bias.repeat(count);
        for (at, made) in self.dense.apply(&x).chunks_exact(self.dense.rows).enumerate() {
            for (step, row) in made.chunks_exact(channels).enumerate() {
                if let Some(to) =
                    (at * DENSE + step).checked_sub(DENSE / 2).filter(|&to| to < count)
                {
                    add(&mut dense[to * channels..(to + 1) * channels], row);
                }
            }
        }
        for filter in &self.filters {
            filter.run(&mut dense, channels);
        }
        self.sound(&self.head.apply(&self.norm.apply(&dense)))
    }

    /// Büyüklük ve açılardan ses: her karenin dalgası hesaplanır, pencereler üst üste toplanır.
    fn sound(&self, spectrum: &[f32]) -> Vec<f32> {
        let count = spectrum.len() / (2 * BINS);
        let parts: Vec<Vec<f32>> = spectrum
            .par_chunks_exact(2 * BINS)
            .map(|row| {
                let (size, angle) = row.split_at(BINS);
                let polar = |of: fn(f32) -> f32| {
                    size.iter()
                        .zip(angle)
                        .map(move |(size, angle)| size.min(12.0).exp() * of(*angle))
                };
                let parts: Vec<f32> = polar(f32::cos).chain(polar(f32::sin)).collect();
                let waves = self.waves.chunks_exact(2 * BINS);
                waves.zip(&self.window).map(|(wave, window)| dot(wave, &parts) * window).collect()
            })
            .collect();
        let long = (count - 1) * HOP + WINDOW;
        let (mut sum, mut weight) = (vec![0.0f32; long], vec![0.0f32; long]);
        for (at, part) in parts.iter().enumerate() {
            add(&mut sum[at * HOP..at * HOP + WINDOW], part);
            let weight = &mut weight[at * HOP..at * HOP + WINDOW];
            weight.iter_mut().zip(&self.window).for_each(|(sum, w)| *sum += w * w);
        }
        let edge = (WINDOW - HOP) / 2;
        let sound = sum.iter().zip(&weight).map(|(sum, weight)| sum / weight.max(1e-8));
        sound.skip(edge).take(count * HOP).collect()
    }
}

impl Filter {
    fn run(&self, x: &mut [f32], channels: usize) {
        let size = self.spread.len() / channels;
        let count = x.len() / channels;
        // Kanal kanal komşu karelerle karıştırma.
        let lines = flip(x, channels);
        let mut mixed = vec![0.0; lines.len()];
        mixed.par_chunks_exact_mut(count).enumerate().for_each(|(channel, out)| {
            let line = &lines[channel * count..(channel + 1) * count];
            let weight = &self.spread[channel * size..(channel + 1) * size];
            for (at, out) in out.iter_mut().enumerate() {
                let near = weight.iter().enumerate().filter_map(|(k, weight)| {
                    Some(weight * line.get((at + k).checked_sub(size / 2)?)?)
                });
                *out = near.sum::<f32>() + self.shift[channel];
            }
        });
        let mut wide = self.up.apply(&self.norm.apply(&flip(&mixed, count)));
        wide.iter_mut().for_each(|v| *v = gelu(*v));
        let made = self.down.apply(&wide);
        for (x, made) in x.chunks_exact_mut(channels).zip(made.chunks_exact(channels)) {
            x.iter_mut()
                .zip(made)
                .zip(&self.scale)
                .for_each(|((x, made), scale)| *x += made * scale);
        }
    }
}
