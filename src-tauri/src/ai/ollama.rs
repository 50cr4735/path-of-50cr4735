//! Ollama: kullanıcının kendi bilgisayarında çalışan modeller.

use serde_json::{Value, json};

use super::{Client, ModelInfo, Part, Request, base64};
use crate::error::{AppError, Code, Result};

const BASE: &str = "http://localhost:11434";

fn body(client: &Client, request: &Request) -> Value {
    let mut text = Vec::new();
    let mut images = Vec::new();
    for part in &request.parts {
        match part {
            Part::Text(value) => text.push(value.as_str()),
            Part::Image { data, .. } => images.push(base64(data)),
            // Ollama PDF okumaz; metni çağıran taraf ayrıca gönderir.
            Part::Pdf { .. } => {}
        }
    }
    let prompt = format!(
        "{}\n\nReply with one JSON object that fits this JSON schema:\n{}",
        text.join("\n\n"),
        request.schema
    );
    let mut message = json!({"role": "user", "content": prompt});
    if !images.is_empty() {
        message["images"] = json!(images);
    }
    // Varsayılan bağlam penceresi küçüktür ve taşan kısım sessizce kesilir.
    let prompt_tokens = (prompt.chars().count() + request.system.chars().count()) / 3;
    let answer = if matches!(request.name, "film" | "play" | "repair") { 20_000 } else { 8_000 };
    let context = (prompt_tokens + answer).next_power_of_two().clamp(16_384, 131_072);
    json!({
        "model": client.model,
        "messages": [{"role": "system", "content": request.system}, message],
        "format": request.schema,
        "stream": false,
        "options": {"num_ctx": context, "num_predict": -1},
    })
}

pub async fn complete(client: &Client, request: &Request) -> Result<String> {
    let reply =
        client.post_json(&client.url(BASE, "/api/chat"), &[], &body(client, request)).await?;
    if reply["done_reason"] == "length" {
        return Err(AppError::new(Code::Truncated, "length"));
    }
    match reply.pointer("/message/content").and_then(Value::as_str) {
        Some(text) if !text.trim().is_empty() => Ok(text.to_string()),
        _ => Err(AppError::new(Code::BadOutput, "the reply was empty")),
    }
}

pub async fn models(client: &Client) -> Result<Vec<ModelInfo>> {
    let reply = client.get_json(&client.url(BASE, "/api/tags"), &[]).await?;
    Ok(reply["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| {
            let id = model["name"].as_str()?;
            let size = model.pointer("/details/parameter_size").and_then(Value::as_str);
            let name = size.map_or(id.to_string(), |size| format!("{id} ({size})"));
            (!id.contains("embed")).then(|| ModelInfo::new(id, name))
        })
        .collect())
}
