# MongoDB Sharded Cluster + Full-Stack CRUD App

Assignment 3: a self-managed MongoDB sharded cluster on a single Ubuntu machine, a FastAPI REST
backend that talks to it through `mongos`, and a plain HTML/CSS/JavaScript frontend that performs
Create, Read, Update and Delete on a `students` collection.

> The cluster is an **unsecured lab setup** bound to `localhost`. Do not expose it to a network.

## Architecture

```
Browser (frontend, :5500)
      |  HTTP / JSON
      v
FastAPI backend (:8000)
      |  MongoDB driver (Motor)
      v
mongos router (:27017)  ----reads metadata---->  Config servers  cfgRS  (:27019, :27020, :27021)
      |
      +--> shard1RS (:27018)
      +--> shard2RS (:27022)
```

| Component | Replica set | Port |
|---|---|---|
| Config server 1 | `cfgRS` | 27019 |
| Config server 2 | `cfgRS` | 27020 |
| Config server 3 | `cfgRS` | 27021 |
| Shard 1 (1 member) | `shard1RS` | 27018 |
| Shard 2 (1 member) | `shard2RS` | 27022 |
| `mongos` router | none | 27017 |
| FastAPI backend | none | 8000 |
| Frontend (static server) | none | 5500 |

`UniversityDB.students` is sharded on a **hashed `studentId`**. 1,000 sample students are split
roughly evenly across the two shards (520 / 480 in the recorded run).

## Repository layout

```
cluster/    start, stop and one-time init scripts, plus seed-students.js
backend/    FastAPI application (see backend/README.md)
frontend/   static web UI (see frontend/README.md)
report/     screenshots used in the written report
```

## Quick start (Ubuntu 22.04 / 24.04)

1. **Install MongoDB 8.0** (`mongod`, `mongos`, `mongosh`) from MongoDB's official apt repository,
   then disable the default service so it does not take port 27017:
   `sudo systemctl disable --now mongod`
2. **Build the cluster (once):** `cluster/init-cluster.sh`
3. **Shard the collection and load data (once):**
   `mongosh --port 27017 --quiet --file cluster/seed-students.js`
4. **Start the backend:** follow `backend/README.md`
5. **Start the frontend:** follow `frontend/README.md`, then open <http://localhost:5500>

Every later session only needs `cluster/start-cluster.sh`, the backend and the frontend.
Full details are in [cluster/README.md](cluster/README.md).

## Deployed version (Vercel + MongoDB Atlas)

A hosted copy of the application runs on Vercel, with its data in a MongoDB Atlas free-tier
database. **The Atlas free tier is not sharded**: the self-managed sharded cluster is the local
one described above. The deployed copy shows the same backend and frontend working online.

- `api/index.py` exposes the FastAPI app as a Vercel serverless function; `vercel.json` serves
  `frontend/` as the site and routes `/api/*`, `/docs` and `/openapi.json` to the function.
- `requirements.txt` (repository root) lists the function's dependencies.
- The frontend calls `http://localhost:8000/api` when opened from localhost, and `/api` otherwise.
- Vercel environment variables: `MONGODB_URI` (Atlas connection string, kept only in Vercel),
  `DATABASE_NAME=UniversityDB`, `COLLECTION_NAME=students`, `SERVER_SELECTION_TIMEOUT_MS=8000`.
- `cluster/seed-atlas.js` loads the 1,000 students into Atlas and adds a unique index on `studentId`.

## Running in GitHub Codespaces (online demo of the sharded cluster)

The repository includes a dev container, so a Codespace builds a cloud Ubuntu 24.04 machine with
MongoDB 8.0, mongosh and the backend's packages, then starts the **same self-managed sharded
cluster** (3 config servers, 2 shards, mongos) with `cluster/codespace-up.sh`.

1. On GitHub: **Code → Codespaces → Create codespace on main**. The first build takes a few minutes.
2. When the terminal prints `Ready`, open the **PORTS** tab and click the address for port **8000**.
   In a Codespace the backend also serves the frontend (`SERVE_FRONTEND=1`), so one port is enough.
3. All the usual commands work in the Codespace terminal (`mongosh --port 27017`, `sh.status()`,
   `cluster/stop-cluster.sh`, ...). `cluster/codespace-down.sh` stops everything; `cluster/codespace-up.sh`
   starts it again.

Port 8000 is **private** by default (only the Codespace owner, signed in to GitHub, can open it).
MongoDB's ports are never forwarded. Stop the Codespace after the demo to save free hours.
