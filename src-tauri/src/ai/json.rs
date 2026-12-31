//! Modelin yazdığı JSON'u okur. Şemaya uymayı garanti edemeyen küçük modeller
//! için kod çitlerine, sondaki virgüllere ve `null` alanlara hoşgörülüdür.

use serde::de::DeserializeOwned;
use serde_json::Value;

pub fn parse<T: DeserializeOwned>(text: &str) -> Result<T, String> {
    let mut value = parse_value(text)?;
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
        .or_else(|_| serde_json::from_str(&without_trailing_commas(body)))
        .map_err(|e| format!("the reply is not valid JSON: {e}"))
}

fn without_trailing_commas(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let (mut in_string, mut escaped) = (false, false);
    for c in text.chars() {
        if in_string {
            in_string = escaped || c != '"';
            escaped = c == '\\' && !escaped;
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
    fn unusable_replies_explain_why() {
        assert!(parse::<Task>("no json").unwrap_err().contains("no JSON object"));
        assert!(parse::<Task>(r#"{"title":"A"#).unwrap_err().contains("cut off"));
        assert!(parse::<Task>(r#"{"steps":"x"}"#).unwrap_err().contains("schema"));
    }
}
