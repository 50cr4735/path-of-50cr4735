//! Yapay zeka katmanı. Uygulamanın geri kalanı hangi sağlayıcının seçildiğini bilmez:
//! bir istek ve bir JSON şeması verir, şemaya uyan bir Rust değeri alır.

pub mod chat;
mod claude;
mod compatible;
pub mod demo;
mod gemini;
pub mod json;
mod ollama;
mod openai;
pub mod prompts;
pub mod studio;
#[cfg(test)]
pub mod wire;

use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::attach::ReadsPdf;
use crate::error::{AppError, Code, Result};
use crate::model::{Lang, ProviderId};

pub enum Part {
    Text(String),
    Image { mime: String, data: Vec<u8> },
    Pdf { name: String, data: Vec<u8> },
}

#[derive(Default)]
pub struct Request {
    pub system: String,
    pub parts: Vec<Part>,
    /// Baştan kaç parçanın sonraki istekte aynen yineleneceği. Claude bunları önbelleğinde
    /// tutar ve ikinci kez ucuza okur; diğer sağlayıcılar bunu kendiliğinden yapar.
    pub shared: usize,
    /// Baştan kaç parçanın aynı konuşmada zaten söylendiği; yalnızca sohbet modu kullanır.
    pub said: usize,
    /// Cevapta JSON'un yanında istenen programlar; yalnızca sohbet modu kullanır.
    pub programs: &'static [studio::Kind],
    /// İşin adı: lesson, solo, plan, transcript, notes, audit, script, film, play, repair, game, assessment,
    /// review.
    pub name: &'static str,
    pub schema: Value,
    pub lang: Lang,
    /// Yalnızca hazır içerikli deneme modu kullanır.
    pub stage: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
}

impl ModelInfo {
    fn new(id: impl Into<String>, name: impl Into<String>) -> Self {
        Self { id: id.into(), name: name.into() }
    }
}

/// Anahtar girilmeden önce listede görünen modeller. Anahtar girilince
/// sağlayıcının kendi listesi bunların yerini alır.
pub fn known_models(provider: ProviderId) -> Vec<ModelInfo> {
    let list: &[(&str, &str)] = match provider {
        ProviderId::Chat => &[("gemini", "Gemini"), ("chatgpt", "ChatGPT"), ("claude", "Claude")],
        ProviderId::Anthropic => &[
            ("claude-opus-5-6", "Claude Opus 5.6"),
            ("claude-sonnet-5-6", "Claude Sonnet 5.6"),
            ("claude-haiku-5-5", "Claude Haiku 5.5"),
            ("claude-fable-5-2", "Claude Fable 5.2"),
        ],
        ProviderId::Openai => &[
            ("gpt-6.2-sol", "GPT-6.2 Sol"),
            ("gpt-6.3-astra", "GPT-6.3 Astra"),
            ("gpt-6.1-terra", "GPT-6.1 Terra"),
            ("gpt-6-luna", "GPT-6 Luna"),
        ],
        ProviderId::Gemini => &[
            ("gemini-helium", "Gemini Helium"),
            ("gemini-4-neon", "Gemini 4 Neon"),
            ("gemini-4-carbon", "Gemini 4 Carbon"),
            ("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite"),
        ],
        ProviderId::Demo => &[("demo", "Demo")],
        ProviderId::Ollama | ProviderId::Compatible => &[],
    };
    list.iter().map(|(id, name)| ModelInfo::new(*id, *name)).collect()
}

pub fn default_model(provider: ProviderId) -> &'static str {
    match provider {
        ProviderId::Anthropic => "claude-opus-5-6",
        ProviderId::Openai => "gpt-6.2-sol",
        ProviderId::Gemini => "gemini-helium",
        ProviderId::Demo => "demo",
        ProviderId::Chat => "gemini",
        ProviderId::Ollama | ProviderId::Compatible => "",
    }
}

#[derive(Clone)]
pub struct Client {
    pub provider: ProviderId,
    pub model: String,
    pub key: String,
    /// Boşsa sağlayıcının kendi adresi kullanılır.
    pub base_url: String,
    /// Sohbet modunda isteklerin bıraktığı yer ve hangi basamağın hazırlandığı.
    pub desk: Arc<chat::Desk>,
    pub place: Option<chat::Place>,
    http: reqwest::Client,
}

/// İlk yanıt kullanılamazsa bir kez daha denenir.
const ATTEMPTS: usize = 2;

/// Yoğunlukta ilk bekleme; her denemede ikiye katlanır.
const FIRST_WAIT: Duration = Duration::from_millis(if cfg!(test) { 20 } else { 2000 });

