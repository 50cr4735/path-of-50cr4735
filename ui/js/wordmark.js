// Taşa kazınmış gibi köşeli harflerle uygulama adı. "50CR4735" aslında SOCRATES'tir;
// ad ekrana gelirken ve üzerine gelindiğinde harfler birbirine dönüşür.
import { s, wait } from './dom.js';
import { GLYPHS, GLYPH_STEP as STEP } from './shapes.js';
import { sfx } from './audio.js';

const PAIRS = [['5', 'S'], ['0', 'O'], ['C', 'C'], ['R', 'R'], ['4', 'A'], ['7', 'T'], ['3', 'E'], ['5', 'S']];

function word(glyphs, delay) {
  return s('svg', { viewBox: `-0.7 -0.7 ${glyphs.length * STEP - 0.3} 8.4`, class: 'word', 'aria-hidden': 'true' },
    glyphs.map((glyph, i) => s('path', {
      d: GLYPHS[glyph], pathLength: 1, transform: `translate(${i * STEP} 0)`, style: { 'animation-delay': `${delay + i * 70}ms` },
    })));
}

export function wordmark() {
  const small = word([...'PATHOF'], 0);
  // "PATH" ile "OF" arasındaki boşluk
  [...small.children].forEach((path, i) => path.setAttribute('transform', `translate(${(i + (i > 3 ? 0.55 : 0)) * STEP} 0)`));
  small.setAttribute('viewBox', `-0.7 -0.7 ${6.55 * STEP - 0.3} 8.4`);
  const big = word(PAIRS.map(([digit]) => digit), 420);
  const root = document.createElement('h1');
  root.className = 'wordmark';
  root.setAttribute('aria-label', 'Path of 50cr4735');
  root.append(small, big);

  let busy = false;
  async function decode() {
    if (busy) return;
    busy = true;
    for (const side of [1, 0]) {
      for (let i = 0; i < PAIRS.length; i++) {
        const path = big.children[i];
        path.setAttribute('d', GLYPHS[PAIRS[i][side]]);
        path.classList.toggle('decoded', side === 1);
        if (PAIRS[i][0] !== PAIRS[i][1]) sfx('hover');
        await wait(75);
      }
      await wait(side ? 1500 : 300);
    }
    busy = false;
  }
  root.addEventListener('pointerenter', decode);
  root.decode = decode;
  return root;
}
