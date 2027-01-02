// Ana ekran: ortadaki çekirdek, yeni bir yolculuk başlatan düğmedir. Çevresindeki küçük düğmeler
// tek bir konu hakkında yalnızca bir parça yaptırır (bkz. solo.js).
import { h, s, icon, tone } from '../dom.js';
import { t } from '../i18n.js';
import { app, go } from '../app.js';
import { button, choices, confirm, report, toast } from '../ui.js';
import { call, onDrop } from '../api.js';
import { sfx } from '../audio.js';
import { backdrop } from '../backdrop.js';
import { Companion } from '../companion.js';
import { meter } from '../meter.js';
import { openSettings } from '../settings.js';
import { factory } from '../video/factory.js';
import { importCourse, isCourse } from '../course.js';
import { maker, openShare } from '../share.js';
import { isStudent, isTeacher } from '../roles.js';
import { PARTS } from '../parts.js';
import { KINDS } from '../solo.js';
import { discard } from './made.js';

export const streak = () => h('span', { class: `stat streak${app.streak ? '' : ' out'}`, title: t('stat.streak') }, icon('bolt', 20), app.streak);
export const purse = (xp) => h('span', { class: 'stat xp', title: t('stat.xp') }, icon('core', 21), h('b', null, xp));

/** Logodaki gibi yukarı çıkan beş ışıklı basamak; her biri dersin bir bölümünün rengindedir. */
const steps = () => s('svg', { class: 'five-steps', viewBox: '0 0 100 56', 'aria-hidden': 'true' },
  [44, 36, 28.5, 21.5, 15].map((half, i) => s('path', { d: `M${50 - half} ${51 - i * 10.5 + i * i * 0.35}h${half * 2}`, style: { '--i': i, '--tone': tone(PARTS[i].icon) } })));

/** Küçük düğmelerin merkezinin portalın merkezine uzaklığı, ekran yüksekliğinin yüzdesi olarak. */
const ORBIT = 29.5;

