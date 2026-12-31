// Sokrates'in ekrandaki hali: nefes alır, göz kırpar, imleci izler ve konuşur.
import { h, clamp, wait } from './dom.js';
import { drawSocrates } from './mascot.js';
import { sfx } from './audio.js';

const pointer = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointermove', (event) => { pointer.x = event.clientX; pointer.y = event.clientY; }, { passive: true });

// Tuval iki yana taşar; uzanan kol kesilmez ama yerleşim değişmez.
const SPREAD = 1.5;

export class Companion {
  /** `size`: kapladığı alanın kenarı (CSS pikseli). `above`: balon yanında değil üstünde. */
  constructor(size = 260, { flip = false, above = false } = {}) {
    this.size = size;
    this.canvas = h('canvas', {
      class: 'socrates', 'aria-hidden': 'true', width: size * 2 * SPREAD, height: size * 2,
      style: { width: `${size * SPREAD}px`, height: `${size}px`, 'margin-inline': `${(-size * (SPREAD - 1)) / 2}px` },
    });
    this.text = h('span');
    this.bubble = h('div', { class: 'bubble', role: 'status', hidden: true }, this.text);
    this.node = h('div', { class: `companion${flip ? ' flip' : ''}${above ? ' above' : ''}` }, this.bubble, this.canvas);
    this.state = { flip, pose: 'rest', from: 'rest', blend: 1, smile: 0.45, brow: 0, laurel: 0, mouth: 0, blink: 0, lookX: 0, lookY: 0 };
    this.goal = { smile: 0.45, brow: 0, laurel: 0 };
    this.nextBlink = 1.5;
    this.talking = false;
    this.frame = (time) => {
      if (!this.canvas.isConnected && this.started) return;
      this.started ||= this.canvas.isConnected;
      requestAnimationFrame(this.frame);
      this.draw(time / 1000);
    };
    requestAnimationFrame(this.frame);
  }

  pose(name, mood = {}) {
    if (name !== this.state.pose) Object.assign(this.state, { from: this.state.pose, pose: name, blend: 0 });
    Object.assign(this.goal, { smile: 0.45, brow: 0, laurel: 0 }, mood);
  }

  draw(time) {
    const state = this.state;
    const dt = Math.min(0.05, time - (this.time ?? time));
    this.time = time;
    state.blend = Math.min(1, state.blend + dt * 3.6);
    for (const key of ['smile', 'brow', 'laurel']) state[key] += (this.goal[key] - state[key]) * Math.min(1, dt * 7);
    const phase = time - this.nextBlink;
    state.blink = phase > 0 && phase < 0.16 ? Math.sin((phase / 0.16) * Math.PI) : 0;
    if (phase > 0.16) this.nextBlink = time + 1.6 + Math.random() * 3.6;
    const target = this.talking ? 0.35 + 0.65 * Math.abs(Math.sin(time * 9.5) * Math.sin(time * 5.3)) : 0;
    state.mouth += (target - state.mouth) * Math.min(1, dt * 18);

    const box = this.canvas.getBoundingClientRect();
    const dx = (pointer.x - box.left - box.width / 2) / 320;
    const dy = (pointer.y - box.top - box.height * 0.35) / 260;
    state.lookX += (clamp(dx, -1, 1) * (state.flip ? -1 : 1) - state.lookX) * Math.min(1, dt * 6);
    state.lookY += (clamp(dy, -1, 1) - state.lookY) * Math.min(1, dt * 6);

    const ctx = this.canvas.getContext('2d');
    const ease = state.blend < 1 ? 1 - (1 - state.blend) ** 3 : 1;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    drawSocrates(ctx, { ...state, blend: ease, x: this.size * SPREAD, y: this.size * 2 - 4, scale: (this.size * 2) / 262, time });
  }

  /** Metni harf harf söyler. Yeni bir söz öncekini keser; `stay` ms sonra balon kapanır. */
  async say(text, { pose = 'open', mood, stay } = {}) {
    const turn = (this.turn = (this.turn ?? 0) + 1);
    this.pose(pose, mood);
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
    if (pose === 'open' || pose === 'point') {
      await wait(900);
      if (turn === this.turn) this.pose('rest', mood);
    }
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
