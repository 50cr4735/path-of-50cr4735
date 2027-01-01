// Yeni yolculuk: konu → belgeler → düzey → süre → özet. Soruları 50cr4735 sorar.
import { h, s, icon, clamp } from '../dom.js';
import { t as _t, explain, fileSize, has } from '../i18n.js';
import { isTeacher } from '../roles.js';
import { app, calm, go } from '../app.js';
import { button, busy, choices, field, report, toast, trouble } from '../ui.js';
import { call, on, onDrop } from '../api.js';
import { sfx } from '../audio.js';
import { burst } from '../fx.js';
import { Companion } from '../companion.js';
import { meter } from '../meter.js';
import { modelName } from '../picker.js';

/** Öğretmene kendisi değil, öğrencileri sorulur. */
const t = (key, values) => (isTeacher() && has(`class.${key}`) ? _t(`class.${key}`, values) : _t(key, values));

const DAYS = [3, 7, 14, 30, 90, 180, 365];
const MINUTES = [15, 30, 45, 60, 90, 120];
const MAX_FILES = 10;
const MAX_DAYS = 730;
const STEPS = ['topic', 'files', 'level', 'time', 'summary'];
const TIPS = 5;

const daysText = (days) => (DAYS.includes(days) && days >= 7 ? t(`span.${days}`) : t('stat.days', { n: days }));

const SOURCES = [['reference', 'globe'], ['strict', 'shield']];

/** Belgelerin bırakıldığı veri yuvası: bacakları ve taranan çekirdeğiyle bir çip. */
function slot() {
  const legs = [70, 90, 110, 130, 150, 170].map((at) => `M${at} 50V34M${at} 190V206M50 ${at}H34M190 ${at}H206`).join('');
  return s('svg', { class: 'slot', viewBox: '0 0 240 240', 'aria-hidden': 'true' },
    s('path', { class: 'legs', d: legs }),
    s('rect', { class: 'chip', x: 50, y: 50, width: 140, height: 140, rx: 16 }),
    s('rect', { class: 'die', x: 72, y: 72, width: 96, height: 96, rx: 8 }),
    s('path', { class: 'paper', d: 'M99 88h28l17 17v47H99zM127 88v17h17M108 118h27M108 129h27M108 140h17' }),
    s('path', { class: 'scan', d: 'M66 120H174' }));
}

/** Yol çizilirken düğümden düğüme ilerleyen devre hattı. */
function trace() {
  const points = Array.from({ length: 7 }, (_, i) => [20 + i * 60, i % 2 ? 24 : 66]);
  const d = points.map(([x, y], i) => (i ? `H${x - 51}L${x - 9} ${y}H${x}` : `M${x} ${y}`)).join('');
  return s('svg', { class: 'trace', viewBox: '0 0 400 90', 'aria-hidden': 'true' },
    s('path', { class: 'bed', d }), s('path', { class: 'flow', d, pathLength: 1 }),
    points.map(([cx, cy], i) => s('circle', { cx, cy, r: 8, style: { '--i': i } })));
}

