//! Kullanıcının eklediği görsel ve belgeler: denetleme, kopyalama, metin çıkarma ve
//! her basamak için ilgili bölümleri bulma.

use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read, Seek};
use std::path::{Path, PathBuf};

use quick_xml::events::Event;
use serde::Serialize;

use crate::ai::Part;
use crate::error::{AppError, Code, Result};
use crate::model::{Attachment, FileKind};

pub const MAX_FILES: usize = 10;
const MAX_BYTES: u64 = 32 * 1024 * 1024;
/// Bir belgeden saklanan en fazla metin.
const MAX_CHARS: usize = 2_000_000;
/// Yol planlanırken modele gönderilen toplam belge metni.
pub const PLAN_CHARS: usize = 120_000;
/// Bu sayıya kadar olan PDF'ler çizimleriyle birlikte, dosya olarak gönderilir.
const NATIVE_PDF_PAGES: u32 = 20;
const NATIVE_PDF_BYTES: u64 = 20 * 1024 * 1024;
/// Modellerin ayrıntı kaybetmeden okuduğu kenar uzunluğu.
const IMAGE_SIDE: u32 = 1568;

const TEXT_EXTENSIONS: &[&str] = &[
    "txt", "md", "markdown", "csv", "tsv", "json", "xml", "html", "htm", "css", "yaml", "yml",
    "toml", "ini", "log", "tex", "srt", "py", "ipynb", "js", "ts", "jsx", "tsx", "rs", "java",
    "kt", "c", "h", "cpp", "hpp", "cs", "go", "rb", "php", "swift", "sql", "sh", "ps1", "r", "m",
    "lua", "dart",
];

