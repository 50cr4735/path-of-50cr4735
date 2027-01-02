// Açılış ekranı: kullanıcıyı (öğretmense sınıfını da) tanır, yapay zeka modelini seçtirir. Öğrenciye yalnızca
// adı sorulur.
import { h, icon } from '../dom.js';
import { CLASS_LEVELS, ROLE_ICONS } from '../roles.js';
import { t, LANGUAGES, language } from '../i18n.js';
import { app, go, refresh, saveSettings } from '../app.js';
import { button, busy, choices, field, report, select } from '../ui.js';
import { call } from '../api.js';
import { sfx } from '../audio.js';
import { Companion } from '../companion.js';
import { modelPicker, modelName } from '../picker.js';
import { updateButton } from '../update.js';
import { wordmark } from '../wordmark.js';

const EDUCATION = ['none', 'primary', 'middle', 'high', 'bachelor', 'master', 'doctorate', 'other'];

const flag = (code) => h('img', { class: 'flag', src: `assets/flags/${code}.svg`, alt: '', draggable: 'false' });

export function languagePicker() {
  return choices(LANGUAGES.map(([id, name]) => [id, flag(id), h('span', { lang: id }, name)]), language(), async (id) => {
    try {
      await saveSettings({ language: id, language_chosen: true });
      await refresh();
    } catch (error) { report(error); }
  }, { cls: 'languages', label: t('common.language') });
}

export function sourceBar() {
  return h('div', { class: 'source' },
    h('button', { type: 'button', class: 'github', title: t('gate.github'), onclick: () => call('open_link', { name: 'github' }).catch(report) },
      icon('github', 22), h('span', null, app.github.replace('https://', ''))),
    updateButton(),
    h('span', { class: 'small version' }, `v${app.version}`));
}

