// ІМІТАЦІЯ МОТОРА. Завантажується лише у звичайному браузері, коли window.maria немає.
// Весь вміст тестовий. Адреса ?mock=fresh показує перший запуск, ?mock=off: ШІ не підключені,
// ?mock=empty: порожня програма, ?mock=long: довгі назви. Слова «помилка» й «дозвіл» у повідомленні вмикають ці стани.
// ?trends=empty|run|report|blank|error|error-report|fail|long: стани розділу «Тренди».

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const uid = (() => { let n = 0; return (p) => `${p}-${Date.now().toString(36)}-${++n}`; })();
const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
const day = (shift) => {
  const d = new Date();
  d.setDate(d.getDate() + shift);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Тестова картинка: пара барабанних тарілок, намальованих кодом. */
async function picture(name, seed, w = 1080, h = 1350) {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d');
  const tones = [['#c5ced6', '#573048', '#d9b5bf'], ['#d8cdd3', '#33424f', '#a9748a'], ['#3d2a3a', '#c79aa8', '#8fa0ad']][seed % 3];
  g.fillStyle = tones[0];
  g.fillRect(0, 0, w, h);
  [[0.3, 0.36, 0.42], [0.78, 0.62, 0.34]].forEach(([x, y, r], i) => {
    g.fillStyle = tones[1 + i];
    g.beginPath(); g.ellipse(w * x, h * y, w * r, w * r * 0.92, seed, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.28)';
    g.lineWidth = 2;
    for (let k = 1; k < 9; k++) { g.beginPath(); g.ellipse(w * x, h * y, (w * r * k) / 9, (w * r * 0.92 * k) / 9, seed, 0, 7); g.stroke(); }
  });
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.font = `${w / 26}px sans-serif`;
  g.fillText('ТЕСТОВЕ ФОТО', w * 0.05, h * 0.96);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  return { path: `C:\\test\\${name}`, name, kind: 'image', url: URL.createObjectURL(blob), size: blob.size };
}

/** Тестовий звук: 8 секунд простого барабанного малюнка. */
function beat(name) {
  const rate = 22050;
  const n = rate * 8;
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (at, s) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const time = i / rate;
    const b = time % 1;
    const s = (time + 0.5) % 1;
    const hat = time % 0.25;
    const swell = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.8));
    const v = Math.sin(2 * Math.PI * (50 * b + 9 * (1 - Math.exp(-b * 22)))) * Math.exp(-b * 7) * 0.8
      + (Math.random() * 2 - 1) * (Math.exp(-s * 16) * 0.5 + Math.exp(-hat * 60) * 0.18);
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * swell)) * 32000, true);
  }
  const blob = new Blob([view], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  sounds.set(url, blob);
  return { path: `C:\\test\\${name}`, name, kind: 'audio', url, size: blob.size };
}

// Політика безпеки не дає fetch читати blob:, тому тут віддаємо свій тестовий звук напряму.
const sounds = new Map();
const realFetch = window.fetch.bind(window);
window.fetch = (url, ...rest) => (sounds.has(url) ? Promise.resolve(new Response(sounds.get(url))) : realFetch(url, ...rest));

let clip;
async function video(name) {
  clip ||= fetch(new URL('mock/test-reel.mp4', import.meta.url)).then((r) => r.blob());
  const blob = await clip;
  return { path: `C:\\test\\${name}`, name, kind: 'video', url: URL.createObjectURL(blob), size: blob.size };
}

const ANALYSIS = `Це **тестовий розбір**. Коротко: тримає не сюжет, а ритм. Перший удар звучить раніше, ніж встигаєш прогорнути.

### Що працює

- 0:00 гачок: звук починається до картинки, без вступу
- 0:03 зміна плану рівно в долю
- 0:07 пауза на пів секунди, після неї фраза читається сильніше
- 0:12 кадр повертається до початку, тому дивляться вдруге

### Ритм по секундах

| Час | Кадр | Звук |
| --- | --- | --- |
| 0:00 | руки крупно | одиночний удар |
| 0:03 | обличчя | бочка й хет |
| 0:07 | темрява | тиша |
| 0:12 | руки крупно | той самий удар |

### Що взяти собі

1. Почни зі звуку, а не з привітання.
2. Одна думка на весь ролик.
3. Титр не довший за чотири слова.`;

