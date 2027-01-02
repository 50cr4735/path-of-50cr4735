//! Ders videosunun seslendirmesi.
//!
//! Bilgisayardaki sesler (uygulamayla gelen Türkçe sesler ve Windows sesleri) hangi sözcüğün ne
//! zaman okunduğunu da söyler. Gemini sesinde ve sessiz (yalnız altyazılı) videoda bu zamanlar
//! metnin uzunluğundan hesaplanır. Anlatımda başka dilde geçen sözleri o dilin sesi okur.

use std::collections::HashMap;

use serde::Serialize;

use crate::error::{AppError, Code, Result};
use crate::model::{Foreign, Lang, Settings, VoiceEngine, WordCue};
use crate::narration;
use crate::turkish::{self, Turkish};

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SystemVoice {
    pub id: String,
    pub name: String,
    /// BCP 47 etiketi, ör. `tr-TR`.
    pub lang: String,
}

pub struct Speech {
    pub wav: Vec<u8>,
    pub seconds: f64,
    pub words: Vec<WordCue>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Engine {
    System(SystemVoice),
    Gemini,
    Off,
}

/// Ayarlara, kurulu seslere ve Gemini anahtarına göre kullanılacak sesi seçer.
pub fn choose(settings: &Settings, lang: Lang, voices: &[SystemVoice], gemini: bool) -> Engine {
    let system = speaker(voices, lang.bcp47(), &settings.system_voice);
    let system = system.cloned().map(Engine::System);
    let gemini = gemini.then_some(Engine::Gemini);
    match settings.voice_engine {
        VoiceEngine::Auto => system.or(gemini),
        VoiceEngine::System => system,
        VoiceEngine::Gemini => gemini,
        VoiceEngine::Off => None,
    }
    .unwrap_or(Engine::Off)
}

/// Etiketin dili: `en-GB` için `en`.
fn primary(tag: &str) -> String {
    tag.split('-').next().unwrap_or_default().to_ascii_lowercase()
}

pub fn same_language(a: &str, b: &str) -> bool {
    primary(a) == primary(b)
}

/// Dili konuşan ses: önce kullanıcının seçtiği, sonra aynı ülkenin sesi, sonra herhangi biri.
pub fn speaker<'a>(voices: &'a [SystemVoice], lang: &str, chosen: &str) -> Option<&'a SystemVoice> {
    let fits = || voices.iter().filter(|voice| same_language(&voice.lang, lang));
    fits()
        .find(|voice| voice.id == chosen)
        .or_else(|| fits().find(|voice| voice.lang.eq_ignore_ascii_case(lang)))
        .or_else(|| fits().next())
}

/// Windows'un konuşma paketi sunduğu diller. Kurulum komutuna yalnızca bu listedeki adlar girer.
const PACKAGES: &str = "en-US tr-TR de-DE ru-RU zh-CN fr-FR es-ES it-IT pt-BR ja-JP ko-KR ar-SA nl-NL \
    pl-PL sv-SE nb-NO da-DK fi-FI el-GR cs-CZ hu-HU ro-RO bg-BG uk-UA he-IL hi-IN id-ID vi-VN th-TH \
    hr-HR sk-SK sl-SI ca-ES ms-MY ta-IN";

/// Dilin Windows'taki konuşma paketi.
pub fn package(lang: &str) -> Option<&'static str> {
    let fits = || PACKAGES.split_whitespace().filter(|tag| same_language(tag, lang));
    fits().find(|tag| tag.eq_ignore_ascii_case(lang)).or_else(|| fits().next())
}

