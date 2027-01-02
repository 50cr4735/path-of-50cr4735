// Sağdan açılan ayarlar: dil, model, seslendirme, ses düzeyleri, veri.
import { h, icon } from './dom.js';
import { t, language } from './i18n.js';
import { app, go, saveSettings } from './app.js';
import { button, busy, choices, dialog, field, report, select, toast } from './ui.js';
import { call } from './api.js';
import { duck, setVolumes, sfx } from './audio.js';
import { languagePicker, sourceBar } from './screens/gate.js';
import { modelPicker } from './picker.js';
import { ROLE_ICONS, isStudent } from './roles.js';

const GEMINI_VOICES = ['Charon', 'Kore', 'Puck', 'Aoede', 'Fenrir', 'Leda', 'Orus', 'Zephyr'];
export const speaks = (voice, lang) => voice.lang.split('-')[0].toLowerCase() === lang.split('-')[0];

/** Herhangi bir dilin adı, arayüzün dilinde. */
export const languageName = (lang) => new Intl.DisplayNames([language()], { type: 'language' }).of(lang.split('-')[0]);

let heard = null;
/** Seçilen sesi kısa bir cümleyle duyurur; yeniden çağrılınca öncekini susturur. */
async function hear(voice) {
  const wav = await call('hear_voice', { voice, text: t('voice.sample') });
  heard?.pause();
  const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  heard = Object.assign(new Audio(url), { onended: () => duck(false), onpause: () => { duck(false); URL.revokeObjectURL(url); } });
  duck(true);
  await heard.play();
}

/** Windows'ta bu dilin sesi yoksa kurmayı önerir. `done` kurulumdan sonra çağrılır. */
export function installVoice(lang, done) {
  const node = button(t('voice.install', { language: languageName(lang) }), {
    icon: 'sound',
    onclick: () => busy(node, async () => {
      toast(t('voice.installing'));
      try {
        const voices = await call('install_voice', { lang });
        if (!voices.some((voice) => speaks(voice, lang))) return toast(t('voice.still'), 'bad');
        toast(t('voice.installed'), 'good');
        return await done?.();
      } catch (error) { return report(error); }
    }),
  });
  return node;
}

function voiceSection() {
  const node = h('div', { class: 'stack' });
  const lang = language();
  async function draw() {
    const { settings } = app;
    let voices = [];
    try { voices = await call('voices'); } catch (error) { report(error); }
    const mine = voices.filter((voice) => speaks(voice, lang));
    const gemini = app.providers.find((p) => p.id === 'gemini').has_key;
    const save = (changes) => saveSettings(changes).then(draw).catch(report);
    const chosen = mine.find((voice) => voice.id === settings.system_voice) ?? mine[0];
    const listen = button(t('voice.hear'), { icon: 'sound', kind: 'ghost', silent: true, onclick: () => busy(listen, () => hear(chosen.id).catch(report)) });
    const engines = ['auto', 'system', 'gemini', 'off'];
    node.replaceChildren(...[
      choices(engines.map((id) => [id, t(`voice.${id}`)]), settings.voice_engine, (id) => save({ voice_engine: id }), { label: t('settings.voice') }),
      ['auto', 'system'].includes(settings.voice_engine) && mine.length > 0
        && h('div', { class: 'row voice-line' }, field(t('voice.which'), select(mine.map((v) => [v.id, v.name]), chosen.id, (id) => save({ system_voice: id }))), listen),
      ['auto', 'system'].includes(settings.voice_engine) && !mine.length
        && h('div', { class: 'stack' }, h('p', { class: 'small muted' }, t(gemini && settings.voice_engine === 'auto' && settings.provider !== 'chat' ? 'voice.none.gemini' : 'voice.none', { language: t(`language.${lang}`) })), installVoice(lang, draw)),
      settings.voice_engine === 'gemini' && field(t('voice.which'), select(GEMINI_VOICES.map((v) => [v, v]), settings.gemini_voice, (id) => save({ gemini_voice: id }))),
      ['auto', 'gemini'].includes(settings.voice_engine) && !gemini && h('p', { class: 'small muted' }, t('voice.gemini.key')),
      ['auto', 'system'].includes(settings.voice_engine) && h('p', { class: 'small muted' }, t('voice.yazgi')),
      h('p', { class: 'small muted' }, t('voice.note')),
    ].filter(Boolean));
  }
  draw();
  return node;
}

