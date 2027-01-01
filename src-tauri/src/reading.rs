//! Türkçe metnin okunuşu: seslendirilecek yazıyı modelin harflerine çevirir.
//!
//! Sayıyı, tarihi ve parayı Okur'un kendi metin bölümü okur. O bölüm formül işaretlerini, büyük
//! harfle vurgulanan sözcükleri ve yabancı adları bilmez; bunlar burada söylendiği gibi yazılır.

use std::collections::HashMap;

use okur_frontend::{Frontend, alphabet};
use regex::{Captures, Regex};

/// Sırayla uygulanan kurallar: aranan ve yerine yazılan. Formül kuralları (`FORMULAS`) üst ve alt
/// yazılar söze çevrildikten sonra çalışır.
const RULES: &[(&str, &str)] = &[
    (r"[\u{a0}\u{2007}\u{2009}\u{202f}]", " "),
    (r"[’‘ʼ´`]", "'"),
    (r"[“”„«»]", "\""),
    // Kısaltmalar
    (r"\bM\.\s?Ö\.|\bMÖ\b", "milattan önce"),
    (r"\bM\.\s?S\.|\bMS(\s\d)", "milattan sonra$1"),
    (r"\byy\.", "yüzyıl"),
    (r"\b[Öö]rn?\.", "örneğin"),
    (r"\b[Bb]kz\.", "bakınız"),
    (r"\bvs\.", "vesaire"),
    (r"\bT\.\s?C\.", "TC"),
    (r"\bs\.\s?(\d)", "sayfa $1"),
    (r"\b([Ss]aat \d{1,2})\.(\d\d)\b", "$1:$2"),
    (r"\b7/24\b", "yedi yirmi dört"),
    // Programlama
    (r"\bC#", "si şarp "),
    (r"\bC\+\+", "si plas plas "),
    (r"\.NET\b", " dot net"),
    (r"(\w)\.js\b", "$1 cey es"),
    (r"</?(\w+)>", " $1 "),
    (r"<=", "≤"),
    (r">=", "≥"),
    (r"!=", "≠"),
    (r"[=-]+>|[⇒⟶➜➔]", "→"),
    (r"==+", "="),
    // Sayılar
    (r"(\d+(?:[.,]\d+)*)\s?%($|\D)", "%$1$2"),
    (r"‰\s?", "binde "),
    (r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b", "$1.$2.$3"),
    (r"\b(\d{3,4})\s?[-–]\s?(\d{3,4})\b", "$1 ile $2"),
    (r"\b(\p{Lu}{2,})-(\d)", "$1 $2"),
    (r"\s?°\s?C?'(\p{Ll})", " derece$1"),
    (r"\s?°\s?F\b", " derece fahrenhayt"),
    (r"\s?°(?:\s?C\b)?", " derece"),
    (r"\bm/sn?²", "metre bölü saniye kare"),
    (r"\bmm([²³])", "milimetre$1"),
    (r"\bcm([²³])", "santimetre$1"),
    (r"\bdm([²³])", "desimetre$1"),
    (r"\bkm([²³])", "kilometre$1"),
    (r"\bm([²³])", "metre$1"),
    (r"metre²", "metrekare"),
    (r"metre³", "metreküp"),
];
const FORMULAS: &[(&str, &str)] = &[
    (r"\^2\b|²", " kare "),
    (r"\^3\b|³", " küp "),
    (r"\^\(?([-\w]+)\)?", " üssü $1 "),
    (r"(\d|\)|\bkare |\bküp |\b\p{L})\s?[-−–]\s(\d|\(|√|\p{L}\b)", "$1 eksi $2"),
    (r"(\d|\)|\b\p{L})\s?\*\s?(\d|\(|\p{L}\b)", "$1 çarpı $2"),
    (r"\b(\p{L})\s?/\s?(\p{L}|\d+)\b", "$1 bölü $2"),
    (r"(\p{L})\(", "$1 ("),
    (r"\s[-–—]+\s|[—•]", ", "),
];

/// Tek işaretlerin okunuşu.
const SIGNS: &str = "= eşittir|≈ yaklaşık|≠ eşit değildir|≤ küçük eşittir|≥ büyük eşittir|< küçüktür|\
    > büyüktür|× çarpı|· çarpı|⋅ çarpı|÷ bölü|√ karekök|∛ küp kök|± artı eksi|− eksi|∞ sonsuz|\
    ∑ toplam|∫ integral|∈ elemanıdır|∪ birleşim|∩ kesişim|∅ boş küme|∆ delta|Δ delta|Σ sigma|\
    Ω om|α alfa|β beta|γ gama|δ delta|ε epsilon|η eta|θ teta|λ lamda|μ mü|µ mikro|π pi|ρ ro|\
    σ sigma|τ to|φ fi|ω omega|½ yarım|¼ çeyrek|¾ dörtte üç|⅓ üçte bir|⅔ üçte iki|→ ,";

/// Sayıdan sonra gelen birimler. Okur'un tanıdıkları (kg, km, cm, dk...) burada yoktur.
const UNITS: &str = "V volt|mV milivolt|kV kilovolt|A amper|mA miliamper|W vat|kW kilovat|\
    MW megavat|kWh kilovat saat|Ω om|kΩ kiloom|Hz hertz|kHz kilohertz|MHz megahertz|\
    GHz gigahertz|N nivton|J jul|kJ kilojul|Pa paskal|kPa kilopaskal|K kelvin|KB kilobayt|\
    kB kilobayt|MB megabayt|GB gigabayt|TB terabayt|ms milisaniye|nm nanometre|µm mikrometre|\
    kcal kilokalori";

/// Yazıldığı gibi okunmayan adlar ve tek başına duran birimler.
const WORDS: &str = "kg kilogram|cm santimetre|km kilometre|mm milimetre|ml mililitre|\
    dk dakika|sn saniye|\
    python paytın|javascript cavaskript|java cava|typescript taypskript|script skript|\
    web veb|website vebsayt|windows vindovs|linux linuks|google gugıl|github githab|\
    excel eksel|word vörd|powerpoint pauırpoynt|online onlayn|offline oflayn|\
    software softveyr|hardware hardveyr|feedback fidbek|wifi vayfay|wi-fi vayfay|\
    bluetooth blutut|email imeyl|e-mail imeyl|framework freymvörk|class klas|array erey|\
    loop lup|while vayl|true tru|false fols|float flot|boolean bulyın|output autput|\
    update apdeyt|server sörvır|cloud klaud|chat çet|chatgpt çet ci pi ti|claude klod|\
    gemini cemini|youtube yutub|facebook feysbuk|twitter tivitır|whatsapp vatsap|apple epıl|\
    microsoft maykrosoft|iphone ayfon|covid kovid|quiz kuiz|newton nivton|einstein aynştayn|\
    joule jul|watt vat|ohm om|coulomb kulon|faraday faradey|maxwell maksvel|darwin darvin|\
    freud froyd|jung yung|piaget piyaje|vygotsky vigotski|skinner skinır|maslow maslov|\
    shakespeare şekspir|goethe göte|nietzsche niçe|descartes dekart|rousseau russo|\
    voltaire volter|leibniz laybniz|euler oylır|gauss gaus|fourier furye|bayes beyz|\
    turing türing|feynman faynmın|bohr bor|schrödinger şrödinger|heisenberg hayzınberg|\
    curie küri|pasteur pastör|ebbinghaus ebinghaus|copernicus kopernik|washington vaşington|\
    churchill çörçil|roosevelt ruzvelt|bach bah|chopin şopen|gogh gog|vinci vinçi|\
    michelangelo mikelancelo|louis lui|charles çarls|james ceyms|john con|george corc|\
    william vilyım|michael maykıl";

/// Harf harf söylenen ya da başka türlü okunan kısaltmalar.
const CAPITALS: &str = "API ey pi ay|IP ay pi|AI ey ay|SQL es kü el|JSON ceyson|ABD a be de|\
    USB u se be|ODTÜ o de te ü|İTÜ i te ü|IMF ay em ef|IDE ay di i|AIDS eyds|CERN sern|EKG e ka ge|\
    SEO se o|SGK se ge ka|TDK te de ka|OECD o e ce de";

/// Büyük yazılınca kısaltma sanılabilecek kısa sözcükler.
const SMALL: &str = " ve bu şu ne de da ki mi mı mu mü su ay ev el en az on iç üç iş ya at ok ön o \
    alt üst ilk art arz ırk ";

/// Tek harfli Roma rakamının sıra sayısı olduğunu gösteren adlar.
const REIGNS: &str = "Dünya|Murat|Murad|Ahmet|Ahmed|Mehmet|Mehmed|Mustafa|Osman|Selim|Süleyman|\
    Bayezid|Beyazıt|Mahmut|Mahmud|Abdül\\w+|Charles|Louis|Henry|George|Petro|Nikola|Elizabeth|\
    Napolyon|Haçlı|Meşrutiyet|Viyana|İnönü|Kosova|Balkan|[Yy]üzyıl|[Bb]ölüm";

const VOWELS: &str = "aeıioöuüâîû";

pub struct Reading {
    frontend: Frontend,
    rules: Vec<(Regex, &'static str)>,
    formulas: Vec<(Regex, &'static str)>,
    signs: HashMap<&'static str, &'static str>,
    units: HashMap<&'static str, &'static str>,
    words: HashMap<&'static str, &'static str>,
    capitals: HashMap<&'static str, &'static str>,
    unit: Regex,
    power: Regex,
    fraction: Regex,
    slash: Regex,
    decimal: Regex,
    roman: Regex,
    capital: Regex,
}

fn table(list: &'static str) -> HashMap<&'static str, &'static str> {
    list.split('|').filter_map(|entry| entry.split_once(' ')).collect()
}

fn regex(pattern: &str) -> Regex {
    Regex::new(pattern).expect("kural derlenmeli")
}

impl Reading {
    pub fn new() -> Self {
        let units = table(UNITS);
        let mut names: Vec<&str> = units.keys().copied().collect();
        names.sort_by_key(|name| std::cmp::Reverse(name.len()));
        Self {
            frontend: Frontend::new(),
            rules: RULES.iter().map(|&(from, to)| (regex(from), to)).collect(),
            formulas: FORMULAS.iter().map(|&(from, to)| (regex(from), to)).collect(),
            signs: table(SIGNS),
            words: table(WORDS),
            capitals: table(CAPITALS),
            unit: regex(&format!(r"(\d)\s?({})($|[^\w/])", names.join("|"))),
            power: regex(r"([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+)|([₀₁₂₃₄₅₆₇₈₉]+)"),
            fraction: regex(r"(\d+)/(\d+)"),
            slash: regex(r"(\bk?m/(?:sa|sn|dk|h|s)\b)|(\p{L}+)/(\p{L}+)"),
            decimal: regex(r"(\d+),([1-9]\d{1,2})\b(\s?(?:TL|₺|€|\$|£|lira|dolar|avro|\w+/\w+))?"),
            roman: regex(&format!(
                r"\b(?:([IVX]{{2,}})\.(\s+\p{{L}})|([IVX])\.(\s+(?:{REIGNS})\b))"
            )),
            capital: regex(r"\b[A-ZÇĞİÖŞÜÂÎÛ]{2,}\b"),
            units,
        }
    }

    /// Metni, modelin alfabesindeki harflerle söylendiği gibi yazar.
    pub fn letters(&self, text: &str) -> String {
        let spoken = self.frontend.letters(&self.spell(text));
        // Okur tanımadığı eki "kesme" diye okur: "1990'lar" yerine "doksan kesme lar".
        let spoken = match text.to_lowercase().contains("kesme") {
            true => spoken,
            false => spoken.replace(" kesme ", ""),
        };
        let words: Vec<String> = spoken.split(' ').map(|word| self.word(word)).collect();
        [".", ",", ";", ":", "?", "!"]
            .iter()
            .fold(words.join(" "), |text, mark| text.replace(&format!(" {mark}"), mark))
    }

    /// İşaretleri, birimleri ve kısaltmaları söze çevirir; sayılar rakam olarak kalır.
    fn spell(&self, text: &str) -> String {
        let mut text = self.roman.replace_all(text, |c: &Captures| {
            let (number, rest) = (c.get(1).or(c.get(3)), c.get(2).or(c.get(4)));
            let (number, rest) =
                (number.map_or("", |m| m.as_str()), rest.map_or("", |m| m.as_str()));
            match arabic(number) {
                Some(value) => format!("{value}.{rest}"),
                None => c[0].to_string(),
            }
        });
        let mut apply = |from: &Regex, to: &dyn Fn(&Captures) -> String| {
            text = from.replace_all(&text, to).into_owned().into();
        };
        for (from, to) in &self.rules {
            apply(from, &|c| expand(c, to));
        }
        apply(&self.unit, &|c| format!("{} {}{}", &c[1], self.units[&c[2]], &c[3]));
        apply(&self.power, &|c| match (c.get(1), c.get(2)) {
            (Some(up), _) if up.as_str() == "²" => " kare ".into(),
            (Some(up), _) if up.as_str() == "³" => " küp ".into(),
            (Some(up), _) => format!(" üssü {} ", plain(up.as_str())),
            (_, low) => format!(" {} ", plain(low.map_or("", |m| m.as_str()))),
        });
        for (from, to) in &self.formulas {
            apply(from, &|c| expand(c, to));
        }
        apply(&self.fraction, &|c| format!("{} bölü {}", &c[1], &c[2]));
        apply(&self.slash, &|c| match c.get(1) {
            // "90 km/sa" olduğu gibi kalır, Okur "saatte doksan kilometre" diye okur.
            Some(_) => c[0].to_string(),
            None => format!("{} {}", &c[2], &c[3]),
        });
        apply(&self.decimal, &|c| match c.get(3) {
            Some(_) => c[0].to_string(),
            None => format!("{} virgül {}", &c[1], &c[2]),
        });
        apply(&self.capital, &|c| self.capital(&c[0]));
        text.chars().map(|c| self.sign(c)).collect()
    }

    fn sign(&self, c: char) -> String {
        if let Some(word) = self.signs.get(c.encode_utf8(&mut [0; 4]) as &str) {
            return if *word == "," { ", ".into() } else { format!(" {word} ") };
        }
        let known = c.is_whitespace()
            || c.is_ascii_alphanumeric()
            || "!\"%&'(),-./:;?+$€₺£@…".contains(c)
            || (c.is_alphabetic() && !alphabet::to_alphabet(&c.to_string()).is_empty());
        // Tanınmayan işaret okunmaz; Okur onun Unicode numarasını söylerdi.
        if known { c.to_string() } else { " ".into() }
    }

    /// Büyük yazılmış sözcük vurgu mu, harf harf okunan kısaltma mı?
    fn capital(&self, word: &str) -> String {
        if let Some(spoken) = self.capitals.get(word) {
            return (*spoken).into();
        }
        if let Some(value) = arabic(word) {
            return value.to_string();
        }
        let small = alphabet::turkish_lower(word);
        if SMALL.contains(&format!(" {small} ")) || pronounceable(&small) {
            small
        } else {
            word.into()
        }
    }

    /// Tek kalan ünsüzü adıyla, yabancı adı okunuşuyla yazar.
    fn word(&self, word: &str) -> String {
        let mut out = String::with_capacity(word.len());
        let mut rest = word;
        while !rest.is_empty() {
            let end = match rest.find(|c: char| !c.is_alphanumeric() && c != '-') {
                Some(0) => rest.chars().next().map_or(0, char::len_utf8),
                end => end.unwrap_or(rest.len()),
            };
            let (run, next) = rest.split_at(end);
            // Kesmeden sonrası ektir: "x'in", "Newton'un".
            let suffix = out.ends_with('\'');
            match self.words.get(run) {
                Some(spoken) if !suffix => out.push_str(spoken),
                _ if !suffix => out.push_str(&spelled(run)),
                _ => out.push_str(run),
            }
            rest = next;
        }
        out
    }
}

fn expand(c: &Captures, to: &str) -> String {
    let mut out = String::new();
    c.expand(to, &mut out);
    out
}

/// Üst ve alt yazılı rakamları düz yazar.
fn plain(small: &str) -> String {
    let digits = ["⁰¹²³⁴⁵⁶⁷⁸⁹", "₀₁₂₃₄₅₆₇₈₉"];
    small
        .chars()
        .map(|c| match c {
            '⁻' => "eksi ".into(),
            'ⁿ' => "n".into(),
            '⁺' => "artı ".into(),
            _ => digits
                .iter()
                .find_map(|list| list.chars().position(|d| d == c))
                .map_or(String::new(), |digit| digit.to_string()),
        })
        .collect()
}

/// Roma rakamı (en çok XXXIX); değilse None.
fn arabic(roman: &str) -> Option<u32> {
    let tens = roman.len() - roman.trim_start_matches('X').len();
    let ones = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
    let value = ones.iter().position(|one| *one == &roman[tens..])? as u32;
    (tens < 4 && !roman.is_empty()).then_some(tens as u32 * 10 + value)
}

/// Kısaltma değil, sözcük gibi mi okunur? Ünlü ve ünsüzlerin dizilişine bakar.
fn pronounceable(small: &str) -> bool {
    let shape: String = small.chars().map(|c| if VOWELS.contains(c) { 'v' } else { 'c' }).collect();
    let liquid = |at: usize| small.chars().nth(at).is_some_and(|c| "rl".contains(c));
    match shape.len() {
        0..=2 => false,
        3 => matches!(shape.as_str(), "cvc" | "vcv"),
        _ => {
            shape.contains('v')
                && !shape.contains("cccc")
                && (!shape.starts_with("cc") || liquid(1))
                && shape.find("ccc").is_none_or(|at| liquid(at + 2))
        }
    }
}

/// Ünlüsü olmayan kısa harf dizisi harf harf söylenir: "mc" yerine "me ce".
fn spelled(run: &str) -> String {
    let count = run.chars().count();
    if count > 4 || !run.chars().all(|c| c.is_alphabetic() && !VOWELS.contains(c)) {
        return run.into();
    }
    let letters: Vec<&str> = run.split("").filter(|c| !c.is_empty()).map(name).collect();
    letters.join(" ")
}

/// Harfin adı; birden çok harf ya da ünlü olduğu gibi kalır.
fn name(run: &str) -> &str {
    match run {
        "b" => "be",
        "c" => "ce",
        "ç" => "çe",
        "d" => "de",
        "f" => "fe",
        "g" => "ge",
        "ğ" => "yumuşak ge",
        "h" => "he",
        "j" => "je",
        "k" => "ka",
        "l" => "le",
        "m" => "me",
        "n" => "ne",
        "p" => "pe",
        "q" => "kü",
        "r" => "re",
        "s" => "se",
        "ş" => "şe",
        "t" => "te",
        "v" => "ve",
        "w" => "çift ve",
        "x" => "iks",
        "y" => "ye",
        "z" => "ze",
        _ => run,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notation_is_written_as_it_is_said() {
        let reading = Reading::new();
        let cases = [
            (
                "9 bölü 450, 0,02 amper eder.",
                "dokuz bölü dört yüz elli, sıfır virgül sıfır iki amper eder.",
            ),
            (
                "Akım 0,5 A, gerilim 12 V, direnç 24 Ω.",
                "akım sıfır virgül beş amper, gerilim on iki volt, direnç yirmi dört om.",
            ),
            ("V = I × R", "ve eşittir ı çarpı re"),
            (
                "E = mc² ve a² + b² = c².",
                "e eşittir me ce kare ve a kare artı be kare eşittir ce kare.",
            ),
            ("x₁ = 3, x₂ = -2", "iks bir eşittir üç, iks iki eşittir eksi iki"),
            ("f(x) = x² - 4x + 3", "fe (iks) eşittir iks kare eksi dört iks artı üç"),
            ("H₂O ve CO₂", "he iki o ve ce o iki"),
            ("10⁶ ve 10⁻³, xⁿ", "on üssü altı ve on üssü eksi üç, iks üssü ne"),
            ("1/2 + 1/4 = 3/4", "bir bölü iki artı bir bölü dört eşittir üç bölü dört"),
            ("√16 = 4, π ≈ 3,14", "karekök on altı eşittir dört, pi yaklaşık üç virgül on dört"),
            ("5 > 3; a ≠ b", "beş büyüktür üç; a eşit değildir be"),
            ("Su 100 °C'de kaynar.", "su yüz derecede kaynar."),
            (
                "Hız 90 km/sa, ivme 9,8 m/s².",
                "hız saatte doksan kilometre, ivme dokuz virgül sekiz metre bölü saniye kare.",
            ),
            (
                "Alan 20 cm², hacim 10 cm³, 5 m².",
                "alan yirmi santimetrekare, hacim on santimetreküp, beş metrekare.",
            ),
            ("42% ve %56", "yüzde kırk iki ve yüzde elli altı"),
        ];
        for (text, said) in cases {
            assert_eq!(reading.letters(text), said, "{text}");
        }
    }

    #[test]
    fn capitals_names_and_abbreviations_are_read_naturally() {
        let reading = Reading::new();
        let cases = [
            ("ÇOK ÖNEMLİ bir nokta, NASA ve DNA.", "çok önemli bir nokta, nasa ve de ne a."),
            ("BU KONU, ABD, TV, TBMM", "bu konu, a be de, te ve, te be me me"),
            (
                "M.Ö. 3000, 19. yy. başı, II. Mehmet, IV. Murat",
                "milattan önce üç bin, on dokuzuncu yüzyıl başı, ikinci mehmet, dördüncü murat",
            ),
            (
                "I. Dünya Savaşı 1914-1918 arasındadır.",
                "birinci dünya savaşı bin dokuz yüz on dört ile bin dokuz yüz on sekiz arasındadır.",
            ),
            (
                "1990'lar, 7'şer, 85.000.000'dur.",
                "bin dokuz yüz doksanlar, yedişer, seksen beş milyondur.",
            ),
            (
                "Python'da ve JavaScript ile, C# ve C++.",
                "paytın'da ve cavaskript ile, si şarp ve si plas plas.",
            ),
            ("Newton'un yasası, x'in değeri", "nivton'un yasası, iks'in değeri"),
            ("Ankara – İstanbul arası, 3-4 gün", "ankara, istanbul arası, üç ila dört gün"),
            ("**Kalın** ve 🙂 işaret", "kalın ve işaret"),
            (
                "ve/veya, a/b, 7/24, 24 saat/gün",
                "ve veya, a bölü be, yedi yirmi dört, yirmi dört saat gün",
            ),
            (
                "29 Ekim 1923'te ilan edildi.",
                "yirmi dokuz ekim bin dokuz yüz yirmi üçte ilan edildi.",
            ),
            ("Kesme işareti 1990'dan sonra.", "kesme işareti bin dokuz yüz doksandan sonra."),
            ("", ""),
        ];
        for (text, said) in cases {
            assert_eq!(reading.letters(text), said, "{text}");
        }
    }
}
