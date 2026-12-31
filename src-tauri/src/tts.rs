//! Ders videosunun seslendirmesi.
//!
//! Windows sesleri hangi sözcüğün ne zaman okunduğunu da söyler. Gemini sesinde ve
//! sessiz (yalnız altyazılı) videoda bu zamanlar metnin uzunluğundan hesaplanır.

use serde::Serialize;

use crate::error::{AppError, Code, Result};
use crate::model::{Lang, Settings, VoiceEngine, WordCue};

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
    let fits = |voice: &&SystemVoice| Lang::from_locale(&voice.lang) == lang && speaks(voice, lang);
    let system = voices
        .iter()
        .filter(fits)
        .find(|voice| voice.id == settings.system_voice)
        .or_else(|| voices.iter().find(fits))
        .cloned()
        .map(Engine::System);
    let gemini = gemini.then_some(Engine::Gemini);
    match settings.voice_engine {
        VoiceEngine::Auto => system.or(gemini),
        VoiceEngine::System => system,
        VoiceEngine::Gemini => gemini,
        VoiceEngine::Off => None,
    }
    .unwrap_or(Engine::Off)
}

/// `Lang::from_locale` bilinmeyen dilleri İngilizce sayar; ses için bu kabul edilmez.
fn speaks(voice: &SystemVoice, lang: Lang) -> bool {
    voice.lang.to_ascii_lowercase().starts_with(lang.code())
}

/// WAV dosyasının süresi.
pub fn wav_seconds(wav: &[u8]) -> Option<f64> {
    if wav.get(..4)? != b"RIFF" || wav.get(8..12)? != b"WAVE" {
        return None;
    }
    let u32_at = |at: usize| Some(u32::from_le_bytes(wav.get(at..at + 4)?.try_into().ok()?));
    let (mut at, mut rate) = (12, 0);
    loop {
        let size = u32_at(at + 4)? as usize;
        match wav.get(at..at + 4)? {
            b"fmt " => rate = u32_at(at + 16)?,
            b"data" if rate > 0 => {
                // Akıştan gelen dosyalarda boyut alanı doldurulmamış olabilir.
                let bytes = size.min(wav.len() - at - 8);
                return Some(bytes as f64 / f64::from(rate));
            }
            _ => {}
        }
        at += 8 + size + size % 2;
    }
}

/// Seslendirme yokken metnin rahatça okunabileceği süre.
pub fn reading_seconds(text: &str, lang: Lang) -> f64 {
    let chars = text.chars().filter(|c| !c.is_whitespace()).count() as f64;
    (chars / lang.reading_speed() + 1.5).max(4.0)
}

/// Sözcük zamanlarını uzunluk ve noktalama ağırlığıyla süreye dağıtır.
pub fn estimate(text: &str, seconds: f64) -> Vec<WordCue> {
    let mut words: Vec<(u32, u32, f64)> = Vec::new();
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
            let weight = if pause > 0.0 {
                pause
            } else if cjk {
                3.0
            } else {
                1.0
            };
            match words.last_mut() {
                Some(word) if pause > 0.0 || (open && !cjk) => {
                    word.1 = end;
                    word.2 += weight;
                }
                _ => words.push((at, end, weight)),
            }
            open = !cjk;
        }
        at = end;
    }
    let total: f64 = words.iter().map(|w| w.2).sum();
    let mut elapsed = 0.0;
    words
        .into_iter()
        .map(|(from, to, weight)| {
            let start = elapsed / total * seconds;
            elapsed += weight;
            WordCue { start, from, to }
        })
        .collect()
}

pub use system::{install_voice, speak, voices};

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

    /// Bitene kadar bekler; ayrı bir iş parçacığında çağrılmalıdır.
    pub fn speak(voice_id: &str, text: &str) -> Result<Speech> {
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
            options.SetSpeakingRate(0.96)?;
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
        let seconds =
            wav_seconds(&wav).ok_or_else(|| AppError::new(Code::NoVoice, "ses okunamadi"))?;
        let words = if words.is_empty() { estimate(text, seconds) } else { words };
        Ok(Speech { wav, seconds, words })
    }

    /// Windows'un kendi konuşma paketini kurar. Yönetici onayını (UAC) Windows ister;
    /// ilerleme açılan pencerede görünür. Kurulum bitene kadar bekler.
    pub fn install_voice(lang: Lang) -> Result<()> {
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
                "dism /online /add-capability /capabilityname:Language.{name}~~~{}~0.0.1.0 /norestart",
                lang.bcp47()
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

    pub fn speak(_voice_id: &str, _text: &str) -> Result<Speech> {
        Err(AppError::new(Code::NoVoice, "bu sistemde henuz desteklenmiyor"))
    }

    pub fn install_voice(_lang: Lang) -> Result<()> {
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
    fn wav_length_is_read_from_the_header() {
        let mut wav = b"RIFF\0\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0".to_vec();
        wav.extend(24_000u32.to_le_bytes());
        wav.extend(48_000u32.to_le_bytes());
        wav.extend([2, 0, 16, 0]);
        wav.extend(b"LIST\x03\0\0\0abc\0data");
        wav.extend(96_000u32.to_le_bytes());
        wav.extend(vec![0; 96_000]);
        assert_eq!(wav_seconds(&wav), Some(2.0));
        assert_eq!(wav_seconds(b"ID3"), None);
        assert_eq!(wav_seconds(&wav[..30]), None);
    }

    #[cfg(windows)]
    #[test]
    fn windows_voices_report_when_each_word_is_spoken() {
        let Some(voice) = voices().into_iter().find(|v| v.lang.starts_with("en")) else {
            eprintln!("Ingilizce ses kurulu degil, test atlandi");
            return;
        };
        let text = "Hello there, brave learner.";
        let speech = speak(&voice.id, text).unwrap();
        assert!(speech.wav.starts_with(b"RIFF"));
        assert!((0.8..6.0).contains(&speech.seconds), "{}", speech.seconds);
        let read: Vec<&str> =
            speech.words.iter().map(|w| &text[w.from as usize..w.to as usize]).collect();
        assert_eq!(read[0], "Hello");
        assert!(read.contains(&"learner"), "{read:?}");
        assert!(speech.words.last().unwrap().start < speech.seconds);
        assert!(speak("yok", text).is_err());
    }
}
