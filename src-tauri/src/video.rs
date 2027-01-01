//! Arayüzde çizilip sıkıştırılan ders videosunu parça parça alır ve MP4 olarak yazar.

use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::Engine;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};
use crate::mp4::{Audio, AudioCodec, Sample, Video, VideoCodec, write_mp4};
use crate::state::Piece;
use crate::store::{read_json, write_json};

pub const FILE: &str = "lesson.mp4";
const CHAPTERS: &str = "chapters.json";
/// Bir örneğin başlığı: boyut, süre (u32 LE) ve anahtar kare işareti.
const HEADER: usize = 9;
const TEMPORARY: [&str; 3] = [".v.tmp", ".a.tmp", ".mp4.tmp"];

/// Filmin bir bölümü: adı ve başladığı saniye.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Chapter {
    pub name: String,
    pub at: f64,
}

/// Hazır filmin bölümleri; film yoksa boş.
pub fn chapters(dir: &Path) -> Vec<Chapter> {
    if !dir.join(FILE).is_file() {
        return Vec::new();
    }
    read_json(&dir.join(CHAPTERS)).unwrap_or_default()
}

/// Film, dersin şimdiki sesinden önce mi çizilmiş? Yenisi çizilene kadar eskisi izlenebilir.
pub fn is_stale(dir: &Path) -> bool {
    let written = |file: &str| fs::metadata(dir.join(file)).and_then(|m| m.modified()).ok();
    match (written(FILE), written(Piece::Voice.file())) {
        (Some(film), Some(voice)) => film < voice,
        (film, _) => film.is_some(),
    }
}

