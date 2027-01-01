// 50cr4735'in ekrandaki hali: nefes alır, göz kırpar, imleci izler, konuşur ve tepki verir.
import { h, clamp, wait } from './dom.js';
import { BUST, FACE, HERO, MOODS, loadPortrait } from './portrait.js';
import { sfx } from './audio.js';
import { rest } from './pace.js';

const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointermove', (event) => { pointer.x = event.clientX; pointer.y = event.clientY; }, { passive: true });

const EASED = ['smile', 'squint', 'browIn', 'browOut', 'quirk', 'eyes', 'laurel', 'tint', 'tilt', 'nod'];

export class Companion {
  /** `size`: yükseklik (CSS pikseli). `above`: balon yanında değil üstünde. `aura`: halkalar ve ses dalgası. */
  constructor(size = 260, { flip = false, above = false, aura = false } = {}) {
    this.view = aura ? HERO : BUST;
    this.high = size;
    this.wide = (size * this.view.w) / this.view.h;
    this.density = Math.min(2, Math.max(1, devicePixelRatio));
    this.canvas = h('canvas', {
      'aria-hidden': 'true', width: Math.round(this.wide * this.density), height: Math.round(this.high * this.density),
      style: { width: `${this.wide}px`, height: `${this.high}px` },
    });
    // Ekran kartı sıfırlanınca boşalan tuval, yüz kıpırdamasa da yeniden çizilir.
    this.canvas.addEventListener('contextrestored', () => { this.dirty = true; });
    this.text = h('span');
    this.bubble = h('div', { class: 'bubble', role: 'status', hidden: true }, this.text);
    this.node = h('div', { class: `companion${flip ? ' flip' : ''}${above ? ' above' : ''}` },
      !aura && h('i', { class: 'base' }), this.bubble, this.canvas);
    this.state = { ...FACE, aura: aura ? 1 : 0, appear: 0 };
    this.goal = { ...FACE };
    this.name = 'calm';
    this.nextBlink = 1.8;
    this.talking = false;
    loadPortrait().then((portrait) => { this.portrait = portrait; }, (error) => console.error(error));
    this.frame = (time) => {
      if (!this.canvas.isConnected && this.started) return;
      this.started ||= this.canvas.isConnected;
      requestAnimationFrame(this.frame);
      if (this.portrait && this.started && !(time - this.time * 1000 < rest(true))) this.draw(time / 1000);
    };
    requestAnimationFrame(this.frame);
  }

  mood(name = 'calm') {
    this.name = name;
    this.goal = { ...FACE, ...MOODS[name] };
    this.dirty = true;
  }

  /** Anlık tepki: doğruda gözler parlar, yanlışta sinyal bozulup kızarır. */
  react(kind) {
    if (kind === 'good') this.state.eyes = 2.6;
    else Object.assign(this.state, { glitch: 1, tint: 1 });
    this.dirty = true;
  }

  draw(time) {
    const { state, goal } = this;
    const still = document.documentElement.classList.contains('calm');
    const dt = Math.min(0.05, time - (this.time ?? time));
    this.time = time;
    const ease = (speed) => 1 - Math.exp(-dt * speed);
    let change = 0;
    const move = (key, to, speed) => {
      const step = (to - state[key]) * (still ? 1 : ease(speed));
      state[key] += step;
      change += Math.abs(step);
    };
    for (const key of EASED) if (key !== 'tilt') move(key, goal[key], key === 'eyes' || key === 'tint' ? 4 : 7);
    state.glitch = still ? 0 : Math.max(0, state.glitch - dt * 2.4);
    state.appear = still ? 1 : Math.min(1, state.appear + dt * 1.25);

    const talk = this.talking ? 0.3 + 0.7 * Math.abs(Math.sin(time * 9.5) * Math.sin(time * 5.3 + 1)) : 0;
    move('mouth', still ? 0 : talk, 20);
    move('voice', this.talking ? 0.55 + 0.45 * Math.sin(time * 7) : 0, 9);

    if (still) {
      // Hareket istemeyen kullanıcı için yüz durur, yalnızca ifade değişince yeniden çizilir.
      Object.assign(state, { lookX: goal.lookX, lookY: goal.lookY, tilt: goal.tilt, blink: 0, time: 2 });
      if (this.drawn === this.portrait.gl && !this.dirty && change < 0.001) return;
    } else {
      const phase = time - this.nextBlink;
      state.blink = phase > 0 && phase < 0.17 ? Math.sin((phase / 0.17) * Math.PI) : 0;
      if (phase > 0.17) this.nextBlink = time + (Math.random() < 0.16 ? 0.14 : 1.7 + Math.random() * 3.8);
      const box = this.canvas.getBoundingClientRect();
      const dx = clamp((pointer.x - box.left - box.width / 2) / 420, -1, 1);
      const dy = clamp((pointer.y - box.top - box.height * 0.42) / 320, -1, 1);
      // Düşünürken imleci bırakıp yukarı bakar.
      const own = Math.abs(goal.lookX) + Math.abs(goal.lookY) > 0.2;
      move('lookX', (own ? goal.lookX : dx * 0.85) + Math.sin(time * 0.6) * 0.07, 4.5);
      move('lookY', (own ? goal.lookY : dy * 0.7) + Math.sin(time * 0.83) * 0.06, 4.5);
      move('tilt', goal.tilt + state.lookX * 0.022 + Math.sin(time * 0.47) * 0.008 + state.mouth * Math.sin(time * 3.1) * 0.012, 5);
      state.time = time;
    }
    this.dirty = false;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.portrait.draw(ctx, state, { x: 0, y: 0, w: this.canvas.width, h: this.canvas.height, view: this.view });
    // Portre toparlanınca bağlamı değişir, duran yüz bundan yeniden çizileceğini anlar.
    this.drawn = this.portrait.gl;
  }

  /** Metni harf harf söyler. Yeni bir söz öncekini keser; `stay` ms sonra balon kapanır. */
  async say(text, { mood = 'calm', stay } = {}) {
    const turn = (this.turn = (this.turn ?? 0) + 1);
    this.mood(mood);
    this.bubble.hidden = false;
    this.bubble.classList.remove('pop');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('pop');
    this.talking = true;
    const letters = [...text];
    // Ekran okuyucu metni harf harf değil, bütün olarak okusun.
    this.bubble.setAttribute('aria-label', text);
    if (document.documentElement.classList.contains('calm')) this.text.textContent = text;
    else {
      for (let i = 1; i <= letters.length; i += 2) {
        if (turn !== this.turn) return;
        this.text.textContent = letters.slice(0, i + 1).join('');
        if (i % 6 === 1) sfx('type');
        await wait(26);
      }
    }
    if (turn !== this.turn) return;
    this.talking = false;
    if (!stay) return;
    await wait(stay);
    if (turn === this.turn) this.hush();
  }

  hush() {
    this.turn = (this.turn ?? 0) + 1;
    this.talking = false;
    this.bubble.hidden = true;
  }
}
