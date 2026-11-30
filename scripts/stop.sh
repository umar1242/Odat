#!/data/data/com.termux/files/usr/bin/bash
pkill -f odat-loop; pkill -f "src/index.js"; pkill -f "cloudflared tunnel run"
termux-wake-unlock 2>/dev/null
echo "Остановлено"
