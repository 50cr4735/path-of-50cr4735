// Filmi kilitli alanda çizer: önce çizmeden yürüyüp süreyi, sesleri ve bölümleri bildirir, sonra kareleri yollar.
import { H, W, unit } from '../video/look.js';
import { FPS } from './flow.js';
import { run } from './inspect.js';
import { Stage, silent } from './stage.js';

/** Yolda olabilecek kare sayısı; kaydedici aldıkça yenisi çizilir. */
const AHEAD = 4;

export async function render(make, { clips, density, portrait, port, send }) {
  const voice = (text, i) => (clips[i]?.text === text ? clips[i] : silent(text));
  const depth = [], plan = run(make().film, { voice }, ({ camera }) => depth.push(unit((camera.zoom - 1.6) / 6)));
  const seconds = plan.time + 0.5, marks = { at: plan.chapters.map(({ at }) => at), end: seconds };
  let credit = AHEAD, wake = null, every = 1, scored;
  const mouth = new Promise((resolve) => { scored = resolve; });
  port.onmessage = ({ data }) => {
    if (data.type === 'score') scored(data.mouth);
    else {
      credit += 1;
      every = data.every ?? every;
      wake?.();
    }
  };
  send({ type: 'plan', width: W * density, height: H * density, seconds, sounds: plan.sounds, lines: plan.lines.map(({ start }) => ({ start })), chapters: plan.chapters, depth: Float32Array.from(depth) });

  const canvas = new OffscreenCanvas(W * density, H * density), ctx = canvas.getContext('2d', { alpha: false });
  let lost = false;
  canvas.addEventListener('contextlost', () => { lost = true; });
  const stage = new Stage({ density, portrait, voice, seconds, marks, mouth: await mouth }).play(make().film), frames = Math.round(seconds * FPS);
  for (let n = 0; n < frames; n++) {
    stage.step();
    if (n % every) continue;
    stage.draw(ctx);
    if (lost || ctx.isContextLost()) throw new Error('ekran karti sifirlandi');
    const image = canvas.transferToImageBitmap();
    while (credit <= 0) await new Promise((resolve) => { wake = resolve; });
    credit -= 1;
    send({ type: 'frame', n, every, image }, [image]);
  }
  send({ type: 'end' });
}