/** Video ve oyunun her derse özel yazılması. Seçilmediyse yalnızca bu bilgisayarda çalışan modellerde kapalıdır. */
function lessonsSection() {
  const input = h('input', { type: 'checkbox', onchange: () => saveSettings({ animated: input.checked }).catch(report) });
  const local = h('p', { class: 'small muted' }, t('settings.animated.local'));
  const chat = h('p', { class: 'small muted' }, t('settings.animated.chat'));
  const node = h('div', { class: 'stack' }, h('label', { class: 'switch' }, input, t('settings.animated')), h('p', { class: 'small muted' }, t('settings.animated.note')), local, chat);
  node.show = () => {
    const { animated, provider } = app.settings;
    input.checked = animated ?? provider !== 'ollama';
    local.hidden = provider !== 'ollama';
    chat.hidden = provider !== 'chat';
  };
  node.show();
  return node;
}

const volume = (label, name) => {
  const input = h('input', {
    type: 'range', min: 0, max: 1, step: 0.05, value: app.settings[name],
    oninput: () => {
      app.settings[name] = Number(input.value);
      setVolumes({ sfx: app.settings.sfx_volume, music: app.settings.music_volume });
    },
    onchange: () => { sfx('correct'); saveSettings({}).catch(report); },
  });
  return field(label, input);
};

export async function openSettings() {
  const before = language();
  const section = (title, ...content) => h('section', null, h('h3', null, title), content);
  await dialog((close) => {
    const student = isStudent(), { role = 'normal' } = app.profile ?? {};
    const picker = !student && modelPicker(), lessons = !student && lessonsSection();
    const keep = button(t('settings.model.save'), {
      onclick: () => busy(keep, async () => {
        try { if (await picker.save()) { toast(t('settings.saved'), 'good'); lessons.show(); } } catch (error) { report(error); }
      }),
    });
    const motion = h('input', { type: 'checkbox', checked: app.settings.reduced_motion, onchange: () => saveSettings({ reduced_motion: motion.checked }).catch(report) });
    const reopen = h('div', { class: 'row', hidden: app.settings.graphics !== 'advanced' || app.opened === 'advanced' },
      h('p', { class: 'small muted' }, t('graphics.reopen.about')), button(t('graphics.reopen'), { icon: 'retry', onclick: () => call('reopen').catch(report) }));
    const graphics = choices(['simple', 'standard', 'advanced'].map((id) => [id, h('b', null, t(`graphics.${id}`)), h('small', null, t(`graphics.${id}.about`))]),
      app.settings.graphics, (id) => { reopen.hidden = id !== 'advanced' || app.opened === 'advanced'; saveSettings({ graphics: id }).catch(report); }, { cls: 'three', label: t('settings.graphics') });
    const languages = languagePicker();
    // Dil değişince ekran yeniden kurulur; ayarlar penceresi de yeni dille açılmalı.
    languages.addEventListener('click', () => setTimeout(async () => {
      if (language() === before) return;
      close();
      openSettings();
    }, 400));
    return [
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, t('settings.title')), button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => close() })),
      h('div', { class: 'settings-body' },
        section(t('common.language'), languages),
        section(t('mode.label'), h('div', { class: 'role-line' }, icon(ROLE_ICONS[role], 22), h('b', { class: 'grow' }, t(`mode.${role}`)),
          button(t('mode.change'), { kind: 'ghost', onclick: () => { close(); go('mode'); } }))),
        !student && section(t('gate.model'), picker.node, h('div', { class: 'row end' }, keep)),
        !student && section(t('settings.lessons'), lessons),
        !student && section(t('settings.voice'), voiceSection()),
        section(t('settings.sound'), h('div', { class: 'grid two' }, volume(t('settings.sfx'), 'sfx_volume'), volume(t('settings.music'), 'music_volume'))),
        section(t('settings.graphics'), graphics, h('p', { class: 'small muted' }, t('graphics.note')), reopen),
        section(t('settings.motion'), h('label', { class: 'switch' }, motion, t('settings.motion.less'))),
        section(t('settings.data'), h('p', { class: 'small muted selectable' }, app.data_dir),
          button(t('settings.data.open'), { icon: 'folder', onclick: () => call('open_link', { name: 'data' }).catch(report) })),
        section(t('settings.about'), sourceBar())),
    ];
  }, { cls: 'drawer' });
}

