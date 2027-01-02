// Konuya özel oyun: sahneyi yapay zekânın yazdığı program çizer, denetimler ve puanlama uygulamanındır.
// Program kilitli alanda çalışır (bkz. lab/lab.js); buraya yalnızca resim, yazı ve sayı gelir.
import { h, icon, rich } from '../dom.js';
import { t } from '../i18n.js';
import { app, calm } from '../app.js';
import { button, choices } from '../ui.js';
import { clip, sfx } from '../audio.js';
import { open } from '../lab/lab.js';
import { RATE, single } from '../lab/score.js';
import { STRIP, W } from '../video/look.js';

/** Sahne bu kadar süre yanıt vermezse oyun bozulmuş sayılır. */
const SILENCE = 6000;
/** İlk karede yüzeyler ve gölgelendiriciler hazırlanır; yavaş ekran kartında uzun sürer. */
const WARMING = 30_000;

export const playable = ({ lab }) => Boolean(lab?.code);

// Her denetim: { node, keys: sayı tuşlarıyla seçilenler, lacks(): eksikse gösterilecek düğüm }.
// `value`: ilk değer, `tell(değer)`: oyuncu değiştirince.
const CONTROLS = {
  slider({ label, min, max, step, unit }, value, tell, lang) {
    const digits = Math.min(4, (String(step).split('.')[1] ?? '').length), number = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const shown = h('output'), input = h('input', { type: 'range', min, max, step, oninput: () => show(true) });
    const show = (moved) => {
      const at = Number(Number(input.value).toFixed(digits));
      shown.textContent = `${number.format(at)}${unit ? ` ${unit}` : ''}`;
      input.setAttribute('aria-valuetext', shown.textContent);
      if (moved) { sfx('type'); tell(at); }
    };
    input.value = value;
    show(false);
    return { node: h('label', { class: 'dial' }, h('span', null, rich(label)), shown, input) };
  },
  choice({ label, items }, value, tell) {
    const node = choices(items.map((item) => [item, ...rich(item)]), value, tell, { label });
    return { node: h('div', { class: 'pick' }, h('span', null, rich(label)), node), keys: [...node.children], lacks: () => !node.querySelector('[aria-checked=true]') && node };
  },
  toggle({ label }, value, tell) {
    const input = h('input', { type: 'checkbox', checked: value, onchange: () => tell(input.checked) });
    return { node: h('label', { class: 'switch flip' }, input, h('span', null, rich(label))) };
  },
  /** Öğeler hep sıradadır: birine, sonra gideceği yere dokunulur; ok tuşları da taşır. */
  order({ label, items }, value, tell) {
    const list = h('ol', { class: 'line-up', 'aria-label': label });
    let active = null, now = [...value];
    const tiles = new Map(items.map((item) => [item, h('button', {
      type: 'button', class: 'tile', onclick: () => {
        if (active === null || active === item) active = active === item ? null : item;
        else { move(active, now.indexOf(item)); active = null; }
        paint();
      },
      onkeydown: (event) => {
        const way = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!way) return;
        event.preventDefault();
        move(item, now.indexOf(item) + way);
        paint();
        tiles.get(item).focus();
      },
    }, rich(item))]));
    function move(item, to) {
      if (to < 0 || to >= now.length) return;
      now = now.filter((one) => one !== item);
      now.splice(to, 0, item);
      sfx('core');
      tell([...now]);
    }
    const paint = () => {
      list.replaceChildren(...now.map((item) => h('li', null, tiles.get(item))));
      for (const [item, tile] of tiles) tile.classList.toggle('active', item === active);
    };
    paint();
    return { node: h('div', { class: 'pick wide' }, h('span', null, rich(label), h('small', null, t('game.lab.order'))), list) };
  },
  /** Sıradaki öğeye bir yuva seçilir; öğeye dokununca yeniden seçilebilir. */
  match({ label, items, slots }, value, tell) {
    const now = { ...value };
    let active = items[0];
    const lefts = new Map(items.map((item) => [item, h('button', { type: 'button', class: 'tile', onclick: () => { active = item; paint(); } }, h('span', null, rich(item)), h('i'))]));
    const rights = slots.map((slot) => h('button', {
      type: 'button', class: 'choice', onclick: () => {
        if (active === null) return;
        now[active] = slot;
        active = items.find((item) => !now[item]) ?? null;
        sfx('core');
        paint();
        tell({ ...now });
      },
    }, rich(slot)));
    const paint = () => {
      for (const [item, tile] of lefts) {
        tile.classList.toggle('active', item === active);
        tile.classList.toggle('filled', Boolean(now[item]));
        tile.lastChild.replaceChildren(...(now[item] ? rich(now[item]) : ['?']));
      }
      for (const right of rights) right.disabled = active === null;
    };
    paint();
    return {
      node: h('div', { class: 'pick wide' }, h('span', null, rich(label), h('small', null, t('game.lab.match'))), h('div', { class: 'pairs' }, [...lefts.values()]), h('div', { class: 'choices' }, rights)),
      keys: rights, lacks: () => items.some((item) => !now[item]) && lefts.get(items.find((item) => !now[item])),
    };
  },
};

