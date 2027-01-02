//! Konuya özel canlandırma ve oyun: yapay zekâ bunları program olarak yazar, uygulama kilitli
//! bir alanda dener ve gördüğü kusurları düzeltmesi için geri verir.
//!
//! Programların kullandığı araçlar `ui/js/lab/` içindedir; `studio/` altındaki metinler bunları
//! modele tanıtır ve iki örnek program içerir.

use std::fmt::Write;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::prompts::{
    self, Course, Material, list, notes_text, object, stage_context, stage_request, text,
};
use super::{Part, Request};
use crate::model::{Amount, Foreign, Graphics, Journey, Make, Notes, Profile, Solo, Style};

const KIT: &str = include_str!("studio/kit.md");
/// Gerçekçi yerler: gökyüzü, insanlar, hayvanlar, yapılar ve film kamerası.
const WORLD: &str = include_str!("studio/world.md");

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
        format!("{KIT}\n{WORLD}\n{rules}{example}```\n")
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
    /// Cümlenin başka dilde söylenen sözleri; `line` burada doldurulmaz.
    pub foreign: Vec<Foreign>,
}

/// Filmin istenen süresi, saniye. Yalnızca kaynağa bağlı derste not uzadıkça film de uzar,
/// çünkü belgede yazan hiçbir şey atlanmaz.
pub fn length(journey: &Journey, notes: &Notes) -> (u32, u32) {
    if let Some(solo) = journey.solo {
        return solo_length(solo.size);
    }
    if Course::from(journey).material != Material::Strict {
        return (80, 130);
    }
    let sections = notes.sections.len() as u32;
    ((sections * 18).clamp(80, 200), (sections * 30).clamp(130, 320))
}

/// Tek başına istenen videonun süresi: en çok bir dakika, yaklaşık beş ya da en az on dakika.
fn solo_length(size: Amount) -> (u32, u32) {
    match size {
        Amount::Low => (30, 65),
        Amount::Medium => (270, 340),
        Amount::High => (640, 760),
    }
}

/// Uzun filmin bir programı. Uzun film tek cevaba sığmaz; birkaç programa bölünür, bunlar tek
/// film olarak art arda oynar.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Share {
    /// 0'dan başlar.
    pub number: usize,
    pub of: usize,
}

impl Share {
    pub const WHOLE: Self = Self { number: 0, of: 1 };

    pub fn is_first(self) -> bool {
        self.number == 0
    }

    fn is_last(self) -> bool {
        self.number + 1 == self.of
    }

    /// Filmin süresinden bu programa düşen.
    pub fn length(self, (from, to): (u32, u32)) -> (u32, u32) {
        let of = self.of as u32;
        (from / of, to.div_ceil(of))
    }

    /// Bu programın anlatacağı bölümler: ilki ve sonuncusunun ardındaki.
    fn sections(self, count: usize) -> std::ops::Range<usize> {
        self.number * count / self.of..(self.number + 1) * count / self.of
    }
}

/// Filmin kaç programdan oluşacağı. Kullanıcının kendi sohbetinde her program elle taşınan bir
/// kopyalama daha demektir; orada daha az ve daha uzundur.
pub fn shares(journey: &Journey, in_chat: bool) -> usize {
    match journey.solo {
        Some(Solo { kind: Make::Video, size: Amount::Medium, .. }) if !in_chat => 2,
        Some(Solo { kind: Make::Video, size: Amount::High, .. }) => {
            if in_chat {
                2
            } else {
                4
            }
        }
        _ => 1,
    }
}

/// Programları tek programda birleştirir. Her biri kendi adlarıyla, boş sahnede başlar; filmin
/// görünümünü ilki seçer.
pub fn join(programs: &[String]) -> String {
    let mut out = String::new();
    for (index, program) in programs.iter().enumerate() {
        let (theme, given) = if index == 0 { ("", "") } else { ("theme", "() => {}") };
        let program = bare(program);
        let _ = writeln!(
            out,
            "const $film{index} = (({theme}) => {{\n{program}\nreturn film;\n}})({given});"
        );
    }
    out.push_str("function* film(stage) {\n");
    for index in 0..programs.len() {
        if index > 0 {
            out.push_str("  yield* stage.fresh();\n");
        }
        let _ = writeln!(out, "  yield* $film{index}(stage);");
    }
    out.push_str("}\n");
    out
}

