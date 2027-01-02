//! Yolculuğun terim listesi: işlenen her dersin sözlüğünden birikir. Listeden quiz burada, yapay
//! zekâya sorulmadan kurulur; bir terim iyi bilindikçe daha seyrek sorulur.

use std::collections::{BTreeMap, HashSet};

use rand::Rng;
use rand::seq::SliceRandom;
use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::model::{Journey, Lang, Notes, Term};
use crate::quiz::{Kind as Ask, Pair, Question, norm};
use crate::state::Piece;
use crate::store::{Store, read_json, write_json};

/// Yolculuğun klasöründeki dosya: her terimin arka arkaya kaç kez bilindiği.
pub const FILE: &str = "terms.json";
/// Bu kadar üst üste bilinen terim öğrenilmiş sayılır.
pub const KNOWN: u8 = 3;
/// Yanlış şıklar listeden seçildiği için daha az terimle soru kurulamaz.
pub const LEAST: usize = 4;
const PAIRS: usize = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Term,
    Word,
    Formula,
    Name,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Entry {
    pub term: String,
    pub meaning: String,
    pub kind: Kind,
    /// Terimin ilk geçtiği basamak (0'dan başlar).
    pub stage: usize,
    /// 0: daha bilinmedi, `KNOWN`: öğrenildi.
    pub level: u8,
}

pub fn kind(term: &Term) -> Kind {
    match term.kind.as_str() {
        "word" => Kind::Word,
        "formula" => Kind::Formula,
        "name" => Kind::Name,
        // Eski derslerin sözlüğünde tür yazmaz.
        _ if term.term.contains([' ', '(']) && term.term.contains('=') => Kind::Formula,
        _ => Kind::Term,
    }
}

/// Dersine başlanmış basamakların terimleri, ders sırasıyla. Aynı terim bir kez geçer.
pub fn list(store: &Store, journey: &Journey) -> Result<Vec<Entry>> {
    let levels = levels(store, &journey.id)?;
    let (mut entries, mut seen) = (Vec::new(), HashSet::new());
    for (index, stage) in journey.stages.iter().enumerate() {
        let progress = &stage.progress;
        let begun = progress.video_done || progress.notes_done || progress.completed_at.is_some();
        if !journey.open && !begun {
            continue;
        }
        let path = store.stage_dir(&journey.id, index)?.join(Piece::Notes.file());
        let Ok(notes) = read_json::<Notes>(&path) else { continue };
        for term in &notes.glossary {
            let (name, meaning) = (plain(&term.term), plain(&term.meaning));
            let key = norm(&name);
            if key.is_empty() || meaning.is_empty() || !seen.insert(key.clone()) {
                continue;
            }
            let level = levels.get(&key).copied().unwrap_or(0).min(KNOWN);
            entries.push(Entry { term: name, meaning, kind: kind(term), stage: index, level });
        }
    }
    Ok(entries)
}

fn levels(store: &Store, id: &str) -> Result<BTreeMap<String, u8>> {
    Ok(read_json(&store.journey_dir(id)?.join(FILE)).unwrap_or_default())
}

/// Bir sorunun sonucu: bilinen terim bir basamak ilerler, bilinmeyen başa döner.
pub fn learn(store: &Store, id: &str, judged: &[(String, bool)]) -> Result<()> {
    if judged.is_empty() {
        return Ok(());
    }
    let mut levels = levels(store, id)?;
    for (term, right) in judged {
        let level = levels.entry(norm(term)).or_default();
        *level = if *right { (*level + 1).min(KNOWN) } else { 0 };
    }
    write_json(&store.journey_dir(id)?.join(FILE), &levels)
}

