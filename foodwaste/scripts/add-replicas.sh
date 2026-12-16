#!/usr/bin/env bash
# Turns shard1RS from 1 member into a 3-member replica set (ports 27018, 27028, 27029),
# so shard 1 keeps working when its primary fails. Safe to run again.
set -e
source "$(dirname "$0")/../../cluster/common.sh"

start_mongod shard1b shardsvr shard1RS 27028
start_mongod shard1c shardsvr shard1RS 27029

PRIMARY_PORT=$(mongosh --port 27018 --quiet --eval 'const p = db.hello().primary; p ? p.split(":")[1] : ""')
[ -z "$PRIMARY_PORT" ] && PRIMARY_PORT=27018
mongosh --port "$PRIMARY_PORT" --quiet --eval '
const hosts = rs.conf().members.map(m => m.host);
for (const h of ["localhost:27028", "localhost:27029"]) {
  if (!hosts.includes(h)) { rs.add({ host: h }); print("  added " + h + " to shard1RS"); }
}'
echo "Waiting for the new members to finish copying the data..."
for _ in $(seq 1 90); do
  n=$(mongosh --port "$PRIMARY_PORT" --quiet --eval 'rs.status().members.filter(m => ["PRIMARY","SECONDARY"].includes(m.stateStr)).length')
  [ "$n" = "3" ] && break
  sleep 2
done
mongosh --port "$PRIMARY_PORT" --quiet --eval 'rs.status().members.forEach(m => print("  " + m.name + "  " + m.stateStr))'