/// Dosyanın türü ve MIME adı; desteklenmiyorsa `None`.
pub fn kind_of(path: &Path) -> Option<(FileKind, &'static str)> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match extension.as_str() {
        "png" => (FileKind::Image, "image/png"),
        "jpg" | "jpeg" => (FileKind::Image, "image/jpeg"),
        "webp" => (FileKind::Image, "image/webp"),
        "gif" => (FileKind::Image, "image/gif"),
        "pdf" => (FileKind::Pdf, "application/pdf"),
        "docx" | "pptx" | "xlsx" | "odt" => (FileKind::Text, "application/zip"),
        other if TEXT_EXTENSIONS.contains(&other) => (FileKind::Text, "text/plain"),
        _ => return None,
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct FileCheck {
    pub path: PathBuf,
    pub name: String,
    pub bytes: u64,
    pub kind: Option<FileKind>,
    pub problem: Option<Code>,
}

/// Dosyayı okumadan, eklenip eklenemeyeceğini söyler.
pub fn inspect(path: &Path) -> FileCheck {
    let name = file_name(path);
    let kind = kind_of(path).map(|(kind, _)| kind);
    let (bytes, problem) = match fs::metadata(path) {
        Err(_) => (0, Some(Code::NotFound)),
        Ok(meta) if !meta.is_file() || kind.is_none() => (meta.len(), Some(Code::UnsupportedFile)),
        Ok(meta) if meta.len() > MAX_BYTES => (meta.len(), Some(Code::FileTooBig)),
        Ok(meta) => (meta.len(), None),
    };
    FileCheck { path: path.into(), name, bytes, kind, problem }
}

fn file_name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Dosyayı `dir` içine kopyalar ve varsa metnini yanına `.txt` olarak yazar.
pub fn import(path: &Path, dir: &Path) -> Result<Attachment> {
    let check = inspect(path);
    if let Some(problem) = check.problem {
        return Err(AppError::new(problem, check.name));
    }
    let (kind, mime) = kind_of(path).ok_or_else(|| AppError::new(Code::UnsupportedFile, ""))?;
    let extension =
        path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let id = format!("{}.{extension}", uuid::Uuid::new_v4().simple());

    fs::create_dir_all(dir)?;
    let copy = dir.join(&id);
    fs::copy(path, &copy)?;

    let (text, pages) = match read_text(&copy, kind, &extension) {
        Ok(found) => found,
        // Metni okunamayan PDF taranmış olabilir; modele dosya olarak gider.
        Err(_) if kind == FileKind::Pdf => (String::new(), 0),
        Err(error) => {
            let _ = fs::remove_file(&copy);
            return Err(AppError::new(
                Code::UnsupportedFile,
                format!("{}: {}", check.name, error.detail),
            ));
        }
    };
    let chars = text.chars().count();
    if chars > 0 {
        fs::write(dir.join(format!("{id}.txt")), text)?;
    }
    Ok(Attachment {
        id,
        name: check.name,
        kind,
        mime: mime.into(),
        bytes: check.bytes,
        chars,
        pages,
    })
}

fn read_text(path: &Path, kind: FileKind, extension: &str) -> Result<(String, u32)> {
    let (text, pages) = match kind {
        FileKind::Image => return Ok((String::new(), 0)),
        FileKind::Pdf => {
            let bytes = fs::read(path)?;
            // Bozuk dosyalarda kütüphane panikleyebiliyor.
            let pages = std::panic::catch_unwind(|| {
                pdf_extract::extract_text_from_mem_by_pages(&bytes).map_err(|e| e.to_string())
            })
            .map_err(|_| AppError::new(Code::UnsupportedFile, "PDF okunamadi"))?
            .map_err(|e| AppError::new(Code::UnsupportedFile, e))?;
            let text = pages.join("\n\n");
            (if garbled(&text) { String::new() } else { text }, pages.len() as u32)
        }
        FileKind::Text => (
            match extension {
                "docx" | "pptx" | "xlsx" | "odt" => office_text(path, extension)?,
                _ => String::from_utf8_lossy(&fs::read(path)?).into_owned(),
            },
            0,
        ),
    };
    Ok((tidy(&text), pages))
}

/// Yazı tipinin karakter tablosu eksik PDF'lerden anlamsız işaretler çıkar. Böyle belge,
/// taranmış gibi, modele dosya olarak gider.
fn garbled(text: &str) -> bool {
    let strange = |c: &char| matches!(c, '\u{fffd}' | '\u{e000}'..='\u{f8ff}');
    text.chars().filter(strange).count() * 20 > text.chars().filter(|c| !c.is_whitespace()).count()
}

/// Boş satır yığınlarını sadeleştirir ve denetim karakterlerini atar.
fn tidy(text: &str) -> String {
    let mut out = String::new();
    let mut empty = 0;
    for line in text.lines() {
        let line: String = line.chars().filter(|c| !c.is_control() || *c == '\t').collect();
        let line = line.trim_end();
        if line.is_empty() {
            empty += 1;
            continue;
        }
        if !out.is_empty() {
            out.push_str(if empty > 0 { "\n\n" } else { "\n" });
        }
        empty = 0;
        out.push_str(line);
        if out.len() > MAX_CHARS {
            break;
        }
    }
    out
}

// ---- Office belgeleri ---------------------------------------------------------

fn office_text(path: &Path, extension: &str) -> Result<String> {
    let bad = |e: String| AppError::new(Code::UnsupportedFile, e);
    let mut archive =
        zip::ZipArchive::new(fs::File::open(path)?).map_err(|e| bad(e.to_string()))?;
    let text = match extension {
        "docx" => xml_text(&entry(&mut archive, "word/document.xml")?),
        "odt" => xml_text(&entry(&mut archive, "content.xml")?),
        "pptx" => numbered(&mut archive, "ppt/slides/slide")
            .map(|(number, xml)| format!("[{number}]\n{}", xml_text(&xml)))
            .collect::<Vec<_>>()
            .join("\n\n"),
        _ => {
            let shared = entry(&mut archive, "xl/sharedStrings.xml")
                .map(|xml| shared_strings(&xml))
                .unwrap_or_default();
            numbered(&mut archive, "xl/worksheets/sheet")
                .map(|(number, xml)| format!("[{number}]\n{}", sheet_text(&xml, &shared)))
                .collect::<Vec<_>>()
                .join("\n\n")
        }
    };
    if text.trim().is_empty() {
        return Err(bad("belgede metin yok".into()));
    }
    Ok(text)
}

fn entry<R: Read + Seek>(archive: &mut zip::ZipArchive<R>, name: &str) -> Result<String> {
    let bad = |e: String| AppError::new(Code::UnsupportedFile, e);
    let file = archive.by_name(name).map_err(|e| bad(e.to_string()))?;
    let mut xml = String::new();
    // Şişirilmiş arşivlere karşı üst sınır.
    file.take(64 * 1024 * 1024).read_to_string(&mut xml).map_err(|e| bad(e.to_string()))?;
    Ok(xml)
}

fn numbered<'a, R: Read + Seek>(
    archive: &'a mut zip::ZipArchive<R>,
    prefix: &'a str,
) -> impl Iterator<Item = (usize, String)> + 'a {
    (1..=400).map_while(move |number| {
        entry(archive, &format!("{prefix}{number}.xml")).ok().map(|xml| (number, xml))
    })
}

