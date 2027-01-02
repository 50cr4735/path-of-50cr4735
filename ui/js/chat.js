// Kullanıcının kendi sohbetiyle çalışma: isteği kopyalatan, cevabı geri alan pencere ve kapalıyken
// onu hatırlatan düğme. Sohbet sitesine uygulama dokunmaz, metni kullanıcı taşır.
import { h } from './dom.js';
import { has, t } from './i18n.js';
import { app, screen } from './app.js';
import { button, busy, dialog, report, toast } from './ui.js';
import { call, on, onDrop } from './api.js';
import { sfx } from './audio.js';
import { modelName } from './picker.js';

let asks = [];
/** Açık pencereyi yeniden çizen işlev. */
let redraw = null;
/** "Sonra" denen istekler kendiliğinden açılmaz. */
const later = new Set();
/** Sohbete götürülen ve cevabı beklenen istekler. */
const sent = new Set();
/** Sohbetin cevap olarak verebileceği dosyalar. */
const REPLY = /\.(txt|md|json|js|html)$/i;

export const chatting = () => app.settings.provider === 'chat';

/** Basamağın cevap bekleyen istekleri. */
export const asking = (journey, stage) => asks.filter(({ place }) => place?.journey === journey && place.stage === stage);

/** Parça kullanıcının sohbetinden cevap mı bekliyor? `step`: parçanın o anki adımı. */
export const awaits = (journey, stage, piece, step) => asking(journey, stage).some(({ name }) => (name === 'repair'
  ? step === 'polishing'
  : ({ lesson: 'notes', solo: 'notes', film: 'script', play: 'game', assessment: 'quiz', pictures: 'pdf' }[name] ?? name) === piece));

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

  const gone = () => {
    sent.add(ask.id);
    wait.hidden = false;
    sfx('step');
  };
  const send = async (node, whole, open) => {
    await call('chat_copy', { id: ask.id, whole });
    node.querySelector('span').textContent = t('chat.copied');
    gone();
    if (open) await call('open_link', { name: `chat.${site()}` });
  };
  // Klasör en son açılır ki dosya, arkasındaki sohbete sürüklenebilsin.
  const sendFile = async () => {
    await call('open_link', { name: `chat.${site()}` });
    await call('chat_as_file', { id: ask.id });
    gone();
  };
  const take = async (node, command, args) => {
    try {
      node.classList.add('busy');
      await call(command, { id: ask.id, ...args });
    } catch (error) { report(error); } finally { node.classList.remove('busy'); }
  };
  const give = (text) => take(paste, 'chat_paste', { text });
  give.file = (path) => take(pick, 'chat_file', { path });
  // Kısa istek panoyla gider, uzunu kutuya sığmayabilir ve dosya olarak eklenir.
  const asFile = ask.long && !ask.follows;
  const label = asFile ? 'chat.file' : !ask.follows ? 'chat.copy' : ask.fault || ask.name === 'repair' ? 'chat.copy.follow' : 'chat.copy.rest';
  const copy = button(t(label, { chat }), {
    kind: 'primary', autofocus: true, icon: ask.follows ? 'file' : 'open',
    onclick: () => busy(copy, () => (asFile ? sendFile() : send(copy, false, !ask.follows))).catch(report),
  });
  const plain = button(t('chat.file.text'), { kind: 'ghost', onclick: () => busy(plain, () => send(plain, false, true)).catch(report) });
  const wait = h('p', { class: 'chat-wait', role: 'status', hidden: !sent.has(ask.id) }, h('i', { 'aria-hidden': 'true' }), t('chat.wait'));
  const paste = button(t('chat.paste'), { icon: 'save', onclick: () => give(null) });
  const pick = button(t('chat.pick'), { kind: 'ghost', icon: 'folder', onclick: () => give.file(null) });
  const whole = button(t('chat.whole'), { kind: 'ghost', onclick: () => busy(whole, () => (ask.long ? sendFile() : send(whole, true, true))).catch(report) });

  if (ask.files && !ask.follows && !asFile) {
    step(h('p', null, t('chat.files', { n: ask.files })),
      button(t('chat.files.show'), { icon: 'folder', onclick: () => call('chat_files', { id: ask.id }).catch(report) }));
  }
  step(copy, ask.follows && h('p', { class: 'small muted' }, t('chat.same')), ask.follows && whole, asFile && plain);
  step(h('p', null, t(asFile ? 'chat.file.drag' : 'chat.send', { chat })));
  step(h('p', null, t('chat.take')), wait);

  return [
    h('div', { class: 'row title' }, h('h2', { class: 'grow' }, t(`chat.ask.${ask.name}`)),
      button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => close() })),
    ask.place && h('p', { class: 'chat-place' }, ask.place.title),
    ask.fault
      ? h('p', { class: 'trouble', role: 'alert' }, t(`chat.fault.${ask.fault}`))
      : ask.programs && ask.name === 'lesson' ? h('p', { class: 'muted' }, t('chat.about.whole')) : has(`chat.about.${ask.name}`) && h('p', { class: 'muted' }, t(`chat.about.${ask.name}`)),
    h('ol', { class: 'chat-steps' }, steps),
    h('div', { class: 'chat-else' }, h('p', { class: 'small muted' }, t('chat.else')), paste, pick),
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
  let id, give, seen, target, tries = 0;
  const unhook = onDrop(({ type, paths }) => {
    target?.classList.toggle('over', type === 'enter' || type === 'over');
    if (type !== 'drop') return;
    const file = paths.find((path) => REPLY.test(path));
    if (file) give.file(file);
    else toast(t('chat.drop.other'), 'bad');
  });
  const pasted = (event) => { event.preventDefault(); give(event.clipboardData.getData('text/plain')); };
  await dialog((close) => {
    const body = target = h('div', { class: 'chat-body' });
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
      else if (seen && ask.tries > tries) {
        // Sırada düzeltme isteği var: kullanıcı onu götürene kadar beklenen cevap yok.
        sent.delete(ask.id);
        sfx('wrong');
      }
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
  unhook.then((stop) => stop());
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
  // Ana ekranda altta kartlar, üstte portalın çevresindeki düğmeler var; aralarında durur.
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
