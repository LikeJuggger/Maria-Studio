// Поле вводу: текст, файли, голос, вибір ШІ, надсилання.
import { h, fill, autosize } from './dom.js';
import { icon } from './icons.js';
import { t, clock } from './i18n.js';
import { ENGINES, api, state, on, isReady, currentEngine, pickEngine, getDraft, setDraft, addToDraft } from './store.js';
import { attempt, fail, reason, toast } from './overlay.js';
import { connectDialog } from './engines.js';
import { Recorder, transcribe } from './voice.js';
import { Wave } from './wave.js';

const VIDEO_LINK = /^(https?:\/\/)?((www|m|vm|vt)\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/\S+$/i;
export const videoLink = (text) => {
  const s = text.trim();
  if (!VIDEO_LINK.test(s)) return null;
  return /^https?:/i.test(s) ? s : `https://${s}`;
};

/** Поле, у яке летять кинуті на вікно файли. */
export let activeComposer = null;

function engineSwitch(chatId) {
  const el = h('div.switch', { role: 'radiogroup', 'aria-label': t('composer.engine') });
  const ids = Object.keys(ENGINES);
  const choose = (id) => {
    if (isReady(id)) pickEngine(chatId, id);
    else connectDialog(id, () => pickEngine(chatId, id));
  };
  function render() {
    const current = currentEngine(chatId);
    const focused = el.contains(document.activeElement);
    fill(el, ids.map((id) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(id === current), tabIndex: id === current ? 0 : -1,
      class: isReady(id) ? '' : 'is-off',
      title: t(isReady(id) ? 'composer.engineHint' : 'engine.connect', { name: ENGINES[id] }),
      onclick: () => choose(id),
    }, ENGINES[id])));
    if (focused) el.querySelector('[aria-checked=true]').focus();
  }
  el.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    choose(ids.find((id) => id !== currentEngine(chatId)));
  });
  render();
  const off = on((e) => {
    if (['engine', 'engine-picked', 'settings', 'chats'].includes(e.type)) render();
  });
  return { el, destroy: off };
}

function fileChip(file, onremove) {
  const thumb = file.kind === 'image' ? h('img', { src: file.url, alt: '' }) : icon({ video: 'reel', audio: 'sound' }[file.kind] || 'file');
  return h('li.chip', { class: file.kind === 'image' ? 'has-image' : '' }, thumb, h('span', { title: file.name }, file.name),
    h('button', { type: 'button', 'aria-label': t('composer.removeFile', { name: file.name }), title: t('composer.remove'), onclick: onremove }, icon('close', 14)));
}

/**
 * key: ключ чернетки; chatId: розмова або null на старті;
 * onsend({text, files}); onlink(url) для голого посилання на відео; onkey() на кожен удар клавіші
 */
