// Basamak: dört kapılı bir tapınak. Video ve ders notu baştan açıktır; quiz ikisi
// bitince, görev de quiz geçilince açılır.
import { h, s, icon, wait } from '../dom.js';
import { t, explain } from '../i18n.js';
import { app, earn, go } from '../app.js';
import { button, busy, countUp, dialog, report, trouble } from '../ui.js';
import { call, on } from '../api.js';
import { sfx } from '../audio.js';
import { burst, coins } from '../fx.js';
import { Companion } from '../companion.js';
import { factory } from '../video/factory.js';
import { installVoice } from '../settings.js';
import { dayRange } from './path.js';
import { lamp, purse } from './home.js';

const PARTS = ['video', 'notes', 'quiz', 'task'];
const PIECES = { video: ['notes', 'script', 'voice'], notes: ['notes', 'pdf'], quiz: ['notes', 'quiz'], task: ['notes', 'quiz'] };

const ART = {
  video: () => [
    s('path', { class: 'ink', d: 'M22 34C40 20 80 20 98 34 104 84 90 118 60 130 30 118 16 84 22 34Z' }),
    s('g', { class: 'ink' }, [24, 38, 53, 67, 82, 96].map((cx, i) => s('circle', { cx, cy: 30 - Math.sin((i / 5) * Math.PI) * 10, r: 10 }))),
    s('path', { class: 'bone', d: 'M34 86Q60 124 86 86 60 98 34 86ZM34 62Q44 48 54 62 44 70 34 62ZM66 62Q76 48 86 62 76 70 66 62Z' }),
    s('path', { class: 'line', d: 'M31 50Q43 38 55 48M65 48Q77 38 89 50M60 62V80' }),
  ],
  notes: () => [
    s('path', { class: 'bone', d: 'M30 30H90V122H30Z' }),
    s('path', { class: 'ink', d: 'M20 20H100V34H20ZM20 116H100V130H20ZM14 17H22V37H14ZM98 17H106V37H98ZM14 113H22V133H14ZM98 113H106V133H98Z' }),
    s('path', { class: 'stroke', d: 'M40 48H80M40 60H74M40 72H80M40 84H68M40 96H77' }),
  ],
  quiz: () => [
    s('path', { class: 'ink', d: 'M16 46L46 18 102 26 108 78 78 128 30 118Z' }),
    s('path', { class: 'line', d: 'M23 49L49 25 95 32 100 77 74 120 35 112Z' }),
    s('path', { class: 'mark', d: 'M43 58C43 34 82 36 81 58 80 74 62 72 62 90M62 104V106' }),
  ],
  task: () => [
    s('path', { class: 'ink', d: 'M24 104H96V132H24ZM74 24L90 40 62 82 52 94 42 98 44 88 50 76Z' }),
    s('path', { class: 'ink', d: 'M14 36L40 16 52 32 46 38 62 60 54 66 38 44 26 52Z' }),
    s('path', { class: 'line', d: 'M32 112H60M68 120H88M56 78L78 46' }),
    s('path', { class: 'spark', d: 'M40 84L28 76M36 94H22M60 100L66 90' }),
  ],
};

