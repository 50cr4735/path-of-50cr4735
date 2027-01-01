//! Modelin yazdığı JSON'u okur. Şemaya uymayı garanti edemeyen küçük modeller
//! için kod çitlerine, sondaki virgüllere, metin içindeki düz satır sonlarına ve
//! `null` alanlara hoşgörülüdür.

use serde::de::DeserializeOwned;
use serde_json::{Map, Value, json};

pub fn parse<T: DeserializeOwned>(text: &str) -> Result<T, String> {
    let mut value = parse_value(text).or_else(|e| only_code(text).ok_or(e))?;
    drop_nulls(&mut value);
    serde_json::from_value(value).map_err(|e| format!("the JSON does not fit the schema: {e}"))
}

fn parse_value(text: &str) -> Result<Value, String> {
    let text = text.trim().trim_start_matches('\u{feff}');
    if let Ok(value @ Value::Object(_)) = serde_json::from_str(text) {
        return Ok(value);
    }
    let start = text.find('{').ok_or("the reply contains no JSON object")?;
    let end = text.rfind('}').filter(|end| *end > start).ok_or("the JSON object is cut off")?;
    let body = &text[start..=end];
    serde_json::from_str(body)
        .or_else(|_| serde_json::from_str(&mended(body)))
        .map_err(|e| format!("the reply is not valid JSON: {e}"))
}

/// Yarıda kesilmiş ya da bir yeri bozuk cevaptan, tam okunabilen üst düzey nesneleri kurtarır.
pub fn salvage(text: &str, fields: &[&String]) -> Map<String, Value> {
    let (raw, mended) = (text, mended(text));
    let read = |text: &str, field: &str| {
        let key = format!("\"{field}\"");
        text.match_indices(&key).find_map(|(at, _)| {
            let rest = text[at + key.len()..].trim_start().strip_prefix(':')?.trim_start();
            let mut values = serde_json::Deserializer::from_str(rest).into_iter::<Value>();
            values.next()?.ok().filter(Value::is_object)
        })
    };
    let mut saved = Map::new();
    for field in fields {
        if let Some(mut value) = read(raw, field).or_else(|| read(&mended, field)) {
            drop_nulls(&mut value);
            saved.insert(field.to_string(), value);
        }
    }
    saved
}

/// Program istenince JSON yerine yalnızca kod bloğu yazan modeller için.
fn only_code(text: &str) -> Option<Value> {
    let (_, rest) = text.split_once("```")?;
    let (language, rest) = rest.split_once('\n')?;
    let (code, _) = rest.rsplit_once("```")?;
    matches!(language.trim(), "js" | "javascript").then(|| json!({"code": code}))
}

/// Sondaki virgülleri atar, metin içindeki düz satır sonlarını kaçışlı yazar.
fn mended(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let (mut in_string, mut escaped) = (false, false);
    for c in text.chars() {
        if in_string {
            in_string = escaped || c != '"';
            escaped = c == '\\' && !escaped;
            if let Some(written) = [('\n', "\\n"), ('\r', "\\r"), ('\t', "\\t")]
                .iter()
                .find_map(|(raw, written)| (c == *raw).then_some(written))
            {
                out.push_str(written);
                continue;
            }
        } else if c == '"' {
            in_string = true;
        } else if c == '}' || c == ']' {
            let kept = out.trim_end().len();
            if out[..kept].ends_with(',') {
                out.truncate(kept - 1);
            }
        }
        out.push(c);
    }
    out
}

fn drop_nulls(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.retain(|_, v| !v.is_null());
            map.values_mut().for_each(drop_nulls);
        }
        Value::Array(items) => {
            items.retain(|v| !v.is_null());
            items.iter_mut().for_each(drop_nulls);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Task;

    #[test]
    fn reads_plain_fenced_and_slightly_broken_json() {
        for text in [
            r#"{"title":"A","steps":["b"]}"#,
            "```json\n{\"title\":\"A\",\"steps\":[\"b\"]}\n```",
            "Here you go:\n{\"title\":\"A\",\"steps\":[\"b\",],}\nEnjoy!",
            r#"{"title":"A","steps":["b",null],"brief":null}"#,
        ] {
            let task: Task = parse(text).unwrap_or_else(|e| panic!("{text}: {e}"));
            assert_eq!((task.title.as_str(), task.steps.len()), ("A", 1), "{text}");
        }
    }

    #[test]
    fn commas_inside_strings_survive() {
        let task: Task = parse(r#"{"title":"a,} \",]","steps":[],}"#).unwrap();
        assert_eq!(task.title, "a,} \",]");
    }

    #[test]
    fn programs_survive_raw_line_ends_and_missing_json() {
        let wanted = "function* film(stage) {\n  yield* wait(1);\n}";
        let raw = format!("{{\"code\": \"{wanted}\"}}");
        let fenced = format!("Here is the film:\n```js\n{wanted}```\nEnjoy!");
        for reply in [raw, fenced] {
            let value: Value = parse(&reply).unwrap();
            assert_eq!(value["code"], wanted, "{reply}");
        }
        assert!(parse::<Value>("```python\nprint(1)\n```").is_err());
    }

    #[test]
    fn whole_objects_are_saved_from_a_broken_reply() {
        let fields = ["notes", "script", "game"].map(String::from);
        let fields: Vec<&String> = fields.iter().collect();
        // `script` içinde kaçışsız tırnak var, `game` yarıda kesilmiş.
        let text = "{\"notes\": {\"title\": \"A\nB\"}, \"script\": {\"x\": \"o \"bu\" dedi\"}, \"game\": {\"y\": [1";
        let saved = salvage(text, &fields);
        assert_eq!(saved.len(), 1);
        assert_eq!(saved["notes"]["title"], "A\nB");
    }

    #[test]
    fn unusable_replies_explain_why() {
        assert!(parse::<Task>("no json").unwrap_err().contains("no JSON object"));
        assert!(parse::<Task>(r#"{"title":"A"#).unwrap_err().contains("cut off"));
        assert!(parse::<Task>(r#"{"steps":"x"}"#).unwrap_err().contains("schema"));
    }
}
