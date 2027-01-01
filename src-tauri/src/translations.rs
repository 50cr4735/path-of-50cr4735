//! Beş dil dosyası birbirini tutuyor mu, arayüzün istediği her metin var mı?

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde_json::Value;

const LANGUAGES: [&str; 5] = ["tr", "en", "de", "ru", "zh"];

type Words = BTreeMap<String, Value>;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

fn words(language: &str) -> Words {
    let path = root().join(format!("ui/i18n/{language}.json"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn sources(dir: &Path, all: &mut String) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            sources(&path, all);
        } else if path.extension().is_some_and(|ext| ext == "js") {
            all.push_str(&std::fs::read_to_string(path).unwrap());
        }
    }
}

/// Metnin biçimleri: düz metinde bir tane, çoğullu metinde her biçim ayrı.
fn forms(value: &Value) -> Vec<(&str, &str)> {
    match value {
        Value::String(text) => vec![("other", text)],
        Value::Object(map) => {
            map.iter().map(|(form, text)| (form.as_str(), text.as_str().unwrap())).collect()
        }
        _ => panic!("beklenmeyen değer: {value}"),
    }
}

fn placeholders(text: &str) -> BTreeSet<&str> {
    text.split('{').skip(1).map(|rest| rest.split_once('}').expect("kapanmayan {").0).collect()
}

/// `before` ile `after` arasında kalan bütün parçalar.
fn between<'a>(source: &'a str, before: &str, after: char) -> BTreeSet<&'a str> {
    source.split(before).skip(1).filter_map(|rest| rest.split(after).next()).collect()
}

#[test]
fn every_language_has_the_same_texts() {
    let turkish = words("tr");
    for language in LANGUAGES {
        let other = words(language);
        let missing: Vec<_> = turkish.keys().filter(|key| !other.contains_key(*key)).collect();
        let extra: Vec<_> = other.keys().filter(|key| !turkish.contains_key(*key)).collect();
        assert!(
            missing.is_empty() && extra.is_empty(),
            "{language}: eksik {missing:?}, fazla {extra:?}"
        );
        for (key, value) in &other {
            let expected = placeholders(forms(&turkish[key])[0].1);
            for (form, text) in forms(value) {
                assert!(!text.trim().is_empty(), "{language} {key} boş");
                assert_eq!(placeholders(text), expected, "{language} {key} ({form})");
            }
        }
    }
}

#[test]
fn plural_texts_cover_every_form_of_the_language() {
    for language in LANGUAGES {
        let expected: BTreeSet<&str> = match language {
            "ru" => ["one", "few", "many", "other"].into(),
            _ => ["one", "other"].into(),
        };
        for (key, value) in words(language) {
            if value.is_object() {
                assert_ne!(language, "zh", "{key}: Çincede çoğul biçimi yok");
                let found: BTreeSet<&str> =
                    forms(&value).into_iter().map(|(form, _)| form).collect();
                assert_eq!(found, expected, "{language} {key}");
            }
        }
    }
}

#[test]
fn the_interface_uses_only_texts_that_exist_and_every_text_is_used() {
    let turkish = words("tr");
    let mut source = String::new();
    sources(&root().join("ui/js"), &mut source);

    // Her hata kodunun açıklaması var, fazladan açıklama yok.
    let list = include_str!("error.rs").split_once("pub enum Code {").unwrap().1;
    let mut codes: BTreeSet<String> = list
        .split_once('}')
        .unwrap()
        .0
        .lines()
        .map(|line| line.trim().trim_end_matches(','))
        .filter(|variant| !variant.is_empty() && !variant.starts_with("//"))
        .map(|variant| {
            let mut key = String::from("error.");
            for (i, letter) in variant.char_indices() {
                if letter.is_uppercase() && i > 0 {
                    key.push('_');
                }
                key.extend(letter.to_lowercase());
            }
            key
        })
        .collect();
    // Arayüzün kendi hataları.
    codes.extend(["error.unknown", "error.video"].map(String::from));
    let explained: BTreeSet<String> =
        turkish.keys().filter(|key| key.starts_with("error.")).cloned().collect();
    assert_eq!(codes, explained);

    for before in ["(t('", " t('", "[t('", "{t('", "`t('"] {
        for key in between(&source, before, '\'') {
            assert!(turkish.contains_key(key), "çevirisi olmayan metin: {key}");
        }
    }

    // t(`level.${…}`) gibi kullanımlarda anahtarın başı bilinir; `fault(` gibi adlar sayılmaz.
    let prefixes: Vec<&str> = source
        .match_indices("t(`")
        .filter(|(at, _)| !source[..*at].ends_with(char::is_alphanumeric))
        .filter_map(|(at, _)| source[at + 3..].split('`').next()?.split_once("${"))
        .map(|(start, _)| start)
        .collect();
    for prefix in &prefixes {
        assert!(turkish.keys().any(|key| key.starts_with(prefix)), "karşılıksız önek: {prefix}");
    }
    let unused: Vec<_> = turkish
        .keys()
        .filter(|key| !source.contains(&format!("'{key}'")))
        .filter(|key| !key.starts_with("error."))
        .filter(|key| !prefixes.iter().any(|prefix| key.starts_with(prefix)))
        .collect();
    assert!(unused.is_empty(), "kullanılmayan metinler: {unused:?}");
}
