import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config } from './config.js';
import { isAuthorized } from './auth.js';
import { PROOF_CATEGORIES, archiveHabit, createHabit, deleteProof, getHabit, getProof, listHabits, proofsBetween, updateHabit } from './db.js';
import { activeDate, analytics, dayReport, monthReport } from './logic.js';
import { MIME_DEFAULT, cachedFile, sendFile } from './files.js';
import { isTime, isYm, monthDays, now } from './time.js';
import { setIntent } from './state.js';

const webDir = path.join(config.root, 'webapp');
const STATIC_TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

async function readBody(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 64 * 1024) throw new HttpError(413, 'Слишком большой запрос'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'Некорректный JSON'); }
}

function validateHabit(b) {
  const err = (m) => { throw new HttpError(400, m); };
  const name = String(b.name ?? '').trim();
  if (!name || name.length > 60) err('Название: от 1 до 60 символов');
  const emoji = String(b.emoji ?? '').trim() || '✨';
  if (emoji.length > 16) err('Слишком длинная иконка');
  const color = String(b.color ?? '');
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) err('Некорректный цвет');
  const description = String(b.description ?? '').trim();
  if (description.length > 500) err('Описание до 500 символов');
  const kind = b.kind === 'count' ? 'count' : 'check';
  const target = kind === 'count' ? Number(b.target) : 1;
  if (!(target > 0) || target > 1e6) err('Цель должна быть больше нуля');
  const unit = kind === 'count' ? String(b.unit ?? '').trim().slice(0, 20) : '';
  const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number))].filter((d) => d >= 0 && d <= 6).sort();
  if (!days.length) err('Выбери хотя бы один день');
  if (!isTime(b.win_start) || !isTime(b.win_end)) err('Некорректное время окна');
  if (b.win_start === b.win_end) err('Начало и конец окна совпадают');
  const proof_types = [...new Set(Array.isArray(b.proof_types) ? b.proof_types : [])].filter((t) => PROOF_CATEGORIES.includes(t));
  if (!proof_types.length) err('Выбери хотя бы один тип доказательства');
  return { name, emoji, color, description, kind, target, unit, days, win_start: b.win_start, win_end: b.win_end, proof_types };
}

const publicProof = ({ file_id, file_unique_id, ...p }) => ({ ...p, has_file: !!file_id });

export function createServer({ bot }) {
  async function api(req, res, url) {
    const auth = req.headers['x-init-data'] || url.searchParams.get('auth') || '';
    if (!isAuthorized(auth)) throw new HttpError(401, 'Нет доступа');
    const parts = url.pathname.split('/').filter(Boolean).slice(1); // без 'api'
    const m = req.method;
    const ym = url.searchParams.get('ym') || now().date.slice(0, 7);

    if (m === 'GET' && parts[0] === 'today') return json(res, 200, dayReport());

    if (parts[0] === 'habits') {
      if (m === 'GET' && parts.length === 1) return json(res, 200, listHabits());
      if (m === 'POST' && parts.length === 1) return json(res, 201, createHabit(validateHabit(await readBody(req)), now().date));
      const h = getHabit(parts[1]);
      if (!h || h.archived_date) throw new HttpError(404, 'Привычка не найдена');
      if (m === 'PUT') return json(res, 200, updateHabit(h.id, validateHabit(await readBody(req))));
      if (m === 'DELETE') { archiveHabit(h.id, now().date); return json(res, 200, { ok: true }); }
    }

    if (m === 'GET' && parts[0] === 'month') {
      if (!isYm(ym)) throw new HttpError(400, 'ym');
      return json(res, 200, monthReport(ym));
    }
    if (m === 'GET' && parts[0] === 'analytics') {
      if (!isYm(ym)) throw new HttpError(400, 'ym');
      return json(res, 200, analytics(ym));
    }

    if (parts[0] === 'proofs') {
      if (m === 'GET' && parts.length === 1) {
        if (!isYm(ym)) throw new HttpError(400, 'ym');
        const days = monthDays(ym);
        return json(res, 200, proofsBetween(days[0], days.at(-1), url.searchParams.get('habitId') || null).map(publicProof));
      }
      if (m === 'DELETE' && parts[1]) { deleteProof(parts[1]); return json(res, 200, { ok: true }); }
    }

    if (m === 'GET' && parts[0] === 'file' && parts[1]) {
      const p = getProof(parts[1]);
      if (!p?.file_id) throw new HttpError(404, 'Файл не найден');
      if (!bot) throw new HttpError(503, 'Бот не запущен');
      let file;
      try { file = await cachedFile(bot.api, p); } catch (e) {
        throw new HttpError(502, /too big/i.test(String(e.message)) ? 'Файл больше 20 МБ — смотри его в чате с ботом' : 'Не удалось загрузить файл из Telegram');
      }
      return sendFile(req, res, file, p.mime || MIME_DEFAULT[p.type] || 'application/octet-stream');
    }

    if (m === 'POST' && parts[0] === 'intent') {
      const b = await readBody(req);
      const h = getHabit(b.habitId);
      if (!h || h.archived_date) throw new HttpError(404, 'Привычка не найдена');
      const date = activeDate(h);
      if (!date) throw new HttpError(409, `Окно закрыто (${h.win_start}–${h.win_end})`);
      const value = b.value === '' || b.value == null ? null : Number(b.value);
      if (value != null && !(value >= 0)) throw new HttpError(400, 'Некорректное число');
      setIntent({ habitId: h.id, date, value });
      if (bot) {
        const prog = h.kind === 'count' && value != null ? ` (${value} ${h.unit})` : '';
        await bot.api.sendMessage(config.ownerId, `📎 Жду доказательство для ${h.emoji} <b>${h.name}</b>${prog}.\nПришли фото, видео, кружок, голосовое, файл или текст.`, { parse_mode: 'HTML' });
      }
      return json(res, 200, { ok: true });
    }

    throw new HttpError(404, 'Не найдено');
  }

  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';
    const file = path.normalize(path.join(webDir, rel));
    if (!file.startsWith(webDir) || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': STATIC_TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (req.method === 'GET') serveStatic(req, res, url);
      else throw new HttpError(405, 'Method not allowed');
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      if (!res.headersSent) json(res, e.status || 500, { error: e instanceof HttpError ? e.message : 'Ошибка сервера' });
      else res.end();
    }
  });
}
