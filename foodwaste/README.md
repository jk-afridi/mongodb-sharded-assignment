# SurplusShare: Food Waste Reduction Platform (Advanced Database lab final)

Connects **donors** (restaurants, grocery stores) with **receivers** (NGOs, individuals) who collect surplus food.
FastAPI backend + plain HTML/CSS/JS frontend on a **self-managed sharded and replicated MongoDB cluster**.

Group: Jawad Muhammad Khan Afridi (01-134232-081), Abdullah Ishtiaq (01-134232-014) · BS CS 7A

## Features
- Sign up / log in with roles: **donor**, **receiver**, **admin** (one-click demo accounts on the page).
- Donors post surplus food (type, quantity, city, address, expiry); edit or delete while available.
- Receivers browse, search and filter (city, food type, status), see a **map**, and **claim** food.
  Claiming is atomic (`findOneAndUpdate` on `status: "available"`), so two receivers cannot claim the same food.
- Status flow: available → claimed → picked up (or expired automatically after the expiry time).
- Dashboard built with one aggregation pipeline (`$facet`): meals / kg rescued, by food type, by city, top donors.
- Admin: manage users (role, enable / disable).
- **Cluster** tab: live replica-set member states and per-shard document and chunk counts.

## Database design (FoodWasteDB)
| Collection | Shard key | Why |
|---|---|---|
| `listings` | `{ listingId: "hashed" }` | new listings spread evenly over both shards; lookups by id go to one shard |
| `users` | `{ email: 1 }`, **unique** | ranged key; MongoDB enforces unique emails; split at "m" so users live on both shards |

Indexes: `listings {status, city, expiresAt}`, `{donorId}`, `{claimedBy}`; `users {userId}`.

## Cluster
3 config servers (`cfgRS`: 27019-27021), **shard1RS with 3 members (27018, 27028, 27029)**, shard2RS (27022), mongos (27017).
The app connects only to mongos.

## Run (Codespace or Linux with MongoDB 8.0)
```bash
bash foodwaste/scripts/start.sh          # cluster + replicas + sharding + demo data + app on port 8001
bash foodwaste/scripts/failover-demo.sh  # kill shard1RS primary, watch the election, restart it
```
Demo accounts: donor@demo.pk / donor123 · receiver@demo.pk / receiver123 · admin@demo.pk / admin123
