// Hologram ekranı: ders videosu çizilirken canlı önizlemesi, bitince oynatıcı.
import { h, clamp, icon } from '../dom.js';
import { t } from '../i18n.js';
import { app, earn, go, saveSettings } from '../app.js';
import { busy, button, countUp, report, select, toast, trouble } from '../ui.js';
import { asset, call } from '../api.js';
import { duck, sfx } from '../audio.js';
import { burst } from '../fx.js';
import { meter } from '../meter.js';
import { PARTS } from '../parts.js';
import { announceTerms } from '../terms.js';
import { rewritable, rewrite } from '../remake.js';
import { spatial } from '../lab/bundle.js';
import { factory } from '../video/factory.js';
import { timeline } from '../video/timeline.js';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
/** Filmin çevresi düz ve kımıltısızdır: göz filmden kaymasın. */
const LIGHTS = { glow: 0.3, grid: 0, rain: 0, smoke: 0, dim: 1 };

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Bölümler videoyla birlikte saklanır; eski sürümlerde çizilen videonunkiler sahnelerinden bulunur. */
const partsOf = ({ chapters, stale, script, voice }) => (chapters.length || stale || script?.program || !voice ? chapters : timeline(script, voice).scenes.map(({ scene, start }) => ({ name: scene.heading, at: start })));

