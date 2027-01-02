// Eklenecek belgelerin listesi ve onlara ne kadar bağlı kalınacağı. Yeni yolculuk ile tek parça
// (video, oyun, PDF) ekranları kullanır.
import { h, icon } from './dom.js';
import { explain, fileSize, t } from './i18n.js';
import { button, choices, report, toast } from './ui.js';
import { call, onDrop } from './api.js';

const MAX_FILES = 10;
const SOURCES = [['reference', 'globe'], ['strict', 'shield']];

/**
 * `request.files` ile `request.source_mode` alanlarını yönetir.
 * `about(id)`: kaynak seçeneğinin açıklaması. `changed(added)`: liste her çizildiğinde çağrılır.
 */
export function fileList(request, { title, about, changed }) {
  const list = h('ul', { class: 'file-list' });
  // Yüklenen belgelere ne kadar bağlı kalınacağı yalnızca belge varken sorulur.
  const mode = h('div', { class: 'source-mode' },
    h('h3', null, title),
    choices(SOURCES.map(([id, name]) => [id, icon(name, 26), h('b', null, t(`source.${id}`)), h('small', null, about(id))]),
      request.source_mode, (id) => { request.source_mode = id; }, { cls: 'sources', label: title }));

  function draw(added = false) {
    mode.hidden = !request.files.length;
    list.replaceChildren(...request.files.map((file) => h('li', null,
      icon(file.kind === 'image' ? 'image' : 'file'),
      h('span', { class: 'grow name' }, file.name),
      h('span', { class: 'small muted' }, fileSize(file.bytes)),
      button('', { kind: 'ghost', icon: 'close', title: t('common.remove'), onclick: () => { request.files.splice(request.files.indexOf(file), 1); draw(); } }))));
    changed?.(added);
  }

  function add(checked) {
    const fresh = checked.filter((file) => !request.files.some((old) => old.path === file.path));
    for (const file of fresh.filter((f) => f.problem)) toast(`${file.name}: ${explain({ code: file.problem })}`, 'bad');
    const good = fresh.filter((file) => !file.problem);
    if (request.files.length + good.length > MAX_FILES) toast(t('wizard.files.limit', { n: MAX_FILES }), 'bad');
    const room = good.slice(0, MAX_FILES - request.files.length);
    if (!room.length) return;
    request.files.push(...room);
    draw(true);
  }

  return {
    list, mode, draw,
    kinds: () => t('wizard.files.kinds', { n: MAX_FILES }),
    pick: async () => { try { add(await call('pick_files')); } catch (error) { report(error); } },
    /** Pencereye bırakılan dosyaları alır; `zone` ekrandan kalkınca durur. Döner: durduran işlev. */
    listen(zone) {
      let stopped = false, stop = null;
      onDrop(async (event) => {
        zone.classList.toggle('over', event.type === 'enter' || event.type === 'over');
        if (event.type !== 'drop') return;
        try { add(await call('inspect_files', { paths: event.paths })); } catch (error) { report(error); }
      }).then((end) => { if (stopped) end(); else stop = end; });
      return () => { stopped = true; stop?.(); };
    },
  };
}
