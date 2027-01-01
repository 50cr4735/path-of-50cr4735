//! Konuya özel canlandırma ve oyun: yapay zekâ bunları program olarak yazar, uygulama kilitli
//! bir alanda dener ve gördüğü kusurları düzeltmesi için geri verir.
//!
//! Programların kullandığı araçlar `ui/js/lab/` içindedir; `studio/` altındaki metinler bunları
//! modele tanıtır ve iki örnek program içerir.

use std::fmt::Write;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::prompts::{
    Course, Material, list, notes_text, object, stage_context, stage_request, text,
};
use super::{Part, Request};
use crate::model::{Journey, Notes, Profile};

const KIT: &str = include_str!("studio/kit.md");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Film,
    Game,
}

impl Kind {
    /// Araçların tanıtımı, iyi bir işin kuralları ve örnek program.
    fn guide(self) -> String {
        let (rules, example) = match self {
            Kind::Film => (include_str!("studio/film.md"), include_str!("studio/film.js")),
            Kind::Game => (include_str!("studio/play.md"), include_str!("studio/game.js")),
        };
        format!("{KIT}\n{rules}{example}```\n")
    }
}

/// Modelin yazdığı program.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Program {
    pub code: String,
}

/// Denemenin sonucu; arayüz doldurur. İletileri kullanıcı değil, düzeltecek olan model okur.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Report {
    pub ok: bool,
    /// Çalışmadıysa: neden, programın hangi satırında, o satırın çevresi.
    pub error: String,
    pub line: usize,
    pub code: String,
    /// Film durduğunda kaçıncı saniyedeydi, son söylediği cümle neydi?
    pub at: f64,
    pub said: String,
    /// Çalıştıysa: filmin süresi ve cümleleri, oyunun adı, girişi ve tur sayısı.
    pub seconds: f64,
    pub lines: Vec<Line>,
    pub title: String,
    pub intro: String,
    pub rounds: usize,
    pub problems: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Line {
    pub text: String,
}

/// Filmin istenen süresi, saniye. Yalnızca kaynağa bağlı derste not uzadıkça film de uzar,
/// çünkü belgede yazan hiçbir şey atlanmaz.
pub fn length(journey: &Journey, notes: &Notes) -> (u32, u32) {
    if Course::from(journey).material != Material::Strict {
        return (80, 130);
    }
    let sections = notes.sections.len() as u32;
    ((sections * 18).clamp(80, 200), (sections * 30).clamp(130, 320))
}

/// İlk istek: programın yazılması.
pub fn write(
    kind: Kind,
    profile: &Profile,
    journey: &Journey,
    index: usize,
    notes: &Notes,
) -> Request {
    let strict = Course::from(journey).material == Material::Strict;
    let language = journey.language.prompt_name();
    let task = match kind {
        Kind::Film => {
            let (from, to) = length(journey, notes);
            let coverage = if strict {
                "Every section of the notes has its part in the film. Everything in the picture \
and in the narration comes from the notes: no other facts, figures, examples or comparisons."
            } else {
                "The learner reads the notes after the film, so the film does not have to repeat \
them. It makes their core idea obvious, and what it leaves out does not matter."
            };
            format!(
                "Write the film of this lesson: {from} to {to} seconds, told in {least} to {most} \
calls of stage.say and in {chapters}.

- {coverage}
- Everything the learner hears or sees is in {language}: narration, labels, the title, chapter \
names, units.
- Numbers, names and dates agree with the notes. A figure that only illustrates something is \
called an example.
- The narration speaks to the learner directly. It uses their first name at most once and never \
says your own name.

Decide three things before you write: the question that leads the film, the one model or scene \
that carries it, and what moves during each sentence. Then work out the positions.",
                least = from / 7,
                most = to / 7,
                chapters = if to > 130 {
                    "one chapter for each section of the notes, plus an opening and the recap"
                } else {
                    "6 to 8 chapters"
                },
            )
        }
        Kind::Game => format!(
            "Write the game that the learner plays between this lesson and its quiz.

- {coverage}
- Everything the learner reads is in {language}: title, intro, goals, labels, options, hints, \
explanations, units.
- intro: one or two sentences on what the scene is and what to do with it.

Decide first which rule or ability of the lesson the player should get a feeling for, and which \
scene lets them try it out. Then plan the rounds and check the answer of each one.",
            coverage = if strict {
                "The rounds use only what the notes say, and together they cover all of it."
            } else {
                "The rounds use what the notes teach."
            },
        ),
    };
    let prompt = format!(
        "{context}
Lesson notes:
<notes>
{notes}
</notes>

{task}

Reply with the program as `code`.",
        context = stage_context(journey, index, ""),
        notes = notes_text(notes),
    );
    let name = match kind {
        Kind::Film => "film",
        Kind::Game => "play",
    };
    let mut request =
        stage_request(profile, journey, index, name, object(&[("code", text())]), prompt);
    request.parts.insert(0, Part::Text(kind.guide()));
    request.shared = request.parts.len();
    request
}

