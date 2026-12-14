import asyncio
import os

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv()

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")  # mongos, not a shard
DATABASE_NAME = os.getenv("DATABASE_NAME", "UniversityDB")
COLLECTION_NAME = os.getenv("COLLECTION_NAME", "students")
# Fail fast when the database is down so the API can return a clean error.
# 3 s locally (mongos on localhost); can be raised for a remote database.
TIMEOUT_MS = int(os.getenv("SERVER_SELECTION_TIMEOUT_MS", "3000"))

# One client per event loop. Locally there is a single loop for the whole
# process; on serverless hosts (Vercel) a request may run on a new loop, and a
# Motor client must not be reused across loops.
_client = None
_client_loop = None


def get_client():
    global _client, _client_loop
    loop = asyncio.get_running_loop()
    if _client is None or _client_loop is not loop:
        _client = AsyncIOMotorClient(MONGODB_URI, serverSelectionTimeoutMS=TIMEOUT_MS)
        _client_loop = loop
    return _client


def get_collection():
    return get_client()[DATABASE_NAME][COLLECTION_NAME]