export async function video({ id, stage }) {
  const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
  const info = journey.stages[stage];
  const frame = h('div', { class: 'frame' });
  const player = h('div', { class: 'player' }, frame);
  const list = h('ol', { class: 'chapters' });
  const stops = [];
  let shut = null;
  const act = (action) => call('lesson_action', { id, stage, kind: 'video', action })
    .then((done) => { if (done && action === 'save') toast(t('reader.saved'), 'good'); }).catch(report);
  /** Üç boyutlu film, grafik ayarı değişince yeniden yazdırılmadan o ayarla baştan çizilir. */
  const redraw = view.script?.program && spatial(view.script.program) && button(t('theater.redraw'), { icon: 'film', kind: 'ghost', onclick: () => busy(redraw, async () => {
    await factory.redraw(id, stage);
    toast(t('theater.redrawing'), 'good');
  }) });
  const file = h('div', { class: 'row', hidden: true },
    rewritable() && button(t('remake.video'), { icon: 'retry', kind: 'ghost', onclick: () => rewrite(id, stage, 'video') }),
    redraw,
    button(t('theater.reveal'), { icon: 'folder', onclick: () => act('reveal') }),
    button(t('common.save'), { icon: 'save', onclick: () => act('save') }));

  // ---- Video henüz yokken ----

  const skip = !journey.solo && button(t('terminal.skip.video'), {
    kind: 'ghost',
    onclick: async () => { try { await earn('complete_part', { id, stage, part: 'video' }); go('stage', { id, stage }); } catch (error) { report(error); } },
  });

  function workshop() {
    const canvas = h('canvas', { class: 'preview', width: 960, height: 540, 'aria-hidden': 'true' });
    const progress = meter(30, t('theater.drawing'));
    const percent = h('b');
    const caption = h('div', { class: 'workshop' }, h('h2', null, t(journey.solo ? 'made.working.video' : 'theater.drawing'), ' ', percent), progress, h('p', { class: 'muted' }, t(journey.solo ? 'made.leave' : 'theater.drawing.text')));
    frame.replaceChildren(canvas);
    player.append(caption);
    const update = async ({ detail } = {}) => {
      if (detail && (detail.journey !== id || detail.stage !== stage)) return;
      const job = factory.state(id, stage);
      if (detail?.done || !job) {
        const fresh = await call('open_stage', { id, stage, prepare: false });
        if (fresh.video) { stop(); caption.remove(); sfx('fanfare'); theater(fresh); }
        return;
      }
      if (job.error) {
        stop();
        caption.remove();
        // Derse özel film çizilemiyorsa yeniden denemek yetmeyebilir; o zaman yeniden yazdırılır.
        const redo = view.script?.program && rewritable() && button(t('remake.video'), { kind: 'ghost', icon: 'retry', onclick: () => rewrite(id, stage, 'video') });
        frame.replaceChildren(trouble(job.error, { retry: () => { factory.retry(id, stage); workshop(); }, extra: [redo, skip] }));
        return;
      }
      percent.textContent = t('quiz.percent', { n: Math.floor(job.progress * 100) });
      progress.set(job.progress);
      if (job.preview) canvas.getContext('2d').drawImage(job.preview, 0, 0);
    };
    const stop = () => factory.removeEventListener('change', update);
    factory.addEventListener('change', update);
    stops.push(stop);
    update();
  }

  // ---- Oynatıcı ----

  function theater(now) {
    const chapters = partsOf(now);
    shut?.();
    // Video yeniden çizilince adı değişmez; adresteki sayı, oynatıcının eski dosyadan kalan parçaları kullanmasını önler.
    const film = h('video', { src: `${asset(now.video)}?${Date.now()}`, preload: 'auto', playsinline: true });
    const progress = meter(1, t('theater.progress'));
    const ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' });
    const rail = h('div', { class: 'rail', role: 'slider', tabindex: 0, 'aria-label': t('theater.progress') }, progress, ticks);
    const time = h('span', { class: 'time' }, '0:00');
    const toggle = button('', { kind: 'primary', icon: 'play', title: t('theater.play'), silent: true, onclick: () => play() });
    const big = h('button', { type: 'button', class: 'big-play', 'aria-label': t('theater.play'), data: { silent: '' }, onclick: () => play() }, icon('play', 58));
    const speed = select(SPEEDS.map((value) => [String(value), `${t('theater.speed', { n: value })}`]), '1', (value) => { film.playbackRate = Number(value); });
    speed.setAttribute('aria-label', t('theater.speed.label'));
    const volume = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: app.settings.video_volume, 'aria-label': t('theater.volume'), oninput: () => { film.volume = Number(volume.value); }, onchange: () => saveSettings({ video_volume: Number(volume.value) }).catch(report) });
    const full = button('', { kind: 'ghost', icon: 'full', title: t('theater.full'), onclick: () => (document.fullscreenElement ? document.exitFullscreen() : player.requestFullscreen()) });
    const bar = h('div', { class: 'player-bar' }, toggle, time, rail, speed, h('label', { class: 'volume' }, icon('sound'), volume), full);
    const curtain = h('div', { class: 'curtain', hidden: true });
    film.volume = Number(volume.value);
    frame.replaceChildren(film, big, curtain);
    player.append(bar);
    file.hidden = false;

    const items = chapters.map(({ name, at }) => h('li', null, h('button', { type: 'button', onclick: () => { unveil(); film.currentTime = at + 0.05; play(true); } }, h('small', null, clock(at)), h('span', null, name))));
    list.replaceChildren(...items);
    if (now.script?.fell_back) list.append(h('li', { class: 'plain' }, t('theater.plain')));

    // İlk oynatmaya kadar afiş olarak açılış sahnesi görünür. Sonradan duraklatınca büyük düğme
    // geri gelmez: slaytı okumak için durduran biri onun altında kalanı da görür.
    let poster = true;
    const unveil = () => { poster = false; big.remove(); };
    film.addEventListener('loadedmetadata', () => { if (poster) film.currentTime = Math.min(4, film.duration / 3); });

    function play(on = film.paused) {
      if (on && poster) { unveil(); film.currentTime = 0; }
      if (on) { curtain.hidden = true; film.play().catch(report); } else film.pause();
    }
    const swap = (playing) => {
      toggle.replaceChildren(icon(playing ? 'pause' : 'play'));
      toggle.title = playing ? t('theater.pause') : t('theater.play');
      toggle.setAttribute('aria-label', toggle.title);
      player.classList.toggle('playing', playing);
      duck(playing);
    };
    film.addEventListener('play', () => swap(true));
    film.addEventListener('pause', () => swap(false));
    film.addEventListener('loadedmetadata', () => ticks.replaceChildren(...chapters.slice(1).map(({ at }) => h('i', { style: { left: `${(at / film.duration) * 100}%` } }))));
    film.addEventListener('error', () => {
      if (!film.isConnected) return;
      shut();
      frame.replaceChildren(trouble({ code: 'video', detail: film.error?.message }, { retry: () => theater(now), extra: skip }));
    });
    const tick = () => {
      const moment = poster ? 0 : film.currentTime, part = moment / (film.duration || 1);
      progress.set(part);
      rail.setAttribute('aria-valuenow', Math.round(part * 100));
      rail.setAttribute('aria-valuetext', clock(moment));
      time.textContent = `${clock(moment)} / ${clock(film.duration || 0)}`;
      const current = chapters.findLastIndex(({ at }) => moment >= at - 0.4);
      items.forEach((item, i) => {
        if (item.classList.contains('now') === (i === current)) return;
        item.classList.toggle('now', i === current);
        if (i === current) item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    film.addEventListener('timeupdate', tick);
    film.addEventListener('seeked', tick);
    film.addEventListener('loadedmetadata', tick);
    film.addEventListener('ended', () => ended(film, curtain, play));

    const seek = (event) => {
      const box = rail.getBoundingClientRect();
      unveil();
      film.currentTime = clamp((event.clientX - box.left) / box.width, 0, 0.999) * (film.duration || 0);
      tick();
    };
    rail.addEventListener('pointerdown', (event) => { rail.setPointerCapture(event.pointerId); seek(event); });
    rail.addEventListener('pointermove', (event) => { if (rail.hasPointerCapture(event.pointerId)) seek(event); });
    film.addEventListener('click', () => play());

    // Fare durunca tam ekranda denetimler gizlenir.
    let idle;
    player.addEventListener('pointermove', () => {
      player.classList.remove('idle');
      clearTimeout(idle);
      idle = setTimeout(() => player.classList.add('idle'), 2400);
    });

    const keys = (event) => {
      if (event.target.closest('select, input') || document.querySelector('dialog[open]')) return;
      const jump = { ArrowLeft: -5, ArrowRight: 5 }[event.key];
      if (event.key === ' ' && !event.target.closest('button')) { event.preventDefault(); play(); } else if (jump) { event.preventDefault(); unveil(); film.currentTime = clamp(film.currentTime + jump, 0, film.duration - 0.1); } else if (event.key.toLowerCase() === 'f') full.click();
    };
    addEventListener('keydown', keys);
    shut = () => {
      shut = null;
      removeEventListener('keydown', keys);
      clearTimeout(idle);
      bar.remove();
      film.pause();
      film.removeAttribute('src');
      film.load();
    };
    player.theater = { film, play };
  }

  /** Eskisi izlenirken yenisi çizildiyse perdeye o gelir. */
  const renewed = async ({ detail }) => {
    if (!shut || !detail.done || detail.journey !== id || detail.stage !== stage) return;
    const fresh = await call('open_stage', { id, stage, prepare: false });
    if (shut && fresh.video) theater(fresh);
  };
  factory.addEventListener('change', renewed);
  stops.push(() => { factory.removeEventListener('change', renewed); shut?.(); });

  async function ended(film, curtain, play) {
    if (document.fullscreenElement) await document.exitFullscreen();
    let reward;
    try { reward = await earn('complete_part', { id, stage, part: 'video' }); } catch (error) { report(error); return; }
    announceTerms(journey, stage, info);
    const after = reward.journey.stages[stage];
    const next = !journey.solo && PARTS.find(({ done }) => !after[done])?.id;
    const xp = h('b', null, '+0');
    const prize = reward.gained > 0 && h('div', { class: 'prize' }, icon('core', 40), xp);
    curtain.replaceChildren(...[
      h('h2', null, t(journey.solo ? 'made.end' : 'theater.end')), prize,
      h('div', { class: 'row center' },
        button(t('theater.again'), { icon: 'retry', onclick: () => { film.currentTime = 0; play(true); } }),
        next ? button(t(`theater.next.${next}`), { kind: 'primary big', icon: 'next', onclick: () => go(next, { id, stage }) })
          : button(t('common.back'), { kind: 'primary big', onclick: () => go('stage', { id, stage }) })),
    ].filter(Boolean));
    curtain.hidden = false;
    sfx('fanfare');
    if (prize) {
      burst(prize, 'spark', 26, 380);
      countUp(xp, reward.gained, { format: (n) => `+${n}` });
    }
  }

  return {
    node: h('div', { class: 'theater' },
      h('header', { class: 'topbar' },
        button('', { kind: 'ghost', icon: 'back', title: t('common.back'), onclick: () => go('stage', { id, stage }) }),
        h('b', { class: 'bar-title' }, info.title), h('span', { class: 'grow' }), file),
      h('div', { class: 'theater-main' }, player, list)),
    scene: LIGHTS,
    keep: () => ({ id, stage }),
    enter: () => {
      factory.ensure(id, stage, view);
      if (view.video) theater(view); else workshop();
    },
    leave: () => { duck(false); stops.forEach((stop) => stop()); },
  };
}