pub fn check(program: &mut Program) -> Result<(), String> {
    if program.code.trim().len() < 200 {
        Err("there is no program in `code`".into())
    } else {
        Ok(())
    }
}

/// Denemeden sonraki istek: rapor ve varsa küçük kareler gösterilir, düzeltme istenir.
/// `request`: ilk isteğin aynısı.
pub fn repair(
    kind: Kind,
    mut request: Request,
    program: &str,
    report: &Report,
    sheets: Vec<Vec<u8>>,
) -> Request {
    let seen = !sheets.is_empty();
    request.parts.push(Part::Text(format!(
        "You wrote this program for it:\n<program>\n{program}\n</program>"
    )));
    request.said = request.parts.len();
    request
        .parts
        .extend(sheets.into_iter().map(|data| Part::Image { mime: "image/jpeg".into(), data }));

    let mut text = String::from(match kind {
        Kind::Film => "The app has tried the program of the film. ",
        Kind::Game => "The app has tried the program of the game. ",
    });
    if report.ok {
        let _ = match kind {
            Kind::Film => writeln!(
                text,
                "It ran from beginning to end: {:.0} seconds, {} sentences.",
                report.seconds,
                report.lines.len()
            ),
            Kind::Game => writeln!(text, "All {} rounds can be played.", report.rounds),
        };
        if report.problems.is_empty() {
            text.push_str("The automatic checks found nothing wrong.\n");
        } else {
            let _ =
                writeln!(text, "The automatic checks found:\n- {}", report.problems.join("\n- "));
        }
        if seen {
            text.push_str(match kind {
                Kind::Film => {
                    "\nThe pictures show the film at the end of each sentence, with the time in \
the corner."
                }
                Kind::Game => "\nThe pictures show every round at its start and after it is won.",
            });
            text.push_str(
                " Look at them the way the learner will, and improve what matters:
1. What cannot be seen or read: pieces on top of each other, a text that is cut off, hidden or \
tiny, an empty or lifeless picture.
2. What is wrong: a picture that does not show what is being said, a number, direction, order or \
name that does not agree with the lesson notes.
3. What is weak: a moment with nothing but words or an unrelated icon in the picture, although the \
thing itself could be shown at work.
Leave alone what already works.",
            );
        } else {
            text.push_str("\nCorrect this and leave the rest as it is.");
        }
    } else {
        let _ = writeln!(text, "It stopped with an error: {}", report.error);
        if report.line > 0 {
            let _ = writeln!(text, "At line {}:\n{}", report.line, report.code);
        }
        if !report.said.is_empty() {
            let _ = writeln!(
                text,
                "The film had reached {:.1} seconds; its last sentence was \"{}\".",
                report.at, report.said
            );
        }
        text.push_str(
            "\nCorrect the cause, and look for the same mistake in the rest of the program.",
        );
    }
    text.push_str(
        "

Reply with `edits`. In each, `find` is a passage copied exactly from the program, just long \
enough to occur only once, and `replace` is what takes its place. They are applied in order, and \
`code` stays empty. Only when most of the program has to change, leave `edits` empty and write the \
whole new program as `code`. When nothing needs to change, leave both empty.",
    );
    request.parts.push(Part::Text(text));
    request.name = "repair";
    request.schema = repair_schema();
    request
}

fn repair_schema() -> Value {
    object(&[("edits", list(object(&[("find", text()), ("replace", text())]))), ("code", text())])
}

/// Modelin düzeltmesi: tek tek değişiklikler ya da programın yeniden yazılmış hali.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Repair {
    edits: Vec<Edit>,
    /// `apply` sonrasında düzeltilmiş programın tamamı.
    pub code: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct Edit {
    find: String,
    replace: String,
}

