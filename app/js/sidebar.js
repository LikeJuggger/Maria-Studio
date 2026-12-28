// Ліва панель: п'ять розділів, розмови з пошуком, ім'я з налаштуваннями.
import { h, fill } from './dom.js';
import { icon } from './icons.js';
import { t, dayGroup } from './i18n.js';
import { api, state, on, approvalsFor, startUpdate } from './store.js';
import { attempt, confirm, dialog, menu, toast } from './overlay.js';
import { Wave } from './wave.js';
import { go, route } from './router.js';

function rename(chat) {
  const input = h('input', { type: 'text', value: chat.title || '', 'aria-label': t('chat.name'), 'data-focus': true, autocomplete: 'off' });
  const dlg = dialog({ title: t('chat.rename'), body: h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (title) attempt(() => api.renameChat(chat.id, title));
    dlg.close();
  } }, input, h('div.dialog-actions', h('button.primary', { type: 'submit' }, t('common.save')))) });
  input.select();
}
async function remove(chat) {
  if (!(await confirm({ title: t('chat.deleteTitle'), text: t('chat.deleteText', { title: chat.title || t('chat.untitled') }), action: t('common.delete') }))) return;
  await attempt(async () => {
    await api.deleteChat(chat.id);
    if (route()[1] === chat.id) go(chat.kind === 'reel' ? 'reels' : '');
  });
}
export const chatMenu = (anchor, chat) => menu(anchor, [
  { label: t('chat.rename'), icon: 'edit', onpick: () => rename(chat) },
  { label: t('common.delete'), icon: 'trash', danger: true, onpick: () => remove(chat) },
]);

export function createSidebar() {
  const nav = h('nav', { 'aria-label': t('nav.label') });
  const list = h('div.chat-list');
  const search = h('input', { type: 'search', placeholder: t('nav.search'), 'aria-label': t('nav.search'), oninput: () => renderList() });
  const person = h('button.person', { type: 'button', onclick: () => go('settings') });
  const update = h('button.primary.update', { type: 'button', hidden: true, onclick: () => attempt(startUpdate) });
  let waves = [];
  let trendWave = null;
  let lastReport = state.trends?.report?.id;

  function renderNav() {
    const [view] = route();
    const link = (path, name, label) => h('button', { type: 'button', class: path ? '' : 'nav-new', 'aria-current': view === path ? 'page' : null, onclick: () => go(path) }, icon(name), label);
    // Пошук трендів іде у фоні: крива в меню показує, що він живий.
    trendWave?.destroy();
    trendWave = state.trends?.running ? new Wave({ mode: 'busy', step: 4, className: 'row-wave' }) : null;
    const trends = link('trends', 'trends', t('nav.trends'));
    if (trendWave) trends.append(h('span.nav-sign', { title: t('nav.busy') }, trendWave.el));
    fill(nav, link('', 'compose', t('nav.new')), link('reels', 'reel', t('nav.reels')), trends, link('plan', 'plan', t('nav.plan')), link('memory', 'memory', t('nav.memory')));
    fill(person, h('span', state.settings.name || t('settings.title')), icon('settings'));
    person.title = t('settings.title');
    if (view === 'settings') person.setAttribute('aria-current', 'page'); else person.removeAttribute('aria-current');
  }

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const found = state.chats.filter((c) => !query || (c.title || '').toLowerCase().includes(query));
    const active = route()[1];
    waves.forEach((w) => w.destroy());
    waves = [];
    const top = list.scrollTop;
    let group = '';
    const rows = [];
    for (const chat of found) {
      const name = dayGroup(chat.updated);
      if (name !== group) { group = name; rows.push(h('h2', name)); }
      let sign = null;
      if (approvalsFor(chat.id).length) sign = h('span.needs', { title: t('nav.needs') }, icon('hand', 16));
      else if (chat.busy) {
        const wave = new Wave({ mode: 'busy', step: 4, className: 'row-wave' });
        waves.push(wave);
        sign = h('span', { title: t('nav.busy') }, wave.el);
      }
      const more = h('button.row-more', { type: 'button', 'aria-label': `${t('chat.actions')}: ${chat.title || t('chat.untitled')}`, 'aria-haspopup': 'menu', onclick: () => chatMenu(more, chat) }, icon('more', 18));
      rows.push(h('div.chat-row', { class: chat.id === active ? 'is-active' : '' },
        h('button.chat-link', { type: 'button', title: chat.title, 'aria-current': chat.id === active ? 'page' : null, onclick: () => go(`${chat.kind === 'reel' ? 'reel' : 'chat'}/${chat.id}`) },
          h('span', chat.title || t('chat.untitled')), sign), more));
    }
    fill(list, rows.length ? rows : h('p.muted', t(query ? 'nav.notFound' : 'nav.noChats')));
    list.scrollTop = top;
  }

  function renderUpdate() {
    const next = state.update;
    update.hidden = !next;
    if (!next) return;
    update.disabled = next.progress != null;
    update.textContent = next.progress == null ? t('update.do') : t(next.progress < 100 ? 'update.loading' : 'update.installing', { p: next.progress });
  }

  const render = () => { renderNav(); renderList(); renderUpdate(); };
  render();
  const off = on((e) => {
    if (e.type === 'settings') renderNav();
    if (e.type === 'update') renderUpdate();
    if (e.type === 'trends') {
      if (Boolean(state.trends.running) !== Boolean(trendWave)) renderNav();
      const report = state.trends.report?.id;
      if (report && report !== lastReport && route()[0] !== 'trends') toast(t('trends.ready'));
      lastReport = report;
    }
    if (['chats', 'approval', 'approval-done'].includes(e.type)) renderList();
  });
  return {
    el: h('aside.sidebar', nav, h('label.search', icon('search', 18), search), list, update, person),
    render,
    destroy() { off(); waves.forEach((w) => w.destroy()); trendWave?.destroy(); },
  };
}
