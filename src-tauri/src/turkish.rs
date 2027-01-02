//! Uygulamayla gelen Türkçe sesler: Yazgı (Erkam Kavak, Apache-2.0).
//!
//! Metin önce okunduğu gibi harflere çevrilir, sonra soluk soluk seslendirilir. Model arada bir sonu
//! yutar ya da uzun susar; böyle okumalar kayıttan anlaşılır ve başka bir tohumla yinelenir. Hepsi bu
//! bilgisayarda olur; internet ve anahtar istemez.

use okur_frontend::alphabet;
use yazgi::{FRAME, RATE, Yazgi};

use crate::error::{AppError, Code, Result};
use crate::model::WordCue;
use crate::narration::{self, LOUD, Sound};
use crate::reading::Reading;
use crate::tts::{self, Speech, SystemVoice};

/// Ses listesindeki kimliklerin başı ve sesler: modeldeki ve listedeki adları. İlki varsayılandır.
const ID: &str = "yazgi-";
const VOICES: [(&str, &str); 8] = [
    ("male-01", "Yazgı, erkek 1"),
    ("male-02", "Yazgı, erkek 2"),
    ("male-03", "Yazgı, erkek 3"),
    ("male-04", "Yazgı, erkek 4"),
    ("female-01", "Yazgı, kadın 1"),
    ("female-02", "Yazgı, kadın 2"),
    ("female-03", "Yazgı, kadın 3"),
    ("female-04", "Yazgı, kadın 4"),
];

/// Bir solukta okunan en uzun parça ve ardındakiyle birlikte okunacak kadar kısa parça (harf).
const LONG: usize = 300;
const SHORT: usize = 120;
/// Cümle sonunda ve cümle içinde bölünen yerde eklenen sessizlik (saniye).
const STOP: f64 = 0.35;
const REST: f64 = 0.2;
/// Kusurlu okunan parça en çok bu kadar kez okunur, sonra en az kusurlusu alınır.
const TRIES: u64 = 5;

pub struct Turkish {
    reading: Reading,
    model: Yazgi,
    voice: &'static str,
}

/// Okunan bir sözcük ve kayıtta başladığı an.
struct Said {
    word: String,
    start: f64,
}

pub fn voices() -> impl Iterator<Item = SystemVoice> {
    VOICES.iter().map(|(voice, name)| SystemVoice {
        id: format!("{ID}{voice}"),
        name: (*name).into(),
        lang: "tr-TR".into(),
    })
}

impl Turkish {
    /// Kimlik bu seslerden birinin değilse `None`.
    pub fn open(id: &str) -> Option<Result<Self>> {
        let id = id.strip_prefix(ID)?;
        let (voice, _) = VOICES.iter().find(|(voice, _)| *voice == id)?;
        let model = Yazgi::open().ok_or_else(|| AppError::new(Code::NoVoice, "yazgi acilamadi"));
        Some(model.map(|model| Self { reading: Reading::new(), model, voice }))
    }

    pub fn speak(&self, text: &str) -> Speech {
        let letters = self.reading.letters(text);
        let (mut samples, mut said) = (Vec::new(), Vec::new());
        for part in breaths(&letters) {
            let sound = self.breath(part);
            let begin = samples.len() as f64 / f64::from(RATE);
            let units: Vec<u16> = part.encode_utf16().collect();
            said.extend(sound.time(part).into_iter().map(|cue| Said {
                word: String::from_utf16_lossy(&units[cue.from as usize..cue.to as usize]),
                start: begin + cue.start,
            }));
            samples.extend(sound.samples);
        }
        if samples.is_empty() {
            samples.resize(RATE as usize / 2, 0);
        }
        let seconds = samples.len() as f64 / f64::from(RATE);
        Speech { wav: narration::wav(RATE, &samples), seconds, words: cues(text, &said, seconds) }
    }

    /// Tek parçayı, kusursuz bir okuma çıkana kadar okur.
    fn breath(&self, letters: &str) -> Sound {
        let rest = if letters.ends_with(['.', '!', '?']) { STOP } else { REST };
        let mut best: Option<(f64, Vec<f32>)> = None;
        for seed in 0..TRIES {
            let Some(take) = self.model.speak(letters, self.voice, seed) else { break };
            let spoken = take.frames.len() * FRAME;
            let sound = self.model.sound(&[take.frames, self.model.silence(rest)].concat());
            let fault = fault(&sound, spoken, letters) + f64::from(u8::from(!take.done));
            if best.as_ref().is_none_or(|(least, _)| fault < *least) {
                best = Some((fault, sound));
            }
            if fault == 0.0 {
                break;
            }
        }
        let sound = best.map(|(_, sound)| sound).unwrap_or_default();
        // Parçalar aynı yükseklikte duyulsun.
        let gain = LOUD / loudness(&levels(&sound)).max(LOUD / 3.0);
        let edge = |i: usize| (i.min(sound.len() - i) as f32 / (RATE / 100) as f32).min(1.0);
        let samples = sound.iter().enumerate();
        let samples = samples
            .map(|(i, s)| ((s * gain * edge(i)).clamp(-1.0, 1.0) * 32767.0) as i16)
            .collect();
        Sound { rate: RATE, samples }
    }
}

