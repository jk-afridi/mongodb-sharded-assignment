#!/usr/bin/env bash
# ONE-TIME setup: initiates the replica sets, starts mongos, adds the shards.
set -e
source "$(dirname "$0")/common.sh"

echo "Starting config servers and shards..."
start_data_nodes

echo "Initiating cfgRS..."
mongosh --port 27019 --quiet --eval '
try { rs.status(); print("  cfgRS already initiated"); }
catch (e) { printjson(rs.initiate({ _id: "cfgRS", configsvr: true, members: [
  { _id: 0, host: "localhost:27019" },
  { _id: 1, host: "localhost:27020" },
  { _id: 2, host: "localhost:27021" } ] })); }'

echo "Initiating shard1RS..."
mongosh --port 27018 --quiet --eval '
try { rs.status(); print("  shard1RS already initiated"); }
catch (e) { printjson(rs.initiate({ _id: "shard1RS", members: [ { _id: 0, host: "localhost:27018" } ] })); }'

echo "Initiating shard2RS..."
mongosh --port 27022 --quiet --eval '
try { rs.status(); print("  shard2RS already initiated"); }
catch (e) { printjson(rs.initiate({ _id: "shard2RS", members: [ { _id: 0, host: "localhost:27022" } ] })); }'

echo "Waiting for PRIMARY on every replica set..."
wait_primary 27019; wait_primary 27018; wait_primary 27022

echo "Starting mongos..."
start_mongos
sleep 3

echo "Adding shards..."
mongosh --port 27017 --quiet --eval '
printjson(sh.addShard("shard1RS/localhost:27018"));
printjson(sh.addShard("shard2RS/localhost:27022"));
sh.status();'

touch "$BASE/.initialized"
echo "Done. Cluster is ready on localhost:27017."
