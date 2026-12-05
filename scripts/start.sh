#!/bin/bash
set -e
set -m  # enable job control so the dev server gets its own process group

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$PROJECT_DIR/.artboard-dev.pid"
LOG_FILE="$PROJECT_DIR/.artboard-dev.log"

cd "$PROJECT_DIR"

# Already running?
if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "Artboard is already running (PID $(cat "$PID_FILE"))."
  echo "Opening http://localhost:3000 ..."
  open http://localhost:3000
  exit 0
fi

# Docker Desktop
if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker Desktop..."
  open -a Docker
  until docker info >/dev/null 2>&1; do sleep 2; done
fi

echo "Starting Postgres / Redis / MinIO..."
docker compose up -d

echo "Waiting for Postgres to be healthy..."
until [ "$(docker inspect -f '{{.State.Health.Status}}' artboard-postgres-1 2>/dev/null)" = "healthy" ]; do
  sleep 1
done

echo "Starting dev servers (web :3000, api :3001)..."
nohup pnpm dev > "$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
disown

echo "Waiting for web server to come up..."
until curl -s -o /dev/null http://localhost:3000; do sleep 1; done

echo ""
echo "Artboard is up!"
echo "Logs:  $LOG_FILE"
echo "Stop:  $PROJECT_DIR/scripts/stop.sh"
echo ""

open http://localhost:3000

echo "You can close this window — the servers will keep running in the background."
sleep 3