/// Anlatımdaki `[en: good morning]` işaretlerini ayırır: temiz metin ve başka dilde söylenenler.
/// Filmlerinkini arayüz ayırır (`ui/js/lab/stage.js`, `unmark`).
pub fn unmark(text: &str, line: usize) -> (String, Vec<Foreign>) {
    let tag = |rest: &str| {
        let (lang, _) = rest.split_once(':')?;
        let mut parts = lang.split('-');
        let plain = |part: &str| part.chars().all(|c| c.is_ascii_alphanumeric());
        let known = parts.next().is_some_and(|first| {
            (2..=3).contains(&first.len()) && first.chars().all(|c| c.is_ascii_lowercase())
        }) && parts.all(|part| (2..=8).contains(&part.len()) && plain(part));
        known.then(|| lang.to_string())
    };
    let (mut out, mut found) = (String::with_capacity(text.len()), Vec::new());
    let (mut rest, mut open): (&str, Option<(u32, String)>) = (text, None);
    let long = |text: &str| text.encode_utf16().count() as u32;
    while let Some(at) = rest.find(['[', ']']) {
        out.push_str(&rest[..at]);
        let mark = &rest[at..at + 1];
        rest = &rest[at + 1..];
        match (mark, tag(rest), &open) {
            ("[", Some(lang), None) => {
                rest = rest[lang.len() + 1..].trim_start();
                open = Some((long(&out), lang));
            }
            ("]", _, Some((from, lang))) => {
                found.push(Foreign { line, from: *from, to: long(&out), lang: lang.clone() });
                open = None;
            }
            _ => out.push_str(mark),
        }
    }
    out.push_str(rest);
    found.retain(|one| one.from < one.to);
    (out, found)
}

/// Seslendirme yokken metnin rahatça okunabileceği süre.
pub fn reading_seconds(text: &str, lang: Lang) -> f64 {
    let chars = text.chars().filter(|c| !c.is_whitespace()).count() as f64;
    (chars / lang.reading_speed() + 1.5).max(4.0)
}

/// Seslendirilen bir sözcük: metindeki UTF-16 yeri, harf sayısı ve ardındaki duraklamanın ağırlığı.
pub struct Word {
    pub from: u32,
    pub to: u32,
    pub letters: f64,
    pub pause: f64,
}

/// Metni sözcüklere ayırır. Rakam ve işaretler okunuşları kadar yer tutar; noktalama önceki
/// sözcüğe aittir.
pub fn weigh(text: &str) -> Vec<Word> {
    let mut words: Vec<Word> = Vec::new();
    let (mut at, mut open) = (0, false);
    for c in text.chars() {
        let end = at + c.len_utf16() as u32;
        let pause = match c {
            ',' | ';' | '，' | '、' | '；' => 2.5,
            '.' | '!' | '?' | ':' | '…' | '。' | '！' | '？' | '：' => 5.0,
            _ => 0.0,
        };
        let cjk = matches!(c, '\u{3400}'..='\u{9fff}');
        if c.is_whitespace() {
            open = false;
        } else {
            let letters = match c {
                _ if pause > 0.0 => 0.0,
                _ if cjk => 3.0,
                '0'..='9' => 3.5,
                '%' | '=' | '+' | '×' | '÷' | '√' | '²' | '³' | '°' => 5.0,
                _ if c.is_alphabetic() => 1.0,
                _ => 0.3,
            };
            match words.last_mut() {
                Some(word) if pause > 0.0 || (open && !cjk) => {
                    word.to = end;
                    word.letters += letters;
                    word.pause += pause;
                }
                _ => words.push(Word { from: at, to: end, letters, pause }),
            }
            open = !cjk;
        }
        at = end;
    }
    // Sayının içindeki ayraç ("0,5", "1.000") duraklatmaz, okunur.
    let units: Vec<u16> = text.encode_utf16().collect();
    for word in &mut words {
        let inner = &units[word.from as usize..word.to as usize];
        let digit = |unit: &u16| (48..58).contains(unit);
        let held =
            inner.windows(3).filter(|w| digit(&w[0]) && !digit(&w[1]) && digit(&w[2])).count();
        if held > 0 {
            word.letters += 3.0 * held as f64;
            word.pause = if inner.last().is_some_and(digit) { 0.0 } else { word.pause.min(5.0) };
        }
    }
    words
}

