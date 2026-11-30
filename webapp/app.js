const tg = window.Telegram?.WebApp;
const initData = tg?.initData || '';

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const haptic = (t = 'light') => tg?.HapticFeedback?.impactOccurred?.(t);
const fmtNum = (x) => (Number.isInteger(x) ? String(x) : Number(x).toFixed(1).replace(/\.0$/, ''));

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Init-Data': initData },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Ошибка ${r.status}`);
  return j;
}
const fileUrl = (id) => `api/file/${id}?auth=${encodeURIComponent(initData)}`;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const PROOF = {
  photo: 'Фото', video: 'Видео', video_note: 'Кружок', audio: 'Аудио/голос', text: 'Текст', document: 'Файл',
};
const COLORS = ['#ececee', '#7c9cff', '#5ed6a0', '#f5d05e', '#ffb35c', '#ff6b6b', '#c58cff', '#4fd1e8'];
const EMOJIS = ['🏃', '💪', '📚', '🧘', '💧', '🥗', '😴', '✍️', '🎧', '🧠', '🚶', '🌅', '🙏', '💻', '🎸', '🧹'];
const STATUS = { done: 'Выполнено', missed: 'Пропущено', open: 'Открыто', upcoming: 'Скоро', off: 'Не сегодня' };

const fmtDate = (d, opts) => new Date(d + 'T00:00:00Z').toLocaleDateString('ru-RU', { timeZone: 'UTC', ...opts });
const ymLabel = (ym) => fmtDate(ym + '-01', { month: 'long', year: 'numeric' }).replace(' г.', '');
const ymShift = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const daysLabel = (days) => {
  if (days.length === 7) return 'каждый день';
  if (days.join() === '0,1,2,3,4') return 'будни';
  if (days.join() === '5,6') return 'выходные';
  return days.map((d) => WD[d]).join(' ');
};
const targetLabel = (h) => (h.kind === 'count' ? `${fmtNum(h.target)} ${esc(h.unit)}`.trim() : '');

const ICON = {
  chevL: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  chevR: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
};
const TYPE_TAG = { photo: '', video: '▶', video_note: '◉', voice: '🎙', audio: '♪', document: '📄', text: '✎' };

/* ---------------- state / routing ---------------- */
const state = {
  tab: 'today',
  ym: null,
  galleryHabit: null,
  habits: [],
};

const views = { today: renderToday, circles: renderCircles, stats: renderStats, gallery: renderGallery, habits: renderHabits };

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo(0, 0);
  render();
}

async function render() {
  const view = $('#view');
  if (!view.dataset.tab || view.dataset.tab !== state.tab) view.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  view.dataset.tab = state.tab;
  try {
    await views[state.tab](view);
  } catch (e) {
    view.innerHTML = `<div class="empty"><b>Не удалось загрузить</b>${esc(e.message)}</div>`;
  }
}

function monthSwitcher() {
  return `<div class="month-sw">
    <button class="icon-btn" data-ym="-1">${ICON.chevL}</button>
    <div class="label">${ymLabel(state.ym)}</div>
    <button class="icon-btn" data-ym="1">${ICON.chevR}</button>
  </div>`;
}
function bindMonth(view) {
  view.querySelectorAll('[data-ym]').forEach((b) => b.addEventListener('click', () => {
    haptic();
    state.ym = ymShift(state.ym, Number(b.dataset.ym));
    render();
  }));
}

