//! Ders dosyası (`.pos`): bir yolculuğun hazır derslerini başka cihaza taşıyan zip arşivi.
//!
//! ```text
//! course.json                    yolculuğun planı ve dosyadaki derslerin listesi
//! <nn>/{notes,pictures,script,voice,game,quiz,task,chapters}.json  lesson.pdf  pages/<nn>.png
//! <nn>/lesson.mp4                tam dosyada
//! <nn>/voice/<nn>.wav            küçük dosyada: film alan cihazda yeniden çizilir
//! ```
//!
//! Hazırlayanın ilerlemesi, belgeleri, hedefi ve sınıf bilgisi dosyaya girmez. Dosya başkasından
//! geldiği için içe aktarırken yalnızca bilinen adlar, denetlenmiş biçimde okunur.

use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Seek, Write};
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::error::{AppError, Code, Result};
use crate::model::{Game, Journey, Make, Notes, Pictures, Script, Solo, SourceMode, Task, Voice};
use crate::pictures;
use crate::plan;
use crate::quiz::Question;
use crate::state::Piece;
use crate::store::{Store, read_json, write_file, write_json};
use crate::terms;
use crate::video::{self, Chapter};

pub const EXTENSION: &str = "pos";
const APP: &str = "path-of-50cr4735";
/// Eski sürümlerin okuyamayacağı bir değişiklikte bir artırılır.
const FORMAT: u32 = 1;
const PLAN: &str = "course.json";
const TASK: &str = "task.json";
const CHAPTERS: &str = "chapters.json";
/// Notlar, sahneler, oyun, sorular ve görev bundan çok kısadır.
const MAX_JSON: u64 = 8 << 20;
const MAX_MEDIA: u64 = 2 << 30;
/// Açılınca bundan daha çok büyüyen arşiv ders dosyası değildir.
const MAX_RATIO: u64 = 60;

#[derive(Serialize, Deserialize)]
struct Course {
    app: String,
    format: u32,
    /// Yolculuğun ilk hazırlandığı cihazdaki kimliği: güncel dosya gelince eskisi bundan tanınır.
    course: String,
    /// Dosyada bulunan dersler (0'dan başlar).
    lessons: Vec<usize>,
    journey: Value,
}

/// Dersin bütün parçaları hazır mı? Film bunlardan her zaman yeniden çizilebilir.
pub fn is_ready(store: &Store, id: &str, stage: usize) -> bool {
    store.stage_dir(id, stage).is_ok_and(|dir| {
        Piece::ALL.iter().all(|piece| dir.join(piece.file()).is_file()) && dir.join(TASK).is_file()
    })
}

/// Tek başına yapılan parça açılabilir mi? Videonun filmi de çizilmiş olmalıdır.
pub fn is_made(store: &Store, id: &str, solo: &Solo) -> bool {
    store.stage_dir(id, 0).is_ok_and(|dir| {
        solo.pieces().iter().all(|piece| dir.join(piece.file()).is_file())
            && (solo.kind != Make::Video || dir.join(video::FILE).is_file())
    })
}

/// Filmi de çizilmiş ders: dosyaya girebilir.
pub fn is_shareable(store: &Store, id: &str, stage: usize) -> bool {
    is_ready(store, id, stage) && store.stage_dir(id, stage).is_ok_and(|dir| is_filmed(&dir))
}

fn is_filmed(dir: &Path) -> bool {
    dir.join(video::FILE).is_file() && !video::is_stale(dir)
}

fn page_files(dir: &Path) -> Vec<PathBuf> {
    let mut pages: Vec<PathBuf> = fs::read_dir(dir.join("pages"))
        .map(|entries| entries.flatten().map(|entry| entry.path()).collect())
        .unwrap_or_default();
    pages.retain(|page| page.extension().is_some_and(|e| e == "png"));
    pages.sort();
    pages
}

// ---- Dışa aktarma -------------------------------------------------------------------

