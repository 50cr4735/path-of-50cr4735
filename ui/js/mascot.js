// Sokrates. Yalnızca Canvas 2D kullanır; hem arayüzde hem video çiziminde
// (Web Worker) aynı kod çalışır. Başlangıç noktası oturduğu yerin ortasıdır,
// boyu yaklaşık 230 birimdir.

const SKIN = '#d9743f', SKIN_DARK = '#ad5126', SKIN_LIGHT = '#ec9a62';
const HAIR = '#f4e9d4', HAIR_SHADE = '#ddcba9', HAIR_LINE = '#b79f79';
const CLOAK = '#256b78', CLOAK_DARK = '#174a55', CLOAK_LIGHT = '#3a8b98';
const GOLD = '#f2b544', INK = '#1b1512';

const ARMS = {
  rest: [-86, -42, -50, -12],
  open: [-100, -58, -136, -86],
  point: [-100, -92, -132, -146],
  think: [-80, -46, -20, -96],
  up: [-94, -122, -88, -192],
};

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function curve(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 6) ctx.bezierCurveTo(...points.slice(i, i + 6));
}

function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), angle, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function limb(ctx, sx, sy, [ex, ey, hx, hy], pointing) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [color, width] of [[SKIN_DARK, 27], [SKIN, 23]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();
  }
  ellipse(ctx, hx, hy, 14, 13, SKIN_LIGHT);
  if (pointing > 0.05) {
    ctx.strokeStyle = SKIN_LIGHT;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(hx - 3, hy - 6);
    ctx.lineTo(hx - 3 - 9 * pointing, hy - 6 - 22 * pointing);
    ctx.stroke();
  }
}

/**
 * state: { x, y, scale, pose, from, blend, mouth 0..1, blink 0..1, lookX, lookY -1..1,
 *          brow -1 (üzgün) .. 1 (şaşkın), smile 0..1, laurel 0..1, time, flip }
 */
