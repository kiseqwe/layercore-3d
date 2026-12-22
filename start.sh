#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "[LayerCore 3D] Встановлюю залежності (npm install)..."
  npm install
fi

if [ ! -f ".env" ]; then
  echo "[LayerCore 3D] Увага: файл .env не знайдено. Скопіюйте .env.example у .env та заповніть ключі."
fi

if [ ! -f "dist/index.html" ]; then
  echo "[LayerCore 3D] Збираю фронтенд для продакшену (npm run build)..."
  npm run build
fi

export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-3001}"

API_PID=""
BOT_PID=""

cleanup() {
  echo ""
  echo "[LayerCore 3D] Зупиняю сервер і Telegram-бота..."
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "$BOT_PID" ] && kill "$BOT_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}

trap cleanup INT TERM

echo "[LayerCore 3D] Запускаю продакшн-сервер (http://127.0.0.1:${PORT})..."
npm start &
API_PID=$!

echo "[LayerCore 3D] Запускаю Telegram-бота (@LayerCore3d_bot)..."
npm run bot &
BOT_PID=$!

echo "[LayerCore 3D] Готово. Для зупинки натисніть Ctrl+C."
wait "$API_PID" "$BOT_PID"
