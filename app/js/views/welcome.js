// Перший запуск: ім'я, далі підключення ШІ.
import { h, fill } from '../dom.js';
import { t } from '../i18n.js';
import { state, on, anyReady, isReady, saveSettings } from '../store.js';
import { enginePair } from '../engines.js';
import { attempt } from '../overlay.js';
import { Wave } from '../wave.js';

export function welcomeView(finish) {
  const wave = new Wave({ mode: 'still', step: 9, className: 'home-wave' });
  const inner = h('div.welcome-inner');
  let cleanup = () => {};

  function askName() {
    const input = h('input', { type: 'text', id: 'hello-name', autocomplete: 'off', maxLength: 60, value: state.settings.name || '', oninput: () => { wave.hit(); next.disabled = !input.value.trim(); } });
    const next = h('button.primary', { type: 'submit', disabled: !input.value.trim() }, t('welcome.next'));
    const lang = h('div.welcome-lang', [['uk', 'Українська'], ['ru', 'Русский']].map(([id, name]) => h('button.link', { type: 'button', lang: id, 'aria-pressed': String(state.settings.lang === id), onclick: () => attempt(async () => { await saveSettings({ lang: id }); askName(); }) }, name)));
    fill(inner, h('form.welcome-name', { onsubmit: (e) => {
      e.preventDefault();
      attempt(async () => { await saveSettings({ name: input.value.trim() }); connect(); });
    } }, h('h1', h('label', { htmlFor: 'hello-name' }, t('welcome.name'))), wave.el, h('div.welcome-line', input, next)), lang);
    input.focus();
  }

  function connect() {
    const pair = enginePair();
    const done = h('button', { type: 'button', onclick: async () => {
      const engine = isReady(state.settings.engine) ? state.settings.engine : ['chatgpt', 'claude'].find(isReady);
      if (engine) await attempt(() => saveSettings({ engine }));
      finish();
    } });
    const paint = () => { done.className = anyReady() ? 'primary' : 'quiet'; done.textContent = t(anyReady() ? 'welcome.start' : 'welcome.later'); };
    paint();
    const off = on((e) => { if (e.type === 'engine') paint(); });
    cleanup = () => { off(); pair.destroy(); };
    fill(inner, h('h1', { tabIndex: -1 }, t('engine.title')), h('p.welcome-lead', t('engine.lead')), pair.el, h('div.welcome-end', done));
    inner.querySelector('h1').focus();
  }

  return {
    el: h('main.welcome', inner),
    ready: askName,
    destroy() { cleanup(); wave.destroy(); },
  };
}
