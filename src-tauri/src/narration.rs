//! Seslendirme kayıtları: birkaç cümlenin tek kaydı sessizliklerden cümlelere ayrılır,
//! sözcüklerin zamanı kayıttaki duraklamalara oturtulur.

use std::f64::consts::PI;

use crate::model::WordCue;
use crate::tts::{self, Word};

/// Ses düzeyinin ölçüldüğü adım (saniye).
const STEP: f64 = 0.01;
/// Duraklama sayılan en kısa sessizlik; sözcük araları bundan kısadır.
const PAUSE: f64 = 0.09;
/// Cümle sonu sayılabilecek en kısa sessizlik.
const STOP: f64 = 0.15;
/// Kesilen cümlenin başında ve sonunda bırakılan pay.
const LEAD: f64 = 0.05;
const TAIL: f64 = 0.15;

/// Konuşmanın ortak gücü: bir derste birden çok ses varsa hepsi buna getirilir (en yükseği 1).
pub const LOUD: f32 = 0.125;
/// Farklı seslerin okuduğu parçaların birleştirildiği hız.
const RATE: u32 = 24_000;

/// 16 bit, tek kanal kayıt.
pub struct Sound {
    pub rate: u32,
    pub samples: Vec<i16>,
}

struct Pause {
    start: f64,
    end: f64,
    /// Başına kadar konuşulan süre: önceki sessizlikler sayılmaz.
    spoken: f64,
}

/// Kayıttaki konuşmanın başı, sonu, sessizlikler dışındaki süresi ve duraklamaları.
struct Shape {
    from: f64,
    to: f64,
    spoken: f64,
    pauses: Vec<Pause>,
}

impl Sound {
    fn read(wav: &[u8]) -> Option<Self> {
        if wav.get(..4)? != b"RIFF" || wav.get(8..12)? != b"WAVE" {
            return None;
        }
        let u16_at = |at: usize| Some(u16::from_le_bytes(wav.get(at..at + 2)?.try_into().ok()?));
        let u32_at = |at: usize| Some(u32::from_le_bytes(wav.get(at..at + 4)?.try_into().ok()?));
        let (mut at, mut format) = (12, None);
        loop {
            let size = u32_at(at + 4)? as usize;
            match wav.get(at..at + 4)? {
                b"fmt " => {
                    let (sides, rate) = (u16_at(at + 10)?, u32_at(at + 12)?);
                    if u16_at(at + 22)? != 16 || sides == 0 || rate < 4000 {
                        return None;
                    }
                    format = Some((usize::from(sides), rate));
                }
                b"data" => {
                    let (sides, rate) = format?;
                    // Akıştan gelen dosyalarda boyut alanı doldurulmamış olabilir.
                    let data = &wav[at + 8..wav.len().min(at + 8 + size)];
                    let samples = data
                        .chunks_exact(sides * 2)
                        .map(|all| {
                            let sum: i32 = all
                                .as_chunks()
                                .0
                                .iter()
                                .map(|side| i32::from(i16::from_le_bytes(*side)))
                                .sum();
                            (sum / sides as i32) as i16
                        })
                        .collect();
                    return Some(Self { rate, samples });
                }
                _ => {}
            }
            at += 8 + size + size % 2;
        }
    }

    fn seconds(&self) -> f64 {
        self.samples.len() as f64 / f64::from(self.rate)
    }

    /// Verilen aralığın WAV dosyası.
    fn cut(&self, from: f64, to: f64) -> Vec<u8> {
        wav(self.rate, &self.part(from, to))
    }

    /// Verilen aralık. Uçları tık sesi çıkarmasın diye yumuşatılır.
    fn part(&self, from: f64, to: f64) -> Vec<i16> {
        let place = |t: f64| ((t * f64::from(self.rate)) as usize).min(self.samples.len());
        let part = &self.samples[place(from)..place(to).max(place(from))];
        let soft = self.rate as usize / 250;
        let edge = |i: usize| (i + 1).min(part.len() - i).min(soft) as i32;
        part.iter()
            .enumerate()
            .map(|(i, &sample)| (i32::from(sample) * edge(i) / soft as i32) as i16)
            .collect()
    }

