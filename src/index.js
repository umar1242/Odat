import { config } from './config.js';
import { createServer } from './server.js';

if (!config.botToken && !config.noBot) {
  console.error('Не задан BOT_TOKEN. Скопируй .env.example в .env и заполни.');
  process.exit(1);
}

let bot = null;
if (!config.noBot) {
  const { createBot } = await import('./bot.js');
  bot = createBot();
}

createServer({ bot }).listen(config.port, config.host, () => {
  console.log(`Mini App: http://${config.host}:${config.port}  →  ${config.webappUrl || '(WEBAPP_URL не задан)'}`);
});

if (bot) {
  const { setupBotUi } = await import('./bot.js');
  setupBotUi(bot).catch((e) => console.error('setup UI:', e.message));
  bot.start({ onStart: (me) => console.log(`Бот @${me.username} запущен (long polling)`) });
  const stop = () => { bot.stop(); process.exit(0); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
if (!config.ownerId) console.warn('OWNER_ID не задан — напиши боту /start, он пришлёт твой ID.');
