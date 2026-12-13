#!/usr/bin/env bash
# Everyday start (after the first-time init-cluster.sh has been run).
set -e
source "$(dirname "$0")/common.sh"

if [ ! -f "$BASE/.initialized" ]; then
  echo "Cluster not initialised yet. Run ./init-cluster.sh once first."; exit 1
fi

echo "Starting config servers and shards..."
start_data_nodes
echo "Waiting for PRIMARY on every replica set..."
wait_primary 27019; wait_primary 27018; wait_primary 27022
echo "Starting mongos..."
start_mongos
echo "Cluster up. Connect with: mongosh --port 27017"
