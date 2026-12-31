//! OpenAI ile aynı arayüzü konuşan sunucular: OpenRouter, LM Studio, Mistral, DeepSeek...

use serde_json::{Value, json};

use super::{Client, ModelInfo, Part, Request, base64};
use crate::error::{AppError, Code, Result};

fn body(client: &Client, request: &Request, strict: bool) -> Value {
    let mut content: Vec<Value> = Vec::new();
    for part in &request.parts {
        match part {
            Part::Text(text) => content.push(json!({"type": "text", "text": text})),
            Part::Image { mime, data } => content.push(json!({
                "type": "image_url",
                "image_url": {"url": format!("data:{mime};base64,{}", base64(data))},
            })),
            // Bu arayüzde ortak bir PDF biçimi yok; metni çağıran taraf ayrıca gönderir.
            Part::Pdf { .. } => {}
        }
    }
    let format = if strict {
        json!({"type": "json_schema", "json_schema": {
            "name": request.name, "schema": request.schema, "strict": true,
        }})
    } else {
        content.push(json!({"type": "text", "text": format!(
            "Reply with one JSON object that fits this JSON schema:\n{}", request.schema
        )}));
        json!({"type": "json_object"})
    };
    json!({
        "model": client.model,
        "messages": [
            {"role": "system", "content": request.system},
            {"role": "user", "content": content},
        ],
        "response_format": format,
    })
}

fn headers(client: &Client) -> Vec<(&'static str, String)> {
    if client.key.is_empty() {
        Vec::new()
    } else {
        vec![("authorization", format!("Bearer {}", client.key))]
    }
}

pub async fn complete(client: &Client, request: &Request) -> Result<String> {
    let url = client.url("", "/chat/completions");
    let headers = headers(client);
    let headers: Vec<(&str, &str)> = headers.iter().map(|(k, v)| (*k, v.as_str())).collect();

    let reply = match client.post_json(&url, &headers, &body(client, request, true)).await {
        // Her sunucu JSON şemasını desteklemez; o zaman şema istemin içinde gider.
        Err(error) if error.code == Code::Provider => {
            client.post_json(&url, &headers, &body(client, request, false)).await?
        }
        other => other?,
    };
    let choice = &reply["choices"][0];
    match choice["finish_reason"].as_str() {
        Some("length") => return Err(AppError::new(Code::Truncated, "length")),
        Some("content_filter") => return Err(AppError::new(Code::Refused, "content_filter")),
        _ => {}
    }
    match choice.pointer("/message/content").and_then(Value::as_str) {
        Some(text) if !text.trim().is_empty() => Ok(text.to_string()),
        _ => Err(AppError::new(Code::BadOutput, "the reply was empty")),
    }
}

pub async fn models(client: &Client) -> Result<Vec<ModelInfo>> {
    if client.base_url.is_empty() {
        return Ok(Vec::new());
    }
    let headers = headers(client);
    let headers: Vec<(&str, &str)> = headers.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let reply = client.get_json(&client.url("", "/models"), &headers).await?;
    Ok(reply["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| {
            let id = model["id"].as_str()?;
            Some(ModelInfo::new(id, model["name"].as_str().unwrap_or(id)))
        })
        .collect())
}