/// Program Markdown bloğu içinde gelmiş olabilir.
fn bare(program: &str) -> &str {
    let program = program.trim();
    let Some(rest) = program.strip_prefix("```") else { return program };
    let body = rest.split_once('\n').map_or("", |(_, body)| body);
    body.strip_suffix("```").unwrap_or(body).trim_end()
}

/// Yolculuk olmadan istenen film ya da oyun. Öğrencinin elinde başka bir şey yoktur.
fn solo_task(solo: &Solo, journey: &Journey, notes: Option<&Notes>, share: Share) -> String {
    let language = journey.language.prompt_name();
    let bound = if Course::from(journey).material.is_bound() {
        "
- Everything shown, said or asked comes from the notes: no other facts, figures, examples or \
comparisons."
    } else {
        ""
    };
    if solo.kind == Make::Game {
        let (rounds, kinds) = match solo.size {
            Amount::Low => ("3 or 4", "two"),
            Amount::Medium => ("5 or 6", "three"),
            Amount::High => ("7 or 8", "three"),
        };
        let level = match solo.style {
            Style::Easy => {
                "easy: one idea at a time, few choices, generous tolerances, and hints that show \
the way"
            }
            Style::Hard => {
                "hard: after a short warm-up the rounds combine several ideas, the choices are \
close to each other, tolerances are tight, and hints only point in the right direction"
            }
            _ => "medium: it starts easy and ends with a round that takes some thought",
        };
        return format!(
            "Write a game about the subject that stands on its own: {rounds} rounds (this number \
replaces the one given with the rules of the kit) with at least {kinds} different kinds of controls.

- The player has seen no lesson and no notes. What a round needs is in the intro, in its goal or \
in the picture, and can be found out by trying; the explanation after it makes the idea clear.
- Difficulty: {level}.
- Together the rounds cover the main ideas of the notes.{bound}
- Everything the player reads is in {language}: title, intro, goals, labels, options, hints, \
explanations, units.
- intro: one or two sentences on what the scene is and what to do with it.

Decide first which rule or ability the player should get a feeling for, and which scene lets them \
try it out. Then plan the rounds and check the answer of each one."
        );
    }
    let whole = solo_length(solo.size);
    let (from, to) = share.length(whole);
    let chapters = if to > 200 { "6 to 8" } else { "3 or 4" };
    let least = (from * 90 / 1000).max(5);
    let telling = prompts::telling(journey).map(|how| format!("\n- {how}")).unwrap_or_default();
    let part = if share.of > 1 { part_task(share, whole, notes) } else { String::new() };
    let cinema = if solo.style == Style::Cinema { CINEMA } else { "" };
    format!(
        "Write a film about the subject that stands on its own. {part}Length of the program you \
write now: {from} to {to} seconds, told in {fewest} to {most} calls of stage.say and in {chapters} \
chapters. That takes about {least} to {longest} thousand characters of code; this number replaces \
the one given with the rules.

- The film is all the learner gets; they never see the notes. It has to be understood without \
them, and it ends with the one thing worth remembering.
- It is as detailed as the learner asked for and as long as stated here. Leave out what does not \
fit instead of rushing.{telling}{bound}
- Everything the learner hears or sees is in {language}: narration, labels, the title, chapter \
names, units.
- Numbers, names and dates agree with the notes. A figure that only illustrates something is \
called an example.
- The narration speaks to the learner directly. It uses their first name at most once and never \
says your own name.

Decide four things before you write: the question that leads the film, the place where it \
happens, the one model or scene that carries the film, and what moves during each sentence. Then \
work out the positions.{cinema}",
        fewest = from / 7,
        most = to / 7,
        longest = (to / 10).max(least + 2),
    )
}

