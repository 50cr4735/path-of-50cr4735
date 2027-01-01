// Uygulama adının levhası. Üzerine gelince harfler şifre gibi karışıp yeniden çözülür.
import { h, wait } from './dom.js';
import { sfx } from './audio.js';

const NAME = [...'50cr4735'];
const NOISE = '0123456789abcdef#%&/<>*+=';

export function wordmark() {
  const letters = NAME.map((letter, i) => h('span', { style: { '--i': i } }, letter));
  const root = h('h1', { class: 'wordmark brackets', 'aria-label': 'Path of 50cr4735' },
    h('span', { class: 'wm-small', 'aria-hidden': 'true' }, 'PATH OF'),
    h('span', { class: 'wm-big', 'aria-hidden': 'true' }, letters));

  let busy = false;
  async function decode() {
    if (busy) return;
    busy = true;
    root.classList.add('decoding');
    // Karışan harfler levhayı oynatmasın diye her harfin eni sabitlenir.
    const widths = letters.map((letter) => letter.getBoundingClientRect().width);
    letters.forEach((letter, i) => { letter.style.width = `${widths[i]}px`; });
    for (let round = 0; round < 14; round++) {
      letters.forEach((letter, i) => {
        const solved = round - 4 > i;
        letter.textContent = solved ? NAME[i] : NOISE[Math.floor(Math.random() * NOISE.length)];
      });
      if (round % 3 === 0) sfx('hover');
      await wait(46);
    }
    letters.forEach((letter, i) => { letter.textContent = NAME[i]; letter.style.width = ''; });
    root.classList.remove('decoding');
    busy = false;
  }
  root.addEventListener('pointerenter', decode);
  root.decode = decode;
  return root;
}