/// Paragrafları satıra, sekmeleri sekmeye çevirerek metni toplar (docx, pptx, odt).
fn xml_text(xml: &str) -> String {
    let mut reader = quick_xml::Reader::from_str(xml);
    let mut out = String::new();
    loop {
        match reader.read_event() {
            Ok(Event::Text(text)) => out.push_str(&text.xml10_content()),
            Ok(Event::GeneralRef(name)) => out.push_str(&entity(&name.xml10_content())),
            Ok(Event::Empty(tag)) => match tag.local_name().as_ref() {
                "tab" => out.push('\t'),
                "br" | "cr" | "line-break" => out.push('\n'),
                _ => {}
            },
            Ok(Event::End(tag)) if matches!(tag.local_name().as_ref(), "p" | "h") => {
                out.push('\n');
            }
            Ok(Event::Eof) | Err(_) => return out,
            _ => {}
        }
    }
}

fn entity(name: &str) -> String {
    match name {
        "amp" => "&".into(),
        "lt" => "<".into(),
        "gt" => ">".into(),
        "quot" => "\"".into(),
        "apos" => "'".into(),
        other => {
            let code = other.strip_prefix('#').and_then(|digits| {
                digits
                    .strip_prefix('x')
                    .map_or_else(|| digits.parse().ok(), |hex| u32::from_str_radix(hex, 16).ok())
            });
            code.and_then(char::from_u32).map(String::from).unwrap_or_default()
        }
    }
}

fn shared_strings(xml: &str) -> Vec<String> {
    let mut reader = quick_xml::Reader::from_str(xml);
    let mut items = Vec::new();
    let mut current = String::new();
    loop {
        match reader.read_event() {
            Ok(Event::Text(text)) => current.push_str(&text.xml10_content()),
            Ok(Event::GeneralRef(name)) => current.push_str(&entity(&name.xml10_content())),
            Ok(Event::Start(tag)) if tag.local_name().as_ref() == "si" => current.clear(),
            Ok(Event::End(tag)) if tag.local_name().as_ref() == "si" => {
                items.push(current.trim().to_string());
            }
            Ok(Event::Eof) | Err(_) => return items,
            _ => {}
        }
    }
}

/// Hücreleri `B3 = değer` (varsa formülüyle) satırlarına döker.
fn sheet_text(xml: &str, shared: &[String]) -> String {
    let mut reader = quick_xml::Reader::from_str(xml);
    let mut out = String::new();
    let (mut cell, mut is_shared) = (String::new(), false);
    let (mut formula, mut value, mut field) = (String::new(), String::new(), 0u8);
    loop {
        match reader.read_event() {
            Ok(Event::Start(tag)) => match tag.local_name().as_ref() {
                "c" => {
                    let attribute = |name: &str| {
                        tag.try_get_attribute(name).ok().flatten().map(|a| a.value.into_owned())
                    };
                    cell = attribute("r").unwrap_or_default();
                    is_shared = attribute("t").as_deref() == Some("s");
                    formula.clear();
                    value.clear();
                }
                "f" => field = 1,
                "v" | "t" => field = 2,
                _ => {}
            },
            Ok(Event::Text(text)) => match field {
                1 => formula.push_str(&text.xml10_content()),
                2 => value.push_str(&text.xml10_content()),
                _ => {}
            },
            Ok(Event::GeneralRef(name)) => match field {
                1 => formula.push_str(&entity(&name.xml10_content())),
                2 => value.push_str(&entity(&name.xml10_content())),
                _ => {}
            },
            Ok(Event::End(tag)) => match tag.local_name().as_ref() {
                "f" | "v" | "t" => field = 0,
                "c" if !value.is_empty() || !formula.is_empty() => {
                    let shown = value
                        .trim()
                        .parse::<usize>()
                        .ok()
                        .filter(|_| is_shared)
                        .and_then(|index| shared.get(index).cloned())
                        .unwrap_or_else(|| value.clone());
                    out.push_str(&format!("{cell} = {shown}"));
                    if !formula.is_empty() {
                        out.push_str(&format!("  (={formula})"));
                    }
                    out.push('\n');
                }
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => return out,
            _ => {}
        }
    }
}

// ---- Modele gönderilecek parçalar -----------------------------------------------

/// Görseli yönünü düzelterek ve küçülterek okur.
fn image_part(bytes: Vec<u8>, mime: &str) -> Result<Part> {
    use image::ImageDecoder;
    let bad = |e: image::ImageError| AppError::new(Code::UnsupportedFile, e.to_string());

    let reader = image::ImageReader::new(Cursor::new(&bytes)).with_guessed_format()?;
    let mut decoder = reader.into_decoder().map_err(bad)?;
    let orientation = decoder.orientation().map_err(bad)?;
    let mut picture = image::DynamicImage::from_decoder(decoder).map_err(bad)?;
    let fits = picture.width().max(picture.height()) <= IMAGE_SIDE;
    let upright = orientation == image::metadata::Orientation::NoTransforms;
    if fits && upright && bytes.len() < 4 * 1024 * 1024 && mime != "image/gif" {
        return Ok(Part::Image { mime: mime.into(), data: bytes });
    }
    picture.apply_orientation(orientation);
    if !fits {
        picture = picture.resize(IMAGE_SIDE, IMAGE_SIDE, image::imageops::FilterType::Triangle);
    }
    let mut data = Vec::new();
    let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut data, 88);
    picture.to_rgb8().write_with_encoder(encoder).map_err(bad)?;
    Ok(Part::Image { mime: "image/jpeg".into(), data })
}

