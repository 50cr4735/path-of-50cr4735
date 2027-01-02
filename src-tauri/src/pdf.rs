//! Ders notunu Typst ile dizer: yazdırılabilir PDF ve okuyucudaki sayfa görüntüleri.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

use serde::Serialize;
use serde_json::{Value, json};
use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;

use crate::error::{AppError, Code, Result};
use crate::model::{Journey, Lang, Notes, Pictures, Style};
use crate::pictures;
use crate::terms;

pub struct Lesson {
    /// Yazdırılabilir, açık zeminli belge.
    pub pdf: Vec<u8>,
    /// Uygulamada okunan koyu sayfaların PNG görüntüleri.
    pub pages: Vec<Vec<u8>>,
}

/// Uzun sürebilir; ayrı bir iş parçacığında çağrılmalıdır.
pub fn lesson(
    journey: &Journey,
    index: usize,
    notes: &Notes,
    pictures: &Pictures,
) -> Result<Lesson> {
    typeset(journey, index, notes, pictures).or_else(|error| {
        // Denetimden geçip yine de dizilemeyen bir çizim dersi notsuz bırakmasın.
        let drawn = !pictures.cover.is_empty() || !pictures.visuals.is_empty();
        if drawn { typeset(journey, index, notes, &Pictures::default()) } else { Err(error) }
    })
}

/// Çizimlerdeki tek başına duran yazı ve çizgilerin rengi; şablondaki `ink` ile aynıdır.
const INK: [&str; 2] = ["#0e1b2a", "#dcebf2"];

fn failed(errors: &[String]) -> AppError {
    AppError::new(Code::Io, format!("PDF: {}", errors.join("; ")))
}

fn typeset(journey: &Journey, index: usize, notes: &Notes, pictures: &Pictures) -> Result<Lesson> {
    let paper = compile(journey, index, notes, pictures, false)?;
    let pdf = typst_pdf::pdf(&paper, &typst_pdf::PdfOptions::default()).map_err(|errors| {
        failed(&errors.iter().map(|e| e.message.to_string()).collect::<Vec<_>>())
    })?;
    let pages = paint(&compile(journey, index, notes, pictures, true)?)?;
    // Typst ara sonuçları saklar; uygulama uzun süre açık kalınca birikmesin.
    typst::comemo::evict(2);
    Ok(Lesson { pdf, pages })
}

fn compile(
    journey: &Journey,
    index: usize,
    notes: &Notes,
    pictures: &Pictures,
    dark: bool,
) -> Result<PagedDocument> {
    let mut data = document_data(journey, index, notes);
    data["dark"] = dark.into();
    // Kapağın zemini iki belgede de koyudur.
    let cover = pictures::drawing(&pictures.cover, INK[1]).ok();
    data["cover"] = cover.map_or(Value::Null, |one| json!({"svg": one.svg, "ratio": one.ratio}));
    let visuals = pictures::usable(pictures, notes.sections.len());
    for (at, section) in data["sections"].as_array_mut().into_iter().flatten().enumerate() {
        let own = visuals.iter().filter(|one| one.section == at + 1).take(2);
        let ink = INK[usize::from(dark)];
        section["visuals"] =
            own.map(|one| pictures::sheet_data(one, journey.language, ink)).collect();
    }
    typst::compile(&Sheet::new(&data.to_string()))
        .output
        .map_err(|errors| failed(&errors.iter().map(|e| e.message.to_string()).collect::<Vec<_>>()))
}

fn paint(document: &PagedDocument) -> Result<Vec<Vec<u8>>> {
    let options = typst_render::RenderOptions { pixel_per_pt: 2.0.into(), ..Default::default() };
    let png = |page| {
        typst_render::render(page, &options).encode_png().map_err(|e| failed(&[e.to_string()]))
    };
    document.pages().iter().map(png).collect()
}

