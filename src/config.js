import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

export const config = {
  root,
  botToken: process.env.BOT_TOKEN || '',
  ownerId: Number(process.env.OWNER_ID || 0),
  webappUrl: (process.env.WEBAPP_URL || '').trim(),
  port: Number(process.env.PORT || 8080),
  host: process.env.HOST || '127.0.0.1',
  tz: process.env.TZ_NAME || 'Asia/Tashkent',
  dataDir: path.resolve(root, process.env.DATA_DIR || 'data'),
  // Только для локальной разработки в браузере: отключает проверку Telegram initData.
  devNoAuth: process.env.DEV_NO_AUTH === '1',
  // Для разработки без бота.
  noBot: process.env.NO_BOT === '1',
};
