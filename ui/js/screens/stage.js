// Basamak: birbirine bağlı beş terminal. Video ve ders notu baştan açıktır; oyun ikisi
// bitince, quiz oyun bitince, görev de quiz geçilince açılır.
import { h, s, icon, wait } from '../dom.js';
import { t, explain } from '../i18n.js';
import { app, earn, go } from '../app.js';
import { button, busy, countUp, dialog, report, trouble } from '../ui.js';
import { call, on } from '../api.js';
import { sfx } from '../audio.js';
import { burst, cores } from '../fx.js';
import { Companion } from '../companion.js';
import { PARTS } from '../parts.js';
import { factory } from '../video/factory.js';
import { installVoice, languageName, speaks } from '../settings.js';
import { isStudent } from '../roles.js';
import { remake, rewritable, rewrite } from '../remake.js';
import { asking, openChat } from '../chat.js';
import { dayRange } from './path.js';
import { purse, streak } from './home.js';

/** Her bölümün hazır olması gereken dosyaları. */
const PIECES = {
  video: ['notes', 'script', 'voice'], notes: ['notes', 'pdf'], game: ['notes', 'game'], quiz: ['notes', 'quiz'], task: ['notes', 'quiz'],
};

// Terminallerin hologramları: [çizgiler, vurgular, dolgular]
const ART = {
  video: ['M20 28h80a6 6 0 016 6v48a6 6 0 01-6 6H20a6 6 0 01-6-6V34a6 6 0 016-6zM46 104h28M60 88v16', 'M24 78h12M24 70h7M86 38h10', 'M51 43v30l27-15z'],
  notes: ['M34 14h38l18 18v72a5 5 0 01-5 5H35a5 5 0 01-5-5V19a5 5 0 014-5zM72 14v18h18', 'M42 48h36M42 60h36M42 72h22M42 84h30M42 96h16', ''],
  game: ['M38 42h44a24 24 0 0123 30l-4 14a11 11 0 01-19 4L72 78H48L38 90a11 11 0 01-19-4l-4-14a24 24 0 0123-30zM60 42V27h16', 'M39 52v16M31 60h16', 'M81 51a4 4 0 100 8 4 4 0 000-8zM90 61a4 4 0 100 8 4 4 0 000-8z'],
  quiz: ['M60 16a44 44 0 100 88 44 44 0 000-88zM60 4v8M60 108v8M4 60h8M108 60h8', 'M46 49a14 14 0 1127 5c-2 7-13 8-13 17M60 83v1', ''],
  task: ['M60 14l40 23v46L60 106 20 83V37zM20 37l40 23 40-23M60 60v46', 'M40 25.5l40 23M30 54v14M40 60v14', 'M60 60l40-23v46L60 106z'],
};
const art = (part) => s('svg', { class: 'hologram', viewBox: '0 0 120 120', 'aria-hidden': 'true' },
  ['lines', 'accent', 'fill'].map((cls, i) => ART[part][i] && s('path', { class: cls, d: ART[part][i] })));

export async function stage({ id, stage: index, gained = 0 }) {
  const load = (prepare) => call('open_stage', { id, stage: index, prepare });
  const [journey, opened] = await Promise.all([call('get_journey', { id }), load(true)]);
  const info = journey.stages[index];
  let view = opened;
  const terminals = {};
  const stops = [];
  let told;
  const sage = new Companion(Math.min(240, innerHeight * 0.27));
  const money = purse(journey.xp - gained);
  factory.ensure(id, index, view);

  /** Parça kullanıcının sohbetinden cevap mı bekliyor? */
  const awaited = (piece) => asking(id, index).some(({ name }) => (name === 'repair'
    ? view.pieces[piece].step === 'polishing'
    : ({ lesson: 'notes', film: 'script', play: 'game', assessment: 'quiz' }[name] ?? name) === piece));

  /** Hazırlanan parçanın o anki işi. */
  const doing = (piece) => {
    const { step } = view.pieces[piece];
    if (awaited(piece)) return t('step.asking');
    return step && step !== 'making' ? t(`step.${step}`) : t(`piece.${piece}`);
  };

  function status(part) {
    const { done } = PARTS.find(({ id: name }) => name === part);
    // Yeniden yapılan video ya da oyunun eskisi, yenisi bitene kadar kullanılır.
    const made = { video: view.video, game: view.game }[part];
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
    if (made) return { state: 'ready', text: renewing ? t('terminal.remaking') : t(part === 'video' ? 'terminal.watch' : 'terminal.go.game') };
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

  // Ders seslendirilemediyse ya da içindeki yabancı sözlerin dilini konuşan bir ses yoksa çözümü üst çubuktaki düğmededir.
  const silent = () => view.voice?.engine === 'off' && app.settings.voice_engine !== 'off';
  const guest = () => view.voice?.missing?.[0];
  const revoice = () => remake(id, index, 'voice');
  const muteText = () => (silent() ? t('stage.silent') : t('stage.guest', { language: languageName(guest()) }));
  const mute = !isStudent() && button(t('stage.silent'), {
    icon: 'sound', kind: 'ghost',
    onclick: () => busy(mute, async () => {
      const { problem } = view.voice, lang = silent() ? journey.language : guest();
      // Ders hazırlanırken olmayan ses sonradan gelmiş olabilir.
      const found = !problem && app.settings.voice_engine !== 'gemini' && (await call('voices').catch(() => [])).some((voice) => speaks(voice, lang));
      await dialog((close) => silence(close, problem, found, lang));
    }),
  });

  function draw() {
    if (mute) {
      mute.hidden = !(silent() || guest()) || view.pieces.voice.state === 'working';
      if (!mute.hidden) mute.querySelector('span').textContent = muteText();
    }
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
    terminals[part] = h('button', { type: 'button', data: { silent: '' }, onclick: () => enter(part) },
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

  function silence(close, problem, found, lang) {
    const again = button(t(found ? 'stage.voice.make' : 'stage.voice.again'), { kind: 'primary', icon: found ? 'sound' : 'retry', onclick: () => busy(again, async () => { await revoice(); close(); }) });
    const names = { language: languageName(lang) };
    const text = silent() ? t(found ? 'stage.silent.now' : 'stage.silent.text', names) : t(found ? 'stage.guest.now' : 'stage.guest.text', names);
    return [
      h('h2', null, muteText()),
      h('p', null, problem ? explain(problem) : text),
      h('div', { class: 'row end' }, button(t('common.close'), { kind: 'ghost', onclick: () => close() }),
        problem || found ? again : installVoice(lang, async () => { close(); await revoice(); })),
    ];
  }

  return {
    node: h('div', { class: 'stage-view' },
      h('header', { class: 'topbar' },
        button(journey.title, { kind: 'ghost', icon: 'back', onclick: () => go('path', { id }) }),
        h('span', { class: 'grow' }), mute, streak(), money),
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
