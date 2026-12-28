// Підключення ChatGPT і Claude: однакова панель у першому запуску, діалозі й налаштуваннях.
import { h, fill } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { ENGINES, api, state, on, isReady } from './store.js';
import { Wave } from './wave.js';
import { dialog, attempt, confirm } from './overlay.js';

function enginePanel(id, { manage = false } = {}) {
  const name = ENGINES[id];
  const el = h('section.engine', { 'aria-label': name });
  let wave = null;
  let shown = '';
  const connect = () => attempt(() => api.connect(id));

  const views = {
    off: () => [
      h('p', t('engine.off', { name })),
      h('button.primary', { type: 'button', onclick: connect }, t('engine.connect', { name })),
    ],
    installing: () => {
      wave = new Wave({ mode: 'progress', step: 6, className: 'engine-wave' });
      return [h('p.engine-state', { role: 'status' }), wave.el];
    },
    login: () => {
      wave = new Wave({ mode: 'busy', step: 6, className: 'engine-wave' });
      return [h('p.engine-state', { role: 'status' }, t('engine.login')), wave.el,
        h('button.secondary', { type: 'button', onclick: connect }, t('engine.loginAgain'))];
    },
    ready: (s) => [
      h('p.engine-ok', { role: 'status' }, icon('check', 18), t('engine.ready')),
      s.account ? h('p.engine-account', { title: s.account }, s.account) : null,
      manage ? h('button.secondary', { type: 'button', onclick: disconnect }, t('engine.disconnect')) : null,
    ],
    error: (s) => [
      h('p.engine-error', { role: 'alert' }, s.error || t('engine.error')),
      h('button.primary', { type: 'button', onclick: connect }, t('common.retry')),
    ],
  };

  async function disconnect() {
    const yes = await confirm({ title: t('engine.offTitle', { name }), text: t('engine.offText'), action: t('engine.disconnect') });
    if (yes) attempt(() => api.disconnect(id));
  }
  function progress(s) {
    const known = typeof s.progress === 'number';
    el.querySelector('.engine-state').textContent = known ? t('engine.installing', { n: Math.round(s.progress) }) : t('engine.installingStart');
    wave.set(known ? s.progress / 100 : 0);
  }
  function render() {
    const s = state.engines[id] || { status: 'off' };
    if (s.status !== 'installing' || shown !== 'installing') {
      shown = s.status;
      wave?.destroy();
      wave = null;
      fill(el, h('h3', name), (views[s.status] || views.off)(s));
      el.dataset.status = s.status;
    }
    if (s.status === 'installing') progress(s);
  }
  render();
  const off = on((e) => { if (e.type === 'engine' && e.engine === id) render(); });
  return { el, destroy: () => { off(); wave?.destroy(); } };
}

export function enginePair(options) {
  const panels = Object.keys(ENGINES).map((id) => enginePanel(id, options));
  return { el: h('div.engines', panels.map((p) => p.el)), destroy: () => panels.forEach((p) => p.destroy()) };
}

/** Діалог підключення. Коли потрібний ШІ готовий, закривається сам і продовжує почате. */
export function connectDialog(wanted, onready) {
  const pair = enginePair();
  let off = () => {};
  const dlg = dialog({ title: t('engine.title'), wide: true, body: [h('p.muted', t('engine.lead')), pair.el], onclose: () => { off(); pair.destroy(); } });
  off = on((e) => {
    if (e.type !== 'engine' || e.engine !== wanted || !isReady(wanted)) return;
    setTimeout(() => { if (dlg.box.open) { dlg.close(); onready?.(); } }, 900);
  });
}
