// Yapay zeka sağlayıcısı ve modeli seçimi. Açılış ekranında ve ayarlarda kullanılır.
import { h } from './dom.js';
import { t, explain } from './i18n.js';
import { app, saveSettings } from './app.js';
import { button, busy, choices, field, report, select } from './ui.js';
import { call } from './api.js';
import { sfx } from './audio.js';

const OTHER = '\u0000other';
/** Bunların dışındakiler "API ile kullanım" bölümünde toplanır. */
const ALONE = ['chat', 'demo'];

export function modelPicker() {
  const { settings } = app;
  const models = { ...settings.models };
  const keys = {};
  const urls = { ollama: settings.ollama_url, compatible: settings.compatible_url };
  const lists = Object.fromEntries(app.providers.map((p) => [p.id, p.models]));
  const typing = {};
  let provider = settings.provider;

  const details = h('div', { class: 'picker-details' });
  const status = h('p', { class: 'picker-status small', role: 'status' });
  const info = () => app.providers.find((p) => p.id === provider);
  const model = () => (models[provider] ?? info().default_model).trim();

  const tile = (id) => [id, h('b', null, t(`provider.${id}`)), h('small', null, t(`provider.${id}.about`))];
  const overApi = app.providers.filter(({ id }) => !ALONE.includes(id));
  const grouped = (id) => (ALONE.includes(id) ? id : 'api');
  /** Bölüm açılınca seçili gelen: son kullanılan, yoksa anahtarı kayıtlı olan. */
  let lastApi = (overApi.find(({ id }) => id === provider) ?? overApi.find((one) => one.needs_key && one.has_key) ?? overApi[0]).id;
  const apis = choices(overApi.map(({ id }) => tile(id)), lastApi, (id) => { provider = lastApi = id; draw(); }, { cls: 'providers', label: t('provider.api') });
  const tabs = choices(['chat', 'api', 'demo'].map(tile), grouped(provider), (id) => {
    provider = id === 'api' ? lastApi : id;
    draw();
  }, { cls: 'providers ways', label: t('gate.model') });

  function say(text, kind = '') {
    status.textContent = text;
    status.className = `picker-status small ${kind}`;
    if (kind) status.scrollIntoView({ block: 'nearest' });
  }

  /** Modelleri sağlayıcıdan ister; bu, anahtarın ve bağlantının da denemesidir. */
  async function test() {
    const asked = provider;
    say(t('picker.testing'));
    try {
      const found = await call('list_models', { provider: asked, key: keys[asked] || null, url: urls[asked] ?? null });
      lists[asked] = found;
      if (!models[asked] && !info().default_model && found[0]) models[asked] = found[0].id;
      if (asked !== provider) return;
      draw();
      say(found.length ? t('picker.works', { n: found.length }) : t('picker.empty'), found.length ? 'good' : 'bad');
      if (found.length) sfx('core');
    } catch (error) {
      if (asked === provider) say(explain(error), 'bad');
    }
  }

  function modelField() {
    const known = lists[provider];
    const value = model();
    if (!known.length || typing[provider]) {
      return field(t('picker.model'), h('input', {
        value, placeholder: t('picker.model.type'), spellcheck: 'false',
        oninput: (event) => { models[provider] = event.target.value; },
      }));
    }
    const options = known.map((m) => [m.id, m.name === m.id ? m.id : `${m.name}  (${m.id})`]);
    if (value && !known.some((m) => m.id === value)) options.unshift([value, value]);
    options.push([OTHER, t('picker.model.other')]);
    return field(t('picker.model'), select(options, value, (id) => {
      if (id === OTHER) typing[provider] = true;
      else models[provider] = id;
      if (id === OTHER) draw();
    }));
  }

  function keyField() {
    const saved = info().has_key;
    const input = h('input', {
      type: 'password', autocomplete: 'off', spellcheck: 'false', value: keys[provider] ?? '',
      placeholder: saved ? t('picker.key.saved') : t('picker.key.paste'),
      oninput: (event) => { keys[provider] = event.target.value.trim(); },
    });
    const forget = saved && button('', {
      kind: 'ghost', icon: 'trash', title: t('picker.key.forget'),
      onclick: async () => {
        try {
          await call('set_api_key', { provider, key: '' });
          info().has_key = false;
          draw();
          say(t('picker.key.forgotten'));
        } catch (error) { report(error); }
      },
    });
    return h('div', { class: 'key-row' },
      field(t('picker.key'), input, { optional: provider === 'compatible' }), forget,
      provider !== 'compatible' && button(t('picker.key.get'), { kind: 'ghost', icon: 'open', onclick: () => call('open_link', { name: provider }).catch(report) }));
  }

  function urlField() {
    return field(t('picker.url'), h('input', {
      value: urls[provider], spellcheck: 'false',
      placeholder: provider === 'ollama' ? 'http://localhost:11434' : 'http://localhost:1234/v1',
      oninput: (event) => { urls[provider] = event.target.value; },
    }));
  }

  function draw() {
    const { needs_key: needsKey } = info();
    const local = provider === 'ollama' || provider === 'compatible';
    apis.hidden = ALONE.includes(provider);
    say('');
    if (provider === 'demo') {
      details.replaceChildren(h('p', { class: 'demo-note' }, t('picker.demo')));
      return;
    }
    if (provider === 'chat') {
      details.replaceChildren(h('p', { class: 'demo-note' }, t('picker.chat.note')));
      return;
    }
    const check = button(local ? t('picker.fetch') : t('picker.test'), { onclick: () => busy(check, test) });
    details.replaceChildren(
      ...[
        local && urlField(),
        (needsKey || provider === 'compatible') && keyField(),
        h('div', { class: 'model-row' }, modelField(), check),
        provider === 'ollama' && h('p', { class: 'small muted' }, t('picker.ollama')),
        status,
      ].filter(Boolean),
    );
  }

  /** Eksik varsa açıklar ve `false` döner; yoksa anahtarı ve seçimi kaydeder. */
  async function save() {
    const missing = (message, selector) => {
      const input = details.querySelector(selector);
      input?.closest('.field').classList.add('invalid');
      input?.focus();
      say(message, 'bad');
      input?.addEventListener('input', () => input.closest('.field').classList.remove('invalid'), { once: true });
      sfx('wrong');
      return false;
    };
    if (info().needs_key && !info().has_key && !keys[provider]) return missing(t('picker.key.missing'), 'input[type=password]');
    if (provider === 'compatible' && !urls.compatible.trim()) return missing(t('picker.url.missing'), 'input');
    if (!ALONE.includes(provider) && !model()) return missing(t('picker.model.missing'), '.model-row input, .model-row select');
    if (keys[provider]) {
      info().has_key = await call('set_api_key', { provider, key: keys[provider] });
      keys[provider] = '';
    }
    await saveSettings({ provider, models, ollama_url: urls.ollama, compatible_url: urls.compatible });
    return true;
  }

  draw();
  return { node: h('div', { class: 'picker' }, tabs, apis, details), save };
}

/** Kullanılan modelin kısa adı, ör. "Claude Opus 5.6". */
export function modelName() {
  if (app.settings.provider === 'chat') return t('provider.chat');
  const info = app.providers.find((p) => p.id === app.settings.provider);
  const id = app.settings.models[info.id] || info.default_model;
  return info.models.find((m) => m.id === id)?.name ?? id;
}
