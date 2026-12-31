// Ders notu şablonu. Veriler lesson.json'dan gelir (bkz. pdf.rs).
#let d = json("lesson.json")
#let l = d.labels

#let ink = rgb("#1b1512")
#let bone = rgb("#f2e6cf")
#let clay = rgb("#b8481f")
#let amphora = rgb("#e0743f")
#let gold = rgb("#8f6512")
#let sea = rgb("#1f6672")
#let cream = rgb("#f9f1e0")
#let faint = rgb("#85766a")

#let side = 23mm
#let gutter = 25mm

#set document(title: d.title, author: "Path of 50cr4735")
#let zh = d.lang == "zh"
#let latin = "Libertinus Serif"
#let cjk = ("Microsoft YaHei", "Noto Sans CJK SC")
#set text(
  // Çincede noktalama işaretleri Çince yazı tipinden gelmeli.
  font: if zh { ((name: latin, covers: "latin-in-cjk"), ..cjk) } else { (latin, ..cjk, "Segoe UI") },
  lang: d.lang,
  size: 11pt,
  fill: ink,
)
#set par(justify: not zh, leading: 0.72em, spacing: 1.05em)
#set list(marker: text(fill: clay)[•], spacing: 0.7em, indent: 0pt)
#set enum(spacing: 0.7em)

// Meander (Yunan anahtarı) şeridi: n tekrar, birim kenarı u.
#let meander(u, n, paint, thickness) = {
  let unit = ((0, 0), (4, 0), (4, 3), (2, 3), (2, 2), (3, 2), (3, 1), (1, 1), (1, 4), (5, 4))
  let points = range(n).map(i => unit.map(p => ((i * 5 + p.at(0)) * u, p.at(1) * u))).flatten()
  curve(
    stroke: (paint: paint, thickness: thickness, cap: "square", join: "miter"),
    curve.move((0pt, 4 * u)),
    ..range(int(points.len() / 2)).map(i => curve.line((points.at(2 * i), points.at(2 * i + 1)))),
  )
}

#set page(
  paper: "a4",
  margin: (x: side, top: 22mm, bottom: 24mm),
  footer: context {
    set text(size: 8.5pt, fill: faint)
    grid(
      columns: (1fr, auto, 1fr),
      align: (left + horizon, center + horizon, right + horizon),
      [Path of 50cr4735],
      grid(
        columns: 3,
        column-gutter: 3mm,
        align: horizon,
        meander(0.45mm, 3, clay, 0.6pt),
        text(fill: ink, size: 10pt, counter(page).display()),
        scale(x: -100%, meander(0.45mm, 3, clay, 0.6pt)),
      ),
      d.course,
    )
  },
)

// ---- Metin parçaları ----

// `dark`: koyu zemin üstündeki metin.
#let run(r, dark: false) = {
  if r.c {
    let shade = if dark { rgb("#3b2f28") } else { cream }
    box(fill: shade, inset: (x: 2.5pt), outset: (y: 2.5pt), text(fill: if dark { rgb("#f2b544") } else { ink }, raw(r.t)))
  } else {
    let body = r.t.split("\n").map(line => [#line]).join(linebreak())
    if r.b { body = strong(body) }
    // Çince yazı tiplerinde eğik yazı yoktur; vurgu renkle verilir.
    if r.i { body = if zh { text(fill: clay, body) } else { emph(body) } }
    body
  }
}
#let inline(runs, dark: false) = runs.map(r => run(r, dark: dark)).join()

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
      fill: cream,
      inset: (x: 9pt, y: 8pt),
      breakable: b.text.split("\n").len() > 24,
      text(size: 9.5pt, raw(b.text, lang: b.lang, block: true)),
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
  set par(justify: false, leading: 0.45em)
  text(size: 9.5pt, fill: paint, weight: "bold", body)
})

// ---- Kapak bandı ----

#v(-22mm)
#pad(x: -side, block(
  width: 100%,
  fill: ink,
  inset: (x: side, top: 15mm, bottom: 9mm),
)[
  #set par(justify: false)
  #text(size: 10pt, fill: amphora, weight: "bold")[#d.stage #h(0.6em) #text(fill: bone.transparentize(30%), weight: "regular", d.unit)]
  #v(1mm)
  #text(size: 27pt, fill: bone, weight: "bold", par(leading: 0.42em, d.title))
])
#v(-1.2em)
#pad(x: -side, block(width: 100%, fill: ink, clip: true, height: 7.4mm, {
  place(dx: 0.6mm, dy: 0mm, meander(1.2mm, 36, amphora, 1.3pt))
}))
#v(5mm)

#text(size: 13pt, style: "italic", par(leading: 0.62em, inline(d.lead)))
#v(3mm)

#if d.objectives.len() > 0 {
  row(tag(l.objectives, faint), list(..d.objectives.map(o => [#o])))
  v(4mm)
}

// ---- Bölümler ----

#for (i, s) in d.sections.enumerate() {
  block(breakable: false, sticky: true, above: 7mm, below: 3.5mm, row(
    text(size: 30pt, fill: clay, weight: "bold", top-edge: "cap-height", str(i + 1)),
    {
      set par(justify: false, leading: 0.5em)
      text(size: 17pt, weight: "bold", top-edge: "cap-height", s.heading)
    },
  ))
  pad(left: gutter, blocks(s.body))
  if s.example.len() > 0 {
    v(1mm)
    block(breakable: lines(s.example) > 20, grid(
      columns: (gutter, 1fr),
      pad(top: 8pt, tag(l.example, sea)),
      block(width: 100%, fill: cream, inset: (x: 11pt, y: 10pt), blocks(s.example)),
    ))
  }
  if s.tip.len() > 0 {
    v(1mm)
    block(breakable: false, row(tag(l.tip, gold), text(style: "italic", blocks(s.tip))))
  }
}

// ---- Özet, sözlük, alıştırma ----

#if d.recap.len() > 0 {
  v(6mm)
  pad(x: -6mm, block(width: 100%, fill: ink, inset: (x: 6mm, y: 6mm), breakable: false, {
    set text(fill: bone)
    set list(marker: text(fill: rgb("#f2b544"))[◆], spacing: 0.8em)
    grid(
      columns: (gutter, 1fr),
      tag(l.recap, amphora),
      list(..d.recap.map(item => inline(item, dark: true))),
    )
  }))
}

#if d.glossary.len() > 0 {
  v(7mm)
  row(tag(l.glossary, faint), for g in d.glossary {
    par(hanging-indent: 1em)[*#g.term*#h(0.5em)#text(fill: faint)[—]#h(0.5em)#inline(g.meaning)]
  })
}

#if d.practice.len() > 0 {
  v(7mm)
  block(breakable: d.practice.len() > 4, row(tag(l.practice, faint), for (i, p) in d.practice.enumerate() {
    block(breakable: false, below: 6mm, {
      grid(columns: (1.5em, 1fr), text(fill: clay, weight: "bold")[#(i + 1).], inline(p))
      for _ in range(3) {
        v(7mm)
        line(length: 100%, stroke: (paint: faint.lighten(40%), thickness: 0.5pt, dash: "dotted"))
      }
    })
  }))
}
