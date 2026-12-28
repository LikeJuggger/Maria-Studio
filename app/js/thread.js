// Стрічка розмови з полем вводу. Однакова для чату й розбору рілса.
import { h, fill, copyText } from './dom.js';
import { icon } from './icons.js';
import { t, plural } from './i18n.js';
import { ENGINES, api, state, on, approvalsFor, sendMessage } from './store.js';
import { renderMarkdown } from './markdown.js';
import { attachment, fileResult } from './media.js';
import { createComposer } from './composer.js';
import { attempt, toast } from './overlay.js';
import { Wave } from './wave.js';

function userMessage(message) {
  const files = message.files || [];
  const el = h('article.message.is-user', { class: message.local ? 'is-new' : '', 'aria-label': t('chat.you') },
    files.length ? h('div.attachments', files.map(attachment)) : null,
    message.text ? h('div.bubble', message.text) : null);
  return { el, update() {}, destroy() {} };
}

/** Відповідь оновлюється частинами, щоб відео не перезавантажувалось, поки дописується текст. */
function assistantMessage(message, { onTime, onretry }) {
  const note = h('p.engine-note', { hidden: true });
  const stepsHead = h('summary');
  const stepsList = h('ol');
  const steps = h('details.steps', { hidden: true }, stepsHead, stepsList);
  const text = h('div.prose');
  const filesBox = h('div.results', { hidden: true });
  const errorBox = h('div.trouble', { hidden: true, role: 'alert' });
  const copy = h('button.quiet.message-copy', { type: 'button', hidden: true, onclick: async () => { await copyText(message.text); toast(t('common.copied')); } }, icon('copy', 16), t('common.copy'));
  const el = h('article.message.is-assistant', { 'aria-label': ENGINES[message.engine] || t('chat.assistant') }, note, steps, text, filesBox, errorBox, copy);
  const players = new Map();
  const seen = {};
  let stepWave = null;
  const changed = (name, value) => { const same = seen[name] === value; seen[name] = value; return !same; };

  function update({ live, last, switched }) {
    note.hidden = !switched;
    if (switched) note.textContent = t('chat.switched', { name: ENGINES[message.engine] });

    const list = message.steps || [];
    const current = live ? list.findLast((s) => !s.done) : null;
    if (changed('steps', JSON.stringify([list, live]))) {
      steps.hidden = !list.length;
      stepWave?.destroy();
      stepWave = current ? new Wave({ mode: 'busy', step: 4, className: 'step-wave' }) : null;
      fill(stepsHead, stepWave ? stepWave.el : icon('check', 16), h('span', current ? current.label : plural('chat.steps', list.length)), icon('down', 16));
      fill(stepsList, list.map((s) => h('li', { class: s.done || !live ? 'is-done' : '' }, s.done || !live ? icon('check', 16) : h('span.step-dot'), h('span', s.label))));
    }
    if (changed('text', message.text)) fill(text, renderMarkdown(message.text, { onTime }));

    const files = message.files || [];
    for (const file of files) {
      if (players.has(file.path)) continue;
      const view = fileResult(file);
      players.set(file.path, view);
      filesBox.append(view.el);
    }
    for (const [path, view] of players) {
      if (files.some((f) => f.path === path)) continue;
      view.destroy();
      view.el.remove();
      players.delete(path);
    }
    filesBox.hidden = !files.length;

    if (changed('error', `${message.error}|${last}`)) {
      errorBox.hidden = !message.error;
      fill(errorBox, message.error ? [icon('warn'), h('p', message.error), last && onretry ? h('button.secondary', { type: 'button', onclick: onretry }, t('common.retry')) : null] : null);
    }
    copy.hidden = live || !message.text || files.length > 0 || Boolean(message.error);
  }
  return { el, update, destroy() { stepWave?.destroy(); players.forEach((p) => p.destroy()); } };
}

function approvalCard(approval) {
  const answer = (value) => () => {
    card.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    api.answerApproval(approval.id, value).catch((error) => {
      card.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      toast(error.message, { bad: true });
    });
  };
  const card = h('section.approval', { 'aria-label': t('approval.label'), role: 'group' },
    h('h3', icon('hand'), approval.title),
    approval.detail ? h('p.approval-detail', { tabIndex: 0 }, approval.detail) : null,
    h('div.approval-actions',
      h('button.primary', { type: 'button', onclick: answer('once') }, t('approval.once')),
      h('button.secondary', { type: 'button', onclick: answer('session') }, t('approval.session')),
      h('button.quiet', { type: 'button', onclick: answer('no') }, t('approval.no'))));
  return card;
}

