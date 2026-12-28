// Файли в розмові: велике прев'ю та дві зрозумілі кнопки.
import { h, fill } from './dom.js';
import { icon } from './icons.js';
import { t, clock, fileSize } from './i18n.js';
import { api } from './store.js';
import { attempt, lightbox, toast } from './overlay.js';
import { Wave } from './wave.js';

const PEAKS = 110;

async function peaksOf(url) {
  const data = await (await fetch(url)).arrayBuffer();
  const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(data);
  const samples = audio.getChannelData(0);
  const size = Math.max(1, Math.floor(samples.length / PEAKS));
  const peaks = Array.from({ length: PEAKS }, (_, i) => {
    let max = 0;
    for (let j = i * size; j < (i + 1) * size && j < samples.length; j += 4) max = Math.max(max, Math.abs(samples[j]));
    return max;
  });
  const top = Math.max(...peaks, 0.01);
  return peaks.map((p) => Math.max(0.03, p / top));
}

/** Аудіо грає по кривій: клік або стрілки перемотують. */
function audioPlayer(file) {
  const audio = h('audio', { src: file.url, preload: 'metadata' });
  const wave = new Wave({ mode: 'progress', step: 6, className: 'audio-wave' });
  const time = h('span.audio-time');
  const button = h('button.audio-play', { type: 'button' });
  const seek = h('div.audio-seek', { role: 'slider', tabIndex: 0, 'aria-label': t('file.seek'), 'aria-valuemin': 0 }, wave.el);
  const length = () => (Number.isFinite(audio.duration) ? audio.duration : 0);
  const paint = () => {
    wave.set(length() ? audio.currentTime / length() : 0);
    time.textContent = `${clock(audio.currentTime)} / ${clock(length())}`;
    seek.setAttribute('aria-valuemax', Math.round(length()));
    seek.setAttribute('aria-valuenow', Math.round(audio.currentTime));
    seek.setAttribute('aria-valuetext', clock(audio.currentTime));
  };
  const face = () => {
    const label = t(audio.paused ? 'file.play' : 'file.pause');
    fill(button, icon(audio.paused ? 'play' : 'pause'));
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  let frame;
  const loop = () => { paint(); if (!audio.paused) frame = requestAnimationFrame(loop); };
  audio.addEventListener('play', () => { face(); cancelAnimationFrame(frame); loop(); });
  for (const name of ['pause', 'ended']) audio.addEventListener(name, face);
  for (const name of ['loadedmetadata', 'durationchange', 'seeked']) audio.addEventListener(name, paint);
  button.onclick = () => (audio.paused ? audio.play().catch(() => toast(t('file.broken'), { bad: true })) : audio.pause());
  const to = (x) => { if (length()) audio.currentTime = Math.max(0, Math.min(length() - 0.05, x)); };
  const byPointer = (e) => { const r = seek.getBoundingClientRect(); to(((e.clientX - r.left) / r.width) * length()); };
  seek.addEventListener('pointerdown', (e) => { seek.setPointerCapture(e.pointerId); byPointer(e); });
  seek.addEventListener('pointermove', (e) => { if (e.buttons) byPointer(e); });
  seek.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (by) { e.preventDefault(); to(audio.currentTime + by); }
  });
  peaksOf(file.url).then((peaks) => { wave.levels = peaks; wave.draw(); }).catch(() => {});
  face();
  paint();
  return { el: h('div.audio', button, seek, time, audio), destroy: () => { audio.pause(); wave.destroy(); } };
}

/** Файл-результат від ШІ. */
export function fileResult(file) {
  let player = null;
  let preview;
  const missing = () => preview.replaceWith(h('p.file-missing', icon('warn', 18), t('file.broken')));
  if (file.kind === 'image') {
    preview = h('button.file-image', { type: 'button', 'aria-label': t('file.zoom', { name: file.name }), onclick: () => lightbox(file) }, h('img', { src: file.url, alt: file.name, onerror: missing }));
  } else if (file.kind === 'video') {
    preview = h('video', { src: file.url, controls: true, preload: 'metadata', playsInline: true, onerror: missing });
  } else if (file.kind === 'audio') {
    player = audioPlayer(file);
    preview = player.el;
  } else {
    preview = h('button.file-doc', { type: 'button', onclick: () => attempt(() => api.openFile(file.path)) }, icon('file', 24), h('span.file-name', { title: file.name }, file.name), h('span.file-size', t('file.open')));
  }
  const save = h('button.secondary', { type: 'button', onclick: async () => {
    if (await attempt(() => api.saveAs(file.path))) toast(t('file.saved'));
  } }, icon('save', 18), t('file.save'));
  const show = h('button.quiet', { type: 'button', onclick: () => attempt(() => api.showInFolder(file.path)) }, icon('folder', 18), t('file.show'));
  const el = h(`figure.file.is-${file.kind}`, preview,
    h('figcaption', file.kind === 'doc' ? null : h('span.file-name', { title: file.name }, file.name), file.size ? h('span.file-size', fileSize(file.size)) : null,
      h('div.file-actions', save, show)));
  return { el, destroy: () => player?.destroy() };
}

/** Вкладення людини: компактніше, без кнопок. */
export function attachment(file) {
  if (file.kind === 'image') return h('button.att-image', { type: 'button', 'aria-label': t('file.zoom', { name: file.name }), onclick: () => lightbox(file) }, h('img', { src: file.url, alt: file.name }));
  return h('button.att-file', { type: 'button', title: file.name, onclick: () => attempt(() => api.openFile(file.path)) }, icon({ video: 'reel', audio: 'sound' }[file.kind] || 'file'), h('span', file.name));
}