fn plain(text: &str) -> String {
    let text = text.trim().trim_matches('`');
    let text = text.strip_prefix("**").and_then(|t| t.strip_suffix("**")).unwrap_or(text);
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

// ---- Quiz --------------------------------------------------------------------------

/// Soru metinleri dersin dilindedir: soran, söyleten, doğru mu diye soran.
struct Texts {
    which: &'static str,
    what: &'static str,
    write: &'static str,
    fits: &'static str,
    pair: &'static str,
}

fn texts(lang: Lang) -> Texts {
    let [which, what, write, fits, pair] = match lang {
        Lang::En => [
            "Which one is this? {}",
            "What does “{}” mean?",
            "Write what this is called: {}",
            "Does the meaning fit? {}",
            "Match each one with its meaning.",
        ],
        Lang::Tr => [
            "Bu hangisi? {}",
            "“{}” ne demek?",
            "Bunun adını yaz: {}",
            "Anlamı doğru mu? {}",
            "Her birini anlamıyla eşleştir.",
        ],
        Lang::De => [
            "Was ist das? {}",
            "Was bedeutet „{}“?",
            "Schreib auf, wie das heißt: {}",
            "Stimmt die Bedeutung? {}",
            "Ordne jedem seine Bedeutung zu.",
        ],
        Lang::Ru => [
            "Что это? {}",
            "Что значит «{}»?",
            "Напиши, как это называется: {}",
            "Верно ли объяснение? {}",
            "Подбери каждому его значение.",
        ],
        Lang::Zh => [
            "这是哪一个？{}",
            "“{}”是什么意思？",
            "写出它的名称：{}",
            "这个解释对吗？{}",
            "把每一项和它的意思配对。",
        ],
    };
    Texts { which, what, write, fits, pair }
}

/// Anlam, sorulan terimi içinde geçiriyorsa yeri boş bırakılır.
fn hidden(entry: &Entry) -> String {
    let (meaning, term) = (&entry.meaning, entry.term.as_str());
    let lower = |text: &str| text.chars().map(one_lower).collect::<String>();
    let (low, key) = (lower(meaning), lower(term));
    if key.chars().count() < 3 || !low.contains(&key) {
        return meaning.clone();
    }
    // Harf sayısı değişmediği için karakter sırası iki metinde aynıdır.
    let (chars, mut out, mut at) = (meaning.chars().collect::<Vec<_>>(), String::new(), 0);
    let (low, key): (Vec<char>, Vec<char>) = (low.chars().collect(), key.chars().collect());
    while at < chars.len() {
        if low[at..].starts_with(&key) {
            out.push('…');
            at += key.len();
        } else {
            out.push(chars[at]);
            at += 1;
        }
    }
    out
}

fn one_lower(c: char) -> char {
    match c {
        'İ' => 'i',
        'I' => 'ı',
        _ => c.to_lowercase().next().unwrap_or(c),
    }
}

/// Yazarak sorulabilecek kadar kısa ve harften oluşan terim.
fn typed(entry: &Entry) -> bool {
    let words = entry.term.split_whitespace().count();
    entry.kind != Kind::Formula
        && words <= 3
        && entry.term.chars().count() <= 26
        && entry.term.chars().all(|c| c.is_alphabetic() || matches!(c, ' ' | '-' | '\'' | '’'))
}

/// Yanlış şık olacak terimler: önce aynı türden olanlar.
fn others<'a>(all: &'a [Entry], entry: &Entry, rng: &mut impl Rng) -> Vec<&'a Entry> {
    let different = |one: &&Entry| {
        norm(&one.term) != norm(&entry.term) && norm(&one.meaning) != norm(&entry.meaning)
    };
    let mut found: Vec<&Entry> = all.iter().filter(different).collect();
    found.shuffle(rng);
    found.sort_by_key(|one| one.kind != entry.kind);
    let mut meanings = HashSet::new();
    found.retain(|one| meanings.insert(norm(&one.meaning)));
    found
}

/// Bir soru ve ölçtüğü terimler.
pub struct Made {
    pub question: Question,
    pub about: Vec<String>,
}

