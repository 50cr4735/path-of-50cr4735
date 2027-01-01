// Sinyal avı: kapsüller düşer; kurala uyanlar yakalanır, uymayanlar bırakılır.
// Kaçan doğru kapsül bir kez daha gelir.
import { h, wait } from '../dom.js';
import { t } from '../i18n.js';
import { calm } from '../app.js';
import { button } from '../ui.js';
import { burst } from '../fx.js';
import { sfx } from '../audio.js';
import { shuffle } from './shuffle.js';

const LANES = 4;

export const playable = ({ rule, hits, misses }) => Boolean(rule) && hits.length >= 5 && misses.length >= 4;

/** `pace`: kaybedilen her denemeden sonra büyür, kapsüller yavaşlar. */
export function play({ rule, hits, misses }, hud, { pace = 1 } = {}) {
  const queue = shuffle([...hits.map((text) => ({ text, fits: true })), ...misses.map((text) => ({ text, fits: false }))]);
  // Aynı türden kapsüller art arda yığılmasın.
  for (let i = 3; i < queue.length; i++) {
    if (![1, 2, 3].every((back) => queue[i - back].fits === queue[i].fits)) continue;
    const other = queue.findIndex((item, j) => j > i && item.fits !== queue[i].fits);
    if (other > 0) [queue[i], queue[other]] = [queue[other], queue[i]];
  }
  const total = queue.length;
  let solved = 0, running = false, frame;
  const settle = () => { solved += 1; hud.progress(solved / total); };
  const order = h('p', { class: 'rule' }, rule);

  // ---- Hareketsiz sürüm: kapsüller tek tek gösterilir, karar düğmelerle verilir ----
  if (calm()) {
    const card = h('div', { class: 'capsule still' });
    const decide = async (caught) => {
      const item = queue[0];
      if (!item || card.dataset.result) return;
      const right = caught === item.fits;
      card.dataset.result = right ? 'right' : 'wrong';
      if (right) hud.hit(card); else hud.miss(card);
      settle();
      await wait(right ? 500 : 1100);
      queue.shift();
      if (hud.ended()) return;
      if (queue.length) show(); else hud.won();
    };
    const show = () => { delete card.dataset.result; card.textContent = queue[0].text; };
    const pick = [button(t('game.catch'), { kind: 'primary big', icon: 'check', onclick: () => decide(true) }), button(t('game.skip'), { kind: 'glass big', icon: 'close', onclick: () => decide(false) })];
    return {
      node: h('div', { class: 'hunt calm-hunt' }, order, card, h('div', { class: 'row center' }, pick)),
      start: show, stop: () => {}, key: (event) => { if (['1', '2'].includes(event.key)) decide(event.key === '1'); },
    };
  }

  const lanes = Array.from({ length: LANES }, (_, i) => h('div', { class: 'lane' }, h('kbd', null, i + 1)));
  const field = h('div', { class: 'lanes' }, lanes);
  const falling = new Set();
  let lane = -1, last = 0, next = 0, caught = 0;

  function drop() {
    const item = queue.shift();
    let place;
    do place = Math.floor(Math.random() * LANES); while (place === lane);
    lane = place;
    const capsule = { ...item, lane, y: -70, node: null };
    capsule.node = h('button', { type: 'button', class: 'capsule', tabindex: -1, data: { silent: '' }, onpointerdown: () => grab(capsule) }, item.text);
    lanes[lane].append(capsule.node);
    falling.add(capsule);
  }

  const remove = async (capsule, cls, time) => {
    falling.delete(capsule);
    capsule.node.classList.add(cls);
    await wait(time);
    capsule.node.remove();
  };

  function grab(capsule) {
    if (!falling.has(capsule) || !running) return;
    settle();
    if (capsule.fits) {
      caught += 1;
      hud.hit(capsule.node);
      remove(capsule, 'right', 320);
    } else {
      hud.miss(capsule.node);
      remove(capsule, 'wrong', 900);
    }
  }

  function tick(now) {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (hud.paused()) return;
    const height = field.clientHeight;
    const fall = Math.max(6, 9.5 - caught * 0.25) * pace;
    next -= dt;
    if (next <= 0 && queue.length) { drop(); next = fall / 4.4; }
    for (const capsule of falling) {
      capsule.y += ((height + 20) / fall) * dt;
      capsule.node.style.transform = `translateY(${capsule.y}px)`;
      if (capsule.y < height - capsule.node.offsetHeight - 46) continue;
      if (!capsule.fits) { settle(); remove(capsule, 'gone', 300); continue; }
      // Doğru kapsül kaçtı: bir şans daha.
      hud.slip();
      burst(capsule.node, 'bit', 8, 140);
      remove(capsule, 'slipped', 500);
      if (capsule.second) settle(); else queue.push({ text: capsule.text, fits: true, second: true });
    }
    if (!queue.length && !falling.size) { running = false; hud.won(); }
  }

  return {
    node: h('div', { class: 'hunt' }, order, field),
    start() { running = true; last = performance.now(); frame = requestAnimationFrame(tick); sfx('go'); },
    stop() { running = false; cancelAnimationFrame(frame); },
    key(event) {
      const at = Number(event.key) - 1;
      if (!(at >= 0 && at < LANES)) return;
      const lowest = [...falling].filter((capsule) => capsule.lane === at && capsule.y > -20).sort((a, b) => b.y - a.y)[0];
      if (lowest) grab(lowest);
    },
  };
}