/* ---------------- today ---------------- */
async function renderToday(view) {
  const r = await api('today');
  state.ym ||= r.date.slice(0, 7);
  const scheduled = r.habits.filter((h) => h.status !== 'off');
  const off = r.habits.filter((h) => h.status === 'off');
  const C = 2 * Math.PI * 48;
  const counts = { done: 0, open: 0, upcoming: 0, missed: 0 };
  scheduled.forEach((h) => { counts[h.status]++; });

  const card = (h) => {
    const pct = Math.round(h.progress * 100);
    const prog = h.kind === 'count'
      ? `<div class="pbar"><span style="width:${pct}%"></span></div>` : '';
    const val = h.kind === 'count' ? `<span>${fmtNum(h.value)} / ${targetLabel(h)}</span>` : '';
    const right = h.status === 'done'
      ? `<div class="check on">${ICON.check}</div>`
      : h.status === 'open'
        ? '<button class="btn sm primary" data-mark>Отметить</button>'
        : `<div class="check ${h.status === 'missed' ? 'miss' : ''}"></div>`;
    return `<div class="card habit ${h.status}" style="--c:${h.color}" data-id="${h.id}">
      <div class="ico">${esc(h.emoji)}</div>
      <div class="body">
        <div class="name">${esc(h.name)}</div>
        <div class="info"><span class="chip ${h.status}">${STATUS[h.status]}</span><span>${h.win_start}–${h.win_end}</span>${val}</div>
        ${prog}
      </div>
      ${right}
    </div>`;
  };

  view.innerHTML = `
    <div class="head"><div><h1>Сегодня</h1><div class="sub">${fmtDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${r.now}</div></div></div>
    <div class="card hero">
      <div class="ring">
        <svg viewBox="0 0 112 112"><circle class="track" cx="56" cy="56" r="48" fill="none" stroke-width="9"/>
        <circle class="bar" cx="56" cy="56" r="48" fill="none" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="val">${r.percent}<small>%</small></div>
      </div>
      <div class="hero-info">
        <div class="big">${r.total ? `${r.done} из ${r.total} выполнено` : 'Сегодня свободный день'}</div>
        <div class="meta">${r.total ? (r.percent === 100 ? 'Идеальный день 🔥' : 'Процент действия дня') : 'По расписанию ничего нет'}</div>
        <div class="legend">
          <span><i style="background:var(--done)"></i>${counts.done} готово</span>
          <span><i style="background:var(--open)"></i>${counts.open} открыто</span>
          <span><i style="background:var(--muted)"></i>${counts.upcoming} скоро</span>
          <span><i style="background:var(--miss)"></i>${counts.missed} пропуск</span>
        </div>
      </div>
    </div>
    ${r.habits.length ? '' : '<div class="empty" style="margin-top:16px"><b>Привычек пока нет</b>Создай первую во вкладке «Привычки».<br><br><button class="btn primary" data-go="habits">Создать привычку</button></div>'}
    ${scheduled.length ? `<div class="section-title">По расписанию</div><div class="list">${scheduled.map(card).join('')}</div>` : ''}
    ${off.length ? `<div class="section-title">Не сегодня</div><div class="list">${off.map(card).join('')}</div>` : ''}
  `;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const bar = view.querySelector('.ring .bar');
    if (bar) bar.style.strokeDashoffset = C * (1 - r.percent / 100);
  }));
  view.querySelector('[data-go]')?.addEventListener('click', () => setTab('habits'));
  view.querySelectorAll('[data-mark]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = Number(b.closest('[data-id]').dataset.id);
    openMark(r.habits.find((h) => h.id === id));
  }));
}

