// Şema sahnesi: düğümleri yerleştirir, bağları anlatım sırasıyla çizer.
import { C, ease, unit } from './look.js';
import { plain } from './type.js';

/** Düğümlerin 0..1 aralığındaki yerleri: { names, spots: [x, y][], columns, rows } */
export function place(links) {
  const names = [...new Set(links.flatMap(({ from, to }) => [from, to]))];
  const at = new Map(names.map((name, i) => [name, i]));
  const next = names.map(() => []);
  for (const { from, to } of links) if (from !== to) next[at.get(from)].push(at.get(to));

  // Herkesin tek bağı varsa ve zincir başa dönüyorsa çember.
  const ring = [0];
  while (next[ring.at(-1)].length === 1 && !ring.includes(next[ring.at(-1)][0])) ring.push(next[ring.at(-1)][0]);
  if (names.length > 2 && ring.length === names.length && next[ring.at(-1)][0] === 0 && next.every((list) => list.length === 1)) {
    const spots = [];
    ring.forEach((node, i) => {
      const angle = (i / ring.length) * Math.PI * 2 - Math.PI / 2;
      spots[node] = [0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5];
    });
    return { names, spots, columns: 3, rows: Math.min(4, Math.ceil(names.length / 2) + 1), ring: true };
  }

  // Katmanlar: geri dönen bağlar sayılmaz.
  const layer = names.map(() => 0), seen = names.map(() => 0), order = [], back = new Set();
  const visit = (i) => {
    seen[i] = 1;
    for (const j of next[i]) {
      if (seen[j] === 1) back.add(`${i}>${j}`);
      else if (!seen[j]) visit(j);
    }
    seen[i] = 2;
    order.unshift(i);
  };
  names.forEach((_, i) => { if (!seen[i]) visit(i); });
  for (const i of order) for (const j of next[i]) if (!back.has(`${i}>${j}`)) layer[j] = Math.max(layer[j], layer[i] + 1);
  const depth = Math.max(...layer) + 1;

  if (depth > 4) {
    // Uzun zincir iki sırada kıvrılır.
    const columns = Math.ceil(names.length / 2), spots = [];
    order.sort((a, b) => layer[a] - layer[b]).forEach((node, i) => {
      const down = i >= columns, x = down ? columns - 1 - (i - columns) : i;
      spots[node] = [columns > 1 ? x / (columns - 1) : 0.5, down ? 1 : 0];
    });
    return { names, spots, columns, rows: 2 };
  }
  const spots = [];
  let widest = 1;
  for (let l = 0; l < depth; l++) {
    const members = names.map((_, i) => i).filter((i) => layer[i] === l);
    // Bağlar daha az kesişsin diye ebeveynlerinin sırasına dizilir.
    const pull = (node) => {
      const parents = names.map((_, i) => i).filter((i) => next[i].includes(node) && layer[i] < l);
      return parents.length ? parents.reduce((sum, i) => sum + spots[i][1], 0) / parents.length : 0.5;
    };
    const sorted = l ? members.map((node) => [pull(node), node]).sort((a, b) => a[0] - b[0]).map(([, node]) => node) : members;
    widest = Math.max(widest, sorted.length);
    sorted.forEach((node, i) => { spots[node] = [depth > 1 ? l / (depth - 1) : 0.5, sorted.length > 1 ? i / (sorted.length - 1) : 0.5]; });
  }
  return { names, spots, columns: depth, rows: widest };
}

/** Kutunun kenarından çıkış noktası: merkezden (tx, ty) yönüne. */
function edge(box, tx, ty, margin) {
  const dx = tx - box.x, dy = ty - box.y;
  const scale = Math.min((box.w / 2 + margin) / Math.abs(dx || 1e-6), (box.h / 2 + margin) / Math.abs(dy || 1e-6));
  return [box.x + dx * scale, box.y + dy * scale];
}

