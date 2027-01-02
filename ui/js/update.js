// Güncelleme: uygulama açılınca GitHub'daki son sürüm kendiliğinden denetlenir, yenisi varsa bildirilir.
// "Güncelle" düğmesi aynı denetimi elle yapar. Kurulum her zaman kullanıcının onayıyla başlar.
import { h, icon, wait } from './dom.js';
import { t, fileSize } from './i18n.js';
import { app, screen } from './app.js';
import { button, busy, dialog, report, toast, trouble } from './ui.js';
import { sfx } from './audio.js';
import { call, on } from './api.js';
import { meter } from './meter.js';

export function updateButton() {
  const node = button(t('update.check'), { icon: 'update', onclick: () => busy(node, check) });
  return node;
}

async function check() {
  try {
    const update = await call('check_update');
    if (update) await offer(update);
    else toast(t('update.latest', { version: app.version }), 'good');
  } catch (error) {
    if (error.code === 'no_release') toast(t('update.none'));
    else report(error);
  }
}

/** Dersin, oyunun ve formların üstüne bildirim çıkmaz; bu ekranlardan birine dönülünce görünür. */
const CALM = ['mode', 'gate', 'home', 'path'];
/** İnternet var görünürken denetim olmadıysa yeniden deneme aralıkları (saniye). */
const AGAIN = [30, 300];

/** Açılıştaki denetim. Sessizdir: internet yoksa bağlantı gelince denenir, hata gösterilmez. */
export async function watchUpdates() {
  for (const pause of [...AGAIN, null]) {
    if (!navigator.onLine) await new Promise((resolve) => { addEventListener('online', resolve, { once: true }); });
    try {
      const update = await call('check_update');
      if (update) announce(update);
      return;
    } catch (error) {
      if (error.code !== 'network' || pause === null) return console.warn(error);
      await wait(pause * 1000);
    }
  }
}

function announce(update) {
  const note = h('aside', { class: 'update-note', role: 'status' });
  const shut = () => { document.removeEventListener('screen', show); note.remove(); };
  // Dil değişince ekran yeniden kurulur, bildirim de yeni dile geçer.
  function show() {
    const { name } = screen();
    note.hidden = !CALM.includes(name);
    // Açılış ekranlarında altta, ana ekranda ve haritada üst çubuğun altında boş yer var.
    note.classList.toggle('top', ['home', 'path'].includes(name));
    note.replaceChildren(icon('update', 20), h('b', null, t('update.ready', { version: update.version })),
      button(t('update.check'), { kind: 'primary', onclick: () => { shut(); offer(update); } }),
      button('', { kind: 'ghost', icon: 'close', title: t('update.later'), onclick: shut }));
  }
  show();
  document.addEventListener('screen', show);
  document.body.append(note);
  if (!note.hidden) sfx('step');
}

let installing = false;

const offer = (update) => dialog((close) => {
  const bar = meter(14, t('update.downloading'));
  const status = h('p', { class: 'small muted' }, t('update.signed'));
  const actions = h('div', { class: 'row end' });
  const install = async () => {
    installing = true;
    actions.replaceChildren();
    status.replaceWith(bar);
    const stop = await on('update', ({ received, total }) => {
      if (total) bar.set(received / total);
      bar.title = fileSize(received);
    });
    try {
      await call('install_update');
    } catch (error) {
      bar.replaceWith(trouble(error, {
        retry: () => { close(); offer(update); },
        extra: button(t('update.later'), { kind: 'ghost', onclick: () => close() }),
      }));
    } finally {
      installing = false;
      stop();
    }
  };
  actions.append(
    button(t('update.later'), { kind: 'ghost', onclick: () => close() }),
    button(t('update.install'), { kind: 'primary', icon: 'update', onclick: install }));
  return [
    h('h2', null, t('update.ready', { version: update.version })),
    update.notes && h('p', { class: 'notes selectable' }, update.notes),
    status, actions,
  ].filter(Boolean);
}, { closable: () => !installing });
