// Örnek derslerin film ve oyunlarında ortak olan çizimler; programın başına eklenir.
/** Saksıdaki bitki: `grow` boyu, `water` toprağın üstündeki su, `spill` taşan su, `droop` boynunun bükülmesi. */
const pot = (x, y = 420) => new Drawing((g, me, { time }) => {
  const { grow, water, spill, droop } = me, tall = 60 + 190 * grow, sway = Math.sin(time * 1.3 + x) * 5;
  const tip = { x: droop * 78 + sway, y: 40 - tall + droop * tall * 0.55 }, bend = { x: -droop * 8 + sway * 0.4, y: 40 - tall * (0.75 + droop * 0.35) };
  const along = (p) => ({ x: 2 * p * (1 - p) * bend.x + p * p * tip.x, y: (1 - p) ** 2 * 40 + 2 * p * (1 - p) * bend.y + p * p * tip.y });
  const green = blend('teal', '#8a7a3a', droop * 0.8);
  g.strokeStyle = green;
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i <= 24; i++) { const q = along(i / 24); g.lineTo(q.x, q.y); }
  g.stroke();
  const leaves = 2 + Math.floor(grow * 6);
  for (let i = 0; i < leaves; i++) {
    const p = (i + 1.2) / (leaves + 1), q = along(p), side = i % 2 ? 1 : -1, big = (34 + 22 * grow) * (1.1 - p * 0.5);
    g.save();
    g.translate(q.x, q.y);
    g.rotate(side * (0.5 + droop * 1.1) + (side < 0 ? Math.PI : 0));
    g.fillStyle = fade(green, 0.75);
    g.beginPath();
    g.ellipse(big * 0.75, 0, big * 0.75, big * 0.3, 0, 0, 7);
    g.fill();
    g.restore();
  }
  if (grow > 0.75) {
    const k = clamp((grow - 0.75) * 4);
    glow(g, tip.x, tip.y, 80 * k, 'amber', 0.7);
    for (let i = 0; i < 8; i++) sphere(g, tip.x + Math.cos(i * 0.785) * 22 * k, tip.y + Math.sin(i * 0.785) * 22 * k, 13 * k, 'amber');
    sphere(g, tip.x, tip.y, 13 * k, 'orange');
  }
  g.fillStyle = blend('#1a1206', 'blue', clamp(water) * 0.25);
  g.beginPath();
  g.ellipse(0, 42, 88, 13, 0, 0, 7);
  g.fill();
  if (water > 0.02) {
    g.fillStyle = fade('blue', 0.75);
    g.beginPath();
    g.ellipse(0, 42 - water * 12, 90 + water * 3, 13 * clamp(water * 3), 0, 0, 7);
    g.fill();
  }
  g.fillStyle = blend('#07111f', 'violet', 0.34);
  g.strokeStyle = fade('violet', 0.9);
  g.lineWidth = 3;
  g.beginPath();
  for (const [a, b] of [[-96, 44], [96, 44], [70, 158], [-70, 158]]) g.lineTo(a, b);
  g.closePath();
  g.fill();
  g.stroke();
  if (spill < 0.02) return;
  g.fillStyle = fade('blue', 0.6);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * 92, 36);
    g.quadraticCurveTo(side * 116, 50, side * (96 - 14 * spill), 44 + 114 * spill);
    g.lineTo(side * (78 - 8 * spill), 44 + 114 * spill);
    g.quadraticCurveTo(side * 92, 60, side * 84, 44);
    g.fill();
  }
  g.beginPath();
  g.ellipse(0, 160, 60 + 120 * spill, 14 * spill, 0, 0, 7);
  g.fill();
}, { x, y, width: 260, height: 380, grow: 0.25, water: 0, spill: 0, droop: 0 });

const stretch = (g, points, tint, thick) => {
  g.strokeStyle = tint;
  g.lineWidth = thick;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
};
/** Su borusu; `cut` 1 olunca ortasından ayrılır. */
const tube = (x, y) => new Drawing((g, me) => {
  for (const [from, to] of [[-370, -me.cut * 44], [me.cut * 44, 370]]) {
    g.fillStyle = fade('blue', 0.16);
    g.fillRect(from, -34, to - from, 68);
    stretch(g, [[from, -34], [to, -34]], fade('blue', 0.9), 5);
    stretch(g, [[from, 34], [to, 34]], fade('blue', 0.9), 5);
  }
}, { x, y, width: 740, height: 80, cut: 0 });
/** Kablo; o da `cut` ile ayrılır. */
const cable = (x, y) => new Drawing((g, me) => {
  for (const [from, to] of [[-370, -me.cut * 44], [me.cut * 44, 300]]) stretch(g, [[from, 0], [to, 0]], fade('orange', 0.55), 12);
}, { x, y, width: 740, height: 40, cut: 0 });
/** Kesik borudan dökülen su; `pour` ne kadar aktığı. */
const pour = (x, y) => new Drawing((g, me, { time }) => {
  for (let i = 0; i < 26; i++) {
    const p = (time * 1.1 + i / 26) % 1, side = i % 2 ? 1 : -1;
    if (p < me.pour) sphere(g, side * (38 - p * 22) + Math.sin(i * 7) * 9, -20 + p * p * 190, 9 * (1 - p * 0.3), 'blue');
  }
}, { x, y, width: 90, height: 190, pour: 0, z: 3 });