/** İki noktanın arasından geçen eğri; `bend` sıfırsa düz çizgi. */
function curve(from, to, bend) {
  const [dx, dy] = [to.x - from.x, to.y - from.y], length = Math.hypot(dx, dy);
  const cx = (from.x + to.x) / 2 - (dy / length) * bend, cy = (from.y + to.y) / 2 + (dx / length) * bend;
  const [x1, y1] = edge(from, cx, cy, 6), [x2, y2] = edge(to, cx, cy, 10);
  const point = (s) => [(1 - s) ** 2 * x1 + 2 * s * (1 - s) * cx + s * s * x2, (1 - s) ** 2 * y1 + 2 * s * (1 - s) * cy + s * s * y2];
  return { x1, y1, x2, y2, dx, dy, length, bend, point, trace: Array.from({ length: 73 }, (_, i) => point(i / 72)) };
}

const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Kutular, eğriler ve etiketlerin yerleri; sahne boyunca değişmez. */
function layout(type, links, area) {
  const { names, spots, columns, rows, ring } = place(links);
  const labelled = links.some((link) => link.label);
  const slot = area.width / columns, tall = area.height / rows;
  const boxWidth = ring ? 196 : Math.min(236, slot - (columns > 1 ? (labelled ? Math.min(118, slot * 0.4) : 58) : 0));
  const write = (max) => names.map((name) => type.fit(plain(name), { width: boxWidth - 26, height: Math.min(96, tall - 34), max, min: 15, rows: 3, weight: 600, leading: 1.14, balance: true }));
  const texts = write(Math.min(...write(30).map((text) => text.size)));
  const boxHeight = Math.max(58, ...texts.map((text) => text.height + 26));
  // Az sıralı şemalar bütün yüksekliğe yayılmaz, ortada toplanır.
  const used = ring ? area.height : Math.min(area.height, rows * boxHeight + (rows - 1) * (columns > 3 ? 130 : 84));
  const top = area.y + (area.height - used) * 0.46;
  const boxes = names.map((_, i) => ({
    w: boxWidth, h: boxHeight,
    x: area.x + boxWidth / 2 + spots[i][0] * (area.width - boxWidth),
    y: top + boxHeight / 2 + (rows > 1 || ring ? spots[i][1] : 0) * (used - boxHeight),
  }));
  const at = new Map(names.map((name, i) => [name, i]));

  const curves = links.map((link) => {
    const a = at.get(link.from), b = at.get(link.to);
    if (a === b) return null;
    const from = boxes[a], to = boxes[b], dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
    const twin = links.some((other) => other.from === link.to && other.to === link.from);
    // Araya giren kutu varsa ya da iki yönlüyse bağ yay çizer.
    const blocked = boxes.some((box, i) => {
      if (i === a || i === b) return false;
      const along = ((box.x - from.x) * dx + (box.y - from.y) * dy) / (length * length);
      return along > 0 && along < 1 && Math.abs((box.x - from.x) * dy - (box.y - from.y) * dx) / length < boxHeight * 0.8;
    });
    return curve(from, to, blocked ? boxHeight * 2.1 : twin ? 46 : 0);
  });

  // Etiket çizginin yanına yazılır: çemberde dışa, ötekilerde yukarı ya da sağa. Orası
  // doluysa çizgi boyunca kayar ya da öteki yana geçer.
  const taken = boxes.map(({ x, y, w, h }) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
  const tags = links.map((link, k) => {
    const line = curves[k];
    if (!line || !link.label) return null;
    const { dx, dy, length, bend, x1, x2 } = line, flat = Math.abs(dy) < Math.abs(dx) * 0.4;
    const text = type.fit(plain(link.label), { width: flat && !bend ? Math.max(70, Math.abs(x2 - x1) + 4) : 170, max: 24, min: 14, rows: 3, leading: 1.1, balance: true });
    const nx = -dy / length, ny = dx / length;
    const away = Math.abs(nx) * text.width / 2 + Math.abs(ny) * text.height / 2 + 9;
    const [mx, my] = line.point(0.5);
    const outward = ring ? nx * (mx - area.x - area.width / 2) + ny * (my - area.y - area.height / 2) : bend || (flat ? -ny : nx);
    let best = null;
    for (const side of outward < 0 ? [-1, 1] : [1, -1]) {
      for (const s of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const [px, py] = line.point(s), x = px + nx * away * side, y = py + ny * away * side;
        const rect = [x - text.width / 2 - 4, y - text.height / 2 - 2, x + text.width / 2 + 4, y + text.height / 2 + 2];
        const out = Math.max(0, area.x - rect[0], rect[2] - area.x - area.width, area.y - rect[1], rect[3] - area.y - area.height);
        const crossed = curves.reduce((sum, other) => sum + (other?.trace.filter(([tx, ty]) => tx > rect[0] && tx < rect[2] && ty > rect[1] && ty < rect[3]).length ?? 0), 0);
        const cost = taken.reduce((sum, other) => sum + shared(rect, other), 0) + crossed * 110 + out * 60 + Math.abs(s - 0.5) * 500 + (side * outward < 0 ? 320 : 0);
        if (!best || cost < best.cost) best = { cost, x, y, rect };
      }
    }
    taken.push(best.rect);
    return { text, x: best.x, y: best.y };
  });
  return { names, texts, boxes, at, curves, tags };
}

export function diagram(f, entry, t, area) {
  const { ctx, type } = f, { links } = entry.scene;
  const { names, texts, boxes, at, curves, tags } = entry.plan ??= layout(type, links, area);
  const born = names.map(() => Infinity), glow = names.map(() => 0);

  links.forEach((link, k) => {
    const start = entry.lead + entry.cues[k], lit = f.lit(entry, t, k);
    const a = at.get(link.from), b = at.get(link.to), line = curves[k], tag = tags[k];
    born[a] = Math.min(born[a], start);
    born[b] = Math.min(born[b], start + 0.5);
    glow[a] = Math.max(glow[a], lit);
    glow[b] = Math.max(glow[b], lit * unit((t - start - 0.5) / 0.3));
    const p = ease((t - start - 0.2) / 0.6);
    if (p <= 0 || !line) return;
    const color = lit > 0.5 ? C.cyan : '#3a9db3';
    const tip = line.point(p), before = line.point(Math.max(0, p - 0.06)), angle = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(line.x1, line.y1);
    for (let s = 0; s <= 20; s++) {
      const [x, y] = line.point((s / 20) * p);
      ctx.lineTo(x - (s === 20 ? Math.cos(angle) * 12 : 0), y - (s === 20 ? Math.sin(angle) * 12 : 0));
    }
    ctx.stroke();
    ctx.save();
    ctx.translate(...tip);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, -9);
    ctx.lineTo(-13, 0);
    ctx.lineTo(-18, 9);
    ctx.fill();
    ctx.restore();
    if (p === 1) {
      // Kurulan bağdan akım geçer.
      const way = (t * 0.55 + k * 0.37) % 1, [x, y] = line.point(way);
      ctx.save();
      ctx.globalAlpha = Math.sin(way * Math.PI);
      for (const [r, tone] of [[9, `${C.cyan}44`], [3.6, '#ffffff']]) {
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
    if (tag) f.appear((t - start - 0.5) / 0.4, 0, () => type.draw(tag.text, tag.x, tag.y - tag.text.height / 2, { color: lit > 0.5 ? C.soft : C.muted, align: 'center' }));
  });

  boxes.forEach((box, i) => {
    const p = (t - born[i]) / 0.45;
    if (p <= 0) return;
    const grow = 0.82 + 0.18 * ease(p), [x, y] = [-box.w / 2, -box.h / 2];
    ctx.save();
    ctx.globalAlpha = ease(p * 1.6);
    ctx.translate(box.x, box.y);
    ctx.scale(grow, grow);
    f.outline(x, y, box.w, box.h, 12);
    ctx.fillStyle = C.panel2;
    ctx.fill();
    ctx.strokeStyle = glow[i] > 0.5 ? C.cyan : '#2c7f95';
    ctx.lineWidth = glow[i] > 0.5 ? 3 : 2;
    ctx.stroke();
    if (glow[i] > 0) {
      ctx.save();
      ctx.globalAlpha *= glow[i] * 0.16;
      ctx.fillStyle = C.cyan;
      ctx.fill();
      ctx.restore();
    }
    type.draw(texts[i], 0, -texts[i].height / 2, { color: C.text, align: 'center' });
    ctx.restore();
    if (glow[i] === 1) f.target = { x: box.x + x, top: box.y + y, bottom: box.y - y };
  });
}
