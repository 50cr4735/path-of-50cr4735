// Yolculuğu ders dosyası olarak paylaşma: eksik dersleri sırayla hazırlar, hazır olanları dosyaya yazar.
import { h, icon } from './dom.js';
import { explain, fileSize, t } from './i18n.js';
import { button, busy, choices, dialog, report, toast } from './ui.js';
import { call, on } from './api.js';
import { sfx } from './audio.js';
import { asking, chatting, openChat } from './chat.js';
import { factory } from './video/factory.js';

/** Ders atölyesi: pencere kapansa da sıradaki dersleri hazırlamayı sürdürür. */
class Maker extends EventTarget {
  job = null;

  /** Yolculuğun süren ya da hatayla duran işi. */
  of(id) { return this.job?.id === id ? this.job : null; }

  get running() { return Boolean(this.job && !this.job.ended); }

  tell() { this.dispatchEvent(new Event('change')); }

  async start(id, stages) {
    if (this.running) return;
    const job = { id, todo: [...stages], stage: null, pieces: {}, error: null, stopped: false, ended: false };
    this.job = job;
    try {
      while (job.todo.length && !job.stopped && !job.error) {
        job.stage = job.todo.shift();
        job.error = await this.make(job);
      }
    } catch (error) { job.error = error; }
    job.ended = true;
    this.tell();
  }

  /** Bir dersi hazırlar; hazırlanamadıysa nedenini döner. */
  async make(job) {
    const ask = (prepare) => call('workshop', { id: job.id, stage: job.stage, prepare });
    let view = await ask(true);
    for (;;) {
      job.pieces = view.pieces;
      this.tell();
      const all = Object.values(view.pieces);
      if (all.every(({ state }) => state === 'ready')) {
        await factory.ensure(job.id, job.stage, view);
        return null;
      }
      const failed = all.find(({ state }) => state === 'failed');
      if (failed && !all.some(({ state }) => state === 'working')) return failed.error;
      await this.news(job);
      if (job.dropped) return null;
      view = await ask(false);
    }
  }

  /** Dersin bir parçası değişene kadar bekler; kaçan haber için arada bir yine bakılır. */
  news(job) {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); this.wake = null; resolve(); };
      const timer = setTimeout(done, 3000);
      this.wake = (event) => { if (event.journey === job.id && event.stage === job.stage) done(); };
    });
  }

  /** Sıradaki dersler bırakılır; başlanmış ders bitirilir. */
  stop() {
    if (!this.job) return;
    this.job.stopped = true;
    this.job.todo = [];
    this.tell();
  }

  /** Silinecek yolculuğun işi beklenmez. */
  drop(id) {
    const job = this.of(id);
    if (!job) return;
    this.stop();
    job.dropped = true;
    this.wake?.({ journey: id, stage: job.stage });
  }
}

export const maker = new Maker();
export const startMaker = () => on('stage', (event) => maker.wake?.(event));

