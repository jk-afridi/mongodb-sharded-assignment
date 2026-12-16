#!/usr/bin/env bash
# Starts the Food Waste platform: cluster (+ replicas), database setup, demo data, app on port 8001.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
source "$ROOT/cluster/common.sh"
PY="$ROOT/backend/venv/bin/python"

if [ -f "$BASE/.initialized" ]; then "$ROOT/cluster/start-cluster.sh"; else "$ROOT/cluster/init-cluster.sh"; fi
bash "$HERE/add-replicas.sh"
mongosh --port 27017 --quiet --file "$HERE/setup-db.js"
(cd "$ROOT/foodwaste/backend" && "$PY" seed.py)

if curl -s localhost:8001/api/health >/dev/null; then
  echo "Food Waste app already running"
else
  echo "Starting Food Waste app on port 8001..."
  cd "$ROOT/foodwaste/backend"
  [ -f "$BASE/fw_secret" ] || "$PY" -c 'import secrets; print(secrets.token_hex(32))' > "$BASE/fw_secret"
  FW_SECRET="$(cat "$BASE/fw_secret")" setsid nohup "$ROOT/backend/venv/bin/uvicorn" app.main:app \
    --host 0.0.0.0 --port 8001 > "$BASE/logs/foodwaste.log" 2>&1 < /dev/null &
  for _ in $(seq 1 30); do curl -s localhost:8001/api/health >/dev/null && break; sleep 1; done
fi
curl -s localhost:8001/api/health; echo

# In a Codespace: make port 8001 public so the link opens on any device without a GitHub login
if [ -n "$CODESPACE_NAME" ]; then
  gh codespace ports visibility 8001:public -c "$CODESPACE_NAME" >/dev/null 2>&1 \
    && echo "Port 8001 is public" || echo "Make port 8001 public in the PORTS tab (right-click > Port Visibility > Public)"
  echo "Live link: https://${CODESPACE_NAME}-8001.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  echo "Open http://localhost:8001"
fi
