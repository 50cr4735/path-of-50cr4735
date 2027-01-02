//! Quiz motoru: soruları denetler, yanıtları puanlar, enerji hücrelerini ve tekrar kuyruğunu yönetir.
//!
//! Doğru yanıtlar arayüze ancak kullanıcı yanıt verdikten sonra gider.

use std::collections::VecDeque;

use rand::Rng;
use rand::seq::SliceRandom;
use serde::{Deserialize, Serialize};

use crate::terms::Made;

pub const CELLS: u8 = 5;
/// Bir quizin kullanılabilir sayılması için gereken en az sağlam soru.
pub const MIN_QUESTIONS: usize = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Choice,
    Multi,
    TrueFalse,
    Blank,
    Order,
    Match,
    Text,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Pair {
    pub left: String,
    pub right: String,
}

/// Modelden geldiği haliyle soru.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct RawQuestion {
    pub kind: String,
    pub prompt: String,
    pub options: Vec<String>,
    pub answers: Vec<String>,
    pub pairs: Vec<Pair>,
    pub explanation: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Question {
    pub kind: Kind,
    pub prompt: String,
    pub options: Vec<String>,
    pub answers: Vec<String>,
    pub pairs: Vec<Pair>,
    pub explanation: String,
}

/// Çelişkili soruları onarır, onarılamayanları atar.
pub fn sanitize(raw: Vec<RawQuestion>) -> Vec<Question> {
    raw.into_iter().filter_map(repair).collect()
}

fn repair(raw: RawQuestion) -> Option<Question> {
    let prompt = raw.prompt.trim().to_string();
    if prompt.is_empty() {
        return None;
    }
    let options = unique(raw.options);
    let answers: Vec<String> = clean(raw.answers);
    let mut question =
        Question { prompt, explanation: raw.explanation.trim().to_string(), ..Default::default() };

    let kind = raw.kind.trim().to_lowercase().replace(['_', '-', ' '], "");
    match kind.as_str() {
        "truefalse" | "boolean" => {
            question.kind = Kind::TrueFalse;
            question.answers = vec![parse_bool(answers.first()?)?.to_string()];
        }
        "blank" | "fillblank" | "cloze" => {
            question.prompt = normalize_blanks(&question.prompt);
            let blanks = question.prompt.matches(BLANK).count();
            if blanks == 0 || answers.is_empty() {
                return None;
            }
            if options.is_empty() && blanks == 1 {
                question.kind = Kind::Text;
                question.answers = answers;
            } else {
                if blanks != answers.len() {
                    return None;
                }
                question.kind = Kind::Blank;
                let mut bank = options;
                for answer in &answers {
                    let needed = answers.iter().filter(|a| norm(a) == norm(answer)).count();
                    let present = bank.iter().filter(|o| norm(o) == norm(answer)).count();
                    for _ in present..needed {
                        bank.push(answer.clone());
                    }
                }
                question.options = bank;
                question.answers = answers;
            }
        }
        "order" | "ordering" | "sequence" => {
            let items = if same_items(&answers, &options) || options.is_empty() {
                unique(answers)
            } else {
                options
            };
            if items.len() < 3 {
                return None;
            }
            question.kind = Kind::Order;
            question.answers = items.clone();
            question.options = items;
        }
        "match" | "matching" | "pairs" => {
            let mut pairs: Vec<Pair> = Vec::new();
            for pair in raw.pairs {
                let (left, right) = (pair.left.trim(), pair.right.trim());
                let clash = left.is_empty()
                    || right.is_empty()
                    || pairs
                        .iter()
                        .any(|p| norm(&p.left) == norm(left) || norm(&p.right) == norm(right));
                if !clash && pairs.len() < 5 {
                    pairs.push(Pair { left: left.into(), right: right.into() });
                }
            }
            if pairs.len() < 2 {
                return None;
            }
            question.kind = Kind::Match;
            question.pairs = pairs;
        }
        "text" | "short" | "typed" => {
            let answers: Vec<String> =
                answers.into_iter().filter(|a| a.chars().count() <= 60).collect();
            if answers.is_empty() {
                return None;
            }
            question.kind = Kind::Text;
            question.answers = answers;
        }
        _ => {
            if options.len() < 2 {
                return None;
            }
            let mut resolved: Vec<String> = Vec::new();
            for answer in &answers {
                let option = resolve(&options, answer)?;
                if !resolved.contains(&option) {
                    resolved.push(option);
                }
            }
            // Her seçeneğin doğru olduğu soru ayırt edici değildir.
            if resolved.is_empty() || resolved.len() == options.len() {
                return None;
            }
            question.kind =
                if resolved.len() > 1 || kind == "multi" { Kind::Multi } else { Kind::Choice };
            question.options = options;
            question.answers = resolved;
        }
    }
    Some(question)
}

