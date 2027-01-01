// Kullanıcının kendi sohbetiyle çalışma: isteği kopyalatan, cevabı geri alan pencere ve kapalıyken
// onu hatırlatan düğme. Sohbet sitesine uygulama dokunmaz, metni kullanıcı taşır.
import { h } from './dom.js';
import { has, t } from './i18n.js';
import { app, screen } from './app.js';
import { button, busy, dialog, report, toast } from './ui.js';
import { call, on } from './api.js';
import { sfx } from './audio.js';
import { modelName } from './picker.js';

let asks = [];
/** Açık pencereyi yeniden çizen işlev. */
let redraw = null;
/** "Sonra" denen istekler kendiliğinden açılmaz. */
const later = new Set();

export const chatting = () => app.settings.provider === 'chat';

/** Basamağın cevap bekleyen istekleri. */
export const asking = (journey, stage) => asks.filter(({ place }) => place?.journey === journey && place.stage === stage);

/** Açık ekranın beklediği istekler; yeni yolculuk ile görevin basamağı yazmaz. */
function wanted() {
  const { name, params } = screen();
  if (name === 'stage') return asking(params.id, params.stage);
  return ['wizard', 'task'].includes(name) ? asks.filter(({ place }) => !place) : [];
}

const site = () => app.settings.models.chat || app.providers.find(({ id }) => id === 'chat').default_model;

function content(ask, rest, close) {
  const chat = modelName();
  const number = (n) => h('span', { class: 'chat-number', 'aria-hidden': 'true' }, n);
  const steps = [];
  const step = (...parts) => steps.push(h('li', null, number(steps.length + 1), h('div', null, parts)));

  const send = async (node, whole, open) => {
    await call('chat_copy', { id: ask.id, whole });
    node.querySelector('span').textContent = t('chat.copied');
    sfx('step');
    if (open) await call('open_link', { name: `chat.${site()}` });
  };
  const give = async (text) => {
    try {
      paste.classList.add('busy');
      await call('chat_paste', { id: ask.id, text });
    } catch (error) { paste.classList.remove('busy'); report(error); }
  };
  const copy = button(ask.follows ? t('chat.copy.follow') : t('chat.copy', { chat }), {
    kind: 'primary', autofocus: true, icon: ask.follows ? 'file' : 'open', onclick: () => busy(copy, () => send(copy, false, !ask.follows)).catch(report),
  });
  const paste = button(t('chat.paste'), { kind: 'primary', icon: 'save', onclick: () => give(null) });
  const whole = button(t('chat.whole'), { kind: 'ghost', onclick: () => busy(whole, () => send(whole, true, true)).catch(report) });

  if (ask.files && !ask.follows) {
    step(h('p', null, t('chat.files', { n: ask.files })),
      button(t('chat.files.show'), { icon: 'folder', onclick: () => call('chat_files', { id: ask.id }).catch(report) }));
  }
  step(copy, ask.follows && h('p', { class: 'small muted' }, t('chat.same')), ask.follows && whole);
  step(h('p', null, t('chat.send', { chat })), ask.long && !ask.follows && button(t('chat.long'), {
    kind: 'ghost', icon: 'folder', onclick: () => call('chat_as_file', { id: ask.id }).then(() => toast(t('chat.long.note'), 'good')).catch(report),
  }));
  step(paste);

  return [
    h('div', { class: 'row title' }, h('h2', { class: 'grow' }, t(`chat.ask.${ask.name}`)),
      button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => close() })),
    ask.place && h('p', { class: 'chat-place' }, ask.place.title),
    ask.fault
      ? h('p', { class: 'trouble', role: 'alert' }, t(`chat.fault.${ask.fault}`))
      : has(`chat.about.${ask.name}`) && h('p', { class: 'muted' }, t(`chat.about.${ask.name}`)),
    h('ol', { class: 'chat-steps' }, steps),
    rest > 0 && h('p', { class: 'small muted' }, t('chat.more', { n: rest })),
    h('div', { class: 'row end' },
      ask.optional && button(t(ask.name === 'play' ? 'chat.skip.game' : ask.name === 'film' ? 'chat.skip.film' : 'chat.skip.repair'), {
        kind: 'ghost', onclick: () => call('chat_skip', { id: ask.id }).catch(report),
      }),
      button(t('chat.later'), { kind: 'ghost', onclick: () => close() })),
    give,
  ].filter(Boolean);
}

/** Pencereyi açar. Bir cevap kabul edilince sıradaki isteğe geçer, istek kalmayınca kapanır. */
export async function openChat(list = wanted) {
  if (redraw || !list().length) return;
  let id, give, seen, tries = 0;
  const pasted = (event) => { event.preventDefault(); give(event.clipboardData.getData('text/plain')); };
  await dialog((close) => {
    const body = h('div', { class: 'chat-body' });
    redraw = () => {
      const waiting = list();
      const ask = waiting.find((one) => one.id === id) ?? waiting[0];
      if (!ask) {
        sfx('core');
        toast(t('chat.done'), 'good');
        return close();
      }
      // Değişen başka bir istekse pencere baştan kurulmaz.
      const now = JSON.stringify([ask, waiting.length]);
      if (now === seen) return undefined;
      if (id && id !== ask.id) sfx('core');
      else if (seen && ask.tries > tries) sfx('wrong');
      seen = now;
      ({ id, tries } = ask);
      const parts = content(ask, waiting.length - 1, close);
      give = parts.pop();
      body.replaceChildren(...parts);
      if (body.isConnected) body.querySelector('[autofocus]').focus();
      return undefined;
    };
    redraw();
    document.addEventListener('paste', pasted);
    return body;
  }, { cls: 'chat' });
  document.removeEventListener('paste', pasted);
  redraw = null;
  list().forEach((ask) => later.add(ask.id));
  remind();
}

/** Ekranın köşesinde bekleyen istekleri hatırlatır; metinler yüklenince kurulur. */
let dock;

function remind() {
  dock.querySelector('span').textContent = t('chat.dock');
  // Yeni yolculukta ve görevde sağ altta ekranın kendi düğmesi durur: orada yalnızca o ekranın
  // isteği, üst köşede hatırlatılır.
  const { name } = screen();
  const busyCorner = ['wizard', 'task'].includes(name);
  dock.classList.toggle('top', busyCorner);
  // Ana ekranda altta yolculuk kartları var.
  dock.classList.toggle('mid', name === 'home');
  dock.hidden = Boolean(redraw) || !(busyCorner ? wanted() : asks).length || !(busyCorner || ['home', 'path', 'stage'].includes(name));
}

function look() {
  if (redraw) redraw();
  else if (!document.querySelector('dialog[open]') && wanted().some(({ id }) => !later.has(id))) openChat();
  remind();
}

export async function startChat() {
  dock = button(t('chat.dock'), { kind: 'primary chat-dock', icon: 'open', hidden: true, onclick: () => openChat(wanted().length ? wanted : () => asks) });
  document.body.append(dock);
  const take = (list) => {
    asks = list;
    look();
    document.dispatchEvent(new Event('asks'));
  };
  await on('asks', take);
  document.addEventListener('screen', look);
  // Sayfa yeniden yüklendiyse bekleyen istekler çekirdekte durur.
  take(await call('chat_asks'));
}
