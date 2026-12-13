import os

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv()

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")  # mongos, not a shard
DATABASE_NAME = os.getenv("DATABASE_NAME", "UniversityDB")
COLLECTION_NAME = os.getenv("COLLECTION_NAME", "students")

# Fail fast (3s) when mongos is down so the API can return a clean error.
client = AsyncIOMotorClient(MONGODB_URI, serverSelectionTimeoutMS=3000)


def get_collection():
    return client[DATABASE_NAME][COLLECTION_NAME]
