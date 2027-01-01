// İlerleme çubuğu: soldan sağa dolan enerji hücreleri.
import { h } from './dom.js';

/** `cells`: kaç hücreye bölüneceği. `set(0..1)` ile güncellenir. */
export function meter(cells = 12, label = '') {
  const fill = h('i', { class: 'fill' });
  const node = h('div', {
    class: 'meter', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label,
  }, h('i', { class: 'track' }), fill, h('i', { class: 'tip' }));
  // Hücreler hafif yatık paralelkenarlardır; maske bir hücreyi tekrarlar.
  const cell = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M7 0H100L93 100H0z"/></svg>';
  node.style.setProperty('--cells', `url('data:image/svg+xml,${encodeURIComponent(cell)}') 0 0 / ${100 / cells}% 100% repeat-x`);
  node.set = (value) => {
    const part = Math.min(1, Math.max(0, value));
    node.style.setProperty('--value', part);
    node.classList.toggle('live', part > 0 && part < 1);
    node.setAttribute('aria-valuenow', Math.round(part * 100));
  };
  node.set(0);
  return node;
}