impl Client {
    pub fn new(provider: ProviderId, model: String, key: String, base_url: String) -> Result<Self> {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            // Yerel modeller uzun bir dersi dakikalarca yazabilir.
            .timeout(Duration::from_secs(20 * 60))
            .build()
            .map_err(network_error)?;
        Ok(Self {
            provider,
            model: model.trim().to_string(),
            key: key.trim().to_string(),
            base_url: base_url.trim().trim_end_matches('/').to_string(),
            desk: Default::default(),
            place: None,
            http,
        })
    }

    /// Anahtar ve model gerçekten kullanılabilir mi?
    pub fn ready(&self) -> Result<()> {
        if self.provider.needs_key() && self.key.is_empty() {
            return Err(AppError::new(Code::NoKey, self.provider.as_str()));
        }
        if self.provider == ProviderId::Compatible && self.base_url.is_empty() {
            return Err(AppError::invalid("sunucu adresi bos"));
        }
        if self.model.is_empty() {
            return Err(AppError::new(Code::ModelMissing, "model secilmedi"));
        }
        Ok(())
    }

    /// Filmin karelerine kesinlikle bakabilen sağlayıcılar.
    pub fn sees(&self) -> bool {
        self.provider.needs_key()
    }

    /// PDF'yi sayfa görüntüleriyle birlikte okuyabilen sağlayıcılar.
    pub fn reads_pdf(&self) -> ReadsPdf {
        match self.provider {
            ProviderId::Chat => ReadsPdf::Scanned,
            provider if provider.needs_key() => ReadsPdf::Always,
            _ => ReadsPdf::Never,
        }
    }

    async fn complete(&self, request: &Request) -> Result<String> {
        self.ready()?;
        match self.provider {
            ProviderId::Anthropic => claude::complete(self, request).await,
            ProviderId::Openai => openai::complete(self, request).await,
            ProviderId::Gemini => gemini::complete(self, request).await,
            ProviderId::Ollama => ollama::complete(self, request).await,
            ProviderId::Compatible => compatible::complete(self, request).await,
            ProviderId::Demo => demo::complete(request).await,
            ProviderId::Chat => unreachable!("sohbet generate icinde ayrilir"),
        }
    }

    /// Şemaya uyan bir değer üretir. `check`, yapısı doğru ama içeriği
    /// kullanılamaz yanıtları (boş ders, bozuk soru) geri çevirir.
    pub async fn generate<T: DeserializeOwned>(
        &self,
        mut request: Request,
        check: impl Fn(&mut T) -> std::result::Result<(), String>,
    ) -> Result<T> {
        if self.provider == ProviderId::Chat {
            self.ready()?;
            return self.desk.talk(&request, self.place.clone(), check).await;
        }
        let mut problem = String::new();
        for attempt in 0..ATTEMPTS {
            if attempt > 0 {
                request.parts.push(Part::Text(format!(
                    "Your previous reply could not be used: {problem}\n\
                     Reply again with the complete JSON object that fits the schema."
                )));
            }
            let text = match self.complete(&request).await {
                Err(error) if error.code == Code::BadOutput => {
                    problem = error.detail;
                    continue;
                }
                other => other?,
            };
            match json::parse::<T>(&text) {
                Ok(mut value) => match check(&mut value) {
                    Ok(()) => return Ok(value),
                    Err(reason) => problem = reason,
                },
                Err(reason) => problem = reason,
            }
        }
        Err(AppError::new(Code::BadOutput, problem))
    }

    pub async fn models(&self) -> Result<Vec<ModelInfo>> {
        if self.provider.needs_key() && self.key.is_empty() {
            return Ok(known_models(self.provider));
        }
        match self.provider {
            ProviderId::Anthropic => claude::models(self).await,
            ProviderId::Openai => openai::models(self).await,
            ProviderId::Gemini => gemini::models(self).await,
            ProviderId::Ollama => ollama::models(self).await,
            ProviderId::Compatible => compatible::models(self).await,
            ProviderId::Demo | ProviderId::Chat => Ok(known_models(self.provider)),
        }
    }

    /// Metni Gemini ile seslendirir (WAV). Diğer sağlayıcılarda ses yoktur.
    pub async fn speak(&self, text: &str, voice: &str, lang: Lang) -> Result<Vec<u8>> {
        if self.provider != ProviderId::Gemini || self.key.is_empty() {
            return Err(AppError::new(Code::NoVoice, self.provider.as_str()));
        }
        gemini::speak(self, text, voice, lang).await
    }

    fn url(&self, default: &str, path: &str) -> String {
        let base = if self.base_url.is_empty() { default } else { &self.base_url };
        format!("{base}{path}")
    }

    async fn get_json(&self, url: &str, headers: &[(&str, &str)]) -> Result<Value> {
        self.send(self.http.get(url), headers).await
    }

    async fn post_json(&self, url: &str, headers: &[(&str, &str)], body: &Value) -> Result<Value> {
        self.send(self.http.post(url).json(body), headers).await
    }

