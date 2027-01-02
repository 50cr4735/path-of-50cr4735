// Ortak durum ve ekranlar arası geçiş.
import { $, wait } from './dom.js';
import { call } from './api.js';
import { setLanguage } from './i18n.js';
import { setVolumes } from './audio.js';
import { backdrop } from './backdrop.js';

/** Açılışta Rust'tan gelen durum: profile, settings, providers, journeys, streak… */
export const app = {};

export const calm = () => document.documentElement.classList.contains('calm');

export async function loadBoot() {
  Object.assign(app, await call('boot', { locale: navigator.language }));
  await applySettings(app.settings);
}

/** Ayarların arayüze yansıyan kısmı: dil, ses düzeyi, hareket. */
async function applySettings(settings) {
  app.settings = settings;
  // Ekran kartı pencere açılırken seçilir: uygulama hangi grafik ayarıyla açılmıştı?
  app.opened ??= settings.graphics;
  await setLanguage(settings.language);
  setVolumes({ sfx: settings.sfx_volume, music: settings.music_volume });
  document.documentElement.classList.toggle('calm', settings.reduced_motion);
  backdrop.calm = settings.reduced_motion;
}

export async function saveSettings(changes) {
  await applySettings(await call('save_settings', { settings: { ...app.settings, ...changes } }));
}

/** Puan kazandıran komutlar: sonuçtaki seri bütün ekranlarda güncel kalır. */
export async function earn(command, args) {
  const result = await call(command, args);
  const reward = 'reward' in result ? result.reward : result;
  if (reward) app.streak = reward.streak;
  return result;
}

// Ekran değişince son dokunulan yerden bir ışık dalgası yayılır.
const touch = { x: 0.5, y: 0.5 };
addEventListener('pointerdown', ({ clientX, clientY }) => Object.assign(touch, { x: clientX / innerWidth, y: clientY / innerHeight }), { passive: true });

const makers = {};
let current = null;
let turn = 0;

/** `make(params)` → { node, scene, enter?(), leave?(), keep?() }; veri yüklüyorsa async olabilir. */
export const register = (name, make) => { makers[name] = make; };

/** Açık ekranın adı ve parametreleri. */
export const screen = () => current ?? {};

export async function go(name, params = {}) {
  const mine = (turn += 1);
  const next = await makers[name](params);
  // Beklerken başka bir ekrana geçildiyse bu ekran hiç gösterilmez.
  if (mine !== turn) return next?.leave?.();
  const old = current;
  current = { ...next, name, params };
  if (old) {
    old.leave?.();
    old.node.inert = true;
    old.node.classList.add('leaving');
    if (!calm()) await wait(240);
    old.node.remove();
    if (mine !== turn) return;
  }
  next.node.classList.add('screen', `screen-${name}`);
  $('#screen').replaceChildren(next.node);
  if (next.scene) backdrop.to(next.scene, !old || calm());
  if (old) backdrop.pulse(touch.x, touch.y);
  next.enter?.();
  document.dispatchEvent(new Event('screen'));
}

/** Dil değişince açık ekran yeni dille yeniden kurulur. */
export const refresh = () => go(current.name, current.keep?.() ?? current.params);