/** Uygulama animasyonludur. Windows'ta animasyonlar kapalıysa tercih bir kez sorulur. */
function motionNote() {
  if (app.settings.motion_chosen || !matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const choose = (reduced) => () => {
    node.remove();
    saveSettings({ reduced_motion: reduced, motion_chosen: true }).catch(report);
  };
  const node = h('div', { class: 'motion-note', role: 'note' },
    h('span', null, t('gate.motion')),
    button(t('gate.motion.less'), { onclick: choose(true) }),
    button(t('gate.motion.keep'), { kind: 'ghost', onclick: choose(false) }));
  return node;
}

export function gate({ edit = false, draft, role } = {}) {
  const known = app.profile;
  const sage = new Companion(Math.min(620, innerHeight * 0.56, innerWidth * 0.36), { aura: true });
  const side = h('div', { class: 'gate-panel panel' });
  const profile = draft ?? { first_name: '', last_name: '', age: null, education: '', occupation: '', interests: '', role: 'normal', ...known };
  profile.audience = { level: '', age_from: null, age_to: null, group: '', interests: '', needs: '', ...profile.audience };
  if (role) profile.role = role;
  const student = profile.role === 'student', teacher = profile.role === 'teacher';

  function form() {
    const picker = !student && modelPicker();
    const input = (name, props, into = profile) => h('input', {
      value: into[name] ?? '', maxlength: 300, name,
      oninput: ({ target }) => {
        into[name] = name.startsWith('age') ? (target.value ? Number(target.value) : null) : target.value;
        target.closest('.field').classList.remove('invalid');
      },
      ...props,
    });
    const first = field(t('profile.first'), input('first_name', { autocomplete: 'off', required: true }));
    const last = field(t('profile.last'), input('last_name', { autocomplete: 'off' }), { optional: true });
    const level = teacher && levels(input);
    const start = button(known ? t('gate.save') : t('gate.enter'), {
      kind: 'primary big', icon: 'next', onclick: () => busy(start, enter),
    });

    async function enter() {
      if (!profile.first_name.trim()) {
        first.classList.add('invalid');
        first.querySelector('input').focus();
        sage.say(t('gate.sage.name'), { mood: 'think' });
        return sfx('wrong');
      }
      if (teacher && !profile.audience.level) {
        level.node.classList.add('invalid');
        level.node.scrollIntoView({ block: 'center' });
        sage.say(t('gate.sage.class'), { mood: 'think' });
        return sfx('wrong');
      }
      try {
        if (picker && !await picker.save()) return undefined;
        app.profile = await call('save_profile', { profile });
        await saveSettings({ language: language(), language_chosen: true });
        sfx('journey');
        return await go('home');
      } catch (error) { return report(error); }
    }

    return h('form', { class: 'gate-form', onsubmit: (event) => { event.preventDefault(); start.click(); } },
      h('div', { class: 'role-line' }, icon(ROLE_ICONS[profile.role], 22), h('b', { class: 'grow' }, t(`mode.${profile.role}`)),
        button(t('mode.change'), { kind: 'ghost', onclick: () => go('mode', { draft: profile }) })),
      student && h('section', null, h('h2', null, t('gate.you')), h('div', { class: 'grid two' }, first, last), h('p', { class: 'muted' }, t('gate.student'))),
      teacher && h('section', null, h('h2', null, t('gate.you')),
        h('div', { class: 'grid two' }, first, last, field(t('profile.subject'), input('occupation', { placeholder: t('profile.subject.hint') }), { optional: true, wide: true }))),
      teacher && h('section', null, h('h2', null, t('gate.class')), h('p', { class: 'small muted' }, t('gate.class.about')), level.node, level.rest),
      !student && !teacher && h('section', null,
        h('h2', null, t('gate.you')),
        h('div', { class: 'grid two' },
          first, last,
          field(t('profile.age'), input('age', { type: 'number', min: 3, max: 120, inputmode: 'numeric' }), { optional: true }),
          field(t('profile.education'), select(
            [['', t('profile.education.pick')], ...EDUCATION.map((id) => [id, t(`education.${id}`)])],
            profile.education, (value) => { profile.education = value; })),
          field(t('profile.occupation'), input('occupation', { placeholder: t('profile.occupation.hint') }), { optional: true }),
          field(t('profile.interests'), input('interests', { placeholder: t('profile.interests.hint') }), { optional: true }))),
      picker && h('section', null,
        h('h2', null, t('gate.model')),
        picker.node),
      known && h('p', { class: 'small privacy' }, t(privacy)),
      h('div', { class: 'row end' },
        !known && h('p', { class: 'small privacy' }, t(privacy)),
        known && button(t('common.back'), { kind: 'ghost', onclick: () => (edit && !role ? go('home') : go('gate')) }),
        start),
      h('button', { type: 'submit', hidden: true }));
  }

  const privacy = student ? 'gate.privacy.student' : teacher ? 'gate.privacy.teacher' : 'gate.privacy';

  /** Öğretmenin öğrencileri: düzey, yaş aralığı, sınıf, ilgi alanları ve gözetilecekler. */
  function levels(input) {
    const group = profile.audience;
    const ages = ['age_from', 'age_to'].map((name) => input(name, { type: 'number', min: 3, max: 120, inputmode: 'numeric', 'aria-label': t(`class.${name}`) }, group));
    let usual = CLASS_LEVELS[group.level] ?? [];
    const node = h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('class.level')),
      choices(Object.keys(CLASS_LEVELS).map((id) => [id, t(`class.level.${id}`)]), group.level, (id) => {
        node.classList.remove('invalid');
        group.level = id;
        // Elle yazılan yaşlar korunur, düzeyle birlikte gelenler yenilenir.
        const typed = ages.some((field, i) => field.value && Number(field.value) !== usual[i]);
        usual = CLASS_LEVELS[id];
        if (!typed) ages.forEach((field, i) => { field.value = usual[i] ?? ''; group[field.name] = usual[i] ?? null; });
      }, { label: t('class.level') }));
    const needs = h('textarea', { rows: 2, maxlength: 300, value: group.needs, placeholder: t('class.needs.hint'), oninput: () => { group.needs = needs.value; } });
    return {
      node,
      rest: h('div', { class: 'grid two' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('class.ages'), h('i', null, t('common.optional'))), h('div', { class: 'age-range' }, ages[0], h('span', null, '–'), ages[1])),
        field(t('class.group'), input('group', { placeholder: t('class.group.hint') }, group), { optional: true }),
        field(t('class.interests'), input('interests', { placeholder: t('class.interests.hint') }, group), { optional: true, wide: true }),
        field(t('class.needs'), needs, { optional: true, wide: true })),
    };
  }

  /** Geri dönen kullanıcıya formu yeniden doldurtmadan devam ettirir. */
  function welcome() {
    const open = app.journeys.find((j) => !j.open && !j.solo && j.done < j.stages);
    const resume = button(open ? t('gate.resume') : t('gate.enter'), {
      kind: 'primary big', icon: 'next',
      onclick: () => { sfx('journey'); return open ? go('path', { id: open.id }) : go('home'); },
    });
    return h('div', { class: 'gate-welcome' },
      h('h2', null, t('gate.back', { name: known.first_name })),
      open
        ? h('div', { class: 'resume' }, h('p', { class: 'muted' }, t('gate.where')), h('h3', null, open.title), h('p', null, t('gate.next', { stage: open.next })))
        : h('p', { class: 'muted' }, t(student ? 'gate.fresh.student' : known.role === 'teacher' ? 'gate.fresh.teacher' : 'gate.fresh')),
      h('dl', { class: 'facts' },
        h('dt', null, t('mode.label')), h('dd', null, t(`mode.${known.role}`)),
        !student && h('dt', null, t('gate.model')), !student && h('dd', null, modelName()),
        known.role !== 'teacher' && [h('dt', null, t('stat.streak')), h('dd', null, t('stat.days', { n: app.streak }))]),
      h('div', { class: 'stack' }, resume,
        open && button(t('gate.home'), { onclick: () => go('home') }),
        button(t('mode.edit'), { kind: 'ghost', onclick: () => show(form()) })));
  }

  const show = (content) => {
    side.replaceChildren(content);
    side.scrollTop = 0;
  };
  show(known && !edit ? welcome() : form());

  return {
    node: h('div', { class: 'gate' },
      h('div', { class: 'gate-hero' },
        sage.node, wordmark(), h('p', { class: 'tagline' }, t('app.tagline')),
        h('div', { class: 'gate-words' }, sage.bubble)),
      motionNote(),
      h('div', { class: 'gate-side' }, languagePicker(), side),
      h('footer', { class: 'gate-foot' }, sourceBar())),
    scene: { x: 0.26, y: 0.4, r: 0.3, glow: 1, grid: 0.9, rain: 0.55, smoke: 0.5 },
    // Dil değişince yazılan bilgiler kaybolmasın.
    keep: () => ({ edit, draft: profile, role: profile.role }),
    enter: () => setTimeout(() => sage.say(
      known ? t('gate.sage.back', { name: known.first_name }) : t('gate.sage.hello'), { mood: known ? 'happy' : 'calm' }), 1100),
  };
}
