// Çizim takımlarını ve yapay zekânın yazdığı programı tek betikte toplar: kilitli alan dosya okuyamaz.
// Takım dosyalarında `import` ve `export` satır başında, tek satırda ve tek addadır; buna dayanır.
const IMPORT = /^import (?:\{([^}]*)\}|\* as (\w+)) from '([^']+)';$/gm;
const AGAIN = /^export \{([^}]*)\} from '([^']+)';$/gm;
const EXPORT = /^export ((?:async )?function\*?|class|const|let) (\w+)/gm;
const names = (list) => list.split(',').map((name) => name.trim()).filter(Boolean).map((name) => name.replace(/^(\w+) as (\w+)$/, '$1: $2')).join(', ');

async function gather(entry) {
  const made = new Map(), given = new Map(), parts = [];
  let exported = [];
  /** Alınan her ad karşı dosyada gerçekten var mı? */
  const known = (list, id, url) => {
    for (const name of list.split(',').map((one) => one.trim().split(' as ')[0]).filter(Boolean)) if (!given.get(id).includes(name)) throw new Error(`${url}: "${name}" bulunamadi`);
  };
  const visit = async (url) => {
    if (made.has(url)) return made.get(url);
    const id = `$${made.size}`, reply = await fetch(url);
    made.set(url, id);
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    let source = (await reply.text()).replaceAll('\r\n', '\n');
    const out = [];
    for (const [line, list, whole, from] of source.matchAll(IMPORT)) {
      const other = await visit(new URL(from, url).href);
      if (list) known(list, other, url);
      source = source.replace(line, () => `const ${whole ?? `{${names(list)}}`} = ${other};`);
    }
    for (const [line, list, from] of source.matchAll(AGAIN)) {
      const other = await visit(new URL(from, url).href);
      known(list, other, url);
      source = source.replace(line, () => `const {${names(list)}} = ${other};`);
      out.push(...list.split(',').map((name) => name.trim().split(' as ').at(-1)).filter(Boolean));
    }
    source = source.replace(EXPORT, (_, kind, name) => { out.push(name); return `${kind} ${name}`; });
    given.set(id, out);
    if (url === entry.kit) exported = out;
    parts.push(`const ${id} = (() => {'use strict';\n${source}\nreturn {${out.join(', ')}};\n})();`);
    return id;
  };
  const inside = await visit(entry.inside);
  return { source: parts.join('\n'), exported, inside };
}

let kept = null;

export const bundled = () => (kept ??= gather({ inside: new URL('./inside.js', import.meta.url).href, kit: new URL('./kit.js', import.meta.url).href }).catch((error) => { kept = null; throw error; }));

/**
 * Üç boyutlu çizim kitaplığı 2 MB'tır; betiğe yalnızca program onu kullanıyorsa girer. Bu yüzden takım dosyaları
 * yüklenirken THREE'ye dokunamaz, yalnızca işlevlerin içinde kullanır; yoksa düz filmler de açılmaz.
 */
export const spatial = (code) => /\b(?:Space|World|THREE)\b/.test(code);

/** Three.js'in iki modülünü, dosyalarına dokunmadan, `THREE` adlı tek nesnede toplar. */
async function gatherThree() {
  const [core, main] = await Promise.all(['core', 'module'].map(async (name) => {
    const reply = await fetch(new URL(`../vendor/three/three.${name}.js`, import.meta.url));
    if (!reply.ok) throw new Error(`three.${name}.js: ${reply.status}`);
    return reply.text();
  }));
  const pairs = (list, way) => list.split(',').map((name) => name.trim()).filter(Boolean).map((name) => name.replace(/^(\w+) as (\w+)$/, way)).join(', ');
  const wrap = (source) => source
    .replace(/^import \{([^}]*)\} from [^;]*;$/gm, (_, list) => `const { ${pairs(list, '$1: $2')} } = CORE;`)
    .replace(/^export \{([^}]*)\}( from [^;]*)?;$/gm, (_, list, from) => (from ? '' : `return { ${pairs(list, '$2: $1')} };`));
  const made = `const THREE = (() => {\nconst CORE = (() => {\n${wrap(core)}\n})();\nreturn { ...CORE, ...(() => {\n${wrap(main)}\n})() };\n})();\n`;
  if (/^(?:import|export)\b/m.test(made)) throw new Error('three.js: beklenmeyen modul bicimi');
  return made;
}

let three = null;

export const library = () => (three ??= gatherThree().catch((error) => { three = null; throw error; }));

/** Programda işe yaramayan ya da zamanı bozan tarayıcı işlevleri: kullanılırsa nedeni söylenir. */
const REFUSED = {
  setTimeout: 'use yield* wait(seconds)', setInterval: 'use stage.run(forever(...))', requestAnimationFrame: 'everything moves inside generator flows with yield*',
  fetch: 'there is no internet and no file access', XMLHttpRequest: 'there is no internet', WebSocket: 'there is no internet', Worker: 'workers are not allowed', importScripts: 'everything you may use is already in scope',
  postMessage: 'it is not allowed', close: 'it is not allowed',
};
const HIDDEN = ['self', 'globalThis', 'window', 'document', 'onmessage', 'onerror', 'indexedDB', 'caches', 'navigator', 'location', 'performance'];

/** Yapay zekâ kodu Markdown içine koyabilir ya da modül gibi yazabilir. */
export const tidy = (code) => String(code).replaceAll('\r\n', '\n')
  .replace(/^\s*```[a-z]*\n/i, '').replace(/\n```\s*$/, '\n')
  .replace(/^[ \t]*import\b[^\n]*$/gm, '')
  .replace(/^([ \t]*)export\s+default\s+/gm, '$1').replace(/^([ \t]*)export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '$1');

/** Bütün betik ve hata satırlarını programın satırına çeviren harita. `extra`: takımlardan önce yüklenen kitaplık. */
export function program({ source, exported, inside }, code, extra = '') {
  const text = tidy(code), refused = Object.keys(REFUSED);
  const head = [
    extra + source,
    `const $refuse = ${JSON.stringify(REFUSED)};`,
    'const $no = (name) => function () { throw new Error(`${name} is not available: ${$refuse[name]}`); };',
    `${inside}.serve(({${exported.join(', ')}}) => ((${[...refused, ...HIDDEN].join(', ')}) => (() => {`, '',
  ].join('\n');
  const first = head.split('\n').length, lines = text.split('\n');
  const tail = `\nreturn { film: typeof film === 'function' ? film : null, game: typeof game === 'function' ? game : null };\n})())(${refused.map((name) => `$no('${name}')`).join(', ')}), ${first}, ${lines.length});`;
  const line = (at) => (at >= first && at < first + lines.length ? at - first + 1 : 0);
  /** Hatanın yakınındaki kod; düzeltme isteminde gösterilir. */
  const near = (at) => (at > 0 ? { line: at, code: lines.slice(Math.max(0, at - 3), at + 2).map((value, i) => `${Math.max(0, at - 3) + i + 1}: ${value}`).join('\n') } : {});
  return { script: head + text + tail, map: { line, near, report: (report) => ({ ...report, ...near(report.line) }) } };
}
