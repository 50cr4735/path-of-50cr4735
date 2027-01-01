//! Uygulamayla gelen Türkçe ses: Okur (Ahmet Hakan Beşel, CC BY 4.0).
//!
//! Metin önce okunduğu gibi harflere çevrilir, sonra cümle cümle üç modelden geçer: harflerin
//! süresi, sesin taslağı, 48 kHz kayıt. Hepsi bu bilgisayarda olur; internet ve anahtar istemez.

use std::f64::consts::TAU;

use okur_frontend::{alphabet, encode, words};
use rten::{Model, NodeId, Value, ValueOrView};
use rten_tensor::prelude::*;
use rten_tensor::{NdTensor, Tensor};

use crate::error::{AppError, Code, Result};
use crate::model::WordCue;
use crate::narration;
use crate::reading::Reading;
use crate::tts::{self, Speech};

/// Ses listesindeki kimliği.
pub const ID: &str = "okur";

const RATE: u32 = 48_000;
/// Modelin bir karesi: 40 milisaniyelik ses.
const HOP: usize = 1920;
/// Taslağın bir karesindeki sayı adedi ve taslağın kaç adımda çizildiği.
const SIZE: usize = 64;
const STEPS: usize = 4;
/// Bir solukta okunan en uzun parça ve ardındakiyle birlikte okunacak kadar kısa parça (harf).
const LONG: usize = 360;
const SHORT: usize = 40;
/// İki soluk arasına eklenen sessizlik; kayıtların ucunda zaten kısa bir pay vardır (örnek).
const REST: usize = RATE as usize / 10;

static TEXT: &[u8] = include_bytes!("../okur/voice/text.6a21984ac693.onnx");
static SAMPLE: &[u8] = include_bytes!("../okur/voice/sample.3c2a91ee5faa.onnx");
static DECODER: &[u8] = include_bytes!("../okur/voice/decoder.8f42fa31155e.onnx");

pub struct Okur {
    reading: Reading,
    text: Model,
    sample: Model,
    decoder: Model,
}

/// Okunan bir sözcük ve kayıtta başladığı an.
struct Said {
    word: String,
    start: f64,
}

fn failed(error: impl std::fmt::Display) -> AppError {
    AppError::new(Code::NoVoice, format!("okur: {error}"))
}

impl Okur {
    pub fn open() -> Result<Self> {
        let model = |bytes| Model::load_static_slice(bytes).map_err(failed);
        Ok(Self {
            reading: Reading::new(),
            text: model(TEXT)?,
            sample: model(SAMPLE)?,
            decoder: model(DECODER)?,
        })
    }

    pub fn speak(&self, text: &str) -> Result<Speech> {
        let letters = self.reading.letters(text);
        let (mut samples, mut said) = (Vec::new(), Vec::new());
        for (index, part) in breaths(&letters).into_iter().enumerate() {
            if index > 0 {
                samples.resize(samples.len() + REST, 0);
            }
            let begin = samples.len() as f64 / f64::from(RATE);
            let (sound, starts) = self.breath(part, index as u32)?;
            said.extend(
                part.split(' ')
                    .zip(starts)
                    .map(|(word, start)| Said { word: word.into(), start: begin + start }),
            );
            samples.extend(sound);
        }
        if samples.is_empty() {
            samples.resize(RATE as usize / 2, 0);
        }
        let seconds = samples.len() as f64 / f64::from(RATE);
        Ok(Speech {
            wav: narration::wav(RATE, &samples),
            seconds,
            words: cues(text, &said, seconds),
        })
    }

    /// Tek parçayı okur. Döner: kayıt ve sözcüklerin başladığı anlar.
    fn breath(&self, letters: &str, seed: u32) -> Result<(Vec<i16>, Vec<f64>)> {
        let ids: Vec<i32> = encode(letters).into_iter().map(|id| id as i32).collect();
        let (owner, first) = words(letters);
        let [h, long] = run(&self.text, [("ids", row(ids).into())], ["h", "dur"])?;
        let lengths: Vec<f32> = tensor(long)?.to_vec();
        let (frames, counts) = frames(&owner, &lengths);

        let total = frames.len();
        let (of, place): (Vec<i32>, Vec<f32>) = frames.into_iter().unzip();
        let narrow = |list: Vec<i64>| row(list.into_iter().map(|n| n as i32).collect::<Vec<_>>());
        let noise = NdTensor::from_data([STEPS, 1, total, SIZE], noise(seed, STEPS * total * SIZE));
        let [draft] = run(
            &self.sample,
            [
                ("h", h.into()),
                ("dur", row(lengths).into()),
                ("cw", narrow(owner).into()),
                ("wstart", narrow(first).into()),
                ("fw", row(of).into()),
                ("fp", row(place).into()),
                ("noise", noise.into()),
            ],
            ["z"],
        )?;
        let [sound] = run(&self.decoder, [("z", draft.into())], ["audio"])?;
        let samples =
            tensor(sound)?.iter().map(|s| (s.clamp(-1.0, 1.0) * 32767.0) as i16).collect();
        let mut at = 0;
        let starts = counts
            .into_iter()
            .map(|count| {
                let start = (at * HOP) as f64 / f64::from(RATE);
                at += count;
                start
            })
            .collect();
        Ok((samples, starts))
    }
}

