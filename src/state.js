// Состояние в памяти: бот рассчитан на одного пользователя.
const INTENT_TTL = 10 * 60 * 1000;
let intent = null;

/** Mini App нажали «Отметить» — следующее доказательство в чате относится к этой привычке. */
export function setIntent({ habitId, date, value }) {
  intent = { habitId, date, value, expires: Date.now() + INTENT_TTL };
}

export function takeIntent() {
  if (!intent || intent.expires < Date.now()) { intent = null; return null; }
  const i = intent;
  intent = null;
  return i;
}
