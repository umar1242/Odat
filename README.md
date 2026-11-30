# Odat — дневник привычек с доказательствами

Telegram-бот и Mini App. Привычку можно отметить, только прислав боту **доказательство**: фото, видео, кружок, голосовое или аудио, файл или текст. Отметка принимается **только пока открыто окно привычки**.

Mini App:
- **Сегодня** — процент действия дня, статусы привычек, кнопка «Отметить»;
- **Круги** — календарь на месяц по каждой привычке: закрашен — сделал, пустой — пропустил, частично — количественная не добита;
- **Анализ** — средний % за месяц, выполнение, идеальные дни, график по дням, серии и рекорды, проценты по дням недели;
- **Галерея** — все доказательства по дням с фильтром по привычке;
- **Привычки** — создание и редактирование: иконка, цвет, описание, тип «сделал/нет» или количество, дни недели, окно времени, типы доказательств.

Стек: Node.js ≥ 22.13 (встроенная SQLite `node:sqlite`, без нативных модулей), [grammY](https://grammy.dev), Mini App на чистом HTML/CSS/JS без сборки. Файлы хранятся в самом Telegram, в базе только `file_id`.

---

## Установка на Android (Termux)

> Termux ставь из **F-Droid** или GitHub, версия из Google Play устарела.

### 1. Пакеты
```bash
pkg update && pkg upgrade
pkg install nodejs git cloudflared termux-api
node -v   # должно быть v22.13 или новее
```

### 2. Код
```bash
cd ~
git clone https://github.com/umar1242/Odat.git odat
cd odat
npm install
cp .env.example .env
```

### 3. Бот в @BotFather
1. `/newbot` → придумай имя и username → скопируй **токен** в `.env` → `BOT_TOKEN=...`
2. Пропиши в `.env` адрес Mini App: `WEBAPP_URL=https://odat.твойдомен.uz` (поддомен любой).

### 4. HTTPS через Cloudflare Tunnel
Телефон находится за NAT мобильного интернета или Wi-Fi, поэтому открывать порты не нужно: туннель сам выводит локальный сервер на твой домен по HTTPS.

Нужно, чтобы домен был подключён к Cloudflare (бесплатный план; NS-записи домена указывают на Cloudflare).

```bash
cloudflared tunnel login                      # откроет ссылку, выбери домен
cloudflared tunnel create odat
cloudflared tunnel route dns odat odat.твойдомен.uz
```
Создай файл `~/.cloudflared/config.yml`:
```yaml
tunnel: odat
credentials-file: /data/data/com.termux/files/home/.cloudflared/<ID-туннеля>.json
ingress:
  - hostname: odat.твойдомен.uz
    service: http://127.0.0.1:8080
  - service: http_status:404
```
`<ID-туннеля>` — имя `.json`-файла в `~/.cloudflared/`.

### 5. Первый запуск и OWNER_ID
```bash
npm start
```
Напиши боту `/start`, он пришлёт твой Telegram ID. Впиши его в `.env` → `OWNER_ID=...`, останови (`Ctrl+C`) и запусти снова. Теперь бот отвечает только тебе, а Mini App проверяет подпись Telegram.

### 6. Постоянная работа
```bash
./scripts/start.sh   # бот + туннель в фоне, авто-перезапуск при падении
./scripts/stop.sh    # остановить
tail -f logs/odat.log
```
Чтобы Android не убивал процесс:
- **Настройки → Приложения → Termux → Батарея → Без ограничений**;
- скрипт сам берёт `termux-wake-lock`.

**Автозапуск после перезагрузки:** установи приложение **Termux:Boot** (F-Droid), открой его один раз, затем:
```bash
mkdir -p ~/.termux/boot
printf '#!/data/data/com.termux/files/usr/bin/bash\n~/odat/scripts/start.sh\n' > ~/.termux/boot/odat
chmod +x ~/.termux/boot/odat
```

### Бэкап
Все данные лежат в `data/odat.db`, копируй этот файл, например:
`cp data/odat.db /sdcard/Download/odat-$(date +%F).db` (нужен `termux-setup-storage`).

---

## Как пользоваться
1. Открой Mini App: кнопка **Odat** слева от поля ввода в чате с ботом.
2. Создай привычки во вкладке «Привычки».
3. Когда окно открыто, отмечай привычку одним из двух способов:
   - нажми «Отметить» в Mini App → она закроется → пришли боту доказательство;
   - или просто пришли боту фото, голосовое, текст и т.д. → выбери привычку из кнопок.
4. Для количественных привычек напиши число в подписи (`12`) или ответь боту числом. Несколько доказательств за день суммируются.
5. Команды: `/today` — сводка, `/cancel` — отменить ввод.

## Разработка на компьютере
```bash
NO_BOT=1 DEV_NO_AUTH=1 node src/index.js   # Mini App на http://127.0.0.1:8080 без Telegram
```

## Структура
```
src/
  index.js    запуск сервера и бота
  bot.js      приём доказательств, выбор привычки, команды
  server.js   HTTP API + раздача Mini App
  logic.js    окна, статусы, % дня, месяц, аналитика, серии
  db.js       SQLite-схема и запросы
  auth.js     проверка Telegram initData
  files.js    кеш файлов из Telegram + отдача с Range
  time.js     время в часовом поясе Asia/Tashkent
webapp/       Mini App (index.html, styles.css, app.js)
scripts/      start/stop для Termux
```
