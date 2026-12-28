// Пам'ять: нотатки, які читають обидва ШІ.
import { h, fill } from '../dom.js';
import { icon } from '../icons.js';
import { t, when } from '../i18n.js';
import { api, on } from '../store.js';
import { attempt, confirm, fail } from '../overlay.js';
import { renderMarkdown } from '../markdown.js';
import { startChat } from './home.js';

// Недописана правка переживає перехід на інший екран.
let unsaved = null; // {name|null, title, text}
let selected = null;

export async function memoryView() {
  let notes = await api.listMemory();
  let query = '';
  const search = h('input', { type: 'search', placeholder: t('memory.search'), 'aria-label': t('memory.search'), oninput: () => { query = search.value.trim().toLowerCase(); renderList(); } });
  const list = h('ul.note-list');
  const reader = h('article.note');
  const tell = h('button.primary', { type: 'button', onclick: () => attempt(() => startChat({ text: t('memory.tellPrompt') })) }, t('memory.tell'));

  const current = () => notes.find((n) => n.name === selected) || null;
  const open = (name) => { selected = name; renderList(); renderNote(); };

  function renderList() {
    const found = notes.filter((n) => !query || `${n.title} ${n.text}`.toLowerCase().includes(query));
    fill(list, found.length ? found.map((n) => h('li', h('button', { type: 'button', 'aria-current': n.name === selected ? 'true' : null, onclick: () => open(n.name) },
      h('span.row-title', n.title), h('span.row-meta', when(n.updated))))) : h('li.muted', t(query ? 'memory.notFound' : 'memory.empty')));
  }

  function renderNote() {
    if (unsaved && unsaved.name === selected) return edit(unsaved);
    const note = current();
    if (!note) {
      fill(reader, h('div.empty', h('p', t(notes.length ? 'memory.pick' : 'memory.emptyText'))));
      return;
    }
    fill(reader, h('header', h('h2', note.title), h('div.actions',
      h('button.secondary', { type: 'button', onclick: () => { unsaved = { name: note.name, title: note.title, text: note.text }; edit(unsaved, true); } }, icon('edit', 18), t('common.edit')),
      h('button.icon-button', { type: 'button', title: t('common.delete'), 'aria-label': t('common.delete'), onclick: () => remove(note) }, icon('trash')))),
    h('div.prose', renderMarkdown(note.text)));
  }

  async function remove(note) {
    if (!(await confirm({ title: t('memory.deleteTitle', { title: note.title }), text: t('memory.deleteText'), action: t('common.delete') }))) return;
    await attempt(async () => { await api.deleteMemory(note.name); await reload(); });
  }

  function edit(draft, focus = false) {
    const title = h('input.note-title', { type: 'text', value: draft.title, 'aria-label': t('memory.title'), placeholder: t('memory.title'), oninput: () => { draft.title = title.value; } });
    const text = h('textarea', { value: draft.text, 'aria-label': t('memory.text'), placeholder: t('memory.textHint'), oninput: () => { draft.text = text.value; } });
    const form = h('form.note-form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!draft.title.trim()) { title.focus(); return; }
      try {
        const saved = await api.saveMemory({ name: draft.name, title: draft.title.trim(), text: draft.text });
        unsaved = null;
        selected = saved?.name ?? draft.name;
        await reload();
      } catch (error) { fail(error); }
    } }, title, text, h('div.actions', h('button.primary', { type: 'submit' }, t('common.save')),
      h('button.quiet', { type: 'button', onclick: () => { unsaved = null; if (!draft.name) selected = notes[0]?.name ?? null; renderList(); renderNote(); } }, t('common.cancel'))));
    fill(reader, form);
    if (focus) (draft.title ? text : title).focus();
  }

  async function reload() {
    notes = await api.listMemory();
    if (!unsaved && !current()) selected = notes[0]?.name ?? null;
    renderList();
    if (!unsaved || unsaved.name !== selected) renderNote();
  }

  if (unsaved) selected = unsaved.name;
  else if (!current()) selected = notes[0]?.name ?? null;
  renderList();
  renderNote();
  const off = on((e) => { if (e.type === 'memory') attempt(reload); });
  const add = h('button.secondary', { type: 'button', onclick: () => { unsaved = unsaved?.name === null ? unsaved : { name: null, title: '', text: '' }; selected = null; renderList(); edit(unsaved, true); } }, icon('plus', 18), t('memory.add'));
  return {
    el: h('div.chat', h('header.view-head', h('div', h('h1', t('nav.memory')), h('p.muted', t('memory.lead'))), h('span.spacer'), add, tell),
      h('div.memory', h('div.memory-side', search, list), reader)),
    destroy: off,
  };
}
