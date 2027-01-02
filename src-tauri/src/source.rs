//! "Sadece kaynağa bağlı kal" seçeneği. Yüklenen belgeler numaralı bölümlere ayrılır,
//! her bölüm bir basamağa verilir ve hiçbirinin dışarıda kalmadığı burada denetlenir.
//! Ders notu, basamağın bölümlerinin tam metninden yazılır.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::attach;
use crate::model::{Notes, Term};
use crate::plan;
use crate::quiz::norm;

/// Bölümlerin yolculuk klasöründeki dosyası. Basamaklar bölümlere bu dosyadaki sırayla bağlanır.
pub const FILE: &str = "source.json";

/// Bir basamakta işlenebilen kaynak metni (yaklaşık 7 sayfa).
const STAGE_CHARS: usize = 15_000;
/// Bir basamağı dolduran en az kaynak metni.
const MIN_STAGE_CHARS: usize = 1_200;
/// Tek istekte ders notuna dönüşen metin: kısa tutulur ki ayrıntı atlanmasın.
const LESSON_CHARS: usize = 8_000;
/// Yol planlanırken modele gösterilen toplam metin.
const PLAN_CHARS: usize = 120_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Passage {
    pub file: String,
    pub text: String,
}

/// Modelin bir basamağa verdiği bölüm aralığı (1'den başlar, iki uç da dahil).
#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(default)]
pub struct Span {
    pub from: usize,
    pub to: usize,
}

fn size(passages: &[Passage]) -> usize {
    passages.iter().map(|passage| passage.text.chars().count()).sum()
}

/// Belgeleri sırasıyla bölümlere ayırır; metnin tamamı korunur.
pub fn split(documents: &[(String, String)]) -> Vec<Passage> {
    let total: usize = documents.iter().map(|(_, text)| text.chars().count()).sum();
    // Kısa belgenin bölümleri de kısadır: basamaklara dengeli dağılabilsin.
    let length = (total / 40).clamp(240, 900);
    documents
        .iter()
        .flat_map(|(file, text)| {
            attach::chunks(text, length)
                .into_iter()
                .map(|piece| Passage { file: file.clone(), text: piece.into() })
        })
        .collect()
}

/// Süreye göre bulunan basamak sayısını belgenin uzunluğuna uydurur: uzun belge
/// sıkıştırılmaz, kısa belge şişirilmez.
pub fn stage_count(by_time: usize, passages: &[Passage]) -> usize {
    let chars = size(passages);
    let least = chars.div_ceil(STAGE_CHARS).clamp(1, plan::MAX_STAGES as usize);
    let most = (chars / MIN_STAGE_CHARS).min(passages.len()).max(least);
    by_time.clamp(least, most)
}

/// Yolu planlayan modele gösterilen numaralı liste. Metin çok uzunsa her bölümün başı
/// gösterilir; hiçbir bölüm listeden düşmez.
pub fn outline(passages: &[Passage]) -> String {
    let share = if size(passages) <= PLAN_CHARS {
        usize::MAX
    } else {
        (PLAN_CHARS / passages.len()).max(60)
    };
    let mut out = String::new();
    let mut file = None;
    for (index, passage) in passages.iter().enumerate() {
        if file != Some(&passage.file) {
            out.push_str(&format!("=== {} ===\n", passage.file));
            file = Some(&passage.file);
        }
        let shown: String = passage.text.chars().take(share).collect();
        let cut = if shown.len() < passage.text.len() { " [...]" } else { "" };
        out.push_str(&format!("[{}] {shown}{cut}\n", index + 1));
    }
    out
}

/// Her bölümü hangi basamakların istediği.
fn claimants(claims: &[Vec<Span>], total: usize) -> Vec<Vec<usize>> {
    let mut wanted = vec![Vec::new(); total];
    for (stage, spans) in claims.iter().enumerate() {
        for span in spans {
            let (from, to) = (span.from.min(span.to).max(1), span.from.max(span.to).min(total));
            for place in wanted.iter_mut().take(to).skip(from - 1) {
                if place.last() != Some(&stage) {
                    place.push(stage);
                }
            }
        }
    }
    wanted
}

