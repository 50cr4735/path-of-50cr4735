// Tiyatro: ders videosu çizilirken canlı önizlemesi, bitince oynatıcı.
import { h, s, clamp, icon } from '../dom.js';
import { t } from '../i18n.js';
import { app, earn, go, saveSettings } from '../app.js';
import { button, countUp, report, select, toast, trouble } from '../ui.js';
import { asset, call } from '../api.js';
import { duck, sfx } from '../audio.js';
import { burst } from '../fx.js';
import { sky } from '../sky.js';
import { meanderBar } from '../meander.js';
import { factory } from '../video/factory.js';
import { timeline } from '../video/timeline.js';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const LIGHTS = { day: 0.3, sea: 1.15, sunX: 0.5, sunY: 1.3, sunR: 0.1, dim: 0.72, lift: 0 };

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// Seyirciler: arkadan görünen başlar. Her biri biraz farklı.
const HAIR = {
  bun: () => s('circle', { cy: -37, r: 12 }),
  crest: () => s('path', { d: 'M-30 -6C-34 -50 34 -50 30 -6L22 -12C22 -36-22 -36-22 -12ZM-5 -30L-7 -58Q0 -64 7 -58L5 -30Z' }),
  hat: () => s('path', { d: 'M-46 -8Q0 -24 46 -8 0 4-46 -8ZM-22 -14Q0 -52 22 -14Z' }),
  curls: () => [-22, -11, 0, 11, 22].map((cx) => s('circle', { cx, cy: -14 - Math.sqrt(576 - cx * cx * 0.9) * 0.55, r: 9 })),
  laurel: () => s('path', { class: 'laurel', d: 'M-28 -6Q0 4 28 -6M-24 -5l-7 -9M-14 -2l-6 -10M14 -2l6 -10M24 -5l7 -9' }),
};

function audience() {
  const kinds = Object.keys(HAIR), people = [];
  for (const [row, count] of [[0, 13], [1, 12]]) {
    for (let i = 0; i < count; i++) {
      const x = ((i + (row ? 0.5 : 0) + 0.25) / 12.5) * 1600 + ((i * 37) % 19) - 9;
      people.push(s('g', { transform: `translate(${x} ${row ? 118 : 74}) scale(${row ? 1.12 : 0.92})`, class: `row-${row}` },
        s('g', { class: 'person', style: { 'animation-delay': `${-((i * 0.73 + row * 1.9) % 4)}s` } },
          s('path', { d: 'M-62 130C-62 58-38 42-13 36V16H13V36C38 42 62 58 62 130Z' }), s('ellipse', { rx: 25, ry: 29 }), HAIR[kinds[(i * 3 + row * 2) % kinds.length]]())));
    }
  }
  return s('svg', { class: 'audience', viewBox: '0 0 1600 190', preserveAspectRatio: 'xMidYMin slice', 'aria-hidden': 'true' }, people);
}

