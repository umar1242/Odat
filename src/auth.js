import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

const MAX_AGE_SEC = 7 * 24 * 3600;

/** Проверка Telegram.WebApp.initData. Возвращает пользователя или null. */
export function validateInitData(initData) {
  if (!initData || !config.botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(config.botToken).digest();
  const calc = createHmac('sha256', secret).update(dataCheck).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== calc.length || !timingSafeEqual(given, calc)) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_SEC) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

export function isAuthorized(initData) {
  if (config.devNoAuth) return true;
  const user = validateInitData(initData);
  return !!user && user.id === config.ownerId;
}
