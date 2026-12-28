// Власний набір: сітка 20×20, одна товщина лінії, круглі кінці.
const NS = 'http://www.w3.org/2000/svg';
const paths = {
  compose: 'M10.5 3.5H6A2.5 2.5 0 0 0 3.5 6v8A2.5 2.5 0 0 0 6 16.5h8a2.5 2.5 0 0 0 2.5-2.5V9.5M8 12l.6-2.7 6.5-6.5 2.1 2.1-6.5 6.5L8 12Z',
  reel: 'M6 2.8h8A1.7 1.7 0 0 1 15.7 4.500v11A1.700 1.700 0 0 1 14 17.200H6a1.700 1.700 0 0 1-1.700-1.700v-11A1.700 1.700 0 0 1 6 2.800ZM8.500 7.400v5.200l4.200-2.600-4.200-2.600Z',
  trends: 'M3 14.500l4.700-4.700 3.200 3.200L17 6.500M12.500 6.500H17V11',
  plan: 'M3.500 6.200A1.700 1.700 0 0 1 5.200 4.500h9.600a1.700 1.700 0 0 1 1.700 1.700v8.600a1.700 1.700 0 0 1-1.700 1.700H5.200a1.700 1.700 0 0 1-1.700-1.700V6.200ZM7 2.800v3M13 2.800v3M3.500 8.800h13M7 12.500h3.500',
  memory: 'M10 5.200C8.300 3.900 6 3.500 3 3.700v11.600c3-.2 5.300.2 7 1.500 1.700-1.300 4-1.700 7-1.500V3.700c-3-.2-5.300.2-7 1.500ZM10 5.200v11.600',
  settings: 'M3 6h7.500M14.500 6H17M3 14h2.500M9.500 14H17M12.500 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7.500 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  search: 'M9 14.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11ZM13 13l4 4',
  clip: 'M16.500 9.300l-6.300 6.300a4 4 0 0 1-5.700-5.700l6.500-6.500a2.700 2.700 0 0 1 3.800 3.800l-6.400 6.400a1.300 1.300 0 0 1-1.900-1.900l5.800-5.800',
  mic: 'M10 2.800a2.500 2.500 0 0 1 2.500 2.500v4.400a2.500 2.500 0 0 1-5 0V5.300A2.500 2.500 0 0 1 10 2.800ZM4.800 9.500a5.200 5.200 0 0 0 10.400 0M10 14.700v2.500',
  send: 'M10 16.500v-13M4.800 8.700L10 3.500l5.200 5.200',
  stop: 'M6 6h8v8H6Z',
  plus: 'M10 4v12M4 10h12',
  close: 'M5 5l10 10M15 5L5 15',
  check: 'M4 10.500l4 4 8-9',
  down: 'M5 7.500l5 5 5-5',
  right: 'M7.500 5l5 5-5 5',
  left: 'M12.500 5l-5 5 5 5',
  more: 'M4.500 10h.01M10 10h.01M15.500 10h.01',
  folder: 'M3 6.200a1.700 1.700 0 0 1 1.700-1.700h3l1.800 2h5.800A1.700 1.700 0 0 1 17 8.200v5.600a1.700 1.700 0 0 1-1.700 1.700H4.700A1.700 1.700 0 0 1 3 13.800V6.200Z',
  save: 'M10 3.500v9M6 8.800l4 4 4-4M4 16.500h12',
  play: 'M6.500 4.200v11.600l9-5.800-9-5.800Z',
  pause: 'M7 4.500v11M13 4.500v11',
  file: 'M5 3h6.500L15.500 7v10H5V3ZM11.300 3.200V7.200h4M7.800 11h5M7.800 14h3',
  image: 'M3.500 4.500h13v11h-13v-11ZM3.800 13.500l3.700-3.700 3 3 2-2 3.800 3.500M12.800 7.700h.01',
  sound: 'M3 10h1.500M6.500 7v6M9 4v12M11.500 7.500v5M14 5.500v9M17 10h.01',
  retry: 'M15.800 8.500A6 6 0 1 0 16 11M16 4.500v4.200h-4.200',
  trash: 'M4 5.700h12M8 5.500V3.500h4v2M5.500 5.700l.7 10.800h7.600l.7-10.800M8.500 9v4.500M11.500 9v4.500',
  edit: 'M4 16l.8-3.500 8.700-8.700 2.700 2.700-8.700 8.700L4 16ZM11.700 5.600l2.700 2.700',
  copy: 'M7 7h9v9.500H7V7ZM13 7V3.500H4V13h3',
  link: 'M8.500 11.500l3-3M9 6l1.600-1.600a3.500 3.500 0 0 1 5 5L14 11M11 14l-1.600 1.600a3.500 3.500 0 0 1-5-5L6 9',
  warn: 'M10 7v4M10 13.800h.01M10 2.800a7.200 7.200 0 1 0 0 14.400 7.200 7.200 0 0 0 0-14.400Z',
  story: 'M10 2.800a7.200 7.200 0 1 0 0 14.400 7.200 7.200 0 0 0 0-14.400ZM10 7v6M7 10h6',
  post: 'M3.500 3.500h13v13h-13v-13ZM6.500 12.700h7M6.500 7.300h7M6.500 10h4',
  task: 'M3.500 3.500h13v13h-13v-13ZM7 10.200l2.200 2.200L13.200 7.700',
  hand: 'M10 2.800l6 2.200v4.500c0 3.700-2.400 6.300-6 7.700-3.600-1.400-6-4-6-7.700V5l6-2.200ZM10 7v3.500M10 13.200h.01',
};

export function icon(name, size = 20) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', paths[name] || paths.file);
  svg.append(path);
  return svg;
}

/** Позначка готовності в плані: порожнє коло, половина, повне, галочка. */
export function statusMark(status, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', `mark mark-${status}`);
  svg.setAttribute('aria-hidden', 'true');
  const shapes = {
    idea: [['ring', 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2Z']],
    draft: [['ring', 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2Z'], ['solid', 'M8 2a6 6 0 0 0 0 12V2Z']],
    ready: [['solid', 'M8 1.300a6.700 6.700 0 1 0 0 13.400A6.700 6.700 0 0 0 8 1.300Z']],
    done: [['tick', 'M2.500 8.500l3.500 3.500 7.500-8']],
  };
  for (const [cls, d] of shapes[status] || shapes.idea) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', cls);
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
