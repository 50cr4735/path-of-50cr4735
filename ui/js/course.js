// Ders dosyasını almak: pencereden seçilir, ana ekrana bırakılır ya da dosyaya çift tıklanır.
import { t } from './i18n.js';
import { app, go, screen } from './app.js';
import { report, toast } from './ui.js';
import { call, on } from './api.js';
import { sfx } from './audio.js';
import { maker } from './share.js';
import { factory } from './video/factory.js';

/** `path` yoksa dosya penceresi açılır. */
export async function importCourse(path = null) {
  try {
    const course = await call('import_course', { path });
    if (!course) return;
    if (course.replaced) {
      maker.drop(course.replaced);
      await factory.drop(course.replaced);
    }
    sfx('fanfare');
    toast(t(`import.${course.outcome}`, { title: course.title }), 'good');
    await go('path', { id: course.id, fresh: course.outcome === 'added' });
    // Küçük dosyada film yoktur: öğrenci derse gelmeden çizilmeye başlar.
    if (course.outcome !== 'own') for (const stage of course.lessons) factory.ensure(course.id, stage).catch(console.error);
  } catch (error) { report(error); }
}

export const isCourse = (path) => path.toLowerCase().endsWith('.pos');

/** Quiz ya da görev yarıda kesilmesin diye dosya ancak bu ekranlarda açılır. */
const FREE = ['gate', 'home', 'path'];

async function take() {
  // İlk açılışta önce kim olduğu sorulur; dosya bekler.
  if (!app.profile || !FREE.includes(screen().name)) return;
  const path = await call('opened_course');
  if (path) await importCourse(path);
}

export async function startCourses() {
  await on('course', () => {
    if (app.profile && !FREE.includes(screen().name)) toast(t('import.waiting'));
    take().catch(report);
  });
  document.addEventListener('screen', () => take().catch(report));
}