function openMark(h) {
  haptic('medium');
  const body = openSheet(`
    <div class="mark-head" style="--c:${h.color}">
      <div class="habit" style="padding:0"><div class="ico">${esc(h.emoji)}</div></div>
      <div><h2 style="margin:0">${esc(h.name)}</h2><div class="muted" style="font-size:13px">Окно ${h.win_start}–${h.win_end}</div></div>
    </div>
    ${h.description ? `<p class="muted" style="margin:0 0 14px">${esc(h.description)}</p>` : ''}
    ${h.kind === 'count' ? `<div class="field"><label>Сколько ${h.unit ? `(${esc(h.unit)})` : ''} — сейчас ${fmtNum(h.value)} из ${fmtNum(h.target)}</label>
      <input class="input" id="mVal" type="number" inputmode="decimal" min="0" step="any" placeholder="Например, ${fmtNum(Math.max(1, h.target - h.value))}"></div>` : ''}
    <ol class="steps">
      <li>Нажми <b>«Отправить доказательство»</b> — Mini App закроется.</li>
      <li>В чате пришли боту: <b>${h.proof_types.map((t) => PROOF[t].toLowerCase()).join(', ')}</b>.</li>
      <li>Бот сам засчитает его для «${esc(h.name)}».</li>
    </ol>
    <div class="actions">
      <button class="btn primary block" id="mGo">Отправить доказательство</button>
      <button class="btn block" data-close>Отмена</button>
    </div>
  `);
  $('#mGo', body).addEventListener('click', async () => {
    const value = $('#mVal', body)?.value ?? null;
    try {
      await api('intent', { method: 'POST', body: { habitId: h.id, value } });
      tg?.HapticFeedback?.notificationOccurred?.('success');
      if (tg?.close) tg.close(); else { closeSheet(); toast('Жду доказательство в чате'); }
    } catch (e) { toast(e.message); }
  });
}

