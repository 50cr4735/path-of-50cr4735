//! Deneme modu: internet ve anahtar gerektirmeyen, elle yazılmış örnek yolculuk.
//!
//! Yapay zeka değildir. Konu ne olursa olsun aynı üç basamağı verir ve görevde
//! yalnızca bir şey gönderilip gönderilmediğine bakar; arayüz bunu açıkça söyler.

use serde_json::{Value, json};

use super::{Part, Request};
use crate::error::{AppError, Code, Result};
use crate::model::Lang;

/// Görev metninin "bir şey yazılmış" sayılması için gereken en az uzunluk.
const MIN_WORK_CHARS: usize = 60;

fn course(lang: Lang) -> Result<Value> {
    let text = match lang {
        Lang::En => include_str!("../../demo/en.json"),
        Lang::Tr => include_str!("../../demo/tr.json"),
        Lang::De => include_str!("../../demo/de.json"),
        Lang::Ru => include_str!("../../demo/ru.json"),
        Lang::Zh => include_str!("../../demo/zh.json"),
    };
    Ok(serde_json::from_str(text)?)
}

pub async fn complete(request: &Request) -> Result<String> {
    // Yükleme ekranı gerçek kullanımdaki gibi görünsün diye kısa bir bekleme.
    tokio::time::sleep(std::time::Duration::from_millis(900)).await;
    reply(request)
}

fn reply(request: &Request) -> Result<String> {
    let course = course(request.lang)?;
    let stage = &course["stages"][request.stage % 3];
    let value = match request.name {
        "plan" => course["plan"].clone(),
        "notes" => stage["notes"].clone(),
        "script" => stage["script"].clone(),
        "assessment" => json!({"questions": stage["questions"], "task": stage["task"]}),
        "review" => review(&course["review"], &stage["task"]["criteria"], &request.parts),
        other => return Err(AppError::new(Code::Provider, other)),
    };
    Ok(value.to_string())
}

fn review(texts: &Value, criteria: &Value, parts: &[Part]) -> Value {
    // İlk ve son parça istemdir; arada kullanıcının gönderdikleri vardır.
    let work = parts.get(1..parts.len().saturating_sub(1)).unwrap_or_default();
    let enough = work.iter().any(|part| match part {
        Part::Text(text) => {
            let weight: usize = text.chars().map(|c| if c > '\u{2e80}' { 3 } else { 1 }).sum();
            weight >= MIN_WORK_CHARS
        }
        _ => true,
    });
    let text = &texts[if enough { "approved" } else { "rejected" }];
    let results: Vec<Value> = criteria
        .as_array()
        .into_iter()
        .flatten()
        .map(|c| json!({"criterion": c, "met": enough, "comment": text["comment"]}))
        .collect();
    json!({
        "criteria": results,
        "score": if enough { 80 } else { 20 },
        "approved": enough,
        "headline": text["headline"],
        "feedback": text["feedback"],
        "next_steps": text["next_steps"],
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::prompts::{
        Assessment, Plan, SCENE_KINDS, check_assessment, check_notes, check_plan, check_script,
    };
    use crate::model::{Notes, Script, Verdict};
    use crate::quiz;

    const LANGS: [Lang; 5] = [Lang::En, Lang::Tr, Lang::De, Lang::Ru, Lang::Zh];

    fn ask<T: serde::de::DeserializeOwned>(
        lang: Lang,
        stage: usize,
        name: &'static str,
        parts: Vec<Part>,
    ) -> T {
        let request =
            Request { system: String::new(), parts, name, schema: Value::Null, lang, stage };
        serde_json::from_str(&reply(&request).unwrap()).unwrap()
    }

    #[test]
    fn the_sample_course_is_complete_in_every_language() {
        for lang in LANGS {
            let mut plan: Plan = ask(lang, 0, "plan", vec![]);
            check_plan(&mut plan).unwrap();
            for stage in 0..3 {
                let place = format!("{lang:?} {stage}");
                let mut notes: Notes = ask(lang, stage, "notes", vec![]);
                check_notes(&mut notes).unwrap();
                assert_eq!(notes.sections.len(), 3, "{place}");

                let mut script: Script = ask(lang, stage, "script", vec![]);
                let before: Vec<_> = script.scenes.iter().map(|s| s.kind.clone()).collect();
                check_script(&mut script).unwrap();
                let after: Vec<_> = script.scenes.iter().map(|s| s.kind.clone()).collect();
                assert_eq!(before, after, "{place}: her sahne cizilebilmeli");
                assert_eq!(after.len(), 7, "{place}");
                assert!(after.iter().all(|kind| SCENE_KINDS.contains(&kind.as_str())));

                let mut assessment: Assessment = ask(lang, stage, "assessment", vec![]);
                check_assessment(&mut assessment).unwrap();
                let questions = quiz::sanitize(assessment.questions.clone());
                assert_eq!(questions.len(), 6, "{place}: hicbir soru elenmemeli");
                assert!(questions.iter().all(|q| !q.explanation.is_empty()));
            }
        }
    }

    #[test]
    fn the_sample_review_only_checks_that_something_was_sent() {
        let work = |text: &str| {
            vec![Part::Text("istem".into()), Part::Text(text.into()), Part::Text("son".into())]
        };
        let short: Verdict = ask(Lang::Tr, 0, "review", work("tamam"));
        assert!(!short.approved);
        let long: Verdict = ask(Lang::Tr, 0, "review", work(&"uzun bir metin ".repeat(8)));
        assert!(long.approved);
        assert_eq!(long.criteria.len(), 3);
        let chinese: Verdict =
            ask(Lang::Zh, 0, "review", work("我合上文章以后写下了自己还记得的内容，一共五句话。"));
        assert!(chinese.approved);
    }
}
