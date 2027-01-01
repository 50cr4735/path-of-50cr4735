// Neon defne çelengi: 50cr4735'in başındakinin eşi. Tören ekranında ve yolun zirvesinde.
import { s } from './dom.js';

const LEAF = 'M0 0Q14-11 30 0 14 11 0 0Z';
const VEIN = 'M0 0H24';

export function laurel() {
  const leaf = (angle, side, i) => {
    const r = 82, x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    const turn = (angle * 180) / Math.PI + (side > 0 ? -90 : 90);
    return [34, -34].map((tilt) => s('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(turn + tilt).toFixed(1)})` },
      s('g', { class: 'leaf', style: { 'animation-delay': `${200 + i * 70}ms` } }, s('path', { d: LEAF }), s('path', { d: VEIN }))));
  };
  const branch = (side) => Array.from({ length: 11 }, (_, i) => leaf(Math.PI / 2 - side * (0.28 + i * 0.235), side, i));
  return s('svg', { class: 'laurel', viewBox: '-125 -125 250 250', 'aria-hidden': 'true' },
    s('path', { class: 'stem', pathLength: 1, d: 'M0 84A84 84 0 0 1 -34 -76' }), s('path', { class: 'stem', pathLength: 1, d: 'M0 84A84 84 0 0 0 34 -76' }),
    branch(1), branch(-1));
}