#[derive(Debug, Serialize)]
pub struct Lesson {
    title: String,
    /// Parçaları hazır ve filmi çizilmiş: dosyaya girebilir.
    ready: bool,
}

#[derive(Debug, Serialize)]
pub struct Overview {
    title: String,
    lessons: Vec<Lesson>,
    /// Videolu ve videosuz dosyanın yaklaşık boyu.
    full: u64,
    light: u64,
    /// Ders metinlerinde geçen, hazırlayana ait ad; yoksa boş.
    named: String,
    /// Eksik dersler bu cihazda hazırlanamaz (bkz. `Journey::sealed`).
    sealed: bool,
}

pub fn overview(store: &Store, id: &str, first_name: &str) -> Result<Overview> {
    let journey = store.journey(id)?;
    let size = |path: &Path| fs::metadata(path).map_or(0, |found| found.len());
    let (mut full, mut light, mut named) = (0, 0, false);
    let mut lessons = Vec::new();
    for (index, stage) in journey.stages.iter().enumerate() {
        let dir = store.stage_dir(id, index)?;
        let ready = is_shareable(store, id, index);
        if ready {
            let pages: u64 = page_files(&dir).iter().map(|page| size(page)).sum();
            let shared = pages + size(&dir.join(Piece::Pdf.file()));
            let voice: Voice = read_json(&dir.join(Piece::Voice.file()))?;
            let sound: u64 = voice.clips.iter().map(|clip| size(&dir.join(&clip.file))).sum();
            full += shared + size(&dir.join(video::FILE));
            light += shared + if voice.engine == "off" { 0 } else { sound };
            named |= texts(&dir).iter().any(|text| mentions(text, first_name));
        }
        lessons.push(Lesson { title: stage.title.clone(), ready });
    }
    Ok(Overview {
        title: journey.title.clone(),
        lessons,
        full,
        light,
        named: if named { first_name.trim().into() } else { String::new() },
        sealed: journey.sealed(),
    })
}

/// Öğrencinin okuyup duyacağı metinlerin dosyaları.
fn texts(dir: &Path) -> Vec<String> {
    let pieces = [Piece::Notes, Piece::Script, Piece::Game, Piece::Quiz].map(Piece::file);
    [&pieces[..], &[TASK, pictures::FILE]]
        .concat()
        .iter()
        .filter_map(|name| fs::read_to_string(dir.join(name)).ok())
        .collect()
}

fn mentions(text: &str, name: &str) -> bool {
    let name = name.split_whitespace().next().unwrap_or_default();
    name.chars().count() > 1 && text.split(|c: char| !c.is_alphanumeric()).any(|word| word == name)
}

struct Writer(ZipWriter<BufWriter<File>>);

impl Writer {
    fn json<T: Serialize>(&mut self, name: &str, value: &T) -> Result<()> {
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        self.0.start_file(name, options).map_err(broken)?;
        Ok(self.0.write_all(&serde_json::to_vec(value)?)?)
    }

    /// Film, sayfa ve PDF zaten sıkıştırılmıştır; yalnızca ses küçülür.
    fn media(&mut self, name: &str, path: &Path) -> Result<()> {
        let sound = path.extension().is_some_and(|e| e == "wav");
        let method = if sound { CompressionMethod::Deflated } else { CompressionMethod::Stored };
        let options = SimpleFileOptions::default().compression_method(method).large_file(true);
        self.0.start_file(name, options).map_err(broken)?;
        std::io::copy(&mut File::open(path)?, &mut self.0)?;
        Ok(())
    }
}

fn broken(error: zip::result::ZipError) -> AppError {
    match error {
        zip::result::ZipError::Io(error) => error.into(),
        other => AppError::new(Code::BadCourse, other.to_string()),
    }
}

