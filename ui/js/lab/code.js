// Kod penceresi: satırlar yazılır, anlatılan satır aydınlanır, altta programın çıktısı görünür.
import { highlight } from '../video/highlight.js';
import { C, ease, unit } from '../video/look.js';
import { MONO, TINT, fade, panel, word } from './draw.js';
import { all, curves, tween } from './flow.js';
import { Node, now } from './node.js';
import { inNight } from './theme.js';

/** `text`: kodun tamamı. `type()` yazar, `next()` sıradaki satırı yazar, `mark(1)` ya da `mark([1, 3])` satırları aydınlatır (ilki 1), `run('çıktı')` sonucu gösterir. */
export class Code extends Node {
  constructor(text, { width = 760, size = 25, language = '', ...more } = {}) {
    super(more);
    const source = (Array.isArray(text) ? text.join('\n') : String(text)).replaceAll('\t', '  ').replace(/^\n+|\s+$/g, '').split('\n');
    const longest = Math.max(20, ...source.map((line) => line.length));
    this.size = Math.max(12, Math.min(size, (width - 96) / (longest * 0.602), 470 / (source.length * 1.6)));
    this.pitch = this.size * 1.6;
    inNight(() => { this.lines = source.map((line) => ({ text: line, runs: highlight(line, language), typed: 0, lit: 1 })); });
    Object.assign(this, { width, language, height: 58 + source.length * this.pitch, output: '', ran: 0, turn: 0 });
  }

  *show(seconds = 0.6) {
    this.enter('tab', 0.5);
    yield* tween(this, { shown: 1 }, seconds, curves.linear);
  }

  /** Kalan satırları yazar. */
  *type(seconds = 2) {
    if (this.shown < 1) yield* this.show(0.5);
    const left = this.lines.slice(this.turn), total = left.reduce((sum, { text }) => sum + text.length + 2, 0);
    for (const line of left) yield* this.write(line, (seconds * (line.text.length + 2)) / total);
  }

  /** Sıradaki satırı yazar. */
  *next(seconds) {
    const line = this.lines[this.turn];
    if (!line) return void now.stage?.note(`Code.next(): all ${this.lines.length} lines are already typed`);
    if (this.shown < 1) yield* this.show(0.4);
    yield* this.write(line, seconds ?? Math.max(0.3, line.text.length * 0.028));
  }

  *write(line, seconds) {
    this.turn = Math.max(this.turn, this.lines.indexOf(line) + 1);
    now.stage?.sound('tick', 0.3);
    yield* tween(line, { typed: 1 }, seconds, curves.linear);
  }

  /** Satırları aydınlatır, ötekileri geri çeker; boş çağrılırsa hepsi eşitlenir. İlk satır 1. */
  *mark(lines, seconds = 0.4) {
    const list = lines === undefined ? null : [lines].flat();
    if (list?.some((n) => !this.lines[n - 1])) now.stage?.note(`Code.mark(${JSON.stringify(lines)}): lines are numbered 1 to ${this.lines.length}`);
    now.stage?.host.notice(this);
    yield* all(...this.lines.map((line, i) => tween(line, { lit: !list || list.includes(i + 1) ? 1 : 0.3 }, seconds)));
    this.focus = list;
  }

  /** Programın çıktısını alttaki uçbirimde gösterir. */
  *run(output, seconds = 0.6) {
    this.output = String(output);
    this.ran = 0;
    now.stage?.sound('chime', 0.5);
    yield* tween(this, { ran: 1 }, seconds, curves.linear);
  }

  /** Satırın ortası. */
  at(n) { return this.spot(0, this.base(n - 1) - this.size * 0.3); }

  base(i) { return -this.height / 2 + 48 + this.pitch * (i + 0.72); }

  arrive() {}

  /** Kod penceresi her görünümde koyudur. */
  draw(g) { inNight(() => this.window(g)); }

  window(g) {
    const { width: w, height: h, size, shown, tint } = this, own = g.globalAlpha, left = -w / 2, open = ease(shown * 1.4);
    panel(g, left, -h / 2, w, h, { tint, open, lit: this.lit, fill: 'rgba(4, 9, 17, .95)' });
    if (open < 1) return;
    [C.cyan, C.teal, C.deep].forEach((color, i) => { g.fillStyle = color; g.fillRect(left + 24 + i * 17, -h / 2 + 19, 9, 9); });
    if (this.language) word(g, this.language, -left - 22, -h / 2 + 28, { size: 17, family: 'mono', color: C.faint, align: 'right' });
    g.textBaseline = 'alphabetic';
    this.lines.forEach((line, i) => {
      if (line.typed <= 0) return;
      const y = this.base(i), count = Math.ceil(line.text.length * line.typed);
      g.globalAlpha = own * unit(line.lit);
      if (this.focus?.includes(i + 1) && line.lit > 0.9) {
        g.fillStyle = fade(tint, 0.13);
        g.fillRect(left + 8, y - size * 1.08, w - 16, this.pitch);
        g.fillStyle = tint;
        g.fillRect(left + 8, y - size * 1.08, 3, this.pitch);
      }
      g.font = `400 ${size}px ${MONO}`;
      g.textAlign = 'right';
      g.fillStyle = '#3c5d74';
      g.fillText(String(i + 1), left + 50, y);
      g.textAlign = 'left';
      let x = left + 68, room = count;
      for (const [text, color] of line.runs) {
        if (room <= 0) break;
        const part = text.slice(0, room);
        g.fillStyle = color;
        g.fillText(part, x, y);
        x += g.measureText(part).width;
        room -= text.length;
      }
      if (line.typed < 1) {
        g.fillStyle = C.cyan;
        g.fillRect(x + 2, y - size * 0.86, size * 0.5, size * 1.08);
      }
    });
    g.globalAlpha = own;
    if (this.ran > 0) {
      const rows = this.output.split('\n'), high = rows.length * size * 1.4 + 24, top = h / 2 + 12;
      g.globalAlpha = own * ease(this.ran * 2);
      g.fillStyle = 'rgba(2, 12, 12, .95)';
      g.strokeStyle = fade(TINT.green, 0.7);
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(left, top, w, high, 8);
      g.fill();
      g.stroke();
      const total = this.output.length, shownCount = Math.ceil(total * unit(this.ran * 1.3));
      let used = 0;
      rows.forEach((text, i) => {
        word(g, `${i ? '  ' : '> '}${text.slice(0, Math.max(0, shownCount - used))}`, left + 20, top + 12 + size * (1.05 + i * 1.4), { size, weight: 600, family: 'mono', color: '#8fe8b4' });
        used += text.length + 1;
      });
      g.globalAlpha = own;
    }
  }
}

