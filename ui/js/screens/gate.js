// Açılış ekranı: kullanıcıyı tanır, yapay zeka modelini seçtirir.
import { h, icon } from '../dom.js';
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

export function gate({ edit = false, draft } = {}) {
  const known = app.profile;
  const sage = new Companion(Math.min(620, innerHeight * 0.56, innerWidth * 0.36), { aura: true });
  const side = h('div', { class: 'gate-panel panel' });
  const profile = draft ?? { first_name: '', last_name: '', age: null, education: '', occupation: '', interests: '', ...known };

  function form() {
    const picker = modelPicker();
    const input = (name, props) => h('input', {
      value: profile[name] ?? '', maxlength: 300, name,
      oninput: ({ target }) => {
        profile[name] = name === 'age' ? (target.value ? Number(target.value) : null) : target.value;
        target.closest('.field').classList.remove('invalid');
      },
      ...props,
    });
    const first = field(t('profile.first'), input('first_name', { autocomplete: 'off', required: true }));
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
      try {
        if (!await picker.save()) return undefined;
        app.profile = await call('save_profile', { profile });
        await saveSettings({ language: language(), language_chosen: true });
        sfx('journey');
        return await go('home');
      } catch (error) { return report(error); }
    }

    return h('form', { class: 'gate-form', onsubmit: (event) => { event.preventDefault(); start.click(); } },
      h('section', null,
        h('h2', null, t('gate.you')),
        h('div', { class: 'grid two' },
          first,
          field(t('profile.last'), input('last_name', { autocomplete: 'off' }), { optional: true }),
          field(t('profile.age'), input('age', { type: 'number', min: 3, max: 120, inputmode: 'numeric' }), { optional: true }),
          field(t('profile.education'), select(
            [['', t('profile.education.pick')], ...EDUCATION.map((id) => [id, t(`education.${id}`)])],
            profile.education, (value) => { profile.education = value; })),
          field(t('profile.occupation'), input('occupation', { placeholder: t('profile.occupation.hint') }), { optional: true }),
          field(t('profile.interests'), input('interests', { placeholder: t('profile.interests.hint') }), { optional: true }))),
      h('section', null,
        h('h2', null, t('gate.model')),
        picker.node),
      known && h('p', { class: 'small privacy' }, t('gate.privacy')),
      h('div', { class: 'row end' },
        !known && h('p', { class: 'small privacy' }, t('gate.privacy')),
        known && button(t('common.back'), { kind: 'ghost', onclick: () => (edit ? go('home') : show(welcome())) }),
        start),
      h('button', { type: 'submit', hidden: true }));
  }

  /** Geri dönen kullanıcıya formu yeniden doldurtmadan devam ettirir. */
  function welcome() {
    const open = app.journeys.find((j) => j.done < j.stages);
    const resume = button(open ? t('gate.resume') : t('gate.enter'), {
      kind: 'primary big', icon: 'next',
      onclick: () => { sfx('journey'); return open ? go('path', { id: open.id }) : go('home'); },
    });
    return h('div', { class: 'gate-welcome' },
      h('h2', null, t('gate.back', { name: known.first_name })),
      open
        ? h('div', { class: 'resume' }, h('p', { class: 'muted' }, t('gate.where')), h('h3', null, open.title), h('p', null, t('gate.next', { stage: open.next })))
        : h('p', { class: 'muted' }, t('gate.fresh')),
      h('dl', { class: 'facts' },
        h('dt', null, t('gate.model')), h('dd', null, modelName()),
        h('dt', null, t('stat.streak')), h('dd', null, t('stat.days', { n: app.streak }))),
      h('div', { class: 'stack' }, resume,
        open && button(t('gate.home'), { onclick: () => go('home') }),
        button(t('gate.edit'), { kind: 'ghost', onclick: () => show(form()) })));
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
    keep: () => ({ edit, draft: profile }),
    enter: () => setTimeout(() => sage.say(
      known ? t('gate.sage.back', { name: known.first_name }) : t('gate.sage.hello'), { mood: known ? 'happy' : 'calm' }), 1100),
  };
}