const GUIDE = `Зробила чернетку сценарію на 20 секунд. Говориш ти, руки на барабані в кадрі.

1. **Удар.** Перші пів секунди без слів.
2. «Ти не неритмічна. Ти просто поспішаєш.»
3. Показуєш той самий такт повільно, рахуєш уголос.
4. Фінал: *спробуй сьогодні одну хвилину*.

Можу одразу зробити титри файлом:

\`\`\`srt
1
00:00:00,500 --> 00:00:03,000
Ти не неритмічна.
\`\`\`

Приклад темпу: [метроном](https://example.com/metronome).`;

const TRANSCRIPT = [[0, 'Тестовий рядок: послухай цей удар.'], [3, 'Тестовий рядок: тепер повільніше.'], [7, 'Тестовий рядок: чуєш паузу?'], [12, 'Тестовий рядок: спробуй сама.']].map(([t, text]) => ({ t, text }));

export function createMock() {
  const flags = new URLSearchParams(location.search).get('mock') || '';
  const has = (name) => flags.split(',').includes(name);
  const bare = has('fresh') || has('empty');
  const listeners = new Set();
  const emit = (event) => listeners.forEach((fn) => fn(structuredClone(event)));
  const engineState = (status, more = {}) => ({ status, progress: null, account: null, error: null, ...more });
  const on = !has('fresh') && !has('off');
  const engines = {
    chatgpt: on ? engineState('ready', { account: 'test@example.com' }) : engineState('off'),
    claude: on && !has('one') ? engineState('ready', { account: 'test@example.com' }) : engineState('off'),
  };
  const settings = { name: has('fresh') ? '' : 'Марія', goal: 'Тестова ціль: набрати групу на курс ритму', lang: has('ru') ? 'ru' : 'uk', engine: 'chatgpt' };
  const chats = new Map();
  const stopped = new Set();
  const answers = new Map();
  const files = new Map();
  const keep = (file) => { files.set(file.path, file); return file; };
  let memory = [];
  let plan = [];

  const metas = () => [...chats.values()].map(({ id, title, kind, engine, updated, busy }) => ({ id, title, kind, engine, updated, busy }));
  const changed = () => emit({ type: 'chats', chats: metas() });
  const msg = (role, text, more = {}) => ({ id: uid('m'), role, engine: role === 'assistant' ? 'chatgpt' : null, text, files: [], steps: [], error: null, time: new Date().toISOString(), ...more });
  const chat = (title, more = {}) => {
    const c = { id: uid('c'), title, kind: 'chat', engine: 'chatgpt', updated: new Date().toISOString(), busy: false, messages: [], reel: null, pending: [], ...more };
    chats.set(c.id, c);
    return c;
  };

  const seeded = (async () => {
    if (bare) return;
    const photos = [keep(await picture('фото-репетиція.jpg', 0)), keep(await picture('фото-зал.jpg', 1)), keep(await picture('фото-руки.jpg', 2))];
    chat('Рілс із репетиції', { id: 'demo', updated: ago(0.4), messages: [
      msg('user', 'Зроби рілс із цих фото, коротко й ритмічно. Звук придумай сама.', { files: photos }),
      msg('assistant', 'Готово. Дев\u2019ять секунд, кадр змінюється в долю. Звук зробила з нуля, його можна брати окремо.', {
        steps: ['Дивлюся фото', 'Роблю барабанний малюнок', 'Монтую кадри в долю', 'Перевіряю готове відео'].map((label, i) => ({ id: `s${i}`, label, done: true })),
        files: [await video('рілс-репетиція.mp4'), beat('біт-репетиція.wav')] }),
      msg('user', 'А обкладинку?'),
      msg('assistant', 'Ось спокійний варіант, без тексту.', { engine: 'claude', files: [await picture('обкладинка.jpg', 2, 1080, 1080), { path: 'C:\\test\\титри.srt', name: 'титри.srt', kind: 'doc', url: '', size: 1240 }] }),
    ], engine: 'claude' });
    chat('Сценарій про ритм і поспіх', { id: 'text', updated: ago(3), messages: [msg('user', 'Наговорила думку: люди думають, що не мають ритму, а насправді просто поспішають. Зроби сценарій.'), msg('assistant', GUIDE)] });
    chat('Чому хочеться додивитись', { id: 'reel', kind: 'reel', updated: ago(27), messages: [msg('assistant', ANALYSIS)], reel: { url: 'https://www.instagram.com/reel/TEST/', status: 'done', progress: 100, video: await video('рілс.mp4'), error: null, transcript: TRANSCRIPT } });
    chat('Відповіді на коментарі', { updated: ago(30), messages: [msg('user', 'Тест'), msg('assistant', 'Тестова відповідь.')] });
    chat('Програма для метронома', { updated: ago(80), messages: [msg('user', 'Тест'), msg('assistant', 'Тестова відповідь.')] });
    chat('Відео, що не відкрилось', { id: 'reel-error', kind: 'reel', updated: ago(200), messages: [], reel: { url: 'https://www.instagram.com/reel/TEST2/', status: 'error', progress: null, video: null, error: 'Instagram не віддав це відео. Збережи його на комп\u2019ютер і додай файлом.', transcript: null } });
    if (has('long')) {
      chat('Дуже довга назва розмови, яка не влазить у ліву панель і взагалі нікуди не влазить, бо її писали одним реченням', { id: 'long', updated: ago(0.1), messages: [msg('user', 'довгеслово'.repeat(30)), msg('assistant', `Довгий рядок ${'безпробілів'.repeat(20)}\n\n\`\`\`\n${'код '.repeat(80)}\n\`\`\`\n\n| ${'стовпець | '.repeat(12)}\n|${' --- |'.repeat(12)}\n| ${'значення | '.repeat(12)}`)] });
      for (let i = 0; i < 40; i++) chat(`Тестова розмова ${i + 1}`, { updated: ago(300 + i * 20) });
    }
    memory = [
      { name: 'about.md', title: 'Про мене', updated: ago(5), text: '**Тестова нотатка.** Барабанщиця й музикантка, веду коучинг.\n\n- говорю просто, на «ти»\n- не люблю гучних обіцянок\n- у кадрі найчастіше руки й установка' },
      { name: 'voice.md', title: 'Як я говорю', updated: ago(50), text: 'Тестова нотатка.\n\nКороткі речення. Можна пожартувати. Без «друзі, всім привіт».' },
      { name: 'audience.md', title: 'Для кого знімаю', updated: ago(400), text: 'Тестова нотатка.\n\nДорослі, які завжди хотіли грати, але соромились почати.' },
    ];
    plan = [
      ['Рілс: ти не неритмічна', day(0), 'reel', 'ready'], ['Сторіс з репетиції', day(0), 'story', 'draft'], ['Записати звук малого барабана для трьох наступних відео', day(1), 'task', 'idea'],
      ['Пост про першу помилку новачка', day(3), 'post', 'idea'], ['Рілс із залу', day(-1), 'reel', 'done'], ['Відповісти на листи', day(8), 'task', 'idea'],
      ['Чому тиша теж ритм', '', 'reel', 'idea'], ['Показати свою установку', '', 'story', 'idea'], ['Розповісти, як я почала грати в двадцять п\u2019ять і чому це не пізно', '', 'post', 'draft'],
    ].map(([title, date, type, status]) => ({ id: uid('p'), title, date, type, status, notes: '' }));
  })();

  async function stream(c, m, text) {
    for (const part of text.match(/[\s\S]{1,9}/g) || []) {
      if (stopped.has(c.id)) return false;
      m.text += part;
      emit({ type: 'delta', chatId: c.id, messageId: m.id, text: part });
      await wait(22);
    }
    return true;
  }
  async function step(c, m, label, ms) {
    const s = { id: uid('s'), label, done: false };
    m.steps.push(s);
    emit({ type: 'step', chatId: c.id, messageId: m.id, step: s });
    for (let i = 0; i < ms && !stopped.has(c.id); i += 60) await wait(60);
    s.done = true;
    emit({ type: 'step', chatId: c.id, messageId: m.id, step: s });
    return !stopped.has(c.id);
  }
  function busy(c, value) {
    c.busy = value;
    c.updated = new Date().toISOString();
    changed();
  }

  async function reply(c, ask, engine) {
    stopped.delete(c.id);
    c.engine = engine;
    busy(c, true);
    await wait(900);
    const m = msg('assistant', '', { engine });
    c.messages.push(m);
    emit({ type: 'message', chatId: c.id, message: m });
    if (/помилка|ошибка/i.test(ask.text)) {
      await stream(c, m, 'Починаю робити.');
      m.error = 'Немає зв\u2019язку з інтернетом. Перевір мережу й спробуй ще.';
    } else {
      let go = await step(c, m, 'Читаю пам\u2019ять', 700);
      if (go && /дозвіл|разрешени/i.test(ask.text)) {
        const approval = { id: uid('a'), chatId: c.id, title: 'Встановити програму для монтажу', detail: 'winget install Test.Program' };
        c.pending = [approval];
        emit({ type: 'approval', approval });
        const answer = await new Promise((resolve) => answers.set(approval.id, resolve));
        c.pending = [];
        emit({ type: 'approval-done', id: approval.id });
        if (answer === 'no') { await stream(c, m, 'Добре, без цього. Зроблю тим, що вже є.'); go = false; }
      }
      const media = ask.files.length || /рілс|рилс|відео|видео/i.test(ask.text);
      if (go && media) go = await step(c, m, 'Монтую кадри в долю', 1600);
      if (go) go = await stream(c, m, media ? 'Готово. Це **тестовий результат**: відео з\u2019явиться нижче.' : GUIDE);
      if (go && media) m.files = [await video('новий-рілс.mp4')];
    }
    m.steps.forEach((s) => { s.done = true; });
    emit({ type: 'message', chatId: c.id, message: m });
    busy(c, false);
  }

  async function analyse(c, { ask = false } = {}) {
    busy(c, true);
    const set = (more) => { Object.assign(c.reel, more); emit({ type: 'reel', chatId: c.id, reel: c.reel }); };
    set({ status: 'opening', progress: null, error: null });
    await wait(1200);
    if (/fail/.test(c.reel.url)) { set({ status: 'error', error: 'Instagram не віддав це відео. Збережи його на комп\u2019ютер і додай файлом.' }); return busy(c, false); }
    if (ask || /play/.test(c.reel.url)) { set({ status: 'needs-play' }); await wait(3500); }
    for (let i = 0; i <= 100 && !c.reel.video; i += 5) { set({ status: 'recording', progress: i }); await wait(90); }
    set({ status: 'preparing', progress: null, video: c.reel.video || (await video('рілс.mp4')) });
    await wait(1200);
    set({ status: 'analyzing', transcript: TRANSCRIPT });
    await wait(1600);
    const m = msg('assistant', '', { engine: c.engine });
    c.messages.push(m);
    emit({ type: 'message', chatId: c.id, message: m });
    await stream(c, m, ANALYSIS);
    c.title = 'Тестовий розбір';
    set({ status: 'done', progress: 100 });
    busy(c, false);
  }

  const get = (id) => { const c = chats.get(id); if (!c) throw new Error('Цієї розмови вже немає'); return c; };
  const kindOf = (type) => (['image', 'video', 'audio'].find((k) => type.startsWith(k)) || 'doc');

  /* Тренди. ?trends=empty (типово) | run | report | blank | error | error-report | fail | long */
  const trendMode = new URLSearchParams(location.search).get('trends') || 'empty';
  const trends = { topics: [], auto: false, running: null, report: null, error: null };
  let trendRun = 0;
  const trendsChanged = () => emit({ type: 'trends', trends });
  const covers = [];
  let wide;
  async function trendReport(blank) {
    if (!covers.length) for (let i = 0; i < 3; i++) covers.push((await picture(`обкладинка-${i}.jpg`, i, 270, 360)).url);
    wide ||= (await picture('обкладинка-youtube.jpg', 1, 480, 270)).url;
    const reel = (n, author, views, days, followers, growth, caption, more = {}) => {
      const site = more.site || 'instagram';
      return { site, id: `TEST${n}`, url: site === 'youtube' ? `https://www.youtube.com/watch?v=TEST${n}` : `https://www.instagram.com/reel/TEST${n}/`, author, views, days, followers, usual: null, growth, caption, thumb: site === 'youtube' ? wide : covers[n % 3], seconds: null, canAnalyze: true, ...more };
    };
    const item = (n, title, state, why, reels, search, people, gap, angle) => ({ id: `t${n}-${uid('t')}`, title, why, people, gap, angle, state, hidden: false, planned: false, reels, search });
    const long = trendMode === 'long';
    const items = blank ? [] : [
      item(1, long ? 'Дуже довга тестова назва теми про те, чому дорослі люди бояться почати грати на барабанах і як це пов\u2019язано зі шкільними уроками музики' : 'Перший виступ після тридцяти', 'rising',
        'Тестовий приклад. За тиждень чотири відео про перший вихід на сцену обігнали звичайні покази своїх авторів, і всі зняті дорослими новачками.',
        [reel(1, long ? 'test_duzhe_dovhe_imya_avtora_bez_probiliv_official' : 'test_drums_anna', 452300, 3, 212000, 120400, long ? 'Тестовий підпис, який ніяк не закінчується, '.repeat(6) : 'Тест: мій перший концерт у 34', { usual: 56000, seconds: 34 }), reel(2, 'Тестовий канал про сцену', 1240000, 6, 1180000, null, 'Тест: руки трусяться, але граю', { site: 'youtube', usual: 610000, seconds: 760, canAnalyze: false }), reel(3, 'test_rhythm_lab', 88700, 1, 6100, null, 'Тест: що я сказала собі за хвилину до виходу', { thumb: null, usual: 80000 }), reel(4, 'test_newband', 940, 0, null, null, '', { site: 'youtube', thumb: long ? 'maria-file://test/nema.jpg' : null })],
        { query: 'страх сцени', change: 40, points: [22, 25, 24, 30, 28, 35, 41, 38, 52, 60, 71, 88] },
        'Як не забути партію, коли тремтять руки?', 'Усі кажуть «просто дихай». Ніхто не показує, що робити з ритмом, коли серце б\u2019ється швидше за метроном.', long ? 'Тестовий кут, що пояснює думку дуже докладно. '.repeat(7) : 'Постав руку на пульс, зіграй цей темп на барабані й покажи, як його сповільнити.'),
      item(2, 'Одна хвилина практики на день', 'steady', 'Тестовий приклад. Короткі щоденні вправи тримають перегляди вже третій тиждень, найкраще заходять ролики без вступу.',
        [reel(5, 'test_minute', 310000, 9, 150000, 45000, 'Тест: день 12 з 30'), reel(6, 'test_pad', 67200, 4, 60100, null, 'Тест: хвилина на педі')], { query: 'барабани для початківців', change: -12, points: [80, 77, 79, 70, 72, 66, 64, 61] },
        'Чи є сенс займатися, якщо маю тільки хвилину?', 'Показують вправу, але не кажуть, що зміниться через місяць.', 'Зніми одну вправу в перший і тридцятий день поруч.'),
      item(3, 'Навчання без «треба було з дитинства»', 'new', 'Тестовий приклад. Тема з\u2019явилася цього тижня у трьох авторів, які не пов\u2019язані між собою.',
        [reel(7, 'test_adult_learn', 203000, 2, 31000, null, 'Тест: я почала в 41')], { query: 'навчання дорослих', change: null, points: [40, 42, 41, 44, 50, 49] },
        'Чи не пізно починати в сорок?', 'Розповідають про мотивацію, але мовчать про сором перед викладачем.', 'Розкажи, що ти говориш дорослому учневі на першому занятті.'),
      item(4, 'Коуч, який показує власну помилку', 'rising', 'Тестовий приклад. Відео з визнанням помилки коментують утричі частіше за поради.',
        [reel(8, 'test_coach', 128000, 5, 97000, null, 'Тест: я помилилась із клієнткою')], null, 'Як довіряти коучу, який сам не ідеальний?', 'Помилку називають, але не показують, що змінили після неї.', 'Зіграй такт із помилкою, а потім поясни, чому ти її не ховаєш.'),
      item(5, 'Тиша перед ударом', 'steady', 'Тестовий приклад. Паузу на початку ролика додивляються частіше, ніж гучний старт.',
        [reel(9, 'test_silence', 54000, 7, 52000, null, 'Тест: послухай паузу')], null, '', '', 'Дві секунди тиші, один удар, одна фраза про паузу в розмові.'),
    ];
    return { id: uid('r'), time: new Date().toISOString(), items, checked: { pages: 9, videos: 214, authors: 31, searches: 6 }, note: blank ? null : 'Тест: одна сторінка Instagram не відкрилась, тому «коучинг» перевірено не повністю.' };
  }
  async function trendWork() {
    const mine = ++trendRun;
    const alive = () => mine === trendRun;
    const set = async (stage, done, total, ms) => { if (!alive()) return; trends.running = { stage, done, total }; trendsChanged(); await wait(ms * (trendMode === 'run' ? 6 : 1)); };
    trends.error = null;
    await set('plan', 0, 0, 900);
    for (let i = 0; i <= 9; i++) await set('instagram', i, 9, 300);
    if (alive() && trendMode === 'fail') { trends.running = null; trends.error = 'Instagram зараз не відповідає. Перевір інтернет і спробуй ще.'; return trendsChanged(); }
    for (let i = 0; i <= 5; i++) await set('youtube', i, 5, 250);
    for (let i = 0; i <= 6; i++) await set('authors', i, 6, 250);
    for (let i = 0; i <= 4; i++) await set('google', i, 4, 300);
    await set('think', 0, 0, 1600);
    if (!alive()) return;
    const report = await trendReport(trendMode === 'blank');
    if (!alive()) return;
    Object.assign(trends, { running: null, report });
    trendsChanged();
  }
  const trendSeed = (async () => {
    if (trendMode === 'empty') return;
    trends.topics = trendMode === 'long' ? ['тестова тема, довша за все поле вводу разом узята, ще й з поясненням'.slice(0, 60), 'барабани', 'страх сцени', 'коучинг', 'навчання дорослих', 'безпробілів'.repeat(5)] : ['барабани', 'страх сцени', 'коучинг'];
    if (['report', 'long', 'blank', 'error-report', 'fail', 'run'].includes(trendMode)) trends.report = await trendReport(trendMode === 'blank');
    if (trendMode === 'run') { trends.report = null; trendWork(); }
    if (trendMode.startsWith('error')) trends.error = 'Instagram зараз не відповідає. Перевір інтернет і спробуй ще.';
  })();
  const trendOf = (id) => trends.report.items.find((i) => i.id === id);
  const trendMethods = {
    getTrends: async () => { await trendSeed; return trends; },
    setTrendTopics: async (list) => { trends.topics = list.slice(0, 6); trendsChanged(); return trends; },
    setTrendAuto: async (value) => { trends.auto = value; trendsChanged(); return trends; },
    runTrends: async () => { trendWork(); return trends; },
    stopTrends: async () => { trendRun++; trends.running = null; trendsChanged(); },
    trendHide: async (id, value) => { trendOf(id).hidden = value; trendsChanged(); },
    trendPlan: async (id) => {
      const it = trendOf(id);
      const item = { id: uid('p'), title: it.title, date: '', type: 'reel', status: 'idea', notes: it.angle };
      plan = [...plan, item];
      it.planned = true;
      emit({ type: 'plan' });
      trendsChanged();
      return item;
    },
    trendMake: async (id) => {
      const it = trendOf(id);
      const c = chat(it.title);
      const ask = msg('user', `Зроби рілс за темою «${it.title}». Мій кут: ${it.angle}`);
      c.messages.push(ask);
      reply(c, ask, settings.engine);
      return c;
    },
  };

  const methods = {
    ...trendMethods,
    getState: async () => { await seeded; return { version: '2.0.0-тест', settings, engines, chats: metas() }; },
    getChat: async (id) => get(id),
    createChat: async () => { const c = chat(''); changed(); return c; },
    renameChat: async (id, title) => { get(id).title = title; changed(); },
    deleteChat: async (id) => { chats.delete(id); changed(); },
    send: async ({ chatId, text, files: paths, engine }) => {
      const c = get(chatId);
      await wait(150);
      const m = msg('user', text, { files: paths.map((p) => files.get(p)).filter(Boolean) });
      c.messages.push(m);
      c.title ||= text.slice(0, 60) || 'Файли';
      emit({ type: 'message', chatId, message: m });
      reply(c, m, engine);
      return m;
    },
    stop: async (id) => { stopped.add(id); },
    answerApproval: async (id, value) => { answers.get(id)?.(value); },
    connect: async (id) => {
      const set = (s) => { engines[id] = s; emit({ type: 'engine', engine: id, state: s }); };
      if (has('fail')) { set(engineState('error', { error: 'Не вдалося встановити. Перевір інтернет і спробуй ще.' })); return; }
      (async () => {
        for (let i = 0; i <= 100; i += 4) { set(engineState('installing', { progress: i })); await wait(70); }
        set(engineState('login'));
        await wait(has('slow') ? 60000 : 2500);
        set(engineState('ready', { account: 'test@example.com' }));
      })();
    },
    disconnect: async (id) => { engines[id] = engineState('off'); emit({ type: 'engine', engine: id, state: engines[id] }); },
    pickFiles: async () => [keep(await picture(`фото-${files.size + 1}.jpg`, files.size)), keep(await picture(`фото-${files.size + 1}.jpg`, files.size)), keep(await video(`відео-${files.size + 1}.mp4`))],
    importFiles: async (list) => [...list].map((f) => keep({ path: `C:\\test\\${uid('f')}-${f.name}`, name: f.name, kind: kindOf(f.type), url: URL.createObjectURL(f), size: f.size })),
    startReel: async ({ url, file }) => {
      const c = chat('Новий розбір', { kind: 'reel', engine: settings.engine, reel: { url: url || '', status: 'opening', progress: null, video: file ? files.get(file) || null : null, error: null, transcript: null } });
      changed();
      analyse(c);
      return c;
    },
    reelRetry: async (id) => { analyse(get(id), { ask: true }); },
    reelAttach: async (id, path) => { const c = get(id); c.reel.video = files.get(path); c.reel.url = ''; analyse(c); },
    transcribeVoice: async () => {
      for (let i = 0; i <= 100; i += 20) { emit({ type: 'speech', status: 'downloading', progress: i, error: null }); await wait(200); }
      emit({ type: 'speech', status: 'working', progress: null, error: null });
      await wait(900);
      emit({ type: 'speech', status: 'ready', progress: null, error: null });
      return { text: 'Тестовий текст із голосу: зроби рілс про паузу.' };
    },
    openFile: async (path) => console.info('[імітація] openFile', path),
    showInFolder: async (path) => console.info('[імітація] showInFolder', path),
    saveAs: async (path) => path,
    listMemory: async () => memory,
    saveMemory: async ({ name, title, text }) => {
      const note = { name: name || `${uid('n')}.md`, title, text, updated: new Date().toISOString() };
      memory = name ? memory.map((n) => (n.name === name ? note : n)) : [note, ...memory];
      return note;
    },
    deleteMemory: async (name) => { memory = memory.filter((n) => n.name !== name); },
    getPlan: async () => plan,
    savePlan: async (items) => { plan = structuredClone(items); },
    saveSettings: async (partial) => Object.assign(settings, partial),
    backup: async () => 'C:\\test\\maria-backup.zip',
    openWorkspace: async () => console.info('[імітація] openWorkspace'),
    checkUpdate: async () => { await wait(700); return { available: true, version: '2.1.0-тест' }; },
    installUpdate: async () => { for (let p = 0; p <= 100; p += 10) { emit({ type: 'update', version: '2.1.0-тест', progress: p }); await wait(250); } throw new Error('Це імітація: оновлювати нічого.'); },
  };
  // Як і справжній міст, віддаємо копії, а не живі об'єкти.
  const copied = Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, async (...args) => structuredClone(await fn(...args))]));
  return { ...copied, onEvent: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
}