/** `fail(hata)`: program çalışmadı, başka oyuna geçilsin. */
export function play({ lab }, hud, { lang, fail }) {
  const goal = h('p', { class: 'rule' }), note = h('p', { class: 'lab-note', role: 'status' }), desk = h('div', { class: 'lab-desk' });
  const canvas = h('canvas', { width: W, height: STRIP, 'aria-hidden': 'true' }), places = h('div', { class: 'lab-places' }), warming = h('p', { class: 'lab-warming muted' }, t('game.lab.warming'));
  const view = h('div', { class: 'lab-view', style: { '--shape': W / STRIP } }, canvas, places, warming), screen = canvas.getContext('bitmaprenderer');
  const main = button(t('game.lab.try'), { kind: 'primary big', silent: true, onclick: () => press() });
  const channel = new MessageChannel(), port = channel.port1, density = Math.min(1.25, Math.max(0.75, (innerWidth * 0.72 * devicePixelRatio) / W));
  let cell = null, rounds = null, started = false, stopped = false, at = -1, values = {}, controls = [], spots = new Map(), phase = 'wait';
  let frame = 0, last = 0, debt = 0, asked = 0, busy = false, held = 0, warm = false;

  const give = (message) => { if (!stopped) port.postMessage(message); };
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    clearTimeout(held);
    port.close();
    cell?.close();
  };
  const broke = (error) => { if (!stopped) { stop(); fail(error); } };

  // ---- Sahne: kare geldikçe yenisi istenir; yavaş bilgisayarda oyun yavaşlamaz, kare atlar ----
  function beat(now) {
    frame = requestAnimationFrame(beat);
    if (asked) {
      if (now - asked > (warm ? SILENCE : WARMING)) broke(new Error('oyun programi yanit vermiyor'));
      return;
    }
    debt += Math.min(100, now - last) * 0.06;
    last = now;
    const steps = hud.paused() ? 0 : Math.floor(debt + 0.25);
    if (!steps) return;
    debt = Math.max(-1, debt - steps);
    asked = now;
    give({ type: 'tick', steps });
  }

  const hear = {
    game(data) {
      rounds = data.rounds;
      // Oyuncu kuralı okurken sahne hazırlanır; ilk kare bu yüzden hemen istenir.
      if (!asked) { asked = performance.now(); give({ type: 'tick', steps: 1 }); }
      if (started) begin();
    },
    frame({ image, places: found, sounds, busy: acting }) {
      asked = 0;
      if (!warm) { warm = true; warming.remove(); }
      if (canvas.width !== image.width) Object.assign(canvas, { width: image.width, height: image.height });
      screen.transferFromImageBitmap(image);
      for (const { name, power, pitch } of sounds) clip(`lab/${name}/${pitch ?? ''}`, () => ({ rate: RATE, sides: single(name, pitch) }), power);
      for (const [name, node] of spots) {
        const [x, y, r] = found[name] ?? [0, 0, 0];
        node.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${r * 200}%`;
      }
      busy = acting;
      if (phase === 'shown' && !busy) unlock();
    },
    round(data) {
      values = data.values;
      controls = rounds[at].controls.filter(({ kind }) => kind !== 'spot').map((control) => CONTROLS[control.kind](control, values[control.name], (value) => set(control.name, value), lang));
      desk.replaceChildren(...controls.map(({ node }) => node));
      spots = new Map(rounds[at].controls.filter(({ kind }) => kind === 'spot').flatMap(({ name, items }) => items.map((item) => [item, h('button', { type: 'button', 'aria-label': item, data: { silent: '' }, onclick: () => touch(name, item) })])));
      places.replaceChildren(...spots.values());
      // Yalnızca sahneye dokunulan turda düğmeye gerek kalmaz.
      main.hidden = !controls.length;
      phase = 'play';
    },
    judged({ ok, full }) {
      if (!full) { phase = 'play'; return lacking(); }
      if (ok) {
        phase = 'done';
        hud.hit(view);
        hud.progress((at + 1) / rounds.length);
        say('good', rounds[at].why);
        main.hidden = false;
        main.lastChild.textContent = t('common.next');
        main.focus({ preventScroll: true });
      } else {
        phase = 'shown';
        say('bad', rounds[at].hint);
        hud.miss(view);
        // Yanlışın sonucu sahnede oynarken denetimler bekler.
        held = setTimeout(unlock, 6000);
      }
      return undefined;
    },
    failed: ({ message }) => broke(new Error(message)),
  };

  const say = (kind, text) => {
    note.className = `lab-note ${kind}`;
    note.replaceChildren(icon(kind === 'good' ? 'check' : 'retry', 22), h('span', null, rich(text)));
  };
  const lock = (on) => { desk.inert = on; places.inert = on; };
  const unlock = () => { clearTimeout(held); if (phase !== 'shown') return; phase = 'play'; lock(false); };
  const set = (name, value) => { values = { ...values, [name]: value }; give({ type: 'set', values }); };

  function begin() {
    at += 1;
    phase = 'wait';
    goal.replaceChildren(...rich(rounds[at].goal));
    const touches = rounds[at].controls.some(({ kind }) => kind === 'spot');
    note.className = 'lab-note';
    note.textContent = t(touches ? 'game.lab.spot' : 'game.lab.step', { n: at + 1, total: rounds.length });
    main.lastChild.textContent = t('game.lab.try');
    lock(false);
    give({ type: 'round', n: at });
  }

  function lacking() {
    lock(false);
    const missing = controls.map(({ lacks }) => lacks?.()).find(Boolean) ?? view;
    missing.classList.remove('jolted');
    void missing.offsetWidth;
    missing.classList.add('jolted');
    note.className = 'lab-note';
    note.textContent = t('game.lab.missing');
  }

  function touch(name, item) {
    if (phase !== 'play' || hud.paused()) return;
    set(name, item);
    for (const [other, node] of spots) node.classList.toggle('chosen', other === item);
    // Başka denetim yoksa dokunmak denemektir.
    if (controls.length) sfx('core'); else attempt();
  }

  function attempt() {
    phase = 'judge';
    lock(true);
    give({ type: 'try' });
  }

  function press() {
    if (hud.paused()) return;
    if (phase === 'play') { sfx('tap'); attempt(); } else if (phase === 'done') {
      if (at + 1 === rounds.length) hud.won(); else { sfx('page'); begin(); }
    }
  }

  port.onmessage = ({ data }) => { if (!stopped) hear[data?.type]?.(data); };
  open(lab.code, { mode: 'game', lang, density, calm: calm(), graphics: app.settings.graphics }, channel.port2).then((made) => {
    cell = made;
    cell.broken.catch(broke);
    if (stopped) cell.close();
  }, broke);

  return {
    node: h('div', { class: 'lab' }, goal, h('div', { class: 'lab-frame' }, view), note, h('div', { class: 'lab-foot' }, desk, main)),
    start() {
      started = true;
      last = performance.now();
      frame = requestAnimationFrame(beat);
      if (rounds) begin();
    },
    stop,
    recap: () => (rounds ?? []).map(({ goal: text, why }) => [text, why]),
    key(event) {
      if (event.key === 'Enter' && !event.target.closest?.('button')) press();
      const key = controls.flatMap(({ keys = [] }) => keys)[Number(event.key) - 1];
      if (key && phase === 'play' && !desk.inert) key.click();
    },
  };
}
