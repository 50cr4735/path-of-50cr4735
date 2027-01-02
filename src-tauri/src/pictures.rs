//! Ders notunun görselleri: yapay zekânın SVG olarak çizdiği resimler ile Typst'in çizdiği şema ve
//! grafikler. Çizim yapay zekâdan ya da başkasının ders dosyasından gelir; yalnızca bilinen şekiller
//! ve özellikler alınır, dosyaya ya da adrese bağlanan hiçbir şey geçmez.

use std::collections::HashSet;
use std::fmt::Write as _;

use quick_xml::events::{BytesStart, Event};
use serde_json::{Value, json};

use crate::model::{Lang, Mark, Pictures, Visual};

/// Basamağın klasöründeki dosya.
pub const FILE: &str = "pictures.json";

/// Her türün adı, en az ve en çok öğe sayısı. Çizimin öğesi yoktur.
pub const KINDS: [(&str, usize, usize); 10] = [
    ("drawing", 0, 0),
    ("steps", 2, 6),
    ("cycle", 3, 6),
    ("timeline", 2, 6),
    ("compare", 2, 4),
    ("facts", 2, 4),
    ("bars", 2, 8),
    ("line", 3, 12),
    ("parts", 2, 6),
    ("formula", 1, 6),
];

const MAX_SVG: usize = 60_000;
const MAX_DEPTH: usize = 40;
/// Çizimin çevresindeki pay, kenarının oranı olarak.
const MARGIN: f64 = 0.04;
/// Bundan az şekilden oluşan çizim resim sayılmaz.
const LEAST_SHAPES: usize = 3;

/// Yapay zekâ gölgelendirmeyi elle yazmasın diye hazır boyalar: ad ve yukarıdan aşağıya renkleri.
const PAINTS: [(&str, [&str; 3]); 20] = [
    ("steel", ["#eef3f7", "#a9b7c4", "#6c7c8b"]),
    ("iron", ["#8b97a3", "#56626e", "#333d47"]),
    ("gold", ["#ffe9a3", "#eeb83c", "#a8741a"]),
    ("copper", ["#f6c19b", "#cf7d48", "#8a4a25"]),
    ("wood", ["#d7a670", "#a9733f", "#744a26"]),
    ("stone", ["#c9cdd1", "#979fa6", "#666e76"]),
    ("earth", ["#b0835a", "#835a39", "#553822"]),
    ("leaf", ["#a6dc74", "#5cab46", "#2f7434"]),
    ("paper", ["#fffdf6", "#f1ead9", "#d9ceb4"]),
    ("glass", ["#e3f6ff", "#a6d8ee", "#73b4d3"]),
    ("water", ["#8fdcf5", "#3ba3d8", "#1f6aa8"]),
    ("sky", ["#5aa9e6", "#9fd0f2", "#dff1fb"]),
    ("fire", ["#ffe27a", "#ff9838", "#e0452b"]),
    ("skin", ["#f7cfae", "#e3a77d", "#c07f57"]),
    ("red", ["#ff9a93", "#e5534f", "#a82e36"]),
    ("orange", ["#ffc98a", "#f2913a", "#b95f17"]),
    ("green", ["#9be3a8", "#45b26b", "#22784a"]),
    ("blue", ["#9cc6ff", "#4a86e0", "#2955a3"]),
    ("violet", ["#d3bdff", "#9670e6", "#5f41a8"]),
    ("pink", ["#ffc0dc", "#ec74a8", "#ae4278"]),
];

pub fn paint_names() -> String {
    PAINTS.map(|(name, _)| name).join(", ")
}

/// Kullanılabilen görseller. `sections`: notun bölüm sayısı.
pub fn usable(pictures: &Pictures, sections: usize) -> Vec<&Visual> {
    pictures
        .visuals
        .iter()
        .filter(|one| (1..=sections).contains(&one.section) && flaw(one).is_none())
        .collect()
}

/// Görselin neden kullanılamayacağı.
pub fn flaw(visual: &Visual) -> Option<String> {
    let kind = visual.kind.as_str();
    let Some((_, least, most)) = KINDS.iter().find(|(name, ..)| *name == kind) else {
        return Some(format!("unknown kind {kind:?}"));
    };
    if kind == "drawing" {
        return drawing(&visual.svg, "#000000").err();
    }
    let items = &visual.items;
    if !(*least..=*most).contains(&items.len()) {
        return Some(format!("{kind} needs {least} to {most} items, it has {}", items.len()));
    }
    if items.iter().any(|item| item.label.trim().is_empty()) {
        return Some(format!("an item of {kind} has no label"));
    }
    let values = || items.iter().map(|item| item.value);
    match kind {
        "bars" | "line" | "parts" if values().any(|v| !v.is_finite() || v.abs() > 1e15) => {
            Some(format!("{kind} has a value that is not a number"))
        }
        "bars" | "parts" if values().any(|v| v < 0.0) || values().sum::<f64>() <= 0.0 => {
            Some(format!("the values of {kind} must be positive"))
        }
        "line" if values().all(|v| v == items[0].value) => {
            Some("all values of the line are the same".into())
        }
        _ => None,
    }
}

