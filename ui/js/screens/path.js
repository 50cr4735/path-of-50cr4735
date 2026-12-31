// Yolculuk haritası: karanlık denizden güneşli tapınağa tırmanan basamaklar.
// Her basamak bir sütun tamburudur; gökyüzü tırmandıkça aydınlanır.
import { h, s, icon, clamp, lerp, wait } from '../dom.js';
import { t } from '../i18n.js';
import { app, calm, go } from '../app.js';
import { button } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { burst, leaves } from '../fx.js';
import { sky } from '../sky.js';
import { olive, randomFrom, ship, temple } from '../land.js';
import { Companion } from '../companion.js';
import { meanderBar, meanderPath } from '../meander.js';
import { openSettings } from '../settings.js';
import { lamp, purse } from './home.js';

const PARTS = [['video_done', 'play'], ['notes_done', 'file'], ['quiz_done', 'star'], ['task_done', 'hand']];
const PARTS_NAMES = ['video', 'notes', 'quiz', 'task'];

export const dayRange = (stage) => (stage.day_start === stage.day_end
  ? t('path.day', { day: stage.day_start }) : t('path.days', { from: stage.day_start, to: stage.day_end }));

/** Yandan görünen sütun tamburu: üst yüz, yivli yan yüz. */
function drum(symbol) {
  const flutes = Array.from({ length: 11 }, (_, i) => {
    const angle = Math.PI * ((i + 1) / 12);
    const x = Math.cos(angle) * 60, y = Math.sin(angle) * 27;
    return `M${x.toFixed(1)} ${y.toFixed(1)}v24`;
  }).join('');
  return s('svg', { class: 'drum', viewBox: '-74 -46 148 104', 'aria-hidden': 'true' },
    s('ellipse', { class: 'shade', cy: 32, rx: 68, ry: 25 }),
    s('g', { class: 'block' },
      s('path', { class: 'side', d: 'M-60 0V25A60 27 0 0 0 60 25V0Z' }),
      s('path', { class: 'flutes', d: flutes }),
      s('ellipse', { class: 'top', rx: 60, ry: 27 }),
      s('ellipse', { class: 'rim', rx: 50, ry: 21 }),
      s('g', { class: 'laurel' }, [-1, 1].map((side) => s('g', { transform: `scale(${side} 1)` },
        Array.from({ length: 7 }, (_, i) => {
          const a = 0.95 - i * 0.29, x = Math.cos(a) * 41, y = Math.sin(a) * 16.5;
          return s('path', { d: 'M0 0Q6-5 13 0 6 5 0 0Z', transform: `translate(${x} ${y}) rotate(${-68 - i * 14})` });
        })))),
      s('g', { class: 'symbol', transform: 'translate(-15 -16) scale(1.25 1.2)' }, icon(symbol, 24).firstChild)));
}

const symbolOf = (stage, last) => (stage.completed ? 'check' : !stage.unlocked ? 'lock' : last ? 'star' : 'play');
const stateOf = (stage) => (stage.completed ? 'done' : stage.unlocked ? 'open' : 'locked');

