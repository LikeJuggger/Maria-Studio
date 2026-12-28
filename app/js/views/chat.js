import { h } from '../dom.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { state, on, loadChat } from '../store.js';
import { createThread } from '../thread.js';
import { chatMenu } from '../sidebar.js';

/** Назва розмови з меню «перейменувати / видалити». */
export function chatTitle(id) {
  const name = h('h1');
  const more = h('button.icon-button', { type: 'button', title: t('chat.actions'), 'aria-label': t('chat.actions'), 'aria-haspopup': 'menu', onclick: () => chatMenu(more, state.open.get(id)) }, icon('more'));
  const paint = () => { name.textContent = name.title = state.open.get(id)?.title || t('chat.untitled'); };
  paint();
  const off = on((e) => { if (e.type === 'chats') paint(); });
  return { el: h('header.view-head.is-chat', name, more), destroy: off };
}

export async function chatView(id) {
  // Щойно створена розмова вже в пам'яті й надсилає перше повідомлення: не перечитуємо її посеред цього.
  if (!state.open.get(id)?.messages.some((m) => m.local)) await loadChat(id);
  const title = chatTitle(id);
  const thread = createThread(id);
  return {
    el: h('div.chat', title.el, thread.el),
    ready: () => thread.composer.focus(),
    destroy() { title.destroy(); thread.destroy(); },
  };
}

export const problem = (message, action, run) => h('div.empty', icon('warn', 24), h('p', message), h('button.secondary', { type: 'button', onclick: run }, action));
