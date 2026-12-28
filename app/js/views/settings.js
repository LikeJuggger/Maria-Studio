import { h } from '../dom.js';
import { t } from '../i18n.js';
import { api, state, on, saveSettings, findUpdate, startUpdate } from '../store.js';
import { enginePair } from '../engines.js';
import { attempt, toast } from '../overlay.js';

export function settingsView() {
  const engines = enginePair({ manage: true });
  const text = (key, tag = 'input') => {
    const input = h(tag, { id: `set-${key}`, value: state.settings[key] || '', autocomplete: 'off', onchange: () => {
      const value = input.value.trim();
      if (key === 'name' && !value) { input.value = state.settings.name; return; }
      attempt(async () => { await saveSettings({ [key]: value }); toast(t('settings.saved')); });
    } });
    if (tag === 'textarea') input.rows = 3; else input.type = 'text';
    return h('div.field', h('label', { htmlFor: `set-${key}` }, t(`settings.${key}`)), input);
  };
  const lang = h('div.switch', { role: 'group', 'aria-label': t('settings.lang') }, [['uk', 'Українська'], ['ru', 'Русский']].map(([id, name]) => h('button', {
    type: 'button', lang: id, 'aria-pressed': String(state.settings.lang === id), onclick: () => attempt(() => saveSettings({ lang: id })),
  }, name)));

  const updates = h('p.muted', { role: 'status' });
  const check = h('button.secondary', { type: 'button', onclick: async () => {
    if (state.update) { attempt(startUpdate); return; }
    check.disabled = true;
    updates.textContent = t('settings.checking');
    const found = await attempt(() => findUpdate());
    check.disabled = false;
    show(found && !found.available);
  } });
  function show(latest = false) {
    const next = state.update;
    if (next?.progress != null) updates.textContent = t(next.progress < 100 ? 'update.loading' : 'update.installing', { p: next.progress });
    else if (next) updates.textContent = t('settings.newVersion', { v: next.version });
    else updates.textContent = t(latest ? 'settings.latest' : 'settings.version', { v: state.version });
    check.textContent = t(next ? 'update.do' : 'settings.check');
    check.disabled = next?.progress != null;
  }
  show();
  const off = on((e) => { if (e.type === 'update') show(); });

  const line = (title, hint, control) => h('div.setting', h('div', h('h3', title), hint instanceof Node ? hint : h('p.muted', hint)), control);
  return {
    el: h('div.page', h('div.page-inner.is-narrow.settings',
      h('h1', t('settings.title')),
      text('name'), text('goal', 'textarea'),
      h('h2', t('settings.engines')), engines.el,
      h('div.setting-list',
        line(t('settings.lang'), t('settings.langHint'), lang),
        line(t('settings.folder'), t('settings.folderHint'), h('button.secondary', { type: 'button', onclick: () => attempt(() => api.openWorkspace()) }, t('settings.openFolder'))),
        line(t('settings.backup'), t('settings.backupHint'), h('button.secondary', { type: 'button', onclick: async () => {
          const path = await attempt(() => api.backup());
          if (path) toast(t('settings.backupDone', { path }));
        } }, t('settings.backupAction'))),
        line(t('settings.updates'), updates, check)))),
    destroy() { off(); engines.destroy(); },
  };
}