    /// Kaydı başka bir hıza çevirir; taşınamayacak tizler süzülür.
    fn at_rate(self, rate: u32) -> Self {
        if rate == self.rate {
            return self;
        }
        const REACH: f64 = 16.0;
        let step = f64::from(self.rate) / f64::from(rate);
        let wide = step.max(1.0);
        let count = (self.samples.len() as f64 / step) as usize;
        let samples = (0..count).map(|i| {
            let at = i as f64 * step;
            let near = (at - REACH * wide).ceil().max(0.0) as usize
                ..((at + REACH * wide) as usize + 1).min(self.samples.len());
            let sum: f64 = near
                .map(|k| {
                    let x = (k as f64 - at) / wide;
                    let wave = if x == 0.0 { 1.0 } else { (PI * x).sin() / (PI * x) };
                    let window = 0.5 + 0.5 * (PI * x / REACH).cos();
                    f64::from(self.samples[k]) * wave * window / wide
                })
                .sum();
            sum.clamp(-32768.0, 32767.0) as i16
        });
        Self { rate, samples: samples.collect() }
    }

    /// Kaydın her on milisaniyesinin gücü.
    fn levels(&self) -> Vec<f64> {
        let size = (f64::from(self.rate) * STEP) as usize;
        let parts = self.samples.chunks(size);
        parts
            .map(|part| {
                let sum: f64 = part.iter().map(|&s| f64::from(s) * f64::from(s)).sum();
                (sum / part.len() as f64).sqrt()
            })
            .collect()
    }

    /// Konuşmanın nerede sustuğunu bulur. Kayıt baştan sona sessizse None.
    fn shape(&self) -> Option<Shape> {
        let levels = self.levels();
        let mut sorted = levels.clone();
        sorted.sort_by(f64::total_cmp);
        let rank = |part: f64| sorted.get((sorted.len() as f64 * part) as usize).copied();
        // Eşik konuşmanın düzeyine göredir; hışırtılı kayıtta zeminin üstüne çıkar.
        let (speech, floor) = (rank(0.9)?, rank(0.05)?);
        if speech < 40.0 {
            return None;
        }
        let limit = (speech * 0.04).max((floor * 3.0).min(speech * 0.15));
        let mut loud: Vec<bool> = levels.iter().map(|&level| level > limit).collect();
        // Sessizliğin ortasındaki kısa tıkırtı konuşma değildir.
        let mut at = 0;
        while at < loud.len() {
            let end = (at..loud.len()).find(|&i| loud[i] != loud[at]).unwrap_or(loud.len());
            if loud[at] && end - at < 4 {
                loud[at..end].fill(false);
            }
            at = end;
        }
        let first = loud.iter().position(|&l| l)?;
        let last = loud.iter().rposition(|&l| l)? + 1;
        let time = |index: usize| index as f64 * STEP;
        let (mut pauses, mut silent) = (Vec::new(), 0.0);
        let mut at = first;
        while at < last {
            let end = (at..last).find(|&i| loud[i] != loud[at]).unwrap_or(last);
            let long = time(end - at);
            if !loud[at] && long >= PAUSE {
                let spoken = time(at - first) - silent;
                pauses.push(Pause { start: time(at), end: time(end), spoken });
                silent += long;
            }
            at = end;
        }
        let to = time(last).min(self.seconds());
        Some(Shape { from: time(first), to, spoken: to - time(first) - silent, pauses })
    }
}

impl Shape {
    /// Konuşulan süreden kayıttaki zamana. Duraklamaya denk gelen an duraklamadan sonradır.
    fn time(&self, spoken: f64) -> f64 {
        let before = self.pauses.iter().take_while(|pause| pause.spoken <= spoken + 1e-6);
        self.from + spoken + before.map(|pause| pause.end - pause.start).sum::<f64>()
    }

