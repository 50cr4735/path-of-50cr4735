//! Modelin her bölümünde aynı olan dönüştürücü katmanı.

use rayon::prelude::*;

use crate::math::{Matrix, Norm, Weights, add, dot, softmax};

pub struct Block {
    heads: usize,
    size: usize,
    n1: Norm,
    n2: Norm,
    qkv: Matrix,
    out: Matrix,
    up: Matrix,
    down: Matrix,
}

/// Önceki adımların anahtarları ve değerleri: baş başına ayrı, art arda.
#[derive(Default, Clone)]
pub struct Cache {
    keys: Vec<Vec<f32>>,
    values: Vec<Vec<f32>>,
}

impl Cache {
    fn push(&mut self, heads: usize) {
        self.keys.resize(heads, Vec::new());
        self.values.resize(heads, Vec::new());
    }
}

/// Konumu, sayı çiftlerini döndürerek vektöre işler.
fn turn(x: &mut [f32], position: usize) {
    let half = x.len() / 2;
    let (left, right) = x.split_at_mut(half);
    for (i, (a, b)) in left.iter_mut().zip(right).enumerate() {
        let angle = position as f32 * 10_000f32.powf(-(i as f32) / half as f32);
        let (sin, cos) = angle.sin_cos();
        (*a, *b) = (*a * cos - *b * sin, *a * sin + *b * cos);
    }
}

impl Block {
    fn new(weights: &Weights, name: &str, heads: usize) -> Self {
        let matrix = |part: &str| weights.matrix(&format!("{name}.{part}"));
        let norm = |part: &str| weights.norm(&format!("{name}.{part}"));
        let qkv = matrix("qkv");
        Self {
            heads,
            size: qkv.cols / heads,
            n1: norm("n1"),
            n2: norm("n2"),
            qkv,
            out: matrix("out"),
            up: matrix("up"),
            down: matrix("down"),
        }
    }

    /// Yeni vektörleri işler. `cache` verilirse öncekileri görür ve yenilerini ona ekler; `window`
    /// verilirse her kare iki yönde o kadar uzağa bakar, verilmezse yalnızca geriye.
    fn run(&self, mut x: Vec<f32>, cache: &mut Cache, window: Option<usize>) -> Vec<f32> {
        let (heads, size) = (self.heads, self.size);
        let width = heads * size;
        let count = x.len() / width;
        cache.push(heads);
        let before = cache.keys[0].len() / size;

        let mut mixed = self.qkv.apply(&self.n1.apply(&x));
        for (at, row) in mixed.chunks_exact_mut(3 * width).enumerate() {
            let (q, rest) = row.split_at_mut(width);
            let (k, v) = rest.split_at_mut(width);
            for head in 0..heads {
                let part = head * size..(head + 1) * size;
                turn(&mut q[part.clone()], before + at);
                turn(&mut k[part.clone()], before + at);
                cache.keys[head].extend_from_slice(&k[part.clone()]);
                cache.values[head].extend_from_slice(&v[part]);
            }
        }

        let total = before + count;
        let look = |at: usize, out: &mut [f32]| {
            let now = before + at;
            let seen = match window {
                Some(reach) => now.saturating_sub(reach)..(now + reach + 1).min(total),
                None => 0..now + 1,
            };
            let mut scores = vec![0.0; seen.len()];
            for head in 0..heads {
                let q = &mixed[at * 3 * width + head * size..][..size];
                let (keys, values) = (&cache.keys[head], &cache.values[head]);
                let rows = seen.start * size..seen.end * size;
                for (score, key) in scores.iter_mut().zip(keys[rows.clone()].chunks_exact(size)) {
                    *score = dot(q, key) / (size as f32).sqrt();
                }
                softmax(&mut scores);
                let out = &mut out[head * size..(head + 1) * size];
                for (score, value) in scores.iter().zip(values[rows].chunks_exact(size)) {
                    out.iter_mut().zip(value).for_each(|(out, value)| *out += score * value);
                }
            }
        };
        let mut seen = vec![0.0; count * width];
        if count < 16 {
            seen.chunks_exact_mut(width).enumerate().for_each(|(at, out)| look(at, out));
        } else {
            seen.par_chunks_exact_mut(width).enumerate().for_each(|(at, out)| look(at, out));
        }
        add(&mut x, &self.out.apply(&seen));

        let wide = self.up.apply(&self.n2.apply(&x));
        let half = self.up.rows / 2;
        let mut gated = Vec::with_capacity(count * half);
        for row in wide.chunks_exact(2 * half) {
            let (gate, value) = row.split_at(half);
            gated.extend(
                gate.iter().zip(value).map(|(gate, value)| gate / (1.0 + (-gate).exp()) * value),
            );
        }
        add(&mut x, &self.down.apply(&gated));
        x
    }
}

pub struct Stack {
    blocks: Vec<Block>,
    norm: Norm,
}

impl Stack {
    pub fn new(weights: &Weights, name: &str, layers: usize, heads: usize) -> Self {
        Self {
            blocks: (0..layers)
                .map(|i| Block::new(weights, &format!("{name}.blocks.{i}"), heads))
                .collect(),
            norm: weights.norm(&format!("{name}.norm")),
        }
    }

    pub fn caches(&self) -> Vec<Cache> {
        vec![Cache::default(); self.blocks.len()]
    }

    pub fn run(&self, mut x: Vec<f32>, caches: &mut [Cache], window: Option<usize>) -> Vec<f32> {
        for (block, cache) in self.blocks.iter().zip(caches) {
            x = block.run(x, cache, window);
        }
        self.norm.apply(&x)
    }
}
