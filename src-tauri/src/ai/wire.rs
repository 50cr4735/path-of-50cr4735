//! Sağlayıcılarla gerçek HTTP üzerinden konuşma denemeleri. Karşıda, belgelerdeki
//! yanıt biçimlerini veren küçük bir yerel sunucu durur; internete çıkılmaz.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{Receiver, channel};

use serde_json::{Value, json};

use super::{Client, Part, Request};
use crate::error::Code;
use crate::model::{Lang, ProviderId, Task};

pub struct Seen {
    line: String,
    headers: HashMap<String, String>,
    body: Value,
}

pub struct Reply {
    status: u16,
    headers: &'static str,
    body: String,
}

pub fn ok(body: Value) -> Reply {
    Reply { status: 200, headers: "content-type: application/json\r\n", body: body.to_string() }
}

pub fn error(status: u16, message: &str) -> Reply {
    Reply {
        status,
        headers: "content-type: application/json\r\nretry-after: 1\r\n",
        body: json!({"type": "error", "error": {"type": "error", "message": message}}).to_string(),
    }
}

/// Sıradaki her isteğe sıradaki yanıtı verir; gelen istekler kanaldan okunur.
pub fn serve(replies: Vec<Reply>) -> (String, Receiver<Seen>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let (sender, seen) = channel();
    std::thread::spawn(move || {
        for reply in replies {
            let Ok((stream, _)) = listener.accept() else { return };
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            let mut headers = HashMap::new();
            loop {
                let mut header = String::new();
                reader.read_line(&mut header).unwrap();
                let Some((name, value)) = header.trim_end().split_once(':') else { break };
                headers.insert(name.to_lowercase(), value.trim().to_string());
            }
            let length = headers.get("content-length").map_or(0, |v| v.parse().unwrap());
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            let body = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let _ = sender.send(Seen { line: line.trim_end().into(), headers, body });
            let _ = write!(
                reader.get_mut(),
                "HTTP/1.1 {} X\r\n{}content-length: {}\r\nconnection: close\r\n\r\n{}",
                reply.status,
                reply.headers,
                reply.body.len(),
                reply.body
            );
        }
    });
    (address, seen)
}

pub fn client(provider: ProviderId, model: &str, url: &str) -> Client {
    Client::new(provider, model.into(), "gizli-anahtar".into(), url.into()).unwrap()
}

fn request() -> Request {
    Request {
        system: "sistem".into(),
        parts: vec![
            Part::Image { mime: "image/png".into(), data: vec![1, 2, 3] },
            Part::Text("istek".into()),
        ],
        name: "task",
        schema: json!({"type": "object", "properties": {"title": {"type": "string"}}}),
        lang: Lang::En,
        ..Default::default()
    }
}

const ANSWER: &str = r#"{"title":"Başlık","steps":["bir"]}"#;

async fn ask(client: &Client) -> crate::error::Result<Task> {
    client.generate::<Task>(request(), |_| Ok(())).await
}

fn claude_stream(events: &[Value]) -> Reply {
    let body = events
        .iter()
        .map(|event| format!("event: {}\ndata: {event}\n\n", event["type"].as_str().unwrap()))
        .collect();
    Reply { status: 200, headers: "content-type: text/event-stream\r\n", body }
}

fn claude_message(text: &str, stop_reason: &str) -> Reply {
    let (first, rest) = text.split_at(text.len() / 3);
    claude_stream(&[
        json!({"type": "message_start", "message": {
            "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
            "content": [], "stop_reason": null, "stop_sequence": null,
            "usage": {"input_tokens": 10, "output_tokens": 1},
        }}),
        json!({"type": "content_block_start", "index": 0,
            "content_block": {"type": "thinking", "thinking": "", "signature": ""}}),
        json!({"type": "content_block_delta", "index": 0,
            "delta": {"type": "signature_delta", "signature": "imza"}}),
        json!({"type": "content_block_stop", "index": 0}),
        json!({"type": "ping"}),
        json!({"type": "content_block_start", "index": 1,
            "content_block": {"type": "text", "text": ""}}),
        json!({"type": "content_block_delta", "index": 1,
            "delta": {"type": "text_delta", "text": first}}),
        json!({"type": "content_block_delta", "index": 1,
            "delta": {"type": "text_delta", "text": rest}}),
        json!({"type": "content_block_stop", "index": 1}),
        json!({"type": "message_delta",
            "delta": {"stop_reason": stop_reason, "stop_sequence": null},
            "usage": {"output_tokens": 20}}),
        json!({"type": "message_stop"}),
    ])
}

