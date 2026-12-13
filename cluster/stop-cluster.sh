#!/usr/bin/env bash
# Stops mongos first, then the mongod processes that use ~/mongo-cluster.
BASE="$HOME/mongo-cluster"
pkill -f "mongos --configdb" && echo "stopped mongos"
sleep 2
pkill -f "mongod .*--dbpath $BASE" && echo "stopped mongod processes"
sleep 2
echo "Still running (should be empty):"
pgrep -af "mongod|mongos" || true