/// Metnin okunurken tuttuğu yer, harf olarak.
pub fn letters(text: &str) -> f64 {
    weigh(text).iter().map(|word| word.letters).sum()
}

/// Sözcük zamanlarını uzunluk ve noktalama ağırlığıyla süreye dağıtır.
pub fn estimate(text: &str, seconds: f64) -> Vec<WordCue> {
    let words = weigh(text);
    let total: f64 = words.iter().map(|word| word.letters + word.pause).sum();
    let mut elapsed = 0.0;
    words
        .into_iter()
        .map(|Word { from, to, letters, pause }| {
            let start = elapsed / total * seconds;
            elapsed += letters + pause;
            WordCue { start, from, to }
        })
        .collect()
}

/// Dilin sesini bilgisayara kurar. Yönetici onayını sistem ister.
pub fn install_voice(lang: &str) -> Result<()> {
    system::install_voice(package(lang).ok_or_else(|| AppError::new(Code::NoVoice, lang))?)
}

/// Bir metni okuyan ses.
pub type Speaker = Box<dyn Fn(&str) -> Result<Speech>>;

/// Bilgisayardaki sesler. Uygulamanın kendi sesleri başta durur: dil için ilk uygun ses seçilir.
pub fn voices() -> Vec<SystemVoice> {
    turkish::voices().chain(system::voices()).collect()
}

/// Windows seslerinin hızı: ders anlatırken ve başka dildeki sözü öğrenen için söylerken.
const PACE: f64 = 0.96;
const SLOW: f64 = 0.85;

/// Sesi hazırlar. Okuma bitene kadar beklettiği için ayrı bir iş parçacığında kullanılmalıdır.
pub fn open(voice_id: &str) -> Result<Speaker> {
    open_at(voice_id, PACE)
}

fn open_at(voice_id: &str, pace: f64) -> Result<Speaker> {
    if let Some(voice) = Turkish::open(voice_id) {
        let voice = voice?;
        return Ok(Box::new(move |text| Ok(voice.speak(text))));
    }
    let id = voice_id.to_string();
    Ok(Box::new(move |text| system::speak(&id, text, pace)))
}

/// Dersin sesi ve derste geçen öbür dillerin sesleri.
pub struct Reader {
    own: Speaker,
    guests: HashMap<String, Speaker>,
}

/// Metnin tek sesle okunan parçası.
#[derive(Debug, PartialEq)]
struct Part<'a> {
    text: &'a str,
    /// Metindeki UTF-16 yeri.
    at: u32,
    lang: Option<&'a str>,
}

impl Reader {
    /// `guests`: başka dillerin etiketleri ve sesleri.
    pub fn open(own: &SystemVoice, guests: &[(String, SystemVoice)]) -> Result<Self> {
        let guest =
            |(lang, voice): &(String, SystemVoice)| Ok((lang.clone(), open_at(&voice.id, SLOW)?));
        Ok(Self { own: open(&own.id)?, guests: guests.iter().map(guest).collect::<Result<_>>()? })
    }