    /// Metnin duraklarını kayıttaki sessizliklere eşler. `parts`: duraklar arasındaki harfler.
    /// Uzun sessizlik ve harflere uyan süre aranır. `all` istenirse her durağın sessizliği
    /// bulunmalı, yoksa None; istenmezse duyulmayan durak boş kalır.
    fn fit(&self, parts: &[f64], all: bool) -> Option<Vec<Option<usize>>> {
        let (stops, pauses) = (parts.len(), &self.pauses);
        let pace = self.spoken / parts.iter().sum::<f64>();
        let mut due = vec![0.0];
        for part in parts {
            due.push(due[due.len() - 1] + part * pace);
        }
        let step = |(a, from): (usize, f64), (b, to): (usize, f64)| {
            if all && b - a > 1 {
                return f64::INFINITY;
            }
            let wanted = due[b] - due[a];
            let off = (to - from - wanted) / (0.15 * wanted + 0.15);
            off * off / 2.0 + 0.8 * (b - a - 1) as f64
        };
        // best[b][p]: b. durak p. sessizliğe denk gelirken en düşük bedel ve önceki eşleşme.
        type Cell = (f64, Option<(usize, usize)>);
        let mut best: Vec<Vec<Cell>> = vec![Vec::new()];
        let reach = |best: &[Vec<Cell>], b: usize, p: usize, spoken: f64| -> Cell {
            let mut least = (step((0, 0.0), (b, spoken)), None);
            for (a, row) in best.iter().enumerate().skip(1) {
                for (q, (cost, _)) in row.iter().enumerate().take(p) {
                    let cost = cost + step((a, pauses[q].spoken), (b, spoken));
                    if cost < least.0 {
                        least = (cost, Some((a, q)));
                    }
                }
            }
            least
        };
        for b in 1..stops {
            let row = (0..pauses.len())
                .map(|p| {
                    let (cost, from) = reach(&best, b, p, pauses[p].spoken);
                    let long = pauses[p].end - pauses[p].start;
                    (cost - 1.5 * (long / 0.1).ln(), from)
                })
                .collect();
            best.push(row);
        }
        let (cost, mut from) = reach(&best, stops, pauses.len(), self.spoken);
        if !cost.is_finite() {
            return None;
        }
        let mut found = vec![None; stops - 1];
        while let Some((b, p)) = from {
            found[b - 1] = Some(p);
            from = best[b][p].1;
        }
        Some(found)
    }
}

/// 16 bit, tek kanal WAV dosyası.
pub fn wav(rate: u32, samples: &[i16]) -> Vec<u8> {
    let bytes = samples.len() as u32 * 2;
    let mut wav = Vec::with_capacity(44 + samples.len() * 2);
    wav.extend(b"RIFF");
    wav.extend((36 + bytes).to_le_bytes());
    wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
    wav.extend(rate.to_le_bytes());
    wav.extend((rate * 2).to_le_bytes());
    wav.extend(b"\x02\0\x10\0data");
    wav.extend(bytes.to_le_bytes());
    wav.extend(samples.iter().flat_map(|sample| sample.to_le_bytes()));
    wav
}

/// WAV dosyasının süresi.
pub fn seconds(wav: &[u8]) -> Option<f64> {
    Sound::read(wav).map(|sound| sound.seconds())
}

/// Art arda okunmuş cümlelerin kaydını cümlelere ayırır. Sessizlikler cümlelere uymuyorsa None.
pub fn split(wav: &[u8], texts: &[&str]) -> Option<Vec<Vec<u8>>> {
    let sound = Sound::read(wav)?;
    let shape = sound.shape()?;
    let parts: Vec<f64> = texts.iter().map(|text| tts::letters(text)).collect();
    let pace = shape.spoken / parts.iter().sum::<f64>();
    let stops: Vec<&Pause> = shape
        .fit(&parts, true)?
        .into_iter()
        .map(|p| Some(&shape.pauses[p?]))
        .collect::<Option<_>>()?;
    let mut pieces = Vec::with_capacity(texts.len());
    for (i, part) in parts.iter().enumerate() {
        let (before, after) = (i.checked_sub(1).map(|k| stops[k]), stops.get(i));
        let (start, room) =
            before.map_or((shape.from, shape.from), |p| (p.end, (p.end - p.start) / 2.0));
        let (end, rest) = after
            .map_or((shape.to, sound.seconds() - shape.to), |p| (p.start, (p.end - p.start) / 2.0));
        // Bir cümle atlanmış ya da yanlış yerden kesilmiş olmasın.
        let spoken = after.map_or(shape.spoken, |p| p.spoken) - before.map_or(0.0, |p| p.spoken);
        let wanted = part * pace;
        let whole = (wanted * 0.5 - 0.2..wanted * 1.8 + 0.4).contains(&spoken);
        if !whole || after.is_some_and(|p| p.end - p.start < STOP) {
            return None;
        }
        pieces.push(sound.cut(start - LEAD.min(room), end + TAIL.min(rest)));
    }
    Some(pieces)
}