/**
 * options: onTime(seconds) для таймкодів, onretry() якщо повторювати треба не повідомлення,
 * fromTop: відкрити на початку; extra(chat) -> вузол під останньою відповіддю
 */
export function createThread(chatId, { onTime, onretry, extra, fromTop = false } = {}) {
  const chat = () => state.open.get(chatId);
  const list = h('div.messages');
  const waitWave = new Wave({ mode: 'busy', step: 5, className: 'wait-wave' });
  const waiting = h('div.waiting', { hidden: true, role: 'status' }, waitWave.el, h('span', t('chat.thinking')));
  const approvals = h('div.approvals');
  const extraBox = h('div.extra');
  const column = h('div.column', list, waiting, approvals, extraBox);
  const toBottom = h('button.to-bottom', { type: 'button', hidden: true, title: t('chat.toBottom'), 'aria-label': t('chat.toBottom') }, icon('down'));
  const scroller = h('div.scroller', { tabIndex: -1 }, column);
  const composer = createComposer({ key: chatId, chatId, onsend: (draft) => { stick = true; return sendMessage(chatId, draft); } });
  const el = h('div.thread', scroller, h('div.dock', toBottom, composer.el));
  const nodes = new Map();
  let stick = !fromTop;
  let frame = 0;
  let extraKey;

  function retryMessage() {
    const last = chat().messages.findLast((m) => m.role === 'user');
    if (last) { stick = true; attempt(() => sendMessage(chatId, { text: last.text, files: last.files || [] })); }
  }

  function render() {
    frame = 0;
    const data = chat();
    if (!data) return;
    const { messages, busy } = data;
    const keep = new Set(messages.map((m) => m.id));
    for (const [id, node] of nodes) {
      if (keep.has(id)) continue;
      node.destroy();
      node.el.remove();
      nodes.delete(id);
    }
    const canRetry = onretry || (messages.some((m) => m.role === 'user') ? retryMessage : null);
    let previous = null;
    messages.forEach((message, i) => {
      let node = nodes.get(message.id);
      if (!node) {
        node = message.role === 'user' ? userMessage(message) : assistantMessage(message, { onTime, onretry: canRetry });
        nodes.set(message.id, node);
      }
      if (list.children[i] !== node.el) list.insertBefore(node.el, list.children[i] || null);
      const last = i === messages.length - 1;
      const isAnswer = message.role === 'assistant';
      node.update({ live: busy && last && isAnswer, last, switched: isAnswer && Boolean(previous && message.engine && previous !== message.engine) });
      if (isAnswer && message.engine) previous = message.engine;
    });

    const asks = approvalsFor(chatId);
    const askKey = asks.map((a) => a.id).join();
    if (approvals.dataset.key !== askKey) {
      approvals.dataset.key = askKey;
      fill(approvals, asks.map(approvalCard));
    }
    const tail = messages.at(-1);
    const quiet = !tail || tail.role === 'user' || (!tail.text && !tail.steps?.some((s) => !s.done));
    const wait = Boolean(busy && quiet && !asks.length && data.reel?.status !== 'error');
    if (waiting.hidden === wait) { waiting.hidden = !wait; waitWave.run(); }

    const more = extra?.(data) || null;
    if (extraKey !== Boolean(more)) { extraKey = Boolean(more); fill(extraBox, more); }
  }
  const schedule = () => { frame ||= requestAnimationFrame(render); };

  const down = () => { scroller.scrollTop = scroller.scrollHeight; };
  // Людина прокрутила вгору: не смикаємо її вниз, лише показуємо кнопку.
  scroller.addEventListener('scroll', () => {
    const away = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    stick = away < 60 && (stick || !fromTop || chat().messages.some((m) => m.role === 'user'));
    toBottom.hidden = away < 240;
  });
  toBottom.onclick = () => { stick = true; down(); composer.focus(); };
  const grow = new ResizeObserver(() => { if (stick) down(); });
  grow.observe(column);
  grow.observe(scroller);

  const off = on((e) => {
    if (e.chatId === chatId || ['chats', 'approval', 'approval-done'].includes(e.type)) schedule();
  });
  render();
  return {
    el, composer,
    resend: (message) => { stick = true; return sendMessage(chatId, { text: message.text, files: message.files || [] }); },
    send: (text) => { stick = true; return attempt(() => sendMessage(chatId, { text })); },
    destroy() {
      off();
      cancelAnimationFrame(frame);
      grow.disconnect();
      waitWave.destroy();
      nodes.forEach((n) => n.destroy());
      composer.destroy();
    },
  };
}