/// Uzun filmin hangi programının yazılacağı. `notes`: aynı cevapta yazılacaksa henüz yoktur.
fn part_task(share: Share, (from, to): (u32, u32), notes: Option<&Notes>) -> String {
    let (number, of) = (share.number + 1, share.of);
    let sections = match notes {
        Some(notes) => {
            let named: Vec<_> = notes.sections[share.sections(notes.sections.len())]
                .iter()
                .map(|section| format!("\"{}\"", section.heading))
                .collect();
            format!("these sections of the notes: {}", named.join(", "))
        }
        None => format!("the first of {of} equal shares of the sections of the notes, in order"),
    };
    let open = if share.is_first() {
        "It opens the film with its question and its title."
    } else {
        "The film is already running: no greeting, no title, no introduction of the subject. Its \
first sentence follows from what the viewer has just seen."
    };
    let close = if share.is_last() {
        "It ends the film with the recap, which sums up the whole film and not only this part."
    } else {
        "It does not end the film: no recap and no goodbye. Its last sentence leads to what comes \
next."
    };
    let look = if share.is_first() {
        ""
    } else {
        "
- Program 1 is given above. Keep its look: the same thing is drawn the same way, and every idea \
keeps its tint. Nothing in it can be used from your program, so copy the helper functions you \
need. Its theme applies to the whole film.
- Do not repeat what program 1 has explained."
    };
    format!(
        "It is long, {from} to {to} seconds in all, so it is written as {of} separate programs \
that play one after the other as one film. Each is a complete program with its own \
`function* film(stage)` and starts on an empty stage.

Now write only program {number} of {of}:
- It covers {sections}. The other programs take care of the other sections.
- {open}
- {close}{look}

"
    )
}

/// Seçilen grafik ayarı, programın nerede geçeceğini de belirler.
fn pictured(graphics: Graphics, journey: &Journey) -> &'static str {
    let cinema = journey.solo.is_some_and(|solo| solo.style == Style::Cinema);
    match graphics {
        _ if cinema => "",
        Graphics::Simple => {
            "

The learner's computer is slow and the pictures are set to simple: prefer flat drawings, and use \
a World only when the subject cannot do without one."
        }
        Graphics::Standard => "",
        Graphics::Advanced => {
            "

The learner has chosen the most realistic pictures. Whatever happens at a place, with people, \
animals, buildings, machines or nature, happens in a World, filmed like a short film; what is \
abstract or has no place stays a Space or a flat drawing."
        }
    }
}

/// Kısa filmin kuralları ve örneği; öteki film kurallarından önce gelir.
const CINEMA: &str = concat!(
    "

This is a short film in three dimensions, and it goes before what the rules say about the look:
- At least four fifths of it happen in one to three Worlds. A Space, a flat drawing or a Graph \
comes in only for the moment that explains the idea, and may also stand in front of a World.
- It has people with a goal, and the camera tells the story: a new shot for nearly every \
sentence, wide, medium and close in turn, at eye height, with a foreground.
- 50cr4735 stays away, and there is no Recap. The last picture is a calm wide shot with the one \
thing worth remembering as a Title.
- The narrator speaks little, in the present tense, and leaves pauses in which one can watch.

A complete short film as an example. Take its craft, not its subject, its places or its order.

```
",
    include_str!("studio/cinema.js"),
    "```
"
);