fn document(name: &str, text: &str) -> Part {
    Part::Text(format!("<document name=\"{}\">\n{text}\n</document>", name.replace('"', "'")))
}

pub fn text_of(dir: &Path, attachment: &Attachment) -> String {
    fs::read_to_string(dir.join(format!("{}.txt", attachment.id))).unwrap_or_default()
}

/// İçeriği metin olarak çıkarılamayan ek: görsel ya da taranmış belge.
pub fn is_picture(attachment: &Attachment) -> bool {
    match attachment.kind {
        FileKind::Image => true,
        FileKind::Pdf => attachment.chars < 60 * attachment.pages.max(1) as usize,
        FileKind::Text => false,
    }
}

/// Modelin okuyup yazıya döktüğü içeriği, çıkarılmış metin gibi saklar.
pub fn set_text(dir: &Path, attachment: &mut Attachment, text: &str) -> Result<()> {
    let text = tidy(text);
    attachment.chars = text.chars().count();
    fs::write(dir.join(format!("{}.txt", attachment.id)), text)?;
    Ok(())
}

/// Belgenin saklanan metni üst sınırda kesilmiş mi?
pub fn is_cut(text: &str) -> bool {
    text.len() > MAX_CHARS
}

/// Seçili model PDF dosyasının kendisini okuyabiliyor mu?
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ReadsPdf {
    Never,
    /// Dosyayı sohbete kullanıcı ekler; metni çıkarılabilen belge için buna gerek yoktur.
    Scanned,
    Always,
}

/// Çizim ve tabloları da görülebilsin diye dosya olarak gönderilebilen PDF.
pub fn goes_as_file(attachment: &Attachment, reads_pdf: ReadsPdf) -> bool {
    let wanted = match reads_pdf {
        ReadsPdf::Never => false,
        ReadsPdf::Scanned => is_picture(attachment),
        ReadsPdf::Always => true,
    };
    wanted
        && attachment.kind == FileKind::Pdf
        && attachment.pages <= NATIVE_PDF_PAGES
        && attachment.bytes <= NATIVE_PDF_BYTES
}

/// Ekleri modele gönderilecek hale getirir. Bütçeyi aşan metinden, belgenin
/// geneline yayılmış kesitler alınır; belgenin tamamı `passages` ile derslerde kullanılır.
pub fn parts(dir: &Path, attachments: &[Attachment], reads_pdf: ReadsPdf) -> Result<Vec<Part>> {
    let texts = attachments.iter().filter(|a| a.chars > 0).count().max(1);
    let share = PLAN_CHARS / texts;
    let mut parts = Vec::new();
    for attachment in attachments {
        let path = dir.join(&attachment.id);
        match attachment.kind {
            FileKind::Image => parts.push(image_part(fs::read(path)?, &attachment.mime)?),
            FileKind::Pdf if goes_as_file(attachment, reads_pdf) => {
                parts.push(Part::Pdf { name: attachment.name.clone(), data: fs::read(path)? });
            }
            _ => {
                let text = text_of(dir, attachment);
                if text.is_empty() {
                    return Err(AppError::new(Code::UnsupportedFile, attachment.name.clone()));
                }
                parts.push(document(&attachment.name, &sample(&text, share)));
            }
        }
    }
    Ok(parts)
}