export async function openShare(id) {
  let view;
  try { view = await call('share_overview', { id }); } catch (error) { report(error); return; }
  let light = false, timer;
  const stops = [];
  await dialog((close) => {
    const list = h('ul', { class: 'share-list' });
    const note = h('div', { class: 'stack' });
    const sizes = choices([['full', h('b', null, t('share.full')), h('small')], ['light', h('b', null, t('share.light')), h('small')]], 'full',
      (kind) => { light = kind === 'light'; done.hidden = true; }, { cls: 'share-sizes', label: t('share.size') });
    const make = button(t('share.make', { n: 1 }), { icon: 'build', onclick: () => { maker.start(id, missing()); draw(); } });
    const stop = button(t('share.stop'), { icon: 'pause', onclick: () => maker.stop() });
    const save = button(t('share.save'), { kind: 'primary big', icon: 'share', onclick: () => busy(save, write) });

    const missing = () => view.lessons.map(({ ready }, i) => (ready ? -1 : i)).filter((i) => i >= 0);

    /** Dersin satırda yazan durumu. */
    function state(i) {
      if (view.lessons[i].ready) return { cls: 'ready', text: t('share.ready'), mark: 'check' };
      const drawing = factory.state(id, i);
      if (drawing?.error) return { cls: 'failed', text: explain(drawing.error), action: button(t('common.retry'), { kind: 'ghost', icon: 'retry', onclick: () => factory.retry(id, i) }) };
      // Filmler tek tek çizilir.
      if (drawing && !drawing.progress) return { cls: 'queued', text: t('share.queued') };
      if (drawing) return { cls: 'working', text: t('piece.draw', { n: Math.floor(drawing.progress * 100) }) };
      const job = maker.of(id);
      if (job?.stage === i && job.error) return { cls: 'failed', text: explain(job.error) };
      if (job?.stage === i && !job.ended) {
        if (asking(id, i).length) return { cls: 'working', text: t('step.asking'), action: button(t('share.chat'), { kind: 'primary', icon: 'open', onclick: () => openChat(() => asking(id, i)) }) };
        return { cls: 'working', text: t('share.making') };
      }
      return job?.todo.includes(i) ? { cls: 'queued', text: t('share.queued') } : { cls: 'missing', text: t('share.missing') };
    }

    function draw() {
      const ready = view.lessons.filter((lesson) => lesson.ready).length, left = missing().filter((i) => !factory.state(id, i));
      const working = maker.running && maker.of(id);
      list.replaceChildren(...view.lessons.map(({ title }, i) => {
        const { cls, text, mark, action } = state(i);
        return h('li', { class: cls }, h('span', { class: 'share-mark' }, mark ? icon(mark, 16) : i + 1),
          h('span', { class: 'grow' }, h('b', null, title), h('small', null, text)), action);
      }));
      make.querySelector('span').textContent = t('share.make', { n: left.length });
      make.hidden = !left.length || Boolean(working) || view.sealed;
      make.disabled = maker.running;
      stop.hidden = !working || maker.job.stopped;
      save.disabled = !ready;
      save.querySelector('span').textContent = ready === view.lessons.length || !ready ? t('share.save') : t('share.save.some', { n: ready });
      sizes.hidden = !ready;
      const [full, small] = sizes.querySelectorAll('small');
      full.textContent = t('share.full.about', { size: fileSize(view.full) });
      small.textContent = t('share.light.about', { size: fileSize(view.light) });
      note.replaceChildren(...[
        left.length > 0 && !working && h('p', { class: 'small muted' }, t(view.sealed ? 'share.sealed' : chatting() ? 'share.cost.chat' : 'share.cost')),
        view.named && h('p', { class: 'demo-note' }, t('share.named', { name: view.named })),
      ].filter(Boolean));
    }

    async function write() {
      done.hidden = true;
      try {
        if (!await call('export_course', { id, light })) return;
        sfx('fanfare');
        done.hidden = false;
        done.scrollIntoView({ block: 'nearest' });
      } catch (error) { report(error); }
    }
    const done = h('div', { class: 'share-done', hidden: true, role: 'status' }, icon('check', 22), h('p', { class: 'grow' }, t('share.saved')),
      button(t('share.reveal'), { icon: 'folder', onclick: () => call('reveal_export').catch(report) }));

    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try { view = await call('share_overview', { id }); draw(); } catch (error) { report(error); }
      }, 80);
    };
    // Çizim yüzdesi sık değişir; dersler ancak biri bitince yeniden sayılır.
    const drawn = ({ detail }) => { if (detail.journey === id) (detail.done ? refresh() : draw()); };
    factory.addEventListener('change', drawn);
    maker.addEventListener('change', refresh);
    document.addEventListener('asks', draw);
    stops.push(() => factory.removeEventListener('change', drawn), () => maker.removeEventListener('change', refresh), () => document.removeEventListener('asks', draw));
    // Dersi hazır ama filmi yarım kalmış basamakların çizimi sürer.
    view.lessons.forEach(({ ready }, i) => { if (!ready) factory.ensure(id, i).catch(console.error); });
    draw();
    return [
      h('div', { class: 'row title' }, h('h2', { class: 'grow' }, t('share.title', { title: view.title })),
        button('', { kind: 'ghost', icon: 'close', title: t('common.close'), onclick: () => close() })),
      h('p', { class: 'muted' }, t('share.about')),
      list, h('div', { class: 'row share-make' }, make, stop), note, sizes, done,
      h('div', { class: 'row end' }, save),
    ];
  }, { cls: 'share' });
  clearTimeout(timer);
  stops.forEach((end) => end());
}
