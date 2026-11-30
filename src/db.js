import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const PROOF_CATEGORIES = ['photo', 'video', 'video_note', 'audio', 'text', 'document'];

fs.mkdirSync(config.dataDir, { recursive: true });
export const db = new DatabaseSync(path.join(config.dataDir, 'odat.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS habits (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  emoji         TEXT NOT NULL DEFAULT '✨',
  color         TEXT NOT NULL DEFAULT '#7c9cff',
  description   TEXT NOT NULL DEFAULT '',
  kind          TEXT NOT NULL DEFAULT 'check',   -- check | count
  target        REAL NOT NULL DEFAULT 1,
  unit          TEXT NOT NULL DEFAULT '',
  days          TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  win_start     TEXT NOT NULL DEFAULT '00:00',
  win_end       TEXT NOT NULL DEFAULT '23:59',
  proof_types   TEXT NOT NULL,
  sort          INTEGER NOT NULL DEFAULT 0,
  start_date    TEXT NOT NULL,
  archived_date TEXT,
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS proofs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  habit_id       INTEGER NOT NULL REFERENCES habits(id),
  date           TEXT NOT NULL,
  type           TEXT NOT NULL,   -- photo | video | video_note | voice | audio | document | text
  file_id        TEXT,
  file_unique_id TEXT,
  mime           TEXT,
  file_name      TEXT,
  text           TEXT,
  value          REAL NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS proofs_habit_date ON proofs(habit_id, date);
CREATE INDEX IF NOT EXISTS proofs_date ON proofs(date);
`);

const rowToHabit = (r) => r && { ...r, days: JSON.parse(r.days), proof_types: JSON.parse(r.proof_types) };

export function listHabits({ includeArchived = false } = {}) {
  const sql = includeArchived
    ? 'SELECT * FROM habits ORDER BY sort, id'
    : 'SELECT * FROM habits WHERE archived_date IS NULL ORDER BY sort, id';
  return db.prepare(sql).all().map(rowToHabit);
}

export const getHabit = (id) => rowToHabit(db.prepare('SELECT * FROM habits WHERE id = ?').get(Number(id)));

const HABIT_FIELDS = ['name', 'emoji', 'color', 'description', 'kind', 'target', 'unit', 'days', 'win_start', 'win_end', 'proof_types'];
const serialize = (h) => HABIT_FIELDS.map((f) => (f === 'days' || f === 'proof_types' ? JSON.stringify(h[f]) : h[f]));

export function createHabit(h, startDate) {
  const sort = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM habits').get().s;
  const r = db.prepare(
    `INSERT INTO habits (${HABIT_FIELDS.join(', ')}, sort, start_date) VALUES (${HABIT_FIELDS.map(() => '?').join(', ')}, ?, ?)`,
  ).run(...serialize(h), sort, startDate);
  return getHabit(r.lastInsertRowid);
}

export function updateHabit(id, h) {
  db.prepare(`UPDATE habits SET ${HABIT_FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`).run(...serialize(h), Number(id));
  return getHabit(id);
}

export function archiveHabit(id, date) {
  db.prepare('UPDATE habits SET archived_date = ? WHERE id = ? AND archived_date IS NULL').run(date, Number(id));
}

export function addProof(p) {
  const r = db.prepare(
    `INSERT INTO proofs (habit_id, date, type, file_id, file_unique_id, mime, file_name, text, value)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(p.habit_id, p.date, p.type, p.file_id ?? null, p.file_unique_id ?? null, p.mime ?? null,
    p.file_name ?? null, p.text ?? null, p.value ?? 0);
  return Number(r.lastInsertRowid);
}

export const getProof = (id) => db.prepare('SELECT * FROM proofs WHERE id = ?').get(Number(id));

export function proofsBetween(from, to, habitId = null) {
  if (habitId) {
    return db.prepare('SELECT * FROM proofs WHERE date BETWEEN ? AND ? AND habit_id = ? ORDER BY date DESC, id DESC')
      .all(from, to, Number(habitId));
  }
  return db.prepare('SELECT * FROM proofs WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC').all(from, to);
}

export const allProofsForHabit = (habitId) =>
  db.prepare('SELECT habit_id, date, value FROM proofs WHERE habit_id = ?').all(Number(habitId));

export const deleteProof = (id) => db.prepare('DELETE FROM proofs WHERE id = ?').run(Number(id));