/// On milisaniyelik dilimlerin gücü.
fn levels(sound: &[f32]) -> Vec<f32> {
    let parts = sound.chunks(RATE as usize / 100);
    parts.map(|part| (part.iter().map(|s| s * s).sum::<f32>() / part.len() as f32).sqrt()).collect()
}

/// Konuşmanın gücü: sessizlikler ve tek tek patlamalar sayılmaz.
fn loudness(levels: &[f32]) -> f32 {
    let mut sorted = levels.to_vec();
    sorted.sort_by(f32::total_cmp);
    sorted.get(sorted.len() * 85 / 100).copied().unwrap_or_default()
}

/// Okumanın kusuru, sıfır kusursuz. `spoken`: modelin konuştuğu örnek sayısı, ardı eklenen sessizliktir.
fn fault(sound: &[f32], spoken: usize, letters: &str) -> f64 {
    let levels = levels(sound);
    let speech = loudness(&levels);
    let heard = |level: &f32| *level > speech * 0.05;
    let Some((first, last)) = levels.iter().position(heard).zip(levels.iter().rposition(heard))
    else {
        return 9.0;
    };
    let over = |value: f64, limit: f64| (value / limit - 1.0).max(0.0);

    // Son ses sönmeden biten okuma sözcüğün ortasında kesilmiştir.
    let end = (spoken / (RATE as usize / 100)).min(levels.len());
    let edge = levels[end.saturating_sub(4)..end].iter().copied().fold(0.0, f32::max);
    let cut = over(f64::from(edge), f64::from(speech) * 0.08);

    let gap = levels[first..=last].split(heard).map(<[f32]>::len).max().unwrap_or(0);
    let gap = over(gap as f64 / 100.0, 1.3);

    // Çok kısa okumada sözcük atlanmış, çok uzununda uydurulmuş ya da yinelenmiştir.
    let count = letters.chars().filter(|c| c.is_alphabetic()).count() as f64;
    let seconds = (last - first + 1) as f64 / 100.0;
    let pace = over(seconds, count * 0.115 + 1.0) + over(count * 0.05 - 0.2, seconds);
    cut.min(3.0) + gap + 3.0 * pace
}

/// Bir solukta okunacak parçalar: cümleler; çok uzun cümle virgüllerinden, o da yetmezse sözcük
/// arasından bölünür. Kısa cümle ardındakiyle birlikte okunur, model tek sözcükte tutuk kalır.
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_read_in_breaths() {
        let text = "evet. bu cümle tek başına okunacak kadar uzun olmasa da ardındakiyle birlikte rahatça okunur. \
             üçüncüsü ikisini tamamlar ve soluğu bitirir. son cümle de burada.";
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
    fn faulty_readings_are_noticed() {
        let wave = |seconds: f64, loud: f32| {
            (0..(seconds * f64::from(RATE)) as usize).map(move |i| (i as f32 * 0.05).sin() * loud)
        };
        let text = "bugün akımı birlikte öğreneceğiz.";
        let rest: Vec<f32> = wave(0.35, 0.0).collect();
        let take = |parts: &[(f64, f32)]| {
            let sound: Vec<f32> = parts.iter().flat_map(|&(long, loud)| wave(long, loud)).collect();
            fault(&[&sound[..], &rest].concat(), sound.len(), text)
        };
        assert_eq!(take(&[(1.0, 0.2), (0.3, 0.0), (1.0, 0.2), (0.1, 0.0)]), 0.0);
        assert!(take(&[(2.2, 0.2)]) > 0.0, "sonu kesilmiş");
        assert!(take(&[(1.0, 0.2), (2.0, 0.0), (1.0, 0.2), (0.1, 0.0)]) > 0.0, "uzun susmuş");
        assert!(take(&[(0.6, 0.2), (0.1, 0.0)]) > 0.0, "sözcük atlamış");
        assert!(take(&[(6.0, 0.2), (0.1, 0.0)]) > 0.0, "uydurmuş");
        assert!(take(&[(2.0, 0.0)]) > 0.0, "hiç konuşmamış");
    }

    #[test]
    fn the_turkish_voice_speaks_and_times_every_word() {
        let first = voices().next().unwrap();
        let voice = Turkish::open(&first.id).unwrap().unwrap();
        let text =
            "Merhaba! Bugün akımı öğreneceğiz. Gerilim 12 V ise akım ne olur, birlikte bulalım.";
        let speech = voice.speak(text);
        assert!((4.0..9.0).contains(&speech.seconds), "{}", speech.seconds);
        assert_eq!(speech.words.len(), tts::weigh(text).len());
        assert!(speech.words.windows(2).all(|pair| pair[0].start < pair[1].start));
        assert_eq!(narration::seconds(&speech.wav), Some(speech.seconds));
        assert_eq!(voice.speak(text).wav, speech.wav, "aynı metin aynı sesle okunur");
        assert!(voice.speak("…").seconds > 0.0);
    }

    #[test]
    fn every_listed_voice_is_in_the_model() {
        let model = Yazgi::open().unwrap();
        let mut listed: Vec<&str> = VOICES.iter().map(|(voice, _)| *voice).collect();
        listed.sort_unstable();
        assert!(model.voices().eq(listed));
        assert!(Turkish::open("okur").is_none() && Turkish::open("yazgi-yok").is_none());
    }
}