export async function path({ id, fresh = false, completed }) {
  const journey = await call('get_journey', { id });
  const { stages, units } = journey;
  const current = stages.findIndex((stage) => !stage.completed);
  const focus = current < 0 ? stages.length - 1 : current;
  const done = stages.filter((stage) => stage.completed).length;
  // Yeni bitirilen basamak önce eski haliyle çizilir, sonra gözün önünde tamamlanır.
  const celebrate = completed !== undefined && stages[completed]?.completed;

  const world = h('div', { class: 'world' });
  const climb = h('div', { class: 'climb', tabindex: '-1' }, world);
  const sage = new Companion(Math.min(190, innerHeight * 0.23));
  sage.node.classList.add('path-sage');
  const progress = meanderBar(18, t('path.progress'));
  const jump = button(t('path.jump'), { kind: 'gold', icon: 'next', onclick: () => glide(places[focus].y) });
  jump.classList.add('path-jump');
  let places = [], nodes = [], trail, height = 0, card;

  // ---- Yerleşim: aşağıdan yukarıya ----
  function layout() {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = climb.clientWidth || innerWidth, view = climb.clientHeight || innerHeight;
    const swing = Math.min(13 * rem, width * 0.17);
    const banners = [];
    let up = view * 0.34;
    places = [];
    units.forEach((unit) => {
      up += (banners.length ? 8.5 : 5) * rem;
      banners.push({ unit, up });
      up += 8.2 * rem;
      for (let i = 0; i < unit.stage_count; i++) {
        if (i) up += 11.2 * rem;
        places.push({ up, x: width / 2 + swing * Math.sin(places.length * 0.95 + 0.4) });
      }
    });
    const summit = up + 9 * rem;
    height = Math.round(summit + view * 0.6);
    for (const place of places) place.y = height - place.up;
    draw({ rem, width, view, banners, summit: height - summit });
  }

  function mountain({ width, view, summit }) {
    const random = randomFrom(places.length * 97 + 5);
    const half = (y) => 15 * 16 + (width * 0.6 - 240) * (1 - Math.exp(-(y - summit) / 620));
    const left = [], right = [], ledges = [];
    for (let y = summit; y < height - view * 0.12; y += 46 + random() * 46) {
      const w = half(y);
      left.push([width / 2 - w - random() * 26, y]);
      right.push([width / 2 + w + random() * 26, y + random() * 20]);
      for (let i = 0; i < 2; i++) {
        const x = width / 2 + (random() * 2 - 1) * w * 0.94, size = 24 + random() * 80;
        ledges.push(`M${x.toFixed(0)} ${(y + random() * 40).toFixed(0)}q${(size / 2).toFixed(0)} ${(-10 - random() * 9).toFixed(0)} ${size.toFixed(0)} 0m-${(size * 0.6).toFixed(0)} 9h${(size * 0.35).toFixed(0)}`);
      }
    }
    const base = height - view * 0.1;
    const outline = [...left.reverse(), ...right].map(([x, y]) => `${x.toFixed(0)} ${y.toFixed(0)}`);
    return s('svg', { class: 'mountain', width, height, viewBox: `0 0 ${width} ${height}` },
      s('defs', null, s('linearGradient', { id: 'rock', x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: 0, 'stop-color': '#a04b22' }), s('stop', { offset: 0.35, 'stop-color': '#74351a' }),
        s('stop', { offset: 0.8, 'stop-color': '#34190f' }), s('stop', { offset: 1, 'stop-color': '#1d110c' }))),
      s('path', { class: 'rock', d: `M${-width * 0.1} ${base}L${outline.join('L')}L${width * 1.1} ${base}Z` }),
      s('path', { class: 'ledges', d: ledges.join('') }));
  }

  function draw({ rem, width, view, banners, summit }) {
    const curve = places.map(({ x, y }, i) => {
      if (!i) return `M${x} ${y}`;
      const before = places[i - 1], mid = (before.y + y) / 2;
      return `C${before.x} ${mid} ${x} ${mid} ${x} ${y}`;
    }).join('');
    const line = (cls, extra) => s('path', { d: curve, class: cls, ...extra });
    // İlerleme çizgisi yol boyunca ölçülür: her basamağın eğri üzerindeki payı.
    trail = line('trail-gold', { pathLength: 1 });
    const trails = s('svg', { class: 'trails', width, height, viewBox: `0 0 ${width} ${height}` }, line('trail-bed'), line('trail-dash'), trail);

    nodes = stages.map((stage, i) => {
      const place = places[i], side = place.x > width / 2 ? 'left' : 'right';
      const shown = celebrate && i === completed ? { ...stage, completed: false } : celebrate && i === completed + 1 ? { ...stage, unlocked: false } : stage;
      const node = h('button', {
        type: 'button', class: `step ${stateOf(shown)} label-${side}`, style: { left: `${place.x}px`, top: `${place.y}px` },
        'aria-label': `${i + 1}. ${stage.title}, ${t(`path.state.${stateOf(stage)}`)}`,
        onclick: () => open(i),
      }, drum(symbolOf(shown, i === stages.length - 1)),
      h('span', { class: 'step-label' }, h('small', null, dayRange(stage)), h('b', null, stage.title)));
      return node;
    });

    const random = randomFrom(stages.length + 3);
    const scenery = places.filter((_, i) => i % 3 === 1).map((place, i) => {
      const away = place.x > width / 2 ? -1 : 1;
      const size = (11 + random() * 5) * rem;
      return h('div', { class: 'scenery', style: { left: `${clamp(place.x + away * (width * 0.3 + random() * 60), size * 0.3, width - size * 0.3)}px`, top: `${place.y - 2 * rem}px`, width: `${size}px` } }, olive(31 + i * 7));
    });

    world.style.height = `${height}px`;
    world.replaceChildren(
      mountain({ width, view, summit }),
      h('div', { class: 'summit', style: { top: `${summit}px` } }, temple(6), h('p', null, journey.completed ? t('path.arrived') : t('path.goal', { level: t(`level.${journey.to_level}`) }))),
      ...scenery,
      h('div', { class: 'harbor' }, ship()),
      trails,
      ...banners.map(({ unit, up }, i) => h('div', { class: 'unit', style: { top: `${height - up}px` } },
        h('small', null, t('path.unit', { n: i + 1 })), h('h2', null, unit.title), unit.goal && h('p', null, unit.goal))),
      ...nodes, sage.node,
    );
    setTrail(celebrate ? completed : focus, true);
    stand(celebrate ? completed : focus, true);
  }

  function setTrail(index, now) {
    const total = trail.getTotalLength();
    // Eğrinin uzunluğu düğümler arasında az değişir; dikey pay yeterince doğrudur.
    const part = places.length > 1 ? (places[0].y - places[index].y) / (places[0].y - places.at(-1).y) : 0;
    trail.style.transition = now ? 'none' : '';
    trail.style.strokeDashoffset = 1 - part;
    trail.style.opacity = part && total ? 1 : 0;
  }

  /** Sokrates basamağın, yazının olmadığı yanında durur. */
  function stand(index, now) {
    const { x, y } = places[index], right = nodes[index].classList.contains('label-left');
    sage.node.style.transition = now ? 'none' : '';
    sage.node.classList.toggle('flip', !right);
    sage.state.flip = !right;
    const left = x + (right ? 1 : -1) * sage.size * 0.95;
    sage.node.style.left = `${left}px`;
    // Konuşma balonu taşlardan uzağa açılır ve ekranın kenarında kesilmez.
    sage.node.style.setProperty('--room', `${right ? (climb.clientWidth || innerWidth) - left : left}px`);
    sage.node.style.top = `${y + sage.size * 0.4}px`;
  }

  // ---- Kaydırma: gökyüzü yükseklikle aydınlanır ----
  function look() {
    const range = Math.max(1, height - climb.clientHeight);
    const part = 1 - climb.scrollTop / range;
    const below = (height - climb.clientHeight * 0.1 - climb.scrollTop) / climb.clientHeight;
    sky.to({
      day: lerp(0.97, 0.42, part ** 0.8), sea: Math.min(1.25, below), sunX: lerp(0.72, 0.5, part), sunY: lerp(0.86, 0.33, part ** 0.7),
      sunR: lerp(0.09, 0.25, part), lift: part * height * 0.0004, dim: 0,
    });
    const at = places[focus].y - climb.scrollTop;
    jump.classList.toggle('shown', at < -40 || at > climb.clientHeight + 40);
    jump.classList.toggle('up', at < 0);
  }

  const scrollFor = (y) => clamp(y - climb.clientHeight * 0.56, 0, height - climb.clientHeight);

  async function glide(y, time = 900) {
    const from = climb.scrollTop, to = scrollFor(y);
    if (calm()) { climb.scrollTop = to; return; }
    const start = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const part = Math.min(1, (now - start) / time);
        climb.scrollTop = lerp(from, to, part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);
        if (part < 1 && climb.isConnected) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  // ---- Basamak kartı ----
  function open(index) {
    const same = card?.dataset.index === String(index);
    card?.remove();
    card = undefined;
    if (same) return;
    const stage = stages[index], { x, y } = places[index];
    const parts = PARTS.map(([key, name], i) => h('li', { class: stage[key] ? 'on' : '' }, icon(stage[key] ? 'check' : name, 18), t(`part.${PARTS_NAMES[i]}`)));
    const started = PARTS.some(([key]) => stage[key]);
    const width = Math.min(26 * parseFloat(getComputedStyle(document.documentElement).fontSize), climb.clientWidth - 32);
    card = h('div', { class: `step-card panel ${stateOf(stage)}`, data: { index }, style: { left: `${clamp(x - width / 2, 16, climb.clientWidth - width - 16)}px`, top: `${y + 64}px`, width: `${width}px`, '--at': `${clamp(x - clamp(x - width / 2, 16, climb.clientWidth - width - 16), 24, width - 24)}px` } },
      h('small', { class: 'muted' }, `${t('path.step', { n: index + 1 })} · ${dayRange(stage)}`),
      h('h3', null, stage.title),
      h('p', null, stage.summary),
      stage.objectives.length > 0 && h('ul', { class: 'objectives' }, stage.objectives.map((goal) => h('li', null, goal))),
      stage.unlocked && h('ul', { class: 'parts' }, parts),
      stage.unlocked
        ? button(stage.completed ? t('path.review') : started ? t('path.continue') : t('path.start'), { kind: stage.completed ? 'stone' : 'gold big', icon: 'next', onclick: () => go('stage', { id, stage: index }) })
        : h('p', { class: 'row muted small' }, icon('lock', 18), t('path.locked', { stage: stages.findIndex((s2) => !s2.completed) + 1 })));
    world.append(card);
    sfx(stage.unlocked ? 'open' : 'heart');
    // Kart küçükten büyüyerek açılır; görünür alana sığdırırken ölçekten etkilenmeyen gerçek boyutu kullanılır.
    const bottom = card.offsetTop + card.offsetHeight + 32 - climb.clientHeight;
    if (climb.scrollTop < bottom) climb.scrollTo({ top: bottom, behavior: calm() ? 'auto' : 'smooth' });
  }

  // ---- Biten basamağın töreni ----
  async function rise() {
    await wait(500);
    const node = nodes[completed];
    node.className = node.className.replace(/\b(open|locked)\b/, 'done');
    node.querySelector('.symbol').replaceChildren(icon('check', 24).firstChild);
    burst(node, 'shard', 16, 300);
    burst(node, 'spark', 26, 420);
    sfx('step');
    await wait(650);
    const next = nodes[completed + 1];
    if (!next) {
      await glide(0, 2600);
      leaves(110);
      sfx('fanfare');
      return sage.say(t('path.sage.arrived'), { pose: 'up', mood: { smile: 1, laurel: 1 } });
    }
    if (current !== completed + 1) return undefined;
    setTrail(completed + 1);
    stand(completed + 1);
    await glide(places[completed + 1].y, 1300);
    next.className = next.className.replace(/\blocked\b/, 'open');
    next.querySelector('.symbol').replaceChildren(icon(symbolOf(stages[completed + 1], completed + 2 === stages.length), 24).firstChild);
    burst(next, 'dust', 22, 260);
    sfx('coin');
    mark(next);
    return sage.say(t('path.sage.next', { stage: stages[completed + 1].title }), { mood: { smile: 0.9 } });
  }

  const mark = (node) => node.append(h('span', { class: 'start-tag' }, t(PARTS.some(([key]) => stages[focus][key]) ? 'path.tag.continue' : 'path.tag.start')));

  async function enter() {
    layout();
    progress.set(done / stages.length);
    climb.addEventListener('scroll', look, { passive: true });
    climb.addEventListener('pointerdown', (event) => {
      if (card && !event.target.closest('.step-card, .step')) { card.remove(); card = undefined; }
    });
    sky.speed = 7;
    climb.scrollTop = fresh && !calm() ? 0 : scrollFor(places[celebrate ? completed : focus].y);
    look();
    if (celebrate) return rise();
    if (current >= 0) mark(nodes[current]);
    if (fresh && !calm()) {
      // İlk açılışta varılacak yer gösterilir, sonra başlangıca inilir.
      world.classList.add('revealing');
      await wait(1100);
      await glide(places[0].y, Math.min(4200, 1600 + height * 0.35));
      world.classList.remove('revealing');
      return sage.say(t('path.sage.first'), { pose: 'point', mood: { smile: 0.9 } });
    }
    await wait(600);
    if (current < 0) return sage.say(t('path.sage.arrived'), { mood: { smile: 1, laurel: 1 } });
    return sage.say(t('path.sage.today', { stage: stages[focus].title }));
  }

  const relayout = () => { const at = climb.scrollTop / height; layout(); climb.scrollTop = at * height; if (current >= 0) mark(nodes[current]); look(); };
  let timer;
  const resized = () => { clearTimeout(timer); timer = setTimeout(relayout, 200); };
  addEventListener('resize', resized);

  return {
    node: h('div', { class: 'journey' }, climb,
      h('header', { class: 'topbar path-bar' },
        button('', { kind: 'ghost', icon: 'back', title: t('gate.home'), onclick: () => go('home') }),
        h('div', { class: 'path-title' }, h('b', null, journey.title), h('small', null, `${t('path.count', { done, n: stages.length })} · ${t('path.today', { day: Math.min(journey.today, journey.days), n: journey.days })}`)),
        h('div', { class: 'grow' }, progress), lamp(), purse(journey.xp),
        button('', { kind: 'ghost', icon: 'gear', title: t('settings.title'), onclick: openSettings })),
      jump),
    land: { sea: 1.4 },
    keep: () => ({ id }),
    enter,
    leave: () => { removeEventListener('resize', resized); clearTimeout(timer); sky.speed = 2.4; },
  };
}