fn labels(lang: Lang) -> Value {
    let [stage, objectives, example, tip, recap, glossary, practice, answers] = match lang {
        Lang::En => [
            "Stage",
            "You will be able to",
            "Example",
            "Tip",
            "Keep in mind",
            "Glossary",
            "Try it yourself",
            "Answers",
        ],
        Lang::Tr => [
            "Basamak",
            "Bu derste",
            "Örnek",
            "İpucu",
            "Aklında kalsın",
            "Sözlük",
            "Kendin dene",
            "Cevaplar",
        ],
        Lang::De => [
            "Stufe",
            "Lernziele",
            "Beispiel",
            "Tipp",
            "Zum Merken",
            "Glossar",
            "Zum Üben",
            "Lösungen",
        ],
        Lang::Ru => [
            "Ступень",
            "Цели урока",
            "Пример",
            "Совет",
            "Запомни",
            "Словарь",
            "Упражнения",
            "Ответы",
        ],
        Lang::Zh => ["台阶", "学习目标", "示例", "提示", "记住这些", "词汇表", "动手练习", "答案"],
    };
    json!({
        "stage": stage, "objectives": objectives, "example": example, "tip": tip,
        "recap": recap, "glossary": glossary, "practice": practice, "answers": answers,
    })
}

/// Tek başına yapılan belgenin kapağında basamak yerine yazan tür.
fn kind_name(style: Style, lang: Lang) -> &'static str {
    let [notes, summary, worksheet] = match lang {
        Lang::En => ["Notes", "Summary", "Worksheet"],
        Lang::Tr => ["Konu anlatımı", "Özet", "Çalışma kâğıdı"],
        Lang::De => ["Skript", "Zusammenfassung", "Arbeitsblatt"],
        Lang::Ru => ["Конспект", "Краткий обзор", "Рабочий лист"],
        Lang::Zh => ["讲义", "摘要", "练习卷"],
    };
    match style {
        Style::Summary => summary,
        Style::Worksheet => worksheet,
        _ => notes,
    }
}

fn document_data(journey: &Journey, index: usize, notes: &Notes) -> Value {
    let labels = labels(journey.language);
    let stage = &journey.stages[index];
    let unit = journey
        .units
        .iter()
        .find(|u| (u.first_stage..u.first_stage + u.stage_count).contains(&index))
        .map(|u| u.title.as_str())
        .unwrap_or_default();
    let title = if notes.title.trim().is_empty() { &stage.title } else { &notes.title };
    let inline = |text: &str| inline(&quotes(text, journey.language));
    let blocks = |text: &str| blocks(&quotes(text, journey.language));
    let lines = |items: &[String]| items.iter().map(|item| inline(item)).collect::<Vec<_>>();
    json!({
        "lang": journey.language.code(),
        "title": title,
        "course": if journey.solo.is_some() { title } else { &journey.title },
        "unit": unit,
        "stage": match journey.solo {
            Some(solo) => kind_name(solo.style, journey.language).to_string(),
            None => format!(
                "{} {} / {}",
                labels["stage"].as_str().unwrap_or_default(), index + 1, journey.stages.len()
            ),
        },
        "labels": labels,
        "lead": inline(&notes.lead),
        "objectives": stage.objectives,
        "sections": notes.sections.iter().map(|s| json!({
            "heading": s.heading,
            "body": blocks(&s.body),
            "example": blocks(&s.example),
            "tip": blocks(&s.tip),
        })).collect::<Vec<_>>(),
        "recap": lines(&notes.recap),
        "practice": lines(&notes.practice),
        "answers": lines(&notes.answers),
        "glossary": notes.glossary.iter()
            .map(|g| json!({"term": g.term, "kind": terms::kind(g), "meaning": inline(&g.meaning)}))
            .collect::<Vec<_>>(),
    })
}

// ---- Metin işaretleri: **kalın**, *italik*, `kod`, listeler ve kod blokları ----------

