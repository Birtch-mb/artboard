#!/bin/bash
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$PROJECT_DIR/.artboard-dev.pid"

if [ ! -f "$PID_FILE" ]; then
  echo "Artboard doesn't appear to be running (no PID file)."
  exit 0
fi

PID="$(cat "$PID_FILE")"

if kill -0 "$PID" 2>/dev/null; then
  PGID="$(ps -o pgid= "$PID" | tr -d ' ')"
  echo "Stopping Artboard dev servers (PID $PID, group $PGID)..."
  kill -- -"$PGID" 2>/dev/null || kill "$PID" 2>/dev/null
else
  echo "Process $PID is not running."
fi

rm -f "$PID_FILE"

echo "Dev servers stopped."
echo "Docker services (Postgres/Redis/MinIO) were left running."
echo "To stop those too: docker compose -f \"$PROJECT_DIR/docker-compose.yml\" down"
sleep 2