    /// Sesi olmayan dildeki sözü dersin sesi okur. `foreign`: bu metindeki sözler.
    pub fn speak(&self, text: &str, foreign: &[&Foreign]) -> Result<Speech> {
        let known: Vec<&Foreign> =
            foreign.iter().copied().filter(|one| self.guests.contains_key(&one.lang)).collect();
        let parts = parts(text, &known);
        if parts.iter().all(|part| part.lang.is_none()) {
            return (self.own)(text);
        }
        let (mut wavs, mut cues) = (Vec::new(), Vec::new());
        for (i, part) in parts.iter().enumerate() {
            let last = part.text.trim_end_matches(['"', '\'', '”', '’', ')']).chars().next_back();
            let rest = match last {
                _ if i + 1 == parts.len() => 0.1,
                Some('.' | '!' | '?' | '…' | ':' | '。' | '！' | '？') => 0.35,
                Some(',' | ';' | '，') => 0.2,
                _ => 0.1,
            };
            let speech = match part.lang.and_then(|lang| self.guests.get(lang)) {
                Some(guest) => guest(part.text)?,
                // Cümle yarıda kalmış gibi değil, sürecekmiş gibi okunsun.
                None if last.is_some_and(char::is_alphanumeric) && i + 1 < parts.len() => {
                    (self.own)(&format!("{},", part.text))?
                }
                None => (self.own)(part.text)?,
            };
            wavs.push((speech.wav, rest));
            cues.push(speech.words);
        }
        let failed = || AppError::new(Code::NoVoice, "sesler birlestirilemedi");
        let (wav, shifts) = narration::join(&wavs).ok_or_else(failed)?;
        let mut words: Vec<WordCue> = Vec::new();
        for ((part, cues), shift) in parts.iter().zip(cues).zip(shifts) {
            let long = part.text.encode_utf16().count() as u32;
            words.extend(cues.into_iter().filter(|cue| cue.from < long).map(|cue| WordCue {
                start: (cue.start + shift).max(0.0),
                from: part.at + cue.from,
                to: part.at + cue.to.min(long),
            }));
        }
        let seconds = narration::seconds(&wav).ok_or_else(failed)?;
        Ok(Speech { wav, seconds, words })
    }
}

