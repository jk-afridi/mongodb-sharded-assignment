#!/usr/bin/env bash
# Starts the whole project in a GitHub Codespace: the sharded cluster, the data and the
# backend (which also serves the frontend) on port 8000. Safe to run again.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$DIR")"
source "$DIR/common.sh"

if [ -f "$BASE/.initialized" ]; then "$DIR/start-cluster.sh"; else "$DIR/init-cluster.sh"; fi

count=$(mongosh --port 27017 --quiet --eval 'db.getSiblingDB("UniversityDB").students.countDocuments()')
if [ "$count" = "0" ]; then
  echo "Sharding UniversityDB.students and loading 1000 students..."
  mongosh --port 27017 --quiet --file "$DIR/seed-students.js" >/dev/null
fi

if curl -s localhost:8000/api/health >/dev/null; then
  echo "Backend already running"
else
  echo "Starting backend + frontend on port 8000..."
  cd "$ROOT/backend"
  SERVE_FRONTEND=1 setsid nohup venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 \
    > "$BASE/logs/backend.log" 2>&1 < /dev/null &
  for _ in $(seq 1 30); do curl -s localhost:8000/api/health >/dev/null && break; sleep 1; done
fi
curl -s localhost:8000/api/health; echo
echo "Ready. Open the PORTS tab and click the address next to port 8000."
