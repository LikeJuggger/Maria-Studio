// Точка входу. Уся робота в js/*, мотор доступний лише через window.maria.
const bridge = window.maria || (await import('./mock.js')).createMock();
const { boot } = await import('./js/main.js');
boot(bridge);