fn row<T: Clone>(list: Vec<T>) -> NdTensor<T, 2> {
    NdTensor::from_data([1, list.len()], list)
}

fn tensor(value: Value) -> Result<Tensor<f32>> {
    value.try_into().map_err(|_| failed("beklenmeyen cikti"))
}

fn run<const I: usize, const O: usize>(
    model: &Model,
    inputs: [(&str, ValueOrView); I],
    outputs: [&str; O],
) -> Result<[Value; O]> {
    let node = |name: &str| model.node_id(name).map_err(failed);
    let inputs: Vec<(NodeId, ValueOrView)> =
        inputs.into_iter().map(|(name, value)| Ok((node(name)?, value))).collect::<Result<_>>()?;
    let mut wanted = Vec::with_capacity(O);
    for name in outputs {
        wanted.push(node(name)?);
    }
    let made = model.run(inputs, &wanted, None).map_err(failed)?;
    made.try_into().map_err(|_| failed("eksik cikti"))
}

/// Bir solukta okunacak parçalar: cümleler; çok uzun cümle virgüllerinden, o da yetmezse sözcük
/// arasından bölünür. Kısa cümle ardındakiyle birlikte okunur, model tek sözcükte tutuktur.
fn breaths(letters: &str) -> Vec<&str> {
    fn split<'a>(text: &'a str, levels: &[(&str, usize)]) -> Vec<&'a str> {
        let Some((&(marks, short), finer)) = levels.split_first() else { return vec![text] };
        let size = |part: &str| part.chars().count();
        let mut before = ' ';
        let mut ends: Vec<usize> = text
            .char_indices()
            .filter(|&(_, c)| {
                let ends = c == ' ' && (marks.is_empty() || marks.contains(before));
                before = c;
                ends
            })
            .map(|(at, _)| at)
            .collect();
        ends.push(text.len());
        let (mut parts, mut start): (Vec<(usize, usize)>, _) = (Vec::new(), 0);
        for end in ends {
            match parts.last_mut() {
                Some(last)
                    if size(&text[last.0..last.1]) < short && size(&text[last.0..end]) <= LONG =>
                {
                    last.1 = end;
                }
                _ => parts.push((start, end)),
            }
            start = end + 1;
        }
        let parts = parts.into_iter().map(|(from, to)| &text[from..to]);
        parts.flat_map(|p| if size(p) > LONG { split(p, finer) } else { vec![p] }).collect()
    }
    let mut parts = split(letters, &[(".!?", SHORT), (";:,", SHORT), ("", LONG)]);
    parts.retain(|part| !part.is_empty());
    parts
}

