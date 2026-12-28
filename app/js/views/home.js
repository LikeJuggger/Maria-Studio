// Стартовий екран: одне поле й крива, яка відгукується на кожен удар клавіші.
import { h, fill } from '../dom.js';
import { t } from '../i18n.js';
import { api, state, on, adopt, sendMessage, anyReady } from '../store.js';
import { createComposer } from '../composer.js';
import { connectDialog } from '../engines.js';
import { Wave } from '../wave.js';
import { go } from '../router.js';

export async function openReel(source) {
  const chat = adopt(await api.startReel(source));
  go(`reel/${chat.id}`);
}

export async function startChat(draft) {
  const chat = adopt(await api.createChat());
  state.picked.set(chat.id, state.settings.engine);
  const sent = sendMessage(chat.id, draft);
  go(`chat/${chat.id}`);
  return sent;
}

export function homeView() {
  const wave = new Wave({ mode: 'still', step: 9, className: 'home-wave' });
  const composer = createComposer({
    key: 'home', big: true, onkey: () => wave.hit(),
    onlink: (url) => openReel({ url }),
    onsend: startChat,
  });
  const examples = h('ul.examples');
  const hint = h('p.home-connect');

  function render() {
    const last = state.chats[0];
    const example = (label, run) => h('li', h('button', { type: 'button', onclick: run }, label));
    fill(examples,
      example(t('home.link'), () => go('reels')),
      example(t('home.photos'), async () => {
        if (await composer.pick() && !composer.text) composer.setText(t('home.photosPrompt'));
      }),
      example(t('home.voice'), () => composer.record()),
      last ? example(t('home.continue', { title: last.title || t('chat.untitled') }), () => go(`${last.kind === 'reel' ? 'reel' : 'chat'}/${last.id}`)) : null);
    fill(hint, anyReady() ? null : [t('home.connect'), ' ', h('button.link', { type: 'button', onclick: () => connectDialog(state.settings.engine) }, t('home.connectAction'))]);
    hint.hidden = anyReady();
  }
  render();
  const off = on((e) => { if (['chats', 'engine'].includes(e.type)) render(); });
  return {
    el: h('div.home', h('div.home-inner', h('h1', t('home.title')), wave.el, composer.el, hint, examples)),
    ready: () => composer.focus(),
    destroy() { off(); composer.destroy(); wave.destroy(); },
  };
}