/// Şablonun okuduğu hali. `ink`: sayfanın yazı rengi.
pub fn sheet_data(visual: &Visual, lang: Lang, ink: &str) -> Value {
    let (svg, ratio) = match drawing(&visual.svg, ink) {
        Ok(drawn) if visual.kind == "drawing" => (drawn.svg, drawn.ratio),
        _ => (String::new(), 1.0),
    };
    let shown = |item: &Mark| match visual.kind.as_str() {
        "bars" | "line" | "parts" => amount(item.value, visual.unit.trim(), lang),
        _ => String::new(),
    };
    json!({
        "kind": visual.kind,
        "caption": short(&visual.caption, 220),
        "svg": svg,
        "ratio": ratio,
        "items": visual.items.iter().map(|item| json!({
            "icon": emoji(&item.icon),
            "label": short(&item.label, 80),
            "text": short(&item.text, 260),
            "value": item.value,
            "shown": shown(item),
        })).collect::<Vec<_>>(),
    })
}

/// Model düz metin yerine işaret kullandıysa işaretler yazıda görünmesin.
fn short(text: &str, most: usize) -> String {
    let text = text.replace("**", "").replace('`', "");
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= most {
        return text;
    }
    let mut cut: String = text.chars().take(most).collect();
    if let Some(end) = cut.rfind(' ').filter(|end| *end > most / 2) {
        cut.truncate(end);
    }
    cut + "…"
}

/// Yalnızca resim karakteri; sözcük ya da harf geldiyse boş.
fn emoji(text: &str) -> String {
    let text = text.trim();
    let drawn = |c: char| matches!(c, '\u{2190}'..='\u{2bff}' | '\u{1f000}'..='\u{1faff}');
    let joins = |c: char| matches!(c, '\u{200d}' | '\u{fe0f}' | '\u{20e3}');
    let fits = text.chars().count() <= 8 && text.chars().all(|c| drawn(c) || joins(c));
    if fits { text.into() } else { String::new() }
}

/// Sayıyı dilin yazdığı gibi yazar: 1234.5 → "1.234,5 km".
pub fn amount(value: f64, unit: &str, lang: Lang) -> String {
    let digits = match value.abs() {
        size if size >= 100.0 || size.fract() < 1e-9 => 0,
        size if size >= 1.0 => 2,
        _ => 3,
    };
    let plain = format!("{:.digits$}", value.abs());
    let (whole, rest) = plain.split_once('.').unwrap_or((&plain, ""));
    let rest = rest.trim_end_matches('0');
    let (comma, gap) = match lang {
        Lang::En | Lang::Zh => (".", ","),
        Lang::Tr | Lang::De => (",", "."),
        Lang::Ru => (",", "\u{a0}"),
    };
    let mut text = String::from(if value < 0.0 { "−" } else { "" });
    // Dört basamaklı sayı çoğu kez yıldır, ayrılmaz.
    if whole.len() > 4 {
        for (at, digit) in whole.chars().enumerate() {
            if at > 0 && (whole.len() - at).is_multiple_of(3) {
                text.push_str(gap);
            }
            text.push(digit);
        }
    } else {
        text.push_str(whole);
    }
    if !rest.is_empty() {
        text.push_str(comma);
        text.push_str(rest);
    }
    match unit {
        "" => text,
        "%" if lang == Lang::Tr => format!("%{text}"),
        "%" if matches!(lang, Lang::En | Lang::Zh) => format!("{text}%"),
        unit => format!("{text}\u{a0}{unit}"),
    }
}

// ---- SVG ---------------------------------------------------------------------------

#[derive(Debug)]
pub struct Drawing {
    pub svg: String,
    /// Genişliğin yüksekliğe oranı.
    pub ratio: f64,
}

const TAGS: [&str; 15] = [
    "g",
    "path",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polyline",
    "polygon",
    "text",
    "tspan",
    "defs",
    "linearGradient",
    "radialGradient",
    "stop",
    "clipPath",
];

