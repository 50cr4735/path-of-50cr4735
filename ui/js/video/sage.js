// 50cr4735'in filmdeki oyunculuğu: sese göre konuşur, anlatılan öğeye dönüp onu göz
// ışığıyla ekrana yansıtır, sahneler arasında bir yerden ötekine ışınlanır.
import { FACE, HERO, MOODS } from '../portrait.js';
import { ease, lerp, unit } from './look.js';
import { FPS } from './timeline.js';

/** Anlatırken köşede, açılışta ve kapanışta sahnenin ortasında büyük durur. */
const CORNER = { x: 2, y: 278, size: 344 }, STAGE = { x: 700, y: 28, size: 590 };
const placeOf = (entry) => (entry.kind === 'title' || entry.kind === 'ending' ? STAGE : CORNER);

/** Gözlerin portredeki yeri. */
const EYES = [[428, 394], [596, 394]];

const POSES = {
  rest: {},
  talk: { browIn: 12, browOut: 5, lookX: 0.22 },
  ask: MOODS.think,
  point: { browIn: 13, browOut: 7, eyes: 1.9, lookX: 0.9 },
  proud: MOODS.proud,
};
const EASED = ['smile', 'squint', 'browIn', 'browOut', 'quirk', 'eyes', 'laurel', 'tilt', 'nod', 'lookX', 'lookY'];

/** Sahne boyunca duruşlar: { at, pose } */
export function acting({ kind, lead, cues, clip, length }) {
  const acts = [{ at: -9, pose: 'rest' }];
  if (kind === 'ending') return [...acts, { at: 0.2, pose: 'proud' }];
  acts.push({ at: 0.3, pose: kind === 'definition' || kind === 'example' ? 'ask' : 'talk' });
  // Öğeler arasında uzun boşluk varsa konuşurken duruşunu değiştirir.
  const talk = (from, to) => {
    for (let at = from + 1.5, k = 0; at < to - 1; at += 2.1, k += 1) acts.push({ at, pose: k % 2 ? 'talk' : 'rest' });
  };
  let last = 0.6;
  for (const cue of cues) {
    const at = lead + cue - 0.12;
    if (at - last > 0.5) {
      talk(last, at);
      acts.push({ at, pose: 'point' });
      last = at;
    }
  }
  talk(last, lead + clip.seconds);
  if (kind === 'recap') acts.push({ at: lead + clip.seconds - 0.6, pose: 'proud' });
  return acts.filter((act) => act.at < length).sort((a, b) => a.at - b.at);
}

export class Sage {
  /** `mouth`: kare başına ses düzeyi (0..1). */
  constructor(portrait, mouth) {
    this.portrait = portrait;
    this.mouth = mouth;
    this.voiced = mouth.some((value) => value > 0);
  }

  /** O karedeki ses; `reach` kare geniş bir ortalama. */
  level(time, entry, reach) {
    const frame = Math.round(time * FPS), t = time - entry.start - entry.lead;
    if (!this.voiced) return t > 0 && t < entry.clip.seconds ? 0.2 + 0.6 * Math.abs(Math.sin(time * 8.3) * Math.sin(time * 4.7)) : 0;
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += this.mouth[frame + k] ?? 0;
    return sum / (2 * reach + 1);
  }

  /** Karedeki yeri ve ne kadarının göründüğü; geçişte eski yerinde dağılıp yenisinde toplanır. */
  stand(time, before, entry, turn) {
    const place = placeOf(entry);
    if (!before) return { place, appear: ease((time - 0.15) / 1.5) };
    const old = placeOf(before);
    if (old === place) return { place, appear: 1 };
    return turn < 0.5 ? { place: old, appear: 1 - turn * 2.2 } : { place, appear: turn * 2 - 1 };
  }

  light({ place: { x, y, size }, appear }) {
    return { x: x + size / 2, y: y + size * 0.5, r: size * 0.86, power: 0.85 * appear };
  }

  /** `target`: anlatılan öğenin yeri { x, top, bottom } ya da boş. */
  draw(ctx, time, entry, { place, appear }, target) {
    const t = time - entry.start;
    const now = Math.max(0, entry.acts.findLastIndex((act) => act.at <= t));
    const act = entry.acts[now], past = entry.acts[now - 1] ?? act, blend = ease((t - act.at) / 0.4);
    const face = { ...FACE, aura: 1, appear, time };
    for (const key of EASED) face[key] = lerp({ ...FACE, ...POSES[past.pose] }[key], { ...FACE, ...POSES[act.pose] }[key], blend);
    const pointing = (act.pose === 'point' ? blend : 0) + (past.pose === 'point' && act !== past ? 1 - blend : 0);
    const mouth = this.level(time, entry, 1);
    face.mouth = mouth * 0.9;
    face.voice = this.level(time, entry, 4);
    face.smile *= mouth > 0.25 ? 0.6 : 1;
    face.nod += this.level(time, entry, 6) * 5 * Math.sin(time * 2.3);
    face.tilt += Math.sin(time * 0.47) * 0.012 + Math.sin(time * 1.9) * 0.01 * face.voice + face.lookX * 0.03;
    face.lookX += Math.sin(time * 0.6) * 0.1;
    face.lookY += Math.sin(time * 0.83) * 0.08;
    const eye = { x: place.x + ((512 - HERO.x) / HERO.w) * place.size, y: place.y + ((394 - HERO.y) / HERO.h) * place.size };
    if (target) face.lookY += pointing * Math.max(-1, Math.min(1, ((target.top + target.bottom) / 2 - eye.y) / 230));
    face.glitch = appear < 1 ? 0.55 * Math.sin(Math.PI * unit(appear)) : 0;
    // Göz kırpmaları düzensizdir ama her çizimde aynı anda olur.
    const beat = time / 3.3, phase = (beat - Math.floor(beat)) * 3.3 - 0.4 - ((Math.floor(beat) * 0.618) % 1) * 2.4;
    face.blink = phase > 0 && phase < 0.17 ? Math.sin((phase / 0.17) * Math.PI) : 0;
    if (appear > 0) this.portrait.draw(ctx, face, { x: place.x, y: place.y, w: place.size, h: place.size, view: HERO });
    this.pose = { place, face, since: act.pose === 'point' ? t - act.at : Infinity };
  }

  /** Öğe belirirken gözlerden ona uzanan ışık. */
  beam(ctx, target) {
    const { place, face, since } = this.pose;
    const power = unit(since / 0.14) * unit((1 - since) / 0.5);
    if (!target || power <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = power;
    for (const [ex, ey] of EYES) {
      const x = place.x + ((ex + face.lookX * 9 - HERO.x) / HERO.w) * place.size;
      const y = place.y + ((ey + face.lookY * 5 - HERO.y) / HERO.h) * place.size;
      const light = ctx.createLinearGradient(x, 0, target.x, 0);
      light.addColorStop(0, 'rgba(160, 252, 255, .62)');
      light.addColorStop(0.25, 'rgba(0, 226, 236, .2)');
      light.addColorStop(1, 'rgba(0, 226, 236, .07)');
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(x, y - 1.5);
      ctx.lineTo(target.x, target.top);
      ctx.lineTo(target.x, target.bottom);
      ctx.lineTo(x, y + 1.5);
      ctx.fill();
    }
    ctx.restore();
  }
}
