// Bir basamak bitince: çizilen defne çelengi, sayan puan ve yaprak yağmuru.
import { h, s, icon, wait } from './dom.js';
import { t } from './i18n.js';
import { button, countUp, dialog } from './ui.js';
import { sfx } from './audio.js';
import { coins, leaves } from './fx.js';

function wreath() {
  const leaf = (angle, side, i) => {
    const r = 82, x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    const turn = (angle * 180) / Math.PI + (side > 0 ? -90 : 90);
    return [34, -34].map((tilt) => s('path', {
      d: 'M0 0Q14-11 30 0 14 11 0 0Z', class: tilt > 0 ? 'leaf-a' : 'leaf-b',
      transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(turn + tilt).toFixed(1)})`, style: { 'animation-delay': `${200 + i * 70}ms` },
    }));
  };
  const branch = (side) => Array.from({ length: 11 }, (_, i) => leaf(Math.PI / 2 - side * (0.28 + i * 0.235), side, i));
  return s('svg', { class: 'wreath', viewBox: '-125 -125 250 250', 'aria-hidden': 'true' },
    s('path', { class: 'stem', pathLength: 1, d: 'M0 84A84 84 0 0 1 -34 -76' }), s('path', { class: 'stem', pathLength: 1, d: 'M0 84A84 84 0 0 0 34 -76' }),
    branch(1), branch(-1));
}

/** `last`: yolculuğun son basamağı mı? */
export async function celebrateStage({ number, title, gained, streak, last }) {
  const xp = h('b', null, 0);
  const purse = h('div', { class: 'gold' }, h('span', { class: 'row' }, icon('coin', 34), xp), h('small', null, t('stat.xp.short')));
  const shown = dialog((close) => [
    h('div', { class: 'wreath-box' }, wreath(), h('b', { class: 'wreath-number' }, number)),
    h('h1', null, last ? t('celebrate.journey') : t('celebrate.stage')),
    h('p', { class: 'muted' }, title),
    h('div', { class: 'tallies' }, purse, h('div', { class: 'clay' }, h('span', { class: 'row' }, icon('lamp', 34), h('b', null, streak)), h('small', null, t('stat.streak')))),
    button(last ? t('celebrate.summit') : t('celebrate.up'), { kind: 'gold big', icon: 'next', onclick: () => close() }),
  ], { cls: 'celebration', closable: false });
  sfx('fanfare');
  await wait(700);
  leaves(80);
  const box = document.querySelector('.celebration .wreath-box');
  if (box) coins(box, purse, 14);
  await wait(900);
  sfx('coin');
  countUp(xp, gained, { format: (n) => `+${n}` });
  return shown;
}