export function drawSocrates(ctx, state) {
  const {
    x = 0, y = 0, scale = 1, pose = 'rest', from = pose, blend = 1, mouth = 0, blink = 0,
    lookX = 0, lookY = 0, brow = 0, smile = 0.4, laurel = 0, time = 0, flip = false,
  } = state;
  const breath = Math.sin(time * 1.7);
  const arm = mix(ARMS[from] ?? ARMS.rest, ARMS[pose] ?? ARMS.rest, blend);
  const weight = (name) => (pose === name ? blend : 0) + (from === name ? 1 - blend : 0);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);

  // ---- gövde ----
  ctx.save();
  ctx.scale(1, 1 + breath * 0.006);
  curve(ctx, [-76, 0, -82, -48, -76, -96, -40, -106, -14, -112, 14, -112, 40, -106, 76, -96, 82, -48, 76, 0]);
  ctx.closePath();
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.strokeStyle = SKIN_DARK;
  ctx.lineWidth = 2.5;
  curve(ctx, [-44, -58, -34, -46, -14, -46, -4, -56]);
  ctx.stroke();

  // himation: bir omzu açık bırakan pelerin
  curve(ctx, [14, -116, 50, -118, 82, -92, 88, -44, 90, -24, 90, -10, 88, 0, 40, 2, -40, 2, -86, 0, -90, -12, -88, -24, -82, -34, -44, -44, -8, -76, 14, -116]);
  ctx.fillStyle = CLOAK;
  ctx.fill();
  ctx.save();
  ctx.clip();
  curve(ctx, [54, -112, 60, -70, 20, -30, -40, 4, 100, 10, 100, -60, 54, -112]);
  ctx.fillStyle = CLOAK_DARK;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = CLOAK_LIGHT;
  ctx.lineWidth = 2.6;
  for (const [a, b, c, d] of [[30, -108, -52, 2], [44, -102, -14, 6], [60, -88, 30, 4], [74, -66, 62, 2]]) {
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.quadraticCurveTo((a + c) / 2 + 18, (b + d) / 2 + 6, c, d);
    ctx.stroke();
  }
  ctx.restore();
  for (const [color, width] of [[GOLD, 7], [INK, 1.4]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    curve(ctx, [14, -114, -8, -76, -44, -44, -83, -33]);
    ctx.stroke();
  }
  ctx.restore();

  const up = weight('up');
  if (up > 0.02) limb(ctx, 60, -86, mix([92, -60, 70, -30], [94, -122, 88, -192], up), 0);

  // ---- baş ----
  ctx.save();
  ctx.translate(0, -106 + breath * 1.1);
  ctx.rotate(lookX * 0.045 + (weight('think') * -0.05));
  ctx.translate(0, 106);

  for (const side of [-1, 1]) {
    ellipse(ctx, side * 52, -158, 9, 13, SKIN);
    ctx.strokeStyle = SKIN_DARK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(side * 53, -158, 5.5, side > 0 ? -1.4 : 1.7, side > 0 ? 1.4 : 4.5);
    ctx.stroke();
  }
  curve(ctx, [-50, -158, -55, -206, -32, -227, 0, -227, 32, -227, 55, -206, 50, -158, 48, -126, 30, -108, 0, -108, -30, -108, -48, -126, -50, -158]);
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.globalAlpha = 0.4;
  ellipse(ctx, -17, -209, 17, 8, SKIN_LIGHT, -0.32);
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = SKIN_DARK;
  ctx.lineWidth = 1.8;
  for (const [w, top] of [[22, -199 - brow * 2], [16, -206 - brow * 3]]) {
    ctx.beginPath();
    ctx.moveTo(-w, top + 2);
    ctx.quadraticCurveTo(0, top - 3, w, top + 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // şakaklardaki kıvırcık saç
  for (const side of [-1, 1]) {
    for (const [cx, cy, r] of [[49, -188, 8], [55, -177, 9.5], [57, -142, 9.5], [50, -133, 9]]) {
      ellipse(ctx, side * cx, cy, r, r, HAIR);
    }
  }

  // sakal: iki sıra kıvrım
  const curls = [];
  for (let i = 0; i <= 8; i++) {
    const angle = Math.PI * (0.04 + (0.92 * i) / 8);
    curls.push([Math.cos(angle) * 45, -128 + Math.sin(angle) * 47, 13.5]);
  }
  curve(ctx, [-50, -146, -52, -110, -34, -84, 0, -80, 34, -84, 52, -110, 50, -146, 36, -134, 22, -138, 0, -138, -22, -138, -36, -134, -50, -146]);
  ctx.fillStyle = HAIR;
  ctx.fill();
  for (const [cx, cy, r] of curls) ellipse(ctx, cx, cy, r, r, HAIR);
  ctx.strokeStyle = HAIR_LINE;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  for (const [cx, cy, r] of curls) {
    const turn = Math.atan2(cy + 128, cx);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, turn - 2.1, turn + 1.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.24, turn - 0.4, turn + 2.8);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const angle = Math.PI * (0.14 + 0.18 * i);
    const cx = Math.cos(angle) * 23, cy = -122 + Math.sin(angle) * 25;
    ctx.strokeStyle = HAIR_SHADE;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, angle - 1.9, angle + 1.6);
    ctx.stroke();
  }

  // ağız ve bıyık
  const open = Math.max(0, Math.min(1, mouth));
  ellipse(ctx, 0, -119 + open * 3, 9 + smile * 3 - open * 1.5, 1.6 + open * 9, '#521a1d');
  if (open > 0.35) ellipse(ctx, 0, -114 + open * 6, 5.5, 3 * open, '#c4574b');
  if (smile > 0.25 && open < 0.2) {
    ctx.strokeStyle = '#521a1d';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -128, 13, 0.32 * Math.PI, 0.68 * Math.PI);
    ctx.stroke();
  }
  const lift = open * 2.4 + smile * 1.5;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    curve(ctx, [0, -139, 12, -141 - lift * 0.4, 24, -134 - lift, 37, -138 - lift, 33, -125 - lift * 0.6, 15, -121 - lift * 0.6, 0, -129 - lift * 0.3]);
    ctx.closePath();
    ctx.fillStyle = HAIR;
    ctx.fill();
    ctx.strokeStyle = HAIR_LINE;
    ctx.lineWidth = 1.7;
    curve(ctx, [4, -134, 13, -133 - lift * 0.4, 22, -128 - lift, 32, -134 - lift]);
    ctx.stroke();
    ctx.restore();
  }

  // gözler
  const closed = Math.max(blink, smile > 0.9 ? 0.86 : 0);
  for (const side of [-1, 1]) {
    const ex = side * 19, ey = -167;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, 11.5, Math.max(0.5, 11.5 * (1 - closed)), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fdf8ec';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ellipse(ctx, ex + lookX * 4.4 - side * 0.8, ey + lookY * 3.6 + 0.6, 5.8, 5.8, INK);
    ellipse(ctx, ex + lookX * 4.4 - side * 0.8 - 1.9, ey + lookY * 3.6 - 1.6, 1.8, 1.8, '#fdf8ec');
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (closed > 0.8) ctx.arc(ex, ey + 6, 11, Math.PI * 1.18, Math.PI * 1.82);
    else ctx.ellipse(ex, ey, 11.5, 11.5 * (1 - closed), 0, Math.PI * 1.04, Math.PI * 1.96);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 0.28 + smile * 0.25;
    ellipse(ctx, side * 34, -148, 8, 5, '#f08b55');
    ctx.globalAlpha = 1;
    // gür kaşlar
    const by = -184 - brow * 5;
    ctx.strokeStyle = HAIR;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(side * 8, by + 3 - Math.min(0, brow) * -7);
    ctx.quadraticCurveTo(side * 20, by - 6 - Math.max(0, brow) * 2, side * 33, by + 3 - Math.min(0, brow) * 7);
    ctx.stroke();
  }

  // kısa, geniş burun
  ellipse(ctx, -8, -148, 6, 5, SKIN);
  ellipse(ctx, 8, -148, 6, 5, SKIN);
  ellipse(ctx, 0, -151, 10.5, 9.5, SKIN_LIGHT);
  ctx.strokeStyle = SKIN_DARK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(-9.5, -148, 5.5, Math.PI * 0.4, Math.PI * 1.35);
  ctx.moveTo(15, -148);
  ctx.arc(9.5, -148, 5.5, 0 - Math.PI * 0.35, Math.PI * 0.6);
  ctx.stroke();

  if (laurel > 0.01) {
    ctx.globalAlpha = laurel;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const angle = -0.1 - i * 0.2;
        const lx = side * Math.cos(angle) * 53, ly = -178 + Math.sin(angle) * 33;
        for (const [turn, color] of [[0.55, '#6f8128'], [-0.45, '#94a83c']]) {
          const tilt = side > 0 ? angle - 1.57 + turn : Math.PI - (angle - 1.57 + turn);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(tilt);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(8, -5.5, 17 * laurel, 0);
          ctx.quadraticCurveTo(8, 5.5, 0, 0);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.restore();
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  limb(ctx, -57, -84, arm, weight('point'));
  ctx.restore();
}
