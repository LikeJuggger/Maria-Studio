// Каркас: ліва панель, екран за адресою, кидання файлів на все вікно.
import { h, fill } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { state, on, start, findUpdate } from './store.js';
import { reason } from './overlay.js';
import { activeComposer } from './composer.js';
import { createSidebar } from './sidebar.js';
import { go, route } from './router.js';
import { homeView } from './views/home.js';
import { chatView, problem } from './views/chat.js';
import { reelsView, reelView } from './views/reel.js';
import { trendsView } from './views/trends.js';
import { planView } from './views/plan.js';
import { memoryView } from './views/memory.js';
import { settingsView } from './views/settings.js';
import { welcomeView } from './views/welcome.js';

const root = document.getElementById('app');
const views = { '': homeView, chat: chatView, reel: reelView, reels: reelsView, trends: trendsView, plan: planView, memory: memoryView, settings: settingsView };
let sidebar = null;
let main = null;
let view = null;
let turn = 0;

async function show() {
  const mine = ++turn;
  const [name, id] = route();
  let next;
  try {
    next = await (views[name] || homeView)(id);
  } catch (error) {
    next = { el: problem(reason(error), t('nav.new'), () => (location.hash ? go('') : show())) };
  }
  if (mine !== turn) return next.destroy?.();
  view?.destroy?.();
  view = next;
  fill(main, next.el);
  sidebar.render();
  next.ready?.();
}

function shell() {
  view?.destroy?.();
  view = null;
  sidebar?.destroy();
  sidebar = createSidebar();
  main = h('main.main');
  fill(root, h('div.shell', sidebar.el, main));
  show();
}

function welcome() {
  view = welcomeView(shell);
  fill(root, view.el);
  view.ready();
}

/* Файли можна кинути будь-куди у вікні. */
function watchDrops() {
  const veil = h('div.drop-veil', { hidden: true }, h('p', icon('clip', 24), t('drop.here')));
  document.body.append(veil);
  let depth = 0;
  const files = (e) => e.dataTransfer?.types.includes('Files');
  const hide = () => { depth = 0; veil.hidden = true; };
  addEventListener('dragenter', (e) => {
    if (!files(e)) return;
    depth++;
    if (!main || document.querySelector('dialog[open]')) return;
    veil.querySelector('p').lastChild.textContent = t('drop.here');
    veil.hidden = false;
  });
  addEventListener('dragleave', (e) => { if (files(e) && --depth <= 0) hide(); });
  addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', async (e) => {
    if (!files(e)) return;
    e.preventDefault();
    const active = !veil.hidden;
    hide();
    const list = [...e.dataTransfer.files];
    if (!active || !list.length) return;
    if (view?.ondrop) return view.ondrop(list);
    if (!activeComposer) { go(''); await until(() => activeComposer); }
    activeComposer?.addFiles(list);
  });
}
const until = async (test) => { for (let i = 0; i < 40 && !test(); i++) await new Promise((r) => setTimeout(r, 25)); };

export async function boot(maria) {
  try {
    await start(maria);
    // Тихо перевіряємо оновлення: якщо є, над іменем з'явиться кнопка «Оновити».
    const lookForUpdate = () => { if (!state.update) findUpdate().catch(() => {}); };
    setTimeout(lookForUpdate, 3000);
    setInterval(lookForUpdate, 6 * 3600e3);
  } catch (error) {
    fill(root, problem(reason(error), t('common.retry'), () => location.reload()));
    return;
  }
  on((e) => { if (e.type === 'settings' && e.changed.includes('lang') && main) shell(); });
  addEventListener('hashchange', () => { if (main) show(); });
  watchDrops();
  if (state.settings.name) shell();
  else welcome();
}
