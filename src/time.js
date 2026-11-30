import { config } from './config.js';

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: config.tz,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const dayIndex = (date) => Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
export const fromDayIndex = (i) => new Date(i * 86400000).toISOString().slice(0, 10);
export const addDays = (date, n) => fromDayIndex(dayIndex(date) + n);
/** Понедельник = 0 … воскресенье = 6 */
export const weekday = (date) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
export const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Текущий момент в часовом поясе пользователя. abs — минуты от эпохи (в «локальных» сутках). */
export function now(d = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const minutes = Number(p.hour) * 60 + Number(p.minute);
  return { date, minutes, abs: dayIndex(date) * 1440 + minutes, hhmm: `${p.hour}:${p.minute}` };
}

export function monthDays(ym) {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isYm = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