/// Hazır dersleri `target` dosyasına yazar. `light`: filmler yerine sesler gider.
pub fn export(store: &Store, id: &str, target: &Path, light: bool) -> Result<()> {
    let mut temp = target.as_os_str().to_owned();
    temp.push(".tmp");
    let temp = PathBuf::from(temp);
    let written = write_course(store, id, &temp, light)
        .and_then(|()| fs::rename(&temp, target).map_err(Into::into));
    if written.is_err() {
        let _ = fs::remove_file(&temp);
    }
    written
}

fn write_course(store: &Store, id: &str, path: &Path, light: bool) -> Result<()> {
    let mut journey = store.journey(id)?;
    let mut lessons = Vec::new();
    for index in 0..journey.stages.len() {
        if is_shareable(store, id, index) {
            lessons.push(index);
        }
    }
    if lessons.is_empty() {
        return Err(AppError::new(Code::NotFound, "hazir ders yok"));
    }

    let course = journey.origin.take().unwrap_or_else(|| id.to_string());
    journey.make_shareable(&lessons);
    let mut zip = Writer(ZipWriter::new(BufWriter::new(File::create(path)?)));
    let plan = Course {
        app: APP.into(),
        format: FORMAT,
        course,
        lessons: lessons.clone(),
        journey: serde_json::to_value(&journey)?,
    };
    zip.json(PLAN, &plan)?;
    for index in lessons {
        write_lesson(&mut zip, &store.stage_dir(id, index)?, &format!("{:02}", index + 1), light)?;
    }
    zip.0.finish().map_err(broken)?.into_inner().map_err(|e| e.into_error())?.sync_all()?;
    Ok(())
}

fn write_lesson(zip: &mut Writer, dir: &Path, into: &str, light: bool) -> Result<()> {
    let name = |file: &str| format!("{into}/{file}");
    for file in
        [Piece::Notes.file(), Piece::Script.file(), Piece::Game.file(), Piece::Quiz.file(), TASK]
    {
        zip.json(&name(file), &read_json::<Value>(&dir.join(file))?)?;
    }
    // Görselsiz dersler de paylaşılır.
    if let Ok(pictures) = read_json::<Value>(&dir.join(pictures::FILE)) {
        zip.json(&name(pictures::FILE), &pictures)?;
    }
    let mut voice: Voice = read_json(&dir.join(Piece::Voice.file()))?;
    voice.problem = None;
    for (number, clip) in voice.clips.iter_mut().enumerate() {
        let sound = dir.join(&clip.file);
        clip.file = match light && !clip.file.is_empty() {
            true => format!("voice/{:02}.wav", number + 1),
            false => String::new(),
        };
        if !clip.file.is_empty() {
            zip.media(&name(&clip.file), &sound)?;
        }
    }
    zip.json(&name(Piece::Voice.file()), &voice)?;
    zip.media(&name(Piece::Pdf.file()), &dir.join(Piece::Pdf.file()))?;
    for (number, page) in page_files(dir).iter().enumerate() {
        zip.media(&name(&format!("pages/{:02}.png", number + 1)), page)?;
    }
    if !light {
        zip.json(&name(CHAPTERS), &video::chapters(dir))?;
        zip.media(&name(video::FILE), &dir.join(video::FILE))?;
    }
    Ok(())
}

// ---- İçe aktarma --------------------------------------------------------------------

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Added,
    /// Daha önce alınmış yolculuğun yeni dosyası geldi; ilerleme korundu.
    Updated,
    /// Yolculuk zaten bu cihazda hazırlanmış.
    Own,
}

#[derive(Debug, Serialize)]
pub struct Imported {
    pub id: String,
    pub title: String,
    pub outcome: Outcome,
    /// Dosyadan gelen dersler.
    pub lessons: Vec<usize>,
    /// Yerine bu dosya konan eski kopya: süren işleri bırakılır.
    pub replaced: Option<String>,
}

fn bad(detail: impl Into<String>) -> AppError {
    AppError::new(Code::BadCourse, detail)
}

