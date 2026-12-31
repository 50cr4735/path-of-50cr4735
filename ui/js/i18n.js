// Çeviriler `i18n/<dil>.json` dosyalarındadır. Çoğul biçimi olan metinler
// { "one": …, "few": …, "many": …, "other": … } nesnesidir ve `n` değerine göre seçilir.

export const LANGUAGES = [
  ['tr', 'Türkçe'], ['en', 'English'], ['de', 'Deutsch'], ['ru', 'Русский'], ['zh', '中文'],
];

const files = new Map();
let words = {};
let lang = 'en';
let plural = new Intl.PluralRules('en');
let number = new Intl.NumberFormat('en');

export function loadWords(code) {
  if (!files.has(code)) files.set(code, fetch(`i18n/${code}.json`).then((file) => file.json()));
  return files.get(code);
}

export async function setLanguage(code) {
  words = await loadWords(code);
  lang = code;
  plural = new Intl.PluralRules(code);
  number = new Intl.NumberFormat(code);
  // CSS'teki büyük harfe çevirme ve ekran okuyucular bu niteliğe bakar (i → İ).
  document.documentElement.lang = code === 'zh' ? 'zh-CN' : code;
}

export const language = () => lang;
export const has = (key) => key in words;

export function t(key, vars = {}) {
  let text = words[key];
  if (text && typeof text === 'object') text = text[plural.select(vars.n)] ?? text.other;
  if (text === undefined) {
    console.warn('çeviri yok:', key);
    return key;
  }
  return text.replace(/\{(\w+)\}/g, (_, name) => {
    const value = vars[name];
    return typeof value === 'number' ? number.format(value) : value ?? '';
  });
}

/** Hatanın kullanıcı dilindeki açıklaması. */
export function explain(error) {
  const key = `error.${error?.code}`;
  return has(key) ? t(key) : t('error.unknown');
}

export function fileSize(bytes) {
  const mega = bytes >= 1_000_000;
  return new Intl.NumberFormat(lang, {
    style: 'unit', unit: mega ? 'megabyte' : 'kilobyte', maximumFractionDigits: mega ? 1 : 0,
  }).format(Math.max(1, bytes / (mega ? 1_000_000 : 1000)));
}
