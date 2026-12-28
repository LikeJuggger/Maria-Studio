// Розбір рілса: список і сам розбір (відео поруч із розмовою).
import { h, fill } from '../dom.js';
import { icon } from '../icons.js';
import { t, clock, when } from '../i18n.js';
import { api, state, on, loadChat } from '../store.js';
import { attempt, fail, toast } from '../overlay.js';
import { videoLink } from '../composer.js';
import { createThread } from '../thread.js';
import { Wave } from '../wave.js';
import { chatTitle } from './chat.js';
import { openReel } from './home.js';
import { go } from '../router.js';

async function pickVideo() {
  const files = await attempt(() => api.pickFiles());
  if (!files?.length) return null;
  const video = files.find((f) => f.kind === 'video');
  if (!video) toast(t('reel.notVideo'), { bad: true });
  return video || null;
}
async function importVideo(list) {
  const files = await attempt(() => api.importFiles([...list]));
  const video = files?.find((f) => f.kind === 'video');
  if (files && !video) toast(t('reel.notVideo'), { bad: true });
  return video || null;
}

export function reelsView() {
  const input = h('input', { type: 'text', inputMode: 'url', id: 'reel-url', placeholder: 'https://www.instagram.com/reel/…', autocomplete: 'off', spellcheck: false });
  const error = h('p.field-error', { hidden: true, role: 'alert', id: 'reel-url-error' });
  const analyze = h('button.primary', { type: 'submit' }, t('reel.analyze'));
  const attach = h('button.secondary', { type: 'button', onclick: async () => {
    const video = await pickVideo();
    if (video) attempt(() => openReel({ file: video.path }));
  } }, icon('reel'), t('reel.addFile'));
  const history = h('div.history');

  const form = h('form.reel-form', { noValidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const url = videoLink(input.value);
    error.hidden = Boolean(url);
    input.setAttribute('aria-invalid', String(!url));
    if (!url) { error.textContent = t('reel.badLink'); input.focus(); return; }
    analyze.disabled = true;
    try { await openReel({ url }); } catch (err) { fail(err); analyze.disabled = false; }
  } }, h('label', { htmlFor: 'reel-url' }, t('reel.lead')), h('div.reel-line', input, analyze), error, h('div.reel-or', h('span', t('reel.or')), attach));
  input.addEventListener('input', () => { error.hidden = true; input.removeAttribute('aria-invalid'); });

  function render() {
    const reels = state.chats.filter((c) => c.kind === 'reel');
    fill(history, reels.length ? [h('h2', t('reel.history')), h('ul.rows', reels.map((c) => h('li', h('button', { type: 'button', onclick: () => go(`reel/${c.id}`) },
      h('span.row-title', c.title || t('chat.untitled')), h('span.row-meta', c.busy ? t('reel.running') : when(c.updated))))))] : h('p.muted', t('reel.empty')));
  }
  render();
  const off = on((e) => { if (e.type === 'chats') render(); });
  return {
    el: h('div.page', h('div.page-inner.is-narrow', h('h1', t('nav.reels')), form, history)),
    ready: () => input.focus(),
    ondrop: async (list) => { const video = await importVideo(list); if (video) attempt(() => openReel({ file: video.path })); },
    destroy: off,
  };
}

const STAGES = ['opening', 'recording', 'preparing', 'analyzing'];

