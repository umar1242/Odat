import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { config } from './config.js';

const cacheDir = path.join(config.dataDir, 'cache');
fs.mkdirSync(cacheDir, { recursive: true });
const inflight = new Map();

/** Скачивает файл из Telegram в локальный кеш (один раз) и возвращает путь. */
export async function cachedFile(api, proof) {
  const name = (proof.file_unique_id || proof.file_id).replace(/[^\w-]/g, '_');
  const dest = path.join(cacheDir, name);
  if (fs.existsSync(dest)) return dest;
  if (inflight.has(dest)) return inflight.get(dest);
  const job = (async () => {
    const f = await api.getFile(proof.file_id);
    const res = await fetch(`https://api.telegram.org/file/bot${config.botToken}/${f.file_path}`);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    const tmp = dest + '.part';
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
    fs.renameSync(tmp, dest);
    return dest;
  })().finally(() => inflight.delete(dest));
  inflight.set(dest, job);
  return job;
}

export const MIME_DEFAULT = {
  photo: 'image/jpeg', video: 'video/mp4', video_note: 'video/mp4',
  voice: 'audio/ogg', audio: 'audio/mpeg', document: 'application/octet-stream',
};

/** Отдаёт файл с поддержкой Range (нужно для перемотки видео/аудио). */
export function sendFile(req, res, file, mime) {
  const { size } = fs.statSync(file);
  const headers = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(size - 1, end);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  fs.createReadStream(file).pipe(res);
}
