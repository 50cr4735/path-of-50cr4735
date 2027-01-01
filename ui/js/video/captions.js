// Altyazı: anlatımı en çok iki satırlık parçalara böler, söylenen sözcüğü aydınlatır.
import { C, H, STRIP, W, unit } from './look.js';

const WIDTH = 1120, PITCH = 36;
const fontOf = (type) => type.fit('a', { width: 90, max: 27, weight: 600 }).font;

/** Döner: { lines, start }[]; `start` parçanın ilk sözcüğünün anıdır. */
export function captions(type, text, words) {
  const chunks = [], font = fontOf(type);
  const split = (from, to, limit = WIDTH) => type.lines(text.slice(from, to), font, limit).map((line) => ({ ...line, from: line.from + from, to: line.to + from }));
  let from = 0, to = 0;
  const flush = () => {
    const lines = split(from, to);
    for (let i = 0; i < lines.length; i += 2) {
      let pair = lines.slice(i, i + 2);
      // İkinci satırda tek sözcük kalmasın: satırlar dengelenir.
      for (let limit = WIDTH; pair.length === 2 && pair[1].width < pair[0].width * 0.6; limit -= 40) {
        const closer = split(pair[0].from, pair[1].to, limit);
        if (closer.length > 2) break;
        pair = closer;
      }
      chunks.push(pair);
    }
    from = to;
  };
  for (const { 0: sentence, index } of text.matchAll(/[^.!?…。！？]+(?:[.!?…。！？]+["”’»）)]*\s*|$)/g)) {
    const end = index + sentence.length;
    if (to > from && split(from, end).length > 2) flush();
    to = end;
  }
  to = text.length;
  if (to > from) flush();
  return chunks.map((lines) => ({ lines, start: words.find((word) => word.to > lines[0].from)?.start ?? 0 }));
}

/** `t`: anlatımın başından saniye, `seconds`: anlatımın süresi. Söylenmiş kısım, söylenen sözcük ve kalan kısım ayrı renktedir. */
export function caption(ctx, type, text, chunks, words, t, seconds) {
  if (t < -0.35 || t > seconds + 0.5) return;
  const chunk = chunks.findLast(({ start }) => start <= t + 0.04) ?? chunks[0];
  if (!chunk) return;
  const word = words.findLast(({ start }) => start <= t + 0.04);
  const top = STRIP + (H - STRIP - chunk.lines.length * PITCH) / 2;
  ctx.save();
  ctx.globalAlpha = unit(Math.min((t + 0.35) / 0.25, (seconds + 0.5 - t) / 0.3));
  ctx.font = fontOf(type);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  chunk.lines.forEach((line, i) => {
    let x = (W - line.width) / 2;
    const a = Math.min(line.to, Math.max(line.from, word?.from ?? 0)), b = Math.min(line.to, Math.max(line.from, word?.to ?? 0));
    for (const [from, to, color] of [[line.from, a, C.text], [a, b, C.accent], [b, line.to, C.later]]) {
      const part = text.slice(from, to);
      ctx.fillStyle = color;
      ctx.fillText(part, x, top + i * PITCH + 27);
      x += ctx.measureText(part).width;
    }
  });
  ctx.restore();
}
