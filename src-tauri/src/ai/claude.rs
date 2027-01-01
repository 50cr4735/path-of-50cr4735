//! Claude: resmi Anthropic Rust SDK'sı ile.

use std::time::Duration;

use anthropic::types::beta::messages::{
    BetaBase64ImageSourceMediaType, BetaCacheControl, BetaContentBlockParam, BetaEffortLevel,
    BetaFallbacksParam, BetaImageBlockParam, BetaJsonOutputFormat, BetaMessageParam,
    BetaOutputConfig, BetaRequestDocumentBlock, BetaStopReason, BetaTextBlockParam,
    MessageCreateParams,
};
use anthropic::types::models::ModelListParams;
use anthropic::{ApiErrorKind, CallError, ClientBuilder, StreamError};

use super::{Client, ModelInfo, Part, Request, status_error};
use crate::error::{AppError, Code, Result};

const MAX_TOKENS: i64 = 32_000;
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";

fn sdk(client: &Client) -> Result<anthropic::Client> {
    let mut builder =
        ClientBuilder::new().api_key(&client.key).connect_timeout(Duration::from_secs(15));
    if !client.base_url.is_empty() {
        builder = builder.base_url(&client.base_url);
    }
    builder.build().map_err(|e| AppError::new(Code::Provider, e.to_string()))
}

/// Güvenlik süzgeci isteği geri çevirirse Anthropic'in önerdiği yedek modele
/// geçebilen modeller.
fn has_server_fallback(model: &str) -> bool {
    ["claude-opus-5", "claude-sonnet-5-5", "claude-sonnet-5-6", "claude-fable-5-"]
        .iter()
        .any(|prefix| model.starts_with(prefix))
}

/// `effort` ayarı olmayan eski modeller bu alanı reddeder.
fn accepts_effort(model: &str) -> bool {
    !["claude-haiku-4", "claude-sonnet-4-5", "claude-3"]
        .iter()
        .any(|prefix| model.starts_with(prefix))
}

fn params(client: &Client, request: &Request) -> MessageCreateParams {
    let blocks: Vec<BetaContentBlockParam> = request
        .parts
        .iter()
        .enumerate()
        .map(|(index, part)| match part {
            Part::Text(text) if index + 1 == request.shared => {
                BetaTextBlockParam::new(text).cache_control(BetaCacheControl::ephemeral()).into()
            }
            Part::Text(text) => BetaContentBlockParam::text(text.clone()),
            Part::Image { mime, data } => {
                let media = match mime.as_str() {
                    "image/png" => BetaBase64ImageSourceMediaType::Png,
                    "image/gif" => BetaBase64ImageSourceMediaType::Gif,
                    "image/webp" => BetaBase64ImageSourceMediaType::WebP,
                    _ => BetaBase64ImageSourceMediaType::Jpeg,
                };
                BetaImageBlockParam::from_bytes(data, media).into()
            }
            Part::Pdf { name, data } => {
                BetaRequestDocumentBlock::from_pdf_bytes(data).title(name.clone()).into()
            }
        })
        .collect();

    let mut output =
        BetaOutputConfig::new().format(BetaJsonOutputFormat::new(request.schema.clone()));
    if accepts_effort(&client.model) {
        output = output.effort(BetaEffortLevel::Medium);
    }
    let params = MessageCreateParams::new(
        client.model.as_str(),
        [BetaMessageParam::user(blocks)],
        MAX_TOKENS,
    )
    .system(request.system.clone())
    .output_config(output);

    if has_server_fallback(&client.model) {
        params.add_beta(FALLBACK_BETA).fallbacks(BetaFallbacksParam::Default)
    } else {
        params
    }
}