/// Yeni filmi yerine koyar. Eskisi o anda izleniyorsa dosya kısa bir süre kilitli olabilir.
fn replace(temp: &Path, target: &Path) -> std::io::Result<()> {
    for _ in 0..8 {
        if fs::rename(temp, target).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    fs::rename(temp, target)
}

struct Track {
    path: PathBuf,
    file: BufWriter<File>,
    samples: Vec<Sample>,
}

impl Track {
    fn create(path: PathBuf) -> Result<Self> {
        let file = BufWriter::new(File::create(&path)?);
        Ok(Self { path, file, samples: Vec::new() })
    }

    /// Art arda dizilmiş örnekleri okur: `boyut | süre | anahtar | veri`.
    fn push(&mut self, mut batch: &[u8]) -> Result<()> {
        while !batch.is_empty() {
            let short = || AppError::invalid("video parcasi eksik");
            let header = batch.get(..HEADER).ok_or_else(short)?;
            let number = |at: usize| u32::from_le_bytes(header[at..at + 4].try_into().unwrap());
            let (size, duration, key) = (number(0), number(4), header[8] != 0);
            let end = HEADER + size as usize;
            self.file.write_all(batch.get(HEADER..end).ok_or_else(short)?)?;
            self.samples.push(Sample { size, duration, key });
            batch = &batch[end..];
        }
        Ok(())
    }

    fn reader(&mut self) -> Result<BufReader<File>> {
        self.file.flush()?;
        Ok(BufReader::new(File::open(&self.path)?))
    }
}

/// Yazılmakta olan video. Tamamlanmadan düşerse geçici dosyalar silinir.
pub struct Upload {
    pub id: String,
    pub journey: String,
    dir: PathBuf,
    video: Track,
    audio: Track,
}

#[derive(Debug, Deserialize)]
pub struct Format {
    width: u16,
    height: u16,
    timescale: u32,
    /// avc, vp9
    video: String,
    /// avcC kutusu (base64).
    #[serde(default)]
    video_config: String,
    #[serde(default)]
    vp9_level: u8,
    audio: Option<AudioFormat>,
}

#[derive(Debug, Deserialize)]
pub struct AudioFormat {
    /// aac, opus
    codec: String,
    /// AudioSpecificConfig (base64).
    #[serde(default)]
    config: String,
    #[serde(default)]
    pre_skip: u16,
    sample_rate: u32,
    channels: u16,
}

/// Çizim sürerken kapatılan uygulamanın yarım bıraktığı dosyaları siler.
fn sweep(dir: &Path) -> Result<()> {
    for entry in fs::read_dir(dir)?.flatten() {
        let name = entry.file_name();
        if TEMPORARY.iter().any(|end| name.to_string_lossy().ends_with(end)) {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

impl Upload {
    pub fn begin(journey: String, dir: &Path) -> Result<Self> {
        fs::create_dir_all(dir)?;
        sweep(dir)?;
        let id = uuid::Uuid::new_v4().simple().to_string();
        Ok(Self {
            video: Track::create(dir.join(format!("{id}.v.tmp")))?,
            audio: Track::create(dir.join(format!("{id}.a.tmp")))?,
            dir: dir.into(),
            id,
            journey,
        })
    }

    pub fn push(&mut self, audio: bool, batch: &[u8]) -> Result<()> {
        if audio { self.audio.push(batch) } else { self.video.push(batch) }
    }

    pub fn finish(mut self, format: &Format, chapters: &[Chapter]) -> Result<PathBuf> {
        let decode = |text: &str| {
            base64::engine::general_purpose::STANDARD
                .decode(text)
                .map_err(|e| AppError::invalid(e.to_string()))
        };
        if self.video.samples.is_empty() {
            return Err(AppError::invalid("video bos"));
        }
        let video = Video {
            codec: match format.video.as_str() {
                "avc" => VideoCodec::Avc(decode(&format.video_config)?),
                "vp9" => VideoCodec::Vp9 { level: format.vp9_level },
                other => return Err(AppError::invalid(other)),
            },
            width: format.width,
            height: format.height,
            timescale: format.timescale,
            samples: std::mem::take(&mut self.video.samples),
        };
        let audio = match &format.audio {
            Some(audio) if !self.audio.samples.is_empty() => Some(Audio {
                codec: match audio.codec.as_str() {
                    "aac" => AudioCodec::Aac(decode(&audio.config)?),
                    "opus" => AudioCodec::Opus { pre_skip: audio.pre_skip },
                    other => return Err(AppError::invalid(other)),
                },
                sample_rate: audio.sample_rate,
                channels: audio.channels,
                samples: std::mem::take(&mut self.audio.samples),
            }),
            _ => None,
        };

        let temp = self.dir.join(format!("{}.mp4.tmp", self.id));
        let target = self.dir.join(FILE);
        let written = (|| -> Result<()> {
            let mut out = BufWriter::new(File::create(&temp)?);
            write_mp4(
                &mut out,
                &video,
                &mut self.video.reader()?,
                audio.as_ref(),
                &mut self.audio.reader()?,
            )?;
            out.into_inner().map_err(|e| e.into_error())?.sync_all()?;
            replace(&temp, &target)?;
            write_json(&self.dir.join(CHAPTERS), &chapters)
        })();
        if written.is_err() {
            let _ = fs::remove_file(&temp);
        }
        written.map(|()| target)
    }
}

impl Drop for Upload {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.video.path);
        let _ = fs::remove_file(&self.audio.path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(data: &[u8], duration: u32, key: bool) -> Vec<u8> {
        let mut out = (data.len() as u32).to_le_bytes().to_vec();
        out.extend(duration.to_le_bytes());
        out.push(u8::from(key));
        out.extend(data);
        out
    }

    fn format() -> Format {
        serde_json::from_value(serde_json::json!({
            "width": 1280, "height": 720, "timescale": 30, "video": "vp9", "vp9_level": 31,
            "audio": {"codec": "opus", "pre_skip": 312, "sample_rate": 48000, "channels": 1},
        }))
        .unwrap()
    }

    #[test]
    fn batches_become_a_playable_file_and_leave_no_temporaries() {
        let dir = std::env::temp_dir().join(format!("pos-video-{}", uuid::Uuid::new_v4()));
        let mut upload = Upload::begin("j".into(), &dir).unwrap();
        let batch = [sample(b"kare-bir", 1, true), sample(b"kare-iki", 1, false)].concat();
        upload.push(false, &batch).unwrap();
        upload.push(true, &sample(b"ses", 960, true)).unwrap();
        assert!(upload.push(false, &batch[..5]).is_err());
        assert!(upload.push(false, &sample(b"yarim", 1, false)[..10]).is_err());

        let parts = [Chapter { name: "Giriş".into(), at: 0.0 }];
        let path = upload.finish(&format(), &parts).unwrap();
        assert_eq!(chapters(path.parent().unwrap()), parts);
        let bytes = fs::read(&path).unwrap();
        assert_eq!(&bytes[4..8], b"ftyp");
        let has = |needle: &[u8]| bytes.windows(needle.len()).any(|w| w == needle);
        assert!(has(b"kare-birkare-iki") && has(b"ses") && has(b"vp09") && has(b"Opus"));
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2, "gecici dosya kalmamali");

        // Ses filmden sonra yenilendiyse film eskidir.
        let voice = dir.join(Piece::Voice.file());
        assert!(is_stale(&dir), "sesi silinen film");
        fs::write(&voice, "{}").unwrap();
        let age = |path: &Path, seconds| {
            let time = std::time::SystemTime::now() - Duration::from_secs(seconds);
            File::options().write(true).open(path).unwrap().set_modified(time).unwrap();
        };
        age(&path, 60);
        assert!(is_stale(&dir));
        age(&voice, 120);
        assert!(!is_stale(&dir));
        fs::remove_file(voice).unwrap();

        // Uygulama birden kapanınca geriye yalnızca dosyalar kalır, `Drop` çalışmaz.
        std::mem::forget(Upload::begin("j".into(), &dir).unwrap());
        fs::write(dir.join("notes.json.1.tmp"), "baska bir yazma").unwrap();
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 5);
        let abandoned = Upload::begin("j".into(), &dir).unwrap();
        assert_eq!(
            fs::read_dir(&dir).unwrap().count(),
            5,
            "eski iki dosya silinip yenileri acilir"
        );
        fs::remove_file(dir.join("notes.json.1.tmp")).unwrap();
        assert!(abandoned.finish(&format(), &[]).is_err(), "bos video yazilmaz");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        let _ = fs::remove_dir_all(dir);
    }
}
