// Run through mongos:  mongosh --port 27017 --quiet --file foodwaste/scripts/setup-db.js
// Shards the two collections of FoodWasteDB and creates the indexes. Safe to run again.
const DB = "FoodWasteDB";
const config = db.getSiblingDB("config");
const isSharded = (ns) => config.collections.findOne({ _id: ns }) !== null;

sh.enableSharding(DB);

// listings: hashed shard key -> new listings spread evenly over both shards
if (!isSharded(DB + ".listings")) sh.shardCollection(DB + ".listings", { listingId: "hashed" });

// users: ranged, UNIQUE shard key on email -> MongoDB itself rejects duplicate emails
if (!isSharded(DB + ".users")) {
  sh.shardCollection(DB + ".users", { email: 1 }, true);
  // split the email range at "m" and move the upper half to the other shard,
  // so users are stored on both shards (a-l on one, m-z on the other)
  sh.splitAt(DB + ".users", { email: "m" });
  const primary = config.databases.findOne({ _id: DB }).primary;
  const other = primary === "shard1RS" ? "shard2RS" : "shard1RS";
  sh.moveChunk(DB + ".users", { email: "z" }, other);
}

const d = db.getSiblingDB(DB);
d.listings.createIndex({ status: 1, city: 1, expiresAt: 1 });
d.listings.createIndex({ donorId: 1 });
d.listings.createIndex({ claimedBy: 1 });
d.users.createIndex({ userId: 1 });
print("FoodWasteDB sharding ready");