/// `chosen`: sorulacak terimler; `all`: şıkların seçildiği bütün liste. Az bilinenler önce sorulur.
pub fn quiz(
    all: &[Entry],
    chosen: &[Entry],
    count: usize,
    lang: Lang,
    rng: &mut impl Rng,
) -> Vec<Made> {
    let mut asked: Vec<&Entry> = chosen.iter().collect();
    asked.shuffle(rng);
    asked.sort_by_key(|entry| entry.level);
    asked.truncate(count);
    asked.shuffle(rng);

    let texts = texts(lang);
    let mut made = Vec::new();
    // Eşleştirme dört terimi birden sorar; yalnızca yeterince terim varsa bir kez kurulur.
    if asked.len() >= PAIRS + 2 {
        let mut meanings = HashSet::new();
        let fits =
            |one: &&Entry| one.term.chars().count() <= 40 && one.meaning.chars().count() <= 130;
        let pairs: Vec<&Entry> = asked
            .iter()
            .copied()
            .filter(fits)
            .filter(|one| meanings.insert(norm(&one.meaning)))
            .take(PAIRS)
            .collect();
        if pairs.len() == PAIRS {
            asked.retain(|entry| !pairs.iter().any(|one| std::ptr::eq(*one, *entry)));
            made.push(Made {
                about: pairs.iter().map(|one| one.term.clone()).collect(),
                question: Question {
                    kind: Ask::Match,
                    prompt: texts.pair.into(),
                    pairs: pairs
                        .iter()
                        .map(|one| Pair { left: one.term.clone(), right: hidden(one) })
                        .collect(),
                    ..Default::default()
                },
            });
        }
    }
    for (at, entry) in asked.into_iter().enumerate() {
        let wrong = others(all, entry, rng);
        if wrong.len() + 1 < LEAST {
            continue;
        }
        let about = hidden(entry);
        let ask = |pattern: &str, text: &str| pattern.replace("{}", text);
        let form = match at % 4 {
            1 if typed(entry) => 1,
            3 => 3,
            form => form % 3,
        };
        let question = match form {
            1 if typed(entry) => Question {
                kind: Ask::Text,
                prompt: ask(texts.write, &about),
                answers: vec![entry.term.clone()],
                ..Default::default()
            },
            2 => {
                let mut options: Vec<String> =
                    wrong[..3].iter().map(|one| one.meaning.clone()).collect();
                options.push(entry.meaning.clone());
                Question {
                    kind: Ask::Choice,
                    prompt: ask(texts.what, &entry.term),
                    options,
                    answers: vec![entry.meaning.clone()],
                    ..Default::default()
                }
            }
            3 => {
                let right = rng.random_bool(0.5);
                let meaning = if right { about } else { hidden(wrong[0]) };
                Question {
                    kind: Ask::TrueFalse,
                    prompt: ask(texts.fits, &format!("**{}**: {meaning}", entry.term)),
                    answers: vec![right.to_string()],
                    ..Default::default()
                }
            }
            _ => {
                let mut options: Vec<String> =
                    wrong[..3].iter().map(|one| one.term.clone()).collect();
                options.push(entry.term.clone());
                Question {
                    kind: Ask::Choice,
                    prompt: ask(texts.which, &about),
                    options,
                    answers: vec![entry.term.clone()],
                    ..Default::default()
                }
            }
        };
        let explanation = format!("**{}**: {}", entry.term, entry.meaning);
        made.push(Made {
            question: Question { explanation, ..question },
            about: vec![entry.term.clone()],
        });
    }
    made.shuffle(rng);
    made
}

#[cfg(test)]
mod tests {
    use rand::SeedableRng;
    use rand::rngs::StdRng;

    use super::*;
    use crate::model::{LOOK, Stage};
    use crate::quiz::QuizSession;
    use crate::store::testing::TempStore;

    fn term(term: &str, meaning: &str, kind: &str) -> Term {
        Term { term: term.into(), meaning: meaning.into(), kind: kind.into() }
    }

    fn journey(stages: usize) -> Journey {
        let mut journey: Journey = serde_json::from_value(serde_json::json!({
            "id": "yol", "title": "Fizik", "topic": "Fizik", "language": "tr",
            "from_level": 0, "to_level": 2, "days": 7, "minutes_per_day": 30,
            "created_at": "2026-01-01T00:00:00Z", "stages": [], "look": LOOK,
        }))
        .unwrap();
        journey.stages = vec![Stage::default(); stages];
        journey
    }

    fn entries(count: usize) -> Vec<Entry> {
        (0..count)
            .map(|n| {
                let letter = char::from(b'a' + n as u8);
                let kind = if n % 5 == 4 { Kind::Formula } else { Kind::Term };
                let term = if kind == Kind::Formula {
                    format!("{letter} = m × {n}")
                } else {
                    format!("terim{letter}")
                };
                Entry { meaning: format!("anlam {letter}"), term, kind, stage: 0, level: 0 }
            })
            .collect()
    }

    #[test]
    fn the_list_grows_with_the_lessons_that_were_begun() {
        let temp = TempStore::new();
        let mut journey = journey(3);
        let put = |stage: usize, glossary: Vec<Term>| {
            let path = temp.0.stage_dir("yol", stage).unwrap().join("notes.json");
            write_json(&path, &Notes { glossary, ..Default::default() }).unwrap();
        };
        put(0, vec![term("Kuvvet", "İtme ya da çekme.", "term"), term("F = m · a", "Kuvvet.", "")]);
        put(1, vec![term("**kuvvet**", "yinelenen", "term"), term("dog", "köpek", "word")]);
        put(2, vec![term("Newton", "Fizikçi", "name")]);
        let names = |journey: &Journey| -> Vec<(String, usize, Kind)> {
            let found = list(&temp.0, journey).unwrap();
            found.into_iter().map(|one| (one.term, one.stage, one.kind)).collect()
        };
        assert!(names(&journey).is_empty(), "derse baslanmadan terim gelmez");
        journey.stages[0].progress.notes_done = true;
        let first = [("Kuvvet".into(), 0, Kind::Term), ("F = m · a".into(), 0, Kind::Formula)];
        assert_eq!(names(&journey), first);
        journey.stages[1].progress.video_done = true;
        assert_eq!(names(&journey)[2..], [("dog".into(), 1, Kind::Word)], "ayni terim bir kez");
        journey.open = true;
        assert_eq!(names(&journey).len(), 4, "ogretmen hepsini gorur");
    }

