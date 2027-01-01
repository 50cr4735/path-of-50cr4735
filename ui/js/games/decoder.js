// Şifre çözücü: ipucunun anlattığı terimin karışık harfleri sırayla yerine konur.
// Çincede harflerin yerini karakterler alır.
import { h, rich, wait } from '../dom.js';
import { t } from '../i18n.js';
import { burst } from '../fx.js';
import { sfx } from '../audio.js';
import { shuffle } from './shuffle.js';

export const playable = ({ words }) => words.length >= 4;

export function play({ words }, hud, { lang }) {
  const upper = (text) => text.normalize('NFC').toLocaleUpperCase(lang);
  const puzzles = shuffle(words).map(({ word, hint }) => ({ hint, letters: [...upper(word)] }));
  const isLetter = (letter) => /[\p{L}\p{N}]/u.test(letter);
  const every = puzzles.flatMap(({ letters }) => letters.filter(isLetter));
  const hint = h('p', { class: 'rule' });
  const line = h('div', { class: 'cipher' });
  const bank = h('div', { class: 'bank letters' });
  let at = -1, slots = [], locked = true, stopped = false;

  const nextSlot = () => slots.find((slot) => slot.letter && !slot.filled);

  function show() {
    at += 1;
    const { letters, hint: text } = puzzles[at];
    hint.replaceChildren(h('small', null, t('game.hint')), h('span', null, rich(text)));
    slots = letters.map((letter) => {
      const node = h('span', { class: isLetter(letter) ? 'slot-letter' : 'slot-space' }, isLetter(letter) ? '' : letter);
      return { node, letter: isLetter(letter) ? letter : null, filled: false };
    });
    line.replaceChildren(...slots.map(({ node }) => node));
    line.classList.remove('solved');
    const needed = slots.filter(({ letter }) => letter).map(({ letter }) => letter);
    // Birkaç fazla harf, sona kalanı deneyerek bulmayı önler.
    const spare = shuffle(every.filter((letter) => !needed.includes(letter))).slice(0, needed.length > 8 ? 2 : 3);
    bank.replaceChildren(...shuffle([...needed, ...new Set(spare)]).map((letter) => {
      const tile = h('button', { type: 'button', class: 'tile letter', data: { silent: '' }, onclick: () => place(tile, letter) }, letter);
      tile.letter = letter;
      return tile;
    }));
    // Uzun sözcüklerin ilk harfi verilir.
    if (needed.length > 6) put([...bank.children].find((tile) => tile.letter === needed[0]), nextSlot());
    locked = false;
  }

  function put(tile, slot) {
    slot.filled = true;
    slot.node.textContent = slot.letter;
    slot.node.classList.add('filled');
    tile.disabled = true;
  }

  async function place(tile, letter) {
    if (locked || tile.disabled || hud.paused()) return;
    const slot = nextSlot();
    if (slot.letter !== letter) {
      tile.classList.remove('bad');
      void tile.offsetWidth;
      tile.classList.add('bad');
      hud.miss(tile);
      return;
    }
    put(tile, slot);
    const left = nextSlot();
    if (left) { sfx('catch', slots.filter(({ filled }) => filled).length); return; }
    locked = true;
    line.classList.add('solved');
    hud.hit(line);
    burst(line, 'spark', 22, 360);
    hud.progress((at + 1) / puzzles.length);
    await wait(1150);
    if (stopped) return;
    if (at + 1 < puzzles.length) show(); else hud.won();
  }

  return {
    node: h('div', { class: 'decoder' }, hint, line, bank),
    start: () => { sfx('go'); show(); },
    stop() { stopped = true; locked = true; },
    key(event) {
      if ([...event.key].length !== 1) return;
      const letter = upper(event.key);
      const tiles = [...bank.children].filter((tile) => !tile.disabled);
      const tile = tiles.find((one) => one.letter === letter);
      if (tile) place(tile, letter);
    },
  };
}
