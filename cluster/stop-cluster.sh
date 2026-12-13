#!/usr/bin/env bash
# Stops mongos first, then the mongod processes that use ~/mongo-cluster,
# and waits until they have really exited.
BASE="$HOME/mongo-cluster"

pkill -f "mongos --configdb" && echo "stopping mongos..."
for _ in $(seq 1 30); do pgrep -f "mongos --configdb" >/dev/null || break; sleep 1; done

pkill -f "mongod .*--dbpath $BASE" && echo "stopping mongod processes..."
for _ in $(seq 1 60); do pgrep -f "mongod .*--dbpath $BASE" >/dev/null || break; sleep 1; done

echo "Still running (should be empty):"
pgrep -af "mongod|mongos" || true