/// Planın ilk halindeki eksikler, modele geri söylenecek biçimde.
pub fn problems(claims: &[Vec<Span>], passages: &[Passage]) -> Result<(), String> {
    let missing: Vec<String> = claimants(claims, passages.len())
        .iter()
        .enumerate()
        .filter(|(_, stages)| stages.is_empty())
        .map(|(index, _)| (index + 1).to_string())
        .collect();
    if !missing.is_empty() {
        let list = missing.iter().take(80).cloned().collect::<Vec<_>>().join(", ");
        return Err(format!("{} pieces belong to no stage: {list}", missing.len()));
    }
    for (stage, own) in assign(claims, passages.len()).iter().enumerate() {
        let chars: usize = own.iter().map(|&i| passages[i].text.chars().count()).sum();
        if chars > STAGE_CHARS * 2 && claims.len() > 1 {
            return Err(format!(
                "stage {} has {} pieces, far more than the others; spread them evenly",
                stage + 1,
                own.len()
            ));
        }
    }
    Ok(())
}

/// Bölümleri basamaklara dağıtır (0'dan başlayan sıralarla). Her bölüm tek basamaktadır:
/// birkaç basamak istiyorsa en az bölüm isteyene verilir, unutulmuşsa komşusunun yanına
/// konur. Dışarıda bölüm kalmaz; payına bölüm düşmeyen basamağın listesi boştur.
pub fn assign(claims: &[Vec<Span>], total: usize) -> Vec<Vec<usize>> {
    let mut out = vec![Vec::new(); claims.len()];
    if claims.is_empty() {
        return out;
    }
    let wanted = claimants(claims, total);
    let mut weight = vec![0usize; claims.len()];
    wanted.iter().flatten().for_each(|&stage| weight[stage] += 1);
    let owners: Vec<Option<usize>> =
        wanted.iter().map(|stages| stages.iter().copied().min_by_key(|&s| weight[s])).collect();

    let Some(mut owner) = owners.iter().flatten().next().copied() else {
        for index in 0..total {
            out[index * claims.len() / total].push(index);
        }
        return out;
    };
    for (index, own) in owners.into_iter().enumerate() {
        owner = own.unwrap_or(owner);
        out[owner].push(index);
    }
    out
}

/// Basamağın kaynağı, her biri tek istekte işlenecek birbirine yakın büyüklükte kümelerde.
pub fn lessons(passages: &[Passage], own: &[usize]) -> Vec<String> {
    let own: Vec<&Passage> = own.iter().filter_map(|&index| passages.get(index)).collect();
    let chars: usize = own.iter().map(|passage| passage.text.chars().count()).sum();
    let share = chars.div_ceil(chars.div_ceil(LESSON_CHARS).max(1));
    let mut out: Vec<String> = Vec::new();
    let (mut used, mut file) = (usize::MAX, None);
    for passage in own {
        if used >= share {
            out.push(String::new());
            (used, file) = (0, None);
        }
        let text = out.last_mut().expect("az once eklendi");
        if file != Some(&passage.file) {
            text.push_str(&format!("=== {} ===\n", passage.file));
            file = Some(&passage.file);
        }
        text.push_str(&passage.text);
        text.push_str("\n\n");
        used += passage.text.chars().count();
    }
    out.iter().map(|text| text.trim_end().to_string()).collect()
}

