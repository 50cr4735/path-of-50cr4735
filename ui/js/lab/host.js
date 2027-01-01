// 50cr4735'in canlandırmalı derste oyunculuğu: konuşur, anlatılan parçaya bakar, yer değiştirir.
import { BUST, FACE, HERO, MOODS } from '../portrait.js';
import { lerp, unit } from '../video/look.js';
import { curves, tween } from './flow.js';
import { mood } from './mood.js';
import { porthole } from './setting.js';

/** Anlatırken sol altta, açılış ve kapanışta sağda büyük durur. */
const PLACES = { corner: { x: 8, y: 300, size: 322 }, front: { x: 700, y: 28, size: 590 } };

/** Uygulamanınkinden başka görünümlerde yuvarlak bir pencereden bakar. */
export const ROUND = { corner: { x: 148, y: 494, r: 112 }, front: { x: 995, y: 322, r: 232 } };

const POSES = {
  talk: { browIn: 12, browOut: 5, lookX: 0.3 },
  ask: MOODS.think,
  point: { browIn: 13, browOut: 7, eyes: 1.7, lookX: 0.9 },
  proud: MOODS.proud,
};
const EASED = ['smile', 'squint', 'browIn', 'browOut', 'quirk', 'eyes', 'laurel', 'tilt', 'nod', 'lookX', 'lookY'];

export class Host {
  constructor(portrait) {
    Object.assign(this, { portrait, place: PLACES.corner, appear: 0, pose: 'talk', told: false, mouth: 0, voice: 0 });
    /** Dersin baktırdığı yer; boşsa son beliren parçaya bakar. */
    this.target = null;
    this.eye = { node: null, left: 0 };
    this.face = { ...FACE, lookX: 0, lookY: 0 };
  }

  // ---- Ders kodunun kullandıkları ----

  /** 'corner': sol altta anlatır, 'front': sağda büyük durur, 'away': görünmez. */
  *go(where) {
    if (where !== 'away' && !PLACES[where]) throw new Error(`host.go: "${where}" is not one of corner, front, away`);
    this.told = true;
    if (this.appear > 0 && PLACES[where] !== this.place) yield* tween(this, { appear: 0 }, 0.5, curves.linear);
    if (where === 'away') return;
    this.place = PLACES[where];
    if (this.appear < 1) yield* tween(this, { appear: 1 }, 0.9, curves.linear);
  }

  /** Parçaya ya da { x, y } noktasına bakar; boş verilirse serbest kalır. */
  watch(target = null) { this.target = target; }

  // ---- Sahnenin kullandıkları ----

  /** Yeni beliren parçaya kısa bir süre bakar. */
  notice(node) { this.eye = { node, left: 1.8 }; }

  get cornered() { return this.place === PLACES.corner && this.appear > 0.4; }

  get fronted() { return this.place === PLACES.front && this.appear > 0.4; }

  light() {
    const { place: { x, y, size }, appear } = this;
    return { x: x + size / 2, y: y + size * 0.5, r: size * 0.86, power: 0.85 * appear };
  }

  step(dt, stage) {
    this.eye.left -= dt;
    const seen = this.target ?? (this.eye.left > 0 ? this.eye.node : null), { place } = this;
    const goal = { ...FACE, lookX: 0, lookY: 0, ...POSES[seen && this.pose === 'talk' ? 'point' : this.pose] ?? POSES.talk };
    const at = seen && stage.toScreen(seen);
    if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
      goal.lookX = Math.max(-1, Math.min(1, (at.x - place.x - place.size * 0.5) / 420));
      goal.lookY = Math.max(-1, Math.min(1, (at.y - place.y - place.size * 0.4) / 260));
    }
    const pull = 1 - Math.exp(-dt * 6), { talk } = stage;
    for (const key of EASED) this.face[key] += (goal[key] - this.face[key]) * pull;
    this.mouth += (talk - this.mouth) * (1 - Math.exp(-dt * 22));
    this.voice += (talk - this.voice) * (1 - Math.exp(-dt * 9));
  }

  draw(ctx, stage) {
    const { place, portrait, mouth, voice } = this, { time } = stage, appear = unit(this.appear);
    if (appear <= 0 || !portrait) return;
    const face = { ...this.face, aura: 1, appear, time, mouth: mouth * 0.9, voice };
    face.smile = lerp(face.smile, face.smile * 0.6, unit(mouth * 3));
    face.nod += voice * 5 * Math.sin(time * 2.3);
    face.tilt += Math.sin(time * 0.47) * 0.012 + Math.sin(time * 1.9) * 0.01 * voice + face.lookX * 0.03;
    face.lookX += Math.sin(time * 0.6) * 0.08;
    face.lookY += Math.sin(time * 0.83) * 0.06;
    face.glitch = appear < 1 ? 0.55 * Math.sin(Math.PI * appear) : 0;
    // Göz kırpmaları düzensizdir ama her çizimde aynı anda olur.
    const beat = time / 3.3, phase = (beat - Math.floor(beat)) * 3.3 - 0.4 - ((Math.floor(beat) * 0.618) % 1) * 2.4;
    face.blink = phase > 0 && phase < 0.17 ? Math.sin((phase / 0.17) * Math.PI) : 0;
    if (!mood.neon) {
      const { x, y, r } = ROUND[place === PLACES.front ? 'front' : 'corner'], k = 0.8 + 0.2 * curves.out(appear), size = r * k * 2;
      ctx.save();
      ctx.globalAlpha = appear;
      porthole(ctx, x, y, r * k, () => portrait.draw(ctx, { ...face, appear: 1, glitch: 0 }, { x: x - size / 2, y: y - size * 0.48, w: size, h: size * (BUST.h / BUST.w), view: BUST, density: stage.density }));
      ctx.restore();
      return;
    }
    portrait.draw(ctx, face, { x: place.x, y: place.y, w: place.size, h: place.size, view: HERO, density: stage.density });
  }
}
