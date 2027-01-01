// Kilitli alanın sayfası. Kaynağı bilinmeyen (sandbox) bir çerçevede açılır ve verilen betiği kendi işçisinde çalıştırır.
// Ders ve oyun kodu yalnızca o işçide koşar: dosya, internet, Tauri ve bu sayfa ona kapalıdır.
addEventListener('message', ({ source, data, ports: [wire, port] }) => {
  if (source !== parent) return;
  const worker = new Worker(URL.createObjectURL(new Blob([data.script], { type: 'text/javascript' })));
  worker.onerror = ({ message, lineno, colno }) => wire.postMessage({ type: 'broken', message: String(message), line: lineno, column: colno });
  worker.postMessage(data.order, [port]);
}, { once: true });
parent.postMessage('cell', '*');