export function createComposer({ key, chatId = null, big = false, onsend, onlink, onkey }) {
  const field = h('textarea', { rows: big ? 3 : 1, 'aria-label': t('composer.label'), placeholder: t(big ? 'composer.placeholderBig' : 'composer.placeholder') });
  const chips = h('ul.chips', { hidden: true });
  const main = h('button.send', { type: 'button' });
  const attach = h('button.icon-button', { type: 'button', title: t('composer.attach'), 'aria-label': t('composer.attach') }, icon('clip'));
  const mic = h('button.icon-button', { type: 'button', title: t('composer.voice'), 'aria-label': t('composer.voice') }, icon('mic'));
  const engines = engineSwitch(chatId);
  const write = h('div.composer-write', chips, field, h('div.composer-bar', attach, engines.el, h('span.spacer'), mic, main));
  const voice = h('div.composer-voice', { hidden: true });
  const el = h('div.composer', { class: big ? 'is-big' : '' }, write, voice);
  let files = [];
  let recorder = null;
  let sending = false;
  let alive = true;
  const maxHeight = () => Math.max(120, innerHeight * 0.34);

  const busy = () => Boolean(chatId && state.open.get(chatId)?.busy);
  const bareLink = () => (onlink && !files.length ? videoLink(field.value) : null);
  const save = () => setDraft(key, { text: field.value, files });

  function restore() {
    const draft = getDraft(key);
    field.value = draft.text;
    files = [...draft.files];
    refresh();
  }

  function refresh() {
    chips.hidden = !files.length;
    fill(chips, files.map((file) => fileChip(file, () => { files = files.filter((f) => f !== file); save(); refresh(); field.focus(); })));
    autosize(field, maxHeight());
    refreshButton();
  }

  function refreshButton() {
    const mode = busy() ? 'stop' : bareLink() ? 'link' : 'send';
    main.disabled = sending || (mode === 'send' && !field.value.trim() && !files.length);
    if (main.dataset.mode === mode) return;
    main.dataset.mode = mode;
    const label = t({ stop: 'composer.stop', link: 'composer.analyze', send: 'composer.send' }[mode]);
    main.title = label;
    main.setAttribute('aria-label', label);
    fill(main, mode === 'link' ? h('span', label) : icon(mode));
  }

  async function submit() {
    const text = field.value.trim();
    if (busy() || sending || (!text && !files.length)) return;
    const engine = currentEngine(chatId);
    if (!isReady(engine)) return connectDialog(engine, () => alive && submit());
    const link = bareLink();
    const sent = { text, files };
    sending = true;
    refreshButton();
    // Чернетку прибираємо одразу, а якщо не надіслалось, повертаємо на місце.
    setDraft(key, { text: '', files: [] });
    if (!link) { field.value = ''; files = []; refresh(); }
    try {
      await (link ? onlink(link) : onsend(sent));
    } catch (error) {
      fail(error);
      const now = getDraft(key);
      setDraft(key, { text: [sent.text, now.text].filter(Boolean).join('\n'), files: [...sent.files, ...now.files] });
      if (alive) restore();
    } finally {
      sending = false;
      if (alive) refreshButton();
    }
  }

  async function addFiles(list) {
    const fresh = Array.from(list);
    if (!fresh.length) return;
    const added = await attempt(() => api.importFiles(fresh));
    if (added?.length) addToDraft(key, { files: added });
    field.focus();
  }

  async function pick() {
    const picked = await attempt(() => api.pickFiles());
    if (picked?.length) addToDraft(key, { files: picked });
    field.focus();
    return picked?.length || 0;
  }

  attach.onclick = pick;
  main.onclick = () => (busy() ? attempt(() => api.stop(chatId)) : submit());
  field.addEventListener('input', () => { save(); autosize(field, maxHeight()); refreshButton(); onkey?.(); });
  field.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (busy() && field.value.trim()) toast(t('composer.wait'));
    else submit();
  });
  field.addEventListener('paste', (e) => {
    const pasted = [...(e.clipboardData?.files || [])];
    if (!pasted.length) return;
    e.preventDefault();
    addFiles(pasted);
  });
  write.addEventListener('pointerdown', (e) => {
    if (e.target === write || e.target.classList.contains('composer-bar')) { e.preventDefault(); field.focus(); }
  });

  /* Голос */
  let wave = null;
  let tick = 0;
  function closeVoice() {
    clearInterval(tick);
    wave?.destroy();
    wave = null;
    recorder = null;
    voice.hidden = true;
    write.hidden = false;
    autosize(field, maxHeight());
    field.focus();
  }
  async function record() {
    if (recorder) return;
    const active = new Recorder();
    recorder = active;
    wave = new Wave({ mode: 'live', step: 5, className: 'voice-wave' });
    try {
      await active.start((level) => wave?.push(level));
    } catch (error) {
      closeVoice();
      return fail(error);
    }
    if (!alive || active.cancelled) return;
    const time = h('span.voice-time', '0:00');
    const cancel = h('button.quiet', { type: 'button', onclick: () => { active.cancel(); closeVoice(); } }, t('common.cancel'));
    const done = h('button.primary', { type: 'button', onclick: finish }, t('voice.done'));
    fill(voice, wave.el, h('div.voice-bar', h('span.voice-dot'), time, h('span.spacer'), cancel, done));
    write.hidden = true;
    voice.hidden = false;
    done.focus();
    tick = setInterval(() => { time.textContent = clock(active.seconds); }, 250);
  }
  async function finish() {
    if (!recorder?.recording) return;
    clearInterval(tick);
    recognise(await recorder.stop());
  }
  async function recognise(buffer) {
    wave?.destroy();
    wave = new Wave({ mode: 'busy', step: 5, className: 'voice-wave' });
    if (alive) fill(voice, wave.el, h('div.voice-bar', h('span.voice-status', { role: 'status' }, t('voice.working'))));
    try {
      await transcribe(buffer, key);
      if (alive) closeVoice();
    } catch (error) {
      if (!alive) return fail(error);
      wave?.destroy();
      wave = null;
      fill(voice, h('p.voice-error', { role: 'alert' }, reason(error)), h('div.voice-bar', h('span.spacer'),
        h('button.quiet', { type: 'button', onclick: closeVoice }, t('voice.drop')),
        h('button.primary', { type: 'button', onclick: () => recognise(buffer) }, t('common.retry'))));
    }
  }
  mic.onclick = record;
  voice.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && recorder?.recording) { recorder.cancel(); closeVoice(); }
  });

  const off = on((e) => {
    if (e.type === 'draft' && e.key === key) restore();
    if (e.type === 'speech') {
      const status = voice.querySelector('.voice-status');
      const known = typeof e.progress === 'number';
      if (status) status.textContent = e.status === 'downloading' ? t(known ? 'voice.downloading' : 'voice.downloadingStart', { n: Math.round(e.progress) }) : t('voice.working');
    }
    if (['chats', 'sent', 'message', 'delta'].includes(e.type)) refreshButton();
  });

  restore();
  // Ширина змінилась або поле щойно показали: висоту рахуємо наново.
  let width = 0;
  const fit = new ResizeObserver(() => { if (field.clientWidth !== width) { width = field.clientWidth; if (width) autosize(field, maxHeight()); } });
  fit.observe(field);

  const self = {
    el, addFiles, record, pick,
    focus: () => field.focus(),
    setText(text) { field.value = text; save(); refresh(); field.focus(); },
    get text() { return field.value; },
    destroy() {
      alive = false;
      off();
      fit.disconnect();
      engines.destroy();
      clearInterval(tick);
      // Пішла на інший екран посеред запису: сказане все одно ляже в чернетку.
      if (recorder?.recording) recorder.stop().then((buffer) => transcribe(buffer, key)).catch(fail);
      else recorder?.cancel();
      wave?.destroy();
      if (activeComposer === self) activeComposer = null;
    },
  };
  activeComposer = self;
  return self;
}
