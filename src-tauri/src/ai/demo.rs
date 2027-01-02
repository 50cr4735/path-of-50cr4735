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

/// Örnek derslerin filmi ve oyunu: her dilin metni aynı programın başına eklenir.
fn program(lang: Lang, stage: usize, name: &str) -> Result<Value> {
    const PARTS: &str = include_str!("../../demo/studio/parts.js");
    const FILMS: [&str; 3] = [
        include_str!("../../demo/studio/film1.js"),
        include_str!("../../demo/studio/film2.js"),
        include_str!("../../demo/studio/film3.js"),
    ];
    const PLAYS: [&str; 3] = [
        include_str!("../../demo/studio/game1.js"),
        include_str!("../../demo/studio/game2.js"),
        include_str!("../../demo/studio/game3.js"),
    ];
    let text = match lang {
        Lang::En => include_str!("../../demo/studio/en.json"),
        Lang::Tr => include_str!("../../demo/studio/tr.json"),
        Lang::De => include_str!("../../demo/studio/de.json"),
        Lang::Ru => include_str!("../../demo/studio/ru.json"),
        Lang::Zh => include_str!("../../demo/studio/zh.json"),
    };
    let texts: Value = serde_json::from_str(text)?;
    let (at, source) = (stage % 3, if name == "film" { FILMS } else { PLAYS });
    Ok(json!({ "code": format!("const T = {};\n{PARTS}{}", texts[at][name], source[at]) }))
}

/// Örnek derslerin görselleri: çizimler ortaktır, yazılar her dil için yan yana durur.
fn pictures(lang: Lang, stage: usize) -> Result<Value> {
    let all: Value = serde_json::from_str(include_str!("../../demo/pictures.json"))?;
    let mut made = said(&all[stage % 3], lang);
    for visual in made["visuals"].as_array_mut().into_iter().flatten() {
        let Some(Value::Object(words)) = visual.as_object_mut().and_then(|one| one.remove("words"))
        else {
            continue;
        };
        let svg = words.iter().fold(
            visual["svg"].as_str().unwrap_or_default().to_string(),
            |svg, (key, word)| {
                svg.replace(&format!("{{{{{key}}}}}"), word.as_str().unwrap_or_default())
            },
        );
        visual["svg"] = svg.into();
    }
    Ok(made)
}

/// Dilleri yan yana duran yazıların yerine istenen dildekini koyar.
fn said(value: &Value, lang: Lang) -> Value {
    match value {
        Value::Object(map) => match map.get(lang.code()) {
            Some(text) => text.clone(),
            None => map.iter().map(|(key, one)| (key.clone(), said(one, lang))).collect(),
        },
        Value::Array(list) => list.iter().map(|one| said(one, lang)).collect(),
        other => other.clone(),
    }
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
        "game" => stage["game"].clone(),
        "film" | "play" => program(request.lang, request.stage, request.name)?,
        "pictures" => pictures(request.lang, request.stage)?,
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
    use crate::game;
    use crate::model::{Game, Notes, Pictures, Script, Verdict};
    use crate::quiz;

    const LANGS: [Lang; 5] = [Lang::En, Lang::Tr, Lang::De, Lang::Ru, Lang::Zh];

    fn ask<T: serde::de::DeserializeOwned>(
        lang: Lang,
        stage: usize,
        name: &'static str,
        parts: Vec<Part>,
    ) -> T {
        let request = Request { parts, name, lang, stage, ..Default::default() };
        serde_json::from_str(&reply(&request).unwrap()).unwrap()
    }

    #[test]
    fn the_sample_course_is_complete_in_every_language() {
        for lang in LANGS {
            let mut plan: Plan = ask(lang, 0, "plan", vec![]);
            check_plan(&mut plan, 3).unwrap();
            for stage in 0..3 {
                let place = format!("{lang:?} {stage}");
                let mut notes: Notes = ask(lang, stage, "notes", vec![]);
                check_notes(&mut notes).unwrap();
                assert_eq!(notes.sections.len(), 3, "{place}");

                let drawn: Pictures = ask(lang, stage, "pictures", vec![]);
                assert!(crate::pictures::drawing(&drawn.cover, "#fff").is_ok(), "{place}: kapak");
                for one in &drawn.visuals {
                    assert_eq!(crate::pictures::flaw(one), None, "{place}: {}", one.kind);
                    assert!(!one.caption.is_empty() && !one.svg.contains("{{"), "{place}");
                }
                assert!(drawn.visuals.len() >= 3, "{place}");

                let mut script: Script = ask(lang, stage, "script", vec![]);
                let before: Vec<_> = script.scenes.iter().map(|s| s.kind.clone()).collect();
                check_script(&mut script).unwrap();
                let after: Vec<_> = script.scenes.iter().map(|s| s.kind.clone()).collect();
                assert_eq!(before, after, "{place}: her sahne cizilebilmeli");
                assert_eq!(after.len(), 7, "{place}");
                assert!(after.iter().all(|kind| SCENE_KINDS.contains(&kind.as_str())));

                for (name, entry) in [("film", "function* film("), ("play", "function game(")] {
                    let made: Value = ask(lang, stage, name, vec![]);
                    let code = made["code"].as_str().unwrap();
                    assert!(code.starts_with("const T = {"), "{place}: {name} metni eksik");
                    assert!(code.contains(entry), "{place}: {name}");
                }

                let sample: Game = ask(lang, stage, "game", vec![]);
                let mut game = sample.clone();
                game::check(&mut game, &[], 3).unwrap();
                let count = |g: &Game| (g.hits.len(), g.misses.len(), g.pairs.len(), g.words.len());
                assert_eq!(count(&game), (8, 7, 6, 5), "{place}: hicbir madde elenmemeli");
                assert_eq!(count(&sample), count(&game), "{place}");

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
