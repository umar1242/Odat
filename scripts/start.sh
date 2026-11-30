#!/data/data/com.termux/files/usr/bin/bash
# Запуск Odat + Cloudflare Tunnel в Termux. Логи: ~/odat/logs/
cd "$(dirname "$0")/.." || exit 1
mkdir -p logs
termux-wake-lock 2>/dev/null

# туннель (имя туннеля из `cloudflared tunnel create odat`)
pgrep -f "cloudflared tunnel run" >/dev/null || nohup cloudflared tunnel run odat >> logs/tunnel.log 2>&1 &

# бот + сервер с авто-перезапуском при падении
pgrep -f "odat-loop" >/dev/null || nohup bash -c 'exec -a odat-loop bash -c "while true; do npm start; echo \"[\$(date)] перезапуск\"; sleep 5; done"' >> logs/odat.log 2>&1 &

echo "Odat запущен. Логи: tail -f logs/odat.log logs/tunnel.log"
