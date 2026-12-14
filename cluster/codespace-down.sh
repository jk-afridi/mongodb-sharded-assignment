#!/usr/bin/env bash
# Stops the backend and the whole cluster (data is kept).
pkill -f "uvicorn app.main:app" && echo "stopped backend"
"$(dirname "$0")/stop-cluster.sh"
