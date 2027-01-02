// Ders notu: PDF'nin ekranda okunan koyu sayfaları. Dosyanın kendisi dışarıda açılabilir ya da kaydedilebilir.
import { h, clamp } from '../dom.js';
import { t } from '../i18n.js';
import { earn, go } from '../app.js';
import { button, busy, report, toast } from '../ui.js';
import { asset, call } from '../api.js';
import { sfx } from '../audio.js';
import { meter } from '../meter.js';
import { rewritable, rewrite } from '../remake.js';
import { announceTerms, kindIcon } from '../terms.js';

const ZOOMS = [0.7, 0.85, 1, 1.2, 1.45];

export async function notes({ id, stage }) {
  const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
  if (!view.pages.length) return go('stage', { id, stage });
  const info = journey.stages[stage];
  const act = (action) => call('lesson_action', { id, stage, kind: 'pdf', action })
    .then((done) => { if (done && action === 'save') toast(t('reader.saved'), 'good'); }).catch(report);
  const progress = meter(Math.max(6, view.pages.length * 3), t('reader.progress'));
  const pages = view.pages.map((path, i) => h('div', { class: 'page' }, h('img', { src: asset(path), alt: t('reader.page', { n: i + 1 }), draggable: 'false' })));
  let zoom = 2;
  const desk = h('div', { class: 'desk', tabindex: 0 }, pages);

  const setZoom = (step) => {
    const at = desk.scrollTop / desk.scrollHeight;
    zoom = clamp(zoom + step, 0, ZOOMS.length - 1);
    desk.style.setProperty('--zoom', ZOOMS[zoom]);
    desk.scrollTop = at * desk.scrollHeight;
  };

  const finish = button(info.notes_done ? t('common.back') : t('reader.done'), {
    kind: 'primary big', icon: 'check',
    onclick: () => busy(finish, async () => {
      if (info.notes_done) return go('stage', { id, stage });
      try {
        const reward = await earn('complete_part', { id, stage, part: 'notes' });
        sfx('correct');
        announceTerms(journey, stage, info);
        return await go('stage', { id, stage, gained: reward.gained });
      } catch (error) { return report(error); }
    }),
  });
  desk.append(h('div', { class: 'desk-end' }, h('p', null, t('reader.end')), finish));

  const terms = view.notes?.glossary ?? [];
  const glossary = h('aside', { class: 'glossary panel', hidden: true },
    h('h3', null, t('reader.glossary')), h('dl', { class: 'selectable' }, terms.flatMap(({ term, meaning, kind }) => [h('dt', null, kindIcon(kind || 'term', 17), term), h('dd', null, meaning)])));

  const scrolled = () => progress.set(desk.scrollTop / Math.max(1, desk.scrollHeight - desk.clientHeight));
  desk.addEventListener('scroll', scrolled, { passive: true });

  return {
    node: h('div', { class: 'reader' },
      h('header', { class: 'topbar bar-solid' },
        button('', { kind: 'ghost', icon: 'back', title: t('common.back'), onclick: () => go('stage', { id, stage }) }),
        h('b', { class: 'bar-title' }, info.title),
        h('div', { class: 'grow' }, progress),
        button('−', { kind: 'ghost', title: t('reader.smaller'), onclick: () => setZoom(-1) }),
        button('+', { kind: 'ghost', title: t('reader.larger'), onclick: () => setZoom(1) }),
        terms.length > 0 && button(t('reader.glossary'), { kind: 'ghost', onclick: () => { glossary.hidden = !glossary.hidden; } }),
        rewritable() && button('', { kind: 'ghost', icon: 'image', title: t('remake.pdf'), onclick: () => rewrite(id, stage, 'pdf') }),
        button(t('reader.open'), { icon: 'open', onclick: () => act('open') }),
        button(t('common.save'), { icon: 'save', onclick: () => act('save') })),
      desk, glossary),
    scene: { y: 0.3, glow: 0.5, grid: 0.4, rain: 0.35, smoke: 0.2, dim: 0.45 },
    keep: () => ({ id, stage }),
    enter: () => { desk.focus(); sfx('page'); scrolled(); },
  };
}