const ATTRIBUTES: [&str; 55] = [
    "id",
    "d",
    "x",
    "y",
    "x1",
    "y1",
    "x2",
    "y2",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "fx",
    "fy",
    "dx",
    "dy",
    "width",
    "height",
    "points",
    "transform",
    "fill",
    "fill-opacity",
    "fill-rule",
    "clip-rule",
    "clip-path",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-miterlimit",
    "opacity",
    "offset",
    "stop-color",
    "stop-opacity",
    "gradientUnits",
    "gradientTransform",
    "spreadMethod",
    "clipPathUnits",
    "font-size",
    "font-weight",
    "font-style",
    "text-anchor",
    "dominant-baseline",
    "letter-spacing",
    "rotate",
    "textLength",
    "lengthAdjust",
    "color",
    "paint-order",
    "visibility",
    "display",
];

fn escaped(text: &str) -> String {
    quick_xml::escape::escape(text).into_owned()
}

/// Tek başına duran `&` XML'i bozar; "Q&A" gibi yazılar düzeltilir.
fn mended(svg: &str) -> String {
    let mut out = String::with_capacity(svg.len());
    for (at, part) in svg.split('&').enumerate() {
        if at > 0 {
            let name = part.split(';').next().unwrap_or_default();
            let known = part.contains(';')
                && (matches!(name, "amp" | "lt" | "gt" | "quot" | "apos")
                    || (name.starts_with('#') && name.len() < 9));
            out.push_str(if known { "&" } else { "&amp;" });
        }
        out.push_str(part);
    }
    out
}

fn entity(name: &str) -> Option<String> {
    Some(match name {
        "amp" => "&".into(),
        "lt" => "<".into(),
        "gt" => ">".into(),
        "quot" => "\"".into(),
        "apos" => "'".into(),
        _ => {
            let code = name.strip_prefix('#')?;
            let number = match code.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                None => code.parse().ok()?,
            };
            char::from_u32(number).filter(|c| !c.is_control())?.to_string()
        }
    })
}

/// İzin verilen özellikler, yazılacakları biçimde. `style` içindekiler de özellik olarak yazılır.
fn attributes(tag: &BytesStart, ink: &str) -> Result<Vec<(String, String)>, String> {
    let mut found: Vec<(String, String)> = Vec::new();
    for attribute in tag.attributes() {
        let attribute = attribute.map_err(|e| e.to_string())?;
        let name = attribute.key.as_ref().to_string();
        let value = attribute.value.to_string();
        let value = quick_xml::escape::unescape(&value).map_err(|e| e.to_string())?.into_owned();
        if name == "style" {
            let pairs = value.split(';').filter_map(|one| one.split_once(':'));
            for (name, value) in pairs {
                found.push((name.trim().into(), value.trim().into()));
            }
        } else {
            found.push((name, value));
        }
    }
    let mut seen = HashSet::new();
    found.retain(|(name, value)| {
        let lower = value.to_lowercase();
        // Yalnızca çizimin içindeki bir boyaya ya da kırpmaya bağlanabilir.
        let inside = lower.matches("url(").count() == lower.matches("url(#").count();
        ATTRIBUTES.contains(&name.as_str()) && inside && seen.insert(name.clone())
    });
    for (_, value) in &mut found {
        if value.trim().eq_ignore_ascii_case("currentcolor") {
            *value = ink.into();
        }
    }
    Ok(found)
}

/// `viewBox`, yoksa `width` ve `height`.
fn frame(tag: &BytesStart) -> Option<[f64; 4]> {
    let read = |name: &str| {
        tag.try_get_attribute(name).ok().flatten().map(|found| found.value.into_owned())
    };
    let numbers = |text: String| -> Option<Vec<f64>> {
        text.split([' ', ',', '\t', '\n'])
            .filter(|part| !part.is_empty())
            .map(|part| part.trim_end_matches("px").parse::<f64>().ok())
            .collect()
    };
    let size = |name: &str| read(name).and_then(numbers)?.first().copied();
    let frame = match read("viewBox").and_then(numbers) {
        Some(found) => <[f64; 4]>::try_from(found).ok()?,
        None => [0.0, 0.0, size("width")?, size("height")?],
    };
    let [_, _, width, height] = frame;
    let sound = frame.iter().all(|n| n.is_finite() && n.abs() < 1e5) && width > 1.0 && height > 1.0;
    (sound && (0.3..=5.0).contains(&(width / height))).then_some(frame)
}