pub async fn complete(client: &Client, request: &Request) -> Result<String> {
    let sdk = sdk(client)?;
    let call = sdk.beta().messages().create_stream(params(client, request)).accumulate();
    let message = call.await.map_err(call_error)?.final_message().await.map_err(stream_error)?;

    match &message.stop_reason {
        Some(BetaStopReason::Refusal) => {
            let detail = message
                .stop_details
                .as_ref()
                .map(|details| format!("{details:?}"))
                .unwrap_or_default();
            Err(AppError::new(Code::Refused, detail.chars().take(300).collect::<String>()))
        }
        Some(BetaStopReason::MaxTokens | BetaStopReason::ModelContextWindowExceeded) => {
            Err(AppError::new(Code::Truncated, "max_tokens"))
        }
        Some(BetaStopReason::SchemaEnforcementFailed) => {
            Err(AppError::new(Code::BadOutput, "the output did not match the schema"))
        }
        _ => Ok(message.text()),
    }
}

pub async fn models(client: &Client) -> Result<Vec<ModelInfo>> {
    let sdk = sdk(client)?;
    let mut pager = sdk.models().list(ModelListParams::new()).auto_pager();
    let mut models = Vec::new();
    while let Some(model) = pager.try_next().await.map_err(call_error)? {
        models.push(ModelInfo::new(model.id, model.display_name));
    }
    Ok(models)
}

fn api_error(kind: ApiErrorKind, status: u16, message: &str) -> AppError {
    let mut error = status_error(status, message);
    match kind {
        ApiErrorKind::RateLimit if error.code != Code::Quota => error.code = Code::RateLimit,
        ApiErrorKind::Overloaded => error.code = Code::Overloaded,
        ApiErrorKind::Authentication | ApiErrorKind::PermissionDenied => error.code = Code::Auth,
        _ => {}
    }
    error
}

fn call_error(error: CallError) -> AppError {
    match error {
        CallError::Api(e) => {
            api_error(e.kind(), e.status().as_u16(), e.message().unwrap_or("bilinmeyen hata"))
        }
        CallError::Timeout(e) => AppError::new(Code::Timeout, e.to_string()),
        CallError::Connection(e) => AppError::new(Code::Network, e.to_string()),
        other => AppError::new(Code::Provider, other.to_string()),
    }
}

fn stream_error(error: StreamError) -> AppError {
    match error {
        StreamError::Timeout(e) => AppError::new(Code::Timeout, e.to_string()),
        StreamError::Connection(e) => AppError::new(Code::Network, e.to_string()),
        StreamError::Event(e) if e.kind() == ApiErrorKind::Overloaded => {
            AppError::new(Code::Overloaded, e.to_string())
        }
        StreamError::Event(e) if e.kind() == ApiErrorKind::RateLimit => {
            AppError::new(Code::RateLimit, e.to_string())
        }
        other => AppError::new(Code::Provider, other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::ProviderId;

    #[test]
    fn requests_carry_schema_effort_and_fallback_only_where_supported() {
        let request = |model: &str| {
            let client =
                Client::new(ProviderId::Anthropic, model.into(), "anahtar".into(), String::new())
                    .unwrap();
            let request = Request {
                system: "sistem".into(),
                parts: vec![
                    Part::Image { mime: "image/png".into(), data: vec![1, 2, 3] },
                    Part::Pdf { name: "not.pdf".into(), data: vec![4, 5] },
                    Part::Text("soru".into()),
                    Part::Text("ek".into()),
                ],
                shared: 3,
                name: "plan",
                schema: serde_json::json!({"type": "object"}),
                ..Default::default()
            };
            serde_json::to_value(params(&client, &request)).unwrap()
        };

        let body = request("claude-opus-5-6");
        assert_eq!(body["output_config"]["format"]["type"], "json_schema");
        assert_eq!(body["output_config"]["effort"], "medium");
        assert_eq!(body["fallbacks"], "default");
        let content = &body["messages"][0]["content"];
        assert_eq!(content[0]["source"]["media_type"], "image/png");
        assert_eq!(content[1]["type"], "document");
        assert_eq!(content[2]["text"], "soru");
        assert_eq!(content[2]["cache_control"]["type"], "ephemeral");
        assert!(content[3].get("cache_control").is_none());

        let old = request("claude-haiku-4-5");
        assert!(old["output_config"].get("effort").is_none());
        assert!(old.get("fallbacks").is_none());
        assert!(request("claude-haiku-5-5").get("fallbacks").is_none());
    }
}