const BLANK: &str = "___";

fn normalize_blanks(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut run = 0;
    for c in text.chars().chain(['\0']) {
        if c == '_' {
            run += 1;
            continue;
        }
        match run {
            0 => {}
            1 => out.push('_'),
            _ => out.push_str(BLANK),
        }
        run = 0;
        if c != '\0' {
            out.push(c);
        }
    }
    out
}

fn clean(items: Vec<String>) -> Vec<String> {
    items.into_iter().map(|item| item.trim().to_string()).filter(|item| !item.is_empty()).collect()
}

fn unique(items: Vec<String>) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    clean(items)
        .into_iter()
        .filter(|item| {
            let key = norm(item);
            let fresh = !seen.contains(&key);
            seen.push(key);
            fresh
        })
        .collect()
}

fn same_items(a: &[String], b: &[String]) -> bool {
    let sorted = |items: &[String]| {
        let mut keys: Vec<_> = items.iter().map(|i| norm(i)).collect();
        keys.sort();
        keys
    };
    !a.is_empty() && sorted(a) == sorted(b)
}

/// Yanıtı seçeneklerden birine bağlar: önce metin, sonra "B" ya da "2" gibi etiketler.
fn resolve(options: &[String], answer: &str) -> Option<String> {
    let key = norm(answer);
    if let Some(option) = options.iter().find(|option| norm(option) == key) {
        return Some(option.clone());
    }
    let label = key.trim_end_matches([')', '.', ':']);
    let index = match label.as_bytes() {
        [letter @ b'a'..=b'h'] => usize::from(letter - b'a'),
        [digit @ b'1'..=b'8'] => usize::from(digit - b'1'),
        _ => return None,
    };
    options.get(index).cloned()
}

fn parse_bool(text: &str) -> Option<bool> {
    const YES: [&str; 12] = [
        "true",
        "t",
        "yes",
        "doğru",
        "dogru",
        "evet",
        "richtig",
        "wahr",
        "верно",
        "правда",
        "正确",
        "对",
    ];
    const NO: [&str; 12] = [
        "false",
        "f",
        "no",
        "yanlış",
        "yanlis",
        "hayır",
        "falsch",
        "unwahr",
        "неверно",
        "ложь",
        "错误",
        "错",
    ];
    let key = norm(text);
    if YES.contains(&key.as_str()) {
        Some(true)
    } else if NO.contains(&key.as_str()) {
        Some(false)
    } else {
        None
    }
}

/// Karşılaştırma için: küçük harf, tek boşluk, sondaki noktalama yok.
pub fn norm(text: &str) -> String {
    text.replace('İ', "i")
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_end_matches(['.', '!', '。', '！', ';', ','])
        .to_string()
}

/// Yazarak verilen yanıtlarda aksan ve noktalama farkını önemsemez.
fn fold(text: &str) -> String {
    norm(text)
        .chars()
        .filter_map(|c| {
            Some(match c {
                'ı' | 'î' | 'í' => 'i',
                'ş' => 's',
                'ç' => 'c',
                'ğ' => 'g',
                'ü' | 'û' | 'ú' => 'u',
                'ö' | 'ô' | 'ó' => 'o',
                'ä' | 'â' | 'á' | 'à' => 'a',
                'é' | 'è' | 'ê' => 'e',
                'ё' => 'е',
                '\'' | '’' | '"' | '“' | '”' | '-' | '–' | '(' | ')' | '`' => return None,
                other => other,
            })
        })
        .collect::<String>()
        .replace('ß', "ss")
}