    #[test]
    fn levels_rise_one_by_one_and_fall_to_zero() {
        let temp = TempStore::new();
        temp.0.save_journey(&journey(1)).unwrap();
        let level = || levels(&temp.0, "yol").unwrap().get("kuvvet").copied();
        for expected in [1, 2, 3, 3] {
            learn(&temp.0, "yol", &[("Kuvvet".into(), true)]).unwrap();
            assert_eq!(level(), Some(expected));
        }
        learn(&temp.0, "yol", &[("KUVVET".into(), false)]).unwrap();
        assert_eq!(level(), Some(0));
    }

    #[test]
    fn every_question_can_be_answered_and_asks_each_term_once() {
        for seed in 0..60 {
            let mut rng = StdRng::seed_from_u64(seed);
            let all = entries(4 + seed as usize % 12);
            let count = 10.min(all.len());
            let made = quiz(&all, &all, count, Lang::Tr, &mut rng);
            let mut about: Vec<_> = made.iter().flat_map(|one| one.about.clone()).collect();
            about.sort();
            let asked = about.len();
            about.dedup();
            assert_eq!((about.len(), asked), (count, count), "seed {seed}");
            for Made { question, .. } in &made {
                match question.kind {
                    Ask::Choice => {
                        assert_eq!(question.options.len(), 4);
                        let unique: HashSet<_> = question.options.iter().map(|o| norm(o)).collect();
                        assert_eq!(unique.len(), 4);
                        assert!(question.options.contains(&question.answers[0]));
                    }
                    Ask::Match => assert_eq!(question.pairs.len(), PAIRS),
                    Ask::Text => assert!(!question.answers[0].contains('='), "formul yazdirilmaz"),
                    Ask::TrueFalse => assert!(["true", "false"].contains(&&*question.answers[0])),
                    other => panic!("{other:?}"),
                }
            }
        }
    }

    #[test]
    fn weak_terms_come_first() {
        let mut all = entries(12);
        for entry in &mut all[..7] {
            entry.level = KNOWN;
        }
        let made = quiz(&all, &all, 5, Lang::En, &mut StdRng::seed_from_u64(3));
        let about: Vec<_> = made.iter().flat_map(|one| one.about.clone()).collect();
        assert!(all[7..].iter().all(|entry| about.contains(&entry.term)));
    }

    #[test]
    fn too_few_terms_make_no_quiz() {
        let all = entries(3);
        assert!(quiz(&all, &all, 5, Lang::En, &mut StdRng::seed_from_u64(1)).is_empty());
    }

    #[test]
    fn the_meaning_does_not_give_the_term_away() {
        let mut entry = entries(1).remove(0);
        (entry.term, entry.meaning) = ("İvme".into(), "ivme, hızın değişme oranıdır.".into());
        assert_eq!(hidden(&entry), "…, hızın değişme oranıdır.");
    }

    #[test]
    fn a_session_reports_what_was_known() {
        let all = entries(8);
        let mut rng = StdRng::seed_from_u64(5);
        let made = quiz(&all, &all, 8, Lang::Tr, &mut rng);
        let total = made.len();
        let mut session = QuizSession::terms("yol".into(), made, &mut rng);
        let mut judged = Vec::new();
        while let Some(question) = session.state().question {
            let answer = match question.kind {
                // Çiftlerin ilk ikisi yer değiştirir: yalnızca onlar bilinmemiş sayılır.
                Ask::Match if !question.retry => {
                    let mut rights = session.solution();
                    rights.swap(0, 1);
                    rights
                }
                _ => session.solution(),
            };
            session.answer(&answer).unwrap();
            judged.extend(session.judged().to_vec());
        }
        assert!(session.passed());
        assert_eq!(judged.len(), 8, "yinelenen soru ikinci kez sayilmaz");
        assert_eq!(
            judged.iter().filter(|(_, right)| !right).count(),
            if total < 8 { 2 } else { 0 }
        );
    }
}
