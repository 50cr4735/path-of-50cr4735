// Tuvalde metin dizgisi: satırlara bölme, kutuya sığdırma ve dengeli başlıklar.

const SERIF = '"Libertinus Serif", "Noto Serif SC", "Microsoft YaHei", serif';
const DISPLAY = 'Bahnschrift, "DIN Alternate", "Segoe UI Variable Display", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Noto Sans", sans-serif';
const SANS = '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans", sans-serif';
const MONO = '"Cascadia Mono", "Cascadia Code", Consolas, "Noto Sans Mono", "Microsoft YaHei", monospace';
/** Yazı aileleri; filmin görünümü `display` ailesini değiştirebilir. */
export const FAMILY = { display: DISPLAY, sans: SANS, mono: MONO, serif: SERIF };

// Satır sonunda bölünebilecek parçalar: boşlukla ayrılan sözcükler ve tek tek Çince
// karakterler. Noktalama öncekine, açılış işaretleri sonrakine yapışır.
const PIECES = /[（《“‘「【]*(?:\p{Script=Han}|[^\s\p{Script=Han}（《“‘「【]+|[（《“‘「【])[，。、；：？！）》”’」】…]*\s*/gu;

/** Modelin metne koyabileceği **kalın** ve `kod` işaretleri ekranda görünmez. */
export const plain = (text) => String(text ?? '').replaceAll('**', '').replaceAll('`', '').trim();

/** Formüldeki `x^2`, `e^(-t/S)`, `a_n` gibi yazımları üst ve alt simgelere ayırır: [metin, düzey][] */
function scripts(formula) {
  const runs = [];
  for (const [text, mark, braces, brackets, single] of formula.matchAll(/([\^_])(?:\{([^}]*)\}|\(([^()]*(?:\([^()]*\)[^()]*)*)\)|([−-]?[\p{L}\p{N}]+))|[^^_]+|[\^_]/gu)) {
    if (mark) runs.push([braces ?? brackets ?? single, mark === '^' ? 1 : -1]);
    else runs.push([text, 0]);
  }
  return runs;
}

/** Düz metindeki `x^2`, `a_1` yazımlarını Unicode üst ve alt simgelere çevirir. */
export const raise = (text) => plain(text)
  .replace(/\^(\d+)/g, (_, digits) => [...digits].map((digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit]).join(''))
  .replace(/_(\d+)/g, (_, digits) => [...digits].map((digit) => '₀₁₂₃₄₅₆₇₈₉'[digit]).join(''));

export class Type {
  constructor(ctx) {
    this.ctx = ctx;
    this.cache = new Map();
  }

  /** Her satır kaynak metindeki yerini de bilir: { text, from, to, width }. `breaks`: metindeki satır sonlarına uyulur. */
  lines(text, font, width, breaks = false) {
    const { ctx } = this;
    ctx.font = font;
    const lines = [];
    for (const { 0: piece, index } of text.matchAll(PIECES)) {
      const last = lines.at(-1);
      if (last && !(breaks && last.text.includes('\n')) && ctx.measureText((last.text + piece).trimEnd()).width <= width) last.text += piece;
      else lines.push({ text: piece, from: index });
    }
    return lines.map(({ text: line, from }) => {
      const trimmed = line.trimEnd();
      return { text: trimmed, from, to: from + trimmed.length, width: ctx.measureText(trimmed).width };
    });
  }

  /** Metni verilen kutuya sığan en büyük boyda dizer. */
  fit(text, options) {
    const key = JSON.stringify([text, options]);
    let block = this.cache.get(key);
    if (!block) {
      block = this.compose(text, options);
      this.cache.set(key, block);
    }
    return block;
  }

  compose(text, { width, height = Infinity, max, min = 17, rows = 20, weight = 400, family = 'sans', leading = 1.26, balance = false, breaks = false }) {
    let size = max, font, lines;
    for (; ; size -= 1) {
      font = `${weight} ${size}px ${FAMILY[family]}`;
      lines = this.lines(text, font, width, breaks);
      const fits = lines.length <= rows && lines.length * size * leading <= height && lines.every((line) => line.width <= width);
      if (fits || size <= min) break;
    }
    if (balance && lines.length > 1) {
      // Satır sayısı artmadan daraltılabildiği kadar: tek sözcüklük son satır kalmaz.
      for (let narrow = width * 0.96; narrow > width * 0.4; narrow -= width * 0.04) {
        const tighter = this.lines(text, font, narrow, breaks);
        if (tighter.length > lines.length || tighter.some((line) => line.width > narrow)) break;
        lines = tighter;
      }
    }
    const pitch = size * leading;
    return { size, font, lines, pitch, height: lines.length * pitch, width: Math.max(0, ...lines.map((line) => line.width)) };
  }

  /** Tek satırlık formül; (x, y) ortasıdır. */
  formula(text, x, y, { width, max, color, glow, reveal }) {
    if (reveal <= 0) return;
    const { ctx } = this, runs = scripts(text);
    const measure = (size) => runs.map(([run, level]) => {
      ctx.font = `600 ${level ? size * 0.62 : size}px ${SERIF}`;
      return ctx.measureText(run).width;
    });
    let size = max, widths = measure(size), total = widths.reduce((a, b) => a + b, 0);
    if (total > width) {
      size = Math.max(22, (size * width) / total);
      widths = measure(size);
      total = widths.reduce((a, b) => a + b, 0);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - total / 2 - 30, y - size, (total + 60) * reveal, size * 2);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 28;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    let at = x - total / 2;
    runs.forEach(([run, level], i) => {
      ctx.font = `600 ${level ? size * 0.62 : size}px ${SERIF}`;
      ctx.fillText(run, at, y + size * (0.33 - level * (level > 0 ? 0.42 : 0.2)));
      at += widths[i];
    });
    ctx.restore();
  }

  /** `reveal` 0..1: metin soldan sağa, satır satır açılır. Açılmakta olan satırın ucunu döndürür. */
  draw(block, x, y, { color, align = 'left', reveal = 1, ctx = this.ctx }) {
    if (reveal <= 0) return null;
    let edge = null;
    ctx.font = block.font;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    block.lines.forEach((line, i) => {
      const part = Math.min(1, reveal * block.lines.length - i);
      if (part <= 0) return;
      const left = align === 'center' ? x - line.width / 2 : x;
      const top = y + i * block.pitch;
      if (part < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(left - 6, top - 10, (line.width + 12) * part, block.pitch + 20);
        ctx.clip();
        edge = { x: left - 6 + (line.width + 12) * part, top, bottom: top + block.pitch };
      }
      ctx.fillText(line.text, left, top + block.pitch / 2 + block.size * 0.35);
      if (part < 1) ctx.restore();
    });
    return edge;
  }
}
