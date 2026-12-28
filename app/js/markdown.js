// Безпечний markdown: будує DOM-вузли, нічого не вставляє як HTML.
import { h, copyText } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

const INLINE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|!?\[([^\]\n]*)\]\(<?([^\s)>]+)>?(?:\s+"[^"]*")?\)|\*([^\s*](?:[^*\n]*[^\s*])?)\*|(?<![\p{L}\d_])_([^\s_](?:[^_\n]*[^\s_])?)_(?![\p{L}\d_])|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"»])/gu;
const TIMECODE = /(?<![\d:])(\d{1,2}):([0-5]\d)(?![\d:])/g;

function plain(out, text, opts) {
  if (!opts.onTime) return out.append(text);
  let last = 0;
  for (const m of text.matchAll(TIMECODE)) {
    out.append(text.slice(last, m.index));
    const seconds = Number(m[1]) * 60 + Number(m[2]);
    out.append(h('button.timecode', { type: 'button', title: t('reel.jump'), onclick: () => opts.onTime(seconds) }, m[0]));
    last = m.index + m[0].length;
  }
  out.append(text.slice(last));
}

function link(href, label) {
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
}

function inline(out, text, opts) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(out, text.slice(last, m.index), opts);
    last = m.index + m[0].length;
    const nest = (tag, inner) => out.append(inline(h(tag), inner, opts));
    if (m[2] !== undefined) out.append(h('code', m[2].trim() || m[2]));
    else if (m[3] !== undefined) nest('strong', m[3]);
    else if (m[4] !== undefined) nest('strong', m[4]);
    else if (m[5] !== undefined) nest('s', m[5]);
    else if (m[7] !== undefined) {
      if (/^https?:\/\//i.test(m[7])) out.append(link(m[7], m[6] || m[7]));
      else inline(out, m[6] || m[7], opts);
    } else if (m[8] !== undefined) nest('em', m[8]);
    else if (m[9] !== undefined) nest('em', m[9]);
    else if (m[10] !== undefined) out.append(link(m[10], m[10].replace(/^https?:\/\/(www\.)?/, '')));
  }
  plain(out, text.slice(last), opts);
  return out;
}

function lines(out, rows, opts) {
  rows.forEach((row, i) => {
    if (i) out.append(h('br'));
    inline(out, row.replace(/\s+$/, ''), opts);
  });
  return out;
}

const ITEM = /^(\s*)([-*+•]|\d{1,9}[.)])\s+(.*)$/;
const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

function codeBlock(code, lang) {
  const copy = h('button.quiet', { type: 'button', onclick: async () => {
    await copyText(code);
    copy.lastChild.textContent = t('common.copied');
    setTimeout(() => { copy.lastChild.textContent = t('common.copy'); }, 1500);
  } }, icon('copy', 16), h('span', t('common.copy')));
  return h('div.code', h('div.code-head', h('span', lang || t('common.code')), copy), h('pre', { tabIndex: 0 }, h('code', code)));
}

function list(rows, opts) {
  const first = rows[0].match(ITEM);
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const el = h(ordered ? 'ol' : 'ul');
  if (ordered && parseInt(first[2], 10) !== 1) el.start = parseInt(first[2], 10);
  let item = null;
  const close = () => {
    if (!item) return;
    const li = h('li');
    const task = item.head.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      li.className = 'todo';
      li.append(h('span.todo-box', { class: task[1] === ' ' ? '' : 'on' }, task[1] === ' ' ? null : icon('check', 12)));
      item.head = task[2];
    }
    inline(li, item.head, opts);
    if (item.rest.some((r) => r.trim())) {
      const pad = Math.min(...item.rest.filter((r) => r.trim()).map((r) => r.match(/^\s*/)[0].length));
      blocks(li, item.rest.map((r) => r.slice(pad)), opts);
    }
    el.append(li);
  };
  for (const row of rows) {
    const m = row.match(ITEM);
    if (m && m[1].length <= base + 1) {
      close();
      item = { head: m[3], rest: [] };
    } else item.rest.push(row);
  }
  close();
  return el;
}

function blocks(out, rows, opts) {
  let i = 0;
  while (i < rows.length) {
    const row = rows[i];
    if (!row.trim()) { i++; continue; }

    const fence = row.match(FENCE);
    if (fence) {
      const code = [];
      i++;
      while (i < rows.length && !rows[i].trim().startsWith(fence[1])) code.push(rows[i++]);
      i++;
      out.append(codeBlock(code.join('\n'), fence[2]));
      continue;
    }
    const heading = row.match(HEADING);
    if (heading) {
      out.append(inline(h(`h${Math.min(6, heading[1].length + 2)}`), heading[2], opts));
      i++;
      continue;
    }
    if (RULE.test(row)) { out.append(h('hr')); i++; continue; }

    if (row.trimStart().startsWith('>')) {
      const quote = [];
      while (i < rows.length && rows[i].trimStart().startsWith('>')) quote.push(rows[i++].replace(/^\s*>\s?/, ''));
      out.append(blocks(h('blockquote'), quote, opts));
      continue;
    }
    if (row.includes('|') && i + 1 < rows.length && rows[i + 1].includes('-') && TABLE_RULE.test(rows[i + 1])) {
      const head = cells(row);
      const body = h('tbody');
      i += 2;
      while (i < rows.length && rows[i].includes('|') && rows[i].trim()) {
        const values = cells(rows[i++]);
        body.append(h('tr', head.map((_, c) => inline(h('td'), values[c] || '', opts))));
      }
      out.append(h('div.table', { tabIndex: 0 }, h('table', h('thead', h('tr', head.map((c) => inline(h('th'), c, opts)))), body)));
      continue;
    }
    if (ITEM.test(row)) {
      const items = [];
      while (i < rows.length) {
        const next = rows[i + 1] || '';
        if (!rows[i].trim() && !ITEM.test(next) && !/^\s{2,}\S/.test(next)) break;
        if (rows[i].trim() && !ITEM.test(rows[i]) && !/^\s{2,}/.test(rows[i])) break;
        items.push(rows[i++]);
      }
      const isNumber = (r) => /^\s*\d/.test(r);
      // Маркований і нумерований списки поруч лишаються двома списками.
      let group = [];
      for (const r of items) {
        if (group.length && ITEM.test(r) && !/^\s{2,}/.test(r) && isNumber(r) !== isNumber(group[0])) {
          out.append(list(group, opts));
          group = [];
        }
        group.push(r);
      }
      out.append(list(group, opts));
      continue;
    }
    const para = [];
    while (i < rows.length && rows[i].trim() && !FENCE.test(rows[i]) && !HEADING.test(rows[i])
      && !ITEM.test(rows[i]) && !rows[i].trimStart().startsWith('>')
      && !(para.length && rows[i].includes('|') && TABLE_RULE.test(rows[i + 1] || ''))) para.push(rows[i++]);
    if (!para.length) para.push(rows[i++]);
    out.append(lines(h('p'), para, opts));
  }
  return out;
}

/** opts.onTime(seconds) робить таймкоди 0:03 кнопками. */
export function renderMarkdown(text, opts = {}) {
  return blocks(document.createDocumentFragment(), String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), opts);
}