/// Çizimi denetleyip baştan yazar: bilinmeyen etiketler içleriyle birlikte düşer.
pub fn drawing(svg: &str, ink: &str) -> Result<Drawing, String> {
    let start = svg.find("<svg").ok_or("there is no <svg> element")?;
    let end = svg.rfind("</svg>").ok_or("the <svg> element is not closed")? + "</svg>".len();
    if end <= start || end - start > MAX_SVG {
        return Err("the drawing is too long".into());
    }
    let text = mended(&svg[start..end]);
    let mut reader = quick_xml::Reader::from_str(&text);
    let (mut body, mut ids) = (String::new(), HashSet::new());
    let (mut box_, mut shapes) = (None, 0);
    // Açık etiketler; `skipped`: içi atılan etiketin derinliği.
    let (mut open, mut skipped): (Vec<String>, usize) = (Vec::new(), 0);
    loop {
        let event = reader.read_event().map_err(|e| e.to_string())?;
        let empty = matches!(event, Event::Empty(_));
        match event {
            Event::Start(tag) | Event::Empty(tag) => {
                let name = tag.local_name().as_ref().to_string();
                if box_.is_none() {
                    box_ = Some(frame(&tag).ok_or("the viewBox is missing or unusable")?);
                    continue;
                }
                if skipped > 0 || !TAGS.contains(&name.as_str()) {
                    skipped += usize::from(!empty);
                    continue;
                }
                if open.len() >= MAX_DEPTH {
                    return Err("the drawing is nested too deeply".into());
                }
                let drawn = ["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"];
                shapes += usize::from(drawn.contains(&name.as_str()));
                let _ = write!(body, "<{name}");
                for (key, value) in attributes(&tag, ink)? {
                    if key == "id" {
                        ids.insert(value.clone());
                    }
                    let _ = write!(body, " {key}=\"{}\"", escaped(&value));
                }
                body.push_str(if empty { "/>" } else { ">" });
                if !empty {
                    open.push(name);
                }
            }
            Event::End(_) if skipped > 0 => skipped -= 1,
            Event::End(_) => match open.pop() {
                Some(name) => {
                    let _ = write!(body, "</{name}>");
                }
                // Çizimin kendi etiketi kapandı.
                None => break,
            },
            Event::Text(text) if skipped == 0 => body.push_str(&escaped(&text.xml10_content())),
            Event::GeneralRef(name) if skipped == 0 => {
                body.push_str(&escaped(&entity(&name.xml10_content()).unwrap_or_default()));
            }
            Event::Eof => return Err("the <svg> element is not closed".into()),
            _ => {}
        }
    }
    if shapes < LEAST_SHAPES {
        return Err(format!("the drawing has only {shapes} shapes"));
    }
    // Modeller yazının genişliğini tutturamaz; kenara taşan etiket kesilmesin diye pay bırakılır.
    let [x, y, width, height] = box_.ok_or("there is no <svg> element")?;
    let (x, y) = (x - width * MARGIN, y - height * MARGIN);
    let (width, height) = (width * (1.0 + 2.0 * MARGIN), height * (1.0 + 2.0 * MARGIN));
    let mut paints = String::new();
    for (name, colors) in PAINTS.iter().filter(|(name, _)| !ids.contains(*name)) {
        let _ =
            write!(paints, "<linearGradient id=\"{name}\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\">");
        for (at, color) in colors.iter().enumerate() {
            let _ = write!(paints, "<stop offset=\"{}\" stop-color=\"{color}\"/>", at as f64 / 2.0);
        }
        paints.push_str("</linearGradient>");
    }
    Ok(Drawing {
        svg: format!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"{x} {y} {width} {height}\" \
width=\"{width}\" height=\"{height}\" font-family=\"Segoe UI, Noto Sans, Microsoft YaHei, \
Noto Sans CJK SC\" fill=\"{ink}\"><defs>{paints}</defs>{body}</svg>"
        ),
        ratio: width / height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHAPES: &str =
        "<circle cx='5' cy='5' r='4'/><rect width='3' height='3'/><path d='M0 0H9'/>";

    fn drawn(body: &str) -> Result<Drawing, String> {
        drawing(&format!("<svg viewBox='0 0 640 360'>{SHAPES}{body}</svg>"), "#123456")
    }

    #[test]
    fn a_drawing_keeps_its_shapes_and_takes_the_ink_of_the_page() {
        let made = drawn(
            "<g stroke='currentColor'><text x='9' style='fill: currentColor; font-size:20'>Q&A \
&lt; 3</text></g><path d='M0 0H5' fill='url(#steel)'/>",
        )
        .unwrap();
        assert!((made.ratio - 640.0 / 360.0).abs() < 1e-9);
        for part in [
            "<g stroke=\"#123456\">",
            "fill=\"#123456\" font-size=\"20\">Q&amp;A &lt; 3</text></g>",
            "id=\"steel\"",
            "fill=\"url(#steel)\"",
        ] {
            assert!(made.svg.contains(part), "{part}: {}", made.svg);
        }
    }

    #[test]
    fn nothing_outside_the_drawing_can_be_reached() {
        let made = drawn(
            "<image href='file:///C:/gizli.png'/><script>alert(1)</script><use href='#a'/>\
<foreignObject><g><text>gizli</text></g></foreignObject><style>*{fill:url(http://a)}</style>\
<rect onclick='x()' href='http://a' fill='url(http://a/b)' stroke='url(#gold)'/>",
        )
        .unwrap();
        for word in ["image", "script", "alert", "use", "gizli", "style", "http://a", "onclick"] {
            assert!(!made.svg.contains(word), "{word}: {}", made.svg);
        }
        assert!(made.svg.contains("<rect stroke=\"url(#gold)\"/>"));
    }

    #[test]
    fn broken_drawings_say_what_is_wrong() {
        for (svg, reason) in [
            ("bir resim", "no <svg>"),
            ("<svg viewBox='0 0 9 9'><path d='M0 0'/>", "not closed"),
            ("<svg viewBox='0 0 9 9'><path d='M0 0'/></svg>", "only 1"),
            (&format!("<svg>{SHAPES}</svg>"), "viewBox"),
            (&format!("<svg viewBox='0 0 9 9'><g>{SHAPES}</svg>"), ""),
        ] {
            let error = drawing(svg, "#000").unwrap_err();
            assert!(error.contains(reason), "{svg}: {error}");
        }
        let deep = format!("{}{}", "<g>".repeat(60), "</g>".repeat(60));
        assert!(drawn(&deep).unwrap_err().contains("nested"));
    }

    #[test]
    fn own_paints_win_over_the_ready_ones() {
        let made =
            drawn("<defs><linearGradient id='sky'><stop offset='0'/></linearGradient></defs>")
                .unwrap();
        assert_eq!(made.svg.matches("id=\"sky\"").count(), 1);
    }

    #[test]
    fn numbers_are_written_as_the_language_writes_them() {
        for (value, unit, lang, text) in [
            (12345.5, "km", Lang::Tr, "12.346\u{a0}km"),
            (1885.0, "", Lang::Tr, "1885"),
            (9.81, "m/s²", Lang::De, "9,81\u{a0}m/s²"),
            (9.5, "", Lang::En, "9.5"),
            (58.0, "%", Lang::Tr, "%58"),
            (58.0, "%", Lang::En, "58%"),
            (-0.25, "", Lang::Ru, "−0,25"),
        ] {
            assert_eq!(amount(value, unit, lang), text);
        }
    }

    #[test]
    fn only_figures_that_can_be_drawn_are_used() {
        let item =
            |label: &str, value: f64| Mark { label: label.into(), value, ..Default::default() };
        let one = |section, kind: &str, items: Vec<Mark>| Visual {
            section,
            kind: kind.into(),
            items,
            ..Default::default()
        };
        let good = vec![item("a", 1.0), item("b", 2.0), item("c", 3.0)];
        let pictures = Pictures {
            visuals: vec![
                one(1, "bars", good.clone()),
                one(4, "bars", good.clone()),
                one(0, "steps", good.clone()),
                one(2, "pasta", good.clone()),
                one(2, "cycle", good[..2].to_vec()),
                one(2, "parts", vec![item("a", 0.0), item("b", 0.0)]),
                one(2, "bars", vec![item("a", -1.0), item("b", 4.0)]),
                one(2, "line", vec![item("a", 2.0), item("b", 2.0), item("c", 2.0)]),
                one(2, "steps", vec![item("a", 0.0), item(" ", 0.0)]),
                one(2, "drawing", vec![]),
                one(2, "steps", good),
            ],
            ..Default::default()
        };
        let kinds: Vec<_> =
            usable(&pictures, 3).iter().map(|v| (v.section, v.kind.as_str())).collect();
        assert_eq!(kinds, [(1, "bars"), (2, "steps")]);
    }

    #[test]
    fn icons_are_pictures_and_texts_are_plain() {
        assert_eq!(emoji(" 🌍 "), "🌍");
        assert_eq!(emoji("👩‍🏫"), "👩‍🏫");
        assert_eq!(emoji("globe"), "");
        assert_eq!(short("bir **kalın**  `söz`", 40), "bir kalın söz");
        assert_eq!(short("uzun uzun uzun uzun", 12), "uzun uzun…");
    }
}
