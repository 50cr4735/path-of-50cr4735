// Basamak: birbirine bağlı beş terminal. Video ve ders notu baştan açıktır; oyun ikisi
// bitince, quiz oyun bitince, görev de quiz geçilince açılır.
import { h, icon, wait } from '../dom.js';
import { t, explain } from '../i18n.js';
import { earn, go } from '../app.js';
import { button, countUp, dialog, report, trouble } from '../ui.js';
import { call, on } from '../api.js';
import { sfx } from '../audio.js';
import { burst, cores } from '../fx.js';
import { Companion } from '../companion.js';
import { PARTS } from '../parts.js';
import { factory } from '../video/factory.js';
import { rewritable, rewrite } from '../remake.js';
import { asking, awaits, openChat } from '../chat.js';
import { art, partTone } from '../art.js';
import { voiceWarning } from '../silence.js';
import { made } from './made.js';
import { dayRange } from './path.js';
import { purse, streak } from './home.js';

/** Her bölümün hazır olması gereken dosyaları. */
const PIECES = {
  video: ['notes', 'script', 'voice'], notes: ['notes', 'pdf'], game: ['notes', 'game'], quiz: ['notes', 'quiz'], task: ['notes', 'quiz'],
};

export async function stage({ id, stage: index, gained = 0 }) {
  const load = (prepare) => call('open_stage', { id, stage: index, prepare });
  const [journey, opened] = await Promise.all([call('get_journey', { id }), load(true)]);
  if (journey.solo) return made(journey, opened);
  const info = journey.stages[index];
  let view = opened;
  const terminals = {};
  const stops = [];
  let told;
  const sage = new Companion(Math.min(240, innerHeight * 0.27));
  const money = purse(journey.xp - gained);
  factory.ensure(id, index, view);

  const awaited = (piece) => awaits(id, index, piece, view.pieces[piece].step);

  /** Hazırlanan parçanın o anki işi. */
  const doing = (piece) => {
    const { step } = view.pieces[piece];
    if (awaited(piece)) return t('step.asking');
    return step && step !== 'making' ? t(`step.${step}`) : t(`piece.${piece}`);
  };

  function status(part) {
    const { done } = PARTS.find(({ id: name }) => name === part);
    // Yeniden yapılan video, not ya da oyunun eskisi, yenisi bitene kadar kullanılır.
    const made = { video: view.video, game: view.game, notes: view.pages.length > 0 }[part];
    const renewing = made && ((part === 'video' && view.stale) || PIECES[part].some((piece) => view.pieces[piece].state === 'working'));
    if (info[done]) {
      // Oyun bölümü gelmeden önce bitirilmiş basamağın oyunu sonradan hazırlanır.
      const missing = part === 'game' && !made && view.pieces.game;
      if (missing?.state === 'working' || missing?.state === 'failed') return { state: missing.state, text: missing.state === 'failed' ? t('terminal.failed') : doing('game'), error: missing.error };
      return { state: 'done', text: t(renewing ? 'terminal.remaking' : 'terminal.done') };
    }
    // Öğretmen derslerine istediği sırayla göz atar.
    const closed = !journey.open;
    if (closed && part === 'game' && !(info.video_done && info.notes_done)) return { state: 'locked', text: t('terminal.after.both') };
    if (closed && part === 'quiz' && !info.game_done) return { state: 'locked', text: t('terminal.after.game') };
    if (closed && part === 'task' && !info.quiz_done) return { state: 'locked', text: t('terminal.after.quiz') };
    if (made) return { state: 'ready', text: renewing ? t('terminal.remaking') : t(part === 'video' ? 'terminal.watch' : `terminal.go.${part}`) };
    const broken = PIECES[part].map((piece) => view.pieces[piece]).find((piece) => piece.state === 'failed');
    if (broken) return { state: 'failed', text: t('terminal.failed'), error: broken.error };
    const waiting = PIECES[part].find((piece) => view.pieces[piece].state !== 'ready');
    if (waiting) return { state: 'working', text: doing(waiting), chat: awaited(waiting) };
    if (part === 'video') {
      const drawing = factory.state(id, index);
      if (drawing?.error) return { state: 'failed', text: t('terminal.failed'), error: drawing.error };
      return { state: 'working', text: t('piece.draw', { n: Math.floor((drawing?.progress ?? 0) * 100) }), peek: Boolean(drawing) };
    }
    return { state: 'ready', text: t(`terminal.go.${part}`) };
  }

  /** Hazırlanamayan parça: nedeni, yeniden deneme; video ve oyun atlanabilir. */
  const fix = (part, error) => dialog((close) => [
    h('div', { class: 'row title' }, h('h2', { class: 'grow' }, t(`part.${part}`)),
      button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => close() })),
    trouble(error, {
      retry: async () => {
        close();
        if (part === 'video') factory.retry(id, index);
        view = await load(true);
        draw();
      },
      extra: [
        // Derse özel film çizilemiyorsa yeniden denemek yetmeyebilir; o zaman yeniden yazdırılır.
        error.code === 'video' && view.script?.program && rewritable() && button(t('remake.video'), {
          kind: 'ghost', icon: 'retry', onclick: () => { close(); rewrite(id, index, 'video'); },
        }),
        ['video', 'game'].includes(part) && button(t(`terminal.skip.${part}`), {
          kind: 'ghost',
          onclick: async () => {
            close();
            try { await earn('complete_part', { id, stage: index, part }); go('stage', { id, stage: index }); } catch (e) { report(e); }
          },
        }),
      ],
    }),
  ]);

  function enter(part) {
    const { state, error, peek, chat } = status(part);
    if (state === 'failed') return fix(part, error);
    if (state === 'locked') { sfx('cell'); sage.say(t(`terminal.locked.${part}`), { mood: 'stern', stay: 7000 }); return undefined; }
    if (chat) return openChat();
    if (state === 'working' && !peek) { sfx('hover'); sage.say(t('stage.sage.working'), { mood: 'think', stay: 7000 }); return undefined; }
    sfx('open');
    return go(part, { id, stage: index });
  }

  const mute = voiceWarning(id, index, journey.language, () => view);

  function draw() {
    mute?.draw();
    let reached = true;
    for (const { id: part, done } of PARTS) {
      const { state, text } = status(part);
      const node = terminals[part];
      const before = node.dataset.state;
      // Enerji hattı, bitirilen bölümlerin ardından bir sonraki terminale kadar yanar.
      node.className = `terminal ${state}${reached ? ' reached' : ''}`;
      reached &&= info[done];
      node.dataset.state = state;
      node.querySelector('.terminal-state').textContent = text;
      node.setAttribute('aria-label', `${t(`part.${part}`)}: ${text}`);
      if (before && before !== state && state === 'ready') { sfx('step'); burst(node, 'bit', 22, 260); }
    }
    if (told) guide();
  }

  PARTS.forEach(({ id: part }, i) => {
    terminals[part] = h('button', { type: 'button', data: { silent: '' }, style: { '--tone': partTone(part) }, onclick: () => enter(part) },
      h('span', { class: 'plug', 'aria-hidden': 'true' }, i + 1),
      h('span', { class: 'terminal-screen' }, art(part),
        h('i', { class: 'shutter left' }), h('i', { class: 'shutter right' }),
        h('span', { class: 'badge lock' }, icon('lock', 28)), h('span', { class: 'badge check' }, icon('check', 24))),
      h('b', { class: 'terminal-name' }, t(`part.${part}`)),
      h('span', { class: 'terminal-state' }));
  });
  draw();

  let reload;
  const refresh = () => {
    clearTimeout(reload);
    reload = setTimeout(async () => {
      try { view = await load(false); draw(); } catch (error) { report(error); }
    }, 60);
  };
  stops.push(await on('stage', (event) => { if (event.journey === id && event.stage === index) refresh(); }));
  // Dinlemeye başlayana kadar olup biten kaçmasın.
  refresh();
  document.addEventListener('asks', draw);
  stops.push(() => document.removeEventListener('asks', draw));
  const drawing = ({ detail }) => { if (detail.journey === id && detail.stage === index) (detail.done ? refresh() : draw()); };
  factory.addEventListener('change', drawing);
  stops.push(() => factory.removeEventListener('change', drawing));

  function advice() {
    const next = PARTS.map(({ id: part }) => part).find((part) => status(part).state !== 'done');
    if (!next) return t('stage.sage.done');
    const { state } = status(next);
    if (state === 'working') return t(asking(id, index).length ? 'stage.sage.asking' : 'stage.sage.preparing');
    if (state === 'failed') return `${explain(status(next).error)} ${t('stage.sage.failed')}`;
    return t(`stage.sage.${next}`);
  }

  /** 50cr4735 sıradaki işi söyler; terminaller değiştikçe sözünü yeniler. */
  function guide() {
    const text = advice();
    if (text === told) return;
    told = text;
    sage.say(text, { mood: text === t('stage.sage.done') ? 'happy' : 'calm', stay: 9000 });
  }

  return {
    node: h('div', { class: 'stage-view' },
      h('header', { class: 'topbar' },
        button(journey.title, { kind: 'ghost', icon: 'back', onclick: () => go('path', { id }) }),
        h('span', { class: 'grow' }), mute?.node, button(t('terms.button'), { icon: 'terms', onclick: () => go('terms', { id, from: index }) }), streak(), money),
      h('div', { class: 'stage-head' },
        h('small', null, `${t('path.step', { n: index + 1 })} · ${dayRange(info)}`), h('h1', null, info.title)),
      h('div', { class: 'terminals' }, Object.values(terminals)),
      h('div', { class: 'stage-side' }, sage.node)),
    scene: { x: 0.5, y: 0.46, r: 0.36, glow: 0.85, floor: 1, horizon: 0.74, grid: 0.5, rain: 0.45, smoke: 0.35 },
    keep: () => ({ id, stage: index }),
    enter: async () => {
      if (gained) {
        await wait(450);
        cores(sage.node, money, Math.min(16, 6 + gained / 4));
        sfx('core');
        await wait(850);
        countUp(money.querySelector('b'), journey.xp, { from: journey.xp - gained });
        money.classList.add('bump');
      } else await wait(700);
      guide();
    },
    leave: () => { clearTimeout(reload); stops.forEach((stop) => stop()); },
  };
}