/// Düz tırnakları dilin tırnaklarına çevirir. Kod bölümlerine dokunmaz.
fn quotes(text: &str, lang: Lang) -> String {
    let (open, close) = match lang {
        Lang::De => ('„', '“'),
        Lang::Ru => ('«', '»'),
        _ => ('“', '”'),
    };
    let mut out = String::with_capacity(text.len());
    let (mut code, mut quoted) = (false, false);
    let mut previous = ' ';
    for c in text.chars() {
        code ^= c == '`';
        let shown = match c {
            '"' if code => c,
            // 5" gibi ölçüler tırnak değildir.
            '"' if !quoted && previous.is_ascii_digit() => c,
            '"' => {
                quoted = !quoted;
                if quoted { open } else { close }
            }
            '\'' if !code && previous.is_alphanumeric() => '’',
            '\n' => {
                quoted = false;
                c
            }
            _ => c,
        };
        out.push(shown);
        previous = c;
    }
    out
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Run {
    t: String,
    b: bool,
    i: bool,
    c: bool,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Block {
    Par { runs: Vec<Run> },
    List { items: Vec<Vec<Run>>, ordered: bool },
    Code { text: String, lang: String },
}

/// Kapanmayan işaretler düz metin sayılır; `a * b` italik olmaz.
fn inline(text: &str) -> Vec<Run> {
    let mut runs = Vec::new();
    let mut plain = String::new();
    let (mut bold, mut italic) = (false, false);
    let mut rest = text.trim();
    let flush = |plain: &mut String, runs: &mut Vec<Run>, b: bool, i: bool| {
        if !plain.is_empty() {
            runs.push(Run { t: std::mem::take(plain), b, i, c: false });
        }
    };
    while let Some(c) = rest.chars().next() {
        let previous = plain.chars().last();
        if let Some(after) = rest.strip_prefix('`')
            && let Some(end) = after.find('`').filter(|end| *end > 0)
        {
            flush(&mut plain, &mut runs, bold, italic);
            runs.push(Run { t: after[..end].to_string(), b: false, i: false, c: true });
            rest = &after[end + 1..];
        } else if let Some(after) = rest.strip_prefix("**")
            && (bold || (after.contains("**") && !after.starts_with(char::is_whitespace)))
        {
            flush(&mut plain, &mut runs, bold, italic);
            bold = !bold;
            rest = after;
        } else if let Some(after) = rest.strip_prefix('*')
            && if italic {
                previous.is_none_or(|p| !p.is_whitespace())
            } else {
                !after.starts_with(|n: char| n.is_whitespace() || n == '*') && closes_italic(after)
            }
        {
            flush(&mut plain, &mut runs, bold, italic);
            italic = !italic;
            rest = after;
        } else {
            plain.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    flush(&mut plain, &mut runs, bold, italic);
    runs
}

fn closes_italic(text: &str) -> bool {
    let chars: Vec<char> = text.chars().collect();
    (1..chars.len()).any(|i| {
        chars[i] == '*'
            && !chars[i - 1].is_whitespace()
            && chars.get(i + 1).is_none_or(|n| *n != '*')
    })
}

fn bullet(line: &str) -> Option<(&str, bool)> {
    let line = line.trim_start();
    for mark in ["- ", "* ", "• ", "– "] {
        if let Some(item) = line.strip_prefix(mark) {
            return Some((item, false));
        }
    }
    let digits = line.chars().take_while(char::is_ascii_digit).count();
    if (1..=2).contains(&digits) {
        let item = line[digits..].strip_prefix(". ").or_else(|| line[digits..].strip_prefix(") "));
        return item.map(|item| (item, true));
    }
    None
}

pub fn blocks(text: &str) -> Vec<Block> {
    let mut out = Vec::new();
    let mut paragraph: Vec<&str> = Vec::new();
    let mut lines = text.lines();
    fn close(paragraph: &mut Vec<&str>, out: &mut Vec<Block>) {
        if !paragraph.is_empty() {
            out.push(Block::Par { runs: inline(&paragraph.join("\n")) });
            paragraph.clear();
        }
    }
    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        if let Some(lang) = trimmed.strip_prefix("```") {
            close(&mut paragraph, &mut out);
            let code: Vec<&str> =
                lines.by_ref().take_while(|l| !l.trim().starts_with("```")).collect();
            if !code.is_empty() {
                let lang = lang.trim().to_lowercase();
                out.push(Block::Code { text: code.join("\n"), lang });
            }
        } else if let Some((item, ordered)) = bullet(line) {
            close(&mut paragraph, &mut out);
            match out.last_mut() {
                Some(Block::List { items, ordered: same }) if *same == ordered => {
                    items.push(inline(item));
                }
                _ => out.push(Block::List { items: vec![inline(item)], ordered }),
            }
        } else if trimmed.is_empty() {
            close(&mut paragraph, &mut out);
        } else if trimmed.starts_with('#') {
            close(&mut paragraph, &mut out);
            let title = trimmed.trim_start_matches('#').trim().to_string();
            out.push(Block::Par { runs: vec![Run { t: title, b: true, i: false, c: false }] });
        } else {
            paragraph.push(trimmed);
        }
    }
    close(&mut paragraph, &mut out);
    out
}

// ---- Typst ortamı ------------------------------------------------------------------

static LIBRARY: LazyLock<LazyHash<Library>> = LazyLock::new(|| LazyHash::new(Library::default()));

static EMBEDDED: LazyLock<Vec<Font>> =
    LazyLock::new(|| typst_assets::fonts().flat_map(|data| Font::iter(Bytes::new(data))).collect());

/// Sistemden yüklenen yazı tipleri: metin yazı tipi her zaman, ötekiler o yazı geçiyorsa.
type Script = (fn(char) -> bool, &'static [&'static str]);
const SYSTEM_FONTS: &[Script] = &[
    (
        |_| true,
        &[
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/segoeuii.ttf",
            "C:/Windows/Fonts/segoeuiz.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Italic.ttf",
            "/system/fonts/Roboto-Regular.ttf",
        ],
    ),
    (
        |c| matches!(c, '\u{2e80}'..='\u{9fff}' | '\u{f900}'..='\u{faff}' | '\u{ff00}'..='\u{ffef}'),
        &[
            "C:/Windows/Fonts/msyh.ttc",
            "C:/Windows/Fonts/msyhbd.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
            "/system/fonts/NotoSansCJK-Regular.ttc",
        ],
    ),
    (
        |c| matches!(c, '\u{1100}'..='\u{11ff}' | '\u{ac00}'..='\u{d7af}'),
        &[
            "C:/Windows/Fonts/malgun.ttf",
            "C:/Windows/Fonts/malgunbd.ttf",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/system/fonts/NotoSansCJK-Regular.ttc",
        ],
    ),
    (|c| matches!(c, '\u{0900}'..='\u{0dff}'), &["C:/Windows/Fonts/Nirmala.ttc"]),
    (|c| matches!(c, '\u{0e00}'..='\u{0eff}'), &["C:/Windows/Fonts/LeelawUI.ttf"]),
    (
        |c| matches!(c, '\u{2300}'..='\u{2bff}' | '\u{1f000}'..='\u{1faff}'),
        &[
            "C:/Windows/Fonts/seguiemj.ttf",
            "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf",
            "/system/fonts/NotoColorEmoji.ttf",
        ],
    ),
    (
        |c| matches!(c, '\u{2190}'..='\u{2bff}' | '\u{1d400}'..='\u{1faff}'),
        &["C:/Windows/Fonts/seguisym.ttf"],
    ),
];

static LOADED: LazyLock<Mutex<HashMap<&'static str, Vec<Font>>>> = LazyLock::new(Default::default);

fn fonts_for(text: &str) -> Vec<Font> {
    let mut fonts = EMBEDDED.clone();
    let mut loaded = LOADED.lock().unwrap_or_else(|e| e.into_inner());
    let mut added: Vec<&str> = Vec::new();
    for (belongs, files) in SYSTEM_FONTS {
        if !text.chars().any(belongs) {
            continue;
        }
        for file in *files {
            if added.contains(file) {
                continue;
            }
            added.push(file);
            fonts.extend_from_slice(loaded.entry(file).or_insert_with(|| {
                std::fs::read(file)
                    .map(|data| Font::iter(Bytes::new(data)).collect())
                    .unwrap_or_default()
            }));
        }
    }
    fonts
}

/// Tek belgelik Typst dünyası: şablon, yanındaki dosyalar ve yazı tipleri. Diske erişmez.
struct Sheet {
    main: Source,
    files: HashMap<FileId, Bytes>,
    fonts: Vec<Font>,
    book: LazyHash<FontBook>,
}

impl Sheet {
    fn new(data: &str) -> Self {
        let id = |path: &str| {
            let path = VirtualPath::new(path).expect("sabit yol gecerli");
            RootedPath::new(VirtualRoot::Project, path).intern()
        };
        let fonts = fonts_for(data);
        Self {
            main: Source::new(id("/main.typ"), include_str!("lesson.typ").into()),
            files: HashMap::from([
                (id("/lesson.json"), Bytes::from_string(data.to_string())),
                (id("/cover.jpg"), Bytes::new(include_bytes!("cover.jpg"))),
                (id("/code.tmTheme"), Bytes::new(include_bytes!("code.tmTheme"))),
            ]),
            book: LazyHash::new(FontBook::from_fonts(&fonts)),
            fonts,
        }
    }
}

impl World for Sheet {
    fn library(&self) -> &LazyHash<Library> {
        &LIBRARY
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }

    fn main(&self) -> FileId {
        self.main.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main.id() { Ok(self.main.clone()) } else { Err(FileError::AccessDenied) }
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        self.files.get(&id).cloned().ok_or(FileError::AccessDenied)
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.get(index).cloned()
    }

    fn today(&self, _offset: Option<Duration>) -> Option<Datetime> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Section, Stage, Term, Unit};

    fn plain(text: &str) -> Run {
        Run { t: text.into(), b: false, i: false, c: false }
    }

    #[test]
    fn inline_marks_become_runs() {
        assert_eq!(
            inline("Bu **kalın**, bu *eğik*, bu `kod_*` ."),
            [
                plain("Bu "),
                Run { b: true, ..plain("kalın") },
                plain(", bu "),
                Run { i: true, ..plain("eğik") },
                plain(", bu "),
                Run { c: true, ..plain("kod_*") },
                plain(" ."),
            ]
        );
    }

    #[test]
    fn stray_marks_stay_as_text() {
        for text in ["a * b * c", "2*3", "fiyat **", "tek ` tırnak", "5 ** 2", "**"] {
            assert_eq!(inline(text), [plain(text)], "{text}");
        }
    }

    #[test]
    fn quotes_follow_the_language_and_skip_code() {
        assert_eq!(quotes("O \"evet\" dedi", Lang::Tr), "O “evet” dedi");
        assert_eq!(quotes("Er sagt \"ja\".", Lang::De), "Er sagt „ja“.");
        assert_eq!(quotes("2006'da 5\" `\"x\"`", Lang::En), "2006’da 5\" `\"x\"`");
        assert_eq!(quotes("```\nprint(\"a\")\n```", Lang::Ru), "```\nprint(\"a\")\n```");
    }

    #[test]
    fn blocks_separate_paragraphs_lists_and_code() {
        let found = blocks(
            "Bir\niki\n\n- a\n- **b**\n\n1. x\n2. y\n```Python\nprint('*')\n\nx = 1\n```\nson",
        );
        assert_eq!(found.len(), 5);
        assert_eq!(found[0], Block::Par { runs: vec![plain("Bir\niki")] });
        assert!(matches!(&found[1], Block::List { items, ordered: false } if items.len() == 2));
        assert!(matches!(&found[2], Block::List { items, ordered: true } if items.len() == 2));
        assert_eq!(
            found[3],
            Block::Code { text: "print('*')\n\nx = 1".into(), lang: "python".into() }
        );
        assert_eq!(found[4], Block::Par { runs: vec![plain("son")] });
        assert!(blocks("").is_empty());
        assert_eq!(blocks("```\nkapanmayan").len(), 1);
    }

    fn sample(lang: Lang, title: &str, body: &str) -> (Journey, Notes) {
        let journey = Journey {
            id: "j".into(),
            title: title.into(),
            tagline: String::new(),
            topic: String::new(),
            goal: String::new(),
            language: lang,
            from_level: 0,
            to_level: 2,
            days: 7,
            minutes_per_day: 30,
            created_at: String::new(),
            attachments: vec![],
            source_mode: Default::default(),
            units: vec![Unit { title: "1".into(), stage_count: 1, ..Default::default() }],
            stages: vec![Stage { objectives: vec!["a".into()], ..Default::default() }],
            xp: 0,
            completed_at: None,
            look: 0,
            audience: None,
            open: false,
            origin: None,
            solo: None,
        };
        let section = Section {
            heading: title.into(),
            body: body.into(),
            example: "```rust\nfn main() {}\n```".into(),
            tip: "*ipucu* → x² ≤ 5".into(),
        };
        let notes = Notes {
            title: title.into(),
            lead: body.into(),
            sections: vec![section; 3],
            glossary: vec![Term { term: title.into(), meaning: body.into(), ..Default::default() }],
            recap: vec![body.into()],
            practice: vec![body.into()],
            ..Default::default()
        };
        (journey, notes)
    }

    /// Her türden bir görsel, üç bölüme ikişer ikişer dağıtılmış.
    fn every_picture() -> Pictures {
        use crate::model::{Mark, Visual};
        let svg = "<svg viewBox='0 0 640 360'><circle cx='300' cy='180' r='90' fill='url(#gold)'/>\
<rect x='20' y='20' width='90' height='60' fill='#4a86e0'/><path d='M0 0L90 90' \
stroke='currentColor'/><text x='420' y='180' font-size='22'>Q&A</text></svg>";
        let items = |count: usize| {
            let one = |n: usize| Mark {
                icon: "🌍".into(),
                label: format!("Öğe {n}"),
                text: "Kısa bir açıklama".into(),
                value: n as f64 * 12.5,
            };
            (1..=count).map(one).collect::<Vec<_>>()
        };
        let visuals = pictures::KINDS.iter().enumerate().map(|(at, (kind, least, _))| Visual {
            section: at % 3 + 1,
            kind: kind.to_string(),
            caption: "Görselin anlattığı".into(),
            unit: "%".into(),
            items: items(*least),
            svg: svg.into(),
        });
        Pictures { cover: svg.into(), visuals: visuals.collect() }
    }

    #[test]
    fn every_kind_of_picture_can_be_drawn_and_a_bad_one_does_not_stop_the_lesson() {
        let (journey, notes) = sample(Lang::Tr, "Kalp", "Kanı pompalayan kas.");
        let all = every_picture();
        for one in &all.visuals {
            assert_eq!(pictures::flaw(one), None, "{}", one.kind);
            for most in
                [one.items.len(), pictures::KINDS.iter().find(|k| k.0 == one.kind).unwrap().2]
            {
                let mut full = one.clone();
                full.section = 1;
                while full.items.len() < most {
                    full.items.push(one.items[full.items.len() % one.items.len()].clone());
                }
                let pictures = Pictures { visuals: vec![full], ..Default::default() };
                let made = typeset(&journey, 0, &notes, &pictures).unwrap();
                let text = pdf_extract::extract_text_from_mem(&made.pdf).unwrap();
                assert!(text.contains("Görselin anlattığı"), "{} {most}", one.kind);
            }
        }
        // Renk olmayan renk gibi, çizimin anlamını bozan değer en çok o şekli eksiltir.
        let mut odd = every_picture();
        odd.cover = odd.cover.replace("#4a86e0", "mavimsi").replace("r='90'", "r='-5'");
        assert!(lesson(&journey, 0, &notes, &odd).is_ok());
    }

    #[test]
    fn lessons_are_typeset_in_every_language() {
        let cases = [
            (Lang::Tr, "Işığın Yolculuğu", "Şöyle **düşün**: ığüşöç İ."),
            (Lang::Ru, "Свет", "Подумай **так**: ёж и съезд."),
            (Lang::Zh, "光的旅程", "请**这样**想：光走直线。"),
        ];
        for (lang, title, body) in cases {
            let (journey, notes) = sample(lang, title, body);
            let lesson = lesson(&journey, 0, &notes, &every_picture()).unwrap();
            assert!(lesson.pdf.starts_with(b"%PDF-"));
            assert!(!lesson.pages.is_empty());
            let page = image::load_from_memory(&lesson.pages[0]).unwrap();
            assert_eq!((page.width(), page.height()), (1191, 1684));
            let corner = page.to_rgb8().get_pixel(4, 1600).0;
            assert!(corner.iter().all(|value| *value < 60), "sayfa koyu degil: {corner:?}");
            let sheets = pdf_extract::extract_text_from_mem_by_pages(&lesson.pdf).unwrap();
            assert_eq!(sheets.len(), lesson.pages.len(), "iki hal ayni sayfalara bolunmeli");
            let text = sheets.join("\n");
            assert!(text.contains(title), "{lang:?}: {text}");
        }
    }

    #[test]
    fn a_worksheet_names_itself_and_ends_with_its_answers() {
        use crate::model::{Amount, Make, Solo};
        let (mut journey, mut notes) = sample(Lang::Tr, "Kesirler", "Bir bütünün parçaları.");
        let size = Amount::Medium;
        journey.solo = Some(Solo { kind: Make::Pdf, size, detail: size, style: Style::Worksheet });
        notes.answers = vec!["Yanıt üç bölü dört.".into()];
        let made = lesson(&journey, 0, &notes, &Pictures::default()).unwrap();
        let sheets = pdf_extract::extract_text_from_mem_by_pages(&made.pdf).unwrap();
        assert!(sheets[0].contains("Çalışma kâğıdı") && !sheets[0].contains("Basamak"));
        assert!(sheets.last().unwrap().contains("Yanıt üç bölü dört."));
        assert!(!sheets[sheets.len() - 2].contains("Yanıt üç"), "cevaplar ayri sayfada olmali");
    }

    /// Şablonu gözle denetlemek için: `POS_SAMPLES=<klasör> cargo test samples -- --ignored`
    /// Örnek dersler basılan ve okunan halleriyle yazılır; klasörde `notes.json` ve `pictures.json`
    /// varsa onlardan da bir ders dizilir.
    #[test]
    #[ignore]
    fn samples() {
        let dir = std::path::PathBuf::from(std::env::var("POS_SAMPLES").unwrap());
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let demo = |name, lang, stage| {
            let request = crate::ai::Request { name, lang, stage, ..Default::default() };
            runtime.block_on(crate::ai::demo::complete(&request)).unwrap()
        };
        let own = |name| std::fs::read_to_string(dir.join(name)).ok();
        let mut lessons = vec![];
        if let (Some(notes), Some(pictures)) = (own("notes.json"), own("pictures.json")) {
            lessons.push(("own".to_string(), Lang::Tr, notes, pictures));
        }
        for (lang, stage) in [(Lang::Tr, 0), (Lang::De, 1), (Lang::Ru, 2), (Lang::Zh, 1)] {
            let name = format!("{}{stage}", lang.code());
            lessons.push((name, lang, demo("notes", lang, stage), demo("pictures", lang, stage)));
        }
        for (name, lang, notes, pictures) in lessons {
            let notes: Notes = serde_json::from_str(&notes).unwrap();
            let pictures: Pictures = serde_json::from_str(&pictures).unwrap();
            let (journey, _) = sample(lang, &notes.title, "");
            let made = typeset(&journey, 0, &notes, &pictures).unwrap();
            std::fs::write(dir.join(format!("{name}.pdf")), &made.pdf).unwrap();
            let light = paint(&compile(&journey, 0, &notes, &pictures, false).unwrap()).unwrap();
            for (look, pages) in [("koyu", &made.pages), ("acik", &light)] {
                for (i, page) in pages.iter().enumerate() {
                    std::fs::write(dir.join(format!("{name}-{look}-{i}.png")), page).unwrap();
                }
            }
        }
    }
}