/// Kaydın süresi ve sözcüklerinin zamanı. Noktalama kayıttaki duraklamalara oturtulur, aradaki
/// sözcükler harf sayısına göre dağıtılır.
pub fn time(wav: &[u8], text: &str) -> Option<(f64, Vec<WordCue>)> {
    let sound = Sound::read(wav)?;
    Some((sound.seconds(), sound.time(text)))
}

impl Sound {
    pub fn time(&self, text: &str) -> Vec<WordCue> {
        self.fitted(text).unwrap_or_else(|| tts::estimate(text, self.seconds()))
    }

    /// Kayıt baştan sona sessizse None.
    fn fitted(&self, text: &str) -> Option<Vec<WordCue>> {
        let words = tts::weigh(text);
        let shape = self.shape()?;
        let mut parts = vec![0.0];
        for (i, word) in words.iter().enumerate() {
            *parts.last_mut()? += word.letters;
            if word.pause > 0.0 && i + 1 < words.len() {
                parts.push(0.0);
            }
        }
        // Eşleşen her durakta (harf, konuşulan süre) ikilisi bellidir.
        let (mut known, mut letters) = (vec![(0.0, 0.0)], 0.0);
        for (part, found) in parts.iter().zip(shape.fit(&parts, false)?) {
            letters += part;
            if let Some(p) = found {
                known.push((letters, shape.pauses[p].spoken));
            }
        }
        known.push((parts.iter().sum(), shape.spoken));
        let mut letters = 0.0;
        let cues = words
            .into_iter()
            .map(|Word { from, to, letters: own, .. }| {
                let next = known.iter().skip(1).position(|k| letters < k.0 - 1e-9).unwrap_or(0) + 1;
                let ((a, start), (b, end)) = (known[next - 1], known[next]);
                let start = shape.time(start + (letters - a) / (b - a).max(1e-9) * (end - start));
                letters += own;
                WordCue { start, from, to }
            })
            .collect();
        Some(cues)
    }
}

/// Farklı seslerin okuduğu parçaları tek kayıtta birleştirir: uçlarındaki sessizlikler kırpılır,
/// yükseklikleri eşitlenir, aralarına verilen süre kadar susulur. Döner: kayıt ve her parçanın
/// zamanlarına eklenecek fark.
pub fn join(parts: &[(Vec<u8>, f64)]) -> Option<(Vec<u8>, Vec<f64>)> {
    let (mut samples, mut shifts) = (Vec::new(), Vec::new());
    for (wav, rest) in parts {
        let sound = Sound::read(wav)?.at_rate(RATE);
        let shape = sound.shape()?;
        let (from, to) = ((shape.from - LEAD).max(0.0), (shape.to + LEAD).min(sound.seconds()));
        let mut levels = sound.levels();
        levels.retain(|level| *level > 40.0);
        levels.sort_by(f64::total_cmp);
        let gain = f64::from(LOUD) * 32767.0 / levels.get(levels.len() * 4 / 5)?;
        shifts.push(samples.len() as f64 / f64::from(RATE) - from);
        let part = sound.part(from, to).into_iter();
        samples
            .extend(part.map(|s| (f64::from(s) * gain.min(6.0)).clamp(-32768.0, 32767.0) as i16));
        samples.resize(samples.len() + (rest * f64::from(RATE)) as usize, 0);
    }
    Some((wav(RATE, &samples), shifts))
}

#[cfg(test)]
pub mod tests {
    use super::*;

    const RATE: u32 = 16_000;

