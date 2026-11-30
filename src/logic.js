import { addDays, dayIndex, monthDays, now as nowFn, toMin, weekday } from './time.js';
import { allProofsForHabit, listHabits, proofsBetween } from './db.js';

export const CATEGORY_OF = {
  photo: 'photo', video: 'video', video_note: 'video_note',
  voice: 'audio', audio: 'audio', document: 'document', text: 'text',
};

export function isScheduled(h, date) {
  if (date < h.start_date) return false;
  if (h.archived_date && date >= h.archived_date) return false;
  return h.days.includes(weekday(date));
}

/** Окно в абсолютных минутах; конец включительно. Если конец раньше начала — окно переходит через полночь. */
export function windowAbs(h, date) {
  const base = dayIndex(date) * 1440;
  const s = toMin(h.win_start);
  const e = toMin(h.win_end);
  return { start: base + s, end: base + (e >= s ? e : e + 1440) };
}

export function sumValue(proofs) {
  return proofs.reduce((a, p) => a + (p.value || 0), 0);
}

export function progressOf(h, proofs) {
  if (!proofs?.length) return 0;
  if (h.kind === 'count') return Math.min(1, sumValue(proofs) / (h.target || 1));
  return 1;
}

/** off | upcoming | open | done | missed */
export function statusOf(h, date, proofs, nowAbs) {
  if (!isScheduled(h, date)) return 'off';
  if (progressOf(h, proofs) >= 1) return 'done';
  const w = windowAbs(h, date);
  if (nowAbs > w.end) return 'missed';
  if (nowAbs < w.start) return 'upcoming';
  return 'open';
}

/** Дата, окно которой открыто прямо сейчас (учитывая окна через полночь), иначе null. */
export function activeDate(h, n = nowFn()) {
  for (const d of [n.date, addDays(n.date, -1)]) {
    if (!isScheduled(h, d)) continue;
    const w = windowAbs(h, d);
    if (n.abs >= w.start && n.abs <= w.end) return d;
  }
  return null;
}

export function indexProofs(proofs) {
  const m = new Map();
  for (const p of proofs) {
    const k = `${p.habit_id}|${p.date}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  return m;
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

export function dayReport(date = nowFn().date) {
  const n = nowFn();
  const habits = listHabits();
  const idx = indexProofs(proofsBetween(date, date));
  const items = habits.map((h) => {
    const ps = idx.get(`${h.id}|${date}`) || [];
    return {
      ...h,
      status: statusOf(h, date, ps, n.abs),
      progress: progressOf(h, ps),
      value: sumValue(ps),
      proofs: ps.length,
    };
  });
  const scheduled = items.filter((i) => i.status !== 'off');
  const done = scheduled.filter((i) => i.status === 'done').length;
  return { date, now: n.hhmm, percent: pct(done, scheduled.length) ?? 0, done, total: scheduled.length, habits: items };
}

function habitsForRange(from, to) {
  return listHabits({ includeArchived: true })
    .filter((h) => h.start_date <= to && (!h.archived_date || h.archived_date > from));
}

export function monthReport(ym) {
  const n = nowFn();
  const days = monthDays(ym);
  const from = days[0];
  const to = days.at(-1);
  const habits = habitsForRange(from, to);
  const idx = indexProofs(proofsBetween(from, to));

  const out = habits.map((h) => {
    const cells = days.map((d) => {
      const ps = idx.get(`${h.id}|${d}`) || [];
      return { d, s: d > n.date ? (isScheduled(h, d) ? 'future' : 'off') : statusOf(h, d, ps, n.abs), p: progressOf(h, ps) };
    });
    return {
      id: h.id, name: h.name, emoji: h.emoji, color: h.color, kind: h.kind, archived: !!h.archived_date,
      done: cells.filter((c) => c.s === 'done').length,
      planned: cells.filter((c) => c.s !== 'off').length,
      cells,
    };
  });

  const daily = days.map((d, i) => {
    if (d > n.date) return { date: d, percent: null };
    let done = 0; let total = 0;
    for (const h of out) {
      const s = h.cells[i].s;
      if (s === 'off') continue;
      total++;
      if (s === 'done') done++;
    }
    return { date: d, percent: pct(done, total), done, total };
  });

  return { ym, today: n.date, days, habits: out, daily };
}

function streaks(h, today, nowAbs) {
  const idx = indexProofs(allProofsForHabit(h.id));
  let cur = 0; let best = 0;
  const end = h.archived_date && h.archived_date <= today ? addDays(h.archived_date, -1) : today;
  for (let d = h.start_date; d <= end; d = addDays(d, 1)) {
    const s = statusOf(h, d, idx.get(`${h.id}|${d}`) || [], nowAbs);
    if (s === 'done') { cur++; best = Math.max(best, cur); } else if (s === 'missed') cur = 0;
  }
  return { current: cur, best };
}

export function analytics(ym) {
  const n = nowFn();
  const m = monthReport(ym);
  const weekdays = Array.from({ length: 7 }, () => ({ done: 0, total: 0 }));
  let done = 0; let missed = 0;

  const habits = m.habits.map((h) => {
    let hd = 0; let hm = 0;
    h.cells.forEach((c) => {
      if (c.s === 'done') { hd++; weekdays[weekday(c.d)].done++; weekdays[weekday(c.d)].total++; }
      if (c.s === 'missed') { hm++; weekdays[weekday(c.d)].total++; }
    });
    done += hd; missed += hm;
    const full = listHabits({ includeArchived: true }).find((x) => x.id === h.id);
    return { id: h.id, name: h.name, emoji: h.emoji, color: h.color, archived: h.archived, done: hd, missed: hm, rate: pct(hd, hd + hm), ...streaks(full, n.date, n.abs) };
  });

  const counted = m.daily.filter((d) => d.percent !== null);
  return {
    ym,
    today: n.date,
    avg: counted.length ? Math.round(counted.reduce((a, d) => a + d.percent, 0) / counted.length) : null,
    rate: pct(done, done + missed),
    done,
    missed,
    perfectDays: counted.filter((d) => d.percent === 100).length,
    daily: m.daily,
    habits,
    weekdays: weekdays.map((w, i) => ({ wd: i, rate: pct(w.done, w.total) })),
  };
}
