// Ders bölümlerinin hologram çizimleri.
import { s, tone } from './dom.js';
import { PARTS } from './parts.js';

// [çizgiler, vurgular, dolgular]
const ART = {
  video: ['M20 28h80a6 6 0 016 6v48a6 6 0 01-6 6H20a6 6 0 01-6-6V34a6 6 0 016-6zM46 104h28M60 88v16', 'M24 78h12M24 70h7M86 38h10', 'M51 43v30l27-15z'],
  notes: ['M34 14h38l18 18v72a5 5 0 01-5 5H35a5 5 0 01-5-5V19a5 5 0 014-5zM72 14v18h18', 'M42 48h36M42 60h36M42 72h22M42 84h30M42 96h16', ''],
  game: ['M38 42h44a24 24 0 0123 30l-4 14a11 11 0 01-19 4L72 78H48L38 90a11 11 0 01-19-4l-4-14a24 24 0 0123-30zM60 42V27h16', 'M39 52v16M31 60h16', 'M81 51a4 4 0 100 8 4 4 0 000-8zM90 61a4 4 0 100 8 4 4 0 000-8z'],
  quiz: ['M60 16a44 44 0 100 88 44 44 0 000-88zM60 4v8M60 108v8M4 60h8M108 60h8', 'M46 49a14 14 0 1127 5c-2 7-13 8-13 17M60 83v1', ''],
  task: ['M60 14l40 23v46L60 106 20 83V37zM20 37l40 23 40-23M60 60v46', 'M40 25.5l40 23M30 54v14M40 60v14', 'M60 60l40-23v46L60 106z'],
};
/** Bölümün rengi, simgesiyle aynıdır. */
export const partTone = (part) => tone(PARTS.find(({ id }) => id === part).icon);
export const art = (part) => s('svg', { class: 'hologram', viewBox: '0 0 120 120', 'aria-hidden': 'true' },
  ['lines', 'accent', 'fill'].map((cls, i) => ART[part][i] && s('path', { class: cls, d: ART[part][i] })));
