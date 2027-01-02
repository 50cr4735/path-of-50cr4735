// Yolculuk haritası: karanlık zeminden ışıklı çekirdeğe tırmanan bir devre kulesi.
// Her basamak altıgen bir platformdur; tırmandıkça arka plan aydınlanır.
import { h, s, icon, clamp, lerp, wait } from '../dom.js';
import { t } from '../i18n.js';
import { calm, go } from '../app.js';
import { button } from '../ui.js';
import { isStudent } from '../roles.js';
import { openShare } from '../share.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { burst, leaves } from '../fx.js';
import { backdrop } from '../backdrop.js';
import { circuit, link } from '../circuit.js';
import { laurel } from '../laurel.js';
import { Companion } from '../companion.js';
import { meter } from '../meter.js';
import { PARTS } from '../parts.js';
import { openSettings } from '../settings.js';
import { purse, streak } from './home.js';

export const dayRange = (stage) => (stage.day_start === stage.day_end
  ? t('path.day', { day: stage.day_start }) : t('path.days', { from: stage.day_start, to: stage.day_end }));

/** Yandan görünen altıgen platform: üst yüz, kalınlık, ışıklı kenar. */
const platform = (symbol) => s('svg', { class: 'platform', viewBox: '-74 -46 148 104', 'aria-hidden': 'true' },
  s('path', { class: 'halo', d: 'M70 8L35 36H-35L-70 8-35-20H35Z' }),
  s('g', { class: 'block' },
    s('path', { class: 'side', d: 'M-62 0L-31 25H31L62 0V17L31 42H-31L-62 17Z' }),
    s('path', { class: 'ports', d: 'M-24 34H-8M8 34H24M-50 14l12 10M50 14l-12 10' }),
    s('path', { class: 'top', d: 'M62 0L31 25H-31L-62 0-31-25H31Z' }),
    s('path', { class: 'rim', d: 'M51 0L25.5 20H-25.5L-51 0-25.5-20H25.5Z' }),
    s('g', { class: 'symbol', transform: 'translate(-15 -16) scale(1.25 1.2)' }, icon(symbol, 24).firstChild)));

/** Kartın platformun ortasına ve ekranın altına uzaklığı (piksel). */
const CARD_TOP = 64, CARD_GAP = 24;

const remSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

const symbolOf = (stage, last) => (stage.lit ? 'check' : !stage.unlocked ? 'lock' : last ? 'star' : 'play');
const stateOf = (stage) => (stage.lit ? 'done' : stage.unlocked ? 'open' : 'locked');