/** `shelf`: alttaki listede önce gösterilecek olan: journeys ya da made. */
export async function home({ shelf = 'journeys' } = {}) {
  app.journeys = await call('journeys');
  const sage = new Companion(Math.min(290, innerHeight * 0.32), { above: true });
  const student = isStudent();
  let stopDrop;
  const core = { x: 0.5, y: app.journeys.length ? 0.39 : 0.43, r: 0.215 };

  const start = h('button', {
    type: 'button', class: 'portal', data: { silent: '' }, style: { top: `${core.y * 100}%` },
    onclick: () => { sfx('journey'); if (student) importCourse(); else go('wizard'); },
    onpointerenter: () => { backdrop.nudge({ r: core.r * 1.06, glow: 1.5 }); sfx('hover'); },
    onpointerleave: () => backdrop.nudge({ r: core.r, glow: 1.1 }),
  }, steps(), h('span', { class: 'portal-text' }, t(student ? 'home.import' : isTeacher() ? 'home.start.teacher' : 'home.start')));

  const around = !student && h('nav', { class: 'orbit', 'aria-label': t('home.make'), style: { top: `${core.y * 100}%` } },
    Object.entries(KINDS).map(([kind, { icon: name, angle }], i) => {
      const turn = (angle * Math.PI) / 180;
      return h('button', {
        type: 'button', class: 'moon', title: t(`make.create.${kind}`), data: { silent: '' },
        style: { left: `${(Math.cos(turn) * ORBIT).toFixed(2)}vh`, top: `${(Math.sin(turn) * ORBIT).toFixed(2)}vh`, '--i': i, '--tone': tone(name) },
        onclick: () => { sfx('open'); go('make', { kind }); }, onpointerenter: () => sfx('hover'),
      }, icon(name, 30), h('span', null, t(`make.kind.${kind}`)));
    }));

  /** Silinen kart listeden kalkar; liste boşalınca öbürü gelir. */
  const forget = (journey) => { app.journeys = app.journeys.filter((j) => j !== journey); fill(); };
  const piece = (journey) => {
    const { kind } = journey.solo;
    return h('article', { class: 'journey-card panel' },
      h('button', { type: 'button', class: 'journey-open made-open', onclick: () => go('stage', { id: journey.id, stage: 0 }) },
        h('i', { class: 'made-icon', style: { '--tone': tone(KINDS[kind].icon) } }, icon(KINDS[kind].icon, 24)),
        h('h3', null, journey.title),
        h('p', { class: 'small muted' }, `${t(`make.kind.${kind}`)} · ${t(journey.ready ? 'made.state.ready' : journey.preparing ? 'made.state.working' : 'made.state.waiting')}`)),
      h('div', { class: 'journey-tools' }, button('', { kind: 'ghost', icon: 'trash', title: t('made.delete'), onclick: async () => { if (await discard(journey)) forget(journey); } })));
  };

  const card = (journey) => {
    if (journey.solo) return piece(journey);
    const bar = meter(Math.min(journey.stages, 20), t('path.progress'));
    const part = journey.open ? journey.ready : journey.done;
    bar.set(part / journey.stages);
    return h('article', { class: 'journey-card panel' },
      h('button', { type: 'button', class: 'journey-open', onclick: () => go('path', { id: journey.id }) },
        h('h3', null, journey.title),
        h('p', { class: 'small muted' }, journey.open ? t(part === journey.stages ? 'home.shareable' : 'home.preparing') : part === journey.stages ? t('home.finished') : t('gate.next', { stage: journey.next })),
        bar,
        h('span', { class: 'small' }, t(journey.open ? 'path.ready' : 'path.count', { done: part, n: journey.stages }))),
      h('div', { class: 'journey-tools' }, !student && button('', { kind: 'ghost', icon: 'share', title: t('share.open'), onclick: () => openShare(journey.id) }), button('', {
        kind: 'ghost', icon: 'trash', title: t('home.delete'),
        onclick: async () => {
          if (!await confirm(t('home.delete.title', { title: journey.title }), t('home.delete.text'), t('home.delete'), { danger: true })) return;
          try {
            maker.drop(journey.id);
            await factory.drop(journey.id);
            await call('delete_journey', { id: journey.id });
            forget(journey);
            toast(t('home.deleted'));
          } catch (error) { report(error); }
        },
      })));
  };

  const head = h('div'), row = h('div', { class: 'journey-row' });
  function fill() {
    const lists = { journeys: app.journeys.filter((j) => !j.solo), made: app.journeys.filter((j) => j.solo) };
    if (!lists[shelf].length) shelf = shelf === 'made' ? 'journeys' : 'made';
    const both = lists.journeys.length > 0 && lists.made.length > 0;
    head.replaceChildren(both
      ? choices([['journeys', t('home.journeys')], ['made', t('home.made')]], shelf, (id) => { shelf = id; row.replaceChildren(...lists[id].map(card)); }, { cls: 'shelves', label: t('home.list') })
      : h('h2', null, t(`home.${shelf}`)));
    row.replaceChildren(...lists[shelf].map(card));
    row.parentElement?.toggleAttribute('hidden', !app.journeys.length);
  }
  fill();

  const xp = app.journeys.reduce((sum, j) => sum + j.xp, 0);
  return {
    node: h('div', { class: `home${app.journeys.length ? ' busy-home' : ''}` },
      h('div', { class: 'topbar' },
        button(app.profile?.first_name ?? '', { kind: 'ghost', icon: 'back', title: t('mode.edit'), onclick: () => go('gate') }),
        h('span', { class: 'grow' }), !student && button(t('home.import'), { icon: 'save', onclick: () => importCourse() }), !isTeacher() && streak(), !isTeacher() && purse(xp),
        button('', { kind: 'ghost', icon: 'gear', title: t('settings.title'), onclick: openSettings })),
      start, around,
      h('div', { class: 'home-sage' }, sage.node),
      app.journeys.length > 0 && h('section', { class: 'journeys' },
        head, row)),
    scene: { ...core, glow: 1.1, ring: 1, floor: 1, horizon: 0.7, grid: 0.35, rain: 0.5, smoke: 0.35 },
    enter: () => {
      setTimeout(() => sage.say(t(student ? (app.journeys.length ? 'home.sage.student.again' : 'home.sage.student') : app.journeys.length ? 'home.sage.again' : 'home.sage.first')), 700);
      onDrop(({ type, paths }) => {
        if (type !== 'drop' || document.querySelector('dialog[open]')) return;
        const file = paths.find(isCourse);
        if (file) importCourse(file);
        else toast(t('import.other'), 'bad');
      }).then((stop) => { if (start.isConnected) stopDrop = stop; else stop(); });
    },
    leave: () => stopDrop?.(),
  };
}
