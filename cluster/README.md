# Cluster scripts

Scripts that build and run the local sharded cluster. Data lives in `~/mongo-cluster/`
(outside this repository) and logs in `~/mongo-cluster/logs/`.

| Script | Purpose |
|---|---|
| `init-cluster.sh` | **Run once.** Starts the config servers and shards, initiates the three replica sets, starts `mongos`, adds both shards. |
| `start-cluster.sh` | Everyday start. Starts anything that is not running and waits for a PRIMARY in each replica set. |
| `stop-cluster.sh` | Stops `mongos`, then the `mongod` processes, and waits until they have exited. |
| `common.sh` | Shared helpers sourced by the other scripts. |
| `seed-students.js` | Shards `UniversityDB.students` on `{ studentId: "hashed" }` and inserts 1,000 students (only if the collection is empty). |

## Prerequisites

MongoDB Community 8.0 installed from the official apt repository, with `mongod`, `mongos` and
`mongosh` on the `PATH`, and the default service disabled:

```bash
sudo systemctl disable --now mongod
```

## First-time setup

```bash
cd cluster
./init-cluster.sh                                        # ~30-60 seconds
mongosh --port 27017 --quiet --file seed-students.js     # shard the collection + load data
```

Run `init-cluster.sh` only once. It stores the replica-set configuration in the data folders;
running it again is harmless but unnecessary.

## Daily use

```bash
./start-cluster.sh
./stop-cluster.sh
```

## Verification commands

```bash
# replica set members (expect 1 PRIMARY + 2 SECONDARY on 27019, 1 PRIMARY on 27018 and 27022)
mongosh --port 27019 --quiet --eval 'rs.status().members.map(m => ({ name: m.name, state: m.stateStr }))'
mongosh --port 27018 --quiet --eval 'rs.status().members.map(m => ({ name: m.name, state: m.stateStr }))'
mongosh --port 27022 --quiet --eval 'rs.status().members.map(m => ({ name: m.name, state: m.stateStr }))'

# cluster layout and data distribution
mongosh --port 27017 --quiet --eval 'sh.status()'
mongosh --port 27017 --quiet --eval 'db.getSiblingDB("UniversityDB").students.getShardDistribution()'
```

## Troubleshooting

- **Port already in use:** the default `mongod` service is probably running. Disable it as shown above.
- **A process will not start:** read its log in `~/mongo-cluster/logs/<name>.log`.
- **After a reboot:** just run `./start-cluster.sh`. Do not repeat `init-cluster.sh`.
- **Stopping for the mongos failure test only:** `pkill -f "mongos --configdb"`, then
  `./start-cluster.sh` brings it back.

## Why one-member shards are not highly available

Each shard replica set has a single member. If that member stops, its shard is unavailable and there
is no secondary to be elected. Real deployments use at least three members per shard.