export async function path({ id, fresh = false, completed }) {
  const journey = await call('get_journey', { id });
  const { stages, units } = journey;
  const student = isStudent();
  // Öğretmenin yolculuğunda yanan basamak, dersi hazır olandır; öğrencininkinde bitirilen.
  for (const stage of stages) stage.lit = journey.open ? stage.ready : stage.completed;
  // Dosyayla gelmeyen ve bu cihazda hazırlanamayan ders.
  const absent = (stage) => !stage.ready && (student || (journey.imported && journey.source_mode === 'strict'));
  const current = stages.findIndex((stage) => !stage.lit);
  const focus = current < 0 ? stages.length - 1 : current;
  const done = stages.filter((stage) => stage.lit).length;
  // Yeni bitirilen basamak önce eski haliyle çizilir, sonra gözün önünde tamamlanır.
  const celebrate = completed !== undefined && !journey.open && stages[completed]?.completed;

  const world = h('div', { class: 'world' });
  const climb = h('div', { class: 'climb', tabindex: '-1' }, world);
  const sage = new Companion(Math.min(250, innerHeight * 0.29), { above: true });
  sage.node.classList.add('path-sage');
  const progress = meter(Math.min(stages.length, 24), t('path.progress'));
  const jump = button(t('path.jump'), { kind: 'primary', icon: 'next', onclick: () => glide(places[focus].y) });
  jump.classList.add('path-jump');
  let places = [], nodes = [], trail, height = 0, card, ride = 0;

  // ---- Yerleşim: aşağıdan yukarıya ----
  function layout() {
    const rem = remSize();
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
    // Yolun en altındaki basamağın uzun kartı da sığsın diye altına gereken yer bırakılır.
    const lack = Math.max(0, ...places.slice(0, 4).map((place, i) => CARD_TOP + cardHeight(i) + CARD_GAP - place.up));
    for (const place of [...places, ...banners]) place.up += lack;
    const summit = up + lack + 9 * rem;
    height = Math.round(summit + view * 0.6);
    for (const place of places) place.y = height - place.up;
    draw({ rem, width, view, banners, summit: height - summit });
  }

  function cardHeight(index) {
    const sample = cardOf(index);
    sample.style.visibility = 'hidden';
    world.append(sample);
    const high = sample.offsetHeight;
    sample.remove();
    return high;
  }

  function draw({ rem, width, view, banners, summit }) {
    const links = places.slice(1).map((place, i) => link(places[i], place));
    const route = `M${places[0].x} ${places[0].y}${links.join('')}`;
    // Hat zirvedeki çekirdeğe, alttan da zemine bağlanır.
    const last = places.at(-1), base = height - view * 0.12;
    const whole = `M${places[0].x} ${base}V${places[0].y}${links.join('')}${link(last, { x: width / 2, y: summit - 2 * rem })}`;
    trail = s('g', { class: 'trail-lit' }, s('path', { d: route, pathLength: 1 }), s('path', { d: route, pathLength: 1 }));
    const trails = s('svg', { class: 'trails', width, height, viewBox: `0 0 ${width} ${height}` },
      s('path', { class: 'trail-edge', d: whole }), s('path', { class: 'trail-bed', d: whole }), s('path', { class: 'trail-dash', d: whole }), trail);

    nodes = stages.map((stage, i) => {
      const place = places[i], side = place.x > width / 2 ? 'left' : 'right';
      const shown = celebrate && i === completed ? { ...stage, lit: false } : celebrate && i === completed + 1 ? { ...stage, unlocked: false } : stage;
      const node = h('button', {
        type: 'button', class: `step ${stateOf(shown)} label-${side}${journey.open && i !== focus ? ' quiet' : ''}`, style: { left: `${place.x}px`, top: `${place.y}px` },
        'aria-label': `${i + 1}. ${stage.title}, ${t(`path.state.${stateOf(stage)}`)}`,
        onclick: () => open(i),
      }, platform(symbolOf(shown, i === stages.length - 1)),
      h('span', { class: 'step-label' }, h('small', null, dayRange(stage)), h('b', null, stage.title)));
      return node;
    });

    world.style.height = `${height}px`;
    world.replaceChildren(
      circuit({ width, height, top: summit - 6 * rem, middle: Math.min(21 * rem, width * 0.29), seed: stages.length * 97 + 5 }),
      h('div', { class: 'summit', style: { top: `${summit}px` } }, laurel(), h('b', null, icon('star', 46)),
        h('p', null, (journey.open ? current < 0 : journey.completed) ? t(journey.open ? 'path.all' : 'path.arrived') : t('path.goal', { level: t(`level.${journey.to_level}`) }))),
      trails,
      h('div', { class: 'launch', style: { left: `${places[0].x}px`, top: `${base}px` } }, h('i'), h('i'), h('i')),
      ...banners.map(({ unit, up }, i) => h('div', { class: 'unit', style: { top: `${height - up}px` } },
        h('small', null, t('path.unit', { n: i + 1 })), h('h2', null, unit.title), unit.goal && h('p', null, unit.goal))),
      ...nodes, sage.node,
    );
    setTrail(celebrate ? completed : focus, true);
    stand(celebrate ? completed : focus, true);
  }

  /** Yanan hat `index` basamağına kadar uzar; payı hattın gerçek uzunluğundan bulunur. */
  function setTrail(index, now) {
    const measure = (count) => {
      const line = s('path', { d: `M${places[0].x} ${places[0].y}${places.slice(1, count + 1).map((place, i) => link(places[i], place)).join('')}` });
      return line.getTotalLength();
    };
    const part = index ? measure(index) / measure(places.length - 1) : 0;
    for (const line of trail.children) {
      line.style.transition = now ? 'none' : '';
      line.style.strokeDashoffset = 1 - part;
    }
    trail.style.opacity = part ? 1 : 0;
  }

  /** 50cr4735 basamağın, yazının olmadığı yanında durur. */
  function stand(index, now) {
    const { x, y } = places[index], right = nodes[index].classList.contains('label-left');
    sage.node.style.transition = now ? 'none' : '';
    sage.node.classList.toggle('flip', !right);
    // Yer varsa yoldan uzak durur: ne kukuletası ne balonu üstteki platformu örter.
    const side = right ? (climb.clientWidth || innerWidth) - x : x;
    const away = clamp(side - sage.wide * 0.5 - 250, 78, 7 * remSize()), lean = away > 100 ? 0.44 : 0.3;
    sage.node.style.left = `${x + (right ? 1 : -1) * (sage.wide * 0.5 + away)}px`;
    // Konuşma balonu platformdan uzağa açılır ve ekranın kenarında kesilmez.
    sage.node.style.setProperty('--lean', `${lean * 100}%`);
    sage.node.style.setProperty('--room', `${side - away - sage.wide * lean - 14}px`);
    sage.node.style.top = `${y + sage.high * 0.34}px`;
  }

  // ---- Kaydırma: tırmandıkça zemin aşağıda kalır, ışık güçlenir ----
  function look() {
    const view = climb.clientHeight;
    const range = Math.max(1, height - view);
    const part = 1 - climb.scrollTop / range;
    backdrop.to({
      x: 0.5, y: lerp(0.86, 0.25, part ** 0.8), r: 0.25, glow: lerp(0.45, 1.5, part ** 1.4), ring: clamp((part - 0.86) * 9, 0, 1),
      horizon: Math.min(1.3, (height - view * 0.3 - climb.scrollTop) / view), floor: 1,
      grid: 0.7, rain: 0.5, smoke: lerp(0.25, 0.6, part), lift: -part * height * 0.0004,
    });
    const at = places[focus].y - climb.scrollTop;
    jump.classList.toggle('shown', at < -40 || at > climb.clientHeight + 40);
    jump.classList.toggle('up', at < 0);
  }

  const scrollFor = (y) => clamp(y - climb.clientHeight * 0.56, 0, height - climb.clientHeight);

  // Kullanıcı tekerleği çevirince ya da bir yere basınca kendiliğinden kaydırma durur.
  async function glide(y, time = 900) {
    const from = climb.scrollTop, to = scrollFor(y), mine = ++ride;
    if (calm()) { climb.scrollTop = to; return; }
    const start = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        if (mine !== ride) { resolve(); return; }
        const part = Math.min(1, (now - start) / time);
        climb.scrollTop = lerp(from, to, part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2);
        if (part < 1 && climb.isConnected) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  // ---- Basamak kartı ----
  function cardOf(index) {
    const stage = stages[index], { x } = places[index];
    const parts = PARTS.map((part) => h('li', { class: stage[part.done] ? 'on' : '' }, icon(stage[part.done] ? 'check' : part.icon, 18), t(`part.${part.id}`)));
    const started = PARTS.some((part) => stage[part.done]);
    const width = Math.min(26 * remSize(), climb.clientWidth - 32);
    const left = clamp(x - width / 2, 16, climb.clientWidth - width - 16);
    return h('div', {
      class: `step-card panel ${stateOf(stage)}`, data: { index },
      style: { left: `${left}px`, width: `${width}px`, 'max-height': `${climb.clientHeight - bar.offsetHeight - 2 * CARD_GAP}px`, '--at': `${clamp(x - left, 24, width - 24)}px` },
    },
    h('small', { class: 'muted' }, `${t('path.step', { n: index + 1 })} · ${dayRange(stage)}`),
    h('h3', null, stage.title),
    // Ekrandan uzun metin kartın içinde kayar, düğme yerinde kalır.
    h('div', { class: 'step-text' }, h('p', null, stage.summary),
      stage.objectives.length > 0 && h('ul', { class: 'objectives' }, stage.objectives.map((goal) => h('li', null, goal)))),
    stage.unlocked && !absent(stage) && h('ul', { class: 'parts' }, parts),
    stage.unlocked && absent(stage) ? h('p', { class: 'row muted small' }, icon('file', 18), t('path.absent'))
      : stage.unlocked ? button(journey.open ? t(stage.ready ? 'path.look' : 'path.make') : stage.completed ? t('path.review') : started ? t('path.continue') : t('path.start'), { kind: stage.lit ? 'glass' : 'primary big', icon: 'next', onclick: () => go('stage', { id, stage: index }) })
      : h('p', { class: 'row muted small' }, icon('lock', 18), t('path.locked', { stage: stages.findIndex((s2) => !s2.completed) + 1 })));
  }

  function close() {
    card?.remove();
    card = undefined;
  }

  function open(index) {
    const same = card?.dataset.index === String(index);
    close();
    if (same) return;
    ride += 1;
    card = cardOf(index);
    card.style.top = `${places[index].y + CARD_TOP}px`;
    world.append(card);
    sfx(stages[index].unlocked ? 'open' : 'cell');
    // Kart küçükten büyüyerek açılır; görünür alana sığdırırken ölçekten etkilenmeyen gerçek boyutu kullanılır.
    const bottom = card.offsetTop + card.offsetHeight + CARD_GAP - climb.clientHeight;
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
      return sage.say(t('path.sage.arrived'), { mood: 'proud' });
    }
    if (current !== completed + 1) return undefined;
    setTrail(completed + 1);
    stand(completed + 1);
    await glide(places[completed + 1].y, 1300);
    next.className = next.className.replace(/\blocked\b/, 'open');
    next.querySelector('.symbol').replaceChildren(icon(symbolOf(stages[completed + 1], completed + 2 === stages.length), 24).firstChild);
    burst(next, 'bit', 26, 280);
    sfx('core');
    mark(next);
    return sage.say(t('path.sage.next', { stage: stages[completed + 1].title }), { mood: 'happy' });
  }

  const mark = (node) => node.append(h('span', { class: 'start-tag' }, t(journey.open ? 'path.tag.make' : PARTS.some((part) => stages[focus][part.done]) ? 'path.tag.continue' : 'path.tag.start')));

  async function enter() {
    layout();
    progress.set(done / stages.length);
    climb.addEventListener('scroll', look, { passive: true });
    climb.addEventListener('wheel', () => { ride += 1; }, { passive: true });
    climb.addEventListener('pointerdown', (event) => {
      ride += 1;
      if (!event.target.closest('.step-card, .step')) close();
    });
    backdrop.speed = 7;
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
      return sage.say(t(journey.open ? 'path.sage.open' : 'path.sage.first'));
    }
    await wait(600);
    if (journey.open) return sage.say(t(current < 0 ? 'path.sage.ready' : 'path.sage.open'), { mood: current < 0 ? 'proud' : 'calm' });
    if (current < 0) return sage.say(t('path.sage.arrived'), { mood: 'proud' });
    return sage.say(t('path.sage.today', { stage: stages[focus].title }));
  }

  const relayout = () => {
    const at = climb.scrollTop / height, opened = card?.dataset.index;
    close();
    layout();
    climb.scrollTop = at * height;
    if (current >= 0) mark(nodes[current]);
    look();
    if (opened) open(Number(opened));
  };
  let timer;
  const resized = () => { clearTimeout(timer); timer = setTimeout(relayout, 200); };
  addEventListener('resize', resized);

  // Pencere açıkken hazırlanan dersler haritada da yansın.
  const share = async () => {
    await openShare(id);
    if (world.isConnected && journey.open) go('path', { id });
  };

  const bar = h('header', { class: 'topbar path-bar' },
    button('', { kind: 'ghost', icon: 'back', title: t('gate.home'), onclick: () => go('home') }),
    h('div', { class: 'path-title' }, h('b', null, journey.title), h('small', null, journey.open ? t('path.ready', { done, n: stages.length }) : `${t('path.count', { done, n: stages.length })} · ${t('path.today', { day: Math.min(journey.today, journey.days), n: journey.days })}`,
      journey.source_mode === 'strict' && h('span', { class: 'strict', title: t('source.strict.about') }, icon('shield', 15), t('source.strict')))),
    h('div', { class: 'grow' }, progress),
    button(t('terms.button'), { icon: 'terms', onclick: () => go('terms', { id }) }),
    !student && button(t('share.open'), { kind: journey.open ? 'primary' : 'glass', icon: 'share', onclick: () => share() }), !journey.open && streak(), !journey.open && purse(journey.xp),
    button('', { kind: 'ghost', icon: 'gear', title: t('settings.title'), onclick: openSettings }));

  return {
    node: h('div', { class: 'journey' }, climb, bar, jump),
    keep: () => ({ id }),
    enter,
    leave: () => { removeEventListener('resize', resized); clearTimeout(timer); backdrop.speed = 2.4; },
  };
}
