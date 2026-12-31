// Rust tarafıyla konuşan tek yer.
const { invoke, convertFileSrc } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

export const call = (command, args, options) => invoke(command, args, options);
export const on = (event, handler) => listen(event, ({ payload }) => handler(payload));

/** Diskteki bir dosyanın arayüzden okunabilen adresi. */
export const asset = (path) => convertFileSrc(path);

/** Pencereye sürüklenen dosyalar. `handler({ type: 'enter'|'over'|'drop'|'leave', paths })` */
export const onDrop = (handler) =>
  window.__TAURI__.webview.getCurrentWebview().onDragDropEvent(({ payload }) => handler(payload));