    /// Yoğunluk ve bağlantı hatalarında kısa aralıklarla iki kez daha dener.
    async fn send(
        &self,
        mut call: reqwest::RequestBuilder,
        headers: &[(&str, &str)],
    ) -> Result<Value> {
        for (name, value) in headers {
            call = call.header(*name, *value);
        }
        let mut wait = FIRST_WAIT;
        for left in (0..3).rev() {
            let attempt = call.try_clone().expect("govde bellekte, kopyalanabilir");
            let error = match attempt.send().await {
                Ok(response) => {
                    let status = response.status().as_u16();
                    if let Some(seconds) = response
                        .headers()
                        .get("retry-after")
                        .and_then(|v| v.to_str().ok()?.parse::<u64>().ok())
                    {
                        wait = Duration::from_secs(seconds.clamp(1, 30));
                    }
                    let text = response.text().await.map_err(network_error)?;
                    if (200..300).contains(&status) {
                        return serde_json::from_str(&text)
                            .map_err(|e| AppError::new(Code::Provider, e.to_string()));
                    }
                    status_error(status, &provider_message(&text))
                }
                Err(error) => network_error(error),
            };
            if left == 0 || !error.is_transient() || error.code == Code::Timeout {
                return Err(error);
            }
            tokio::time::sleep(wait).await;
            wait *= 2;
        }
        unreachable!("dongu her durumda doner")
    }
}

/// Sağlayıcıların hata gövdesindeki açıklamayı bulur.
fn provider_message(body: &str) -> String {
    let parsed: Option<Value> = serde_json::from_str(body).ok();
    let message = parsed.as_ref().and_then(|value| {
        let error = value.get("error").or_else(|| value.pointer("/0/error"))?;
        error.get("message").and_then(Value::as_str).or_else(|| error.as_str())
    });
    let text = message.unwrap_or(body).trim();
    text.chars().take(400).collect()
}

fn status_error(status: u16, message: &str) -> AppError {
    let lower = message.to_lowercase();
    let money = ["quota", "billing", "credit", "insufficient", "spend limit"]
        .iter()
        .any(|word| lower.contains(word));
    let code = match status {
        401 | 403 => Code::Auth,
        402 => Code::Quota,
        400 | 429 if money => Code::Quota,
        400 if lower.contains("api key") => Code::Auth,
        404 => Code::ModelMissing,
        408 | 504 => Code::Timeout,
        413 => Code::FileTooBig,
        429 => Code::RateLimit,
        500..=599 => Code::Overloaded,
        _ => Code::Provider,
    };
    AppError::new(code, format!("HTTP {status}: {message}"))
}

fn network_error(error: reqwest::Error) -> AppError {
    let code =
        if error.is_timeout() && !error.is_connect() { Code::Timeout } else { Code::Network };
    // Adres sorgu parametresi taşıyabilir; hatada gösterilmez.
    AppError::new(code, error.without_url().to_string())
}

fn base64(data: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.encode(data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_errors_map_to_codes_the_user_can_act_on() {
        let cases = [
            (401, "invalid x-api-key", Code::Auth),
            (400, "Your credit balance is too low to access the API", Code::Quota),
            (429, "You exceeded your current quota", Code::Quota),
            (429, "Too many requests", Code::RateLimit),
            (400, "API key not valid. Please pass a valid API key.", Code::Auth),
            (404, "model not found", Code::ModelMissing),
            (529, "Overloaded", Code::Overloaded),
            (400, "schema is invalid", Code::Provider),
        ];
        for (status, message, code) in cases {
            assert_eq!(status_error(status, message).code, code, "{status} {message}");
        }
    }

    #[test]
    fn messages_are_found_in_every_error_shape() {
        assert_eq!(provider_message(r#"{"error":{"message":"bir"}}"#), "bir");
        assert_eq!(provider_message(r#"[{"error":{"message":"iki"}}]"#), "iki");
        assert_eq!(provider_message(r#"{"error":"uc"}"#), "uc");
        assert_eq!(provider_message("duz metin"), "duz metin");
    }

    #[test]
    fn missing_configuration_is_reported_before_any_request() {
        let client = |p, model: &str, key: &str, url: &str| {
            Client::new(p, model.into(), key.into(), url.into()).unwrap().ready()
        };
        assert_eq!(client(ProviderId::Openai, "m", "", "").unwrap_err().code, Code::NoKey);
        assert_eq!(client(ProviderId::Ollama, "", "", "").unwrap_err().code, Code::ModelMissing);
        assert_eq!(client(ProviderId::Compatible, "m", "", "").unwrap_err().code, Code::Invalid);
        assert!(client(ProviderId::Compatible, "m", "", "http://localhost:1234/v1").is_ok());
        assert!(client(ProviderId::Demo, "demo", "", "").is_ok());
    }
}