impl Repair {
    pub fn apply(&mut self, program: &str) -> Result<(), String> {
        if self.code.trim().len() >= 200 {
            return Ok(());
        }
        let mut code = program.to_string();
        for (index, Edit { find, replace }) in self.edits.iter().enumerate() {
            let count =
                if find.trim().is_empty() { 0 } else { code.matches(find.as_str()).count() };
            if count != 1 {
                return Err(format!(
                    "`find` of edit {} occurs {count} times in the program, it has to be a \
passage that occurs exactly once: {find:?}",
                    index + 1
                ));
            }
            code = code.replacen(find.as_str(), replace, 1);
        }
        self.code = code;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::prompts::tests::{journey, walk, with_material};
    use crate::model::{Section, SourceMode};

    fn joined(request: &Request) -> String {
        let text = |part: &Part| match part {
            Part::Text(text) => text.clone(),
            _ => "[resim]".into(),
        };
        request.parts.iter().map(text).collect::<Vec<_>>().join("\n")
    }

    fn notes(sections: usize) -> Notes {
        let section = Section { heading: "B".into(), body: "G".into(), ..Default::default() };
        Notes { title: "Ders".into(), sections: vec![section; sections], ..Default::default() }
    }

    #[test]
    fn requests_introduce_the_kit_and_keep_to_the_shared_schema_subset() {
        for (kind, name, main) in [
            (Kind::Film, "film", "function* film(stage)"),
            (Kind::Game, "play", "function game(stage)"),
        ] {
            let request = write(kind, &Profile::default(), &journey(), 1, &notes(3));
            walk(&request.schema, 1);
            assert_eq!((request.name, request.shared), (name, 2));
            let text = joined(&request);
            assert!(text.contains(main) && text.contains("Turkish") && text.contains("# Ders"));
            assert!(text.matches("```").count().is_multiple_of(2), "kod bloklari kapanmali");
        }
        walk(&repair_schema(), 1);
    }

    #[test]
    fn every_piece_of_the_kit_is_introduced() {
        let exports = include_str!("../../../ui/js/lab/kit.js");
        let names = exports
            .lines()
            .filter_map(|line| line.strip_prefix("export {")?.split_once('}'))
            .flat_map(|(list, _)| list.split(','))
            .map(|name| name.rsplit(" as ").next().unwrap_or_default().trim())
            .filter(|name| !name.is_empty() && *name != "skin");
        let films = Kind::Film.guide() + &Kind::Game.guide();
        for name in names {
            assert!(films.contains(name), "{name} tanitilmamis");
        }
    }

    #[test]
    fn a_film_grows_only_when_nothing_may_be_left_out() {
        assert_eq!(length(&journey(), &notes(9)), (80, 130));
        assert_eq!(length(&with_material(SourceMode::Reference), &notes(9)), (80, 130));
        assert_eq!(length(&with_material(SourceMode::Strict), &notes(3)), (80, 130));
        assert_eq!(length(&with_material(SourceMode::Strict), &notes(8)), (144, 240));
        let strict = write(
            Kind::Film,
            &Profile::default(),
            &with_material(SourceMode::Strict),
            1,
            &notes(8),
        );
        assert!(joined(&strict).contains("Every section of the notes has its part"));
    }

    #[test]
    fn a_repair_shows_what_went_wrong_and_repeats_the_first_request() {
        let first = || write(Kind::Film, &Profile::default(), &journey(), 1, &notes(3));
        let broken = Report {
            error: "balll is not defined".into(),
            line: 7,
            code: "7: balll.show()".into(),
            at: 12.5,
            said: "Top yuvarlanır.".into(),
            ..Default::default()
        };
        let request = repair(Kind::Film, first(), "KOD", &broken, vec![]);
        let text = joined(&request);
        assert!(text.starts_with(&joined(&first())), "onbellek icin bas kismi ayni kalmali");
        assert_eq!((request.name, request.shared), ("repair", 2));
        for wanted in
            ["KOD", "balll is not defined", "At line 7", "12.5 seconds", "Top yuvarlanır."]
        {
            assert!(text.contains(wanted), "{wanted}");
        }

        let fine = Report {
            ok: true,
            seconds: 91.6,
            problems: vec!["cakisma".into()],
            ..Default::default()
        };
        let text = joined(&repair(Kind::Film, first(), "KOD", &fine, vec![vec![1], vec![2]]));
        assert!(text.contains("92 seconds") && text.contains("- cakisma"));
        assert!(text.contains("[resim]\n[resim]") && text.contains("Look at them"));
        let blind = joined(&repair(Kind::Film, first(), "KOD", &fine, vec![]));
        assert!(!blind.contains("The pictures show"));
    }

    #[test]
    fn edits_are_applied_only_where_they_are_certain() {
        let repair = |edits: &[(&str, &str)], code: &str| {
            let edits = edits
                .iter()
                .map(|(find, replace)| Edit { find: (*find).into(), replace: (*replace).into() })
                .collect();
            let mut repair = Repair { edits, code: code.into() };
            repair.apply("bir iki bir uc").map(|()| repair.code)
        };
        assert_eq!(repair(&[("iki", "IKI"), ("IKI bir", "2 1")], "").unwrap(), "bir 2 1 uc");
        assert_eq!(repair(&[], "").unwrap(), "bir iki bir uc");
        assert!(repair(&[("bir", "1")], "").unwrap_err().contains("occurs 2 times"));
        assert!(repair(&[("yok", "1")], "").unwrap_err().contains("occurs 0 times"));
        assert!(repair(&[("", "1")], "").is_err());
        let whole = "x".repeat(300);
        assert_eq!(repair(&[], &whole).unwrap(), whole);
    }
}