/// Uzun metinden eşit aralıklı kesitler: başlangıç, son ve aradaki bölümler.
fn sample(text: &str, budget: usize) -> String {
    if text.chars().count() <= budget {
        return text.to_string();
    }
    let pieces = chunks(text, CHUNK_CHARS);
    let keep = (budget / CHUNK_CHARS).clamp(1, pieces.len());
    let mut out = String::from("[Long document: evenly spaced excerpts]\n");
    for i in 0..keep {
        let index = if keep == 1 { 0 } else { i * (pieces.len() - 1) / (keep - 1) };
        out.push_str(pieces[index]);
        out.push_str("\n[...]\n");
    }
    out
}

// ---- İlgili bölümleri bulma (BM25) ------------------------------------------------

const CHUNK_CHARS: usize = 900;

/// Metni en çok `size` karakterlik parçalara böler; boşluk dışında hiçbir şey kaybolmaz.
/// Önce boş satırdan, olmazsa cümle sonundan, satır sonundan ya da sözcük arasından keser.
pub fn chunks(text: &str, size: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some((limit, _)) = rest.char_indices().nth(size) {
        let head = &rest[..limit];
        let half = rest.char_indices().nth(size / 2).map_or(0, |(at, _)| at);
        let blank = head.rfind("\n\n");
        let cut = [blank, sentence_end(head), head.rfind('\n'), head.rfind(char::is_whitespace)]
            .into_iter()
            .flatten()
            .find(|at| *at > half)
            .unwrap_or(limit);
        out.push(rest[..cut].trim());
        rest = &rest[cut..];
    }
    out.push(rest.trim());
    out.retain(|piece| !piece.is_empty());
    out
}

/// Metindeki son cümlenin bittiği yer.
fn sentence_end(text: &str) -> Option<usize> {
    let mut end = None;
    let mut previous = ' ';
    for (at, c) in text.char_indices() {
        if matches!(previous, '。' | '！' | '？')
            || c.is_whitespace() && matches!(previous, '.' | '!' | '?' | '…')
        {
            end = Some(at);
        }
        previous = c;
    }
    end
}

pub fn is_cjk(c: char) -> bool {
    matches!(c, '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}')
}

/// Sözcükler; Çincede boşluk olmadığı için ikili karakter grupları.
fn tokens(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut word = String::new();
    let mut previous: Option<char> = None;
    for c in text.chars().chain([' ']) {
        if c.is_alphanumeric() && !is_cjk(c) {
            word.extend(c.to_lowercase());
        } else if !word.is_empty() {
            if word.chars().count() > 2 {
                // Ek alan dillerde kökü yakalamak için uzun sözcükler kısaltılır.
                out.push(word.chars().take(6).collect());
            }
            word.clear();
        }
        if is_cjk(c) {
            if let Some(p) = previous {
                out.push([p, c].iter().collect());
            }
            previous = Some(c);
        } else {
            previous = None;
        }
    }
    out
}

/// Belgelerden `query` ile en ilgili bölümler, belgedeki sıralarıyla.
pub fn passages(dir: &Path, attachments: &[Attachment], query: &str, budget: usize) -> String {
    let texts: Vec<(&str, String)> = attachments
        .iter()
        .map(|a| (a.name.as_str(), text_of(dir, a)))
        .filter(|(_, text)| !text.is_empty())
        .collect();
    let pieces: Vec<(&str, &str)> = texts
        .iter()
        .flat_map(|(name, text)| {
            chunks(text, CHUNK_CHARS).into_iter().map(move |piece| (*name, piece))
        })
        .collect();
    select(&pieces, query, budget)
}