const column = () => s('svg', { class: 'column', viewBox: '0 0 60 400', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
  s('path', { class: 'shaft', d: 'M8 400L12 34H48L52 400Z' }),
  s('path', { class: 'cap', d: 'M12 34C6 30 2 22 0 12V0H60V12C58 22 54 30 48 34Z' }),
  s('path', { class: 'grooves', d: 'M17 392L20 42M26 392L27.5 42M34 392L32.5 42M43 392L40 42M3 12H57' }));

export async function stage({ id, stage: index, gained = 0 }) {
  const load = (prepare) => call('open_stage', { id, stage: index, prepare });
  const [journey, opened] = await Promise.all([call('get_journey', { id }), load(true)]);
  const info = journey.stages[index];
  let view = opened;
  const doors = {};
  const stops = [];
  let told;
  const sage = new Companion(Math.min(210, innerHeight * 0.25), { above: true });
  const money = purse(journey.xp - gained);
  factory.ensure(id, index, view);

  function status(part) {
    const done = { video: info.video_done, notes: info.notes_done, quiz: info.quiz_done, task: info.task_done }[part];
    if (done) return { state: 'done', text: t('door.done') };
    if (part === 'quiz' && !(info.video_done && info.notes_done)) return { state: 'locked', text: t('door.after.both') };
    if (part === 'task' && !info.quiz_done) return { state: 'locked', text: t('door.after.quiz') };
    if (part === 'video' && view.video) return { state: 'ready', text: t('door.watch') };
    const broken = PIECES[part].map((piece) => view.pieces[piece]).find((piece) => piece.state === 'failed');
    if (broken) return { state: 'failed', text: t('door.failed'), error: broken.error };
    const waiting = PIECES[part].find((piece) => view.pieces[piece].state !== 'ready');
    if (waiting) return { state: 'working', text: t(`piece.${waiting}`) };
    if (part === 'video') {
      const drawing = factory.state(id, index);
      if (drawing?.error) return { state: 'failed', text: t('door.failed'), error: drawing.error };
      return { state: 'working', text: t('piece.draw', { n: Math.floor((drawing?.progress ?? 0) * 100) }), peek: Boolean(drawing) };
    }
    return { state: 'ready', text: t(`door.go.${part}`) };
  }

  /** Hazırlanamayan parça: nedeni, yeniden deneme ve video için atlama. */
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
      extra: part === 'video' && button(t('door.skip.video'), {
        kind: 'ghost',
        onclick: async () => {
          close();
          try { await earn('complete_part', { id, stage: index, part }); go('stage', { id, stage: index }); } catch (e) { report(e); }
        },
      }),
    }),
  ]);

  function enter(part) {
    const { state, error, peek } = status(part);
    if (state === 'failed') return fix(part, error);
    if (state === 'locked') { sfx('heart'); sage.say(t(`door.locked.${part}`), { pose: 'think', stay: 7000 }); return undefined; }
    if (state === 'working' && !peek) { sfx('hover'); sage.say(t('stage.sage.working'), { pose: 'think', stay: 7000 }); return undefined; }
    sfx('open');
    return go(part, { id, stage: index });
  }

  function draw() {
    for (const part of PARTS) {
      const { state, text } = status(part);
      const door = doors[part];
      const before = door.dataset.state;
      door.className = `door ${state}`;
      door.dataset.state = state;
      door.querySelector('.door-state').textContent = text;
      door.setAttribute('aria-label', `${t(`part.${part}`)}: ${text}`);
      if (before && before !== state && state === 'ready') { sfx('step'); burst(door, 'dust', 16, 220); }
    }
    if (told) guide();
  }

  for (const part of PARTS) {
    doors[part] = h('button', { type: 'button', data: { silent: '' }, onclick: () => enter(part) },
      h('span', { class: 'doorway' },
        h('span', { class: 'glow' }, s('svg', { class: 'door-art', viewBox: '0 0 120 150', 'aria-hidden': 'true' }, ART[part]())),
        h('span', { class: 'leaf left' }), h('span', { class: 'leaf right' }),
        h('span', { class: 'door-lock' }, icon('lock', 30)), h('span', { class: 'door-check' }, icon('check', 30))),
      h('span', { class: 'door-name' }, t(`part.${part}`)),
      h('span', { class: 'door-state' }));
  }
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
  const drawing = ({ detail }) => { if (detail.journey === id && detail.stage === index) (detail.done ? refresh() : draw()); };
  factory.addEventListener('change', drawing);
  stops.push(() => factory.removeEventListener('change', drawing));

  function advice() {
    const next = PARTS.find((part) => status(part).state !== 'done');
    if (!next) return t('stage.sage.done');
    const { state } = status(next);
    if (state === 'working') return t('stage.sage.preparing');
    if (state === 'failed') return `${explain(status(next).error)} ${t('stage.sage.failed')}`;
    return t(`stage.sage.${next}`);
  }

  /** Sokrates sıradaki işi söyler; kapılar değiştikçe sözünü yeniler. */
  function guide() {
    const text = advice();
    if (text === told) return;
    told = text;
    sage.say(text, { mood: { smile: 0.8 }, stay: 9000 });
  }

  // Ders seslendirilemediyse nedeni ve çözümü üst çubuktaki düğmededir.
  const silent = view.voice?.engine === 'off' && app.settings.voice_engine !== 'off';
  const remake = async () => {
    try {
      await factory.forget(id, index);
      await call('remake_voice', { id, stage: index });
      await go('stage', { id, stage: index });
    } catch (error) {
      report(error);
      factory.ensure(id, index).catch(console.error);
    }
  };
  const mute = silent && button(t('stage.silent'), {
    icon: 'sound', kind: 'ghost',
    onclick: () => dialog((close) => {
      const again = button(t('stage.voice.again'), { kind: 'primary', icon: 'retry', onclick: () => busy(again, async () => { await remake(); close(); }) });
      return [
        h('h2', null, t('stage.silent')),
        h('p', null, view.voice.problem ? explain(view.voice.problem) : t('stage.silent.text', { language: t(`language.${journey.language}`) })),
        h('div', { class: 'row end' }, button(t('common.close'), { kind: 'ghost', onclick: () => close() }),
          view.voice.problem ? again : installVoice(journey.language, async () => { close(); await remake(); })),
      ];
    }),
  });

  return {
    node: h('div', { class: 'stage-view' },
      h('header', { class: 'topbar' },
        button(journey.title, { kind: 'ghost', icon: 'back', onclick: () => go('path', { id }) }),
        h('span', { class: 'grow' }), mute, lamp(), money),
      h('div', { class: 'facade' },
        s('svg', { class: 'pediment', viewBox: '0 0 1000 150', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
          s('path', { class: 'ink', d: 'M0 150L500 0 1000 150Z' }), s('path', { class: 'cut', d: 'M70 138L500 14 930 138Z', 'vector-effect': 'non-scaling-stroke' })),
        h('span', { class: 'stage-number', 'aria-hidden': 'true' }, index + 1),
        h('div', { class: 'entablature' },
          h('small', null, `${t('path.step', { n: index + 1 })} · ${dayRange(info)}`), h('h1', null, info.title)),
        h('div', { class: 'portico' }, column(), PARTS.flatMap((part) => [doors[part], column()])),
        h('div', { class: 'steps-base', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))),
      h('div', { class: 'stage-side' }, sage.node)),
    sky: { day: 0.72, sea: 0.88, sunX: 0.5, sunY: 0.3, sunR: 0.3, dim: 0.05, lift: 0 },
    land: { sea: 0.88, hills: true },
    keep: () => ({ id, stage: index }),
    enter: async () => {
      if (gained) {
        await wait(450);
        coins(sage.node, money, Math.min(16, 6 + gained / 4));
        sfx('coin');
        await wait(850);
        countUp(money.querySelector('b'), journey.xp, { from: journey.xp - gained });
        money.classList.add('bump');
      } else await wait(700);
      guide();
    },
    leave: () => { clearTimeout(reload); stops.forEach((stop) => stop()); },
  };
}
