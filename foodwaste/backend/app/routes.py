"""All API endpoints, under /api."""
import asyncio
import math
import re
import secrets
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from pymongo.read_preferences import ReadPreference

from . import db
from .models import CITIES, FOOD_TYPES, AdminUserUpdate, ListingIn, ListingUpdate, LoginIn, RegisterIn
from .security import hash_password, make_token, read_token, verify_password

router = APIRouter(prefix="/api")
NO_ID = {"_id": 0}


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(v):
    return v.isoformat(timespec="seconds") + "Z" if isinstance(v, datetime) else v


def out(doc):
    """A document as JSON-ready dict: no _id, no password hash, times as ISO strings."""
    if doc is None:
        return None
    return {k: iso(v) for k, v in doc.items() if k not in ("_id", "passwordHash")}


# ---------------------------------------------------------------- auth helpers
async def optional_user(authorization: Optional[str] = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        return None
    data = read_token(authorization[7:])
    if not data:
        return None
    user = await db.users().find_one({"userId": data["uid"]}, NO_ID)
    if not user or not user.get("active", True):
        return None
    return user


async def current_user(user=Depends(optional_user)):
    if user is None:
        raise HTTPException(401, "Please log in first")
    return user


def require(*roles):
    async def dep(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, f"Only {' or '.join(roles)} accounts can do this")
        return user
    return dep


async def expire_old():
    """Listings past their expiry time are no longer available."""
    await db.listings().update_many(
        {"status": "available", "expiresAt": {"$lt": now()}}, {"$set": {"status": "expired"}}
    )


async def get_listing(listing_id: str):
    doc = await db.listings().find_one({"listingId": listing_id}, NO_ID)  # shard key: one shard
    if doc is None:
        raise HTTPException(404, f"Listing {listing_id} not found")
    return doc


# ---------------------------------------------------------------- health / meta
@router.get("/health")
async def health():
    try:
        await db.get_db().command("ping")
        state = "connected"
    except PyMongoError:
        state = "unreachable"
    return {"status": "ok", "api": "running", "mongodb": state}


@router.get("/meta")
async def meta():
    return {"cities": {c: {"lat": la, "lng": lo} for c, (la, lo) in CITIES.items()},
            "foodTypes": list(FOOD_TYPES), "units": ["kg", "meals", "items"]}


# ---------------------------------------------------------------- auth
@router.post("/auth/register", status_code=201)
async def register(body: RegisterIn):
    user = {
        "userId": secrets.token_hex(6), "name": body.name, "email": body.email,
        "passwordHash": hash_password(body.password), "role": body.role,
        "organization": body.organization, "city": body.city, "active": True, "createdAt": now(),
    }
    try:
        # users is sharded on { email: 1 } with a unique index, so MongoDB itself rejects duplicates
        await db.users().insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(409, "An account with this email already exists")
    return {"token": make_token(user["userId"], user["role"]), "user": out(user)}


@router.post("/auth/login")
async def login(body: LoginIn):
    user = await db.users().find_one({"email": body.email.strip().lower()}, NO_ID)
    if not user or not verify_password(body.password, user["passwordHash"]):
        raise HTTPException(401, "Wrong email or password")
    if not user.get("active", True):
        raise HTTPException(403, "This account has been disabled by an admin")
    return {"token": make_token(user["userId"], user["role"]), "user": out(user)}


@router.get("/auth/me")
async def me(user=Depends(current_user)):
    return out(user)


# ---------------------------------------------------------------- listings
@router.get("/listings")
async def list_listings(
    status: Literal["available", "claimed", "picked_up", "expired", "all"] = "available",
    city: Optional[str] = None,
    foodType: Optional[str] = None,
    q: Optional[str] = Query(default=None, max_length=60),
    mine: bool = False,
    claimedByMe: bool = False,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=200),
    user=Depends(optional_user),
):
    await expire_old()
    flt = {}
    if status != "all":
        flt["status"] = status
    if city:
        flt["city"] = city
    if foodType:
        flt["foodType"] = foodType
    if q and q.strip():
        flt["title"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    if mine or claimedByMe:
        if user is None:
            raise HTTPException(401, "Please log in first")
        flt["donorId" if mine else "claimedBy"] = user["userId"]
    total = await db.listings().count_documents(flt)
    sort = [("expiresAt", 1)] if status == "available" else [("createdAt", -1)]
    cursor = db.listings().find(flt, NO_ID).sort(sort).skip((page - 1) * limit).limit(limit)
    data = [out(d) async for d in cursor]
    return {"data": data, "page": page, "limit": limit, "total": total,
            "totalPages": max(1, math.ceil(total / limit))}


@router.get("/listings/{listing_id}")
async def one_listing(listing_id: str):
    await expire_old()
    return out(await get_listing(listing_id))


@router.post("/listings", status_code=201)
async def create_listing(body: ListingIn, user=Depends(require("donor", "admin"))):
    lat, lng = body.lat, body.lng
    if lat is None or lng is None:
        lat, lng = CITIES[body.city]
    doc = {
        "listingId": secrets.token_hex(6), "donorId": user["userId"], "donorName": user["name"],
        "donorOrg": user.get("organization", ""), "title": body.title, "description": body.description,
        "foodType": body.foodType, "quantity": round(body.quantity, 2), "unit": body.unit,
        "city": body.city, "address": body.address, "lat": lat, "lng": lng,
        "expiresAt": body.expiresAt, "status": "available", "claimedBy": None, "claimedByName": None,
        "claimedAt": None, "pickedUpAt": None, "createdAt": now(),
    }
    await db.listings().insert_one(doc)
    return out(doc)


def owns(user, listing):
    return user["role"] == "admin" or listing["donorId"] == user["userId"]


@router.put("/listings/{listing_id}")
async def update_listing(listing_id: str, body: ListingUpdate, user=Depends(current_user)):
    listing = await get_listing(listing_id)
    if not owns(user, listing):
        raise HTTPException(403, "You can only edit your own listings")
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(400, "Nothing to update")
    doc = await db.listings().find_one_and_update(
        {"listingId": listing_id, "status": "available"}, {"$set": changes},
        projection=NO_ID, return_document=ReturnDocument.AFTER)
    if doc is None:
        raise HTTPException(409, "Only available listings can be edited")
    return out(doc)


@router.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user=Depends(current_user)):
    listing = await get_listing(listing_id)
    if not owns(user, listing):
        raise HTTPException(403, "You can only delete your own listings")
    await db.listings().delete_one({"listingId": listing_id})
    return {"message": "Listing deleted", "listingId": listing_id}