/// Programdan ne beklendiği. `notes`: aynı cevapta yazılacaksa henüz yoktur.
fn task(kind: Kind, journey: &Journey, notes: Option<&Notes>, share: Share) -> String {
    if let Some(solo) = &journey.solo {
        return solo_task(solo, journey, notes, share);
    }
    let strict = Course::from(journey).material == Material::Strict;
    let language = journey.language.prompt_name();
    match kind {
        Kind::Film => {
            let by_section = "one chapter for each section of the notes, plus an opening and the \
recap";
            let size = if strict && notes.is_none() {
                format!(
                    "18 to 30 seconds for each section of the notes, but at least 80 and at most \
320 in all, told in one call of stage.say for every 7 seconds and in {by_section}"
                )
            } else {
                let (from, to) = notes.map_or((80, 130), |notes| length(journey, notes));
                format!(
                    "{from} to {to} seconds, told in {least} to {most} calls of stage.say and in \
{chapters}",
                    least = from / 7,
                    most = to / 7,
                    chapters = if to > 130 { by_section } else { "6 to 8 chapters" },
                )
            };
            let coverage = if strict {
                "Every section of the notes has its part in the film. Everything in the picture \
and in the narration comes from the notes: no other facts, figures, examples or comparisons."
            } else {
                "The learner reads the notes after the film, so the film does not have to repeat \
them. It makes their core idea obvious, and what it leaves out does not matter."
            };
            format!(
                "Write the film of this lesson: {size}.

- {coverage}
- Everything the learner hears or sees is in {language}: narration, labels, the title, chapter \
names, units.
- Numbers, names and dates agree with the notes. A figure that only illustrates something is \
called an example.
- The narration speaks to the learner directly. It uses their first name at most once and never \
says your own name.

Decide four things before you write: the question that leads the film, the place where it \
happens, the one model or scene that carries the film, and what moves during each sentence. Then work out the positions."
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
    }
}

/// `share`: uzun filmin hangi programı. İlkinden sonrakilere ilk program da (`first`) gösterilir
/// ki film tek elden çıkmış gibi dursun.
#[derive(Clone, Copy)]
pub struct Order<'a> {
    pub share: Share,
    pub first: Option<&'a str>,
    pub graphics: Graphics,
}

/// İlk istek: programın yazılması.
pub fn write(
    kind: Kind,
    profile: &Profile,
    journey: &Journey,
    index: usize,
    notes: &Notes,
    Order { share, first, graphics }: Order,
) -> Request {
    let task = task(kind, journey, Some(notes), share);
    let task =
        format!("{task}{}\n\nReply with the program as `code`.", pictured(graphics, journey));
    let mut prompt = format!(
        "{context}
Lesson notes:
<notes>
{notes}
</notes>",
        context = stage_context(journey, index, ""),
        notes = notes_text(notes),
    );
    match first {
        Some(first) => {
            let _ = write!(prompt, "\n\nProgram 1 of the film:\n<program>\n{first}\n</program>");
        }
        None => {
            let _ = write!(prompt, "\n\n{task}");
        }
    }
    let name = match kind {
        Kind::Film => "film",
        Kind::Game => "play",
    };
    let mut request =
        stage_request(profile, journey, index, name, object(&[("code", text())]), prompt);
    request.parts.insert(0, Part::Text(kind.guide()));
    if first.is_some() {
        // Sohbette buraya kadarı zaten durur; yalnızca yeni görev taşınır.
        request.said = request.parts.len();
        request.parts.push(Part::Text(task));
    }
    request.shared = request.parts.len();
    request
}

/// Kullanıcının kendi sohbetinde film ile oyun dersin geri kalanıyla aynı cevapta istenir:
/// her ayrı istek elle taşınan bir kopyalama daha demektir. `request`: dersin isteği.
pub fn with_lesson(mut request: Request, journey: &Journey, graphics: Graphics) -> Request {
    let guide = format!(
        "{KIT}\n{WORLD}\n{}{}```\n\n{}{}```\n",
        include_str!("studio/film.md"),
        include_str!("studio/film.js"),
        include_str!("studio/play.md"),
        include_str!("studio/game.js"),
    );
    request.parts.insert(0, Part::Text(guide));
    request.parts.push(Part::Text(format!(
        "The stage also gets a film and a game of its own. Both are programs written with the kit \
described at the beginning, and both are about the notes you have just written. `script` and \
`game` are still needed: they take over when a program does not run. Give the programs the same \
care as if each of them were the only thing asked for.

# The program of the film
{film}

# The program of the game
{game}{pictured}",
        pictured = pictured(graphics, journey),
        film = task(Kind::Film, journey, None, Share::WHOLE),
        game = task(Kind::Game, journey, None, Share::WHOLE),
    )));
    request.programs = &[Kind::Film, Kind::Game];
    request
}

/// Tek parçanın sohbetteki isteği: notu ve (isteniyorsa) programı aynı cevapta gelir.
pub fn solo(
    profile: &Profile,
    journey: &Journey,
    material: Vec<Part>,
    (animated, graphics): (bool, Graphics),
) -> Request {
    let mut request = prompts::solo(profile, journey, material, animated);
    let (kind, programs): (_, &'static [Kind]) = match journey.solo.map(|solo| solo.kind) {
        Some(Make::Video) if animated => (Kind::Film, &[Kind::Film]),
        Some(Make::Game) if animated => (Kind::Game, &[Kind::Game]),
        _ => return request,
    };
    let share = Share { number: 0, of: shares(journey, true) };
    request.parts.insert(0, Part::Text(kind.guide()));
    request.parts.push(Part::Text(format!(
        "The same reply also holds a program, written with the kit described at the beginning. It \
is made from the notes you have just written.\n\n{}{}",
        task(kind, journey, None, share),
        pictured(graphics, journey)
    )));
    request.programs = programs;
    request
}

/// Ders cevabında eksik kalan program aynı sohbetten istenir. `request`: `write` isteği.
pub fn still_missing(kind: Kind, mut request: Request) -> Request {
    request.said = request.parts.len();
    let what = match kind {
        Kind::Film => "film",
        Kind::Game => "game",
    };
    request.parts.push(Part::Text(format!(
        "Now write the whole program of the {what}, from its first line to its last. Everything \
said above about the kit and about the {what} applies."
    )));
    request
}

/// Bundan kısa metin program sayılmaz.
pub const LEAST: usize = 200;

pub fn check(program: &mut Program) -> Result<(), String> {
    if program.code.trim().len() < LEAST {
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
3. What is weak: a moment with nothing but words or an emoji in the picture, although the thing \
itself could be drawn and shown at work; a main thing that is made of one or two plain shapes; an \
event without a visible consequence.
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
        if self.code.trim().len() >= LEAST {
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
    use crate::ai::prompts::tests::{alone, journey, walk, with_material};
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

    const ALL: Order = Order { share: Share::WHOLE, first: None, graphics: Graphics::Standard };

    #[test]
    fn a_long_film_is_written_as_several_programs() {
        let long = alone(Make::Video, Amount::High, Style::Lesson);
        let middle = alone(Make::Video, Amount::Medium, Style::Lesson);
        assert_eq!((shares(&long, false), shares(&long, true)), (4, 2));
        assert_eq!((shares(&middle, false), shares(&middle, true)), (2, 1));
        assert_eq!(shares(&journey(), false), 1);

        let mut notes = notes(9);
        for (index, section) in notes.sections.iter_mut().enumerate() {
            section.heading = format!("Konu {index}.");
        }
        let asked: Vec<_> = (0..4)
            .map(|number| {
                let share = Share { number, of: 4 };
                let first = (number > 0).then_some("PROGRAM BIR");
                write(
                    Kind::Film,
                    &Profile::default(),
                    &long,
                    0,
                    &notes,
                    Order { share, first, graphics: Graphics::Simple },
                )
            })
            .collect();
        let tasks: Vec<_> = asked.iter().map(joined).collect();
        // Her bölüm tam bir programdadır.
        for index in 0..9 {
            let name = format!("\"Konu {index}.\"");
            assert_eq!(tasks.iter().filter(|task| task.contains(&name)).count(), 1, "{name}");
        }
        for (number, task) in tasks.iter().enumerate() {
            assert!(task.contains(&format!("only program {} of 4", number + 1)));
            assert!(task.contains("160 to 190 seconds") && task.contains("640 to 760 seconds"));
            assert_eq!(task.contains("opens the film"), number == 0);
            assert_eq!(task.contains("ends the film with the recap"), number == 3);
            assert_eq!(task.contains("PROGRAM BIR"), number > 0);
        }
        // Sohbette yalnızca yeni görev taşınır.
        assert_eq!((asked[0].said, asked[1].said), (0, 2));
        assert!(matches!(&asked[1].parts[2], Part::Text(task) if !task.contains("PROGRAM BIR")));
    }

    #[test]
    fn programs_are_joined_into_one() {
        let one = "```js\ntheme({});\nfunction* film(stage) { a }\n```".to_string();
        let two = "function* film(stage) { b }\n".to_string();
        let code = join(&[one, two]);
        assert!(!code.contains("```") && code.matches("stage.fresh()").count() == 1);
        assert!(code.contains("const $film1 = ((theme) => {\nfunction* film(stage) { b }\n"));
        assert!(code.ends_with("yield* $film1(stage);\n}\n"));
    }

    #[test]
    fn requests_introduce_the_kit_and_keep_to_the_shared_schema_subset() {
        for (kind, name, main) in [
            (Kind::Film, "film", "function* film(stage)"),
            (Kind::Game, "play", "function game(stage)"),
        ] {
            let request = write(kind, &Profile::default(), &journey(), 1, &notes(3), ALL);
            walk(&request.schema, 1);
            assert_eq!((request.name, request.shared), (name, 2));
            let text = joined(&request);
            assert!(text.contains(main) && text.contains("Turkish") && text.contains("# Ders"));
            assert!(text.matches("```").count().is_multiple_of(2), "kod bloklari kapanmali");
        }
        walk(&repair_schema(), 1);
    }

    #[test]
    fn one_request_can_ask_for_the_lesson_and_both_programs() {
        for journey in [journey(), with_material(SourceMode::Strict)] {
            let lesson = crate::ai::prompts::lesson(&Profile::default(), &journey, 1, "", None);
            let request = with_lesson(lesson, &journey, Graphics::Advanced);
            let text = joined(&request);
            assert!(request.programs.len() == 2 && text.starts_with(KIT));
            for part in
                ["function* film(stage)", "function game(stage)", "# The program of the game"]
            {
                assert!(text.contains(part), "{part}");
            }
            assert_eq!(text.matches(KIT).count(), 1);
            let fences = text.lines().filter(|line| line.starts_with("```")).count();
            assert!(fences.is_multiple_of(2), "kod bloklari kapanmali");
        }
        let strict = task(Kind::Film, &with_material(SourceMode::Strict), None, Share::WHOLE);
        assert!(strict.contains("18 to 30 seconds for each section"));
        let first = write(Kind::Game, &Profile::default(), &journey(), 1, &notes(3), ALL);
        let parts = first.parts.len();
        let missing = still_missing(Kind::Game, first);
        assert_eq!((missing.said, missing.parts.len()), (parts, parts + 1));
    }

    #[test]
    fn a_single_piece_follows_the_chosen_size_and_style() {
        let profile = Profile::default();
        let video = alone(Make::Video, Amount::High, Style::Story);
        assert_eq!(length(&video, &notes(3)), (640, 760));
        let brief = alone(Make::Video, Amount::Low, Style::Story);
        let text = joined(&write(Kind::Film, &profile, &brief, 0, &notes(3), ALL));
        assert!(text.contains("30 to 65 seconds") && text.contains("as one story"));
        assert!(!text.contains("reads the notes after the film"));
        let game = alone(Make::Game, Amount::Low, Style::Hard);
        let text = joined(&write(Kind::Game, &profile, &game, 0, &notes(3), ALL));
        assert!(text.contains("3 or 4 rounds") && text.contains("Difficulty: hard"));
        assert!(!text.contains("its quiz"));

        // Sohbette not ile program tek cevapta gelir; PDF için program yoktur.
        let request = solo(&profile, &video, vec![], (true, Graphics::Standard));
        assert_eq!((request.name, request.programs), ("solo", &[Kind::Film][..]));
        walk(&request.schema, 1);
        assert!(joined(&request).contains("function* film(stage)"));
        assert!(!joined(&request).contains("function game(stage)"));
        let plain = solo(&profile, &game, vec![], (false, Graphics::Standard));
        assert!(plain.programs.is_empty() && plain.schema["properties"]["game"].is_object());
        let paper = solo(
            &profile,
            &alone(Make::Pdf, Amount::Low, Style::Notes),
            vec![],
            (true, Graphics::Standard),
        );
        let fields: Vec<_> = paper.schema["properties"].as_object().unwrap().keys().collect();
        assert_eq!(fields, ["notes", "pictures"]);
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
            ALL,
        );
        assert!(joined(&strict).contains("Every section of the notes has its part"));
    }

    #[test]
    fn a_repair_shows_what_went_wrong_and_repeats_the_first_request() {
        let first = || write(Kind::Film, &Profile::default(), &journey(), 1, &notes(3), ALL);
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
