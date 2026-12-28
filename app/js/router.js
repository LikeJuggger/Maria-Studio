// Адреса після # визначає екран: #chat/ID, #reel/ID, #reels, #trends, #plan, #memory, #settings. Порожня: старт.
export const route = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
export const go = (path) => { location.hash = path; };