/// Metni seslere göre böler. Bitişik noktalama önündeki parçada kalır, sözü olmayan parça atılır.
fn parts<'a>(text: &'a str, foreign: &[&'a Foreign]) -> Vec<Part<'a>> {
    // UTF-16 yerinden bayt yerine.
    let byte = |unit: u32| {
        let mut at = 0;
        let found = text.char_indices().find(|(_, c)| {
            let here = at >= unit;
            at += c.len_utf16() as u32;
            here
        });
        found.map_or(text.len(), |(byte, _)| byte)
    };
    let mut spans: Vec<(usize, usize, Option<&str>)> = Vec::new();
    let mut from = 0;
    for one in foreign {
        let (start, end) = (byte(one.from).max(from), byte(one.to));
        if start < end {
            spans.extend([(from, start, None), (start, end, Some(one.lang.as_str()))]);
            from = end;
        }
    }
    spans.push((from, text.len(), None));
    for i in 1..spans.len() {
        let piece = &text[spans[i].0..spans[i].1];
        let marks = piece.find(|c: char| c.is_whitespace() || c.is_alphanumeric());
        let marks = marks.unwrap_or(piece.len());
        spans[i - 1].1 += marks;
        spans[i].0 += marks;
    }
    let mut made = Vec::with_capacity(spans.len());
    for (from, to, lang) in spans {
        let open = |c: char| c.is_whitespace() || "\"'“‘„«([".contains(c);
        let piece = text[from..to].trim_start();
        let from = to - piece.len();
        let piece = if to < text.len() { piece.trim_end_matches(open) } else { piece.trim_end() };
        if piece.contains(char::is_alphanumeric) {
            let at = text[..from].encode_utf16().count() as u32;
            made.push(Part { text: piece, at, lang });
        }
    }
    made
}

#[cfg(windows)]
mod system {
    use windows::Media::Core::SpeechCue;
    use windows::Media::SpeechSynthesis::SpeechSynthesizer;
    use windows::Storage::Streams::DataReader;
    use windows::core::{HSTRING, Interface, PCWSTR, w};

    use super::*;

    fn failed(error: windows::core::Error) -> AppError {
        AppError::new(Code::NoVoice, error.message())
    }

    pub fn voices() -> Vec<SystemVoice> {
        let list = || -> windows::core::Result<Vec<SystemVoice>> {
            SpeechSynthesizer::AllVoices()?
                .into_iter()
                .map(|voice| {
                    Ok(SystemVoice {
                        id: voice.Id()?.to_string(),
                        name: voice.DisplayName()?.to_string(),
                        lang: voice.Language()?.to_string(),
                    })
                })
                .collect()
        };
        list().unwrap_or_default()
    }

    pub fn speak(voice_id: &str, text: &str, pace: f64) -> Result<Speech> {
        let voice = SpeechSynthesizer::AllVoices()
            .map_err(failed)?
            .into_iter()
            .find(|voice| voice.Id().is_ok_and(|id| id == voice_id))
            .ok_or_else(|| AppError::new(Code::NoVoice, voice_id))?;
        let (wav, words) = (|| -> windows::core::Result<_> {
            let synthesizer = SpeechSynthesizer::new()?;
            synthesizer.SetVoice(&voice)?;
            let options = synthesizer.Options()?;
            options.SetIncludeWordBoundaryMetadata(true)?;
            options.SetSpeakingRate(pace)?;
            let stream = synthesizer.SynthesizeTextToStreamAsync(&HSTRING::from(text))?.join()?;

            let size = stream.Size()? as u32;
            let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
            reader.LoadAsync(size)?.join()?;
            let mut wav = vec![0u8; size as usize];
            reader.ReadBytes(&mut wav)?;

            let mut words = Vec::new();
            for track in stream.TimedMetadataTracks()? {
                for cue in track.Cues()? {
                    let cue: SpeechCue = cue.cast()?;
                    let from = cue.StartPositionInInput()?.Value()?.max(0) as u32;
                    let to = cue.EndPositionInInput()?.Value()?.max(0) as u32 + 1;
                    let start = cue.StartTime()?.Duration as f64 / 1e7;
                    words.push(WordCue { start, from, to });
                }
            }
            Ok((wav, words))
        })()
        .map_err(failed)?;
        let seconds = narration::seconds(&wav)
            .ok_or_else(|| AppError::new(Code::NoVoice, "ses okunamadi"))?;
        let words = if words.is_empty() { estimate(text, seconds) } else { words };
        Ok(Speech { wav, seconds, words })
    }

    /// Windows'un kendi konuşma paketini kurar. Yönetici onayını (UAC) Windows ister;
    /// ilerleme açılan pencerede görünür. Kurulum bitene kadar bekler.
    pub fn install_voice(package: &str) -> Result<()> {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            GetExitCodeProcess, INFINITE, WaitForSingleObject,
        };
        use windows::Win32::UI::Shell::{
            SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW,
        };
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let capability = |name: &str| {
            format!(
                "dism /online /add-capability /capabilityname:Language.{name}~~~{package}~0.0.1.0 /norestart"
            )
        };
        // Konuşma paketi, dilin temel yazma paketine dayanır. Temel paket yeniden başlatma isterse
        // (3010) konuşma paketi yine de kurulmalı; bu yüzden "&&" değil "&".
        let command = format!("/c {} & {}", capability("Basic"), capability("TextToSpeech"));
        let command = HSTRING::from(command);
        let mut info = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS,
            lpVerb: w!("runas"),
            lpFile: w!("cmd.exe"),
            lpParameters: PCWSTR(command.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        // SAFETY: `info` doğru boyutla dolduruldu ve gösterdiği metinler çağrı boyunca yaşıyor;
        // süreç tanıtıcısı yalnızca burada kullanılıp kapatılıyor.
        let code = unsafe {
            ShellExecuteExW(&mut info).map_err(failed)?;
            let mut code = 0;
            WaitForSingleObject(info.hProcess, INFINITE);
            let read = GetExitCodeProcess(info.hProcess, &mut code);
            let _ = CloseHandle(info.hProcess);
            read.map_err(failed)?;
            code
        };
        // 3010: kuruldu, tamamlanması için yeniden başlatma gerekiyor.
        if matches!(code, 0 | 3010) {
            Ok(())
        } else {
            Err(AppError::new(Code::NoVoice, format!("DISM {code:#x}")))
        }
    }
}

#[cfg(not(windows))]
mod system {
    use super::*;

    pub fn voices() -> Vec<SystemVoice> {
        Vec::new()
    }

    pub fn speak(_voice_id: &str, _text: &str, _pace: f64) -> Result<Speech> {
        Err(AppError::new(Code::NoVoice, "bu sistemde henuz desteklenmiyor"))
    }

    pub fn install_voice(_package: &str) -> Result<()> {
        Err(AppError::new(Code::NoVoice, "bu sistemde henuz desteklenmiyor"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voice(id: &str, lang: &str) -> SystemVoice {
        SystemVoice { id: id.into(), name: id.into(), lang: lang.into() }
    }

    #[test]
    fn the_voice_always_matches_the_lesson_language() {
        let voices = [voice("zira", "en-US"), voice("tolga", "tr-TR"), voice("filiz", "tr-TR")];
        let mut settings = Settings::default();
        assert_eq!(
            choose(&settings, Lang::Tr, &voices, true),
            Engine::System(voice("tolga", "tr-TR"))
        );
        settings.system_voice = "filiz".into();
        assert_eq!(
            choose(&settings, Lang::Tr, &voices, true),
            Engine::System(voice("filiz", "tr-TR"))
        );
        // Türkçe ses seçiliyken Almanca ders Türkçe sesle okunmaz.
        assert_eq!(choose(&settings, Lang::De, &voices, true), Engine::Gemini);
        assert_eq!(choose(&settings, Lang::De, &voices, false), Engine::Off);
        assert_eq!(choose(&settings, Lang::En, &[voice("haruka", "ja-JP")], false), Engine::Off);
        settings.voice_engine = VoiceEngine::Off;
        assert_eq!(choose(&settings, Lang::Tr, &voices, true), Engine::Off);
    }

    #[test]
    fn estimated_words_use_utf16_positions_and_cover_the_text() {
        let text = "Işık hızlıdır, 😀 değil mi?";
        let units: Vec<u16> = text.encode_utf16().collect();
        let words = estimate(text, 10.0);
        let read: Vec<String> = words
            .iter()
            .map(|w| String::from_utf16(&units[w.from as usize..w.to as usize]).unwrap())
            .collect();
        assert_eq!(read, ["Işık", "hızlıdır,", "😀", "değil", "mi?"]);
        assert_eq!(words[0].start, 0.0);
        assert!(words.windows(2).all(|w| w[0].start < w[1].start));
        assert!(words.last().unwrap().start < 10.0);

        let chinese = estimate("你好，世界。", 3.0);
        assert_eq!(chinese.len(), 4);
        assert_eq!((chinese[1].from, chinese[1].to), (1, 3), "noktalama onceki harfe ait");
    }

    #[test]
    fn numbers_take_as_long_as_they_are_read() {
        let words = weigh("Sonuç 0,02 amper, yani 20.");
        let pauses: Vec<f64> = words.iter().map(|word| word.pause).collect();
        assert_eq!(pauses, [0.0, 0.0, 2.5, 0.0, 5.0], "sayının içindeki virgül duraklatmaz");
        assert!(words[1].letters > words[0].letters * 2.0);
        assert_eq!(words[4].letters, 7.0);
    }

    #[test]
    fn foreign_words_are_marked_and_given_to_their_own_voice() {
        let (text, found) = unmark(
            "Şöyle deriz: [en: I'm \"fine\" 😀]. Sonra “[fr-CA: merci]” de, [not: 5] kalsın.",
            2,
        );
        assert_eq!(text, "Şöyle deriz: I'm \"fine\" 😀. Sonra “merci” de, 5 kalsın.");
        let langs: Vec<(&str, usize)> = found.iter().map(|f| (&f.lang[..], f.line)).collect();
        assert_eq!(langs, [("en", 2), ("fr-CA", 2), ("not", 2)]);
        let found: Vec<&Foreign> = found.iter().take(2).collect();
        let parts = parts(&text, &found);
        let read: Vec<(&str, Option<&str>)> = parts.iter().map(|p| (p.text, p.lang)).collect();
        let wanted = [
            ("Şöyle deriz:", None),
            ("I'm \"fine\" 😀.", Some("en")),
            ("Sonra", None),
            ("merci”", Some("fr-CA")),
            ("de, 5 kalsın.", None),
        ];
        assert_eq!(read, wanted);
        let units: Vec<u16> = text.encode_utf16().collect();
        for part in &parts {
            let long = part.text.encode_utf16().count();
            let there = &units[part.at as usize..part.at as usize + long];
            assert_eq!(String::from_utf16_lossy(there), part.text);
        }
        for odd in ["a[1] = b[2]", "[EN: x]", "[en x", "bitmedi [en: x", "]"] {
            assert!(unmark(odd, 0).1.is_empty(), "{odd}");
        }
        assert_eq!(unmark("a[1]", 0).0, "a[1]");
    }

    #[test]
    fn only_known_packages_reach_the_installer() {
        assert_eq!(package("en-GB"), Some("en-US"));
        assert_eq!(package("fr"), Some("fr-FR"));
        assert_eq!(package("xx"), None);
        assert_eq!(package("de & calc"), None);
        assert!(install_voice("fr & calc").is_err());
    }

    #[test]
    fn one_line_is_read_in_two_voices() {
        let tone = |seconds: f64| {
            let wave = (0..(seconds * 16_000.0) as usize).map(|i| (i as f64 * 0.2).sin() * 5000.0);
            let silence = || std::iter::repeat_n(0, 3200);
            narration::wav(
                16_000,
                &silence().chain(wave.map(|s| s as i16)).chain(silence()).collect::<Vec<_>>(),
            )
        };
        let voice = |letter: f64| -> Speaker {
            Box::new(move |text| {
                let seconds = text.chars().count() as f64 * letter;
                Ok(Speech { wav: tone(seconds), seconds, words: estimate(text, seconds) })
            })
        };
        let reader = Reader { own: voice(0.1), guests: [("en".into(), voice(0.2))].into() };
        let (text, found) = unmark("Şöyle deriz: [en: good morning]. Şimdi sen söyle.", 0);
        let speech = reader.speak(&text, &found.iter().collect::<Vec<_>>()).unwrap();
        assert_eq!(speech.words.len(), weigh(&text).len());
        assert!(speech.words.windows(2).all(|w| w[0].start < w[1].start && w[0].to <= w[1].from));
        assert!((6.0..7.0).contains(&speech.seconds), "{}", speech.seconds);
        // Sesi olmayan dili dersin sesi okur.
        let (text, found) = unmark("Şöyle deriz: [fr: bonjour].", 0);
        let speech = reader.speak(&text, &found.iter().collect::<Vec<_>>()).unwrap();
        assert!((speech.seconds - 2.1).abs() < 0.01, "{}", speech.seconds);
    }

    #[cfg(windows)]
    #[test]
    fn windows_voices_report_when_each_word_is_spoken() {
        let Some(voice) = voices().into_iter().find(|v| v.lang.starts_with("en")) else {
            eprintln!("Ingilizce ses kurulu degil, test atlandi");
            return;
        };
        let text = "Hello there, brave learner.";
        let speech = system::speak(&voice.id, text, PACE).unwrap();
        assert!(speech.wav.starts_with(b"RIFF"));
        assert!((0.8..6.0).contains(&speech.seconds), "{}", speech.seconds);
        let read: Vec<&str> =
            speech.words.iter().map(|w| &text[w.from as usize..w.to as usize]).collect();
        assert_eq!(read[0], "Hello");
        assert!(read.contains(&"learner"), "{read:?}");
        assert!(speech.words.last().unwrap().start < speech.seconds);
        assert!(open("yok").unwrap()(text).is_err());
    }
}