/// `open`: öğretmen aldığı yolculuğun bütün derslerini sırayla yapmadan açabilir.
/// `release`: yerine yenisi konan yolculuğun açık dosyaları silinmeden önce bıraktırılır.
pub fn import(
    store: &Store,
    path: &Path,
    open: bool,
    release: impl FnOnce(&str),
) -> Result<Imported> {
    let size = fs::metadata(path)?.len();
    let mut zip =
        ZipArchive::new(BufReader::new(File::open(path)?)).map_err(|e| bad(e.to_string()))?;
    let unpacked = zip.decompressed_size().unwrap_or(0);
    if unpacked > u128::from(size.saturating_mul(MAX_RATIO)) {
        return Err(bad("arsiv beklenenden cok buyuyor"));
    }

    let plan: Value = read_entry(&mut zip, PLAN)?;
    if plan["app"] != APP {
        return Err(bad("ders dosyasi degil"));
    }
    if plan["format"].as_u64().is_none_or(|format| format > FORMAT.into()) {
        return Err(AppError::new(Code::NewerFile, "dosya daha yeni bir surumden"));
    }
    let Course { course, mut lessons, journey, .. } =
        serde_json::from_value(plan).map_err(|e| bad(e.to_string()))?;
    let mut journey: Journey = serde_json::from_value(journey).map_err(|e| bad(e.to_string()))?;
    lessons.sort_unstable();
    lessons.dedup();
    let total = journey.stages.len();
    let units: usize = journey.units.iter().map(|unit| unit.stage_count).sum();
    if lessons.is_empty()
        || lessons.last().is_some_and(|&last| last >= total)
        || total > plan::MAX_STAGES as usize
        || units != total
        || store.journey_dir(&course).is_err()
    {
        return Err(bad("yolculugun plani bozuk"));
    }

    let here = store.journeys();
    if let Some(own) = here.iter().find(|one| one.id == course) {
        let (id, title) = (own.id.clone(), own.title.clone());
        return Ok(Imported { id, title, outcome: Outcome::Own, lessons, replaced: None });
    }
    let before = here.into_iter().find(|one| one.origin.as_deref() == Some(course.as_str()));

    // Dosyadan gelen ilerleme, puan ve kimlik kullanılmaz.
    journey.make_shareable(&lessons);
    journey.id = uuid::Uuid::new_v4().to_string();
    journey.origin = Some(course);
    journey.open = open;
    journey.created_at = chrono::Utc::now().to_rfc3339();
    let dir = store.journey_dir(&journey.id)?;
    let placed = (|| {
        for &index in &lessons {
            let from = format!("{:02}", index + 1);
            read_lesson(&mut zip, &from, &store.stage_dir(&journey.id, index)?)?;
        }
        if let Some(before) = &before {
            carry_over(store, before, &mut journey, &lessons)?;
        }
        store.save_journey(&journey)
    })();
    if let Err(error) = placed {
        let _ = fs::remove_dir_all(dir);
        return Err(error);
    }
    let mut outcome = Outcome::Added;
    let replaced = before.map(|before| before.id);
    if let Some(id) = &replaced {
        release(id);
        store.delete_journey(id)?;
        outcome = Outcome::Updated;
    }
    Ok(Imported { id: journey.id, title: journey.title, outcome, lessons, replaced })
}

/// Yolculuğun önceki dosyasıyla yapılan ilerlemeyi ve yeni dosyada olmayan dersleri taşır.
fn carry_over(store: &Store, old: &Journey, new: &mut Journey, lessons: &[usize]) -> Result<()> {
    for (index, stage) in new.stages.iter_mut().enumerate() {
        let Some(known) = old.stages.get(index).filter(|known| known.title == stage.title) else {
            continue;
        };
        stage.progress = known.progress.clone();
        let from = store.stage_dir(&old.id, index)?;
        if !lessons.contains(&index) && from.is_dir() {
            copy_dir(&from, &store.stage_dir(&new.id, index)?)?;
        }
    }
    // Terimlerin ne kadar bilindiği de ilerlemedir.
    let learned = store.journey_dir(&old.id)?.join(terms::FILE);
    if learned.is_file() {
        fs::copy(learned, store.journey_dir(&new.id)?.join(terms::FILE))?;
    }
    new.xp = old.xp;
    new.created_at = old.created_at.clone();
    new.completed_at = old.completed_at.clone().filter(|_| new.done() == new.stages.len());
    Ok(())
}

