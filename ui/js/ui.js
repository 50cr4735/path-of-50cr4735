// Ekranların ortak parçaları: düğme, alan, bildirim, onay kutusu, hata kutusu.
import { h, $, icon, raise, wait } from './dom.js';
import { t, explain } from './i18n.js';
import { sfx } from './audio.js';

/** kind: primary (neon), good, danger, glass (koyu cam), ghost (yalnızca yazı) */
export function button(label, { kind = 'glass', icon: name, onclick, title, disabled, silent, ...rest } = {}) {
  return h('button', {
    type: 'button', class: `btn ${kind}${label ? '' : ' square'}`, onclick, disabled, title,
    'aria-label': label ? undefined : title, data: silent ? { silent: '' } : {}, ...rest,
  }, name && icon(name), label && h('span', null, label));
}

export function field(label, input, { hint, optional, wide } = {}) {
  return h('label', { class: `field${wide ? ' wide' : ''}` },
    h('span', { class: 'field-label' }, label, optional && h('i', null, t('common.optional'))),
    input,
    hint && h('small', null, hint));
}

export function select(options, value, onchange) {
  const node = h('select', { onchange: () => onchange?.(node.value) },
    options.map(([id, text]) => h('option', { value: id, selected: id === value }, text)));
  return node;
}

/** Yan yana seçenekler; radyo grubu gibi davranır (ok tuşlarıyla da gezilir). */
export function choices(options, value, onchange, { label, cls = '' } = {}) {
  const items = options.map(([id, ...content]) => h('button', {
    type: 'button', role: 'radio', class: 'choice', data: { id }, onclick: () => pick(id),
  }, content));
  const node = h('div', { class: `choices ${cls}`, role: 'radiogroup', 'aria-label': label }, items);
  const mark = () => items.forEach((item) => {
    const on = item.dataset.id === String(node.value);
    item.setAttribute('aria-checked', on);
    item.tabIndex = on || (!options.some(([id]) => String(id) === String(node.value)) && item === items[0]) ? 0 : -1;
  });
  const pick = (id) => {
    node.value = id;
    mark();
    onchange?.(id);
  };
  node.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement);
    const next = items[(at + step + items.length) % items.length];
    next.focus();
    next.click();
  });
  node.value = value;
  node.set = (id) => { node.value = id; mark(); };
  mark();
  return node;
}

export function toast(text, kind = 'info') {
  const node = h('div', { class: `toast ${kind}` }, text);
  $('#toasts').append(node);
  raise($('#toasts'));
  setTimeout(async () => {
    node.classList.add('leaving');
    await wait(300);
    node.remove();
  }, 4200 + text.length * 25);
}

/** Beklenmeyen hatalar için: kısa açıklama bildirim olur, ayrıntı konsola yazılır. */
export function report(error) {
  console.error(error);
  sfx('wrong');
  toast(explain(error), 'bad');
}

/** Çaresi model ayarlarında olan hatalar. */
const SETTINGS_ERRORS = ['no_key', 'auth', 'quota', 'model_missing', 'bad_output'];

/** Hata kutusu: açıklama, istenirse teknik ayrıntı ve yeniden deneme düğmesi. */
export function trouble(error, { retry, label = t('common.retry'), extra } = {}) {
  return h('div', { class: 'trouble', role: 'alert' },
    h('p', null, explain(error)),
    error?.detail && h('details', null, h('summary', null, t('common.details')), h('code', null, error.detail)),
    (retry || extra) && h('div', { class: 'row' },
      retry && button(label, { icon: 'retry', onclick: retry }),
      SETTINGS_ERRORS.includes(error?.code) && button(t('common.model_settings'), {
        // Ayarlar bu dosyayı kullanır; döngü olmasın diye gerektiğinde yüklenir.
        icon: 'gear', onclick: async () => (await import('./settings.js')).openSettings(),
      }),
      extra));
}

/**
 * Modal pencere. `body(close)` içeriği kurar; Esc ile ya da dışına tıklanınca da kapanır.
 * `closable` yanlışsa ya da yanlış döndürürse yalnızca `close` kapatır.
 */
export function dialog(body, { cls = '', closable = true } = {}) {
  return new Promise((resolve) => {
    let value;
    const node = h('dialog', { class: `dialog ${cls}` });
    const close = (result) => { value = result; node.close(); };
    node.append(...[body(close)].flat());
    const free = () => (typeof closable === 'function' ? closable() : closable);
    const outside = ({ target, clientX, clientY }) => {
      const box = node.getBoundingClientRect();
      return target === node && (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom);
    };
    let away = false;
    node.addEventListener('cancel', (event) => { if (!free()) event.preventDefault(); });
    node.addEventListener('pointerdown', (event) => { away = outside(event); });
    node.addEventListener('click', (event) => { if (away && outside(event) && free()) close(); });
    node.addEventListener('close', () => { node.remove(); resolve(value); });
    document.body.append(node);
    node.showModal();
    sfx('open');
  });
}

export const confirm = (title, text, yes, { danger } = {}) => dialog((close) => [
  h('h2', null, title),
  h('p', null, text),
  h('div', { class: 'row end' },
    button(t('common.cancel'), { kind: 'ghost', onclick: () => close(false) }),
    button(yes, { kind: danger ? 'danger' : 'primary', onclick: () => close(true) })),
]);

/** Sayıyı sayarak artırır. */
export function countUp(node, to, { from = 0, time = 900, format = (n) => n } = {}) {
  const start = performance.now();
  const step = (now) => {
    const part = Math.min(1, (now - start) / time);
    node.textContent = format(Math.round(from + (to - from) * (1 - (1 - part) ** 3)));
    if (part < 1 && node.isConnected) requestAnimationFrame(step);
  };
  node.textContent = format(from);
  requestAnimationFrame(step);
}

/** Düğme işi bitene kadar kilitlenir; aynı iş iki kez başlamaz. */
export async function busy(node, work) {
  if (node.classList.contains('busy')) return undefined;
  node.classList.add('busy');
  node.setAttribute('aria-busy', 'true');
  try {
    return await work();
  } finally {
    node.classList.remove('busy');
    node.removeAttribute('aria-busy');
  }
}
