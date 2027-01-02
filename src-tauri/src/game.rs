//! Quizden önceki üç mini oyunun içeriği: bozuk ve tekrarlanan maddeler atılır,
//! eksik kalanlar ders notundaki sözlükten tamamlanır.

use crate::attach::is_cjk;
use crate::model::{Game, Term, Word};
use crate::quiz::norm;

/// Kapsül ve kart terimlerinin sığdığı uzunluk.
const SHORT: usize = 44;
const MEANING: usize = 90;
const HINT: usize = 170;

/// İşaretleri ve fazla boşlukları ayıklar.
fn plain(text: &str) -> String {
    text.replace("**", "").replace('`', "").split_whitespace().collect::<Vec<_>>().join(" ")
}

fn fits(text: &str, limit: usize) -> bool {
    !text.is_empty() && text.chars().count() <= limit
}

/// Oynanabilir oyun sayısı. Eşikler arayüzdeki `games/*.js` ile aynıdır.
pub fn playable(game: &Game) -> usize {
    let hunt = !game.rule.is_empty() && game.hits.len() >= 5 && game.misses.len() >= 4;
    [hunt, game.pairs.len() >= 4, game.words.len() >= 4].into_iter().filter(|ready| *ready).count()
}

/// İçeriği onarır; en az `least` oyun oynanabilir değilse nedenini söyler.
pub fn check(game: &mut Game, glossary: &[Term], least: usize) -> Result<(), String> {
    game.rule = plain(&game.rule);

    // Hem uyanlarda hem uymayanlarda geçen kapsülün doğru yanıtı yoktur.
    let wrong: Vec<String> = game.misses.iter().map(|text| norm(&plain(text))).collect();
    let mut seen: Vec<String> = Vec::new();
    let mut capsules = |texts: &[String], most: usize, clash: &[String]| -> Vec<String> {
        let mut out = Vec::new();
        for text in texts.iter().map(|text| plain(text)) {
            let key = norm(&text);
            if fits(&text, SHORT) && !clash.contains(&key) && !seen.contains(&key) {
                seen.push(key);
                out.push(text);
            }
        }
        out.truncate(most);
        out
    };
    let hits = capsules(&game.hits, 9, &wrong);
    let right: Vec<String> = game.hits.iter().map(|text| norm(&plain(text))).collect();
    let misses = capsules(&game.misses, 8, &right);
    (game.hits, game.misses) = (hits, misses);

    let mut pairs: Vec<Term> = Vec::new();
    for pair in std::mem::take(&mut game.pairs).iter().chain(glossary) {
        let (term, meaning) = (plain(&pair.term), plain(&pair.meaning));
        let clash = pairs
            .iter()
            .any(|p| norm(&p.term) == norm(&term) || norm(&p.meaning) == norm(&meaning));
        if pairs.len() < 6 && fits(&term, SHORT) && fits(&meaning, MEANING) && !clash {
            pairs.push(Term { term, meaning, ..Default::default() });
        }
    }
    game.pairs = pairs;

    let spare = glossary.iter().map(|t| Word { word: t.term.clone(), hint: t.meaning.clone() });
    let mut words: Vec<Word> = Vec::new();
    for item in std::mem::take(&mut game.words).into_iter().chain(spare) {
        let (word, hint) = (plain(&item.word), plain(&item.hint));
        let letters = word.chars().filter(|c| c.is_alphanumeric()).count();
        let others = word.chars().count() - letters;
        let length = if word.chars().any(is_cjk) { 2..=8 } else { 3..=14 };
        let told = norm(&hint).contains(&norm(&word));
        let twice = words.iter().any(|w| norm(&w.word) == norm(&word));
        if words.len() < 6
            && length.contains(&letters)
            && others <= 3
            && fits(&hint, HINT)
            && !told
            && !twice
        {
            words.push(Word { word, hint });
        }
    }
    game.words = words;

    if playable(game) < least {
        return Err(format!(
            "the games need at least 5 hits, 4 misses, 4 pairs and 4 words that follow the rules; \
             usable were {} hits, {} misses, {} pairs, {} words",
            game.hits.len(),
            game.misses.len(),
            game.pairs.len(),
            game.words.len()
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    fn term(term: &str, meaning: &str) -> Term {
        Term { term: term.into(), meaning: meaning.into(), ..Default::default() }
    }

    fn word(word: &str, hint: &str) -> Word {
        Word { word: word.into(), hint: hint.into() }
    }

    #[test]
    fn capsules_on_both_sides_and_repeats_are_dropped() {
        let mut game = Game {
            rule: " **Asal** sayıları yakala ".into(),
            hits: texts(&["2", "3", "5", "7", "11", "9", "`13`", "3."]),
            misses: texts(&["4", "6", "8", "9", "10", " "]),
            ..Default::default()
        };
        check(&mut game, &[], 1).unwrap();
        assert_eq!(game.rule, "Asal sayıları yakala");
        assert_eq!(game.hits, ["2", "3", "5", "7", "11", "13"], "9 belirsizdi, 3. tekrardi");
        assert_eq!(game.misses, ["4", "6", "8", "10"]);
    }

    #[test]
    fn the_glossary_fills_what_the_model_left_out() {
        let glossary = [
            term("Atom", "Maddenin yapı taşı."),
            term("Proton", "Artı yüklü parçacık."),
            term("Nötron", "Yüksüz parçacık."),
            term("Elektron", "Eksi yüklü parçacık."),
        ];
        let mut game =
            Game { pairs: vec![term("atom", "En küçük parça")], ..Default::default() };
        check(&mut game, &glossary, 2).unwrap();
        let terms: Vec<_> = game.pairs.iter().map(|p| p.term.as_str()).collect();
        assert_eq!(terms, ["atom", "Proton", "Nötron", "Elektron"], "atom iki kez olmamali");
        assert_eq!(game.words.len(), 4);
    }

    #[test]
    fn words_that_cannot_be_spelled_or_give_themselves_away_are_dropped() {
        let mut game = Game {
            words: vec![
                word("ve", "Çok kısa."),
                word("elektromanyetizma dalgası", "Çok uzun."),
                word("foton", "Foton ışığın parçacığıdır."),
                word("a+b=c-d*e", "İşaret dolu."),
                word("光合作用", "植物用阳光制造养分的过程"),
                word("dalga", "Enerjiyi taşıyan titreşim."),
                word("ışık yılı", "Işığın bir yılda aldığı yol."),
                word("print()", "Ekrana yazdırır."),
            ],
            ..Default::default()
        };
        check(&mut game, &[], 1).unwrap();
        let words: Vec<_> = game.words.iter().map(|w| w.word.as_str()).collect();
        assert_eq!(words, ["光合作用", "dalga", "ışık yılı", "print()"]);
    }

    #[test]
    fn empty_games_are_sent_back_with_a_reason() {
        let reason = check(&mut Game::default(), &[], 2).unwrap_err();
        assert!(reason.contains("0 hits"), "{reason}");
    }
}
