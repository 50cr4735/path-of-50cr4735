import { $ } from './dom.js';
import { app, go, loadBoot, register } from './app.js';
import { report } from './ui.js';
import { sfx, unlock } from './audio.js';
import { backdrop } from './backdrop.js';
import { mode } from './screens/mode.js';
import { gate } from './screens/gate.js';
import { home } from './screens/home.js';
import { wizard } from './screens/wizard.js';
import { make } from './screens/make.js';
import { path } from './screens/path.js';
import { stage } from './screens/stage.js';
import { video } from './screens/video.js';
import { notes } from './screens/notes.js';
import { game } from './screens/game.js';
import { quiz } from './screens/quiz.js';
import { terms } from './screens/terms.js';
import { task } from './screens/task.js';
import { startRehearsals } from './lab/lab.js';
import { startRemakes } from './remake.js';
import { startFactory } from './video/factory.js';
import { startChat } from './chat.js';
import { startCourses } from './course.js';
import { startMaker } from './share.js';
import { watchUpdates } from './update.js';

for (const [name, maker] of Object.entries({ mode, gate, home, wizard, make, path, stage, video, notes, game, quiz, task, terms })) register(name, maker);

// Tarayıcı motoru sese ancak ilk dokunuştan sonra izin verir.
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);
document.addEventListener('click', (event) => {
  const node = event.target.closest?.('button, summary, select');
  if (node && !('silent' in node.dataset)) sfx('tap');
});
addEventListener('contextmenu', (event) => { if (!event.target.closest('input, textarea, .selectable')) event.preventDefault(); });
// Tarayıcı kısayollarının (yenile, yazdır, sayfada bul, kaydet) uygulamada karşılığı yoktur.
addEventListener('keydown', (event) => {
  const shortcut = event.ctrlKey && !event.altKey && ['r', 'p', 'f', 'g', 's', 'u', 'j', 'o'].includes(event.key.toLowerCase());
  if (shortcut || ['F3', 'F5', 'F7'].includes(event.key)) event.preventDefault();
});
addEventListener('error', ({ error }) => console.error(error));
// Çekirdekten gelip kimsenin karşılamadığı hata sessizce kaybolmasın.
addEventListener('unhandledrejection', (event) => {
  if (!event.reason?.code || event.reason instanceof DOMException) return;
  event.preventDefault();
  report(event.reason);
});

try {
  backdrop.start();
} catch (error) {
  // Arka plan çizilemese de uygulama düz zeminle çalışır.
  console.error(error);
  $('#backdrop').classList.add('off');
}

try {
  await loadBoot();
  startRehearsals();
  startFactory();
  startRemakes();
  startMaker();
  await startChat();
  await startCourses();
  await go(app.profile ? 'gate' : 'mode');
  watchUpdates();
} catch (error) {
  report(error);
}
// Geliştirme sunucusunda konsoldan denemeler için.
if (location.port) window.pos = { app, go };
