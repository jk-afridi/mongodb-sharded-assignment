#!/usr/bin/env bash
# Shared settings and helpers for the cluster scripts.
BASE="$HOME/mongo-cluster"
CFGDB="cfgRS/localhost:27019,localhost:27020,localhost:27021"

prepare_dirs() { mkdir -p "$BASE"/{cfg1,cfg2,cfg3,shard1,shard2,logs}; }

is_up() { mongosh --port "$1" --quiet --eval 'db.adminCommand("ping").ok' >/dev/null 2>&1; }

# start_mongod <name> <configsvr|shardsvr> <replset> <port>
start_mongod() {
  local name=$1 role=$2 rs=$3 port=$4
  if is_up "$port"; then echo "  $name (port $port) already running"; return; fi
  mkdir -p "$BASE/$name"
  mongod --"$role" --replSet "$rs" --port "$port" --dbpath "$BASE/$name" \
    --bind_ip localhost --fork --logpath "$BASE/logs/$name.log" --wiredTigerCacheSizeGB 0.25 >/dev/null \
    && echo "  started $name (port $port)"
}

start_data_nodes() {
  prepare_dirs
  start_mongod cfg1   configsvr cfgRS    27019
  start_mongod cfg2   configsvr cfgRS    27020
  start_mongod cfg3   configsvr cfgRS    27021
  start_mongod shard1 shardsvr  shard1RS 27018
  start_mongod shard2 shardsvr  shard2RS 27022
  # extra shard1RS members (only if foodwaste/scripts/add-replicas.sh created them)
  if [ -d "$BASE/shard1b" ]; then start_mongod shard1b shardsvr shard1RS 27028; fi
  if [ -d "$BASE/shard1c" ]; then start_mongod shard1c shardsvr shard1RS 27029; fi
}

start_mongos() {
  if is_up 27017; then echo "  mongos (port 27017) already running"; return; fi
  mongos --configdb "$CFGDB" --port 27017 --bind_ip localhost \
    --fork --logpath "$BASE/logs/mongos.log" >/dev/null \
    && echo "  started mongos (port 27017)"
}

wait_primary() {
  for _ in $(seq 1 60); do
    [ "$(mongosh --port "$1" --quiet --eval 'Boolean(db.hello().primary)' 2>/dev/null)" = "true" ] && return 0
    sleep 1
  done
  echo "ERROR: port $1 never became PRIMARY (check $BASE/logs)"; return 1
}
