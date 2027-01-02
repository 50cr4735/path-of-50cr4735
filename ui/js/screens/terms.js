// Terimler: yolculuk boyunca biriken terimler, yabancı sözler, formüller ve adlar.
// Listeden quiz kurulur; bilinen terimin ışıkları yanar, hepsi yanınca öğrenilmiş sayılır.
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { go } from '../app.js';
import { button, choices, dialog } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { TERM_KINDS, kindIcon } from '../terms.js';

const COUNTS = [5, 10, 20];

/** `from`: listenin açıldığı basamak; geri düğmesi oraya döner. */
export async function terms({ id, from }) {
  const [journey, { entries, growing, least, known }] = await Promise.all([call('get_journey', { id }), call('journey_terms', { id })]);
  const back = () => (from === undefined ? go('path', { id }) : go('stage', { id, stage: from }));
  const kinds = Object.keys(TERM_KINDS).filter((kind) => entries.some((entry) => entry.kind === kind));
  let kind = 'all', hidden = false;

  const lights = (level) => h('span', { class: 'term-level', role: 'img', 'aria-label': t('terms.level', { n: level, of: known }), title: t('terms.level', { n: level, of: known }) },
    Array.from({ length: known }, (_, i) => h('i', { class: i < level ? 'on' : '' })));
  const cards = entries.map((entry) => {
    const meaning = h('p', { class: 'term-meaning' }, entry.meaning);
    const node = h('article', {
      class: `term-card kind-${entry.kind}${entry.level >= known ? ' known' : ''}`,
      onclick: () => { if (hidden) { node.classList.toggle('shown'); sfx('hover'); } },
    },
    h('header', null, kindIcon(entry.kind, 20), h('b', { class: 'selectable' }, entry.term), lights(entry.level)),
    meaning,
    h('button', { type: 'button', class: 'term-stage', title: journey.stages[entry.stage].title, onclick: (event) => { event.stopPropagation(); go('stage', { id, stage: entry.stage }); } },
      t('path.step', { n: entry.stage + 1 })));
    return { entry, node, text: `${entry.term} ${entry.meaning}`.toLocaleLowerCase(journey.language) };
  });

  const list = h('div', { class: 'term-list' }, cards.map(({ node }) => node));
  const nothing = h('p', { class: 'term-none muted', hidden: true }, t('terms.none'));
  const search = h('input', { type: 'search', class: 'term-search', placeholder: t('terms.search'), 'aria-label': t('terms.search'), spellcheck: 'false', oninput: () => filter() });
  function filter() {
    const wanted = search.value.trim().toLocaleLowerCase(journey.language);
    let shown = 0;
    for (const { entry, node, text } of cards) {
      node.hidden = !((kind === 'all' || entry.kind === kind) && text.includes(wanted));
      shown += !node.hidden;
    }
    nothing.hidden = shown > 0;
  }
  const count = (one) => entries.filter((entry) => one === 'all' || entry.kind === one).length;
  const tabs = kinds.length > 1 && choices(['all', ...kinds].map((one) => [one, one !== 'all' && kindIcon(one, 18), t(`terms.kind.${one}`), h('small', null, count(one))]),
    kind, (one) => { kind = one; filter(); }, { cls: 'term-kinds', label: t('terms.kinds') });
  const cover = button(t('terms.hide'), {
    kind: 'glass', icon: 'eye', 'aria-pressed': 'false', onclick: () => {
      hidden = !hidden;
      list.classList.toggle('hiding', hidden);
      for (const { node } of cards) node.classList.remove('shown');
      cover.setAttribute('aria-pressed', hidden);
      cover.lastChild.textContent = t(hidden ? 'terms.show' : 'terms.hide');
    },
  });

  /** Neyin, kaç soruyla sorulacağı. */
  const setUp = () => dialog((close) => {
    let chosen = kind, size = 10;
    const weak = h('input', { type: 'checkbox', onchange: () => draw() });
    const note = h('p', { class: 'small muted', role: 'status' });
    const start = button(t('terms.quiz.start'), { kind: 'primary', icon: 'quiz', onclick: () => close({ kinds: chosen === 'all' ? [] : [chosen], weak: weak.checked, count: size }) });
    const fits = () => entries.filter((entry) => (chosen === 'all' || entry.kind === chosen) && !(weak.checked && entry.level >= known)).length;
    function draw() {
      const n = fits();
      start.disabled = !n;
      note.textContent = n ? t('terms.quiz.count', { n: Math.min(n, size) }) : t('terms.quiz.empty');
    }
    draw();
    return [
      h('h2', null, t('terms.quiz')), h('p', { class: 'muted' }, t('terms.quiz.text')),
      kinds.length > 1 && h('div', { class: 'stack' }, h('b', null, t('terms.quiz.what')),
        choices(['all', ...kinds].map((one) => [one, one !== 'all' && kindIcon(one, 18), t(`terms.kind.${one}`)]), chosen, (one) => { chosen = one; draw(); }, { cls: 'term-kinds', label: t('terms.quiz.what') })),
      h('div', { class: 'stack' }, h('b', null, t('terms.quiz.size')),
        choices(COUNTS.map((n) => [n, String(n)]), size, (n) => { size = n; draw(); }, { label: t('terms.quiz.size') })),
      h('label', { class: 'switch' }, weak, h('span', null, t('terms.quiz.weak'))),
      note,
      h('div', { class: 'row end' }, button(t('common.cancel'), { kind: 'ghost', onclick: () => close() }), start),
    ].filter(Boolean);
  }, { cls: 'term-quiz' }).then((terms) => terms && go('quiz', { id, terms: { ...terms, from } }));

  const learned = entries.filter((entry) => entry.level >= known).length;
  const few = entries.length < least;
  const body = entries.length
    ? [h('div', { class: 'term-tools' }, tabs, h('span', { class: 'grow' }), search, cover),
      h('div', { class: 'term-scroll', tabindex: 0 }, list, nothing, growing && h('p', { class: 'term-more muted small' }, t('terms.more')))]
    : [h('div', { class: 'term-empty' }, icon('terms', 76), h('h2', null, t('terms.empty')), h('p', { class: 'muted' }, t(growing ? 'terms.empty.text' : 'terms.empty.old')))];

  return {
    node: h('div', { class: 'terms' },
      h('header', { class: 'topbar' },
        button('', { kind: 'ghost', icon: 'back', title: t('common.back'), onclick: back }),
        h('div', { class: 'path-title' }, h('b', null, t('terms.title')), h('small', null, entries.length ? `${journey.title} · ${t('terms.learned', { done: learned, n: entries.length })}` : journey.title)),
        h('span', { class: 'grow' }),
        entries.length > 0 && button(t('terms.quiz'), { kind: 'primary', icon: 'quiz', disabled: few, title: few ? t('terms.few', { n: least }) : undefined, onclick: setUp })),
      body),
    scene: { y: 0.3, glow: 0.5, grid: 0.4, rain: 0.35, smoke: 0.2, dim: 0.4 },
    keep: () => ({ id, from }),
    enter: () => sfx('page'),
  };
}
