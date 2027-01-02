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

// Her bölümün kendi rengi vardır; sıra sabittir.
#let hues = if dark {
  ("#2ee6ee", "#ffb84d", "#b490ff", "#ff7d9c", "#78e08f", "#74b2ff").map(rgb)
} else {
  ("#00788a", "#b45a00", "#6746bd", "#c0305a", "#2b7a3d", "#2460b4").map(rgb)
}
#let hue(i) = hues.at(calc.rem(i, hues.len()))
// Rengin kâğıda sürülmüş ince katı ve üstüne yazı gelen koyu hali.
#let wash(paint, part: 11%) = color.mix((paint, part), (paper, 100% - part), space: rgb)
#let on = if dark { rgb("#071019") } else { white }

#let side = 23mm
#let gutter = 26mm
#let band = if d.cover == none { 64mm } else { 74mm }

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

// Uygulamada okunan belgede de basılan belgede de renkli görünen resim karakteri.
#let sign(text-of, size) = if text-of != "" {
  text(font: ("Segoe UI Emoji", "Noto Color Emoji", ..latin), size: size, text-of)
}

// ---- Görseller ----

#let wide = 210mm - 2 * side

// Görselin altındaki açıklama.
#let caption(body, paint) = if body != "" {
  v(3.2mm, weak: true)
  align(center, block(width: 88%, {
    set par(leading: 0.55em)
    text(size: 9pt, fill: faint, [#bead(paint)#h(0.5em)#body])
  }))
}

// Renkli, köşeleri yumuşak kutu.
#let card(paint, body, height: auto, top: false) = block(
  width: 100%, height: height, fill: wash(paint), radius: 4pt, inset: (x: 9pt, y: 9pt), breakable: false,
  stroke: if top { (top: 2.4pt + paint) } else { 0.7pt + wash(paint, part: 45%) }, body,
)
#let round(paint, body, size: 7.4mm) = box(width: size, height: size, radius: 50%, fill: paint, align(center + horizon, text(font: mono, size: size * 0.5, weight: "bold", fill: on, body)))
#let small(body) = { set par(leading: 0.55em, spacing: 0.7em); text(size: 9.2pt, body) }
#let name(body, size: 10.5pt, paint: ink) = { set par(leading: 0.48em); text(size: size, weight: "bold", fill: paint, hyphenate: true, body) }

// Yan yana kutuların hepsi en yükseği kadar olur.
#let even(count, gap, make) = layout(area => {
  let width = (area.width - gap * (count - 1)) / count
  let height = calc.max(..range(count).map(i => measure(block(width: width, make(i, auto))).height.pt())) * 1pt
  grid(columns: (1fr,) * count, column-gutter: gap, ..range(count).map(i => make(i, height)))
})

