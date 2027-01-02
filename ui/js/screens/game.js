// Oyun: quizden önce konuyla ısınma. Konuya özel yazılmış oyun varsa önce o gelir; yoksa üç mini
// oyundan biri basamağa göre seçilir. Bitince istenirse diğerleri de oynanır.
import { h, icon, rich, wait } from '../dom.js';
import { t } from '../i18n.js';
import { calm, earn, go } from '../app.js';
import { button, busy, confirm, countUp, report, toast } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { burst, leaves } from '../fx.js';
import { backdrop } from '../backdrop.js';
import { Companion } from '../companion.js';
import { meter } from '../meter.js';
import { PARTS } from '../parts.js';
import { rewritable, rewrite } from '../remake.js';
import * as hunt from '../games/hunt.js';
import * as memory from '../games/memory.js';
import * as decoder from '../games/decoder.js';
import * as lab from '../games/lab.js';

const GAMES = { lab, hunt, memory, decoder };
const CELLS = 5;
const SCENE = { x: 0.56, y: 0.45, r: 0.36, glow: 0.9, floor: 0.7, horizon: 0.86, grid: 0.6, rain: 0.9, smoke: 0.25 };

export async function game({ id, stage }) {
  const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
  // Oyun daha hazır değilse hazırlığı gösteren basamak ekranı açılır.
  if (!view.game) return go('stage', { id, stage });
  const info = journey.stages[stage];
  const content = view.game;
  let kinds = Object.keys(GAMES).filter((kind) => GAMES[kind].playable(content));
  let kind = kinds[0] === 'lab' ? 'lab' : kinds[stage % kinds.length];
  let round = null, tries = 0, solutions = null;

  const progress = meter(12, t('game.progress'));
  const combo = h('span', { class: 'combo', hidden: true });
  const points = h('b', null, '0');
  const score = h('span', { class: 'stat xp', title: t('game.score') }, icon('star', 18), points);
  const cells = h('div', { class: 'cells', role: 'img' }, Array.from({ length: CELLS }, () => icon('cell', 26)));
  const arena = h('div', { class: 'arena' });
  const sage = new Companion(Math.min(250, innerHeight * 0.3), { above: true });

  const showCells = (left) => {
    [...cells.children].forEach((cell, i) => cell.classList.toggle('lost', i >= left));
    cells.setAttribute('aria-label', t('quiz.cells', { n: left }));
  };

  /** Oyunların sonucu bildirdiği yer: puanı, seriyi ve hakları tutar. */
  function table() {
    const tally = { points: 0, combo: 0, best: 0, right: 0, wrong: 0, cells: CELLS, over: false };
    const shown = () => {
      points.textContent = tally.points;
      combo.hidden = tally.combo < 2;
      combo.textContent = t('quiz.combo', { n: tally.combo });
    };
    const finish = (end) => { if (!tally.over) { tally.over = true; round.stop(); end(); } };
    shown();
    showCells(CELLS);
    progress.set(0);
    return {
      tally,
      ended: () => tally.over,
      paused: () => Boolean(document.querySelector('dialog[open]')),
      progress: (part) => progress.set(part),
      moves: (n) => { tally.moves = n; },
      hit(node) {
        tally.combo += 1;
        tally.right += 1;
        tally.best = Math.max(tally.best, tally.combo);
        tally.points += 100 + 20 * Math.min(tally.combo - 1, 5);
        shown();
        sfx('catch', tally.combo);
        burst(node, 'spark', 12 + Math.min(tally.combo, 6) * 2, 280);
        sage.mood(tally.combo > 3 ? 'proud' : 'happy');
        sage.react('good');
      },
      /** Yanlış: bir enerji hücresi gider. */
      miss(node) {
        tally.combo = 0;
        tally.wrong += 1;
        tally.cells -= 1;
        shown();
        sfx('wrong');
        burst(node, 'shard', 10, 220);
        showCells(tally.cells);
        sage.mood('sad');
        sage.react('bad');
        if (tally.cells === 0) finish(lost);
      },
      /** Kaçırma: hak gitmez, seri bozulur. */
      slip() { tally.combo = 0; tally.wrong += 1; shown(); sage.mood('think'); },
      won: (stars) => finish(() => won(tally, stars ?? (tally.wrong < 2 ? 3 : tally.wrong < 4 ? 2 : 1))),
    };
  }

  function briefing() {
    round?.stop();
    round = null;
    cells.hidden = kind === 'memory';
    progress.set(0);
    combo.hidden = true;
    points.textContent = '0';
    const start = button(t('game.start'), { kind: 'primary big', icon: 'play', onclick: () => busy(start, play) });
    arena.replaceChildren(h('section', { class: 'briefing panel' },
      h('small', null, t('part.game')), h('h1', null, kind === 'lab' ? content.lab.title : t(`game.${kind}`)),
      kind === 'hunt' && h('p', { class: 'mission' }, content.rule),
      kind === 'lab' && h('p', { class: 'mission' }, rich(content.lab.intro)),
      h('p', { class: 'muted' }, t(kind === 'hunt' && calm() ? 'game.hunt.calm' : `game.${kind}.how`)),
      h('div', { class: 'row' }, start, rewritable() && button(t('remake.game'), { kind: 'ghost', icon: 'retry', onclick: () => rewrite(id, stage, 'game') }))));
    start.focus({ preventScroll: true });
    sage.say(t(tries ? 'game.sage.again' : 'game.sage.start'));
  }

  async function play() {
    const hud = table();
    const mine = GAMES[kind].play(content, hud, { pace: 1 + tries * 0.25, lang: journey.language, fail: broken });
    round = mine;
    solutions = mine.recap;
    sage.hush();
    const count = h('div', { class: 'countdown', 'aria-hidden': 'true' });
    arena.replaceChildren(mine.node, count);
    if (!calm()) {
      for (const n of [3, 2, 1]) {
        count.textContent = n;
        count.classList.remove('beat');
        void count.offsetWidth;
        count.classList.add('beat');
        sfx('tick');
        await wait(620);
        if (round !== mine || !arena.isConnected) return;
      }
    }
    count.remove();
    backdrop.pulse(0.56, 0.5);
    mine.start();
  }

  /** Konuya özel oyun çalışmadı: hazır oyunlardan biriyle sürülür. */
  function broken(error) {
    console.error(error);
    kinds = kinds.filter((one) => one !== 'lab');
    if (!kinds.length) { report(error); return go('stage', { id, stage }); }
    toast(t('game.lab.broken'));
    kind = kinds[stage % kinds.length];
    tries = 0;
    return briefing();
  }

  function recap() {
    const column = (title, items) => h('div', null, h('h3', null, title), h('ul', null, items.map((text) => h('li', null, text))));
    const rows = (list) => h('dl', null, list.flatMap(([term, text]) => [h('dt', null, rich(term)), h('dd', null, rich(text))]));
    return h('section', { class: `recap panel selectable of-${kind}` },
      kind === 'hunt' && [h('p', { class: 'mission' }, content.rule), h('div', { class: 'columns' }, column(t('game.fits'), content.hits), column(t('game.unfit'), content.misses))],
      kind === 'memory' && rows(content.pairs.map(({ term, meaning }) => [term, meaning])),
      kind === 'decoder' && rows(content.words.map(({ word, hint }) => [word, hint])),
      kind === 'lab' && rows(solutions()));
  }

  const others = () => kinds.length > 1 && button(t('game.other'), {
    kind: 'ghost', icon: 'game', onclick: () => { kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length]; tries = 0; briefing(); },
  });
  const repeat = (kindOf = 'glass') => button(t('game.again'), { kind: kindOf, icon: 'retry', onclick: briefing });

  async function won(tally, stars) {
    let reward;
    try { reward = await earn('complete_part', { id, stage, part: 'game' }); } catch (error) { report(error); return; }
    info.game_done = true;
    tries = 0;
    const gained = h('b', null, '+0'), flawless = tally.wrong === 0;
    const next = !journey.solo && PARTS.find(({ id: part, done }) => part !== 'game' && !reward.journey.stages[stage][done])?.id;
    combo.hidden = true;
    const extra = kind === 'memory' ? [tally.moves, t('game.moves')] : [tally.best, t('quiz.best')];
    arena.replaceChildren(h('section', { class: 'game-end' },
      h('div', { class: 'stars', role: 'img', 'aria-label': t('game.stars', { n: stars }) },
        [0, 1, 2].map((i) => h('span', { class: i < stars ? 'on' : '', style: { '--i': i } }, icon('star', 58)))),
      h('h1', null, t(flawless ? 'game.perfect' : 'game.won')),
      h('div', { class: 'tallies' },
        h('div', null, h('b', null, tally.points), h('small', null, t('game.score'))),
        h('div', null, h('b', null, extra[0]), h('small', null, extra[1])),
        reward.gained > 0 && h('div', { class: 'gain' }, gained, h('small', null, t('stat.xp.short')))),
      recap(),
      h('div', { class: 'row center' }, others(), repeat(),
        next ? button(t(`theater.next.${next}`), { kind: 'primary big', icon: 'next', onclick: () => go(next, { id, stage }) })
          : button(t('common.back'), { kind: 'primary big', onclick: () => go('stage', { id, stage }) }))));
    sfx('fanfare');
    backdrop.pulse(0.56, 0.3);
    if (stars === 3) leaves(50);
    if (reward.gained > 0) countUp(gained, reward.gained, { format: (n) => `+${n}` });
    sage.say(t(flawless ? 'game.sage.perfect' : 'game.sage.won'), { mood: 'proud' });
  }

  async function lost() {
    tries += 1;
    await wait(900);
    if (!arena.isConnected) return;
    combo.hidden = true;
    arena.replaceChildren(h('section', { class: 'game-end' },
      h('h1', null, t('game.lost')), h('p', { class: 'muted' }, t('game.lost.text')),
      recap(),
      h('div', { class: 'row center' }, others(), repeat('primary big'))));
    sage.say(t('game.sage.lost'), { mood: 'sad' });
  }

  const keys = (event) => {
    if (event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
    round?.key(event);
  };
  addEventListener('keydown', keys);

  const quit = async () => {
    const playing = round && arena.querySelector('.hunt, .memory, .decoder, .lab');
    if (!playing || await confirm(t('game.quit.title'), t('game.quit.text'), t('game.quit'), { danger: true })) go('stage', { id, stage });
  };

  return {
    node: h('div', { class: 'game' },
      h('header', { class: 'topbar' },
        button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: quit }),
        h('div', { class: 'grow' }, progress), combo, score, cells),
      h('div', { class: 'game-main' }, h('div', { class: 'game-sage' }, sage.node), arena)),
    scene: SCENE,
    keep: () => ({ id, stage }),
    enter: () => { showCells(CELLS); briefing(); },
    leave: () => { removeEventListener('keydown', keys); round?.stop(); round = null; },
  };
}