/* ---------------- circles ---------------- */
async function renderCircles(view) {
  if (!state.ym) state.ym = (await api('today')).date.slice(0, 7);
  const m = await api(`month?ym=${state.ym}`);
  const lead = (new Date(m.days[0] + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const habits = m.habits.filter((h) => !h.archived || h.done > 0);

  const cell = (c) => {
    let cls = c.s;
    if ((c.s === 'missed' || c.s === 'open' || c.s === 'upcoming') && c.p > 0) cls = 'partial';
    const day = Number(c.d.slice(8));
    return `<div class="dot ${cls} ${c.d === m.today ? 'today' : ''}" style="--p:${Math.round(c.p * 100)}" title="${c.d}">${day}</div>`;
  };

  view.innerHTML = `
    <div class="head"><div><h1>Круги</h1><div class="sub">Закрашен — сделал, пустой — пропустил</div></div>${monthSwitcher()}</div>
    ${habits.length ? habits.map((h) => `
      <div class="card ccard" style="--c:${h.color}">
        <div class="ccard-head"><div class="t">${esc(h.emoji)} <span>${esc(h.name)}</span></div><div class="n">${h.done} / ${h.planned}</div></div>
        <div class="wd-row">${WD.map((w) => `<div>${w}</div>`).join('')}</div>
        <div class="cgrid">${'<div></div>'.repeat(lead)}${h.cells.map(cell).join('')}</div>
      </div>`).join('') : '<div class="empty"><b>Пусто</b>В этом месяце нет привычек.</div>'}
  `;
  bindMonth(view);
}

/* ---------------- stats ---------------- */
function dailyChart(daily, today) {
  const W = 320; const H = 130; const pl = 22; const pb = 16; const pt = 6;
  const n = daily.length;
  const bw = (W - pl) / n;
  const y = (p) => pt + (H - pt - pb) * (1 - p / 100);
  const grid = [0, 50, 100].map((p) => `<line class="grid" x1="${pl}" x2="${W}" y1="${y(p)}" y2="${y(p)}"/><text x="${pl - 5}" y="${y(p) + 3}" text-anchor="end">${p}</text>`).join('');
  const bars = daily.map((d, i) => {
    const x = pl + i * bw + bw * 0.18;
    const w = bw * 0.64;
    if (d.percent == null) return `<rect x="${x}" y="${y(0) - 2}" width="${w}" height="2" rx="1" fill="var(--line)"/>`;
    const h = Math.max(2, y(0) - y(d.percent));
    const fill = d.percent === 100 ? 'var(--done)' : d.date === today ? 'var(--open)' : 'var(--accent)';
    return `<rect x="${x}" y="${y(0) - h}" width="${w}" height="${h}" rx="${Math.min(3, w / 2)}" fill="${fill}" opacity="${d.percent === 0 ? 0.4 : 1}"><title>${d.date}: ${d.percent}%</title></rect>`;
  }).join('');
  const labels = daily.map((d, i) => {
    const day = Number(d.date.slice(8));
    return day === 1 || day % 5 === 0 ? `<text x="${pl + i * bw + bw / 2}" y="${H - 3}" text-anchor="middle">${day}</text>` : '';
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}">${grid}${bars}${labels}</svg>`;
}

async function renderStats(view) {
  if (!state.ym) state.ym = (await api('today')).date.slice(0, 7);
  const a = await api(`analytics?ym=${state.ym}`);
  const best = Math.max(0, ...a.habits.map((h) => h.best));
  const v = (x, suf = '%') => (x == null ? '<span class="faint">—</span>' : `${x}<small>${suf}</small>`);

  view.innerHTML = `
    <div class="head"><div><h1>Анализ</h1><div class="sub">Статистика за месяц</div></div>${monthSwitcher()}</div>
    <div class="tiles">
      <div class="card tile"><div class="k">Средний % дня</div><div class="v">${v(a.avg)}</div></div>
      <div class="card tile"><div class="k">Выполнение</div><div class="v">${v(a.rate)}</div></div>
      <div class="card tile"><div class="k">Сделано / пропущено</div><div class="v">${a.done}<small> / ${a.missed}</small></div></div>
      <div class="card tile"><div class="k">Идеальных дней</div><div class="v">${a.perfectDays}<small> 🔥</small></div></div>
    </div>

    <div class="section-title">Процент по дням</div>
    <div class="card chart">${dailyChart(a.daily, a.today)}</div>

    <div class="section-title">Привычки</div>
    ${a.habits.length ? `<div class="card">${a.habits.map((h) => `
      <div class="hbar" style="--c:${h.color}">
        <div class="t">${esc(h.emoji)} <span>${esc(h.name)}</span></div>
        <div class="r">${h.rate == null ? '<span class="faint">—</span>' : h.rate + '%'}</div>
        <div class="track"><span style="width:${h.rate ?? 0}%"></span></div>
        <div class="s"><span>Серия: <b>${h.current}</b></span><span>Рекорд: <b>${h.best}</b>${h.best && h.best === best ? ' 🏆' : ''}</span><span>${h.done}/${h.done + h.missed}</span></div>
      </div>`).join('')}</div>` : '<div class="empty">Нет данных</div>'}

    <div class="section-title">По дням недели</div>
    <div class="card wd-bars">${a.weekdays.map((w) => `
      <div class="col"><div class="p">${w.rate ?? '–'}</div><div class="b ${w.rate == null ? 'na' : ''}" style="height:${w.rate == null ? 3 : Math.max(3, w.rate * 0.8)}px"></div><div class="l">${WD[w.wd]}</div></div>`).join('')}
    </div>
  `;
  bindMonth(view);
}

/* ---------------- gallery ---------------- */
function galleryTile(p, h) {
  let inner;
  if (p.type === 'photo') inner = `<img loading="lazy" src="${fileUrl(p.id)}" alt="">`;
  else if (p.type === 'text') inner = `<div class="gtext">${esc(p.text)}</div>`;
  else if (p.type === 'video' || p.type === 'video_note') inner = `<div class="gi">${ICON.play}${p.type === 'video_note' ? 'Кружок' : 'Видео'}</div>`;
  else if (p.type === 'voice' || p.type === 'audio') inner = `<div class="gi">${ICON.mic}${p.type === 'voice' ? 'Голосовое' : 'Аудио'}</div>`;
  else inner = `<div class="gi">${ICON.file}${esc(p.file_name || 'Файл')}</div>`;
  return `<button class="gitem" data-pid="${p.id}">${inner}<span class="tag" title="${esc(h?.name)}">${esc(h?.emoji || '•')}</span></button>`;
}

async function renderGallery(view) {
  if (!state.ym) state.ym = (await api('today')).date.slice(0, 7);
  const q = `proofs?ym=${state.ym}${state.galleryHabit ? `&habitId=${state.galleryHabit}` : ''}`;
  const [proofs, habits] = await Promise.all([api(q), api('habits')]);
  state.habits = habits;
  const hmap = Object.fromEntries(habits.map((h) => [h.id, h]));
  const byDay = new Map();
  proofs.forEach((p) => { if (!byDay.has(p.date)) byDay.set(p.date, []); byDay.get(p.date).push(p); });

  view.innerHTML = `
    <div class="head"><div><h1>Галерея</h1><div class="sub">${proofs.length} доказательств</div></div>${monthSwitcher()}</div>
    <div class="chips">
      <button class="fchip ${state.galleryHabit ? '' : 'on'}" data-h="">Все</button>
      ${habits.map((h) => `<button class="fchip ${state.galleryHabit === h.id ? 'on' : ''}" data-h="${h.id}">${esc(h.emoji)} ${esc(h.name)}</button>`).join('')}
    </div>
    ${proofs.length ? [...byDay].map(([d, ps]) => `
      <div class="gday">${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'long' })}</div>
      <div class="ggrid">${ps.map((p) => galleryTile(p, hmap[p.habit_id])).join('')}</div>`).join('')
    : '<div class="empty"><b>Пока пусто</b>Здесь появятся фото, видео, голосовые и заметки, которые ты отправишь боту.</div>'}
  `;
  bindMonth(view);
  view.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => {
    haptic();
    state.galleryHabit = b.dataset.h ? Number(b.dataset.h) : null;
    render();
  }));
  view.querySelectorAll('[data-pid]').forEach((b) => b.addEventListener('click', () => {
    const p = proofs.find((x) => x.id === Number(b.dataset.pid));
    openViewer(p, hmap[p.habit_id]);
  }));
}

