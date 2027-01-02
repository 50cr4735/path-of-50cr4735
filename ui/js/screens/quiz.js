// Quiz: beş enerji hücresi, artan seri ve yanlışların geri geldiği soru kuyruğu.
// `terms` verilirse sorular basamaktan değil, yolculuğun terim listesinden gelir.
// Yanıtlar Rust tarafında denetlenir; doğru yanıt buraya ancak denetimden sonra gelir.
import { h, icon, rich, wait } from '../dom.js';
import { t } from '../i18n.js';
import { calm, earn, go } from '../app.js';
import { button, busy, confirm, countUp, report } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { burst, leaves } from '../fx.js';
import { Companion } from '../companion.js';
import { backdrop } from '../backdrop.js';
import { meter } from '../meter.js';

const CELLS = 5;
const PRAISE = 5;

/** Karanlıkta başlar; her doğru yanıtla arkadaki çekirdek biraz daha parlar. */
const power = (part) => ({ x: 0.5, y: 0.36, r: 0.3, glow: 0.35 + part * 1.1, ring: part * 0.8, grid: 0.5, rain: 0.35 + part * 0.2, smoke: 0.3, dim: 0.12 });

/** Öğeler yeni yerlerine süzülür (FLIP). */
function moveSmoothly(nodes, change) {
  const before = new Map(nodes.map((node) => [node, node.getBoundingClientRect()]));
  change();
  if (calm()) return;
  for (const [node, from] of before) {
    const to = node.getBoundingClientRect();
    if (from.left === to.left && from.top === to.top) continue;
    node.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
}

/** Denetimden sonra doğru şıklar yeşile, yanlış seçilenler kırmızıya döner. */
const marker = (slabs, values) => (solution) => slabs.forEach((slab, i) => {
  const right = solution.includes(values[i]);
  slab.classList.toggle('truth', right);
  slab.classList.toggle('untruth', !right && slab.getAttribute('aria-checked') === 'true');
});

// Her soru türü: { node, answers(): string[] | null (eksikse), keys?: sayı tuşuyla seçilenler }
const KINDS = {
  choice(question, changed, multi = false) {
    const picked = new Set();
    const slabs = question.options.map((option, i) => h('button', {
      type: 'button', class: 'slab', role: multi ? 'checkbox' : 'radio', 'aria-checked': 'false',
      onclick: () => {
        if (multi) { if (!picked.delete(option)) picked.add(option); } else { picked.clear(); picked.add(option); }
        slabs.forEach((slab, j) => slab.setAttribute('aria-checked', picked.has(question.options[j])));
        changed();
      },
    }, h('kbd', null, i + 1), h('span', null, rich(option))));
    const long = question.options.some((option) => option.length > 44);
    return { node: h('div', { class: `slabs${long || slabs.length < 4 ? ' single' : ''}`, role: multi ? 'group' : 'radiogroup' }, slabs), answers: () => (picked.size ? [...picked] : null), keys: slabs, mark: marker(slabs, question.options) };
  },
  multi: (question, changed) => KINDS.choice(question, changed, true),
  truefalse(question, changed) {
    let value = null;
    const slabs = ['true', 'false'].map((id, i) => h('button', {
      type: 'button', class: `slab verdict-${id}`, role: 'radio', 'aria-checked': 'false',
      onclick: () => { value = id; slabs.forEach((slab, j) => slab.setAttribute('aria-checked', i === j)); changed(); },
    }, h('kbd', null, i + 1), icon(id === 'true' ? 'check' : 'close', 34), h('span', null, t(`quiz.${id}`))));
    return { node: h('div', { class: 'slabs duo', role: 'radiogroup' }, slabs), answers: () => (value ? [value] : null), keys: slabs, mark: marker(slabs, ['true', 'false']) };
  },
  blank(question, changed) {
    const slots = Array.from({ length: question.blanks }, () => h('span', { class: 'gap' }));
    const bank = h('div', { class: 'bank' });
    const tiles = question.options.map((word, i) => {
      const home = h('span', { class: 'tile-home' });
      const tile = h('button', {
        type: 'button', class: 'tile',
        onclick: () => moveSmoothly([tile], () => {
          if (tile.parentNode !== home) home.append(tile);
          else slots.find((slot) => !slot.firstChild)?.append(tile);
          changed();
        }),
      }, word);
      tile.dataset.word = i;
      home.append(tile);
      bank.append(home);
      return tile;
    });
    // Yuva genişliği doğru yanıtı ele vermesin: hepsi en uzun sözcüğe göre.
    const widest = Math.max(...question.options.map((word) => word.length));
    slots.forEach((slot) => slot.style.setProperty('--w', `${Math.min(14, widest * 0.62 + 2)}em`));
    const text = question.prompt.split('___').flatMap((part, i) => (i ? [slots[i - 1], ...rich(part)] : rich(part)));
    return {
      prompt: h('p', { class: 'cloze' }, text), node: bank, keys: tiles,
      answers: () => (slots.every((slot) => slot.firstChild) ? slots.map((slot) => question.options[slot.firstChild.dataset.word]) : null),
    };
  },
  order(question, changed) {
    const chosen = h('ol', { class: 'ordered' });
    const bank = h('div', { class: 'bank column' });
    const texts = new Map();
    const tiles = question.options.map((text) => {
      const row = h('li', null, h('button', {
        type: 'button', class: 'tile wide',
        onclick: () => moveSmoothly([...chosen.children, ...bank.children].map((li) => li.firstChild), () => {
          (row.parentNode === chosen ? bank : chosen).append(row);
          changed();
        }),
      }, rich(text)));
      texts.set(row, text);
      return row;
    });
    bank.append(...tiles);
    return {
      node: h('div', { class: 'order-box' }, h('div', null, h('small', null, t('quiz.order.answer')), chosen), h('div', null, h('small', null, t('quiz.order.bank')), bank)),
      answers: () => (bank.children.length ? null : [...chosen.children].map((row) => texts.get(row))),
      get keys() { return [...bank.children].map((li) => li.firstChild); },
    };
  },
  match(question, changed) {
    const pairs = new Map();
    let active = null;
    const make = (text, side, i) => h('button', { type: 'button', class: 'tile wide', onclick: () => pick(side, i) }, rich(text));
    const lefts = question.lefts.map((text, i) => make(text, 'left', i));
    const rights = question.rights.map((text, i) => make(text, 'right', i));
    const ownerOf = (right) => [...pairs].find(([, value]) => value === right)?.[0];
    function pick(side, i) {
      // Eşleşmiş bir karta dokunmak eşleşmeyi bozar.
      if (side === 'left' && pairs.has(i)) { pairs.delete(i); active = { side, i }; } else if (side === 'right' && ownerOf(i) !== undefined) { pairs.delete(ownerOf(i)); active = { side, i }; } else if (active && active.side !== side) {
        const [left, right] = side === 'left' ? [i, active.i] : [active.i, i];
        pairs.set(left, right);
        active = null;
        sfx('core');
      } else active = active?.side === side && active.i === i ? null : { side, i };
      paint();
      changed();
    }
    function paint() {
      const paintOne = (tile, side, i, left) => {
        tile.classList.toggle('active', active?.side === side && active.i === i);
        if (left === undefined) delete tile.dataset.pair;
        else tile.dataset.pair = left + 1;
      };
      lefts.forEach((tile, i) => paintOne(tile, 'left', i, pairs.has(i) ? i : undefined));
      rights.forEach((tile, i) => paintOne(tile, 'right', i, ownerOf(i)));
    }
    return {
      node: h('div', { class: 'match-box' }, h('div', null, lefts), h('div', null, rights)), keys: [...lefts, ...rights],
      answers: () => (pairs.size === lefts.length ? lefts.map((_, i) => question.rights[pairs.get(i)]) : null),
    };
  },
  text(question, changed) {
    const input = h('input', { class: 'typed', placeholder: t('quiz.type'), spellcheck: 'false', autocomplete: 'off', oninput: changed, 'aria-label': question.prompt });
    setTimeout(() => input.focus(), 350);
    return { node: input, answers: () => (input.value.trim() ? [input.value.trim()] : null) };
  },
};

export async function quiz({ id, stage, terms }) {
  const home = (gained) => (terms ? go('terms', { id, from: terms.from }) : go('stage', { id, stage, gained }));
  let info, state;
  if (terms) state = await call('terms_quiz', { id, kinds: terms.kinds, weak: terms.weak, count: terms.count });
  else {
    const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
    if (view.pieces.quiz.state !== 'ready') return go('stage', { id, stage });
    info = journey.stages[stage];
    state = await call('quiz_start', { id, stage });
  }
  let current = null, phase = 'answer', finish;
  const progress = meter(state.total, t('quiz.progress'));
  const cells = h('div', { class: 'cells', role: 'img' }, Array.from({ length: CELLS }, () => icon('cell', 26)));
  const combo = h('span', { class: 'combo', hidden: true });
  const body = h('div', { class: 'quiz-body' });
  const verdict = h('div', { class: 'quiz-verdict', role: 'status' });
  const check = button(t('quiz.check'), { kind: 'primary big', onclick: () => ({ answer: submit, next: ask, over: finish })[phase]() });
  const foot = h('footer', { class: 'quiz-foot' }, verdict, check);
  const sage = new Companion(Math.min(220, innerHeight * 0.26), { above: true });

  const showCells = (left) => {
    [...cells.children].forEach((cell, i) => cell.classList.toggle('lost', i >= left));
    cells.setAttribute('aria-label', t('quiz.cells', { n: left }));
  };

  function ask() {
    const { question } = state;
    phase = 'answer';
    foot.className = 'quiz-foot';
    verdict.replaceChildren();
    check.lastChild.textContent = t('quiz.check');
    check.className = 'btn primary big waiting';
    current = KINDS[question.kind](question, () => check.classList.toggle('waiting', !current.answers()));
    const card = h('section', { class: `question kind-${question.kind}` },
      h('small', { class: `question-kind${question.retry ? ' retry' : ''}` }, question.retry ? t('quiz.again') : t(`quiz.kind.${question.kind}`)),
      current.prompt ?? h('h2', { class: question.prompt.length > 110 ? 'long' : '' }, rich(question.prompt)),
      current.node);
    body.replaceChildren(card);
    body.scrollTop = 0;
    sage.mood();
    sage.hush();
  }

  const submit = () => busy(check, async () => {
    const answers = current.answers();
    if (!answers) { body.firstChild.classList.remove('shake'); void body.offsetWidth; body.firstChild.classList.add('shake'); return; }
    try {
      const reply = await earn('quiz_answer', { answers });
      await show(reply);
    } catch (error) { report(error); }
  });

  async function show({ result, next, reward }) {
    state = next;
    body.firstChild.inert = true;
    current.mark?.(result.solution);
    progress.set(result.solved / result.total);
    backdrop.to(power(result.solved / result.total));
    foot.className = `quiz-foot ${result.correct ? 'right' : 'wrong'}`;
    const praise = t(`quiz.praise.${Math.floor(Math.random() * PRAISE)}`);
    verdict.replaceChildren(...[
      h('b', null, icon(result.correct ? 'check' : 'close', 26), result.correct ? (result.typo ? t('quiz.typo') : praise) : t('quiz.wrong')),
      (!result.correct || result.typo) && h('p', { class: 'solution' }, t('quiz.solution'), ' ', rich(solutionText(result.solution))),
      result.explanation && h('p', null, rich(result.explanation)),
    ].filter(Boolean));
    combo.hidden = result.combo < 2;
    combo.textContent = t('quiz.combo', { n: result.combo });
    if (result.correct) {
      if (result.combo > 1) { sfx('combo', result.combo); combo.classList.remove('hit'); void combo.offsetWidth; combo.classList.add('hit'); } else sfx('correct');
      burst(body.querySelector('[aria-checked=true], .tile, .typed') ?? body, 'spark', 14 + result.combo * 4, 300);
      sage.mood(result.combo > 2 ? 'proud' : 'happy');
      sage.react('good');
      backdrop.pulse(0.5, 0.5, 0.7);
    } else {
      sfx('wrong');
      const lost = cells.children[result.cells];
      if (lost) { burst(lost, 'shard', 10, 200); setTimeout(() => sfx('cell'), 260); }
      sage.mood('sad');
      sage.react('bad');
    }
    showCells(result.cells);
    phase = 'next';
    check.lastChild.textContent = t('common.next');
    check.className = `btn big ${result.correct ? 'good' : 'danger'}`;
    if (reward) {
      phase = 'over';
      finish = () => (result.finished ? won(result, reward) : lostAll());
    }
  }

  const solutionText = (solution) => solution.map((item) => ({ true: t('quiz.true'), false: t('quiz.false') }[item] ?? item)).join(', ');

  function ending(cls, ...content) {
    foot.remove();
    body.replaceChildren(h('section', { class: `quiz-end ${cls}` }, content));
  }

  function won(result, reward) {
    const xp = h('b', null, 0), score = h('b', null, 0);
    ending('won',
      h('h1', null, result.score === 100 ? t('quiz.perfect') : t('quiz.passed')),
      h('div', { class: 'tallies' },
        h('div', null, score, h('small', null, t('quiz.score'))),
        h('div', null, h('b', null, result.best_combo), h('small', null, t('quiz.best'))),
        h('div', { class: 'gain' }, xp, h('small', null, t('stat.xp.short')))),
      h('div', { class: 'row center' },
        button(t(terms ? 'terms.quiz.back' : 'quiz.back'), { kind: terms ? 'primary big' : 'glass', onclick: () => home(reward.gained) }),
        terms && button(t('terms.quiz.again'), { icon: 'retry', onclick: () => go('quiz', { id, terms }) }),
        info && !info.task_done && button(t('theater.next.task'), { kind: 'primary big', icon: 'next', onclick: () => go('task', { id, stage }) })));
    countUp(score, result.score, { format: (n) => t('quiz.percent', { n }) });
    countUp(xp, reward.gained, { format: (n) => `+${n}` });
    sfx('fanfare');
    leaves(result.score === 100 ? 90 : 45);
    sage.say(t(result.score === 100 ? 'quiz.sage.perfect' : terms ? 'terms.sage.passed' : 'quiz.sage.passed'), { mood: 'proud' });
  }

  function lostAll() {
    ending('lost',
      h('h1', null, t('quiz.failed')), h('p', { class: 'muted' }, t(terms ? 'terms.quiz.failed' : 'quiz.failed.text')),
      h('div', { class: 'row center' },
        terms ? button(t('terms.quiz.back'), { icon: 'terms', onclick: () => home() }) : button(t('quiz.notes'), { icon: 'file', onclick: () => go('notes', { id, stage }) }),
        button(t('quiz.restart'), { kind: 'primary big', icon: 'retry', onclick: () => go('quiz', { id, stage, terms }) })));
    sage.say(t('quiz.sage.failed'), { mood: 'sad' });
  }

  function keys(event) {
    if (event.key === 'Enter' && !event.target.closest('button:not(.btn.big)')) {
      event.preventDefault();
      check.click();
    } else if (/^[1-9]$/.test(event.key) && phase === 'answer' && event.target.tagName !== 'INPUT') current?.keys?.[event.key - 1]?.click();
  }
  addEventListener('keydown', keys);

  const leaveQuiz = async () => {
    if (state.solved === 0 || !foot.isConnected || await confirm(t('quiz.quit.title'), t('quiz.quit.text'), t('quiz.quit'), { danger: true })) home();
  };

  return {
    node: h('div', { class: 'quiz' },
      h('header', { class: 'topbar' },
        button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: leaveQuiz }),
        h('div', { class: 'grow' }, progress), combo, cells),
      body, h('div', { class: 'quiz-sage' }, sage.node), foot),
    scene: power(0),
    enter: async () => { showCells(CELLS); ask(); await wait(300); sfx('open'); },
    leave: () => removeEventListener('keydown', keys),
  };
}
