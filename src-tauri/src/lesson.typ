// Ders notu şablonu. Veriler lesson.json'dan gelir (bkz. pdf.rs). Aynı belge iki kez
// dizilir: açık zeminli hali yazdırılabilir PDF olur, koyu hali uygulamada okunur.
#let d = json("lesson.json")
#let l = d.labels
#let dark = d.dark

#let cyan = rgb("#00f0ff")
#let teal = rgb("#00d2b4")
#let night = rgb("#0b1929")
#let snow = rgb("#e8f6fa")
#let (paper, panel, well, ink, faint, edge, accent, second) = if dark {
  (rgb("#0a1322"), rgb("#101f34"), rgb("#050c17"), rgb("#dcebf2"), rgb("#8aa1b5"), rgb("#234a5d"), rgb("#2ee6ee"), rgb("#b490ff"))
} else {
  (white, rgb("#edf6f8"), rgb("#f2f6f8"), rgb("#0e1b2a"), rgb("#576b7c"), rgb("#b7d2da"), rgb("#00788a"), rgb("#6746bd"))
}

#let side = 23mm
#let gutter = 26mm
#let band = 64mm

#set document(title: d.title, author: "Path of 50cr4735")
#let zh = d.lang == "zh"
#let cjk = ("Microsoft YaHei", "Noto Sans CJK SC")
#let latin = ("Segoe UI", "Noto Sans", "Roboto", "Libertinus Serif")
#let mono = ("DejaVu Sans Mono", ..cjk, ..latin)
#set text(
  // Çincede noktalama işaretleri Çince yazı tipinden gelmeli.
  font: if zh { (..latin.map(name => (name: name, covers: "latin-in-cjk")), ..cjk) } else { (..latin, ..cjk) },
  lang: d.lang,
  size: 10.5pt,
  fill: ink,
)
#set par(justify: false, leading: 0.74em, spacing: 1.15em)

#let bead(paint) = box(baseline: -0.22em, rotate(45deg, square(size: 0.34em, fill: paint)))
#set list(marker: bead(accent), spacing: 0.8em, indent: 0pt, body-indent: 0.7em)
#set enum(spacing: 0.8em, numbering: n => text(font: mono, size: 0.88em, fill: accent, weight: "bold")[#n.])

// Sayfanın iki üst köşesindeki çerçeve imi.
#let corner = curve(
  stroke: 1pt + accent,
  curve.move((0mm, 6mm)),
  curve.line((0mm, 0mm)),
  curve.line((6mm, 0mm)),
)

#set page(
  paper: "a4",
  fill: if dark { paper } else { none },
  margin: (x: side, top: 22mm, bottom: 24mm),
  background: context if counter(page).get().first() > 1 {
    place(top + left, dx: 11mm, dy: 11mm, corner)
    place(top + right, dx: -11mm, dy: 11mm, scale(x: -100%, corner))
  },
  footer: context {
    set text(size: 8.5pt, fill: faint)
    line(length: 100%, stroke: 0.6pt + edge)
    v(-0.4em)
    grid(
      columns: (1fr, auto, 1fr),
      align: (left + horizon, center + horizon, right + horizon),
      [Path of 50cr4735],
      text(font: mono, size: 9pt, fill: accent, weight: "bold", counter(page).display("01")),
      d.course,
    )
  },
)

// ---- Metin parçaları ----

// `night`: koyu levhanın üstündeki metin.
#let run(r, night: false) = {
  if r.c {
    let (ground, shade) = if night or dark { (rgb("#050c17"), rgb("#8ff6f8")) } else { (rgb("#e3eff3"), rgb("#0b5563")) }
    box(fill: ground, radius: 2pt, inset: (x: 3pt), outset: (y: 2.5pt), text(fill: shade, raw(r.t)))
  } else {
    let body = r.t.split("\n").map(line => [#line]).join(linebreak())
    if r.b { body = strong(body) }
    // Çince yazı tiplerinde eğik yazı yoktur; vurgu renkle verilir.
    if r.i { body = if zh { text(fill: if night { cyan } else { accent }, body) } else { emph(body) } }
    body
  }
}
#let inline(runs, night: false) = runs.map(r => run(r, night: night)).join()

#let blocks(items) = for b in items {
  if b.type == "par" {
    par(inline(b.runs))
  } else if b.type == "list" {
    let entries = b.items.map(item => inline(item))
    if b.ordered { enum(..entries) } else { list(..entries) }
  } else {
    // Kısa kod sayfa sonunda bölünmez.
    block(
      width: 100%,
      fill: well,
      stroke: 0.6pt + edge,
      radius: 3pt,
      inset: (x: 10pt, y: 9pt),
      breakable: b.text.split("\n").len() > 24,
      text(size: 9.2pt, raw(b.text, lang: b.lang, block: true, theme: if dark { "code.tmTheme" } else { auto })),
    )
  }
}

// Bir A4 sayfasında yaklaşık kaç satır tutar?
#let lines(items) = items.map(b => {
  if b.type == "par" { calc.ceil(b.runs.map(r => r.t.clusters().len()).sum(default: 0) / 80) + 1 }
  else if b.type == "list" { b.items.len() * 1.5 }
  else { b.text.split("\n").len() + 2 }
}).sum(default: 0)