export async function video({ id, stage }) {
  const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
  const info = journey.stages[stage];
  const chapters = view.script && view.voice ? timeline(view.script, view.voice).scenes.map(({ scene, start }) => ({ start, title: scene.heading })) : [];
  const frame = h('div', { class: 'frame' });
  const player = h('div', { class: 'player' }, frame);
  const list = h('ol', { class: 'chapters' });
  const crowd = audience();
  const stops = [];
  const act = (action) => call('lesson_action', { id, stage, kind: 'video', action })
    .then((done) => { if (done && action === 'save') toast(t('reader.saved'), 'good'); }).catch(report);
  const file = h('div', { class: 'row', hidden: true },
    button(t('theater.reveal'), { icon: 'folder', onclick: () => act('reveal') }),
    button(t('common.save'), { icon: 'save', onclick: () => act('save') }));

  // ---- Video henüz yokken ----

  const skip = button(t('door.skip.video'), {
    kind: 'ghost',
    onclick: async () => { try { await earn('complete_part', { id, stage, part: 'video' }); go('stage', { id, stage }); } catch (error) { report(error); } },
  });

  function workshop() {
    const canvas = h('canvas', { class: 'preview', width: 640, height: 360, 'aria-hidden': 'true' });
    const progress = meanderBar(20, t('theater.drawing'));
    const percent = h('b');
    const caption = h('div', { class: 'workshop' }, h('h2', null, t('theater.drawing'), ' ', percent), progress, h('p', { class: 'muted' }, t('theater.drawing.text')));
    frame.replaceChildren(canvas);
    player.append(caption);
    const update = async ({ detail } = {}) => {
      if (detail && (detail.journey !== id || detail.stage !== stage)) return;
      const job = factory.state(id, stage);
      if (detail?.done || !job) {
        const fresh = await call('open_stage', { id, stage, prepare: false });
        if (fresh.video) { stop(); caption.remove(); sfx('fanfare'); theater(fresh.video); }
        return;
      }
      if (job.error) {
        stop();
        caption.remove();
        frame.replaceChildren(trouble(job.error, { retry: () => { factory.retry(id, stage); workshop(); }, extra: skip }));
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

  function theater(path) {
    // Seyirciler film hazır olunca salona girer.
    setTimeout(() => crowd.classList.add('in'), 50);
    // Video yeniden çizilince adı değişmez; adresteki sayı, oynatıcının eski dosyadan kalan parçaları kullanmasını önler.
    const film = h('video', { src: `${asset(path)}?${Date.now()}`, preload: 'auto', playsinline: true });
    const progress = meanderBar(26, t('theater.progress'));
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

    const items = chapters.map(({ start, title }) => h('li', null, h('button', { type: 'button', onclick: () => { poster = false; film.currentTime = start + 0.05; play(true); } }, h('small', null, clock(start)), h('span', null, title))));
    list.replaceChildren(...items);

    // İlk oynatmaya kadar afiş olarak açılış sahnesi görünür.
    let poster = true;
    film.addEventListener('loadedmetadata', () => { if (poster) film.currentTime = Math.min(4, film.duration / 3); });

    function play(on = film.paused) {
      if (on && poster) { poster = false; film.currentTime = 0; }
      if (on) { curtain.hidden = true; film.play().catch(report); } else film.pause();
    }
    const swap = (playing) => {
      toggle.replaceChildren(icon(playing ? 'pause' : 'play'));
      toggle.title = playing ? t('theater.pause') : t('theater.play');
      toggle.setAttribute('aria-label', toggle.title);
      player.classList.toggle('playing', playing);
      big.hidden = playing || film.ended;
      if (playing) crowd.classList.remove('cheer');
      // Oyun başlayınca ışıklar söner.
      sky.to({ ...LIGHTS, dim: playing ? 0.92 : LIGHTS.dim });
      duck(playing);
    };
    film.addEventListener('play', () => swap(true));
    film.addEventListener('pause', () => swap(false));
    film.addEventListener('loadedmetadata', () => ticks.replaceChildren(...chapters.slice(1).map(({ start }) => h('i', { style: { left: `${(start / film.duration) * 100}%` } }))));
    film.addEventListener('error', () => {
      if (!film.isConnected) return;
      frame.replaceChildren(trouble({ code: 'video', detail: film.error?.message }, { retry: () => theater(path), extra: skip }));
      bar.remove();
    });
    const tick = () => {
      const now = poster ? 0 : film.currentTime, part = now / (film.duration || 1);
      progress.set(part);
      rail.setAttribute('aria-valuenow', Math.round(part * 100));
      rail.setAttribute('aria-valuetext', clock(now));
      time.textContent = `${clock(now)} / ${clock(film.duration || 0)}`;
      const at = chapters.findLastIndex(({ start }) => now >= start - 0.4);
      items.forEach((item, i) => {
        if (item.classList.contains('now') === (i === at)) return;
        item.classList.toggle('now', i === at);
        if (i === at) item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    film.addEventListener('timeupdate', tick);
    film.addEventListener('seeked', tick);
    film.addEventListener('loadedmetadata', tick);
    film.addEventListener('ended', () => ended(film, curtain, play));

    const seek = (event) => {
      const box = rail.getBoundingClientRect();
      poster = false;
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
      if (event.key === ' ' && !event.target.closest('button')) { event.preventDefault(); play(); } else if (jump) { event.preventDefault(); poster = false; film.currentTime = clamp(film.currentTime + jump, 0, film.duration - 0.1); } else if (event.key.toLowerCase() === 'f') full.click();
    };
    addEventListener('keydown', keys);
    stops.push(() => { removeEventListener('keydown', keys); clearTimeout(idle); film.pause(); film.removeAttribute('src'); film.load(); });
    player.theater = { film, play };
  }

  async function ended(film, curtain, play) {
    if (document.fullscreenElement) await document.exitFullscreen();
    let reward;
    try { reward = await earn('complete_part', { id, stage, part: 'video' }); } catch (error) { report(error); return; }
    const after = reward.journey.stages[stage];
    const next = after.notes_done ? (after.quiz_done ? null : 'quiz') : 'notes';
    const xp = h('b', null, '+0');
    const prize = reward.gained > 0 && h('div', { class: 'prize' }, icon('coin', 40), xp);
    curtain.replaceChildren(...[
      h('h2', null, t('theater.end')), prize,
      h('div', { class: 'row center' },
        button(t('theater.again'), { icon: 'retry', onclick: () => { film.currentTime = 0; play(true); } }),
        next ? button(t(`theater.next.${next}`), { kind: 'gold big', icon: 'next', onclick: () => go(next, { id, stage }) })
          : button(t('common.back'), { kind: 'gold big', onclick: () => go('stage', { id, stage }) })),
    ].filter(Boolean));
    curtain.hidden = false;
    crowd.classList.add('cheer');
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
      crowd, h('div', { class: 'theater-main' }, player, list)),
    sky: LIGHTS,
    keep: () => ({ id, stage }),
    enter: () => { if (view.video) theater(view.video); else { factory.ensure(id, stage, view); workshop(); } },
    leave: () => { duck(false); stops.forEach((stop) => stop()); },
  };
}