#[tokio::test]
async fn claude_streams_are_collected() {
    let (url, seen) = serve(vec![claude_message(ANSWER, "end_turn")]);
    let task = ask(&client(ProviderId::Anthropic, "claude-opus-5-6", &url)).await.unwrap();
    assert_eq!(task.title, "Başlık");

    let seen = seen.recv().unwrap();
    assert!(seen.line.starts_with("POST /v1/messages"), "{}", seen.line);
    assert_eq!(seen.headers["authorization"], "Bearer gizli-anahtar");
    assert!(seen.headers.contains_key("anthropic-version"));
    assert!(seen.headers["anthropic-beta"].contains("server-side-fallback"));
    assert_eq!(seen.body["stream"], true);
    assert_eq!(seen.body["output_config"]["format"]["type"], "json_schema");
    assert_eq!(seen.body["messages"][0]["content"][0]["type"], "image");
}

#[tokio::test]
async fn claude_problems_become_codes() {
    let cases = [
        (claude_message("{}", "max_tokens"), Code::Truncated),
        (claude_message("", "refusal"), Code::Refused),
        (error(401, "invalid x-api-key"), Code::Auth),
        (error(400, "Your credit balance is too low to access the API"), Code::Quota),
        (error(404, "model: claude-x"), Code::ModelMissing),
    ];
    for (reply, code) in cases {
        let (url, _seen) = serve(vec![reply]);
        let problem = ask(&client(ProviderId::Anthropic, "claude-opus-5-6", &url)).await;
        assert_eq!(problem.unwrap_err().code, code);
    }
}

#[tokio::test]
async fn openai_responses_are_read() {
    let reply = json!({"status": "completed", "error": null, "incomplete_details": null,
    "output": [
        {"type": "reasoning", "summary": []},
        {"type": "message", "role": "assistant", "content": [
            {"type": "output_text", "text": ANSWER, "annotations": []},
        ]},
    ]});
    let (url, seen) = serve(vec![ok(reply)]);
    let task = ask(&client(ProviderId::Openai, "gpt-6.2-sol", &url)).await.unwrap();
    assert_eq!(task.steps, ["bir"]);

    let seen = seen.recv().unwrap();
    assert_eq!(seen.line, "POST /responses HTTP/1.1");
    assert_eq!(seen.headers["authorization"], "Bearer gizli-anahtar");
    assert_eq!(seen.body["text"]["format"]["strict"], true);
    assert_eq!(seen.body["store"], false);
    assert_eq!(seen.body["input"][0]["content"][0]["image_url"], "data:image/png;base64,AQID");
}

#[tokio::test]
async fn gemini_writes_and_speaks() {
    let written = json!({"status": "completed", "steps": [
        {"type": "model_output", "content": [{"type": "text", "text": ANSWER}]},
    ]});
    let spoken = json!({"status": "completed", "steps": [
        {"type": "model_output", "content": [
            {"type": "audio", "mime_type": "audio/wav", "data": "UklGRg=="},
        ]},
    ]});
    let (url, seen) = serve(vec![ok(written), ok(spoken)]);
    let client = client(ProviderId::Gemini, "gemini-helium", &url);
    assert_eq!(ask(&client).await.unwrap().title, "Başlık");
    assert_eq!(client.speak("Merhaba", "Kore", Lang::Tr).await.unwrap(), b"RIFF");

    let written = seen.recv().unwrap();
    assert_eq!(written.line, "POST /interactions HTTP/1.1");
    assert_eq!(written.headers["x-goog-api-key"], "gizli-anahtar");
    assert_eq!(written.body["response_format"]["mime_type"], "application/json");
    let spoken = seen.recv().unwrap();
    assert_eq!(spoken.body["response_format"]["type"], "audio");
    assert_eq!(spoken.body["generation_config"]["speech_config"][0]["voice"], "Kore");
}

#[tokio::test]
async fn ollama_gets_a_large_enough_context() {
    let reply = json!({"message": {"role": "assistant", "content": ANSWER}, "done": true,
        "done_reason": "stop"});
    let (url, seen) = serve(vec![ok(reply)]);
    ask(&client(ProviderId::Ollama, "qwen", &url)).await.unwrap();

    let seen = seen.recv().unwrap();
    assert_eq!(seen.line, "POST /api/chat HTTP/1.1");
    assert!(!seen.headers.contains_key("authorization"));
    assert_eq!(seen.body["messages"][1]["images"][0], "AQID");
    assert_eq!(seen.body["options"]["num_ctx"], 16_384);
}

