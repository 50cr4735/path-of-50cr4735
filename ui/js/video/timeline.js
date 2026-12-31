// Senaryo ile sesin ortak zaman çizelgesi. Ses karışımı, çizim ve oynatıcıdaki bölümler
// aynı hesabı kullanır.

export const FPS = 30;
const FIRST_LEAD = 1.5, LEAD = 0.75, TAIL = 0.75, ENDING = 1.8;

/** Sahnenin sırayla beliren öğeleri. */
export function parts(scene) {
  switch (scene.kind) {
    case 'compare': return [...scene.left_items, ...scene.right_items];
    case 'chart': return scene.labels;
    case 'diagram': return scene.links.map((link) => `${link.from} ${link.to} ${link.label}`);
    case 'definition': return scene.note ? [scene.note] : [];
    case 'points': case 'steps': case 'recap': case 'example': case 'formula': return scene.items;
    default: return [];
  }
}

const plain = (text) => text.toLowerCase().replaceAll('i̇', 'i').normalize('NFC');

/** Bir öğeyi anlatımda aramak için kullanılan sözcük başları. */
function stems(text) {
  const out = [];
  for (const word of plain(text).split(/[^\p{L}\p{N}]+/u)) {
    if (/\p{Script=Han}/u.test(word)) for (let i = 0; i + 2 <= word.length; i++) out.push(word.slice(i, i + 2));
    else if (word.length >= 4) out.push(word.slice(0, 5));
  }
  return out;
}

/**
 * Her öğenin belireceği an (anlatımın başından saniye). Öğe anlatımda geçiyorsa tam o
 * sözcükte, geçmiyorsa komşularının arasında belirir.
 */
export function cues(texts, narration, clip, begin = 0, end = 1) {
  const count = texts.length, from = begin * clip.seconds, span = (end - begin) * clip.seconds;
  const spoken = clip.words.map((word) => [word.start, plain(narration.slice(word.from, word.from + 14))]);
  let cursor = 0;
  const times = texts.map((text, k) => {
    const wanted = stems(text), limit = from + span * Math.min(0.95, (k + 1.7) / count);
    for (let i = cursor; i < spoken.length && spoken[i][0] <= limit; i++) {
      if (spoken[i][0] >= from && wanted.some((stem) => spoken[i][1].startsWith(stem))) {
        cursor = i + 1;
        return spoken[i][0];
      }
    }
    return null;
  });
  for (let k = 0; k < count; k++) {
    if (times[k] !== null) continue;
    const next = times.findIndex((time, i) => i > k && time !== null);
    const before = k ? times[k - 1] : from + span * 0.04;
    const after = next < 0 ? from + span * 0.86 : times[next];
    times[k] = k ? before + (after - before) / ((next < 0 ? count : next + 1) - k) : Math.min(before, after);
  }
  const last = Math.max(from, from + span * 0.92);
  return times.map((time, k) => Math.max(0.1, Math.min(time - 0.12, last - (count - 1 - k) * 0.4)));
}

export function timeline(script, voice) {
  let at = 0;
  const scenes = script.scenes.map((scene, i) => {
    const clip = voice.clips[i] ?? { file: '', seconds: 5, words: [] };
    const lead = i ? LEAD : FIRST_LEAD;
    const texts = parts(scene);
    const split = scene.kind === 'compare' ? scene.left_items.length : 0;
    const entry = {
      scene, clip, lead, start: at, length: lead + clip.seconds + TAIL,
      cues: split
        ? [...cues(texts.slice(0, split), scene.narration, clip, 0, 0.6), ...cues(texts.slice(split), scene.narration, clip, 0.38, 1)]
        : cues(texts, scene.narration, clip),
    };
    at += entry.length;
    return entry;
  });
  return { scenes, seconds: at + ENDING, ending: at };
}