#let steps-figure(fig, paint) = {
  let n = fig.items.len()
  let brief = fig.items.all(item => item.text.clusters().len() <= 90 and item.label.clusters().len() <= 26)
  if n <= 4 and brief {
    let gap = 7mm
    even(n, gap, (i, height) => {
      let item = fig.items.at(i)
      card(paint, height: height, {
        grid(columns: (auto, 1fr), align: (left + horizon, right + horizon), round(paint, str(i + 1)), sign(item.icon, 17pt))
        v(4.1mm, weak: true)
        name(item.label)
        if item.text != "" { v(3.1mm, weak: true); small(item.text) }
      })
      // Sonraki adıma giden ok.
      if i + 1 < n {
        place(right + horizon, dx: gap / 2 + 1.5mm, polygon(fill: paint, (0mm, -2mm), (3mm, 0mm), (0mm, 2mm)))
      }
    })
  } else {
    for (i, item) in fig.items.enumerate() {
      block(breakable: false, above: 0mm, below: 0mm, grid(
        columns: (11mm, 1fr),
        grid.cell(stroke: none, {
          if i + 1 < n { place(top + left, dx: 3.55mm, dy: 7mm, line(angle: 90deg, length: 30mm, stroke: 1pt + wash(paint, part: 50%))) }
          round(paint, str(i + 1))
        }),
        block(inset: (top: 1mm, bottom: 4mm), fill: none, {
          name([#item.label#if item.icon != "" [#h(0.4em)#sign(item.icon, 12pt)]])
          if item.text != "" { v(2.6mm, weak: true); small(item.text) }
        }),
      ))
    }
  }
}

#let cycle-figure(fig, paint) = {
  let n = fig.items.len()
  let (w, tall) = (150mm, if n > 4 { 90mm } else { 68mm })
  let (rx, ry) = (51mm, tall / 2 - 12mm)
  let at(turn) = (w / 2 + calc.cos(turn) * rx, tall / 2 + calc.sin(turn) * ry)
  align(center, block(width: w, height: tall, breakable: false, {
    place(top + left, dx: w / 2 - rx, dy: tall / 2 - ry, ellipse(width: 2 * rx, height: 2 * ry, stroke: 1.6pt + wash(paint, part: 55%)))
    for (i, item) in fig.items.enumerate() {
      let (turn, next) = (-90deg + 360deg / n * i, -90deg + 360deg / n * (i + 0.5))
      // Ok başı iki kutunun ortasında, gidiş yönünde durur.
      let (ax, ay) = at(next)
      let way = calc.atan2((-calc.sin(next) * rx).pt(), (calc.cos(next) * ry).pt())
      place(top + left, dx: ax, dy: ay, place(center + horizon, rotate(way, polygon(fill: paint, (0mm, 0mm), (5.4mm, 2mm), (0mm, 4mm), (1.3mm, 2mm)))))
      let (x, y) = at(turn)
      place(top + left, dx: x, dy: y, place(center + horizon, block(width: 42mm, fill: paper, radius: 4pt, card(paint, {
        set align(center)
        name([#if item.icon != "" [#sign(item.icon, 13pt)#h(0.35em)]#item.label], size: 9.8pt)
        if item.text != "" { v(2.6mm, weak: true); set par(leading: 0.5em); text(size: 8.4pt, item.text) }
      }))))
    }
  }))
}

#let timeline-figure(fig, paint) = {
  let n = fig.items.len()
  grid(
    columns: (1fr,) * n, column-gutter: 4mm, row-gutter: 2.4mm, align: center + bottom,
    ..fig.items.map(item => { sign(item.icon, 17pt); if item.icon != "" { v(2.6mm, weak: true) }; name(item.label, size: if n > 4 { 9.6pt } else { 11.5pt }, paint: paint) }),
    ..range(n).map(i => box(width: 100%, height: 4mm, {
      place(left + horizon, dx: if i == 0 { 50% } else { -2mm }, line(length: if n == 1 { 0% } else if i == 0 or i + 1 == n { 50% + 2mm } else { 100% + 4mm }, stroke: 1.6pt + wash(paint, part: 55%)))
      place(center + horizon, circle(radius: 1.9mm, fill: paint, stroke: 1.4pt + paper))
    })),
    ..fig.items.map(item => align(center + top, { set par(leading: 0.52em); text(size: if n > 4 { 8.4pt } else { 9.2pt }, item.text) })),
  )
}

#let compare-figure(fig) = even(fig.items.len(), 5mm, (i, height) => {
  let (item, paint) = (fig.items.at(i), hue(i))
  card(paint, height: height, top: true, {
    if item.icon != "" { sign(item.icon, 22pt); v(3.4mm, weak: true) }
    name(item.label, size: 12pt, paint: paint)
    if item.text != "" { v(3.4mm, weak: true); small(item.text) }
  })
})

#let facts-figure(fig, paint) = {
  // Yan yana duran sayılar aynı büyüklükte yazılır.
  let long = calc.max(..fig.items.map(item => item.label.clusters().len()))
  even(fig.items.len(), 5mm, (i, height) => {
  let item = fig.items.at(i)
  card(paint, height: height, {
    v(0.5mm)
    set align(center)
    if item.icon != "" { sign(item.icon, 19pt); v(3.1mm, weak: true) }
    name(item.label, size: if long <= 9 { 21pt } else if long <= 18 { 14pt } else { 11pt }, paint: paint)
    if item.text != "" { v(3.6mm, weak: true); small(item.text) }
  })
})
}