/// Dosyaların yaşı korunur: filmin sesten yeni olduğu buradan anlaşılır.
fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)?.flatten() {
        let (source, target) = (entry.path(), to.join(entry.file_name()));
        if source.is_dir() {
            copy_dir(&source, &target)?;
        } else {
            fs::copy(&source, &target)?;
            File::options()
                .write(true)
                .open(&target)?
                .set_modified(fs::metadata(&source)?.modified()?)?;
        }
    }
    Ok(())
}

fn read_entry<T: DeserializeOwned>(
    zip: &mut ZipArchive<impl Read + Seek>,
    name: &str,
) -> Result<T> {
    let entry = zip.by_name(name).map_err(|_| bad(name))?;
    let mut text = Vec::new();
    entry.take(MAX_JSON + 1).read_to_end(&mut text).map_err(|e| bad(e.to_string()))?;
    if text.len() as u64 > MAX_JSON {
        return Err(bad(name));
    }
    serde_json::from_slice(&text).map_err(|e| bad(format!("{name}: {e}")))
}

/// Dosyayı diske açar. `magic`: türünü gösteren ilk baytlar ve yerleri.
fn unpack(
    zip: &mut ZipArchive<impl Read + Seek>,
    name: &str,
    target: &Path,
    magic: (usize, &[u8]),
) -> Result<()> {
    let mut entry = zip.by_name(name).map_err(|_| bad(name))?;
    let mut head = vec![0; magic.0 + magic.1.len()];
    entry.read_exact(&mut head).map_err(|_| bad(name))?;
    if &head[magic.0..] != magic.1 {
        return Err(bad(name));
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut file = File::create(target)?;
    file.write_all(&head)?;
    let copied = std::io::copy(&mut entry.by_ref().take(MAX_MEDIA), &mut file)?;
    if copied >= MAX_MEDIA { Err(bad(name)) } else { Ok(()) }
}

fn read_lesson(zip: &mut ZipArchive<impl Read + Seek>, from: &str, dir: &Path) -> Result<()> {
    let name = |file: &str| format!("{from}/{file}");
    /// Bilinen alanlar dışındakiler burada düşer.
    fn place<T: DeserializeOwned + Serialize>(
        zip: &mut ZipArchive<impl Read + Seek>,
        from: &str,
        dir: &Path,
        file: &str,
    ) -> Result<()> {
        let value: T = read_entry(zip, &format!("{from}/{file}"))?;
        write_json(&dir.join(file), &value)
    }
    place::<Notes>(zip, from, dir, Piece::Notes.file())?;
    place::<Script>(zip, from, dir, Piece::Script.file())?;
    place::<Game>(zip, from, dir, Piece::Game.file())?;
    place::<Vec<Question>>(zip, from, dir, Piece::Quiz.file())?;
    place::<Task>(zip, from, dir, TASK)?;
    if zip.index_for_name(&name(pictures::FILE)).is_some() {
        place::<Pictures>(zip, from, dir, pictures::FILE)?;
    }

    unpack(zip, &name(Piece::Pdf.file()), &dir.join(Piece::Pdf.file()), (0, b"%PDF"))?;
    for number in 1.. {
        let page = format!("pages/{number:02}.png");
        if zip.index_for_name(&name(&page)).is_none() {
            break;
        }
        unpack(zip, &name(&page), &dir.join(&page), (0, b"\x89PNG"))?;
    }

    let filmed = zip.index_for_name(&name(video::FILE)).is_some();
    let mut voice: Voice = read_entry(zip, &name(Piece::Voice.file()))?;
    for (number, clip) in voice.clips.iter_mut().enumerate() {
        // Dosya adı arşivden alınmaz: başka bir klasörü gösterebilir.
        clip.file = match filmed || clip.file.is_empty() {
            true => String::new(),
            false => format!("voice/{:02}.wav", number + 1),
        };
        if !clip.file.is_empty() {
            unpack(zip, &name(&clip.file), &dir.join(&clip.file), (0, b"RIFF"))?;
        }
    }
    write_json(&dir.join(Piece::Voice.file()), &voice)?;
    // Film sesten sonra yazılır, yoksa eskimiş sayılır.
    if filmed {
        let chapters: Vec<Chapter> = read_entry(zip, &name(CHAPTERS))?;
        write_file(&dir.join(CHAPTERS), &serde_json::to_vec_pretty(&chapters)?)?;
        unpack(zip, &name(video::FILE), &dir.join(video::FILE), (4, b"ftyp"))?;
    }
    Ok(())
}

/// Komut satırındaki ders dosyası: dosyaya çift tıklanınca Windows uygulamayı böyle açar.
pub fn in_arguments(arguments: impl IntoIterator<Item = impl Into<PathBuf>>) -> Option<PathBuf> {
    arguments.into_iter().skip(1).map(Into::into).find(|path: &PathBuf| {
        path.extension().is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION)) && path.is_file()
    })
}

