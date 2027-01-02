//! Yazgı: söylendiği gibi yazılmış Türkçe metinden 24 kHz ses. Yalnızca işlemciyi kullanır.
//!
//! Konuşmacı, metnin ardından saniyede 12,5 kare üretir. Her karenin ilk kodunu büyük dönüştürücü, kalan
//! on beşini küçük bir dönüştürücü sırayla seçer; kodları `codec` sese çevirir. Yazarın kodu:
//! <https://huggingface.co/erkamk/yazgi-tts-1>

mod block;
mod codec;
mod math;

use block::Stack;
use codec::Codec;
use math::{Matrix, Weights, add};

pub const RATE: u32 = 24_000;
/// Bir karenin örnek sayısı.
pub const FRAME: usize = 1920;
const LEVELS: usize = 16;
/// İlk koddaki "konuşma bitti" seçeneği.
const END: usize = 2048;
/// Metnin sonundaki ayraç; harfler ondan sonra gelir.
const SEP: usize = 1;
const LETTERS: &str = " abcçdefgğhıijklmnoöprsştuüvyzwxqâîû.,;:!?'\"-()";
/// Rakam tablosunda dört basamağın başladığı satırlar ve büyüklükleri.
const DIGITS: [(u16, usize); 4] = [(8, 0), (8, 8), (8, 16), (4, 24)];
const ROWS: usize = 28;
/// Seçimin serbestliği ve ilk kodda bakılan en olası seçenek sayısı.
const FREE: f32 = 0.8;
const FREE_REST: f32 = 0.3;
const TOP: usize = 50;
/// Bir parçada üretilen en çok kare (48 saniye).
const LONGEST: usize = 600;

static SPEECH: &[u8] = include_bytes!("../voice/speech.bin");
static CODEC: &[u8] = include_bytes!("../voice/codec.bin");

/// 80 milisaniyelik sesin kodları.
pub type Frame = [u16; LEVELS];

/// Kod basamaklarından vektöre: her düzeyin kendi tablosu vardır.
struct Table {
    rows: Vec<f32>,
    width: usize,
}

impl Table {
    fn new(weights: &Weights, name: &str, width: usize) -> Self {
        Self { rows: weights.list(name), width }
    }

    fn add(&self, out: &mut [f32], level: usize, code: u16) {
        let mut rest = code;
        for (size, first) in DIGITS {
            let row = (level * ROWS + first + usize::from(rest % size)) * self.width;
            add(out, &self.rows[row..row + self.width]);
            rest /= size;
        }
    }
}

pub struct Yazgi {
    letters: Vec<f32>,
    begin: Vec<f32>,
    frame: Table,
    talker: Stack,
    first: Matrix,
    handoff: Matrix,
    level: Table,
    predictor: Stack,
    heads: Vec<Matrix>,
    voices: Vec<(String, Vec<f32>)>,
    codec: Codec,
}

/// Okunan bir parça. Model bitirmeden sınıra dayandıysa `done` yanlıştır.
pub struct Take {
    pub frames: Vec<Frame>,
    pub done: bool,
}

impl Yazgi {
    pub fn open() -> Option<Self> {
        let weights = Weights::read(SPEECH)?;
        let begin = weights.list("bos");
        let handoff = weights.matrix("handoff");
        let mut voices: Vec<(String, Vec<f32>)> = weights
            .names()
            .filter_map(|name| Some((name.strip_prefix("voice.")?.to_string(), weights.list(name))))
            .collect();
        voices.sort_by(|a, b| a.0.cmp(&b.0));
        Some(Self {
            letters: weights.list("text.weight"),
            frame: Table::new(&weights, "frame.table", begin.len()),
            talker: Stack::new(&weights, "talker", 12, 8),
            first: weights.matrix("first"),
            level: Table::new(&weights, "pred_embed.table", handoff.rows),
            predictor: Stack::new(&weights, "predictor", 4, 4),
            heads: (0..LEVELS - 1).map(|i| weights.matrix(&format!("heads.{i}"))).collect(),
            codec: Codec::new(&Weights::read(CODEC)?),
            begin,
            handoff,
            voices,
        })
    }

