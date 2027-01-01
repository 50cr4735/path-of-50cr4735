//! Google Gemini: Interactions API. Metin üretimi ve ders seslendirmesi.

use serde_json::{Value, json};

use super::{Client, ModelInfo, Part, Request, base64};
use crate::error::{AppError, Code, Result};
use crate::model::Lang;

const BASE: &str = "https://generativelanguage.googleapis.com/v1beta";
const REVISION: (&str, &str) = ("api-revision", "2026-05-20");
const VOICE_MODEL: &str = "gemini-3.8-flash-tts";

fn body(client: &Client, request: &Request) -> Value {
    let input: Vec<Value> = request
        .parts
        .iter()
        .map(|part| match part {
            Part::Text(text) => json!({"type": "text", "text": text}),
            Part::Image { mime, data } => {
                json!({"type": "image", "data": base64(data), "mime_type": mime})
            }
            Part::Pdf { data, .. } => {
                json!({"type": "document", "data": base64(data), "mime_type": "application/pdf"})
            }
        })
        .collect();
    json!({
        "model": client.model,
        "system_instruction": request.system,
        "input": input,
        "response_format": {
            "type": "text",
            "mime_type": "application/json",
            "schema": request.schema,
        },
        "store": false,
    })
}

pub async fn complete(client: &Client, request: &Request) -> Result<String> {
    let reply = client
        .post_json(
            &client.url(BASE, "/interactions"),
            &[("x-goog-api-key", &client.key), REVISION],
            &body(client, request),
        )
        .await?;
    check_status(&reply)?;
    let text: String = outputs(&reply, "text").filter_map(|part| part["text"].as_str()).collect();
    if text.is_empty() {
        return Err(AppError::new(Code::BadOutput, "the reply was empty"));
    }
    Ok(text)
}

fn outputs<'a>(reply: &'a Value, kind: &'a str) -> impl Iterator<Item = &'a Value> {
    reply["steps"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|step| step["type"] == "model_output")
        .filter_map(|step| step["content"].as_array())
        .flatten()
        .filter(move |part| part["type"] == kind)
}

fn check_status(reply: &Value) -> Result<()> {
    let detail = || {
        reply
            .pointer("/errors/0/message")
            .or_else(|| reply.pointer("/error/message"))
            .and_then(Value::as_str)
            .unwrap_or("failed")
            .to_string()
    };
    match reply["status"].as_str() {
        Some("failed" | "cancelled") => {
            let detail = detail();
            let blocked = ["safety", "blocked", "prohibited"]
                .iter()
                .any(|word| detail.to_lowercase().contains(word));
            Err(AppError::new(if blocked { Code::Refused } else { Code::Provider }, detail))
        }
        Some("incomplete") => Err(AppError::new(Code::Truncated, detail())),
        _ => Ok(()),
    }
}

pub async fn models(client: &Client) -> Result<Vec<ModelInfo>> {
    let reply = client
        .get_json(&client.url(BASE, "/models?pageSize=200"), &[("x-goog-api-key", &client.key)])
        .await?;
    const OTHER: [&str; 8] =
        ["tts", "live", "image", "embedding", "audio", "robotics", "computer-use", "veo"];
    Ok(reply["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| {
            let id = model["name"].as_str()?.trim_start_matches("models/");
            let name = model["displayName"].as_str().unwrap_or(id);
            let usable = id.starts_with("gemini") && !OTHER.iter().any(|word| id.contains(word));
            usable.then(|| ModelInfo::new(id, name))
        })
        .collect())
}

/// Metni seslendirir, WAV (24 kHz, tek kanal) döner.
pub async fn speak(client: &Client, text: &str, voice: &str, lang: Lang) -> Result<Vec<u8>> {
    let style = format!(
        "A warm, clear teacher speaking {} at a calm pace, with natural pauses \
         and a full second of silence between paragraphs",
        lang.prompt_name()
    );
    let body = json!({
        "model": VOICE_MODEL,
        "input": [{"type": "user_input", "content": [{
            "type": "text",
            "text": text,
            "annotations": [{"type": "speech_metadata", "style": style}],
        }]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": voice}]},
        "store": false,
    });
    let reply = client
        .post_json(&client.url(BASE, "/interactions"), &[("x-goog-api-key", &client.key)], &body)
        .await?;
    check_status(&reply)?;
    let data = outputs(&reply, "audio")
        .last()
        .and_then(|part| part["data"].as_str())
        .ok_or_else(|| AppError::new(Code::BadOutput, "no audio in the reply"))?;
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| AppError::new(Code::BadOutput, e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn output_steps_are_read_and_failures_reported() {
        let reply = json!({"status": "completed", "steps": [
            {"type": "thought", "content": [{"type": "text", "text": "gizli"}]},
            {"type": "model_output", "content": [{"type": "text", "text": "{}"}]},
        ]});
        check_status(&reply).unwrap();
        let texts: Vec<_> = outputs(&reply, "text").map(|p| p["text"].as_str().unwrap()).collect();
        assert_eq!(texts, ["{}"]);

        let blocked = json!({"status": "failed", "errors": [{"message": "Blocked by safety"}]});
        assert_eq!(check_status(&blocked).unwrap_err().code, Code::Refused);
        let cut = json!({"status": "incomplete"});
        assert_eq!(check_status(&cut).unwrap_err().code, Code::Truncated);
    }
}