export async function reelView(id) {
  await loadChat(id);
  const chat = () => state.open.get(id);
  const title = chatTitle(id);
  const stage = h('div.stage');
  const words = h('details.transcript', { hidden: true }, h('summary', t('reel.transcript'), icon('down', 16)), h('ol'));
  const side = h('div.reel-side', stage, words);
  const progress = h('div.reel-progress');
  const talk = h('div.reel-talk');
  let video = null;
  let videoUrl = null;
  let wave = null;
  let stageWave = null;
  let progressKey = '';

  const jump = (seconds) => {
    if (!video) return;
    video.currentTime = seconds;
    video.play().catch(() => {});
  };
  const attachVideo = async (file) => { if (file) attempt(() => api.reelAttach(id, file.path)); };
  const retry = () => attempt(async () => { await api.reelRetry(id); await loadChat(id); render(); });
  const stopButton = () => {
    const button = h('button.secondary', { type: 'button', onclick: () => { button.disabled = true; attempt(() => api.stop(id)); } }, t('composer.stop'));
    return button;
  };

  const thread = createThread(id, {
    // Розбір читають з початку, тому не стрибаємо в кінець, поки немає запитань.
    fromTop: !chat().messages.some((m) => m.role === 'user'),
    onTime: jump,
    onretry: () => {
      const last = chat().messages.findLast((m) => m.role === 'user');
      return last ? attempt(() => thread.resend(last)) : retry();
    },
    extra: (data) => (data.reel?.status === 'done' && !data.busy && data.messages.some((m) => m.text) && !data.messages.some((m) => m.role === 'user')
      ? h('button.primary', { type: 'button', onclick: () => thread.send(t('reel.makePrompt')) }, t('reel.make')) : null),
  });
  talk.append(thread.el);

  function renderStage(reel) {
    if (reel.video) {
      if (videoUrl === reel.video.url) return;
      videoUrl = reel.video.url;
      stageWave?.destroy();
      video = h('video', { src: videoUrl, controls: true, playsInline: true, preload: 'metadata', 'aria-label': t('reel.video') });
      video.addEventListener('timeupdate', markLine);
      fill(stage, video);
    } else if (!stage.firstChild) {
      stageWave = new Wave({ mode: 'still', step: 7 });
      fill(stage, stageWave.el);
    }
  }
  function markLine() {
    if (!words.open) return;
    let now = null;
    for (const li of words.querySelectorAll('li')) {
      li.classList.remove('is-now');
      if (Number(li.dataset.t) <= video.currentTime + 0.05) now = li;
    }
    now?.classList.add('is-now');
  }
  function renderWords(reel) {
    const rows = reel.transcript || [];
    words.hidden = !rows.length;
    const list = words.querySelector('ol');
    if (list.children.length === rows.length) return;
    fill(list, rows.map((row) => h('li', { 'data-t': row.t }, h('button', { type: 'button', onclick: () => jump(row.t) }, h('span.time', clock(row.t)), h('span', row.text)))));
  }
  function renderProgress(reel) {
    const key = `${reel.status}|${reel.error}|${reel.stopped}`;
    if (key !== progressKey) {
      progressKey = key;
      wave?.destroy();
      wave = null;
      const attach = () => h('button.secondary', { type: 'button', onclick: async () => attachVideo(await pickVideo()) }, icon('reel'), t('reel.addFile'));
      if (reel.status === 'error') {
        fill(progress, h('div.reel-note', { role: 'alert' }, h('h2', t(reel.stopped ? 'reel.stopped' : 'reel.failed')), reel.stopped ? null : h('p', reel.error || t('error.unknown')),
          h('div.actions', h('button.primary', { type: 'button', onclick: retry }, t('common.retry')), attach())));
      } else if (reel.status === 'needs-play') {
        wave = new Wave({ mode: 'busy', step: 6, className: 'reel-wave' });
        fill(progress, h('div.reel-note', { role: 'status' }, h('h2', t('reel.needsPlay')), wave.el, h('p', t('reel.needsPlayText')), h('div.actions', stopButton(), attach())));
      } else {
        const known = typeof reel.progress === 'number';
        wave = new Wave({ mode: known ? 'progress' : 'busy', step: 6, className: 'reel-wave' });
        const at = STAGES.indexOf(reel.status);
        const steps = STAGES.filter((s) => reel.url || s === 'preparing' || s === 'analyzing');
        fill(progress, h('div.reel-note', wave.el, h('ol.stages', steps.map((s) => {
          const i = STAGES.indexOf(s);
          return h('li', { class: i < at ? 'is-done' : i === at ? 'is-now' : '', 'aria-current': i === at ? 'step' : null }, i < at ? icon('check', 18) : h('span.step-dot'), h('span', t(`reel.stage.${s}`)));
        })), h('p.muted', t('reel.background')), h('div.actions', stopButton())));
      }
    }
    if (typeof reel.progress === 'number' && wave && !['needs-play', 'error'].includes(reel.status)) {
      if (wave.mode !== 'progress') { wave.mode = 'progress'; }
      wave.set(reel.progress / 100);
    }
  }
  function render() {
    const data = chat();
    const reel = data?.reel;
    if (!reel) return;
    renderStage(reel);
    renderWords(reel);
    const talking = reel.status === 'done' || (reel.status === 'analyzing' && data.messages.some((m) => m.text));
    progress.hidden = talking;
    talk.hidden = !talking;
    if (!talking) renderProgress(reel);
    else { wave?.destroy(); wave = null; progressKey = ''; }
  }
  render();
  const off = on((e) => { if (e.chatId === id) render(); });
  return {
    el: h('div.chat', title.el, h('div.reel', side, progress, talk)),
    ready: () => { if (!talk.hidden) thread.composer.focus(); },
    // Поки розбору немає, кинутий файл означає «ось саме відео».
    ondrop: async (list) => (talk.hidden ? attachVideo(await importVideo(list)) : thread.composer.addFiles(list)),
    destroy() { off(); title.destroy(); thread.destroy(); wave?.destroy(); stageWave?.destroy(); video?.pause(); },
  };
}
