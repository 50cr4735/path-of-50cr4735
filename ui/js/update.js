// "Güncelle" düğmesi: GitHub'daki son sürümü denetler, isterse indirip kurar.
import { h } from './dom.js';
import { t, fileSize } from './i18n.js';
import { app } from './app.js';
import { button, busy, dialog, report, toast, trouble } from './ui.js';
import { call, on } from './api.js';
import { meanderBar } from './meander.js';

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

let installing = false;

const offer = (update) => dialog((close) => {
  const bar = meanderBar(14, t('update.downloading'));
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
