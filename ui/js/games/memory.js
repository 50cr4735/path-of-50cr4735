// Bellek matrisi: terimler ve anlamları önce kısa süre görünür, sonra kapanır;
// birbirini tutan iki kart bulununca açık kalır.
import { h, icon, rich, wait } from '../dom.js';
import { t } from '../i18n.js';
import { sfx } from '../audio.js';
import { shuffle } from './shuffle.js';

export const playable = ({ pairs }) => pairs.length >= 4;

export function play({ pairs }, hud, { pace = 1 } = {}) {
  const cards = shuffle(pairs.flatMap(({ term, meaning }, id) => [{ id, text: term, term: true }, { id, text: meaning }]));
  const note = h('p', { class: 'rule' }, t('game.memorise'));
  const scan = h('i', { class: 'scan-line' });
  let open = [], found = 0, moves = 0, locked = true, stopped = false;

  cards.forEach((card, i) => {
    card.node = h('button', { type: 'button', class: `card${card.term ? ' term' : ''}`, data: { silent: '' }, onclick: () => turn(card) },
      h('span', { class: 'card-in' },
        h('span', { class: 'card-back' }, icon('core', 34)),
        h('span', { class: 'card-face' }, h('span', null, rich(card.text)))));
    label(card, i);
  });
  function label(card, i = cards.indexOf(card)) {
    const shown = card.node.classList.contains('open');
    card.node.setAttribute('aria-label', shown ? card.text : t('game.card', { n: i + 1 }));
  }
  const show = (card, on) => { card.node.classList.toggle('open', on); label(card); };

  async function turn(card) {
    if (locked || card.node.classList.contains('open') || hud.paused()) return;
    show(card, true);
    sfx('flip');
    open.push(card);
    if (open.length < 2) return;
    const [first, second] = open;
    open = [];
    moves += 1;
    hud.moves(moves);
    if (first.id === second.id) {
      found += 1;
      for (const { node } of [first, second]) node.classList.add('matched');
      hud.hit(second.node);
      hud.progress(found / pairs.length);
      if (found === pairs.length) { await wait(700); if (!stopped) hud.won(moves <= pairs.length + 2 ? 3 : moves <= pairs.length * 2 ? 2 : 1); }
      return;
    }
    locked = true;
    hud.slip();
    for (const { node } of [first, second]) node.classList.add('apart');
    await wait(1250);
    for (const other of [first, second]) { other.node.classList.remove('apart'); show(other, false); }
    locked = false;
  }

  return {
    node: h('div', { class: 'memory' }, note, h('div', { class: 'cards', style: { '--columns': cards.length > 8 ? 4 : Math.ceil(cards.length / 2) } }, cards.map(({ node }) => node), scan)),
    async start() {
      for (const card of cards) show(card, true);
      sfx('go');
      const time = (2200 + cards.length * 420) * pace;
      scan.style.setProperty('--time', `${time}ms`);
      scan.classList.add('run');
      await wait(time);
      if (stopped) return;
      scan.classList.remove('run');
      note.textContent = t('game.find');
      sfx('flip');
      for (const card of cards) show(card, false);
      locked = false;
    },
    stop() { stopped = true; locked = true; },
    key() {},
  };
}