// Sol sütunda etiket, sağ sütunda metin.
#let row(label, body) = grid(
  columns: (gutter, 1fr),
  align: (left + top, left + top),
  label,
  body,
)
#let tag(body, paint) = pad(right: 3mm, {
  set par(leading: 0.5em)
  text(font: mono, size: 8.4pt, fill: paint, weight: "bold", body)
})

// Sol kenarı ışıklı levha.
#let plate(paint, body, breakable: false) = block(
  width: 100%,
  fill: panel,
  stroke: (left: 2.5pt + paint),
  inset: (left: 12pt, right: 11pt, y: 10pt),
  breakable: breakable,
  body,
)

// ---- Kapak bandı ----

// Metni verilen yüksekliğe sığan en büyük boyda yazar.
#let fitted(body, width, height, sizes) = context {
  let fits(size) = measure(block(width: width, text(size: size, body))).height <= height
  let size = sizes.find(fits)
  text(size: if size == none { sizes.last() } else { size }, body)
}

#place(top + left, dx: -side, dy: -22mm, block(width: 210mm, height: band, clip: true, {
  place(image("cover.jpg", width: 210mm, height: band, fit: "cover"))
  place(left + horizon, dx: side, block(width: 108mm, {
    set text(fill: snow)
    set par(leading: 0.5em, spacing: 0.9em)
    box(fill: gradient.linear(cyan, teal), inset: (x: 7pt, y: 4.5pt), text(font: mono, size: 8.6pt, weight: "bold", fill: rgb("#041216"), d.stage))
    v(4.5mm, weak: true)
    fitted(strong(d.title), 108mm, 25mm, (27pt, 24pt, 21pt, 18pt, 15pt, 13pt))
    if d.unit != "" {
      v(5mm, weak: true)
      text(size: 10pt, fill: rgb("#9fc0cd"), d.unit)
    }
  }))
  place(bottom, rect(width: 100%, height: 1mm, fill: gradient.linear(cyan, teal, rgb("#0b5363"))))
}))
#v(band - 22mm + 8mm)

#text(size: 13pt, fill: if dark { rgb("#f2fbfd") } else { ink }, par(leading: 0.66em, inline(d.lead)))
#v(3mm)

#if d.objectives.len() > 0 {
  row(tag(l.objectives, faint), list(..d.objectives.map(o => [#o])))
  v(4mm)
}

// ---- Bölümler ----

#for (i, s) in d.sections.enumerate() {
  block(breakable: false, sticky: true, above: 8mm, below: 4mm, row(
    text(font: mono, size: 19pt, fill: accent, weight: "bold", top-edge: "cap-height", if i < 9 { "0" } + str(i + 1)),
    {
      set par(leading: 0.5em)
      text(size: 16pt, weight: "bold", top-edge: "cap-height", s.heading)
    },
  ))
  pad(left: gutter, blocks(s.body))
  if s.example.len() > 0 {
    v(1mm)
    let long = lines(s.example) > 20
    block(breakable: long, grid(
      columns: (gutter, 1fr),
      pad(top: 10pt, tag(l.example, accent)),
      plate(accent, blocks(s.example), breakable: long),
    ))
  }
  if s.tip.len() > 0 {
    v(1mm)
    block(breakable: false, grid(
      columns: (gutter, 1fr),
      pad(top: 10pt, tag(l.tip, second)),
      plate(second, blocks(s.tip)),
    ))
  }
}

// ---- Özet, sözlük, alıştırma ----

#if d.recap.len() > 0 {
  v(7mm)
  pad(x: -6mm, block(width: 100%, fill: if dark { panel } else { night }, stroke: if dark { 0.8pt + accent }, inset: (x: 6mm, y: 6mm), breakable: false, {
    set text(fill: snow)
    set list(marker: bead(cyan), spacing: 0.9em)
    grid(
      columns: (gutter, 1fr),
      tag(l.recap, cyan),
      list(..d.recap.map(item => inline(item, night: true))),
    )
  }))
}

#if d.glossary.len() > 0 {
  v(8mm)
  row(tag(l.glossary, faint), for g in d.glossary {
    par(hanging-indent: 1em)[#text(fill: accent, strong(g.term))#h(0.5em)#text(fill: faint)[—]#h(0.5em)#inline(g.meaning)]
  })
}

#if d.practice.len() > 0 {
  v(8mm)
  block(breakable: d.practice.len() > 4, row(tag(l.practice, faint), for (i, p) in d.practice.enumerate() {
    block(breakable: false, below: 6mm, {
      grid(columns: (1.9em, 1fr), text(font: mono, size: 0.92em, fill: accent, weight: "bold")[#(i + 1).], inline(p))
      for _ in range(3) {
        v(7mm)
        line(length: 100%, stroke: (paint: faint.transparentize(40%), thickness: 0.5pt, dash: "dotted"))
      }
    })
  }))
}

// Cevaplar ayrı sayfadadır: önce bakmadan çözülebilsin.
#if d.answers.len() > 0 {
  pagebreak()
  row(tag(l.answers, faint), for (i, a) in d.answers.enumerate() {
    block(breakable: false, below: 4.5mm, grid(
      columns: (1.9em, 1fr),
      text(font: mono, size: 0.92em, fill: accent, weight: "bold")[#(i + 1).],
      inline(a),
    ))
  })
}