#let bars-figure(fig, paint) = {
  let most = calc.max(..fig.items.map(item => item.value))
  card(paint, grid(
    columns: (auto, 1fr), column-gutter: 4mm, row-gutter: 3mm, align: (right + horizon, left + horizon),
    ..fig.items.map(item => (
      box(width: 36mm, { set par(leading: 0.48em); text(size: 9.4pt, [#if item.icon != "" [#sign(item.icon, 11pt)#h(0.3em)]#item.label]) }),
      // Değer çubuğun ucunda yazar; en uzun çubuk ona yer bırakır.
      grid(columns: (item.value / most * 78%, 1fr), align: horizon,
        rect(width: 100%, height: 6mm, radius: (right: 1.4mm), fill: if item.value == most { paint } else { wash(paint, part: 62%) }),
        pad(left: 2mm, text(size: 9.4pt, weight: "bold", item.shown))),
    )).flatten(),
  ))
}

#let line-figure(fig, paint) = {
  let values = fig.items.map(item => item.value)
  let n = values.len()
  let (low, high) = (calc.min(0, ..values), calc.max(0, ..values))
  let (w, h) = (wide - 26mm, 46mm)
  let spot(i) = (w * i / (n - 1), h - h * (values.at(i) - low) / (high - low))
  card(paint, pad(top: 6mm, bottom: 1mm, align(center, block(width: w, height: h + 7mm, {
    for part in (0, 0.5, 1) { place(top + left, dy: h * part, line(length: w, stroke: (paint: edge, thickness: 0.5pt, dash: if part < 1 { "dotted" } else { "solid" }))) }
    let points = range(n).map(spot)
    place(top + left, polygon(fill: paint.transparentize(82%), stroke: none, (0mm, h), ..points, (w, h)))
    place(top + left, curve(stroke: (paint: paint, thickness: 1.8pt, join: "round", cap: "round"), curve.move(points.first()), ..points.slice(1).map(p => curve.line(p))))
    for (i, item) in fig.items.enumerate() {
      let (x, y) = points.at(i)
      place(top + left, dx: x, dy: y, place(center + horizon, circle(radius: 1.3mm, fill: paint, stroke: 1.2pt + paper)))
      if n <= 8 or calc.rem(i, 2) == 0 {
        place(top + left, dx: x, dy: y - 4.4mm, place(center + horizon, box(text(size: 8.6pt, weight: "bold", item.shown))))
        place(top + left, dx: x, dy: h + 2mm, place(center + top, box(width: w / (n - 1) * if n <= 8 { 1 } else { 2 } - 1mm, { set par(leading: 0.45em); set align(center); text(size: 8.4pt, fill: faint, item.label) })))
      }
    }
  }))))
}

#let parts-figure(fig, paint) = {
  let sum = fig.items.map(item => item.value).sum()
  let (r, hole) = (25mm, 14mm)
  let spot(turn, r) = (25mm + calc.sin(turn) * r, 25mm - calc.cos(turn) * r)
  card(paint, grid(
    columns: (60mm, 1fr), align: horizon,
    block(width: 2 * r, height: 2 * r, {
      let from = 0deg
      for (i, item) in fig.items.enumerate() {
        let to = from + 360deg * item.value / sum
        let bits = calc.max(2, calc.ceil((to - from) / 4deg))
        let turns = range(bits + 1).map(k => from + (to - from) * k / bits)
        place(top + left, polygon(fill: hue(i), stroke: 1.2pt + wash(paint), ..turns.map(t => spot(t, r)), ..turns.rev().map(t => spot(t, hole))))
        from = to
      }
    }),
    stack(spacing: 3.2mm, ..fig.items.enumerate().map(((i, item)) => grid(
      columns: (5mm, 1fr, auto), align: horizon, column-gutter: 1.5mm,
      rect(width: 3.4mm, height: 3.4mm, radius: 1mm, fill: hue(i)),
      text(size: 9.8pt, item.label), text(size: 10.5pt, weight: "bold", item.shown),
    ))),
  ))
}

#let formula-figure(fig, paint) = {
  let (first, ..rest) = fig.items
  card(paint, {
    align(center, {
      v(1.5mm)
      text(font: ("Cambria Math", "New Computer Modern Math", "Libertinus Serif", ..latin), size: if first.label.clusters().len() <= 22 { 24pt } else { 16pt }, fill: paint, first.label)
      if first.text != "" { v(4.3mm, weak: true); small(first.text) }
    })
    if rest.len() > 0 {
      v(4mm, weak: true)
      line(length: 100%, stroke: 0.6pt + wash(paint, part: 45%))
      v(3.4mm, weak: true)
      grid(columns: (1fr,) * calc.min(rest.len(), 3), gutter: 4mm, ..rest.map(item => grid(
        columns: (auto, 1fr), column-gutter: 2.4mm, align: horizon,
        box(fill: paint, radius: 3pt, inset: (x: 6pt, y: 5pt), text(size: 12pt, weight: "bold", fill: on, item.label)), small(item.text),
      )))
    }
  })
}