/// Kümelerden ayrı ayrı yazılan notları tek derste birleştirir.
pub fn join(parts: Vec<Notes>) -> Notes {
    let mut parts = parts.into_iter();
    let mut notes = parts.next().unwrap_or_default();
    let mut known: BTreeSet<String> = notes.glossary.iter().map(|t| norm(&t.term)).collect();
    for part in parts {
        notes.sections.extend(part.sections);
        let fresh: Vec<Term> =
            part.glossary.into_iter().filter(|t| known.insert(norm(&t.term))).collect();
        notes.glossary.extend(fresh);
        notes.recap.extend(part.recap);
        notes.practice.extend(part.practice);
    }
    notes
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Section;

    fn passages(count: usize, chars: usize) -> Vec<Passage> {
        (0..count).map(|i| Passage { file: "a".into(), text: format!("{i:0chars$}") }).collect()
    }

    fn spans(list: &[(usize, usize)]) -> Vec<Span> {
        list.iter().map(|&(from, to)| Span { from, to }).collect()
    }

    fn squeeze(text: &str) -> String {
        text.split_whitespace().collect::<Vec<_>>().join(" ")
    }

    #[test]
    fn splitting_keeps_every_word_of_every_file() {
        let sentence = |i| format!("Cumle {i} bir bilgi verir. ");
        let long: String = (0..900).map(sentence).collect();
        let documents =
            [("uzun.pdf".to_string(), long.clone()), ("kisa.txt".to_string(), "Son not".into())];
        let made = split(&documents);
        let joined = |file: &str| {
            let own: Vec<&str> =
                made.iter().filter(|p| p.file == file).map(|p| p.text.as_str()).collect();
            squeeze(&own.join(" "))
        };
        assert_eq!(joined("uzun.pdf"), squeeze(&long));
        assert_eq!(joined("kisa.txt"), "Son not");
        assert!(made.iter().take(20).all(|p| p.text.ends_with('.')), "cumle ortasindan bolunmez");
    }

    #[test]
    fn the_number_of_stages_follows_the_length_of_the_material() {
        // 60 sayfalık belge 5 basamağa sıkıştırılmaz.
        assert_eq!(stage_count(5, &passages(134, 900)), 9);
        assert_eq!(stage_count(12, &passages(134, 900)), 12);
        // İki sayfalık belge 23 basamağa şişirilmez.
        assert_eq!(stage_count(23, &passages(20, 240)), 4);
        assert_eq!(stage_count(3, &passages(1, 300)), 1);
        assert_eq!(stage_count(40, &passages(2222, 900)), 40);
    }

    #[test]
    fn no_passage_is_ever_left_out() {
        let claims = [
            spans(&[(1, 12)]),          // her şeyi isteyen giriş basamağı
            spans(&[(3, 4)]),           // 1, 2 ve 5 unutuldu
            spans(&[(8, 6), (11, 99)]), // ters ve taşan aralık
            spans(&[(0, 0), (40, 50)]), // olmayan bölümler
        ];
        let made = assign(&claims, 12);
        let mut all: Vec<usize> = made.iter().flatten().copied().collect();
        all.sort_unstable();
        assert_eq!(all, (0..12).collect::<Vec<_>>());
        assert_eq!(made[1], [2, 3], "dar istek genis istegin onune gecer");
        assert!(made[3].is_empty());

        let gaps = assign(&[spans(&[(3, 3)]), spans(&[(6, 6)])], 8);
        assert_eq!(gaps, [vec![0, 1, 2, 3, 4], vec![5, 6, 7]], "unutulan komsusuna eklenir");
        let silent = assign(&[vec![], vec![], vec![]], 7);
        assert_eq!(silent, [vec![0, 1, 2], vec![3, 4], vec![5, 6]], "hic dagitilmadiysa esit");
    }

    #[test]
    fn a_bad_plan_is_sent_back_with_the_forgotten_pieces() {
        let pieces = passages(40, 900);
        let reason = problems(&[spans(&[(1, 20)]), spans(&[(24, 40)])], &pieces).unwrap_err();
        assert_eq!(reason, "3 pieces belong to no stage: 21, 22, 23");
        assert!(problems(&[spans(&[(1, 38)]), spans(&[(39, 40)])], &pieces).is_err());
        assert!(problems(&[spans(&[(1, 20)]), spans(&[(21, 40)])], &pieces).is_ok());
    }

    #[test]
    fn long_material_is_outlined_without_dropping_a_piece() {
        let short = outline(&passages(3, 10));
        assert_eq!(short, "=== a ===\n[1] 0000000000\n[2] 0000000001\n[3] 0000000002\n");
        let long = outline(&passages(2000, 900));
        assert!(long.contains("\n[2000] ") && long.chars().count() < 170_000);
    }

    #[test]
    fn a_stage_is_written_in_balanced_parts() {
        let pieces = passages(20, 900);
        let own: Vec<usize> = (0..20).collect();
        let made = lessons(&pieces, &own);
        assert_eq!(made.len(), 3);
        let sizes: Vec<usize> = made.iter().map(|text| text.chars().count()).collect();
        assert!(sizes.iter().max().unwrap() - sizes.iter().min().unwrap() < 1900, "{sizes:?}");
        let all = made.join("\n");
        assert!(pieces.iter().all(|piece| all.contains(&piece.text)));
        assert_eq!(lessons(&pieces, &[1]).len(), 1);
    }

    #[test]
    fn joined_notes_keep_all_sections_and_each_term_once() {
        let part = |name: &str| Notes {
            title: name.into(),
            sections: vec![Section { heading: name.into(), ..Default::default() }; 2],
            glossary: vec![
                Term { term: "Ortak".into(), meaning: name.into(), ..Default::default() },
                Term { term: name.into(), meaning: "x".into(), ..Default::default() },
            ],
            ..Default::default()
        };
        let notes = join(vec![part("bir"), part("iki")]);
        assert_eq!((notes.title.as_str(), notes.sections.len()), ("bir", 4));
        let terms: Vec<_> = notes.glossary.iter().map(|t| t.term.as_str()).collect();
        assert_eq!(terms, ["Ortak", "bir", "iki"]);
    }
}
