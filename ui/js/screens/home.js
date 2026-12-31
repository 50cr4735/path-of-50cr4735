// Ana ekran: güneş, yeni bir yolculuk başlatan düğmedir.
import { h, s, icon } from '../dom.js';
import { t } from '../i18n.js';
import { app, go } from '../app.js';
import { button, confirm, report, toast } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { sky } from '../sky.js';
import { Companion } from '../companion.js';
import { meanderBar } from '../meander.js';
import { openSettings } from '../settings.js';
import { factory } from '../video/factory.js';

const SUN = { sunX: 0.5, sunY: 0.4, sunR: 0.225 };

export const lamp = () => h('span', { class: `stat lamp${app.streak ? '' : ' out'}`, title: t('stat.streak') }, icon('lamp', 24), app.streak);
export const purse = (xp) => h('span', { class: 'stat coin', title: t('stat.xp') }, icon('coin', 24), h('b', null, xp));

export async function home() {
  app.journeys = await call('journeys');
  const sage = new Companion(Math.min(230, innerHeight * 0.27), { above: true });

  const rays = s('svg', { class: 'rays', viewBox: '-100 -100 200 200', 'aria-hidden': 'true' },
    s('circle', { r: 88, class: 'ring' }),
    s('path', { d: Array.from({ length: 36 }, (_, i) => {
      const a = (i * Math.PI) / 18, r = i % 3 ? 95 : 99;
      return `M${Math.cos(a) * 91} ${Math.sin(a) * 91}L${Math.cos(a) * r} ${Math.sin(a) * r}`;
    }).join('') }));
  const start = h('button', {
    type: 'button', class: 'sun', data: { silent: '' },
    onclick: () => { sfx('journey'); go('wizard'); },
    onpointerenter: () => { sky.to({ sunR: SUN.sunR * 1.05 }); sfx('hover'); },
    onpointerleave: () => sky.to({ sunR: SUN.sunR }),
  }, rays, h('span', { class: 'sun-text' }, t('home.start')));

  const card = (journey) => {
    const bar = meanderBar(16, t('path.progress'));
    bar.set(journey.done / journey.stages);
    const node = h('article', { class: 'journey-card panel' },
      h('button', { type: 'button', class: 'journey-open', onclick: () => go('path', { id: journey.id }) },
        h('h3', null, journey.title),
        h('p', { class: 'small muted' }, journey.done === journey.stages ? t('home.finished') : t('gate.next', { stage: journey.next })),
        bar,
        h('span', { class: 'small' }, t('path.count', { done: journey.done, n: journey.stages }))),
      button('', {
        kind: 'ghost', icon: 'trash', title: t('home.delete'),
        onclick: async () => {
          if (!await confirm(t('home.delete.title', { title: journey.title }), t('home.delete.text'), t('home.delete'), { danger: true })) return;
          try {
            await factory.drop(journey.id);
            await call('delete_journey', { id: journey.id });
            node.remove();
            app.journeys = app.journeys.filter((j) => j !== journey);
            toast(t('home.deleted'));
          } catch (error) { report(error); }
        },
      }));
    return node;
  };

  const xp = app.journeys.reduce((sum, j) => sum + j.xp, 0);
  return {
    node: h('div', { class: 'home' },
      h('div', { class: 'topbar' },
        button(app.profile?.first_name ?? '', { kind: 'ghost', icon: 'back', title: t('gate.edit'), onclick: () => go('gate') }),
        h('span', { class: 'grow' }), lamp(), purse(xp),
        button('', { kind: 'ghost', icon: 'gear', title: t('settings.title'), onclick: openSettings })),
      start,
      h('div', { class: 'home-sage' }, sage.node),
      app.journeys.length > 0 && h('section', { class: 'journeys' },
        h('h2', null, t('home.journeys')),
        h('div', { class: 'journey-row' }, app.journeys.map(card)))),
    sky: { day: 0.5, sea: 0.7, ...SUN, dim: 0, lift: 0 },
    land: { sea: 0.7, ship: 0.335, shore: app.journeys.length ? 38 : 25, hills: true, temple: true, grove: true },
    enter: () => setTimeout(() => sage.say(app.journeys.length ? t('home.sage.again') : t('home.sage.first'), { pose: 'point' }), 700),
  };
}
