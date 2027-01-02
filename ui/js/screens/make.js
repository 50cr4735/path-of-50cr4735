// Tek parça: bir konu hakkında yalnızca video, oyun ya da PDF. Her şey tek sayfada sorulur.
import { h, icon } from '../dom.js';
import { has, t as _t } from '../i18n.js';
import { app, go } from '../app.js';
import { button, busy, choices, field, report } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { Companion } from '../companion.js';
import { fileList } from '../files.js';
import { modelName } from '../picker.js';
import { isTeacher } from '../roles.js';
import { AMOUNTS, KINDS, sizeKey } from '../solo.js';

/** Öğretmene kendisi değil, öğrencileri sorulur. */
const t = (key, values) => (isTeacher() && has(`class.${key}`) ? _t(`class.${key}`, values) : _t(key, values));

const fresh = () => ({
  topic: '', goal: '', files: [], source_mode: 'reference', level: 0, size: 'medium', detail: 'medium',
  style: { video: 'lesson', game: 'medium', pdf: 'notes' },
});

export function make({ kind: first = 'video', draft = fresh() } = {}) {
  let kind = first, stop;
  const sage = new Companion(Math.min(330, innerHeight * 0.38, innerWidth * 0.25), { above: true });
  const body = h('div', { class: 'wizard-body make-body' });
  const go_ = button(t(`make.create.${kind}`), { kind: 'primary big', icon: 'next', onclick: () => busy(go_, create) });
  /** Oyunu yapay zekâ yazmıyorsa hazır mini oyunlar gelir: uzunlukları ve zorlukları değişmez. */
  const plain = () => kind === 'game' && !(app.settings.animated ?? app.settings.provider !== 'ollama');
  const check = () => go_.classList.toggle('waiting', !draft.topic.trim());

  const topic = h('textarea', {
    class: 'topic', rows: 2, maxlength: 600, value: draft.topic, 'aria-label': t('make.topic'), placeholder: t('make.topic.hint'),
    oninput: () => { draft.topic = topic.value; check(); },
  });
  const group = (title, options, hint) => h('section', { class: 'make-group' }, h('h3', null, title), options, hint);

  const files = fileList(draft, {
    title: t('make.source'), about: (id) => t(id === 'strict' ? 'make.source.strict.about' : 'source.reference.about'),
    changed: (added) => { if (added) sfx('step'); },
  });
  const about = h('p', { class: 'small muted' });
  const level = choices(Array.from({ length: 6 }, (_, i) => [i, t(`level.${i}`)]), draft.level, (i) => { draft.level = i; about.textContent = t(`level.${i}.about`); }, { label: t('make.level') });
  about.textContent = t(`level.${draft.level}.about`);
  const detail = choices(AMOUNTS.map((id) => [id, h('b', null, t(`make.detail.${id}`)), h('small', null, t(`make.detail.${id}.about`))]),
    draft.detail, (id) => { draft.detail = id; }, { cls: 'three', label: t('make.detail') });
  const own = h('div', { class: 'make-own' });
  const note = h('p');

  /** Uzun videonun neden beklettiği, seçilirken söylenir. */
  const lengthy = h('p', { class: 'small muted' });
  function long() {
    const { provider, animated } = app.settings;
    lengthy.hidden = kind !== 'video' || draft.size !== 'high' || provider === 'demo';
    lengthy.textContent = t(provider === 'chat' && (animated ?? true) ? 'make.long.chat' : 'make.long');
  }

  /** Türe göre değişen sorular. */
  function draw() {
    const { styles } = KINDS[kind], style = draft.style[kind];
    const size = choices(AMOUNTS.map((id) => [id, h('b', null, t(`make.size.${id}`)), h('small', null, t(sizeKey(kind, style, id)))]),
      draft.size, (id) => { draft.size = id; long(); }, { cls: 'three', label: t('make.size') });
    own.replaceChildren(...(plain() ? [h('p', { class: 'demo-note' }, t('make.plain'))] : [
      group(t(`make.style.${kind}`), choices(styles.map((id) => [id, h('b', null, t(`make.style.${id}`)), h('small', null, t(`make.style.${id}.about`))]), style, (id) => {
        const worksheet = [style, id].includes('worksheet');
        draft.style[kind] = id;
        // Çalışma kâğıdının uzunluğu alıştırma sayısıdır; seçenekler yeniden yazılır.
        if (worksheet) { draw(); own.querySelector('[aria-checked=true]').focus(); }
      }, { cls: 'three', label: t(`make.style.${kind}`) })),
      group(t('make.size'), size, lengthy),
    ]));
    long();
    const { provider } = app.settings, demo = provider === 'demo';
    note.className = demo ? 'demo-note' : 'small muted';
    note.textContent = demo ? t('make.demo') : t({ ollama: 'make.model.local', compatible: 'make.model.own', chat: 'make.model.chat' }[provider] ?? 'make.model', { model: modelName() });
    go_.lastChild.textContent = t(`make.create.${kind}`);
    check();
  }

  const kinds = choices(Object.entries(KINDS).map(([id, { icon: name }]) => [id, icon(name, 20), t(`make.kind.${id}`)]), kind, (id) => {
    kind = id;
    draw();
    sage.say(t(`make.ask.${kind}`));
  }, { cls: 'make-kinds', label: t('make.kind') });

  async function create() {
    if (!draft.topic.trim()) {
      sfx('wrong');
      topic.focus();
      return sage.say(t('make.topic.empty'), { mood: 'think' });
    }
    const { topic: about_, goal, source_mode, level: known, size, detail: depth, style } = draft;
    try {
      const id = await call('create_solo', { request: {
        topic: about_, goal, source_mode, level: known, files: draft.files.map((file) => file.path),
        solo: { kind, size, detail: depth, style: style[kind] },
      } });
      sfx('journey');
      return await go('stage', { id, stage: 0 });
    } catch (error) { return report(error); }
  }

  const add = button(t('make.files'), { icon: 'plus', title: files.kinds(), onclick: files.pick });
  const main = h('div', { class: 'wizard-main panel' }, body, h('div', { class: 'row wizard-foot' }, h('div', { class: 'grow' }, note), go_));
  body.append(
    topic,
    field(t('make.goal'), h('input', { value: draft.goal, maxlength: 600, placeholder: t('make.goal.hint'), oninput: (event) => { draft.goal = event.target.value; } }), { optional: true }),
    own,
    group(t('make.detail'), detail),
    group(t('make.level'), level, about),
    h('section', { class: 'make-group make-files' }, h('h3', null, t('wizard.files')), h('div', { class: 'row' }, add, h('small', { class: 'muted' }, files.kinds())), files.list, files.mode),
  );
  draw();
  files.draw();

  return {
    node: h('div', { class: 'wizard make' },
      h('div', { class: 'wizard-top' }, button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => go('home') }), kinds),
      h('div', { class: 'wizard-sage' }, sage.node), main),
    scene: { x: 0.15, y: 0.72, r: 0.2, glow: 0.9, floor: 0.8, horizon: 0.8, grid: 0.6, rain: 0.45, smoke: 0.4 },
    keep: () => ({ kind, draft }),
    enter: () => { stop = files.listen(main); topic.focus(); sage.say(t(`make.ask.${kind}`)); },
    leave: () => stop?.(),
  };
}