export function wizard({ draft, step = 0 } = {}) {
  const request = draft ?? { topic: '', goal: '', files: [], source_mode: 'reference', from_level: 0, to_level: 3, days: 30, minutes_per_day: 30 };
  let at = step;
  let stopDrop;
  const sage = new Companion(Math.min(330, innerHeight * 0.38, innerWidth * 0.25), { above: true });
  const progress = meter(STEPS.length, t('wizard.progress'));
  const body = h('div', { class: 'wizard-body' });
  const back = button(t('common.back'), { kind: 'ghost', icon: 'back', onclick: () => move(-1) });
  const next = button(t('common.next'), { kind: 'primary big', icon: 'next', onclick: () => move(1) });
  const foot = h('div', { class: 'row wizard-foot' }, back, h('span', { class: 'grow' }), next);

  // ---- 1. Konu ----
  function topic() {
    const area = h('textarea', {
      class: 'topic', rows: 2, maxlength: 600, placeholder: t('wizard.topic.hint'), value: request.topic,
      'aria-label': t('wizard.topic'), oninput: () => { request.topic = area.value; check(); },
      onkeydown: (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); move(1); } },
    });
    const ideas = t('wizard.ideas').split('|').map((idea) => h('button', {
      type: 'button', class: 'choice', onclick: () => { area.value = request.topic = idea; check(); area.focus(); },
    }, idea));
    setTimeout(() => area.focus(), 80);
    return [
      area, h('div', { class: 'choices' }, ideas),
      field(t('wizard.goal'), h('input', {
        value: request.goal, maxlength: 600, placeholder: t('wizard.goal.hint'), oninput: (event) => { request.goal = event.target.value; },
      }), { optional: true }),
    ];
  }

  // ---- 2. Belgeler ----
  function files() {
    const list = h('ul', { class: 'file-list' });
    // Yüklenen belgelere ne kadar bağlı kalınacağı yalnızca belge varken sorulur.
    const mode = h('div', { class: 'source-mode' },
      h('h3', null, t('source.title')),
      choices(SOURCES.map(([id, name]) => [id, icon(name, 26), h('b', null, t(`source.${id}`)), h('small', null, t(`source.${id}.about`))]),
        request.source_mode, (id) => { request.source_mode = id; }, { cls: 'sources', label: t('source.title') }));
    const why = h('p', { class: 'muted' }, t('wizard.files.why'));
    const chip = slot();
    const zone = h('button', {
      type: 'button', class: 'drop', onclick: async () => {
        try { add(await call('pick_files')); } catch (error) { report(error); }
      },
    }, chip, h('b', null, t('wizard.files.drop')), h('small', null, t('wizard.files.kinds', { n: MAX_FILES })));

    function add(checked) {
      const fresh = checked.filter((file) => !request.files.some((old) => old.path === file.path));
      for (const file of fresh.filter((f) => f.problem)) toast(`${file.name}: ${explain({ code: file.problem })}`, 'bad');
      const good = fresh.filter((file) => !file.problem);
      if (request.files.length + good.length > MAX_FILES) toast(t('wizard.files.limit', { n: MAX_FILES }), 'bad');
      const room = good.slice(0, MAX_FILES - request.files.length);
      if (!room.length) return;
      request.files.push(...room);
      chip.classList.remove('reading');
      void chip.getBoundingClientRect();
      chip.classList.add('reading');
      burst(chip, 'bit', 22, 260);
      sfx('step');
      draw();
    }

    function draw() {
      const filled = request.files.length > 0;
      zone.classList.toggle('filled', filled);
      mode.hidden = !filled;
      why.hidden = filled;
      list.replaceChildren(...request.files.map((file) => h('li', null,
        icon(file.kind === 'image' ? 'image' : 'file'),
        h('span', { class: 'grow name' }, file.name),
        h('span', { class: 'small muted' }, fileSize(file.bytes)),
        button('', { kind: 'ghost', icon: 'close', title: t('common.remove'), onclick: () => { request.files.splice(request.files.indexOf(file), 1); draw(); } }))));
      next.lastChild.textContent = filled ? t('common.next') : t('wizard.files.skip');
    }

    onDrop(async (event) => {
      zone.classList.toggle('over', event.type === 'enter' || event.type === 'over');
      if (event.type !== 'drop') return;
      try { add(await call('inspect_files', { paths: event.paths })); } catch (error) { report(error); }
    }).then((stop) => { if (STEPS[at] === 'files' && zone.isConnected) stopDrop = stop; else stop(); });
    draw();
    return h('div', { class: 'files-step' }, zone, h('div', { class: 'files-side' }, why, list, mode));
  }

  // ---- 3. Düzey: üzerine tıklanan bir merdiven ----
  function level() {
    let mode = 'from';
    const from = h('b'), to = h('b');
    const tabs = choices([['from', h('small', null, t('wizard.from')), from], ['to', h('small', null, t('wizard.to')), to]], mode,
      (id) => { mode = id; draw(); }, { cls: 'level-tabs', label: t('wizard.level') });
    const stairs = Array.from({ length: 6 }, (_, i) => h('button', {
      type: 'button', class: 'stair', style: { '--i': i }, data: { silent: '' },
      onclick: () => {
        if (mode === 'from') {
          request.from_level = Math.min(i, 4);
          if (request.to_level <= request.from_level) request.to_level = request.from_level + 1;
          mode = 'to';
        } else if (i > request.from_level) request.to_level = i;
        else { request.from_level = Math.min(i, 4); request.to_level = Math.max(request.to_level, request.from_level + 1); }
        sfx('step');
        draw();
      },
    }, h('span', { class: 'stair-flag' }), h('span', { class: 'stair-name' }, t(`level.${i}`))));
    const about = h('p', { class: 'level-about' });

    function draw() {
      tabs.set(mode);
      from.textContent = t(`level.${request.from_level}`);
      to.textContent = t(`level.${request.to_level}`);
      stairs.forEach((stair, i) => {
        stair.classList.toggle('inside', i >= request.from_level && i <= request.to_level);
        stair.classList.toggle('start', i === request.from_level);
        stair.classList.toggle('goal', i === request.to_level);
        stair.firstChild.textContent = i === request.from_level ? t('wizard.here') : i === request.to_level ? t('wizard.target') : '';
      });
      about.textContent = t(`level.${mode === 'from' ? request.from_level : request.to_level}.about`);
    }
    draw();
    return [tabs, h('div', { class: 'stairs' }, stairs), about];
  }

  // ---- 4. Süre ----
  function time() {
    const estimate = h('p', { class: 'estimate' });
    const preview = h('div', { class: 'estimate-path', 'aria-hidden': 'true' });
    const custom = h('input', {
      type: 'number', min: 1, max: MAX_DAYS, value: request.days, 'aria-label': t('wizard.days.custom'),
      oninput: () => {
        const days = Math.round(Number(custom.value));
        if (days >= 1) { request.days = clamp(days, 1, MAX_DAYS); presets.set(request.days); draw(); }
      },
      onchange: () => { custom.value = request.days; },
    });
    const presets = choices(DAYS.map((d) => [d, daysText(d)]), request.days,
      (days) => { request.days = days; custom.value = days; draw(); }, { label: t('wizard.days') });
    const minutes = choices(MINUTES.map((m) => [m, t('wizard.minutes', { n: m })]), request.minutes_per_day,
      (value) => { request.minutes_per_day = value; draw(); }, { label: t('wizard.daily') });

    let asked = 0;
    async function draw() {
      const mine = (asked += 1);
      const size = await call('plan_size', { days: request.days, minutes: request.minutes_per_day });
      if (mine !== asked) return;
      const hours = Math.round((request.days * request.minutes_per_day) / 60);
      estimate.replaceChildren(
        h('b', null, t('wizard.stages', { n: size.stages })), h('span', null, t('wizard.units', { n: size.units })),
        h('span', null, t('wizard.hours', { n: Math.max(1, hours) })));
      const dots = preview.children.length;
      if (dots > size.stages) [...preview.children].slice(size.stages).forEach((dot) => dot.remove());
      for (let i = dots; i < size.stages; i++) preview.append(h('i', { style: { '--i': i, 'animation-delay': `${(i - dots) * 14}ms` } }));
      if (dots && dots !== size.stages) sfx('hover');
    }
    draw();
    return [
      h('h3', null, t('wizard.days')),
      h('div', { class: 'days-row' }, presets, h('label', { class: 'custom-days' }, custom, h('span', null, t('wizard.days.unit')))),
      h('h3', null, t('wizard.daily')), minutes,
      h('div', { class: 'estimate-box' }, preview, estimate),
      request.files.length > 0 && request.source_mode === 'strict' && h('p', { class: 'small muted' }, t('source.length')),
    ];
  }

  // ---- 5. Özet ----
  function summary() {
    const line = (label, value, target) => [
      h('dt', null, label), h('dd', { class: 'selectable' }, value),
      button(t('common.change'), { kind: 'ghost', onclick: () => show(target) }),
    ];
    const demo = app.settings.provider === 'demo', group = app.profile?.audience;
    const who = isTeacher() && [t(`class.level.${group.level}`), group.group, group.age_from && `${group.age_from}–${group.age_to ?? group.age_from}`].filter(Boolean).join(' · ');
    return [
      h('dl', { class: 'summary' },
        who && [h('dt', null, t('gate.class')), h('dd', { class: 'selectable' }, who), button(t('common.change'), { kind: 'ghost', onclick: () => go('gate', { edit: true }) })],
        line(t('wizard.topic'), [request.topic, request.goal && h('small', null, request.goal)], 0),
        line(t('wizard.files'), request.files.length ? [request.files.map((f) => f.name).join(', '), h('small', null, t(`source.${request.source_mode}`))] : t('wizard.files.none'), 1),
        line(t('wizard.level'), `${t(`level.${request.from_level}`)} → ${t(`level.${request.to_level}`)}`, 2),
        line(t('wizard.time'), `${daysText(request.days)}, ${t('wizard.perday', { n: request.minutes_per_day })}`, 3)),
      demo
        ? h('p', { class: 'demo-note' }, t('wizard.demo'))
        : h('p', { class: 'small muted' }, t({ ollama: 'wizard.model.local', compatible: 'wizard.model.own', chat: 'wizard.model.chat' }[app.settings.provider] ?? 'wizard.model', { model: modelName() })),
    ];
  }

  const PAGES = [topic, files, level, time, summary];
  const problem = () => (at === 0 && !request.topic.trim() ? t('wizard.topic.empty') : '');
  const check = () => next.classList.toggle('waiting', Boolean(problem()));

  function show(index) {
    stopDrop?.();
    stopDrop = undefined;
    const forward = index >= at;
    at = index;
    progress.set((at + 1) / STEPS.length);
    next.lastChild.textContent = at === STEPS.length - 1 ? t('wizard.create') : t('common.next');
    foot.hidden = false;
    const page = h('div', { class: `wizard-page page-${STEPS[at]} ${forward ? 'from-right' : 'from-left'}` }, PAGES[at]());
    body.replaceChildren(page);
    body.scrollTop = 0;
    check();
    sage.say(t(`wizard.ask.${STEPS[at]}`));
  }

  function move(direction) {
    if (direction < 0 && at === 0) return go('home');
    if (direction > 0 && problem()) {
      sfx('wrong');
      sage.say(problem(), { mood: 'think' });
      return undefined;
    }
    if (direction > 0 && at === STEPS.length - 1) return busy(next, create);
    sfx('page');
    return show(at + direction);
  }

  // ---- Yol çizilirken ----
  let making = false, gone = false;
  async function create() {
    making = true;
    foot.hidden = true;
    const status = h('h2', null, t('creating.files'));
    const clock = h('span', { class: 'small muted' });
    const tip = h('p', { class: 'tip' }, t('tip.0'));
    const cancel = button(t('creating.cancel'), { kind: 'ghost', onclick: () => call('cancel_creating') });
    body.replaceChildren(h('div', { class: 'creating' }, trace(), status, clock, tip, cancel));
    progress.set(1);
    sage.say(t('creating.sage'), { mood: 'think' });

    const began = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.round((Date.now() - began) / 1000);
      if (seconds > 4) clock.textContent = t('creating.time', { n: seconds });
      if (seconds % 9 === 0) tip.textContent = t(`tip.${(seconds / 9) % TIPS}`);
    }, 1000);
    const stop = await on('creating', (name) => { status.textContent = t(`creating.${name}`); });
    try {
      const wanted = { ...request, files: request.files.map((file) => file.path) };
      const [journey] = await Promise.all([
        call('create_journey', { request: wanted }),
        // Demo anında biter; yolun çizildiği yine de görülsün.
        new Promise((resolve) => { setTimeout(resolve, calm() ? 0 : 2400); }),
      ]);
      if (gone) return undefined;
      sfx('fanfare');
      await go('path', { id: journey.id, fresh: true });
    } catch (error) {
      if (gone) return undefined;
      if (error.detail === 'cancelled') return show(STEPS.length - 1);
      sfx('wrong');
      body.replaceChildren(trouble(error, {
        retry: create, extra: button(t('common.back'), { kind: 'ghost', onclick: () => show(STEPS.length - 1) }),
      }));
      sage.say(t('creating.failed'), { mood: 'sad' });
    } finally {
      making = false;
      clearInterval(timer);
      stop();
    }
    return undefined;
  }

  return {
    node: h('div', { class: 'wizard' },
      h('div', { class: 'wizard-top' }, button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => go('home') }), progress),
      h('div', { class: 'wizard-sage' }, sage.node),
      h('div', { class: 'wizard-main panel' }, body, foot)),
    scene: { x: 0.15, y: 0.72, r: 0.2, glow: 0.9, floor: 0.8, horizon: 0.8, grid: 0.6, rain: 0.45, smoke: 0.4 },
    keep: () => ({ draft: request, step: at }),
    enter: () => show(at),
    leave: () => {
      gone = true;
      stopDrop?.();
      // Yol çizilirken çıkmak, vazgeçmek demektir.
      if (making) call('cancel_creating').catch(console.error);
    },
  };
}
