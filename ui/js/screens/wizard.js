// Yeni yolculuk: konu → belgeler → düzey → süre → özet. Soruları Sokrates sorar.
import { h, s, icon, clamp } from '../dom.js';
import { t, explain, fileSize } from '../i18n.js';
import { app, calm, go } from '../app.js';
import { button, busy, choices, field, report, toast, trouble } from '../ui.js';
import { call, on, onDrop } from '../api.js';
import { sfx } from '../audio.js';
import { burst } from '../fx.js';
import { Companion } from '../companion.js';
import { meanderBar, meanderPath } from '../meander.js';
import { modelName } from '../picker.js';

const DAYS = [3, 7, 14, 30, 90, 180, 365];
const MINUTES = [15, 30, 45, 60, 90, 120];
const MAX_FILES = 10;
const MAX_DAYS = 730;
const STEPS = ['topic', 'files', 'level', 'time', 'summary'];
const TIPS = 5;

const daysText = (days) => (DAYS.includes(days) && days >= 7 ? t(`span.${days}`) : t('stat.days', { n: days }));

function amphora() {
  return s('svg', { class: 'amphora', viewBox: '0 0 200 260', 'aria-hidden': 'true' },
    s('path', { class: 'ink', d: 'M70 14H130V26C122 32 120 44 122 60 160 78 176 112 166 154 156 196 128 222 116 234L124 248H76L84 234C72 222 44 196 34 154 24 112 40 78 78 60 80 44 78 32 70 26Z' }),
    s('path', { class: 'handle', d: 'M74 34C40 34 34 62 46 92M126 34C160 34 166 62 154 92' }),
    s('path', { class: 'clay', d: 'M37 112C36 126 37 140 41 154H159C163 140 164 126 163 112Z' }),
    s('path', { class: 'cut', d: 'M44 96C80 88 120 88 156 96M50 178C84 188 116 188 150 178M62 200C88 208 112 208 138 200' }),
    s('g', { transform: 'translate(43 121.5) scale(5.6)' }, s('path', { class: 'key', d: meanderPath(4) })));
}

export function wizard({ draft, step = 0 } = {}) {
  const request = draft ?? { topic: '', goal: '', files: [], from_level: 0, to_level: 3, days: 30, minutes_per_day: 30 };
  let at = step;
  let stopDrop;
  const sage = new Companion(Math.min(270, innerHeight * 0.32), { above: true });
  const progress = meanderBar(20, t('wizard.progress'));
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
    const jar = amphora();
    const zone = h('button', {
      type: 'button', class: 'drop', onclick: async () => {
        try { add(await call('pick_files')); } catch (error) { report(error); }
      },
    }, jar, h('b', null, t('wizard.files.drop')), h('small', null, t('wizard.files.kinds', { n: MAX_FILES })));

    function add(checked) {
      const fresh = checked.filter((file) => !request.files.some((old) => old.path === file.path));
      for (const file of fresh.filter((f) => f.problem)) toast(`${file.name}: ${explain({ code: file.problem })}`, 'bad');
      const good = fresh.filter((file) => !file.problem);
      if (request.files.length + good.length > MAX_FILES) toast(t('wizard.files.limit', { n: MAX_FILES }), 'bad');
      const room = good.slice(0, MAX_FILES - request.files.length);
      if (!room.length) return;
      request.files.push(...room);
      jar.classList.remove('gulp');
      void jar.getBoundingClientRect();
      jar.classList.add('gulp');
      burst(jar, 'dust', 14, 200);
      sfx('step');
      draw();
    }

    function draw() {
      zone.classList.toggle('filled', request.files.length > 0);
      list.replaceChildren(...request.files.map((file) => h('li', null,
        icon(file.kind === 'image' ? 'image' : 'file'),
        h('span', { class: 'grow name' }, file.name),
        h('span', { class: 'small muted' }, fileSize(file.bytes)),
        button('', { kind: 'ghost', icon: 'close', title: t('common.remove'), onclick: () => { request.files.splice(request.files.indexOf(file), 1); draw(); } }))));
      next.lastChild.textContent = request.files.length ? t('common.next') : t('wizard.files.skip');
    }

    onDrop(async (event) => {
      zone.classList.toggle('over', event.type === 'enter' || event.type === 'over');
      if (event.type !== 'drop') return;
      try { add(await call('inspect_files', { paths: event.paths })); } catch (error) { report(error); }
    }).then((stop) => { if (STEPS[at] === 'files' && zone.isConnected) stopDrop = stop; else stop(); });
    draw();
    return h('div', { class: 'files-step' }, zone, h('div', null, h('p', { class: 'muted' }, t('wizard.files.why')), list));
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
    ];
  }

  // ---- 5. Özet ----
  function summary() {
    const line = (label, value, target) => [
      h('dt', null, label), h('dd', { class: 'selectable' }, value),
      button(t('common.change'), { kind: 'ghost', onclick: () => show(target) }),
    ];
    const demo = app.settings.provider === 'demo';
    return [
      h('dl', { class: 'summary' },
        line(t('wizard.topic'), [request.topic, request.goal && h('small', null, request.goal)], 0),
        line(t('wizard.files'), request.files.length ? request.files.map((f) => f.name).join(', ') : t('wizard.files.none'), 1),
        line(t('wizard.level'), `${t(`level.${request.from_level}`)} → ${t(`level.${request.to_level}`)}`, 2),
        line(t('wizard.time'), `${daysText(request.days)}, ${t('wizard.perday', { n: request.minutes_per_day })}`, 3)),
      demo
        ? h('p', { class: 'demo-note' }, t('wizard.demo'))
        : h('p', { class: 'small muted' }, t({ ollama: 'wizard.model.local', compatible: 'wizard.model.own' }[app.settings.provider] ?? 'wizard.model', { model: modelName() })),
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
    progress.set(at / (STEPS.length - 1) || 0.02);
    next.lastChild.textContent = at === STEPS.length - 1 ? t('wizard.create') : t('common.next');
    foot.hidden = false;
    const page = h('div', { class: `wizard-page page-${STEPS[at]} ${forward ? 'from-right' : 'from-left'}` }, PAGES[at]());
    body.replaceChildren(page);
    body.scrollTop = 0;
    check();
    sage.say(t(`wizard.ask.${STEPS[at]}`), { pose: at === STEPS.length - 1 ? 'point' : 'open' });
  }

  function move(direction) {
    if (direction < 0 && at === 0) return go('home');
    if (direction > 0 && problem()) {
      sfx('wrong');
      sage.say(problem(), { pose: 'think', mood: { brow: 0.7 } });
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
    const line = s('svg', { class: 'drawing', viewBox: '-1 -1 62 6' }, s('path', { d: meanderPath(12), pathLength: 1 }));
    const status = h('h2', null, t('creating.files'));
    const clock = h('span', { class: 'small muted' });
    const tip = h('p', { class: 'tip' }, t('tip.0'));
    const cancel = button(t('creating.cancel'), { kind: 'ghost', onclick: () => call('cancel_creating') });
    body.replaceChildren(h('div', { class: 'creating' }, line, status, clock, tip, cancel));
    progress.set(1);
    sage.say(t('creating.sage'), { pose: 'think' });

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
      sage.say(t('creating.failed'), { pose: 'think', mood: { smile: 0, brow: -0.8 } });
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
    sky: { day: 0.8, sea: 0.86, sunX: 0.16, sunY: 0.36, sunR: 0.13, dim: 0.15, lift: 0 },
    land: { sea: 0.86, hills: true },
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