#let drawing(one, width, height) = {
  let fit = calc.min(width.pt(), height.pt() * one.ratio) * 1pt
  image(bytes(one.svg), format: "svg", width: fit)
}

#let visual(fig, paint) = block(width: 100%, breakable: false, above: 6mm, below: 6mm, {
  if fig.kind == "drawing" {
    block(width: 100%, fill: wash(paint, part: 7%), stroke: 0.7pt + wash(paint, part: 40%), radius: 5pt, inset: 5mm, align(center, drawing(fig, wide - 12mm, 88mm)))
  } else if fig.kind == "steps" { steps-figure(fig, paint) }
  else if fig.kind == "cycle" { cycle-figure(fig, paint) }
  else if fig.kind == "timeline" { timeline-figure(fig, paint) }
  else if fig.kind == "compare" { compare-figure(fig) }
  else if fig.kind == "facts" { facts-figure(fig, paint) }
  else if fig.kind == "bars" { bars-figure(fig, paint) }
  else if fig.kind == "line" { line-figure(fig, paint) }
  else if fig.kind == "parts" { parts-figure(fig, paint) }
  else if fig.kind == "formula" { formula-figure(fig, paint) }
  caption(fig.caption, paint)
})

// ---- Kapak bandı ----

// Metni verilen yüksekliğe sığan en büyük boyda yazar.
#let fitted(body, width, height, sizes) = context {
  let fits(size) = measure(block(width: width, text(size: size, body))).height <= height
  let size = sizes.find(fits)
  text(size: if size == none { sizes.last() } else { size }, body)
}