/// Yazıdaki sözcüklerin zamanı. Sayı ve kısaltma okunurken birkaç sözcüğe açılır: iki yanda aynı
/// olan sözcükler eşlenir, aralarında kalanlar süreyi harf sayısına göre paylaşır.
fn cues(text: &str, said: &[Said], seconds: f64) -> Vec<WordCue> {
    let bare = |word: &str| -> String {
        let letters = word.chars().filter(|c| c.is_alphabetic());
        letters
            .map(|c| match c {
                'â' => 'a',
                'î' => 'i',
                'û' => 'u',
                c => c,
            })
            .collect()
    };
    let units: Vec<u16> = text.encode_utf16().collect();
    let own = tts::weigh(text);
    let written: Vec<String> = own
        .iter()
        .map(|w| String::from_utf16_lossy(&units[w.from as usize..w.to as usize]))
        .map(|word| bare(&alphabet::turkish_lower(&word)))
        .collect();
    let spoken: Vec<String> = said.iter().map(|s| bare(&s.word)).collect();
    let same = |i: usize, j: usize| !written[i].is_empty() && written[i] == spoken[j];

    // En uzun ortak dizi: common[i][j], i. ve j. sözcükten sonrası için.
    let mut common = vec![vec![0; spoken.len() + 1]; written.len() + 1];
    for i in (0..written.len()).rev() {
        for j in (0..spoken.len()).rev() {
            common[i][j] = match same(i, j) {
                true => common[i + 1][j + 1] + 1,
                false => common[i + 1][j].max(common[i][j + 1]),
            };
        }
    }
    let time = |j: usize| said.get(j).map_or(seconds, |s| s.start);
    let mut words = Vec::with_capacity(own.len());
    let (mut i, mut j, mut from) = (0, 0, (0, 0));
    loop {
        let end = i == written.len() || j == spoken.len();
        if end || same(i, j) {
            let to = if end { (written.len(), spoken.len()) } else { (i, j) };
            let (start, stop) = (time(from.1), time(to.1));
            let total: f64 = own[from.0..to.0].iter().map(|w| w.letters).sum();
            let mut passed = 0.0;
            for word in &own[from.0..to.0] {
                let start = start + passed / total.max(0.1) * (stop - start);
                words.push(WordCue { start, from: word.from, to: word.to });
                passed += word.letters;
            }
            if end {
                return words;
            }
            words.push(WordCue { start: stop, from: own[i].from, to: own[i].to });
            (i, j) = (i + 1, j + 1);
            from = (i, j);
        } else if common[i + 1][j] >= common[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
}

/// Her karenin sözcüğü ve o sözcüğün neresinde olduğu; sözcüklerin kare sayısı.
/// Yuvarlama toplam üzerinden yapılır ki uzun cümlede kayma birikmesin.
fn frames(owner: &[i64], lengths: &[f32]) -> (Vec<(i32, f32)>, Vec<usize>) {
    let mut long = vec![0.0; owner.last().map_or(0, |&word| word as usize + 1)];
    for (&word, &length) in owner.iter().zip(lengths) {
        long[word as usize] += f64::from(length);
    }
    let (mut frames, mut counts, mut total) = (Vec::new(), Vec::new(), 0.0);
    for (word, length) in long.into_iter().enumerate() {
        total += length;
        let count = (total.round_ties_even() as usize).saturating_sub(frames.len());
        frames.extend((0..count).map(|i| (word as i32, (i as f64 / count as f64) as f32)));
        counts.push(count);
    }
    (frames, counts)
}

/// Tohumdan üretilen normal dağılımlı gürültü: aynı metin her zaman aynı sesle okunur.
/// Yazarın tarayıcı sürümündekiyle aynıdır (mulberry32 ve Box-Muller).
fn noise(seed: u32, count: usize) -> Vec<f32> {
    let mut state = seed;
    let mut uniform = || {
        state = state.wrapping_add(0x6d2b_79f5);
        let mut z = (state ^ (state >> 15)).wrapping_mul(state | 1);
        z ^= z.wrapping_add((z ^ (z >> 7)).wrapping_mul(z | 61));
        f64::from(z ^ (z >> 14)) / 4_294_967_296.0
    };
    let mut out = Vec::with_capacity(count + 1);
    while out.len() < count {
        let (size, turn) = ((-2.0 * (1.0 - uniform()).ln()).sqrt(), TAU * uniform());
        out.extend([(size * turn.cos()) as f32, (size * turn.sin()) as f32]);
    }
    out.truncate(count);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_read_in_breaths() {
        let text =
            "evet. bu cümle tek başına okunacak kadar uzun bir cümledir. son cümle de burada.";
        let parts = breaths(text);
        assert_eq!(parts.len(), 2, "{parts:?}");
        assert!(parts[0].starts_with("evet. bu") && parts[1].starts_with("son"));
        let long = "sözcük ".repeat(200);
        let parts = breaths(long.trim());
        assert!(parts.iter().all(|part| part.chars().count() <= LONG), "{parts:?}");
        assert_eq!(parts.join(" "), long.trim());
        assert!(breaths("").is_empty());
    }

    #[test]
    fn spoken_times_go_back_to_the_written_words() {
        let text = "Bugün 25 kişi vardı, hepsi hâlâ burada.";
        let said: Vec<Said> = "bugün yirmi beş kişi vardı, hepsi hâlâ burada."
            .split(' ')
            .enumerate()
            .map(|(i, word)| Said { word: word.into(), start: i as f64 })
            .collect();
        let words = cues(text, &said, 8.0);
        let starts: Vec<f64> = words.iter().map(|word| word.start).collect();
        assert_eq!(starts, [0.0, 1.0, 3.0, 4.0, 5.0, 6.0, 7.0]);
        assert_eq!(cues("1 2", &[], 2.0).len(), 2);
    }

    #[test]
    fn the_turkish_voice_speaks_and_times_every_word() {
        let okur = Okur::open().unwrap();
        let text =
            "Merhaba! Bugün akımı öğreneceğiz. Gerilim 12 V ise akım ne olur, birlikte bulalım.";
        let speech = okur.speak(text).unwrap();
        assert!((4.0..9.0).contains(&speech.seconds), "{}", speech.seconds);
        assert_eq!(speech.words.len(), tts::weigh(text).len());
        assert!(speech.words.windows(2).all(|pair| pair[0].start < pair[1].start));
        assert_eq!(narration::seconds(&speech.wav), Some(speech.seconds));
        // Kayıttaki sessizliklerden bulunan zamanlar modelin söylediği zamanları doğrular.
        let (_, heard) = narration::time(&speech.wav, text).unwrap();
        let off = heard.iter().zip(&speech.words).map(|(a, b)| (a.start - b.start).abs());
        let off = off.fold(0.0, f64::max);
        assert!(off < 0.6, "{off}");
        assert_eq!(okur.speak(text).unwrap().wav, speech.wav, "aynı metin aynı sesle okunur");
        assert!(okur.speak("…").unwrap().seconds > 0.0);
    }
}
