// Bir basamak bitince: yanan defne çelengi, sayan puan ve yaprak yağmuru.
import { h, icon, wait } from './dom.js';
import { t } from './i18n.js';
import { button, countUp, dialog } from './ui.js';
import { sfx } from './audio.js';
import { cores, leaves } from './fx.js';
import { laurel } from './laurel.js';

/** `last`: yolculuğun son basamağı mı? */
export async function celebrateStage({ number, title, gained, streak, last }) {
  const xp = h('b', null, 0);
  const purse = h('div', { class: 'gain' }, h('span', { class: 'row' }, icon('core', 32), xp), h('small', null, t('stat.xp.short')));
  const wreath = h('div', { class: 'wreath' }, laurel(), h('b', null, number));
  const shown = dialog((close) => [
    wreath,
    h('h1', null, last ? t('celebrate.journey') : t('celebrate.stage')),
    h('p', { class: 'muted' }, title),
    h('div', { class: 'tallies' }, purse, h('div', { class: 'days' }, h('span', { class: 'row' }, icon('bolt', 30), h('b', null, streak)), h('small', null, t('stat.streak')))),
    button(last ? t('celebrate.summit') : t('celebrate.up'), { kind: 'primary big', icon: 'next', onclick: () => close() }),
  ], { cls: 'celebration', closable: false });
  sfx('fanfare');
  await wait(700);
  leaves(80);
  cores(wreath, purse, 14);
  await wait(900);
  sfx('core');
  countUp(xp, gained, { format: (n) => `+${n}` });
  return shown;
}