@router.post("/listings/{listing_id}/claim")
async def claim(listing_id: str, user=Depends(require("receiver"))):
    await get_listing(listing_id)
    # Atomic: the filter only matches while the listing is still available and not expired,
    # so two receivers clicking at the same moment cannot both claim it.
    doc = await db.listings().find_one_and_update(
        {"listingId": listing_id, "status": "available", "expiresAt": {"$gt": now()}},
        {"$set": {"status": "claimed", "claimedBy": user["userId"], "claimedByName": user["name"],
                  "claimedAt": now()}},
        projection=NO_ID, return_document=ReturnDocument.AFTER)
    if doc is None:
        raise HTTPException(409, "This food is no longer available")
    return out(doc)


@router.post("/listings/{listing_id}/release")
async def release(listing_id: str, user=Depends(current_user)):
    listing = await get_listing(listing_id)
    if listing.get("claimedBy") != user["userId"] and user["role"] != "admin":
        raise HTTPException(403, "Only the receiver who claimed it can release it")
    doc = await db.listings().find_one_and_update(
        {"listingId": listing_id, "status": "claimed"},
        {"$set": {"status": "available", "claimedBy": None, "claimedByName": None, "claimedAt": None}},
        projection=NO_ID, return_document=ReturnDocument.AFTER)
    if doc is None:
        raise HTTPException(409, "Only claimed listings can be released")
    return out(doc)


@router.post("/listings/{listing_id}/pickup")
async def pickup(listing_id: str, user=Depends(current_user)):
    listing = await get_listing(listing_id)
    if user["userId"] not in (listing["donorId"], listing.get("claimedBy")) and user["role"] != "admin":
        raise HTTPException(403, "Only the donor or the receiver can confirm the pickup")
    doc = await db.listings().find_one_and_update(
        {"listingId": listing_id, "status": "claimed"},
        {"$set": {"status": "picked_up", "pickedUpAt": now()}},
        projection=NO_ID, return_document=ReturnDocument.AFTER)
    if doc is None:
        raise HTTPException(409, "Only claimed listings can be marked as picked up")
    return out(doc)


