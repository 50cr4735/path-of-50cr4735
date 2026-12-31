//! OpenAI: Responses API.

use serde_json::{Value, json};

use super::{Client, ModelInfo, Part, Request, base64};
use crate::error::{AppError, Code, Result};

const BASE: &str = "https://api.openai.com/v1";

fn body(client: &Client, request: &Request) -> Value {
    let content: Vec<Value> = request
        .parts
        .iter()
        .map(|part| match part {
            Part::Text(text) => json!({"type": "input_text", "text": text}),
            Part::Image { mime, data } => json!({
                "type": "input_image",
                "image_url": format!("data:{mime};base64,{}", base64(data)),
            }),
            Part::Pdf { name, data } => json!({
                "type": "input_file",
                "filename": name,
                "file_data": format!("data:application/pdf;base64,{}", base64(data)),
            }),
        })
        .collect();
    json!({
        "model": client.model,
        "instructions": request.system,
        "input": [{"role": "user", "content": content}],
        "text": {"format": {
            "type": "json_schema",
            "name": request.name,
            "schema": request.schema,
            "strict": true,
        }},
        "store": false,
    })
}

pub async fn complete(client: &Client, request: &Request) -> Result<String> {
    let auth = format!("Bearer {}", client.key);
    let reply = client
        .post_json(
            &client.url(BASE, "/responses"),
            &[("authorization", &auth)],
            &body(client, request),
        )
        .await?;
    read(&reply)
}

fn read(reply: &Value) -> Result<String> {
    if let Some(message) = reply.pointer("/error/message").and_then(Value::as_str) {
        return Err(AppError::new(Code::Provider, message));
    }
    match reply.pointer("/incomplete_details/reason").and_then(Value::as_str) {
        Some("content_filter") => return Err(AppError::new(Code::Refused, "content_filter")),
        Some(reason) => return Err(AppError::new(Code::Truncated, reason)),
        None => {}
    }
    let mut text = String::new();
    let items = reply["output"].as_array().into_iter().flatten();
    for part in items
        .filter(|item| item["type"] == "message")
        .filter_map(|item| item["content"].as_array())
        .flatten()
    {
        if let Some(refusal) = part["refusal"].as_str() {
            return Err(AppError::new(Code::Refused, refusal));
        }
        if part["type"] == "output_text" {
            text.push_str(part["text"].as_str().unwrap_or_default());
        }
    }
    if text.is_empty() {
        return Err(AppError::new(Code::BadOutput, "the reply was empty"));
    }
    Ok(text)
}

/// Metin üretmeyen modeller (ses, görsel, gömme) listede yer almaz.
fn is_text_model(id: &str) -> bool {
    const OTHER: [&str; 14] = [
        "audio",
        "realtime",
        "image",
        "tts",
        "transcribe",
        "embedding",
        "moderation",
        "whisper",
        "dall-e",
        "sora",
        "live",
        "search",
        "instruct",
        "codex",
    ];
    let family = id.starts_with("gpt-") || id.starts_with("chatgpt-") || is_o_series(id);
    family && !OTHER.iter().any(|word| id.contains(word))
}

fn is_o_series(id: &str) -> bool {
    let mut chars = id.chars();
    chars.next() == Some('o') && chars.next().is_some_and(|c| c.is_ascii_digit())
}

pub async fn models(client: &Client) -> Result<Vec<ModelInfo>> {
    let auth = format!("Bearer {}", client.key);
    let reply = client.get_json(&client.url(BASE, "/models"), &[("authorization", &auth)]).await?;
    let mut list: Vec<(i64, String)> = reply["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| Some((m["created"].as_i64().unwrap_or(0), m["id"].as_str()?.to_string())))
        .filter(|(_, id)| is_text_model(id))
        .collect();
    list.sort_by(|a, b| b.cmp(a));
    Ok(list.into_iter().map(|(_, id)| ModelInfo::new(id.clone(), id)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_is_collected_and_refusals_are_errors() {
        let ok = json!({"output": [
            {"type": "reasoning", "summary": []},
            {"type": "message", "content": [
                {"type": "output_text", "text": "{\"a\":"},
                {"type": "output_text", "text": "1}"},
            ]},
        ]});
        assert_eq!(read(&ok).unwrap(), "{\"a\":1}");

        let refused = json!({"output": [
            {"type": "message", "content": [{"type": "refusal", "refusal": "hayir"}]},
        ]});
        assert_eq!(read(&refused).unwrap_err().code, Code::Refused);

        let cut = json!({"status": "incomplete",
            "incomplete_details": {"reason": "max_output_tokens"}, "output": []});
        assert_eq!(read(&cut).unwrap_err().code, Code::Truncated);
        assert_eq!(read(&json!({"output": []})).unwrap_err().code, Code::BadOutput);
    }

    #[test]
    fn only_text_models_are_offered() {
        for id in ["gpt-6.2-sol", "gpt-5.5", "o4-mini", "chatgpt-latest"] {
            assert!(is_text_model(id), "{id}");
        }
        for id in ["gpt-realtime-2.1", "gpt-4o-mini-tts", "omni-moderation", "whisper-1"] {
            assert!(!is_text_model(id), "{id}");
        }
    }
}