function openViewer(p, h) {
  haptic();
  const src = fileUrl(p.id);
  let media;
  if (p.type === 'photo') media = `<img class="viewer-media" src="${src}" alt="">`;
  else if (p.type === 'video') media = `<video class="viewer-media" src="${src}" controls playsinline autoplay></video>`;
  else if (p.type === 'video_note') media = `<video class="viewer-media round" src="${src}" controls playsinline autoplay></video>`;
  else if (p.type === 'voice' || p.type === 'audio') media = `<audio src="${src}" controls autoplay></audio>`;
  else if (p.type === 'text') media = `<div class="viewer-text">${esc(p.text)}</div>`;
  else media = `<a class="btn block" href="${src}" download="${esc(p.file_name || 'file')}">Скачать ${esc(p.file_name || 'файл')}</a>`;
  const cap = p.type !== 'text' && p.text ? `<p style="margin:12px 0 0">${esc(p.text)}</p>` : '';
  const time = new Date(p.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
  const body = openSheet(`
    ${media}${cap}
    <div class="viewer-meta"><span>${esc(h?.emoji)} ${esc(h?.name || 'Привычка')}${p.value && h?.kind === 'count' ? ` · ${fmtNum(p.value)} ${esc(h.unit)}` : ''}</span><span>${fmtDate(p.date, { day: 'numeric', month: 'long' })}, ${time}</span></div>
    <div class="actions" style="margin-top:16px"><button class="btn block danger" id="delP">Удалить доказательство</button></div>
  `);
  body.querySelectorAll('img, video, audio').forEach((m) => m.addEventListener('error', () => {
    fetch(src).then((r) => r.json()).then((j) => toast(j.error || 'Не удалось загрузить')).catch(() => toast('Не удалось загрузить'));
  }, { once: true }));
  $('#delP', body).addEventListener('click', () => confirmDo('Удалить это доказательство? Если оно было единственным, отметка за день снимется.', async () => {
    await api(`proofs/${p.id}`, { method: 'DELETE' });
    closeSheet();
    render();
  }));
}

/* ---------------- habits ---------------- */
async function renderHabits(view) {
  const habits = await api('habits');
  state.habits = habits;
  view.innerHTML = `
    <div class="head"><div><h1>Привычки</h1><div class="sub">${habits.length ? `${habits.length} активных` : 'Начни с одной'}</div></div>
      <button class="btn primary sm" id="addH">+ Новая</button></div>
    ${habits.length ? `<div class="card">${habits.map((h) => `
      <button class="hrow" data-id="${h.id}" style="--c:${h.color}">
        <div class="ico">${esc(h.emoji)}</div>
        <div class="body"><div class="name">${esc(h.name)}</div>
          <div class="info">${h.win_start}–${h.win_end} · ${daysLabel(h.days)}${h.kind === 'count' ? ` · ${targetLabel(h)}` : ''}</div></div>
        <div class="chev">${ICON.chevR.replace('<svg', '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"')}</div>
      </button>`).join('')}</div>` : '<div class="empty"><b>Нет привычек</b>Добавь привычку: название, окно времени, дни и чем будешь подтверждать.</div>'}
  `;
  $('#addH').addEventListener('click', () => openHabitForm());
  view.querySelectorAll('.hrow').forEach((b) => b.addEventListener('click', () => openHabitForm(habits.find((h) => h.id === Number(b.dataset.id)))));
}

function openHabitForm(h) {
  haptic();
  const f = h ? structuredClone(h) : {
    name: '', emoji: '🏃', color: COLORS[1], description: '', kind: 'check', target: 1, unit: '',
    days: [0, 1, 2, 3, 4, 5, 6], win_start: '06:00', win_end: '22:00', proof_types: ['photo', 'video', 'video_note'],
  };
  const body = openSheet(`
    <h2>${h ? 'Редактировать' : 'Новая привычка'}</h2>
    <div class="field"><label>Иконка и название</label>
      <div class="row-emoji"><input class="input" id="fEmoji" maxlength="8" value="${esc(f.emoji)}"><input class="input" id="fName" maxlength="60" placeholder="Например, Зарядка" value="${esc(f.name)}"></div>
      <div class="picks" style="margin-top:6px">${EMOJIS.map((e) => `<button class="pick emo" data-emo="${e}">${e}</button>`).join('')}</div>
    </div>
    <div class="field"><label>Цвет</label><div class="colors">${COLORS.map((c) => `<button data-color="${c}" style="--c:${c}" class="${c === f.color ? 'on' : ''}"></button>`).join('')}</div></div>
    <div class="field"><label>Описание</label><textarea class="input" id="fDesc" maxlength="500" placeholder="Зачем и как (необязательно)">${esc(f.description)}</textarea></div>
    <div class="field"><label>Тип</label>
      <div class="seg" id="fKind"><button data-k="check">Сделал / нет</button><button data-k="count">Количество</button></div>
      <div class="row2" id="fCount" style="margin-top:10px">
        <input class="input" id="fTarget" type="number" inputmode="decimal" min="0" step="any" placeholder="Цель, напр. 20" value="${f.kind === 'count' ? f.target : ''}">
        <input class="input" id="fUnit" maxlength="20" placeholder="Ед., напр. стр." value="${esc(f.unit)}">
      </div>
    </div>
    <div class="field"><label>Дни недели</label><div class="days" id="fDays">${WD.map((w, i) => `<button class="pick" data-d="${i}">${w}</button>`).join('')}</div></div>
    <div class="field"><label>Окно для отметки</label>
      <div class="row2"><input class="input" id="fStart" type="time" value="${f.win_start}"><input class="input" id="fEnd" type="time" value="${f.win_end}"></div>
      <div class="hint">После окончания окна отметить нельзя. Если конец раньше начала — окно переходит через полночь.</div>
    </div>
    <div class="field"><label>Чем подтверждать</label><div class="picks" id="fProof">${Object.entries(PROOF).map(([k, l]) => `<button class="pick" data-p="${k}">${l}</button>`).join('')}</div></div>
    <div class="actions">
      <button class="btn primary block" id="fSave">${h ? 'Сохранить' : 'Создать'}</button>
      ${h ? '<button class="btn block danger" id="fDel">Удалить привычку</button>' : ''}
    </div>
  `);

  const sync = () => {
    body.querySelectorAll('#fKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === f.kind));
    $('#fCount', body).hidden = f.kind !== 'count';
    body.querySelectorAll('#fDays .pick').forEach((b) => b.classList.toggle('on', f.days.includes(Number(b.dataset.d))));
    body.querySelectorAll('#fProof .pick').forEach((b) => b.classList.toggle('on', f.proof_types.includes(b.dataset.p)));
    body.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color === f.color));
  };
  sync();
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  body.querySelectorAll('[data-emo]').forEach((b) => b.addEventListener('click', () => { $('#fEmoji', body).value = b.dataset.emo; haptic(); }));
  body.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => { f.color = b.dataset.color; haptic(); sync(); }));
  body.querySelectorAll('#fKind button').forEach((b) => b.addEventListener('click', () => { f.kind = b.dataset.k; haptic(); sync(); }));
  body.querySelectorAll('#fDays .pick').forEach((b) => b.addEventListener('click', () => { f.days = toggle(f.days, Number(b.dataset.d)); haptic(); sync(); }));
  body.querySelectorAll('#fProof .pick').forEach((b) => b.addEventListener('click', () => { f.proof_types = toggle(f.proof_types, b.dataset.p); haptic(); sync(); }));

  $('#fSave', body).addEventListener('click', async () => {
    const payload = {
      ...f,
      name: $('#fName', body).value,
      emoji: $('#fEmoji', body).value,
      description: $('#fDesc', body).value,
      target: Number($('#fTarget', body).value || 0),
      unit: $('#fUnit', body).value,
      win_start: $('#fStart', body).value,
      win_end: $('#fEnd', body).value,
    };
    try {
      await api(h ? `habits/${h.id}` : 'habits', { method: h ? 'PUT' : 'POST', body: payload });
      tg?.HapticFeedback?.notificationOccurred?.('success');
      closeSheet();
      toast(h ? 'Сохранено' : 'Привычка создана');
      render();
    } catch (e) { toast(e.message); }
  });
  $('#fDel', body)?.addEventListener('click', () => confirmDo(`Удалить «${h.name}»? История и доказательства сохранятся в статистике.`, async () => {
    await api(`habits/${h.id}`, { method: 'DELETE' });
    closeSheet();
    render();
  }));
}