/// Eklenen, eksik, yanlış ya da komşusuyla yer değiştirmiş harf sayısı.
fn distance(a: &str, b: &str) -> usize {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut rows = vec![(0..=b.len()).collect::<Vec<usize>>()];
    for i in 0..a.len() {
        let mut row = vec![i + 1];
        for j in 0..b.len() {
            let mut best =
                (rows[i][j] + usize::from(a[i] != b[j])).min(rows[i][j + 1] + 1).min(row[j] + 1);
            if i > 0 && j > 0 && a[i] == b[j - 1] && a[i - 1] == b[j] {
                best = best.min(rows[i - 1][j - 1] + 1);
            }
            row.push(best);
        }
        rows.push(row);
    }
    rows[a.len()][b.len()]
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Grade {
    Correct,
    /// Küçük yazım hatası: doğru sayılır, doğru yazım gösterilir.
    Typo,
    Wrong,
}

fn grade(question: &Question, given: &[String]) -> Grade {
    let equal = |a: &[String], b: &[String]| {
        a.len() == b.len() && a.iter().zip(b).all(|(a, b)| norm(a) == norm(b))
    };
    let correct = match question.kind {
        Kind::Choice | Kind::TrueFalse | Kind::Blank | Kind::Order => {
            equal(given, &question.answers)
        }
        Kind::Multi => same_items(given, &question.answers),
        Kind::Match => {
            let rights: Vec<String> = question.pairs.iter().map(|p| p.right.clone()).collect();
            equal(given, &rights)
        }
        Kind::Text => {
            let typed = fold(given.first().map(String::as_str).unwrap_or_default());
            if typed.is_empty() {
                return Grade::Wrong;
            }
            let mut best = Grade::Wrong;
            for answer in &question.answers {
                let expected = fold(answer);
                if expected == typed {
                    return Grade::Correct;
                }
                let tolerance = match expected.chars().count() {
                    0..=4 => 0,
                    5..=8 => 1,
                    _ => 2,
                };
                let has_digit = expected.chars().any(|c| c.is_ascii_digit());
                if !has_digit && distance(&typed, &expected) <= tolerance {
                    best = Grade::Typo;
                }
            }
            return best;
        }
    };
    if correct { Grade::Correct } else { Grade::Wrong }
}

/// Arayüzün gördüğü soru: doğru yanıt içermez, seçenekler karışıktır.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct QuestionView {
    pub kind: Kind,
    pub prompt: String,
    pub options: Vec<String>,
    pub lefts: Vec<String>,
    pub rights: Vec<String>,
    pub blanks: usize,
    /// Daha önce yanlış yapıldığı için tekrar soruluyor.
    pub retry: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct QuizState {
    pub question: Option<QuestionView>,
    pub cells: u8,
    pub solved: usize,
    pub total: usize,
    pub combo: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct AnswerResult {
    pub correct: bool,
    pub typo: bool,
    pub solution: Vec<String>,
    pub explanation: String,
    pub cells: u8,
    pub combo: u32,
    pub solved: usize,
    pub total: usize,
    pub finished: bool,
    pub failed: bool,
    pub score: u8,
    pub best_combo: u32,
}

pub struct QuizSession {
    pub journey: String,
    /// Terim listesinden kurulan quiz bir basamağa ait değildir.
    pub stage: Option<usize>,
    /// Her sorunun ölçtüğü terimler; basamağın quizinde boştur.
    about: Vec<Vec<String>>,
    /// Son yanıtla ilk kez ölçülen terimler ve bilinip bilinmedikleri.
    judged: Vec<(String, bool)>,
    questions: Vec<Question>,
    views: Vec<QuestionView>,
    queue: VecDeque<usize>,
    first_try: Vec<Option<bool>>,
    cells: u8,
    combo: u32,
    best_combo: u32,
}

impl QuizSession {
    pub fn new(
        journey: String,
        stage: usize,
        questions: Vec<Question>,
        rng: &mut impl Rng,
    ) -> Self {
        let views = questions.iter().map(|q| view(q, rng)).collect();
        Self {
            journey,
            stage: Some(stage),
            about: Vec::new(),
            judged: Vec::new(),
            queue: (0..questions.len()).collect(),
            first_try: vec![None; questions.len()],
            views,
            questions,
            cells: CELLS,
            combo: 0,
            best_combo: 0,
        }
    }

    /// Terim listesinden kurulan quiz.
    pub fn terms(journey: String, made: Vec<Made>, rng: &mut impl Rng) -> Self {
        let (questions, about) = made.into_iter().map(|one| (one.question, one.about)).unzip();
        Self { stage: None, about, ..Self::new(journey, 0, questions, rng) }
    }

    pub fn judged(&self) -> &[(String, bool)] {
        &self.judged
    }

    /// Sıradaki sorunun doğru yanıtı, arayüzün göndereceği biçimde.
    #[cfg(test)]
    pub fn solution(&self) -> Vec<String> {
        let question = &self.questions[self.queue[0]];
        match question.kind {
            Kind::Match => question.pairs.iter().map(|pair| pair.right.clone()).collect(),
            _ => question.answers.clone(),
        }
    }

    fn solved(&self) -> usize {
        self.questions.len() - self.queue.len()
    }

    pub fn passed(&self) -> bool {
        self.queue.is_empty() && self.cells > 0
    }

    pub fn state(&self) -> QuizState {
        let question = self.queue.front().filter(|_| self.cells > 0).map(|&index| {
            let mut view = self.views[index].clone();
            view.retry = self.first_try[index].is_some();
            view
        });
        QuizState {
            question,
            cells: self.cells,
            solved: self.solved(),
            total: self.questions.len(),
            combo: self.combo,
        }
    }

    /// Sıradaki soruyu yanıtlar. Oturum bittiyse `None`.
    pub fn answer(&mut self, given: &[String]) -> Option<AnswerResult> {
        if self.cells == 0 {
            return None;
        }
        let index = self.queue.pop_front()?;
        let question = &self.questions[index];
        let grade = grade(question, given);
        let correct = grade != Grade::Wrong;

        self.judged.clear();
        if let Some(about) = self.about.get(index).filter(|_| self.first_try[index].is_none()) {
            // Eşleştirmede her çift ayrı değerlendirilir.
            let knew = |at: usize| match question.pairs.get(at) {
                Some(pair) => given.get(at).is_some_and(|right| norm(right) == norm(&pair.right)),
                None => correct,
            };
            self.judged =
                about.iter().enumerate().map(|(at, term)| (term.clone(), knew(at))).collect();
        }
        self.first_try[index].get_or_insert(correct);
        if correct {
            self.combo += 1;
            self.best_combo = self.best_combo.max(self.combo);
        } else {
            self.combo = 0;
            self.cells -= 1;
            self.queue.push_back(index);
        }

        let solution = match question.kind {
            Kind::Match => {
                question.pairs.iter().map(|p| format!("{} → {}", p.left, p.right)).collect()
            }
            Kind::Text => question.answers.iter().take(1).cloned().collect(),
            _ => question.answers.clone(),
        };
        Some(AnswerResult {
            correct,
            typo: grade == Grade::Typo,
            solution,
            explanation: question.explanation.clone(),
            cells: self.cells,
            combo: self.combo,
            solved: self.solved(),
            total: self.questions.len(),
            finished: self.passed(),
            failed: self.cells == 0,
            score: self.score(),
            best_combo: self.best_combo,
        })
    }

    /// İlk denemede doğru yanıtlanan soruların yüzdesi.
    pub fn score(&self) -> u8 {
        let right = self.first_try.iter().filter(|t| **t == Some(true)).count();
        (right * 100 / self.questions.len().max(1)) as u8
    }

    pub fn xp(&self) -> u32 {
        let right = self.first_try.iter().filter(|t| **t == Some(true)).count() as u32;
        let perfect = right as usize == self.questions.len();
        right * 5 + if perfect { 15 } else { 0 }
    }
}

fn view(question: &Question, rng: &mut impl Rng) -> QuestionView {
    let mut options = question.options.clone();
    options.shuffle(rng);
    if question.kind == Kind::Order && options == question.answers {
        options.rotate_left(1);
    }
    let lefts: Vec<String> = question.pairs.iter().map(|p| p.left.clone()).collect();
    let mut rights: Vec<String> = question.pairs.iter().map(|p| p.right.clone()).collect();
    let straight = rights.clone();
    rights.shuffle(rng);
    if rights == straight && rights.len() > 1 {
        rights.rotate_left(1);
    }
    QuestionView {
        kind: question.kind,
        prompt: question.prompt.clone(),
        options,
        lefts,
        rights,
        blanks: if question.kind == Kind::Blank { question.answers.len() } else { 0 },
        retry: false,
    }
}

#[cfg(test)]
mod tests {
    use rand::SeedableRng;
    use rand::rngs::StdRng;

    use super::*;

    fn raw(kind: &str, prompt: &str, options: &[&str], answers: &[&str]) -> RawQuestion {
        RawQuestion {
            kind: kind.into(),
            prompt: prompt.into(),
            options: options.iter().map(|s| s.to_string()).collect(),
            answers: answers.iter().map(|s| s.to_string()).collect(),
            ..Default::default()
        }
    }

    fn one(raw: RawQuestion) -> Question {
        sanitize(vec![raw]).pop().expect("soru gecerli olmali")
    }

    fn strings(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn answers_given_as_letters_or_numbers_are_resolved() {
        let options = ["Atina", "Sparta", "Teb"];
        assert_eq!(one(raw("choice", "?", &options, &["B"])).answers, ["Sparta"]);
        assert_eq!(one(raw("choice", "?", &options, &["c)"])).answers, ["Teb"]);
        assert_eq!(one(raw("choice", "?", &options, &["atina."])).answers, ["Atina"]);
        // Seçeneğin kendisi rakamsa metin eşleşmesi önce gelir.
        assert_eq!(one(raw("choice", "?", &["3", "2", "1"], &["1"])).answers, ["1"]);
    }

    #[test]
    fn broken_questions_are_dropped() {
        assert!(
            sanitize(vec![
                raw("choice", "?", &["a tek", "b tek"], &["yok boyle"]),
                raw("choice", "", &["x", "y"], &["x"]),
                raw("choice", "?", &["x"], &["x"]),
                raw("multi", "?", &["x", "y"], &["x", "y"]),
                raw("truefalse", "?", &[], &["belki"]),
                raw("blank", "bosluk yok", &["x"], &["x"]),
                raw("blank", "___ ve ___", &["x"], &["x"]),
                raw("order", "?", &["x", "y"], &[]),
                raw("text", "?", &[], &[]),
            ])
            .is_empty()
        );
    }

    #[test]
    fn a_choice_with_two_answers_becomes_multi() {
        let q = one(raw("choice", "?", &["x", "y", "z"], &["x", "z"]));
        assert_eq!(q.kind, Kind::Multi);
        assert_eq!(grade(&q, &strings(&["z", "x"])), Grade::Correct);
        assert_eq!(grade(&q, &strings(&["x"])), Grade::Wrong);
    }

    #[test]
    fn blanks_are_normalized_and_the_word_bank_is_completed() {
        let q = one(raw("blank", "Bir ____ ve bir _____.", &["kedi"], &["kedi", "kus"]));
        assert_eq!(q.prompt, "Bir ___ ve bir ___.");
        assert!(q.options.contains(&"kus".to_string()));
        assert_eq!(grade(&q, &strings(&["kedi", "kus"])), Grade::Correct);
        assert_eq!(grade(&q, &strings(&["kus", "kedi"])), Grade::Wrong);

        let single = one(raw("blank", "Baskent __.", &[], &["Ankara"]));
        assert_eq!(single.kind, Kind::Text, "sozcuk bankasi yoksa yazilarak yanitlanir");
        assert_eq!(normalize_blanks("snake_case ve __"), "snake_case ve ___");
    }

    #[test]
    fn typed_answers_forgive_accents_and_small_typos() {
        let q = one(raw("text", "?", &[], &["Değişken"]));
        assert_eq!(grade(&q, &strings(&["degisken"])), Grade::Correct);
        assert_eq!(grade(&q, &strings(&["DEĞİŞKEN"])), Grade::Correct);
        assert_eq!(grade(&q, &strings(&["değişkn"])), Grade::Typo);
        assert_eq!(grade(&q, &strings(&["değikşen"])), Grade::Typo);
        assert_eq!(grade(&q, &strings(&["fonksiyon"])), Grade::Wrong);
        assert_eq!(grade(&q, &strings(&[""])), Grade::Wrong);
        // Sayılarda bir basamak farkı yazım hatası değildir.
        let year = one(raw("text", "?", &[], &["MÖ 399 yılı"]));
        assert_eq!(grade(&year, &strings(&["MÖ 398 yılı"])), Grade::Wrong);
        // Kısa sözcükte hoşgörü yok.
        let short = one(raw("text", "?", &[], &["for"]));
        assert_eq!(grade(&short, &strings(&["fo"])), Grade::Wrong);
    }

    #[test]
    fn true_false_accepts_localized_answers() {
        for (text, expected) in [("Doğru", "true"), ("Falsch", "false"), ("正确", "true")] {
            assert_eq!(one(raw("true_false", "?", &[], &[text])).answers, [expected]);
        }
    }

    #[test]
    fn views_hide_answers_and_never_start_solved() {
        let order = one(raw("order", "?", &["1", "2", "3"], &[]));
        let mut matching = raw("match", "?", &[], &[]);
        matching.pairs = vec![
            Pair { left: "a".into(), right: "A".into() },
            Pair { left: "b".into(), right: "B".into() },
        ];
        let matching = one(matching);
        for seed in 0..40 {
            let mut rng = StdRng::seed_from_u64(seed);
            assert_ne!(view(&order, &mut rng).options, order.answers);
            assert_eq!(view(&matching, &mut rng).rights, ["B", "A"]);
        }
        assert_eq!(grade(&matching, &strings(&["A", "B"])), Grade::Correct);
        assert_eq!(grade(&matching, &strings(&["B", "A"])), Grade::Wrong);
    }

    fn session() -> QuizSession {
        let questions = sanitize(vec![
            raw("choice", "1", &["x", "y"], &["x"]),
            raw("choice", "2", &["x", "y"], &["y"]),
        ]);
        QuizSession::new("j".into(), 0, questions, &mut StdRng::seed_from_u64(1))
    }

    #[test]
    fn wrong_answers_cost_a_cell_and_come_back() {
        let mut s = session();
        let r = s.answer(&strings(&["y"])).unwrap();
        assert!(!r.correct && !r.finished);
        assert_eq!((r.cells, r.solved, r.solution), (4, 0, strings(&["x"])));

        assert!(s.answer(&strings(&["y"])).unwrap().correct);
        let state = s.state();
        assert!(state.question.unwrap().retry, "yanlis soru geri gelmeli");

        let r = s.answer(&strings(&["x"])).unwrap();
        assert!(r.finished && !r.failed);
        assert_eq!(r.score, 50, "yalnizca ilk deneme puan getirir");
        assert_eq!(s.xp(), 5);
        assert!(s.answer(&strings(&["x"])).is_none());
    }

    #[test]
    fn a_perfect_run_earns_the_bonus() {
        let mut s = session();
        s.answer(&strings(&["x"]));
        let r = s.answer(&strings(&["y"])).unwrap();
        assert_eq!((r.score, r.best_combo), (100, 2));
        assert_eq!(s.xp(), 25);
    }

    #[test]
    fn running_out_of_cells_fails_the_quiz() {
        let mut s = session();
        for left in (0..CELLS).rev() {
            let r = s.answer(&strings(&["yanlis"])).unwrap();
            assert_eq!(r.cells, left);
            assert_eq!(r.failed, left == 0);
        }
        assert!(s.state().question.is_none());
        assert!(!s.passed());
        assert!(s.answer(&strings(&["x"])).is_none());
    }
}
