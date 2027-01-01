// Ders kodunun renklendirilmesi: hem eski sahneler hem kod penceresi kullanır.
import { C } from './look.js';

// Dile özgü olmayan yalın renklendirme: yorum, metin, sayı ve sık anahtar sözcükler.
const KEYWORDS = /^(?:abstract|and|as|async|await|boolean|break|case|catch|char|class|const|continue|def|default|del|do|double|elif|else|end|enum|except|export|extends|false|False|final|finally|float|fn|for|foreach|from|func|function|global|if|impl|import|in|include|int|interface|is|lambda|let|long|loop|match|mod|move|mut|namespace|new|nil|None|not|null|or|package|pass|print|println|private|protected|pub|public|raise|return|select|self|SELECT|FROM|WHERE|static|string|String|struct|super|switch|this|throw|trait|true|True|try|type|typeof|union|use|using|val|var|void|while|with|yield)$/;

export function highlight(line, language = '') {
  const hash = /python|ruby|bash|shell|yaml|toml|perl|^r$/i.test(language);
  const comment = hash ? /#.*/ : /sql|lua|haskell/i.test(language) ? /--.*/ : /\/\/.*|\/\*.*?\*\//;
  const pattern = new RegExp(`(${comment.source})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`)|(\\b\\d[\\w.]*)|([\\p{L}_]\\w*)|([^\\p{L}\\d"'\`#/-]+|.)`, 'gu');
  return [...line.matchAll(pattern)].map(([text, note, string, number, word]) => [
    text, note ? C.faint : string ? '#8fe8b4' : number ? C.amber : word && KEYWORDS.test(word) ? C.soft : C.text,
  ]);
}