/* ---------------- sheet ---------------- */
function openSheet(html) {
  const sheet = $('#sheet');
  const body = $('#sheetBody');
  body.innerHTML = html;
  body.scrollTop = 0;
  sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  tg?.BackButton?.show();
  body.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  return body;
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheetBody').innerHTML = '';
  document.body.style.overflow = '';
  tg?.BackButton?.hide();
}
function confirmDo(text, fn) {
  const run = async (ok) => { if (ok) { try { await fn(); } catch (e) { toast(e.message); } } };
  if (tg?.showConfirm && tg.platform !== 'unknown') tg.showConfirm(text, run);
  else run(window.confirm(text));
}

/* ---------------- boot ---------------- */
$('#sheet .sheet-backdrop').addEventListener('click', closeSheet);
tg?.BackButton?.onClick(closeSheet);
document.querySelectorAll('#tabbar button').forEach((b) => b.addEventListener('click', () => { haptic(); setTab(b.dataset.tab); }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#sheet').hidden) render(); });

if (tg) {
  tg.ready();
  tg.expand();
  try { tg.setHeaderColor('#0a0a0b'); tg.setBackgroundColor('#0a0a0b'); tg.setBottomBarColor?.('#0a0a0b'); } catch { /* старые клиенты */ }
  tg.disableVerticalSwipes?.();
}
render();