    /// Konuşmaya benzeyen kayıt: sözcük sözcük ses, aralarda kısa, noktalamada uzun sessizlik.
    /// Döner: kayıt ve cümlelerin gerçek (baş, son) zamanları.
    pub fn speech(texts: &[&str], seed: u32) -> (Vec<u8>, Vec<(f64, f64)>) {
        let mut state = seed;
        let mut random = move |low: f64, high: f64| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            low + (high - low) * f64::from(state >> 8) / f64::from(1u32 << 24)
        };
        let mut samples: Vec<i16> = Vec::new();
        let mut spans = Vec::new();
        let add = |samples: &mut Vec<i16>, seconds: f64, loud: f64| {
            for i in 0..(seconds * f64::from(RATE)) as usize {
                let t = i as f64 / f64::from(RATE);
                let wave = (t * 150.0 * std::f64::consts::TAU).sin() * loud;
                samples.push((wave + (i * 7919 % 13) as f64 - 6.0) as i16);
            }
        };
        add(&mut samples, 0.24, 0.0);
        for text in texts {
            // Her cümle biraz başka hızda okunur.
            let pace = random(0.056, 0.082);
            let start = samples.len() as f64 / f64::from(RATE);
            let words = tts::weigh(text);
            for (i, word) in words.iter().enumerate() {
                add(&mut samples, word.letters * pace * random(0.8, 1.25), random(1500.0, 6000.0));
                let rest = match word.pause {
                    _ if i + 1 == words.len() => break,
                    p if p >= 5.0 => random(0.3, 0.5),
                    p if p > 0.0 => random(0.1, 0.3),
                    _ => random(0.01, 0.07),
                };
                add(&mut samples, rest, 0.0);
            }
            spans.push((start, samples.len() as f64 / f64::from(RATE)));
            add(&mut samples, random(0.45, 1.0), 0.0);
        }
        let sound = Sound { rate: RATE, samples };
        (sound.cut(0.0, sound.seconds()), spans)
    }

    const LESSON: [&str; 7] = [
        "Anahtar kapanıyor ve lamba anında yanıyor.",
        "Peki telin içinde neler oluyor?",
        "Telin içi elektronlarla dolu; pil itince, hepsi birlikte akıyor.",
        "Bu akışın adı akım.",
        "Evet.",
        "Gerilimi iki katına çıkaralım: elektronlar iki kat hızlanıyor, akım da iki katına çıkıyor.",
        "9 bölü 450, 0,02 amper eder.",
    ];

    #[test]
    fn one_recording_is_cut_into_its_sentences() {
        for seed in 1..60 {
            let (wav, spans) = speech(&LESSON, seed);
            let pieces = split(&wav, &LESSON).unwrap_or_else(|| panic!("{seed}: ayrilamadi"));
            for (piece, (from, to)) in pieces.iter().zip(&spans) {
                let wanted = to - from + LEAD + TAIL;
                let found = seconds(piece).unwrap();
                assert!((found - wanted).abs() < 0.08, "{seed}: {found} yerine {wanted}");
            }
        }
        // Tek cümlenin yalnızca uçlarındaki sessizlik kırpılır.
        let (wav, spans) = speech(&LESSON[..1], 5);
        let piece = split(&wav, &LESSON[..1]).unwrap().remove(0);
        assert!((seconds(&piece).unwrap() - (spans[0].1 - spans[0].0) - 0.2).abs() < 0.05);
    }

    #[test]
    fn a_recording_that_does_not_match_the_text_is_refused() {
        for seed in 1..20 {
            // Model uzun bir cümleyi atlamış.
            let (wav, _) = speech(&[LESSON[0], LESSON[1], LESSON[3]], seed);
            assert!(
                split(&wav, &[LESSON[0], LESSON[5], LESSON[1], LESSON[2], LESSON[3]]).is_none()
            );
        }
        assert!(split(b"ID3", &LESSON).is_none());
        let silence = Sound { rate: RATE, samples: vec![0; 32_000] };
        assert!(split(&silence.cut(0.0, 2.0), &["Bir."]).is_none());
        let (_, words) = time(&silence.cut(0.0, 2.0), "Bir iki.").unwrap();
        assert!(words[1].start > 0.0, "sessiz kayıtta zamanlar metinden hesaplanır");
    }

    #[test]
    fn words_wait_for_the_pauses_in_the_recording() {
        // Virgülden sonra uzun susulur; ikinci yarı ancak ondan sonra başlar.
        let text = "Direnci iki katına çıkaralım, akım yarıya iniyor.";
        let sound = Sound::read(&speech(&["Direnci iki katına çıkaralım."], 3).0).unwrap();
        let rest = Sound::read(&speech(&["akım yarıya iniyor."], 4).0).unwrap();
        let mut samples = sound.samples.clone();
        samples.extend(vec![0; RATE as usize]);
        let second = samples.len() as f64 / f64::from(RATE) + 0.24;
        samples.extend(&rest.samples);
        let wav = Sound { rate: RATE, samples };
        let (_, words) = time(&wav.cut(0.0, wav.seconds()), text).unwrap();
        assert!((words[0].start - 0.24).abs() < 0.03, "{}", words[0].start);
        assert!((words[4].start - second).abs() < 0.05, "{} yerine {second}", words[4].start);
        assert!(words.windows(2).all(|pair| pair[0].start < pair[1].start));
    }

    #[test]
    fn parts_in_different_voices_become_one_recording() {
        let (first, second) = (speech(&["Bunu şöyle söyleriz."], 3).0, speech(&["Evet."], 4).0);
        let long = |wav: &[u8]| {
            let shape = Sound::read(wav).unwrap().shape().unwrap();
            (shape.from, shape.to - shape.from)
        };
        let (wav, shifts) = join(&[(first.clone(), 0.2), (second.clone(), 0.0)]).unwrap();
        let ((from, one), (start, two)) = (long(&first), long(&second));
        let whole = one + two + 0.2 + 4.0 * LEAD;
        assert!((seconds(&wav).unwrap() - whole).abs() < 0.03, "{whole}");
        assert!((shifts[0] + from - LEAD).abs() < 0.02);
        assert!((shifts[1] + start - (one + 0.2 + 3.0 * LEAD)).abs() < 0.03, "{shifts:?}");
        assert!(join(&[(b"ID3".to_vec(), 0.0)]).is_none());
    }

    #[test]
    fn another_rate_keeps_the_wave() {
        let wave = |rate: u32| {
            let at = move |i: u32| f64::from(i) / f64::from(rate) * 440.0 * std::f64::consts::TAU;
            Sound { rate, samples: (0..rate).map(|i| (at(i).sin() * 9000.0) as i16).collect() }
        };
        for rate in [24_000, 8_000] {
            let (made, wanted) = (wave(16_000).at_rate(rate), wave(rate));
            let pairs = made.samples.iter().zip(&wanted.samples).skip(50).take(7000);
            let off = pairs.map(|(a, b)| (i32::from(*a) - i32::from(*b)).abs()).max().unwrap();
            assert!(off < 200, "{rate}: {off}");
        }
    }

    #[test]
    fn wav_length_is_read_from_the_header() {
        let mut wav = b"RIFF\0\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0".to_vec();
        wav.extend(24_000u32.to_le_bytes());
        wav.extend(48_000u32.to_le_bytes());
        wav.extend([2, 0, 16, 0]);
        wav.extend(b"LIST\x03\0\0\0abc\0data");
        wav.extend(96_000u32.to_le_bytes());
        wav.extend(vec![0; 96_000]);
        assert_eq!(seconds(&wav), Some(2.0));
        assert_eq!(seconds(b"ID3"), None);
        assert_eq!(seconds(&wav[..30]), None);
    }

    /// Gerçek bir konuşma: Windows sesi cümlelerin ve sözcüklerin zamanını kendisi bildirir.
    #[cfg(windows)]
    #[test]
    fn a_real_voice_is_cut_at_the_right_places() {
        let Some(voice) = tts::voices().into_iter().find(|v| v.lang.starts_with("en")) else {
            eprintln!("Ingilizce ses kurulu degil, test atlandi");
            return;
        };
        let texts = [
            "The switch closes, and the lamp lights up at once.",
            "So what happens inside the wire?",
            "It is full of electrons.",
            "When the battery pushes, they all drift together; this flow is called current.",
            "Double the voltage and the current doubles too.",
        ];
        let whole = texts.join(" ");
        let speech = tts::open(&voice.id).unwrap()(&whole).unwrap();
        let mut at = 0;
        let starts: Vec<f64> = texts
            .iter()
            .map(|text| {
                let cue = speech.words.iter().find(|word| word.from as usize >= at).unwrap();
                at += text.len() + 1;
                cue.start
            })
            .collect();
        let pieces = split(&speech.wav, &texts).expect("gercek kayit ayrilamadi");
        for (i, piece) in pieces.iter().enumerate().take(4) {
            // Parçanın süresi, iki cümle başı arasından cümle sonundaki sessizlik kadar kısadır.
            let gap = starts[i + 1] - starts[i] - seconds(piece).unwrap();
            assert!((-0.1..1.0).contains(&gap), "{i}: {gap}");
        }
        let (_, words) = time(&speech.wav, &whole).unwrap();
        let mut off: Vec<f64> = speech
            .words
            .iter()
            .filter_map(|cue| {
                Some((words.iter().find(|w| w.from == cue.from)?.start - cue.start).abs())
            })
            .collect();
        off.sort_by(f64::total_cmp);
        eprintln!(
            "sozcuk sapmasi: ortanca {:.2}, en cok {:.2}",
            off[off.len() / 2],
            off[off.len() - 1]
        );
        assert!(off[off.len() / 2] < 0.15 && off[off.len() - 1] < 0.6, "{off:?}");
    }
}
