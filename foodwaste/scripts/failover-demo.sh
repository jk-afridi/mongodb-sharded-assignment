#!/usr/bin/env bash
# Replication demo: kills the PRIMARY of shard1RS, shows the election of a new primary,
# then restarts the old member (it rejoins as a SECONDARY).
source "$(dirname "$0")/../../cluster/common.sh"
show() { mongosh --port "$1" --quiet --eval 'rs.status().members.forEach(m => print("  " + m.name + "  " + m.stateStr))' 2>/dev/null; }
any_port() { for p in 27018 27028 27029; do is_up $p && { echo $p; return; }; done; }

P=$(mongosh --port "$(any_port)" --quiet --eval 'db.hello().primary.split(":")[1]')
echo "shard1RS before:"; show "$(any_port)"
echo; echo ">>> Killing the PRIMARY (port $P)"
pkill -9 -f "mongod .*--port $P " || pkill -9 -f "mongod .*--port $P$"
sleep 1
echo "Waiting for the remaining members to elect a new PRIMARY..."
for _ in $(seq 1 30); do
  NP=$(mongosh --port "$(any_port)" --quiet --eval 'const p = db.hello().primary; p ? p.split(":")[1] : ""' 2>/dev/null)
  [ -n "$NP" ] && [ "$NP" != "$P" ] && break
  sleep 1
done
echo "New PRIMARY: port $NP"; show "$NP"
echo; echo "The app keeps working. Press Enter to restart the old member (port $P)..."; read -r _
case $P in 27018) N=shard1;; 27028) N=shard1b;; 27029) N=shard1c;; esac
start_mongod "$N" shardsvr shard1RS "$P"
sleep 5; echo "shard1RS after restart:"; show "$NP"
