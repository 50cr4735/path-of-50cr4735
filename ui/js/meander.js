// Meander ilerleme çubuğu: ilerledikçe çizilen Yunan anahtarı.
import { s } from './dom.js';
import { meanderPath } from './shapes.js';

export { meanderPath };

/** `set(0..1)` ile güncellenir. */
export function meanderBar(units = 12, label = '') {
  const d = meanderPath(units);
  const line = (cls) => s('path', { d, class: cls, pathLength: 1 });
  const done = line('done');
  const node = s('svg', {
    class: 'meander-bar', viewBox: `-0.6 -0.6 ${units * 5 + 1.2} 5.2`,
    role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label,
  }, line('rest'), done);
  node.set = (value) => {
    const part = Math.min(1, Math.max(0, value));
    done.style.strokeDashoffset = 1 - part;
    done.style.opacity = part > 0 ? 1 : 0;
    node.setAttribute('aria-valuenow', Math.round(part * 100));
  };
  node.set(0);
  return node;
}
