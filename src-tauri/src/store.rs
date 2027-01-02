//! Diskteki kayıtlar. Her şey kullanıcının kendi klasöründe, okunabilir JSON olarak durur.
//!
//! ```text
//! profile.json  settings.json  activity.json
//! journeys/<id>/journey.json
//! journeys/<id>/files/<ek>
//! journeys/<id>/source.json  (yalnızca kaynağa bağlı yolculukta: belgenin bölümleri)
//! journeys/<id>/stages/<n>/{notes,script,voice,game,quiz,task}.json  lesson.pdf  lesson.mp4
//! ```

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::error::{AppError, Code, Result};
use crate::model::{Activity, Journey, LOOK, Profile, Settings, Voice};
use crate::state::Piece;

pub struct Store {
    root: PathBuf,
    /// Oku-değiştir-yaz adımlarının birbirini ezmesini önler.
    write_lock: Mutex<()>,
}

impl Store {
    pub fn open(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(root.join("journeys"))?;
        let store = Self { root, write_lock: Mutex::new(()) };
        store.refresh_looks();
        Ok(store)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn profile(&self) -> Option<Profile> {
        read_json(&self.root.join("profile.json")).ok()
    }

    pub fn save_profile(&self, profile: &Profile) -> Result<()> {
        write_json(&self.root.join("profile.json"), profile)
    }

    pub fn settings(&self) -> Option<Settings> {
        read_json(&self.root.join("settings.json")).ok()
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<()> {
        write_json(&self.root.join("settings.json"), settings)
    }

    pub fn activity(&self) -> Activity {
        read_json(&self.root.join("activity.json")).unwrap_or_default()
    }

    pub fn touch_activity(&self, today: chrono::NaiveDate) -> Result<Activity> {
        let activity = self.activity().after(today);
        write_json(&self.root.join("activity.json"), &activity)?;
        Ok(activity)
    }

    /// Kimlik arayüzden geldiği için yol olarak kullanılmadan önce denetlenir.
    pub fn journey_dir(&self, id: &str) -> Result<PathBuf> {
        let safe = !id.is_empty()
            && id.len() <= 64
            && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
        if !safe {
            return Err(AppError::invalid("gecersiz yolculuk kimligi"));
        }
        Ok(self.root.join("journeys").join(id))
    }

    pub fn stage_dir(&self, id: &str, stage: usize) -> Result<PathBuf> {
        Ok(self.journey_dir(id)?.join("stages").join(format!("{:02}", stage + 1)))
    }

    pub fn journey(&self, id: &str) -> Result<Journey> {
        read_json(&self.journey_dir(id)?.join("journey.json")).map(Journey::upgraded)
    }

    pub fn save_journey(&self, journey: &Journey) -> Result<()> {
        let dir = self.journey_dir(&journey.id)?;
        fs::create_dir_all(&dir)?;
        write_json(&dir.join("journey.json"), journey)
    }

    pub fn update_journey<T>(
        &self,
        id: &str,
        change: impl FnOnce(&mut Journey) -> Result<T>,
    ) -> Result<(Journey, T)> {
        let _guard = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut journey = self.journey(id)?;
        let value = change(&mut journey)?;
        self.save_journey(&journey)?;
        Ok((journey, value))
    }

    /// En son başlatılan yolculuk önce gelir. Okunamayan klasörler atlanır.
    pub fn journeys(&self) -> Vec<Journey> {
        let Ok(entries) = fs::read_dir(self.root.join("journeys")) else {
            return Vec::new();
        };
        let mut journeys: Vec<Journey> = entries
            .flatten()
            .filter_map(|entry| read_json(&entry.path().join("journey.json")).ok())
            .map(Journey::upgraded)
            .collect();
        journeys.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        journeys
    }

    /// Eski görünümle çizilmiş videolar ve ders notları silinir. Dersin metni ve sesi durduğu
    /// için basamak açılınca yapay zekaya sorulmadan yeni görünümle yeniden çizilirler.
    fn refresh_looks(&self) {
        for mut journey in self.journeys() {
            if journey.look >= LOOK {
                continue;
            }
            for index in 0..journey.stages.len() {
                let Ok(dir) = self.stage_dir(&journey.id, index) else { continue };
                let has = |piece: Piece| dir.join(piece.file()).is_file();
                // Dosyadan gelen dersin sesi yalnızca filmin içinde olabilir.
                let heard = read_json::<Voice>(&dir.join(Piece::Voice.file())).is_ok_and(|voice| {
                    let there = |file: &str| !file.is_empty() && dir.join(file).is_file();
                    voice.engine == "off" || voice.clips.iter().all(|clip| there(&clip.file))
                });
                if has(Piece::Script) && heard {
                    let _ = fs::remove_file(dir.join(crate::video::FILE));
                }
                if has(Piece::Notes) {
                    let _ = fs::remove_file(dir.join(Piece::Pdf.file()));
                    let _ = fs::remove_dir_all(dir.join("pages"));
                }
            }
            journey.look = LOOK;
            let _ = self.save_journey(&journey);
        }
    }

    pub fn delete_journey(&self, id: &str) -> Result<()> {
        let dir = self.journey_dir(id)?;
        if !dir.join("journey.json").is_file() {
            return Err(AppError::new(Code::NotFound, "yolculuk bulunamadi"));
        }
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}

pub fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    Ok(serde_json::from_slice(&fs::read(path)?)?)
}

pub fn write_json<T: Serialize + ?Sized>(path: &Path, value: &T) -> Result<()> {
    write_file(path, &serde_json::to_vec_pretty(value)?)
}

/// Yarım kalan yazma eski dosyayı bozmasın: önce geçici dosya, sonra yer değiştirme.
pub fn write_file(path: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut temp = path.as_os_str().to_owned();
    temp.push(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let temp = PathBuf::from(temp);
    let written = (|| {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&temp, path)
    })();
    if written.is_err() {
        let _ = fs::remove_file(&temp);
    }
    Ok(written?)
}

#[cfg(test)]
pub mod testing {
    use super::*;

    /// Test bitince silinen geçici klasör.
    pub struct TempStore(pub Store);

    impl TempStore {
        pub fn new() -> Self {
            let root = std::env::temp_dir().join(format!("pos-test-{}", uuid::Uuid::new_v4()));
            Self(Store::open(root).unwrap())
        }
    }

    impl Drop for TempStore {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(self.0.root());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::testing::TempStore;
    use super::*;
    use crate::model::{Lang, Stage};

    fn journey(id: &str, created_at: &str) -> Journey {
        Journey {
            id: id.into(),
            title: "Baslik".into(),
            tagline: String::new(),
            topic: "Konu".into(),
            goal: String::new(),
            language: Lang::Tr,
            from_level: 0,
            to_level: 2,
            days: 7,
            minutes_per_day: 30,
            created_at: created_at.into(),
            attachments: vec![],
            source_mode: Default::default(),
            units: vec![],
            stages: vec![Stage::default(); 3],
            xp: 0,
            completed_at: None,
            look: LOOK,
            audience: None,
            open: false,
            origin: None,
            solo: None,
        }
    }

    #[test]
    fn journeys_round_trip_and_sort_newest_first() {
        let temp = TempStore::new();
        temp.0.save_journey(&journey("eski", "2026-01-01T00:00:00Z")).unwrap();
        temp.0.save_journey(&journey("yeni", "2026-02-01T00:00:00Z")).unwrap();
        let ids: Vec<_> = temp.0.journeys().into_iter().map(|j| j.id).collect();
        assert_eq!(ids, ["yeni", "eski"]);

        let (updated, ()) = temp
            .0
            .update_journey("yeni", |j| {
                j.xp = 40;
                Ok(())
            })
            .unwrap();
        assert_eq!(updated.xp, 40);
        assert_eq!(temp.0.journey("yeni").unwrap().xp, 40);

        temp.0.delete_journey("eski").unwrap();
        assert_eq!(temp.0.journeys().len(), 1);
    }

    #[test]
    fn lessons_drawn_with_an_old_look_are_cleared_once() {
        let temp = TempStore::new();
        let old = Journey { look: 1, ..journey("eski", "2026-01-01T00:00:00Z") };
        temp.0.save_journey(&old).unwrap();
        temp.0.save_journey(&journey("yeni", "2026-02-01T00:00:00Z")).unwrap();
        let drawn = ["lesson.mp4", "lesson.pdf", "pages/01.png"];
        let kept = ["notes.json", "script.json", "voice.json", "voice/01.wav", "quiz.json"];
        let fill = |id: &str, stage: usize, names: &[&str]| {
            let dir = temp.0.stage_dir(id, stage).unwrap();
            names.iter().for_each(|name| write_file(&dir.join(name), b"{}").unwrap());
        };
        for id in ["eski", "yeni"] {
            fill(id, 0, &[&drawn[..], &kept[..]].concat());
        }
        // Yeniden çizilemeyecek olan olduğu gibi kalır.
        fill("eski", 1, &["lesson.mp4", "lesson.pdf"]);

        let again = Store::open(temp.0.root().to_path_buf()).unwrap();
        let there = |id: &str, stage: usize, name: &str| {
            again.stage_dir(id, stage).unwrap().join(name).exists()
        };
        assert!(drawn.iter().all(|name| !there("eski", 0, name)));
        assert!(kept.iter().all(|name| there("eski", 0, name)));
        assert!(there("eski", 1, "lesson.mp4") && there("eski", 1, "lesson.pdf"));
        assert!(drawn.iter().all(|name| there("yeni", 0, name)));
        assert_eq!(again.journey("eski").unwrap().look, LOOK);

        // Yenilenen ders sonraki açılışta silinmez.
        write_file(&again.stage_dir("eski", 0).unwrap().join("lesson.mp4"), b"yeni").unwrap();
        let later = Store::open(temp.0.root().to_path_buf()).unwrap();
        assert!(later.stage_dir("eski", 0).unwrap().join("lesson.mp4").is_file());
    }

    #[test]
    fn ids_cannot_escape_the_data_folder() {
        let temp = TempStore::new();
        for id in ["", "..", "../x", "a/b", "a\\b", "C:", "."] {
            assert!(temp.0.journey_dir(id).is_err(), "{id:?} kabul edilmemeli");
        }
    }

    #[test]
    fn a_failed_change_leaves_the_file_untouched() {
        let temp = TempStore::new();
        temp.0.save_journey(&journey("bir", "2026-01-01T00:00:00Z")).unwrap();
        let result = temp.0.update_journey("bir", |j| -> Result<()> {
            j.xp = 999;
            Err(AppError::invalid("vazgec"))
        });
        assert!(result.is_err());
        assert_eq!(temp.0.journey("bir").unwrap().xp, 0);
    }
}
