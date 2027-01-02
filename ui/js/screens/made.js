// Tek parçanın ekranı: hazırlanırken adımları, bitince açma ve kaydetme düğmeleri.
// Basamak ekranının yerine gelir (bkz. stage.js); video, oyun ve okuma ekranları buraya döner.
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { go } from '../app.js';
import { button, confirm, report, toast, trouble } from '../ui.js';
import { call, on } from '../api.js';
import { sfx } from '../audio.js';
import { burst } from '../fx.js';
import { art, partTone } from '../art.js';
import { asking, awaits, openChat } from '../chat.js';
import { Companion } from '../companion.js';
import { rewritable, rewrite } from '../remake.js';
import { voiceWarning } from '../silence.js';
import { KINDS, sizeKey } from '../solo.js';
import { factory } from '../video/factory.js';

const STEPS = { video: ['notes', 'script', 'voice', 'draw'], game: ['notes', 'game'], pdf: ['notes', 'pdf'] };
const OPEN = { video: 'terminal.watch', game: 'terminal.go.game', pdf: 'terminal.go.notes' };

/** Kaydı ve çizilmekte olan filmini siler. Silindiyse `true`. */
export async function discard({ id, title }) {
  if (!await confirm(t('home.delete.title', { title }), t('made.delete.text'), t('made.delete'), { danger: true })) return false;
  try {
    await factory.drop(id);
    await call('delete_journey', { id });
    toast(t('made.deleted'));
    return true;
  } catch (error) { report(error); return false; }
}

