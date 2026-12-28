// Тренди: теми людини, правдивий поступ пошуку і звіт, де кожну тему можна одразу взяти в роботу.
import { h, fill } from '../dom.js';
import { icon } from '../icons.js';
import { t, plural, locale, clock } from '../i18n.js';
import { api, state, on, adopt, anyReady } from '../store.js';
import { attempt, fail, menu, reason } from '../overlay.js';
import { connectDialog } from '../engines.js';
import { Wave } from '../wave.js';
import { go } from '../router.js';
import { openReel } from './home.js';

const MAX = 6;
const EXAMPLES = ['drums', 'stage', 'coaching', 'adults'];
const STAGES = ['plan', 'instagram', 'youtube', 'authors', 'google', 'think'];

const POINTS = ['people', 'gap', 'angle'];

const short = (n) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: n < 1e4 || (n >= 1e6 && n < 1e7) ? 1 : 0 }).format(n);
const counted = (key, n) => (n < 1000 ? plural(key, n) : t(`${key}.many`, { n: short(n) }));
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** ШІ потрібен для пошуку й рілса: без нього спершу підключення, далі почате триває. */
const withEngine = (run) => (anyReady() ? run() : connectDialog(state.settings.engine, run));

/* Які теми розгорнуті, пам'ятаємо, поки звіт той самий. */
const opened = { report: null, ids: new Set() };

function times(x) {
  if (x < 1.75) return t('trends.times.half');
  if (x < 2.5) return t('trends.times.two');
  if (x < 3.5) return t('trends.times.three');
  if (x < 4.5) return t('trends.times.four');
  return plural('trends.times', Math.round(x));
}
/** Головний доказ: відео обігнало звичайні покази свого автора. Коли їх не знаємо, порівнюємо з підписниками. */
function reach({ views, usual, followers }) {
  if (usual > 0 && views / usual >= 1.5) return t('trends.overUsual', { times: times(views / usual) });
  const x = followers > 0 ? views / followers : 0;
  if (x < 1.2) return null;
  return x < 1.35 ? t('trends.overBit') : t('trends.overFollowers', { times: times(x) });
}

/** Поле тем: слова-мітки в одному рядку з вводом. */
function topicField(getTopics, change) {
  const id = 'trend-topic';
  const input = h('input', { type: 'text', id, autocomplete: 'off', maxLength: 60, 'aria-describedby': 'trend-topic-error' });
  const tokens = h('ul.topic-tokens');
  const box = h('div.topic-box', { onclick: (e) => { if (e.target === box || e.target === tokens) input.focus(); } }, tokens, input);
  const error = h('p.field-error', { id: 'trend-topic-error', role: 'alert', hidden: true });
  const full = h('p.muted', { hidden: true }, t('trends.full'));
  const examples = h('div.topic-examples');

  const complain = () => { error.textContent = t('trends.needTopic'); error.hidden = false; input.focus(); };
  function add(text) {
    const topics = [...getTopics()];
    for (const part of text.split(/[,;\n]/)) {
      const topic = part.trim().replace(/\s+/g, ' ').slice(0, 60);
      if (topic && topics.length < MAX && !topics.some((x) => same(x, topic))) topics.push(topic);
    }
    if (topics.length !== getTopics().length) change(topics);
    render();
  }
  function flush() { const text = input.value; input.value = ''; if (text.trim()) add(text); }
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      // Порожнє поле не перехоплюємо: тоді Enter запускає пошук, як у звичайній формі.
      if (input.value.trim()) { e.preventDefault(); flush(); }
    } else if (e.key === 'Backspace' && !input.value && getTopics().length) { change(getTopics().slice(0, -1)); render(); }
  });
  input.addEventListener('input', () => { error.hidden = true; if (/[,;]/.test(input.value)) flush(); });

  function render() {
    const topics = getTopics();
    const enough = topics.length >= MAX;
    fill(tokens, topics.map((topic) => h('li', h('span', { title: topic }, topic), h('button', { type: 'button', title: t('composer.remove'), 'aria-label': t('composer.removeFile', { name: topic }),
      onclick: () => { change(getTopics().filter((x) => x !== topic)); render(); input.focus(); } }, icon('close', 14)))));
    if (topics.length) error.hidden = true;
    input.hidden = enough;
    full.hidden = !enough;
    input.placeholder = t(topics.length ? 'trends.more' : 'trends.placeholder');
    const left = EXAMPLES.map((key) => t(`trends.example.${key}`)).filter((x) => !topics.some((y) => same(x, y)));
    examples.hidden = enough || !left.length;
    fill(examples, h('span.muted', t('trends.examples')), left.map((x) => h('button', { type: 'button', onclick: () => { add(x); input.focus(); } }, icon('plus', 16), x)));
  }
  render();
  return { el: h('div.field', h('label', { htmlFor: id }, t('trends.topics')), box, full, error, examples), input, render, flush, complain };
}