#place(top + left, dx: -side, dy: -22mm, block(width: 210mm, height: band, clip: true, {
  if d.cover == none {
    place(image("cover.jpg", width: 210mm, height: band, fit: "cover"))
  } else {
    place(rect(width: 100%, height: 100%, fill: gradient.radial(rgb("#1d5a78"), rgb("#0f2b46"), rgb("#081424"), center: (76%, 50%), radius: 75%)))
    for i in range(1, 15) { place(line(start: (15mm * i, 0mm), angle: 90deg, length: band, stroke: 0.4pt + cyan.transparentize(92%))) }
    for i in range(1, 6) { place(line(start: (0mm, 15mm * i), length: 210mm, stroke: 0.4pt + cyan.transparentize(92%))) }
    place(right + horizon, dx: -9mm, box(width: 76mm, align(center, drawing(d.cover, 76mm, band - 10mm))))
  }
  place(left + horizon, dx: side, block(width: if d.cover == none { 108mm } else { 98mm }, {
    set text(fill: snow)
    set par(leading: 0.5em, spacing: 0.9em)
    box(fill: gradient.linear(cyan, teal), inset: (x: 7pt, y: 4.5pt), text(font: mono, size: 8.6pt, weight: "bold", fill: rgb("#041216"), d.stage))
    v(4.5mm, weak: true)
    fitted(strong(d.title), if d.cover == none { 108mm } else { 98mm }, 29mm, (27pt, 24pt, 21pt, 18pt, 15pt, 13pt))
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
  let paint = hue(i)
  // Başlık, altındaki metinden ayrı düşmesin.
  block(breakable: false, sticky: true, above: 9mm, below: 4mm, grid(
    columns: (gutter, 1fr), align: horizon,
    box(width: 13mm, height: 13mm, radius: 3.5mm, fill: paint, align(center + horizon, text(font: mono, size: 15pt, fill: on, weight: "bold", str(i + 1)))),
    {
      set par(leading: 0.5em)
      text(size: 17pt, weight: "bold", fill: if dark { ink } else { paint.darken(18%) }, s.heading)
      v(3.2mm, weak: true)
      line(length: 24mm, stroke: 2pt + paint)
    },
  ))
  // Çizim ilk paragraftan sonra gelir; şema ve grafikler anlatılanı toparlar.
  let (drawn, charts) = (s.visuals.filter(one => one.kind == "drawing"), s.visuals.filter(one => one.kind != "drawing"))
  if s.body.len() > 1 {
    pad(left: gutter, blocks(s.body.slice(0, 1)))
    for one in drawn { visual(one, paint) }
    pad(left: gutter, blocks(s.body.slice(1)))
  } else {
    pad(left: gutter, blocks(s.body))
    for one in drawn { visual(one, paint) }
  }
  for one in charts { visual(one, paint) }
  if s.example.len() > 0 {
    v(1mm)
    let long = lines(s.example) > 20
    block(breakable: long, grid(
      columns: (gutter, 1fr),
      pad(top: 10pt, tag(l.example, paint)),
      plate(paint, blocks(s.example), breakable: long),
    ))
  }
  if s.tip.len() > 0 {
    v(1mm)
    let warm = hues.at(1)
    block(breakable: false, grid(
      columns: (gutter, 1fr),
      pad(top: 10pt, tag([💡 #l.tip], warm)),
      block(width: 100%, fill: wash(warm), radius: 4pt, stroke: 0.7pt + wash(warm, part: 45%), inset: (x: 11pt, y: 10pt), breakable: false, blocks(s.tip)),
    ))
  }
}

// ---- Özet, sözlük, alıştırma ----

#if d.recap.len() > 0 {
  v(8mm)
  pad(x: -6mm, block(width: 100%, radius: 5pt, fill: if dark { panel } else { night }, stroke: if dark { 0.8pt + accent }, inset: (x: 6mm, y: 6mm), breakable: false, {
    set text(fill: snow)
    grid(
      columns: (gutter, 1fr),
      tag(l.recap, cyan),
      stack(spacing: 3.6mm, ..d.recap.enumerate().map(((i, item)) => grid(
        columns: (8mm, 1fr), align: (left + top, left + top),
        box(width: 4.8mm, height: 4.8mm, radius: 50%, fill: ("#2ee6ee", "#ffb84d", "#b490ff", "#ff7d9c", "#78e08f").map(rgb).at(calc.rem(i, 5)), align(center + horizon, curve(stroke: (paint: night, thickness: 1.2pt, cap: "round", join: "round"), curve.move((0mm, 0.9mm)), curve.line((0.8mm, 1.7mm)), curve.line((2.3mm, 0mm))))),
        inline(item, night: true),
      ))),
    )
  }))
}

#if d.glossary.len() > 0 {
  v(8mm)
  // Terim, yabancı söz, formül ve ad ayrı renktedir; uygulamadaki listeyle aynı sıradadır.
  let paints = (term: hues.at(0), word: hues.at(3), formula: hues.at(1), name: hues.at(2))
  block(sticky: true, below: 3mm, tag(l.glossary, faint))
  grid(columns: (1fr, 1fr), column-gutter: 5mm, row-gutter: 3.4mm, ..d.glossary.map(g => {
    let paint = paints.at(g.kind)
    block(width: 100%, breakable: false, fill: wash(paint, part: 8%), stroke: (left: 2.4pt + paint), radius: (right: 3pt), inset: (x: 9pt, y: 7pt), {
      name(g.term, paint: paint, size: 11pt)
      v(2.6mm, weak: true)
      small(inline(g.meaning))
    })
  }))
}

#if d.practice.len() > 0 {
  v(8mm)
  let warm = hues.at(3)
  block(breakable: d.practice.len() > 4, row(tag(l.practice, warm), for (i, p) in d.practice.enumerate() {
    block(breakable: false, below: 6mm, {
      grid(columns: (10mm, 1fr), round(warm, str(i + 1), size: 6.4mm), pad(top: 0.8mm, inline(p)))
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