export async function made(journey, opened) {
  const { id, solo } = journey, { kind } = solo, { part } = KINDS[kind];
  let view = opened, before, told, reload;
  const stops = [];
  const sage = new Companion(Math.min(240, innerHeight * 0.27), { above: true });
  const load = (prepare) => call('open_stage', { id, stage: 0, prepare });
  factory.ensure(id, 0, view);

  const title = h('h1', null, journey.title);
  const steps = h('ol', { class: 'made-steps' });
  const foot = h('div', { class: 'made-foot' });
  const state = h('span', { class: 'terminal-state' });
  const screen = h('button', { type: 'button', data: { silent: '' }, style: { '--tone': partTone(part) }, onclick: () => enter() },
    h('span', { class: 'terminal-screen' }, art(part), h('i', { class: 'shutter left' }), h('i', { class: 'shutter right' })), state);

  /** Adımın durumu: ready, working, waiting, failed. */
  function look(step) {
    if (step === 'draw') {
      if (view.video && !view.stale) return { state: 'ready' };
      const job = factory.state(id, 0);
      if (job?.error) return { state: 'failed', error: job.error };
      return job ? { state: 'working', text: t('quiz.percent', { n: Math.floor(job.progress * 100) }) } : { state: 'waiting' };
    }
    const piece = view.pieces[step];
    if (piece.state === 'missing') return { state: 'waiting' };
    if (piece.state !== 'working') return piece;
    if (awaits(id, 0, step, piece.step)) return { state: 'working', text: t('step.asking'), chat: true };
    return { state: 'working', text: piece.step === 'making' ? '' : t(`step.${piece.step}`) };
  }

  /** Yeniden yapılırken eskisi açılabilir. */
  const usable = () => Boolean({ video: view.video, game: view.game, pdf: view.pages.length }[kind]);

  function enter() {
    if (usable()) { sfx('open'); return go(part, { id, stage: 0 }); }
    const now = STEPS[kind].map((step) => ({ step, ...look(step) })).find((one) => one.state !== 'ready');
    if (now?.chat) return openChat();
    // Çizilirken film canlı izlenebilir.
    if (now?.step === 'draw' && now.state === 'working') { sfx('open'); return go('video', { id, stage: 0 }); }
    sfx('hover');
    return sage.say(t('made.sage.wait'), { mood: 'think', stay: 7000 });
  }

  const save = (action) => call('lesson_action', { id, stage: 0, kind, action })
    .then((done) => { if (done && action === 'save') toast(t('reader.saved'), 'good'); }).catch(report);

  function actions(ready, failed, drawing) {
    if (failed) {
      return trouble(failed.error, {
        retry: async () => {
          if (failed.step === 'draw') factory.retry(id, 0);
          view = await load(true);
          draw();
        },
        // Yapay zekânın yazdığı film çizilemiyorsa yeniden denemek yetmeyebilir; o zaman yeniden yazdırılır.
        extra: failed.step === 'draw' && view.script?.program && rewritable() && button(t('remake.video'), { kind: 'ghost', icon: 'retry', onclick: () => rewrite(id, 0, 'video') }),
      });
    }
    if (!usable()) {
      return [drawing && button(t('made.live'), { icon: 'play', silent: true, onclick: enter }), h('p', { class: 'small muted' }, t('made.leave'))].filter(Boolean);
    }
    return h('div', { class: 'row center' },
      button(t(OPEN[kind]), { kind: 'primary big', icon: kind === 'pdf' ? 'file' : 'play', silent: true, onclick: enter }),
      kind !== 'game' && button(t('common.save'), { icon: 'save', onclick: () => save('save') }),
      ready && rewritable() && button(t(`remake.${kind}`), { kind: 'ghost', icon: kind === 'pdf' ? 'image' : 'retry', onclick: () => rewrite(id, 0, kind) }));
  }

  const mute = kind === 'video' ? voiceWarning(id, 0, journey.language, () => view) : null;

  function draw() {
    mute?.draw();
    const now = STEPS[kind].map((step) => ({ step, ...look(step) }));
    const failed = now.find((one) => one.state === 'failed'), ready = now.every((one) => one.state === 'ready');
    const open = usable(), stage = failed && !open ? 'failed' : open ? 'ready' : 'working';
    screen.className = `terminal made-screen ${stage}`;
    state.textContent = ready ? t(`made.ready.${kind}`) : open ? t('terminal.remaking') : failed ? t('terminal.failed') : t(`made.working.${kind}`);
    steps.hidden = ready;
    steps.replaceChildren(...now.map((one) => h('li', { class: one.state },
      h('i', { 'aria-hidden': 'true' }, one.state === 'ready' && icon('check', 16)), h('b', null, t(`made.step.${one.step}`)),
      h('small', null, one.chat ? h('button', { type: 'button', class: 'link', onclick: () => openChat() }, one.text) : one.text))));
    // Yüzde her değiştiğinde düğmeler yeniden kurulmasın: odak kaybolur.
    const drawing = now.some((one) => one.step === 'draw' && one.state === 'working');
    const shape = JSON.stringify([stage, ready, drawing, failed?.step, failed?.error]);
    if (shape !== before) {
      if (before && stage === 'ready') { sfx('fanfare'); burst(screen, 'bit', 26, 300); }
      before = shape;
      foot.replaceChildren(...[actions(ready, failed, drawing)].flat());
    }
    const text = failed ? t('made.sage.failed') : ready ? t(`made.sage.${kind}`) : t(asking(id, 0).length ? 'made.sage.asking' : 'made.sage.working');
    if (told !== undefined && told !== text) speak(text, ready);
  }
  function speak(text, happy) {
    told = text;
    sage.say(text, { mood: happy ? 'happy' : 'calm', stay: 9000 });
  }

  const refresh = () => {
    clearTimeout(reload);
    reload = setTimeout(async () => {
      try {
        // Başlık, not yazılınca konudan kısa bir ada döner.
        const [found, info] = await Promise.all([load(false), call('get_journey', { id })]);
        view = found;
        title.textContent = info.title;
        draw();
      } catch (error) { if (title.isConnected) report(error); }
    }, 60);
  };
  stops.push(await on('stage', (event) => { if (event.journey === id) refresh(); }));
  document.addEventListener('asks', draw);
  stops.push(() => document.removeEventListener('asks', draw));
  const drawn = ({ detail }) => { if (detail.journey === id) (detail.done ? refresh() : draw()); };
  factory.addEventListener('change', drawn);
  stops.push(() => factory.removeEventListener('change', drawn));
  draw();
  refresh();

  return {
    node: h('div', { class: 'stage-view made' },
      h('header', { class: 'topbar' },
        button(t('gate.home'), { kind: 'ghost', icon: 'back', onclick: () => go('home', { shelf: 'made' }) }),
        h('span', { class: 'grow' }), mute?.node,
        button('', { kind: 'ghost', icon: 'trash', title: t('made.delete'), onclick: async () => { if (await discard({ id, title: title.textContent })) go('home', { shelf: 'made' }); } })),
      h('div', { class: 'stage-head' },
        h('small', null, [t(`make.kind.${kind}`), t(`make.style.${solo.style}`), t(sizeKey(kind, solo.style, solo.size))].join(' · ')), title),
      h('div', { class: 'made-main' }, screen, steps, foot),
      h('div', { class: 'stage-side' }, sage.node)),
    scene: { x: 0.5, y: 0.4, r: 0.3, glow: 0.85, floor: 1, horizon: 0.74, grid: 0.5, rain: 0.45, smoke: 0.35 },
    keep: () => ({ id, stage: 0 }),
    enter: () => setTimeout(() => { told = ''; draw(); }, 700),
    leave: () => { clearTimeout(reload); stops.forEach((stop) => stop()); },
  };
}
