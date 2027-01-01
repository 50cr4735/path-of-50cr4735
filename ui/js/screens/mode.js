// Mod seçimi: ekran yan yana üç kapıya bölünür (öğrenci, öğretmen, normal).
import { h, s, icon } from '../dom.js';
import { t } from '../i18n.js';
import { app, go } from '../app.js';
import { button } from '../ui.js';
import { sfx } from '../audio.js';
import { backdrop } from '../backdrop.js';
import { ROLES, ROLE_ICONS } from '../roles.js';
import { languagePicker, sourceBar } from './gate.js';

// Kapıların hologramları: [çizgiler, vurgular, dolgular]
const ART = {
  student: ['M60 14L8 40l52 26 52-26zM28 51v28c0 10 14 18 32 18s32-8 32-18V51', 'M104 45v34M104 79l-6 15h12z', 'M60 27L33 40l27 13 27-13z'],
  teacher: ['M14 14h92v56H14zM60 70v10M26 110a11 11 0 0122 0M49 110a11 11 0 0122 0M72 110a11 11 0 0122 0', 'M27 56l16-17 13 10 22-24M67 25h11v11', 'M37 86a6 6 0 110 12 6 6 0 010-12zM60 86a6 6 0 110 12 6 6 0 010-12zM83 86a6 6 0 110 12 6 6 0 010-12z'],
  normal: ['M8 106h26V84h26V62h26V40h26', 'M99 40V10', 'M99 10l-24 9 24 9z'],
};
const art = (role) => s('svg', { class: 'hologram', viewBox: '0 0 120 120', 'aria-hidden': 'true' },
  ['lines', 'accent', 'fill'].map((cls, i) => s('path', { class: cls, d: ART[role][i] })));

export function mode({ draft } = {}) {
  const known = app.profile;
  const door = (role, i) => h('button', {
    type: 'button', class: `door ${role}${known?.role === role ? ' chosen' : ''}`, data: { silent: '' }, style: { '--i': i },
    onclick: () => { sfx('journey'); go('gate', { edit: Boolean(known), role, draft }); },
    onpointerenter: () => { sfx('hover'); backdrop.nudge({ x: (i + 0.5) / 3, glow: 1.3 }); },
    onpointerleave: () => backdrop.nudge({ x: 0.5, glow: 0.8 }),
  },
  h('span', { class: 'door-art' }, art(role)),
  h('span', { class: 'door-text' },
    h('b', null, t(`mode.${role}`)),
    h('span', { class: 'door-about' }, t(`mode.${role}.about`)),
    h('span', { class: 'door-points' }, t(`mode.${role}.points`).split('|').map((point) => h('span', null, icon('check', 18), point)))),
  h('span', { class: 'door-go' }, icon(ROLE_ICONS[role], 22), t(known?.role === role ? 'mode.current' : 'mode.choose')));

  return {
    node: h('div', { class: 'mode' },
      h('header', { class: 'mode-head' },
        known && button(t('common.back'), { kind: 'ghost', icon: 'back', onclick: () => go('gate') }),
        h('h1', null, t('mode.title')), languagePicker()),
      h('div', { class: 'doors' }, ROLES.map(door)),
      h('footer', { class: 'mode-foot' }, sourceBar())),
    scene: { x: 0.5, y: 0.45, r: 0.34, glow: 0.8, floor: 1, horizon: 0.78, grid: 0.6, rain: 0.45, smoke: 0.35 },
    keep: () => ({ draft }),
  };
}
