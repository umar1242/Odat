import { Bot, InlineKeyboard } from 'grammy';
import { config } from './config.js';
import { addProof, getHabit, listHabits, proofsBetween } from './db.js';
import { CATEGORY_OF, activeDate, dayReport, sumValue, windowAbs } from './logic.js';
import { now } from './time.js';
import { takeIntent } from './state.js';

const CATEGORY_LABEL = {
  photo: 'фото', video: 'видео', video_note: 'кружок', audio: 'аудио/голосовое', text: 'текст', document: 'файл',
};
const STATUS_ICON = { done: '✅', missed: '❌', open: '🟡', upcoming: '⏳', off: '▫️' };

function extractProof(msg) {
  const cap = msg.caption ?? null;
  if (msg.photo) { const p = msg.photo.at(-1); return { type: 'photo', file_id: p.file_id, file_unique_id: p.file_unique_id, mime: 'image/jpeg', text: cap }; }
  if (msg.video_note) { const v = msg.video_note; return { type: 'video_note', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: 'video/mp4' }; }
  if (msg.animation) { const v = msg.animation; return { type: 'video', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: v.mime_type || 'video/mp4', text: cap }; }
  if (msg.video) { const v = msg.video; return { type: 'video', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: v.mime_type || 'video/mp4', file_name: v.file_name, text: cap }; }
  if (msg.voice) { const v = msg.voice; return { type: 'voice', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: v.mime_type || 'audio/ogg', text: cap }; }
  if (msg.audio) { const v = msg.audio; return { type: 'audio', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: v.mime_type || 'audio/mpeg', file_name: v.file_name, text: cap }; }
  if (msg.document) { const v = msg.document; return { type: 'document', file_id: v.file_id, file_unique_id: v.file_unique_id, mime: v.mime_type || 'application/octet-stream', file_name: v.file_name, text: cap }; }
  if (msg.text) return { type: 'text', text: msg.text };
  return null;
}

const parseNumber = (s) => {
  const m = /^\s*(\d+(?:[.,]\d+)?)/.exec(s || '');
  return m ? Number(m[1].replace(',', '.')) : null;
};

const fmtNum = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ''));

/** Можно ли прямо сейчас засчитать это доказательство для привычки. */
function eligibility(h, proof, n = now()) {
  if (!h || h.archived_date) return { ok: false, reason: 'Привычка не найдена.' };
  const date = activeDate(h, n);
  if (!date) return { ok: false, reason: `Окно для «${h.name}» сейчас закрыто (${h.win_start}–${h.win_end}).` };
  const cat = CATEGORY_OF[proof.type];
  if (!h.proof_types.includes(cat)) {
    return { ok: false, reason: `Для «${h.name}» принимается: ${h.proof_types.map((c) => CATEGORY_LABEL[c]).join(', ')}.` };
  }
  if (h.kind === 'check') {
    const done = proofsBetween(date, date, h.id).length > 0;
    if (done) return { ok: false, reason: `«${h.name}» уже отмечена.` };
  }
  return { ok: true, date };
}

