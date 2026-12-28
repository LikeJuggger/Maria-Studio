// Діалоги, меню, сповіщення, перегляд фото.
import { h, fill } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

let toastTimer;
export function toast(message, { bad = false } = {}) {
  const box = document.getElementById('toast');
  fill(box, bad ? icon('warn', 18) : null, h('span', message));
  box.className = bad ? 'on bad' : 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; }, bad ? 7000 : 3200);
}

/** Electron додає до помилок службовий префікс: людині він ні до чого. */
export const reason = (error) => error?.message?.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '') || t('error.unknown');
export const fail = (error) => toast(reason(error), { bad: true });

/** Виконує дію й показує помилку людськими словами, якщо не вийшло. */
export async function attempt(fn) {
  try { return await fn(); } catch (error) { fail(error); return undefined; }
}

export function dialog({ title, body, wide = false, onclose }) {
  const id = `dlg-${Math.random().toString(36).slice(2)}`;
  const box = h('dialog', { class: wide ? 'wide' : '', 'aria-labelledby': id });
  const close = () => box.close();
  box.append(
    h('header.dialog-head', h('h2', { id }, title), h('button.icon-button', { type: 'button', 'aria-label': t('common.close'), title: t('common.close'), onclick: close }, icon('close'))),
    h('div.dialog-body', body),
  );
  box.addEventListener('close', () => { box.remove(); onclose?.(); });
  let downOutside = false;
  box.addEventListener('pointerdown', (e) => { downOutside = e.target === box; });
  box.addEventListener('click', (e) => { if (e.target === box && downOutside) close(); });
  document.body.append(box);
  box.showModal();
  box.querySelector('[data-focus]')?.focus();
  return { box, close };
}

export function confirm({ title, text, action }) {
  return new Promise((resolve) => {
    let answer = false;
    const yes = h('button.danger', { type: 'button' }, action);
    const no = h('button.secondary', { type: 'button', 'data-focus': true }, t('common.cancel'));
    const dlg = dialog({ title, body: [h('p.muted', text), h('div.dialog-actions', no, yes)], onclose: () => resolve(answer) });
    yes.onclick = () => { answer = true; dlg.close(); };
    no.onclick = dlg.close;
  });
}

/** items: [{label, icon, onpick, danger}] */
export function menu(anchor, items) {
  const box = h('div.menu', { role: 'menu', popover: 'auto' });
  const buttons = items.map((item) => h('button', {
    type: 'button', role: 'menuitem', class: item.danger ? 'is-danger' : '',
    onclick: () => { box.hidePopover(); item.onpick(); },
  }, icon(item.icon, 18), item.label));
  box.append(...buttons);
  document.body.append(box);
  box.addEventListener('toggle', (e) => {
    if (e.newState !== 'closed') return;
    anchor.setAttribute('aria-expanded', 'false');
    box.remove();
  });
  box.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus();
  });
  anchor.setAttribute('aria-expanded', 'true');
  box.showPopover();
  const a = anchor.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(a.left, innerWidth - b.width - 8))}px`;
  box.style.top = `${a.bottom + b.height + 12 > innerHeight ? a.top - b.height - 4 : a.bottom + 4}px`;
  buttons[0].focus();
}

export function lightbox(file) {
  const box = h('dialog.lightbox', { 'aria-label': file.name });
  box.append(
    h('button.icon-button', { type: 'button', 'aria-label': t('common.close'), title: t('common.close'), onclick: () => box.close() }, icon('close')),
    h('img', { src: file.url, alt: file.name }),
  );
  box.addEventListener('click', () => box.close());
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}