fn select(pieces: &[(&str, &str)], query: &str, budget: usize) -> String {
    if pieces.is_empty() {
        return String::new();
    }
    let counts: Vec<HashMap<String, f64>> = pieces
        .iter()
        .map(|(_, piece)| {
            let mut count = HashMap::new();
            for token in tokens(piece) {
                *count.entry(token).or_default() += 1.0;
            }
            count
        })
        .collect();
    let lengths: Vec<f64> = counts.iter().map(|c| c.values().sum()).collect();
    let average = (lengths.iter().sum::<f64>() / lengths.len() as f64).max(1.0);

    let mut wanted = tokens(query);
    wanted.sort();
    wanted.dedup();
    let mut scores = vec![0.0; pieces.len()];
    for token in &wanted {
        let seen = counts.iter().filter(|c| c.contains_key(token)).count() as f64;
        if seen == 0.0 {
            continue;
        }
        let rarity = ((pieces.len() as f64 - seen + 0.5) / (seen + 0.5) + 1.0).ln();
        for (index, count) in counts.iter().enumerate() {
            let tf = count.get(token).copied().unwrap_or(0.0);
            let norm = 1.2 * (0.25 + 0.75 * lengths[index] / average);
            scores[index] += rarity * tf * 2.2 / (tf + norm);
        }
    }

    let mut order: Vec<usize> = (0..pieces.len()).filter(|i| scores[*i] > 0.0).collect();
    order.sort_by(|a, b| scores[*b].total_cmp(&scores[*a]).then(a.cmp(b)));
    let mut used = 0;
    order.retain(|index| {
        let size = pieces[*index].1.chars().count();
        let fits = used + size <= budget;
        used += if fits { size } else { 0 };
        fits
    });
    order.sort_unstable();

    let mut out = String::new();
    let mut last_name = "";
    for index in order {
        let (name, piece) = pieces[index];
        if name != last_name {
            out.push_str(&format!("[{name}]\n"));
            last_name = name;
        }
        out.push_str(piece);
        out.push_str("\n\n");
    }
    out.trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;

    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("pos-attach-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            fs::write(&path, bytes).unwrap();
            path
        }
        fn office(&self, name: &str, entries: &[(&str, &str)]) -> PathBuf {
            let path = self.0.join(name);
            let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
            for (entry, body) in entries {
                zip.start_file(*entry, zip::write::SimpleFileOptions::default()).unwrap();
                zip.write_all(body.as_bytes()).unwrap();
            }
            zip.finish().unwrap();
            path
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn unsupported_and_missing_files_are_reported() {
        let temp = Temp::new();
        assert_eq!(inspect(&temp.file("a.exe", b"x")).problem, Some(Code::UnsupportedFile));
        assert_eq!(inspect(&temp.0.join("yok.txt")).problem, Some(Code::NotFound));
        assert_eq!(inspect(&temp.0).problem, Some(Code::UnsupportedFile));
        let fine = inspect(&temp.file("Not.TXT", b"x"));
        assert_eq!((fine.problem, fine.kind), (None, Some(FileKind::Text)));
    }

    #[test]
    fn text_is_extracted_from_office_files() {
        let temp = Temp::new();
        let store = temp.0.join("store");
        let docx = temp.office(
            "ders.docx",
            &[(
                "word/document.xml",
                "<w:document xmlns:w=\"w\"><w:p><w:r><w:t>Işık &amp; gölge</w:t></w:r></w:p>\
                 <w:p><w:r><w:t>İkinci</w:t><w:tab/><w:t>satır</w:t></w:r></w:p></w:document>",
            )],
        );
        let item = import(&docx, &store).unwrap();
        assert_eq!(text_of(&store, &item), "Işık & gölge\nİkinci\tsatır");
        assert_eq!(item.name, "ders.docx");

        let pptx = temp.office(
            "s.pptx",
            &[
                ("ppt/slides/slide1.xml", "<a:p xmlns:a=\"a\"><a:t>Bir</a:t></a:p>"),
                ("ppt/slides/slide2.xml", "<a:p xmlns:a=\"a\"><a:t>Iki</a:t></a:p>"),
            ],
        );
        assert_eq!(text_of(&store, &import(&pptx, &store).unwrap()), "[1]\nBir\n\n[2]\nIki");

        let xlsx = temp.office(
            "t.xlsx",
            &[
                ("xl/sharedStrings.xml", "<sst><si><t>Toplam</t></si></sst>"),
                (
                    "xl/worksheets/sheet1.xml",
                    "<sheetData><row><c r=\"A1\" t=\"s\"><v>0</v></c>\
                     <c r=\"B1\"><f>SUM(B2:B3)</f><v>7</v></c></row></sheetData>",
                ),
            ],
        );
        assert_eq!(
            text_of(&store, &import(&xlsx, &store).unwrap()),
            "[1]\nA1 = Toplam\nB1 = 7  (=SUM(B2:B3))"
        );
    }

    #[test]
    fn broken_documents_are_refused_and_not_kept() {
        let temp = Temp::new();
        let store = temp.0.join("store");
        let error = import(&temp.file("bozuk.docx", b"zip degil"), &store).unwrap_err();
        assert_eq!(error.code, Code::UnsupportedFile);
        assert_eq!(fs::read_dir(&store).unwrap().count(), 0);
        // Okunamayan PDF taranmış belge sayılır, dosya olarak saklanır.
        let pdf = import(&temp.file("tarama.pdf", b"%PDF-1.4 bozuk"), &store).unwrap();
        assert_eq!((pdf.chars, pdf.pages), (0, 0));
        assert!(parts(&store, std::slice::from_ref(&pdf), ReadsPdf::Always).is_ok());
        assert_eq!(
            parts(&store, &[pdf], ReadsPdf::Never).err().map(|e| e.code),
            Some(Code::UnsupportedFile),
            "PDF okuyamayan saglayicida acik hata verilmeli"
        );
    }

    #[test]
    fn large_photos_are_shrunk() {
        let picture = image::RgbImage::from_pixel(3000, 1500, image::Rgb([200, 90, 40]));
        let mut png = Vec::new();
        picture.write_to(&mut Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        let Part::Image { mime, data } = image_part(png, "image/png").unwrap() else { panic!() };
        let small = image::load_from_memory(&data).unwrap();
        assert_eq!((mime.as_str(), small.width(), small.height()), ("image/jpeg", 1568, 784));
    }

    #[test]
    fn long_documents_are_sampled_across_their_whole_length() {
        let text: String = (0..4000).map(|i| format!("satir {i} burada\n")).collect();
        let short = sample(&text, 9_000);
        assert!(short.chars().count() < 11_000);
        assert!(short.contains("satir 0 ") && short.contains("satir 3999 "));
        assert_eq!(sample("kisa", 100), "kisa");

        let pieces = chunks(&text, CHUNK_CHARS);
        assert!(pieces.iter().all(|p| p.chars().count() <= CHUNK_CHARS));
        assert_eq!(pieces.join("\n").lines().count(), 4000, "hicbir satir kaybolmamali");
    }

    #[test]
    fn text_is_cut_at_paragraphs_then_sentences_then_words() {
        assert_eq!(chunks("bir iki.\n\nuc dort bes", 14), ["bir iki.", "uc dort bes"]);
        assert_eq!(chunks("Ilk cumle. Ikinci cumle.", 14), ["Ilk cumle.", "Ikinci cumle."]);
        assert_eq!(chunks("第一句话。第二句话。第三句", 8), ["第一句话。", "第二句话。第三句"]);
        assert_eq!(chunks("kelime kelime kelime", 9), ["kelime", "kelime", "kelime"]);
        assert_eq!(chunks("aaaaaaaaaaaa", 5), ["aaaaa", "aaaaa", "aa"]);
        assert!(chunks(" \n ", 5).is_empty());
    }

    #[test]
    fn unreadable_pdf_text_is_not_trusted() {
        assert!(garbled("\u{f0b7}\u{e001}\u{fffd}\u{e002} ab"));
        assert!(!garbled("\u{f0b7} Madde imi kullanan düz bir metin, okunabilir durumda."));
        assert!(!garbled(""));
    }

    #[test]
    fn relevant_passages_are_found_in_turkish_and_chinese() {
        let filler = "Bu paragraf baska bir konudan, hava durumundan soz ediyor. ".repeat(14);
        let hit = "Fotosentez kloroplastlarda gerceklesir ve gunes enerjisini kullanir.";
        let pieces = [("a", filler.as_str()), ("a", hit), ("b", filler.as_str())];
        let found = select(&pieces, "fotosentezin kloroplasttaki yeri", 1000);
        assert_eq!(found, format!("[a]\n{hit}"));

        let zh = [("书", "今天天气很好我们去公园"), ("书", "光合作用在叶绿体中进行")];
        assert_eq!(select(&zh, "什么是光合作用", 500), "[书]\n光合作用在叶绿体中进行");
        assert_eq!(select(&zh, "xyz", 500), "");
    }
}