#[tokio::test]
async fn servers_without_schema_support_get_the_schema_as_text() {
    let reply = json!({"choices": [{"finish_reason": "stop",
        "message": {"role": "assistant", "content": format!("```json\n{ANSWER}\n```")}}]});
    let (url, seen) = serve(vec![error(400, "response_format is not supported"), ok(reply)]);
    let client = client(ProviderId::Compatible, "yerel", &format!("{url}/v1/"));
    ask(&client).await.unwrap();

    let first = seen.recv().unwrap();
    assert_eq!(first.line, "POST /v1/chat/completions HTTP/1.1");
    assert_eq!(first.body["response_format"]["type"], "json_schema");
    let second = seen.recv().unwrap();
    assert_eq!(second.body["response_format"]["type"], "json_object");
    let content = second.body["messages"][1]["content"].as_array().unwrap();
    assert!(content.last().unwrap()["text"].as_str().unwrap().contains("JSON schema"));
}

#[tokio::test]
async fn busy_servers_are_tried_again_and_bad_replies_explained() {
    let reply = |text: &str| {
        ok(json!({"choices": [{"finish_reason": "stop", "message": {"content": text}}]}))
    };
    let (url, seen) =
        serve(vec![error(429, "Too many requests"), reply("bugun olmaz"), reply(ANSWER)]);
    ask(&client(ProviderId::Compatible, "yerel", &url)).await.unwrap();

    let bodies: Vec<Value> = seen.iter().take(3).map(|seen| seen.body).collect();
    assert_eq!(bodies[0], bodies[1], "yogunlukta ayni istek yinelenir");
    let retry = bodies[2]["messages"][1]["content"].as_array().unwrap();
    let told = retry.last().unwrap()["text"].as_str().unwrap();
    assert!(told.contains("no JSON object"), "{told}");
}

#[tokio::test]
async fn model_lists_leave_out_what_cannot_write_lessons() {
    let names = |models: Vec<super::ModelInfo>| -> Vec<String> {
        models.into_iter().map(|model| model.id).collect()
    };
    let claude = json!({"data": [{"type": "model", "id": "claude-opus-5-6",
        "display_name": "Claude Opus 5.6", "created_at": "2026-12-01T00:00:00Z"}],
        "has_more": false, "first_id": "claude-opus-5-6", "last_id": "claude-opus-5-6"});
    let openai = json!({"data": [
        {"id": "gpt-6-luna", "created": 1}, {"id": "gpt-6.2-sol", "created": 2},
        {"id": "gpt-realtime-2.1", "created": 3}, {"id": "text-embedding-4", "created": 4}]});
    let gemini = json!({"models": [
        {"name": "models/gemini-helium", "displayName": "Gemini Helium"},
        {"name": "models/gemini-3.8-flash-tts", "displayName": "TTS"},
        {"name": "models/imagen-5", "displayName": "Imagen"}]});
    let ollama = json!({"models": [
        {"name": "qwen4:8b", "details": {"parameter_size": "8B"}}, {"name": "nomic-embed-text"}]});
    let cases = [
        (ProviderId::Anthropic, claude, "GET /v1/models", vec!["claude-opus-5-6"]),
        (ProviderId::Openai, openai, "GET /models ", vec!["gpt-6.2-sol", "gpt-6-luna"]),
        (ProviderId::Gemini, gemini, "GET /models?pageSize=200 ", vec!["gemini-helium"]),
        (ProviderId::Ollama, ollama, "GET /api/tags ", vec!["qwen4:8b"]),
    ];
    for (provider, reply, line, expected) in cases {
        let (url, seen) = serve(vec![ok(reply)]);
        assert_eq!(names(client(provider, "", &url).models().await.unwrap()), expected);
        let seen = seen.recv().unwrap();
        assert!(seen.line.starts_with(line), "{}", seen.line);
    }
}

#[tokio::test]
async fn an_unreachable_server_is_a_network_problem() {
    let address = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
    let client = client(ProviderId::Compatible, "yerel", &format!("http://{address}"));
    assert_eq!(client.models().await.unwrap_err().code, Code::Network);
}
