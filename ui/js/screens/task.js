// Basamağın son sınavı: yapılacak iş. Model onay vermeden basamak tamamlanmaz.
import { h, icon, rich, wait } from '../dom.js';
import { t, explain, fileSize } from '../i18n.js';
import { calm, earn, go } from '../app.js';
import { button, busy, report, toast, trouble } from '../ui.js';
import { call, onDrop } from '../api.js';
import { sfx } from '../audio.js';
import { burst } from '../fx.js';
import { Companion } from '../companion.js';
import { isStudent } from '../roles.js';
import { celebrateStage } from '../celebrate.js';

const MAX_FILES = 10;

export async function task({ id, stage }) {
  const [journey, view] = await Promise.all([call('get_journey', { id }), call('open_stage', { id, stage, prepare: false })]);
  if (!view.task) return go('stage', { id, stage });
  const info = journey.stages[stage], work = view.task;
  const draftKey = `draft:${id}:${stage}`;
  const attempts = [...view.attempts];
  let files = [];
  let stopDrop;
  // Öğrenci modunda yapay zeka yoktur: ölçütleri öğrenci kendisi işaretler.
  const own = isStudent();
  const sage = new Companion(Math.min(190, innerHeight * 0.23));

  // ---- Ölçütler: her birinin bir ışığı var ----
  const lights = work.criteria.map((text) => {
    const light = h('li', { class: 'light' }, h('i', { 'aria-hidden': 'true' }), h('div', null, h('span', null, rich(text)), h('small')));
    if (!own) return light;
    const turn = () => {
      light.setAttribute('aria-checked', light.classList.toggle('met'));
      sfx(light.classList.contains('met') ? 'correct' : 'tap');
      ready();
    };
    Object.assign(light, { tabIndex: 0, onclick: turn, onkeydown: (event) => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); turn(); } } });
    light.setAttribute('role', 'checkbox');
    light.setAttribute('aria-checked', 'false');
    light.classList.add('own');
    return light;
  });
  const brief = h('section', { class: 'task-brief' },
    h('small', null, t('task.label')), h('h2', null, rich(work.title)), h('p', { class: 'lead' }, rich(work.brief)),
    work.steps.length > 0 && h('ol', null, work.steps.map((step) => h('li', null, rich(step)))),
    h('h3', null, t(own ? 'task.own.criteria' : 'task.criteria')), h('ul', { class: 'lights' }, lights),
    h('div', { class: 'brief-sage' }, sage.node));

  // ---- Yanıt ----
  const text = h('textarea', {
    class: 'answer', placeholder: own ? t('task.own.write') : t(`task.write.${['text', 'file', 'image'].includes(work.deliverable) ? work.deliverable : 'any'}`),
    'aria-label': t('task.answer'), value: localStorage.getItem(draftKey) ?? '', maxlength: 60_000,
    oninput: () => { localStorage.setItem(draftKey, text.value); ready(); },
  });
  const list = h('ul', { class: 'file-list' });
  const pick = button(t('task.files'), { icon: 'plus', onclick: async () => { try { add(await call('pick_files')); } catch (error) { report(error); } } });
  const send = button(t(own ? 'task.own.finish' : 'task.send'), { kind: 'primary big', icon: own ? 'check' : 'next', onclick: () => busy(send, own ? close : submit) });
  const answer = h('section', { class: 'task-answer panel' });
  const ready = () => send.classList.toggle('waiting', own ? lights.some((light) => !light.classList.contains('met')) : !text.value.trim() && !files.length);

  function add(checked) {
    for (const file of checked) {
      if (file.problem) toast(`${file.name}: ${explain({ code: file.problem })}`, 'bad');
      else if (files.length >= MAX_FILES) toast(t('wizard.files.limit', { n: MAX_FILES }), 'bad');
      else if (!files.some((old) => old.path === file.path)) files.push(file);
    }
    drawFiles();
    sfx('step');
  }

  function drawFiles() {
    list.replaceChildren(...files.map((file) => h('li', null, icon(file.kind === 'image' ? 'image' : 'file'),
      h('span', { class: 'grow name' }, file.name), h('span', { class: 'small muted' }, fileSize(file.bytes)),
      button('', { kind: 'ghost', icon: 'close', title: t('common.remove'), onclick: () => { files = files.filter((f) => f !== file); drawFiles(); } }))));
    ready();
  }

  async function close() {
    if (lights.some((light) => !light.classList.contains('met'))) {
      sfx('wrong');
      sage.say(t('task.own.sage.check'), { mood: 'think' });
      return;
    }
    try {
      const reward = await earn('finish_task', { id, stage, text: text.value });
      localStorage.removeItem(draftKey);
      await finish(reward);
    } catch (error) { report(error); }
  }

  function showForm() {
    if (own) {
      if (info.task_done && !text.value) text.value = attempts.at(-1)?.text ?? '';
      answer.replaceChildren(h('p', { class: 'demo-note' }, t('task.own.about')), text, h('div', { class: 'row end' }, send));
      ready();
      return;
    }
    const last = attempts.at(-1);
    answer.classList.remove('judged');
    lights.forEach((light) => { light.className = 'light'; light.querySelector('small').textContent = ''; });
    answer.replaceChildren(...[
      info.task_done && h('p', { class: 'demo-note' }, t('task.already')),
      last && !info.task_done && h('details', { class: 'last-time' }, h('summary', null, t('task.last')), h('p', null, rich(last.verdict.feedback))),
      text, h('div', { class: 'row' }, pick, h('small', { class: 'muted' }, t('task.drop'))), list,
      h('div', { class: 'row end' }, send),
    ].filter(Boolean));
    drawFiles();
  }

  async function submit() {
    if (!text.value.trim() && !files.length) {
      sfx('wrong');
      sage.say(t('task.sage.empty'), { mood: 'think' });
      return;
    }
    const waiting = h('div', { class: 'judging' }, h('div', { class: 'scanner' }, icon('build', 40)), h('h3', null, t('task.judging')), h('p', { class: 'muted small' }, t('task.judging.text')));
    answer.replaceChildren(waiting);
    lights.forEach((light) => light.classList.add('testing'));
    sage.say(t('task.sage.judging'), { mood: 'think' });
    try {
      const [reply] = await Promise.all([
        earn('submit_task', { id, stage, text: text.value, files: files.map((file) => file.path) }), wait(calm() ? 0 : 1800),
      ]);
      await judge(reply);
    } catch (error) {
      lights.forEach((light) => light.classList.remove('testing'));
      sfx('wrong');
      answer.replaceChildren(trouble(error, { retry: submit, extra: button(t('common.back'), { kind: 'ghost', onclick: showForm }) }));
      sage.say(t('task.sage.trouble'), { mood: 'sad' });
    }
  }

  /** Karar açıklanır: ölçütlerin ışıkları tek tek yanar, sonra hüküm verilir. */
  async function judge({ verdict, reward }) {
    attempts.push({ text: text.value, verdict });
    answer.replaceChildren();
    // Model ölçütleri aynı sırayla döndürür; eksik bıraktığı olursa yalnız gelenler gösterilir.
    for (let i = 0; i < lights.length; i++) {
      const result = verdict.criteria[i];
      lights[i].classList.remove('testing');
      if (!result) continue;
      lights[i].classList.add(result.met ? 'met' : 'unmet');
      lights[i].querySelector('small').textContent = result.comment;
      sfx('verdict', result.met);
      if (!calm()) await wait(520);
    }
    answer.classList.add('judged');
    const seal = h('div', { class: `seal ${verdict.approved ? 'yes' : 'no'}` }, icon(verdict.approved ? 'check' : 'retry', 40), h('span', null, verdict.approved ? t('task.approved') : t('task.notyet')));
    answer.replaceChildren(...[
      seal, h('h2', null, rich(verdict.headline)), h('p', { class: 'selectable' }, rich(verdict.feedback)),
      verdict.next_steps.length > 0 && h('div', null, h('h3', null, verdict.approved ? t('task.further') : t('task.todo')), h('ul', { class: 'objectives' }, verdict.next_steps.map((step) => h('li', null, rich(step))))),
      h('div', { class: 'row end' }, verdict.approved
        ? button(t('common.next'), { kind: 'primary big', icon: 'next', onclick: () => finish(reward) })
        : button(t('task.again'), { kind: 'primary big', icon: 'retry', onclick: showForm })),
    ].filter(Boolean));
    if (verdict.approved) {
      localStorage.removeItem(draftKey);
      sfx('fanfare');
      burst(seal, 'spark', 40, 480);
      sage.react('good');
      sage.say(t('task.sage.approved'), { mood: 'proud' });
    } else {
      sfx('cell');
      sage.say(t('task.sage.notyet'));
    }
  }

  async function finish(reward) {
    if (!reward.gained) return go('path', { id });
    await celebrateStage({ number: stage + 1, title: info.title, gained: reward.gained, streak: reward.streak, last: stage + 1 === journey.stages.length });
    return go('path', { id, completed: stage });
  }

  showForm();
  onDrop(async (event) => {
    if (document.querySelector('dialog[open]')) return;
    answer.classList.toggle('over', !own && ['enter', 'over'].includes(event.type));
    if (own || event.type !== 'drop' || !text.isConnected) return;
    try { add(await call('inspect_files', { paths: event.paths })); } catch (error) { report(error); }
  }).then((stop) => { stopDrop = stop; });

  return {
    node: h('div', { class: 'task' },
      h('header', { class: 'topbar' }, button(info.title, { kind: 'ghost', icon: 'back', onclick: () => go('stage', { id, stage }) })),
      h('div', { class: 'task-main' }, brief, answer)),
    scene: { x: 0.28, y: 0.8, r: 0.2, glow: 0.8, grid: 0.6, rain: 0.35, smoke: 0.35 },
    keep: () => ({ id, stage }),
    enter: async () => { await wait(600); sage.say(t(own ? 'task.own.sage' : info.task_done ? 'task.sage.done' : 'task.sage.start')); },
    leave: () => stopDrop?.(),
  };
}