    /// Bir soluğu (en çok 300 harf kadar) okur. Aynı tohum her zaman aynı sesi verir.
    pub fn speak(&self, text: &str, voice: &str, seed: u64) -> Option<Take> {
        let (_, voice) = self.voices.iter().find(|(name, _)| name == voice)?;
        let width = self.begin.len();
        let letters: Vec<usize> = text
            .chars()
            .filter_map(|c| LETTERS.chars().position(|l| l == c))
            .map(|at| at + 2)
            .collect();
        let mut x = voice.clone();
        for &letter in letters.iter().chain(&[SEP]) {
            x.extend_from_slice(&self.letters[letter * width..(letter + 1) * width]);
        }
        x.extend_from_slice(&self.begin);

        let mut dice = Dice(seed);
        let mut caches = self.talker.caches();
        let mut frames: Vec<Frame> = Vec::new();
        let most = LONGEST.min(40 + 2 * letters.len());
        while frames.len() < most {
            let heard = self.talker.run(x, &mut caches, None);
            let last = &heard[heard.len() - width..];
            let first = dice.pick(self.first.apply(last), FREE, TOP);
            if first == END {
                return Some(Take { frames, done: true });
            }
            let frame = self.rest(last, first as u16, &mut dice);
            x = vec![0.0; width];
            frame.iter().enumerate().for_each(|(level, &code)| self.frame.add(&mut x, level, code));
            frames.push(frame);
        }
        Some(Take { frames, done: false })
    }

    /// Karenin kalan on beş kodu, her biri öncekilere bakılarak.
    fn rest(&self, heard: &[f32], first: u16, dice: &mut Dice) -> Frame {
        let mut caches = self.predictor.caches();
        self.predictor.run(self.handoff.apply(heard), &mut caches, None);
        let mut frame = [first; LEVELS];
        for (level, head) in self.heads.iter().enumerate() {
            let mut x = vec![0.0; self.handoff.rows];
            self.level.add(&mut x, level, frame[level]);
            let x = self.predictor.run(x, &mut caches, None);
            frame[level + 1] = dice.pick(head.apply(&x), FREE_REST, 0) as u16;
        }
        frame
    }

    pub fn silence(&self, seconds: f64) -> Vec<Frame> {
        self.codec.silence(((seconds * f64::from(RATE) / FRAME as f64).round() as usize).max(1))
    }

    /// Karelerin sesi, -1 ile 1 arasında.
    pub fn sound(&self, frames: &[Frame]) -> Vec<f32> {
        self.codec.decode(frames)
    }

    pub fn voices(&self) -> impl Iterator<Item = &str> {
        self.voices.iter().map(|(name, _)| name.as_str())
    }
}

/// Tohumlu rastgelelik (splitmix64).
struct Dice(u64);

impl Dice {
    fn roll(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 40) as f32 / (1u64 << 24) as f32
    }

    /// Olasılıklara göre bir seçenek seçer. `top` sıfır değilse yalnızca en olası o kadarına bakılır.
    fn pick(&mut self, mut scores: Vec<f32>, free: f32, top: usize) -> usize {
        if top > 0 && top < scores.len() {
            let mut sorted = scores.clone();
            let (_, &mut least, _) = sorted.select_nth_unstable_by(top - 1, |a, b| b.total_cmp(a));
            scores
                .iter_mut()
                .filter(|score| **score < least)
                .for_each(|score| *score = f32::NEG_INFINITY);
        }
        scores.iter_mut().for_each(|score| *score /= free);
        math::softmax(&mut scores);
        let mut left = self.roll();
        let found = scores.iter().position(|chance| {
            left -= chance;
            left < 0.0
        });
        // Yuvarlama yüzünden sona varılırsa en olası seçenek alınır.
        found.unwrap_or_else(|| {
            let best = scores.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1));
            best.map_or(0, |(at, _)| at)
        })
    }
}