# ---------------------------------------------------------------- stats (aggregation pipeline)
@router.get("/stats")
async def stats():
    await expire_old()
    picked = {"$match": {"status": "picked_up"}}
    pipeline = [{"$facet": {
        "byStatus": [{"$group": {"_id": "$status", "count": {"$sum": 1}}}],
        "rescued": [picked, {"$group": {"_id": "$unit", "total": {"$sum": "$quantity"}}}],
        "byFoodType": [{"$group": {"_id": "$foodType", "count": {"$sum": 1}}}, {"$sort": {"count": -1}}],
        "byCity": [{"$group": {"_id": "$city", "listings": {"$sum": 1},
                               "available": {"$sum": {"$cond": [{"$eq": ["$status", "available"]}, 1, 0]}}}},
                   {"$sort": {"listings": -1}}],
        "topDonors": [picked, {"$group": {"_id": "$donorName", "pickups": {"$sum": 1}}},
                      {"$sort": {"pickups": -1}}, {"$limit": 5}],
    }}]
    res = (await db.listings().aggregate(pipeline).to_list(1))[0]
    roles = await db.users().aggregate([{"$group": {"_id": "$role", "count": {"$sum": 1}}}]).to_list(10)
    pairs = lambda rows, key="count": {r["_id"]: r[key] for r in rows}  # noqa: E731
    return {
        "byStatus": pairs(res["byStatus"]),
        "rescued": pairs(res["rescued"], "total"),
        "byFoodType": pairs(res["byFoodType"]),
        "byCity": [{"city": r["_id"], "listings": r["listings"], "available": r["available"]} for r in res["byCity"]],
        "topDonors": [{"name": r["_id"], "pickups": r["pickups"]} for r in res["topDonors"]],
        "users": pairs(roles),
    }


# ---------------------------------------------------------------- admin
@router.get("/admin/users")
async def admin_users(user=Depends(require("admin"))):
    cursor = db.users().find({}, {"_id": 0, "passwordHash": 0}).sort("createdAt", -1).limit(500)
    return {"data": [out(u) async for u in cursor]}


@router.patch("/admin/users/{user_id}")
async def admin_update_user(user_id: str, body: AdminUserUpdate, user=Depends(require("admin"))):
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(400, "Nothing to update")
    if user_id == user["userId"]:
        raise HTTPException(400, "You cannot change your own admin account")
    target = await db.users().find_one({"userId": user_id}, {"email": 1})
    if target is None:
        raise HTTPException(404, "User not found")
    # filter by email too: it is the shard key of users, so the update goes to one shard
    await db.users().update_one({"email": target["email"], "userId": user_id}, {"$set": changes})
    return out(await db.users().find_one({"userId": user_id}, NO_ID))


# ---------------------------------------------------------------- cluster (sharding + replication)
async def replica_status(name, hosts):
    client = AsyncIOMotorClient(f"mongodb://{hosts}/?replicaSet={name}",
                                serverSelectionTimeoutMS=1500, connectTimeoutMS=1500)
    try:
        st = await client.admin.command("replSetGetStatus", read_preference=ReadPreference.PRIMARY_PREFERRED)
        return [{"host": m["name"], "state": m["stateStr"], "health": m.get("health", 0)} for m in st["members"]]
    except PyMongoError:
        return [{"host": h, "state": "UNREACHABLE", "health": 0} for h in hosts.split(",")]
    finally:
        client.close()


@router.get("/cluster")
async def cluster():
    admin = db.get_client().admin
    try:
        values = list((await admin.command("getShardMap"))["map"].values())
    except PyMongoError:  # fallback: shards only
        values = [s["host"] for s in (await admin.command("listShards"))["shards"]]
    sets = {}
    for value in values:
        if "/" in value:
            name, hosts = value.split("/", 1)
            sets[name] = hosts
    names = list(sets)
    members = await asyncio.gather(*(replica_status(n, sets[n]) for n in names))

    async def per_shard(coll):
        rows = await db.get_db()[coll].aggregate([{"$collStats": {"count": {}}}]).to_list(20)
        return {r.get("shard", "unsharded"): r.get("count", 0) for r in rows}

    config = db.get_client()["config"]
    info = {}
    for coll in ("listings", "users"):
        ns = f"{db.DATABASE_NAME}.{coll}"
        meta = await config["collections"].find_one({"_id": ns})
        chunks = {}
        if meta:
            async for c in config["chunks"].aggregate([{"$match": {"uuid": meta["uuid"]}},
                                                       {"$group": {"_id": "$shard", "n": {"$sum": 1}}}]):
                chunks[c["_id"]] = c["n"]
        info[coll] = {"shardKey": meta["key"] if meta else None, "unique": bool(meta and meta.get("unique")),
                      "documents": await per_shard(coll), "chunks": chunks}
    return {"replicaSets": [{"name": n, "role": "config" if n == "cfgRS" else "shard", "members": m}
                            for n, m in zip(names, members)],
            "collections": info}
