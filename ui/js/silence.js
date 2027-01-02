// Ders seslendirilemediyse ya da içindeki yabancı sözlerin dilini konuşan bir ses yoksa üst çubukta
// beliren düğme ve çözümü gösteren pencere.
import { h } from './dom.js';
import { explain, t } from './i18n.js';
import { app } from './app.js';
import { button, busy, dialog } from './ui.js';
import { call } from './api.js';
import { isStudent } from './roles.js';
import { remake } from './remake.js';
import { installVoice, languageName, speaks } from './settings.js';

/** `view()`: basamağın güncel hali. Döner: { node, draw } ya da öğrencide `null`. */
export function voiceWarning(id, index, language, view) {
  if (isStudent()) return null;
  const silent = () => view().voice?.engine === 'off' && app.settings.voice_engine !== 'off';
  const guest = () => view().voice?.missing?.[0];
  const revoice = () => remake(id, index, 'voice');
  const title = () => (silent() ? t('stage.silent') : t('stage.guest', { language: languageName(guest()) }));

  function solution(close, problem, found, lang) {
    const again = button(t(found ? 'stage.voice.make' : 'stage.voice.again'), { kind: 'primary', icon: found ? 'sound' : 'retry', onclick: () => busy(again, async () => { await revoice(); close(); }) });
    const names = { language: languageName(lang) };
    const text = silent() ? t(found ? 'stage.silent.now' : 'stage.silent.text', names) : t(found ? 'stage.guest.now' : 'stage.guest.text', names);
    return [
      h('h2', null, title()),
      h('p', null, problem ? explain(problem) : text),
      h('div', { class: 'row end' }, button(t('common.close'), { kind: 'ghost', onclick: () => close() }),
        problem || found ? again : installVoice(lang, async () => { close(); await revoice(); })),
    ];
  }

  const node = button(t('stage.silent'), {
    icon: 'sound', kind: 'ghost',
    onclick: () => busy(node, async () => {
      const { problem } = view().voice, lang = silent() ? language : guest();
      // Ders hazırlanırken olmayan ses sonradan gelmiş olabilir.
      const found = !problem && app.settings.voice_engine !== 'gemini' && (await call('voices').catch(() => [])).some((voice) => speaks(voice, lang));
      await dialog((close) => solution(close, problem, found, lang));
    }),
  });
  return {
    node,
    draw() {
      node.hidden = !(silent() || guest()) || view().pieces.voice.state === 'working';
      if (!node.hidden) node.querySelector('span').textContent = title();
    },
  };
}
