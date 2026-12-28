// План: тиждень рядками, місяць сіткою, збоку список без дати.
import { h, fill } from '../dom.js';
import { icon, statusMark } from '../icons.js';
import { t, locale } from '../i18n.js';
import { api, on, changePlan } from '../store.js';
import { attempt, dialog } from '../overlay.js';

const TYPES = ['reel', 'story', 'post', 'task'];
const STATUSES = ['idea', 'draft', 'ready', 'done'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
const fmt = (d, options) => new Intl.DateTimeFormat(locale(), options).format(d);
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

let mode = 'week';

/** Вікно справи. item без id означає нову. */
function editItem(item, done) {
  const title = h('input', { type: 'text', id: 'plan-title', value: item.title || '', required: true, 'data-focus': true, autocomplete: 'off' });
  const date = h('input', { type: 'date', id: 'plan-date', value: item.date || '' });
  const notes = h('textarea', { id: 'plan-notes', rows: 4, value: item.notes || '' });
  const choice = (name, values, current, mark) => h('fieldset.choice', h('legend', t(`plan.${name}`)), h('div', values.map((v) => h('label',
    h('input', { type: 'radio', name, value: v, checked: v === current }), h('span', mark(v), t(`plan.${name}.${v}`))))));
  const change = (mutate) => attempt(async () => { done(await changePlan(mutate)); dlg.close(); });
  const form = h('form.stack', { onsubmit: (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const next = { id: item.id || crypto.randomUUID(), title: title.value.trim(), date: date.value, notes: notes.value.trim(), type: data.get('type'), status: data.get('status') };
    if (!next.title) { title.value = ''; title.focus(); return; }
    change((items) => (items.some((i) => i.id === next.id) ? items.map((i) => (i.id === next.id ? { ...i, ...next } : i)) : [...items, next]));
  } },
  h('div.field', h('label', { htmlFor: 'plan-title' }, t('plan.what')), title),
  choice('type', TYPES, item.type || 'reel', (v) => icon(v, 18)),
  choice('status', STATUSES, item.status || 'idea', (v) => statusMark(v)),
  h('div.field.is-short', h('label', { htmlFor: 'plan-date' }, t('plan.when')), date),
  h('div.field', h('label', { htmlFor: 'plan-notes' }, t('plan.notes')), notes),
  h('div.dialog-actions',
    item.id ? h('button.quiet.is-danger', { type: 'button', onclick: () => change((items) => items.filter((i) => i.id !== item.id)) }, icon('trash', 18), t('common.delete')) : null,
    h('span.spacer'), h('button.primary', { type: 'submit' }, t('common.save'))));
  const dlg = dialog({ title: t(item.id ? 'plan.edit' : 'plan.add'), body: form });
}

export async function planView() {
  let items = await api.getPlan();
  let anchor = new Date();
  const head = h('header.view-head');
  const calendar = h('div.calendar');
  const loose = h('section.loose', { 'aria-label': t('plan.undated') });
  const board = h('div.plan', calendar, loose);
  const update = (next) => { items = next; render(); };
  const open = (item) => editItem(item, update);

  function chip(item) {
    const el = h('button.plan-item', { type: 'button', draggable: true, class: `is-${item.status}`, title: item.title, onclick: () => open(item),
      'aria-label': `${item.title}. ${t(`plan.type.${item.type}`)}, ${t(`plan.status.${item.status}`)}` },
    statusMark(item.status, 14), h('span', item.title));
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/x-plan', item.id);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => el.classList.add('is-dragged'));
    });
    el.addEventListener('dragend', () => el.classList.remove('is-dragged'));
    return el;
  }
  /** Робить елемент місцем, куди можна кинути справу. */
  function dropzone(el, date) {
    const mine = (e) => e.dataTransfer.types.includes('text/x-plan');
    el.addEventListener('dragover', (e) => { if (mine(e)) { e.preventDefault(); el.classList.add('is-over'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('is-over'); });
    el.addEventListener('drop', (e) => {
      if (!mine(e)) return;
      e.preventDefault();
      el.classList.remove('is-over');
      const id = e.dataTransfer.getData('text/x-plan');
      update(items.map((i) => (i.id === id ? { ...i, date } : i)));
      attempt(async () => update(await changePlan((all) => all.map((i) => (i.id === id ? { ...i, date } : i)))));
    });
    return el;
  }
  const addButton = (date, label) => h('button.day-add', { type: 'button', title: t('plan.add'), 'aria-label': label, onclick: () => open({ date }) }, icon('plus', 18));

  function week() {
    const from = monday(anchor);
    return h('ol.week', Array.from({ length: 7 }, (_, n) => {
      const day = addDays(from, n);
      const date = iso(day);
      return dropzone(h('li', { class: date === iso(new Date()) ? 'is-today' : '' },
        h('div.day-name', h('span.day-long', capital(fmt(day, { weekday: 'long' }))), h('span.day-short', { 'aria-hidden': 'true' }, capital(fmt(day, { weekday: 'short' }))), h('strong', day.getDate())),
        h('div.day-items', items.filter((i) => i.date === date).map(chip)),
        addButton(date, `${t('plan.add')}, ${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}`)), date);
    }));
  }
  function month() {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const from = monday(first);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const weeks = Math.ceil(((last - from) / 864e5 + 1) / 7);
    return [
      h('div.month-names', { 'aria-hidden': 'true' }, Array.from({ length: 7 }, (_, n) => h('span', fmt(addDays(from, n), { weekday: 'short' })))),
      h('ol.month', { style: `--weeks:${weeks}` }, Array.from({ length: weeks * 7 }, (_, n) => {
        const day = addDays(from, n);
        const date = iso(day);
        const today = items.filter((i) => i.date === date);
        return dropzone(h('li', { class: [day.getMonth() === anchor.getMonth() ? '' : 'is-other', date === iso(new Date()) ? 'is-today' : ''].join(' ').trim() },
          h('span.day-number', day.getDate()), addButton(date, `${t('plan.add')}, ${fmt(day, { day: 'numeric', month: 'long' })}`),
          h('div.day-items', today.slice(0, 3).map(chip),
            today.length > 3 ? h('button.day-more', { type: 'button', onclick: () => { anchor = day; mode = 'week'; render(); } }, t('plan.more', { n: today.length - 3 })) : null)), date);
      })),
    ];
  }

  function render() {
    const from = monday(anchor);
    const to = addDays(from, 6);
    const period = mode === 'week'
      ? `${from.getMonth() === to.getMonth() ? from.getDate() : fmt(from, { day: 'numeric', month: 'long' })} – ${fmt(to, { day: 'numeric', month: 'long' })}`
      : capital(fmt(anchor, { month: 'long', year: 'numeric' }).replace(/\s*[рг]\.$/, ''));
    const move = (n) => () => { anchor = mode === 'week' ? addDays(anchor, n * 7) : new Date(anchor.getFullYear(), anchor.getMonth() + n, 1); render(); };
    const nowShown = mode === 'week' ? iso(from) === iso(monday(new Date())) : iso(anchor).slice(0, 7) === iso(new Date()).slice(0, 7);
    fill(head, h('h1', period),
      h('div.pager',
        h('button.icon-button', { type: 'button', title: t('plan.prev'), 'aria-label': t('plan.prev'), onclick: move(-1) }, icon('left')),
        h('button.icon-button', { type: 'button', title: t('plan.next'), 'aria-label': t('plan.next'), onclick: move(1) }, icon('right')),
        nowShown ? null : h('button.quiet', { type: 'button', onclick: () => { anchor = new Date(); render(); } }, t('plan.today'))),
      h('span.spacer'),
      h('div.switch', { role: 'group', 'aria-label': t('plan.view') }, ['week', 'month'].map((m) => h('button', { type: 'button', 'aria-pressed': String(m === mode), onclick: () => { mode = m; render(); } }, t(`plan.${m}`)))));
    fill(calendar, mode === 'week' ? week() : month());
    board.dataset.mode = mode;
    // У вузькому вікні місяць не влазить повністю: показуємо сьогоднішній тиждень.
    if (nowShown) requestAnimationFrame(() => calendar.querySelector('.is-today')?.scrollIntoView({ block: 'nearest' }));

    const free = items.filter((i) => !i.date);
    const quick = h('input', { type: 'text', placeholder: t('plan.quick'), 'aria-label': t('plan.quick'), value: loose.querySelector('input')?.value || '', autocomplete: 'off' });
    fill(loose, h('h2', t('plan.undated')), h('form', { onsubmit: (e) => {
      e.preventDefault();
      const title = quick.value.trim();
      if (!title) return;
      quick.value = '';
      attempt(async () => {
        update(await changePlan((all) => [...all, { id: crypto.randomUUID(), title, date: '', type: 'reel', status: 'idea', notes: '' }]));
        loose.querySelector('input').focus();
      });
    } }, quick), h('div.loose-items', free.length ? free.map(chip) : h('p.muted', t('plan.undatedEmpty'))));
  }
  dropzone(loose, '');
  render();
  const off = on((e) => { if (e.type === 'plan') attempt(async () => update(await api.getPlan())); });
  return { el: h('div.chat', head, board), destroy: off };
}