/** Лінія пошукового інтересу: одна нитка й крапка там, де зараз. Зміст повторено словами поруч. */
function sparkline(points) {
  const NS = 'http://www.w3.org/2000/svg';
  const [w, hgt, pad] = [132, 36, 5];
  const at = points.map((p, i) => [pad + (i / (points.length - 1)) * (w - pad * 2), hgt - pad - (Math.max(0, Math.min(100, p)) / 100) * (hgt - pad * 2)].map((x) => x.toFixed(1)));
  const node = (tag, props) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) el.setAttribute(k, v); return el; };
  const svg = node('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'spark', 'aria-hidden': 'true' });
  const [x, y] = at[at.length - 1];
  svg.append(node('path', { d: `M${at.map((p) => p.join(' ')).join('L')}` }), node('circle', { cx: x, cy: y, r: 4 }));
  return svg;
}
function searchLine({ query, change, points }) {
  const text = Math.abs(change) < 3 ? t('trends.google.same', { query })
    : t(change > 0 ? 'trends.google.up' : 'trends.google.down', { query, n: Math.round(Math.abs(change)) });
  return h('div.trend-search', points?.length > 1 ? sparkline(points) : null, h('p', text));
}

const SITES = { instagram: 'Instagram', youtube: 'YouTube' };
function videoRow(video) {
  const shape = video.site === 'youtube' ? 'is-wide' : '';
  const blank = () => h('span.trend-thumb', { class: shape }, icon('reel', 18));
  const thumb = video.thumb ? h('img.trend-thumb', { class: shape, src: video.thumb, alt: '', onerror: () => thumb.replaceWith(blank()) }) : blank();
  const name = String(video.author || '');
  const author = video.site === 'instagram' ? `@${name.replace(/^@/, '')}` : name;
  const views = counted('trends.views', video.views || 0);
  const over = [reach(video), video.growth > 0 ? t('trends.growth', { n: short(video.growth) }) : null].filter(Boolean);
  const source = [SITES[video.site], video.seconds > 0 ? clock(video.seconds) : null].filter(Boolean).join(', ');
  const { url } = video;
  const open = () => { if (/^https:\/\//.test(url || '')) window.open(url, '_blank', 'noopener'); };
  // Коли розібрати не можна, вибирати нема з чого: клік одразу відкриває відео.
  const row = h('button.trend-reel', { type: 'button', title: video.canAnalyze ? null : t('file.open'), 'aria-haspopup': video.canAnalyze ? 'menu' : null, onclick: () => (video.canAnalyze ? menu(row, [
    { label: t('reel.analyze'), icon: 'reel', onpick: () => attempt(() => openReel({ url })) },
    { label: t('file.open'), icon: 'link', onpick: open },
  ]) : open()) }, h('span.trend-cover', thumb),
  h('span.trend-who', h('strong', author), video.caption ? h('span.trend-caption', video.caption) : null, h('span.muted', source)),
  h('span.trend-numbers', h('strong', video.days == null ? views : video.days < 1 ? t('trends.viewsToday', { views }) : t('trends.viewsIn', { views, days: plural('trends.days', Math.round(video.days)) })),
    over.map((line) => h('span.muted', line))));
  return h('li', row);
}

/** Одна тема звіту. Перемальовується лише тоді, коли змінилась сама. */
function trendItem(first, onhide) {
  const el = h('li.trend');
  let item = first;
  let key = '';
  const isOpen = () => opened.ids.has(item.id);

  async function setHidden(hidden) {
    const before = item;
    paint({ ...item, hidden });
    el.querySelector(hidden ? '.trend-back' : '.trend-head')?.focus();
    try { await api.trendHide(item.id, hidden); onhide(item.id, { hidden }); } catch (error) { paint(before); fail(error); }
  }
  async function toPlan(button) {
    button.disabled = true;
    try {
      await api.trendPlan(item.id);
      onhide(item.id, { planned: true });
      paint({ ...item, planned: true });
      el.querySelector('.trend-planned')?.focus();
    } catch (error) { button.disabled = false; fail(error); }
  }
  const make = (button) => withEngine(async () => {
    button.disabled = true;
    try { go(`chat/${adopt(await api.trendMake(item.id)).id}`); } catch (error) { button.disabled = false; fail(error); }
  });

  function body() {
    const point = (name) => (item[name] ? [h('dt', t(`trends.${name}`)), h('dd', { class: `is-${name}` }, item[name])] : null);
    return h('div.trend-body', { id: `trend-${item.id}` },
      item.reels?.length ? h('ul.trend-reels', { class: item.reels.slice(0, 4).some((r) => r.site === 'youtube') ? 'has-wide' : '' }, item.reels.slice(0, 4).map(videoRow)) : null,
      item.search?.query && item.search.change != null ? searchLine(item.search) : null,
      POINTS.some((name) => item[name]) ? h('dl.trend-points', POINTS.map(point)) : null,
      h('div.actions',
        h('button.primary', { type: 'button', onclick: (e) => make(e.currentTarget) }, t('trends.make')),
        item.planned
          ? h('button.quiet.trend-planned', { type: 'button', title: t('trends.openPlan'), onclick: () => go('plan') }, icon('check', 18), t('trends.planned'))
          : h('button.secondary', { type: 'button', onclick: (e) => toPlan(e.currentTarget) }, t('trends.toPlan')),
        h('button.quiet', { type: 'button', onclick: () => setHidden(true) }, t('trends.hide'))));
  }
  function paint(next) {
    item = next;
    const now = JSON.stringify([item, isOpen()]);
    if (now === key) return;
    key = now;
    el.className = `trend${item.hidden ? ' is-hidden' : isOpen() ? ' is-open' : ''}`;
    if (item.hidden) {
      fill(el, h('span', { title: item.title }, item.title), h('button.quiet.trend-back', { type: 'button', 'aria-label': `${t('trends.back')}: ${item.title}`, onclick: () => setHidden(false) }, t('trends.back')));
      return;
    }
    const head = h('button.trend-head', { type: 'button', 'aria-expanded': String(isOpen()), onclick: () => {
      if (isOpen()) opened.ids.delete(item.id); else opened.ids.add(item.id);
      paint(item);
      el.querySelector('.trend-head').focus();
    } }, h('span.trend-title', item.title), item.state ? h('span.trend-state', t(`trends.state.${item.state}`)) : null, icon('down', 18));
    fill(el, h('h2', head), item.why ? h('p.trend-why', item.why) : null, isOpen() ? body() : null);
  }
  paint(first);
  return { el, paint };
}

export async function trendsView() {
  state.trends = await api.getTrends();
  let topics = [...(state.trends.topics || [])];
  let saving = Promise.resolve();
  let pending = 0;
  let editing = false;
  let starting = false;
  let wave = null;
  let runKey = '';
  let reportKey = '';
  let items = new Map();

  const refresh = h('button.secondary', { type: 'button', onclick: () => run() }, icon('retry', 18), t('trends.refresh'));
  const topBox = h('div');
  const errorBox = h('div', { role: 'alert' });
  const runBox = h('div.trend-run', { hidden: true });
  const reportBox = h('div');
  const data = () => state.trends;

  function accept(next) { if (next?.topics) { state.trends = next; render(); } }

  /* Теми зберігаються одразу, по черзі, щоб швидкі правки не обігнали одна одну. */
  function change(next) {
    topics = next;
    pending++;
    saving = saving.then(() => api.setTrendTopics(next)).then((saved) => { if (saved?.topics) data().topics = saved.topics; }).catch(fail).finally(() => { pending--; });
  }
  const field = topicField(() => topics, change);
  const find = h('button.primary', { type: 'submit' }, t('trends.find'));
  const done = h('button.quiet', { type: 'button', onclick: () => { field.flush(); editing = false; render(); topBox.querySelector('.link')?.focus(); } }, t('voice.done'));
  const form = h('form.topic-form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); run(); } }, field.el, h('div.actions', find, done));

  function edit() {
    editing = true;
    render();
    field.input.focus();
    topBox.scrollIntoView({ block: 'nearest' });
  }
  function run() {
    field.flush();
    if (!topics.length) { edit(); field.complain(); return; }
    withEngine(async () => {
      if (starting || data().running) return;
      starting = true;
      render();
      try {
        await saving;
        accept(await api.runTrends());
        editing = false;
      } catch (error) {
        state.trends = { ...data(), running: null, error: reason(error) };
      }
      starting = false;
      render();
    });
  }
  async function stop(button) {
    button.disabled = true;
    try { await api.stopTrends(); accept(await api.getTrends()); } catch (error) { button.disabled = false; fail(error); }
  }

  function renderTop() {
    const { report, running } = data();
    const busy = Boolean(running) || starting;
    refresh.hidden = busy || !report || editing;
    const showForm = !busy && (!report || editing || !topics.length);
    done.hidden = !report || !topics.length;
    if (showForm) {
      field.render();
      if (form.parentNode !== topBox) fill(topBox, report ? null : h('p.trend-lead', t('trends.lead')), form);
      return;
    }
    fill(topBox, h('p.muted', `${t('trends.topicsLine')} ${topics.join(', ')}. `, busy ? null : h('button.link', { type: 'button', onclick: edit }, t('trends.change'))));
  }

  function renderError() {
    const { error, running } = data();
    const text = !running && !starting && error ? String(error) : '';
    if (errorBox.dataset.text === text) return;
    errorBox.dataset.text = text;
    fill(errorBox, text ? h('div.trouble', icon('warn'), h('p', text), h('button.secondary', { type: 'button', onclick: run }, t('common.retry'))) : null);
  }

  function renderRun() {
    const running = data().running || (starting ? { stage: 'plan', done: 0, total: 0 } : null);
    runBox.hidden = !running;
    if (!running) { wave?.destroy(); wave = null; runKey = ''; return; }
    const known = running.total > 0 && running.done > 0;
    const now = `${running.stage}|${known}|${Boolean(data().running)}`;
    if (now !== runKey) {
      runKey = now;
      wave?.destroy();
      wave = new Wave({ mode: known ? 'progress' : 'busy', step: 6, className: 'reel-wave' });
      const at = STAGES.indexOf(running.stage);
      const button = h('button.secondary', { type: 'button', disabled: !data().running, onclick: () => stop(button) }, t('composer.stop'));
      fill(runBox, wave.el, h('ol.stages', STAGES.map((s, i) => h('li', { class: i < at ? 'is-done' : i === at ? 'is-now' : '', 'aria-current': i === at ? 'step' : null },
        i < at ? icon('check', 18) : h('span.step-dot'), h('span', t(`trends.stage.${s}`))))),
      h('p.muted', t('trends.background')), h('div.actions', button));
    }
    if (known) wave.set(running.done / running.total);
    const line = runBox.querySelector('.is-now span:last-child');
    if (line) line.textContent = running.total > 0 ? t('trends.stageOf', { stage: t(`trends.stage.${running.stage}`), n: running.done, total: running.total }) : t(`trends.stage.${running.stage}`);
  }

  function patch(id, change) {
    const report = data().report;
    if (report) report.items = report.items.map((i) => (i.id === id ? { ...i, ...change } : i));
  }
  function checked({ checked: c, note }) {
    const parts = ['pages', 'videos', 'authors', 'searches'].filter((k) => c?.[k] > 0).map((k) => counted(`trends.checked.${k}`, c[k]));
    return [parts.length ? h('p', `${t('trends.checked')} ${parts.join(', ')}.`) : null, note ? h('p', note) : null];
  }
  function weekly() {
    const button = h('button.toggle', { type: 'button', role: 'switch', 'aria-checked': String(Boolean(data().auto)), 'aria-labelledby': 'trend-weekly', onclick: async () => {
      const next = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(next));
      try { const saved = await api.setTrendAuto(next); data().auto = saved?.auto ?? next; } catch (error) { button.setAttribute('aria-checked', String(!next)); fail(error); }
    } });
    return h('div.setting', h('div', h('h3', { id: 'trend-weekly' }, t('trends.weekly')), h('p.muted', t('trends.weeklyHint'))), button);
  }

  function renderReport() {
    const { report } = data();
    if (!report) { reportKey = ''; items = new Map(); fill(reportBox); return; }
    const now = JSON.stringify([report.id, report.time, report.checked, report.note, report.items.map((i) => i.id)]);
    if (now === reportKey) {
      report.items.forEach((item) => items.get(item.id)?.paint(item));
      reportBox.querySelector('.toggle')?.setAttribute('aria-checked', String(Boolean(data().auto)));
      return;
    }
    reportKey = now;
    if (opened.report !== report.id) {
      opened.report = report.id;
      opened.ids = new Set(report.items.filter((i) => !i.hidden).slice(0, 1).map((i) => i.id));
    }
    items = new Map(report.items.slice(0, 5).map((item) => [item.id, trendItem(item, patch)]));
    const date = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(report.time));
    fill(reportBox, h('p.trend-date', t('trends.date', { date })),
      items.size ? h('ol.trend-list', [...items.values()].map((i) => i.el))
        : h('div.trend-none', h('h2', t('trends.none')), h('p', t('trends.noneText')), h('button.secondary', { type: 'button', onclick: edit }, t('trends.changeTopics'))),
      h('div.trend-checked', checked(report)), weekly());
  }

  function render() {
    renderTop();
    renderError();
    renderRun();
    renderReport();
  }
  render();

  const off = on((e) => {
    if (e.type !== 'trends') return;
    if (!pending && !editing && state.trends.topics) topics = [...state.trends.topics];
    render();
  });
  return {
    el: h('div.page', h('div.page-inner.trends', h('header.trends-head', h('h1', t('nav.trends')), refresh), topBox, errorBox, runBox, reportBox)),
    ready: () => {
      // Сповіщення «готові» своє зробило: на самому екрані воно лише закриває кнопки.
      const note = document.getElementById('toast');
      if (note.textContent === t('trends.ready')) note.className = '';
      if (!data().report && !data().running) field.input.focus();
    },
    destroy() { off(); field.flush(); wave?.destroy(); },
  };
}
