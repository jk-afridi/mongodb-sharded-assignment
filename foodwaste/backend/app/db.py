"""MongoDB connection. The app always connects through mongos (the cluster router)."""
import asyncio
import os

from motor.motor_asyncio import AsyncIOMotorClient

MONGODB_URI = os.getenv("FW_MONGODB_URI", "mongodb://localhost:27017")  # mongos
DATABASE_NAME = os.getenv("FW_DATABASE_NAME", "FoodWasteDB")
TIMEOUT_MS = int(os.getenv("SERVER_SELECTION_TIMEOUT_MS", "3000"))

_client = None
_client_loop = None


def get_client():
    """One Motor client per event loop (a client must not be shared across loops)."""
    global _client, _client_loop
    loop = asyncio.get_running_loop()
    if _client is None or _client_loop is not loop:
        _client = AsyncIOMotorClient(MONGODB_URI, serverSelectionTimeoutMS=TIMEOUT_MS)
        _client_loop = loop
    return _client


def get_db():
    return get_client()[DATABASE_NAME]


def users():
    return get_db()["users"]


def listings():
    return get_db()["listings"]
