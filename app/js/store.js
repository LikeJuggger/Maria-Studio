// Стан програми. Єдине місце, де інтерфейс слухає події мотора.
import { setLang, t } from './i18n.js';

export const ENGINES = { chatgpt: 'ChatGPT', claude: 'Claude' };

export const state = {
  version: '',
  settings: { name: '', goal: '', lang: 'uk', engine: 'chatgpt' },
  engines: {},
  chats: [],
  open: new Map(), // id -> повна розмова
  approvals: new Map(), // id -> Approval, для всіх розмов
  trends: null, // Trends: теми, поступ пошуку, останній звіт
  update: null, // {version, progress|null}: знайдене оновлення
  picked: new Map(), // id розмови -> вибраний, але ще не використаний ШІ
};

let bridge;
export const api = new Proxy({}, { get: (_, name) => (...args) => bridge[name](...args) });

const listeners = new Set();
/** Підписка на внутрішні події: {type, ...}. Повертає функцію відписки. */
export function on(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emit(event) {
  for (const fn of [...listeners]) fn(event);
}

export async function start(maria) {
  bridge = maria;
  const next = await bridge.getState();
  Object.assign(state, { version: next.version, settings: { ...state.settings, ...next.settings }, engines: next.engines || {}, chats: sort(next.chats || []) });
  bridge.onEvent(receive);
  setLang(state.settings.lang);
}

const sort = (chats) => [...chats].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));

export function upsert(chat, message) {
  const at = chat.messages.findIndex((m) => m.id === message.id);
  if (at >= 0) Object.assign(chat.messages[at], message);
  else {
    // Справжнє повідомлення людини стає на місце тимчасового, показаного одразу після надсилання.
    const local = message.role === 'user' ? chat.messages.findIndex((m) => m.local) : -1;
    const full = { files: [], steps: [], ...message };
    if (local >= 0) chat.messages[local] = full;
    else chat.messages.push(full);
  }
}

function messageOf(chat, id) {
  let message = chat.messages.find((m) => m.id === id);
  if (!message) {
    message = { id, role: 'assistant', engine: currentEngine(chat.id), text: '', files: [], steps: [], error: null, time: new Date().toISOString() };
    chat.messages.push(message);
  }
  return message;
}

function receive(event) {
  const chat = event.chatId && state.open.get(event.chatId);
  switch (event.type) {
    case 'engine':
      state.engines[event.engine] = event.state;
      break;
    case 'chats':
      state.chats = sort(event.chats);
      for (const meta of event.chats) {
        const full = state.open.get(meta.id);
        if (full) Object.assign(full, meta);
      }
      break;
    case 'message':
      if (chat) upsert(chat, event.message);
      break;
    case 'delta':
      if (chat) messageOf(chat, event.messageId).text += event.text;
      break;
    case 'step':
      if (chat) {
        const { steps } = messageOf(chat, event.messageId);
        const at = steps.findIndex((s) => s.id === event.step.id);
        if (at >= 0) steps[at] = event.step;
        else steps.push(event.step);
      }
      break;
    case 'update':
      state.update = { version: event.version, progress: event.progress };
      break;
    case 'approval':
      state.approvals.set(event.approval.id, event.approval);
      break;
    case 'approval-done':
      state.approvals.delete(event.id);
      break;
    case 'trends':
      state.trends = event.trends;
      break;
    case 'reel':
      if (chat) chat.reel = event.reel;
      break;
  }
  emit(event);
}

export async function loadChat(id) {
  const chat = await api.getChat(id);
  if (!chat) throw new Error(t('chat.missing'));
  return adopt(chat);
}
export function adopt(chat) {
  chat.messages ||= [];
  state.open.set(chat.id, chat);
  for (const [key, approval] of state.approvals) if (approval.chatId === chat.id) state.approvals.delete(key);
  for (const approval of chat.pending || []) state.approvals.set(approval.id, approval);
  return chat;
}

