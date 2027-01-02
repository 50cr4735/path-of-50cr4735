// Kilitli alandaki işçi: programı dener, filmi çizer, oyunu yürütür. Dışarıyla yalnızca verilen kanaldan konuşur.
import { portraitOf } from '../portrait.js';
import { randomFrom } from '../random.js';
import { speak } from './draw.js';
import { choose } from './grade.js';
import { checkFilm, checkGame } from './inspect.js';
import * as kit from './kit.js';
import { play } from './play.js';
import { render } from './render.js';
import { undress } from './theme.js';

/** Betiğin son satırı çağırır. `build(takımlar)`: programı çalıştırıp { film, game } verir; program `first`. satırdan başlar. */
export function serve(build, first, count) {
  self.onmessage = async ({ data: order, ports: [port] }) => {
    self.onmessage = null;
    /** Program her kuruluşunda aynı başlangıçtan ve aynı rastgele sayılarla yürür. */
    const make = (change = (same) => same) => {
      Math.random = randomFrom(4735);
      undress();
      return build(change(kit));
    };
    // Denemede ayrıntı gerekmez; provanın çabuk bitmesi önemlidir.
    choose(order.mode === 'check' ? 'simple' : order.graphics);
    try {
      const face = new FontFace('Libertinus Serif', order.face, { weight: '600' });
      self.fonts.add(await face.load());
      speak(order.lang);
      const portrait = portraitOf(order.images), send = (message, transfer = []) => port.postMessage(message, transfer);
      if (order.mode === 'check') {
        const report = await (order.kind === 'game' ? checkGame : checkFilm)(make, { portrait, first, count, length: order.length, joined: order.joined, beat: () => send({ type: 'alive' }) });
        send({ type: 'report', report }, report.sheets ?? []);
      } else await (order.mode === 'game' ? play : render)(make, { ...order, portrait, port, send });
    } catch (error) {
      port.postMessage({ type: 'failed', message: String(error?.stack ?? error) });
    }
  };
}