export function createBot() {
  const bot = new Bot(config.botToken);

  // key -> { proofs: [], groupId, captionValue }
  const pending = new Map();
  // media_group_id -> { habitId, date } — чтобы весь альбом ушёл в одну привычку
  const groupAssign = new Map();
  let awaitingValue = null; // { key, habitId, date }

  bot.use(async (ctx, next) => {
    const uid = ctx.from?.id;
    if (ctx.chat && ctx.chat.type !== 'private') return;
    if (!config.ownerId) {
      if (ctx.message) await ctx.reply(`Твой Telegram ID: <code>${uid}</code>\nВпиши его в .env как OWNER_ID и перезапусти бота.`, { parse_mode: 'HTML' });
      return;
    }
    if (uid !== config.ownerId) {
      if (ctx.message) await ctx.reply('Это личный бот 🙂');
      return;
    }
    return next();
  });

  const openKb = () => (config.webappUrl ? new InlineKeyboard().webApp('Открыть Odat', config.webappUrl) : undefined);

  bot.command('start', (ctx) => ctx.reply(
    'Привет! Это <b>Odat</b> — дневник привычек.\n\n'
    + '• Привычки создаются и смотрятся в Mini App (кнопка ниже или меню).\n'
    + '• Чтобы отметить привычку, пришли сюда доказательство: фото, видео, кружок, голосовое, аудио, файл или текст — и выбери привычку.\n'
    + '• Для количественных привычек напиши число в подписи (например «25») или ответь на вопрос бота.\n'
    + '• Отметить можно только пока открыто окно привычки.\n\n'
    + '/today — сводка за сегодня',
    { parse_mode: 'HTML', reply_markup: openKb() },
  ));

  bot.command('today', (ctx) => {
    const r = dayReport();
    if (!r.habits.length) return ctx.reply('Привычек пока нет. Создай их в Mini App.', { reply_markup: openKb() });
    const lines = r.habits.filter((h) => h.status !== 'off').map((h) => {
      const prog = h.kind === 'count' ? ` — ${fmtNum(h.value)}/${fmtNum(h.target)} ${h.unit}` : '';
      return `${STATUS_ICON[h.status]} ${h.emoji} ${h.name} <i>${h.win_start}–${h.win_end}</i>${prog}`;
    });
    return ctx.reply(`<b>Сегодня: ${r.percent}%</b> (${r.done}/${r.total})\n\n${lines.join('\n') || 'Сегодня по расписанию ничего нет.'}`, { parse_mode: 'HTML' });
  });

  bot.command('cancel', (ctx) => {
    awaitingValue = null;
    pending.clear();
    return ctx.reply('Отменено.');
  });

  async function assign(ctx, key, h, date, value) {
    const p = pending.get(key);
    if (!p) return;
    pending.delete(key);
    awaitingValue = null;
    // окно могло закрыться, пока выбирали
    if (now().abs > windowAbs(h, date).end) {
      return ctx.reply(`Окно для «${h.name}» уже закрылось — не засчитано.`);
    }
    p.proofs.forEach((proof, i) => addProof({ ...proof, habit_id: h.id, date, value: h.kind === 'count' ? (i === 0 ? value : 0) : 1 }));
    if (p.groupId) groupAssign.set(p.groupId, { habitId: h.id, date });
    const total = sumValue(proofsBetween(date, date, h.id));
    const prog = h.kind === 'count' ? ` — ${fmtNum(total)}/${fmtNum(h.target)} ${h.unit}${total >= h.target ? ' 🎉' : ''}` : '';
    const r = dayReport(date);
    return ctx.reply(`✅ ${h.emoji} <b>${h.name}</b>${prog}\nДень: ${r.percent}% (${r.done}/${r.total})`, { parse_mode: 'HTML' });
  }

  async function afterPick(ctx, key, h, date) {
    const p = pending.get(key);
    if (h.kind === 'count' && p.captionValue == null) {
      awaitingValue = { key, habitId: h.id, date };
      return ctx.reply(`Сколько${h.unit ? ` (${h.unit})` : ''}? Отправь число. Цель: ${fmtNum(h.target)}.\n/cancel — отмена`);
    }
    return assign(ctx, key, h, date, p.captionValue ?? 0);
  }

  bot.on('callback_query:data', async (ctx) => {
    const [act, key, hid] = ctx.callbackQuery.data.split(':');
    const p = pending.get(key);
    if (!p) { await ctx.answerCallbackQuery({ text: 'Устарело' }); return; }
    if (act === 'x') {
      pending.delete(key);
      await ctx.answerCallbackQuery();
      await ctx.editMessageText('Отменено.');
      return;
    }
    const h = getHabit(hid);
    const el = eligibility(h, p.proofs[0]);
    await ctx.answerCallbackQuery();
    if (!el.ok) { pending.delete(key); await ctx.editMessageText(el.reason); return; }
    await ctx.editMessageText(`→ ${h.emoji} ${h.name}`);
    await afterPick(ctx, key, h, el.date);
  });

  bot.on('message', async (ctx) => {
    const msg = ctx.message;
    if (msg.text?.startsWith('/')) return ctx.reply('Неизвестная команда. /start — помощь.');

    if (awaitingValue && msg.text) {
      const v = parseNumber(msg.text);
      if (v == null) return ctx.reply('Нужно число. Или /cancel');
      const { key, habitId, date } = awaitingValue;
      return assign(ctx, key, getHabit(habitId), date, v);
    }

    const proof = extractProof(msg);
    if (!proof) return ctx.reply('Этот тип сообщения не подходит как доказательство.');
    const gid = msg.media_group_id;

    // остальные файлы альбома
    if (gid) {
      const ga = groupAssign.get(gid);
      if (ga) {
        const h = getHabit(ga.habitId);
        if (h) addProof({ ...proof, habit_id: h.id, date: ga.date, value: h.kind === 'count' ? 0 : 1 });
        return;
      }
      const pk = pending.get('g' + gid);
      if (pk) { pk.proofs.push(proof); return; }
    }

    const key = gid ? 'g' + gid : 'm' + msg.message_id;
    pending.set(key, { proofs: [proof], groupId: gid, captionValue: parseNumber(proof.text) });
    for (const k of pending.keys()) if (pending.size > 20) pending.delete(k); // не копим мусор

    const intent = takeIntent();
    if (intent) {
      const h = getHabit(intent.habitId);
      const el = eligibility(h, proof);
      if (el.ok) {
        if (intent.value != null) pending.get(key).captionValue = intent.value;
        return afterPick(ctx, key, h, el.date);
      }
      await ctx.reply(el.reason);
    }

    const n = now();
    const habits = listHabits();
    const eligible = habits.filter((h) => eligibility(h, proof, n).ok);
    if (!eligible.length) {
      pending.delete(key);
      const open = habits.filter((h) => activeDate(h, n));
      const hint = open.length
        ? `Сейчас открыты: ${open.map((h) => `${h.emoji} ${h.name} (${h.proof_types.map((c) => CATEGORY_LABEL[c]).join(', ')})`).join('; ')}.`
        : 'Сейчас нет привычек с открытым окном.';
      return ctx.reply(`Не к чему прикрепить это доказательство. ${hint}`);
    }
    const kb = new InlineKeyboard();
    eligible.forEach((h) => kb.text(`${h.emoji} ${h.name}`, `p:${key}:${h.id}`).row());
    kb.text('Отмена', `x:${key}`);
    return ctx.reply('К какой привычке это доказательство?', { reply_markup: kb, reply_parameters: { message_id: msg.message_id } });
  });

  bot.catch((err) => console.error('bot error:', err.error ?? err));
  return bot;
}

export async function setupBotUi(bot) {
  await bot.api.setMyCommands([
    { command: 'start', description: 'Помощь' },
    { command: 'today', description: 'Сводка за сегодня' },
    { command: 'cancel', description: 'Отменить ввод' },
  ]);
  if (config.webappUrl.startsWith('https://')) {
    await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Odat', web_app: { url: config.webappUrl } } });
  }
}