export const approvalsFor = (chatId) => [...state.approvals.values()].filter((a) => a.chatId === chatId);
export const isReady = (engine) => state.engines[engine]?.status === 'ready';
export const anyReady = () => isReady('chatgpt') || isReady('claude');

export function currentEngine(chatId) {
  if (!chatId) return state.settings.engine || 'chatgpt';
  return state.picked.get(chatId) || state.open.get(chatId)?.engine || state.settings.engine || 'chatgpt';
}
export function pickEngine(chatId, engine) {
  if (chatId) state.picked.set(chatId, engine);
  else saveSettings({ engine }).catch(() => {});
  emit({ type: 'engine-picked', chatId, engine });
}

export async function saveSettings(partial) {
  Object.assign(state.settings, partial);
  const saved = await api.saveSettings(partial);
  if (saved) Object.assign(state.settings, saved);
  setLang(state.settings.lang);
  emit({ type: 'settings', changed: Object.keys(partial) });
}

export async function findUpdate() {
  const found = await api.checkUpdate();
  state.update = found.available ? { version: found.version, progress: null } : null;
  emit({ type: 'update' });
  return found;
}
/** Качає й ставить нову версію; програма закриється і відкриється сама. */
export async function startUpdate() {
  try { await api.installUpdate(); } catch (error) {
    if (state.update) state.update.progress = null;
    emit({ type: 'update' });
    throw error;
  }
}

/** Надсилає повідомлення; показує його одразу, не чекаючи мотора. */
export async function sendMessage(chatId, { text, files = [] }) {
  const chat = state.open.get(chatId) || (await loadChat(chatId));
  const engine = currentEngine(chatId);
  const temp = { id: `local-${Date.now()}`, local: true, role: 'user', engine: null, text, files, steps: [], error: null, time: new Date().toISOString() };
  // Мотор замінює невдалу спробу новою, тож прибираємо її й тут.
  const [asked, failed] = chat.messages.slice(-2);
  const replaced = failed?.error && !failed.text && asked?.role === 'user' && asked.text === text.trim() ? chat.messages.splice(-2) : [];
  chat.messages.push(temp);
  chat.busy = true;
  emit({ type: 'sent', chatId });
  try {
    const message = await api.send({ chatId, text, files: files.map((f) => f.path), engine });
    if (message) upsert(chat, message);
    else temp.local = false;
    chat.engine = engine;
    state.picked.delete(chatId);
    emit({ type: 'message', chatId, message });
  } catch (error) {
    chat.messages = [...chat.messages.filter((m) => m !== temp), ...replaced];
    chat.busy = false;
    emit({ type: 'sent', chatId });
    throw error;
  }
}

/* Чернетки переживають перехід між екранами й перезапуск. */
const DRAFTS = 'maria.drafts';
let drafts = {};
try { drafts = JSON.parse(localStorage.getItem(DRAFTS)) || {}; } catch { /* порожньо */ }

export const getDraft = (key) => drafts[key] || { text: '', files: [] };
export function setDraft(key, draft) {
  if (draft.text || draft.files.length) drafts[key] = draft;
  else delete drafts[key];
  try { localStorage.setItem(DRAFTS, JSON.stringify(drafts)); } catch { /* сховище недоступне */ }
}
/** Додає текст або файли в чернетку, навіть якщо її поле зараз не на екрані. */
export function addToDraft(key, { text = '', files = [] }) {
  const draft = getDraft(key);
  const glue = draft.text && text && !/\s$/.test(draft.text) ? ' ' : '';
  setDraft(key, { text: draft.text + glue + text, files: [...draft.files, ...files] });
  emit({ type: 'draft', key });
}

/** План: перед записом перечитуємо, бо ШІ міг змінити його паралельно. */
export async function changePlan(mutate) {
  const items = mutate(await api.getPlan());
  await api.savePlan(items);
  return items;
}
