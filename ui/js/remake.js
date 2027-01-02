// Hazır bir filmi, sesini ya da oyunu yeniden yaptırma. Eskisi, yenisi hazır olana kadar kalır.
import { explain, t } from './i18n.js';
import { app, go } from './app.js';
import { confirm, report, toast } from './ui.js';
import { call, on } from './api.js';
import { isStudent } from './roles.js';
import { factory } from './video/factory.js';

/** Deneme modunun dersleri hazırdır, yeniden yapılınca değişmez; öğrenci modunda yapay zeka yoktur. */
export const rewritable = () => app.settings.provider !== 'demo' && !isStudent();

/** `piece`: script (sesiyle birlikte), voice, game, pdf (görselleriyle) */
export async function remake(id, stage, piece) {
  try {
    if (piece === 'script' || piece === 'voice') await factory.forget(id, stage);
    await call('remake', { id, stage, piece });
    await go('stage', { id, stage });
  } catch (error) {
    report(error);
    factory.ensure(id, stage).catch(console.error);
  }
}

/** Yapay zekâya baştan yazdırmak zaman ve kullanım ister; önce sorulur. */
export async function rewrite(id, stage, part) {
  if (await confirm(t(`remake.${part}`), t('remake.text'), t('remake.go'))) await remake(id, stage, part === 'video' ? 'script' : part);
}

/** Yenisi yapılamadıysa haber verir; o sırada hangi ekranın açık olduğu bilinmez. */
export const startRemakes = () => on('stage', ({ journey, stage, kept, status }) => {
  if (!kept) return;
  toast(`${t('remake.failed')} ${explain(status.error)}`, 'bad');
  factory.ensure(journey, stage).catch(console.error);
});