impl Journey {
    /// Kişisel olan her şeyi siler. `lessons`: metinleri birlikte giden dersler.
    fn make_shareable(&mut self, lessons: &[usize]) {
        self.goal.clear();
        self.attachments.clear();
        self.audience = None;
        self.solo = None;
        self.origin = None;
        self.open = false;
        self.xp = 0;
        self.completed_at = None;
        for (index, stage) in self.stages.iter_mut().enumerate() {
            stage.progress = Default::default();
            stage.sources.clear();
            // Belgeden çıkarılan notlar yalnızca henüz yazılmamış ders için gerekir.
            if lessons.contains(&index) || self.source_mode == SourceMode::Strict {
                stage.source_notes.clear();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Attachment, Audience, Clip, FileKind, LOOK, Stage, Unit};
    use crate::store::testing::TempStore;

    fn journey(id: &str, titles: &[&str]) -> Journey {
        let stage = |title: &&str| Stage {
            title: title.to_string(),
            source_notes: "belgeden".into(),
            sources: vec![0],
            ..Default::default()
        };
        let mut journey: Journey = serde_json::from_value(serde_json::json!({
            "id": id, "title": "Kesirler", "topic": "Kesirler", "language": "tr",
            "from_level": 0, "to_level": 2, "days": 7, "minutes_per_day": 30,
            "created_at": "2026-01-01T00:00:00Z", "stages": [], "look": LOOK,
        }))
        .unwrap();
        journey.goal = "gizli hedef".into();
        journey.audience = Some(Audience { needs: "gizli not".into(), ..Default::default() });
        journey.attachments = vec![Attachment {
            id: "a".into(),
            name: "gizli.pdf".into(),
            kind: FileKind::Pdf,
            mime: String::new(),
            bytes: 1,
            chars: 0,
            pages: 1,
        }];
        journey.xp = 90;
        journey.stages = titles.iter().map(stage).collect();
        journey.stages[0].progress.video_done = true;
        journey.units = vec![Unit { stage_count: titles.len(), ..Default::default() }];
        journey
    }

    fn fill(store: &Store, id: &str, stage: usize, text: &str) {
        let dir = store.stage_dir(id, stage).unwrap();
        let notes = Notes { title: text.into(), ..Default::default() };
        write_json(&dir.join("notes.json"), &notes).unwrap();
        write_json(&dir.join("script.json"), &Script::default()).unwrap();
        write_json(&dir.join("game.json"), &Game::default()).unwrap();
        write_json(&dir.join("quiz.json"), &Vec::<Question>::new()).unwrap();
        write_json(&dir.join("task.json"), &Task::default()).unwrap();
        write_file(&dir.join("draft.json"), b"{}").unwrap();
        write_file(&dir.join("lesson.pdf"), b"%PDF-1.7").unwrap();
        write_file(&dir.join("pages/01.png"), b"\x89PNG....").unwrap();
        write_file(&dir.join("voice/abc.wav"), b"RIFF....").unwrap();
        let clip = Clip { file: "voice/abc.wav".into(), seconds: 2.0, words: vec![] };
        let voice = Voice { engine: "system".into(), clips: vec![clip], ..Default::default() };
        write_json(&dir.join("voice.json"), &voice).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        write_file(&dir.join("lesson.mp4"), b"\0\0\0\x18ftypisom").unwrap();
        write_json(&dir.join("chapters.json"), &Vec::<Chapter>::new()).unwrap();
    }

    fn entries(path: &Path) -> Vec<String> {
        let zip = ZipArchive::new(File::open(path).unwrap()).unwrap();
        zip.file_names().map(|name| name.unwrap().into_owned()).collect()
    }

    #[test]
    fn a_course_travels_without_anything_personal() {
        let (from, to) = (TempStore::new(), TempStore::new());
        from.0.save_journey(&journey("ders", &["Bir", "Iki"])).unwrap();
        fill(&from.0, "ders", 0, "ilk");
        let file = from.0.root().join("ders.pos");
        export(&from.0, "ders", &file, false).unwrap();

        let names = entries(&file);
        assert!(names.contains(&"01/lesson.mp4".to_string()));
        assert!(!names.iter().any(|n| n.ends_with(".wav") || n.contains("draft")), "{names:?}");
        let mut zip = ZipArchive::new(File::open(&file).unwrap()).unwrap();
        let plan: Value = read_entry(&mut zip, PLAN).unwrap();
        assert!(!plan.to_string().contains("gizli"), "{plan}");

        let made = import(&to.0, &file, false, |_| ()).unwrap();
        assert_eq!((made.outcome, made.lessons), (Outcome::Added, vec![0]));
        let taken = to.0.journey(&made.id).unwrap();
        assert_eq!(taken.origin.as_deref(), Some("ders"));
        assert!(taken.xp == 0 && !taken.open && !taken.stages[0].progress.video_done);
        assert_eq!(taken.stages[1].source_notes, "belgeden", "eksik ders hazirlanabilmeli");
        assert!(is_ready(&to.0, &made.id, 0) && !is_ready(&to.0, &made.id, 1));
        assert!(is_filmed(&to.0.stage_dir(&made.id, 0).unwrap()));

        // Yazdığı cihazda ikinci bir kopya oluşmaz.
        assert_eq!(import(&from.0, &file, false, |_| ()).unwrap().outcome, Outcome::Own);
        assert_eq!(from.0.journeys().len(), 1);
    }

    #[test]
    fn a_light_course_carries_the_voice_instead_of_the_film() {
        let (from, to) = (TempStore::new(), TempStore::new());
        from.0.save_journey(&journey("ders", &["Bir"])).unwrap();
        fill(&from.0, "ders", 0, "ilk");
        let file = from.0.root().join("ders.pos");
        export(&from.0, "ders", &file, true).unwrap();
        let made = import(&to.0, &file, true, |_| ()).unwrap();
        let dir = to.0.stage_dir(&made.id, 0).unwrap();
        assert!(!dir.join("lesson.mp4").exists());
        assert!(dir.join("voice/01.wav").is_file());
        assert!(to.0.journey(&made.id).unwrap().open);
    }

    #[test]
    fn a_newer_file_keeps_the_progress_and_the_older_lessons() {
        let (from, to) = (TempStore::new(), TempStore::new());
        let file = from.0.root().join("ders.pos");
        from.0.save_journey(&journey("ders", &["Bir", "Iki"])).unwrap();
        fill(&from.0, "ders", 0, "ilk");
        export(&from.0, "ders", &file, false).unwrap();
        let first = import(&to.0, &file, false, |_| ()).unwrap();
        to.0.update_journey(&first.id, |journey| {
            journey.stages[0].progress.completed_at = Some("x".into());
            journey.completed_at = Some("x".into());
            journey.xp = 55;
            Ok(())
        })
        .unwrap();

        fs::remove_dir_all(from.0.stage_dir("ders", 0).unwrap()).unwrap();
        fill(&from.0, "ders", 1, "yeni");
        export(&from.0, "ders", &file, false).unwrap();
        let second = import(&to.0, &file, false, |_| ()).unwrap();
        assert_eq!(second.outcome, Outcome::Updated);
        assert_eq!(to.0.journeys().len(), 1);
        let now = to.0.journey(&second.id).unwrap();
        assert!(now.stages[0].progress.completed_at.is_some() && now.xp == 55);
        assert!(now.completed_at.is_none(), "yeni ders henuz yapilmadi");
        assert!(is_ready(&to.0, &second.id, 0) && is_ready(&to.0, &second.id, 1));
        assert!(is_filmed(&to.0.stage_dir(&second.id, 0).unwrap()));
    }

    #[test]
    fn broken_and_hostile_files_leave_nothing_behind() {
        let (from, to) = (TempStore::new(), TempStore::new());
        from.0.save_journey(&journey("ders", &["Bir"])).unwrap();
        fill(&from.0, "ders", 0, "ilk");
        let file = from.0.root().join("ders.pos");
        let refuse = |code: Code| {
            assert_eq!(import(&to.0, &file, false, |_| ()).unwrap_err().code, code);
            assert_eq!(fs::read_dir(to.0.root().join("journeys")).unwrap().count(), 0);
        };
        fs::write(&file, b"zip degil").unwrap();
        refuse(Code::BadCourse);

        let plan = |format: u32, course: &str, lessons: &[usize], dir: &str| {
            let mut zip = Writer(ZipWriter::new(BufWriter::new(File::create(&file).unwrap())));
            let plan = Course {
                app: APP.into(),
                format,
                course: course.into(),
                lessons: lessons.into(),
                journey: serde_json::to_value(journey("ders", &["Bir"])).unwrap(),
            };
            zip.json(PLAN, &plan).unwrap();
            write_lesson(&mut zip, &from.0.stage_dir("ders", 0).unwrap(), dir, false).unwrap();
            zip.0.finish().unwrap().flush().unwrap();
        };
        plan(FORMAT + 1, "ders", &[0], "01");
        refuse(Code::NewerFile);
        for (course, lessons, dir) in [
            ("../ders", &[0][..], "01"),
            ("ders", &[1], "01"),
            ("ders", &[], "01"),
            ("ders", &[0], "../01"),
        ] {
            plan(FORMAT, course, lessons, dir);
            refuse(Code::BadCourse);
        }

        // Film yerine başka bir dosya konmuş.
        let film = from.0.stage_dir("ders", 0).unwrap().join("lesson.mp4");
        fs::write(&film, b"MZ program burada").unwrap();
        plan(FORMAT, "ders", &[0], "01");
        refuse(Code::BadCourse);
    }

    #[test]
    fn the_name_of_the_author_is_noticed() {
        assert!(mentions("Merhaba Ayşe, başlayalım", "Ayşe Nur"));
        assert!(mentions("Ayşe'nin", "Ayşe"));
        assert!(!mentions("Ayşegül geldi", "Ayşe") && !mentions("metin", ""));
    }

    #[test]
    fn only_course_files_are_taken_from_the_command_line() {
        let temp = TempStore::new();
        let file = temp.0.root().join("ders.POS");
        fs::write(&file, b"x").unwrap();
        let given = |path: &Path| in_arguments([Path::new("POS.exe"), path]);
        assert_eq!(given(&file), Some(file.clone()));
        assert_eq!(given(&temp.0.root().join("yok.pos")), None);
        assert_eq!(in_arguments([&file]), None, "programin kendi yolu sayilmaz");
    }
}
