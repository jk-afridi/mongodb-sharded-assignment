"""Load demo users and food listings into FoodWasteDB (through mongos). Runs only if the database is empty.

    python seed.py            # seed if empty
    python seed.py --reset    # delete all users and listings first
"""
import os
import random
import secrets
import sys
from datetime import datetime, timedelta, timezone

from pymongo import MongoClient

sys.path.insert(0, os.path.dirname(__file__))
from app.models import CITIES, FOOD_TYPES  # noqa: E402
from app.security import hash_password  # noqa: E402

URI = os.getenv("FW_MONGODB_URI", "mongodb://localhost:27017")
DB = MongoClient(URI)[os.getenv("FW_DATABASE_NAME", "FoodWasteDB")]
NOW = datetime.now(timezone.utc).replace(tzinfo=None)
random.seed(42)

DEMO = [  # (name, email, password, role, organization, city)
    ("Demo Donor", "donor@demo.pk", "donor123", "donor", "Savour Kitchen, Blue Area", "Islamabad"),
    ("Demo Receiver", "receiver@demo.pk", "receiver123", "receiver", "Rizq Community Kitchen", "Islamabad"),
    ("Demo Admin", "admin@demo.pk", "admin123", "admin", "Platform team", "Islamabad"),
]
DONORS = [
    ("Ayesha Bakers", "Lahore"), ("Green Valley Grocers", "Islamabad"), ("Karachi Biryani House", "Karachi"),
    ("Fresh Mart F-10", "Islamabad"), ("Peshawar Tikka Point", "Peshawar"), ("Pindi Sweets", "Rawalpindi"),
    ("Daily Bread Co.", "Lahore"), ("Sea Breeze Cafe", "Karachi"),
]
RECEIVERS = [
    ("Edhi Shelter Volunteers", "Karachi"), ("Saylani Lahore Team", "Lahore"),
    ("Hope Orphanage", "Rawalpindi"), ("Student Food Bank NUST", "Islamabad"),
]
ITEMS = {
    "Cooked meals": ["Chicken biryani", "Daal chawal", "Vegetable pulao", "Chicken karahi", "Lunch boxes"],
    "Bakery": ["Fresh bread loaves", "Assorted pastries", "Naan", "Croissants", "Birthday cake"],
    "Fruits & vegetables": ["Bananas", "Tomatoes", "Mixed vegetables", "Apples", "Potatoes"],
    "Dairy": ["Milk packs", "Yogurt cups", "Paneer", "Butter"],
    "Packaged": ["Biscuit cartons", "Juice boxes", "Rice bags", "Flour bags", "Canned beans"],
    "Other": ["Mixed groceries", "Event leftovers"],
}
UNIT = {"Cooked meals": "meals", "Bakery": "items", "Fruits & vegetables": "kg", "Dairy": "items",
        "Packaged": "items", "Other": "kg"}


def user(name, email, password, role, org, city):
    return {"userId": secrets.token_hex(6), "name": name, "email": email, "passwordHash": hash_password(password),
            "role": role, "organization": org, "city": city, "active": True,
            "createdAt": NOW - timedelta(days=random.randint(5, 60))}


def main():
    if "--reset" in sys.argv:
        DB.users.delete_many({})
        DB.listings.delete_many({})
    if DB.users.count_documents({}) > 0:
        print(f"Already seeded: {DB.users.count_documents({})} users, {DB.listings.count_documents({})} listings")
        return
    users = [user(*d) for d in DEMO]
    users += [user(n, f"{n.lower().replace(' ', '.').replace(',', '')}@donor.pk", "password123", "donor", n, c)
              for n, c in DONORS]
    users += [user(n, f"{n.lower().replace(' ', '.')}@receiver.pk", "password123", "receiver", n, c)
              for n, c in RECEIVERS]
    DB.users.insert_many(users)
    donors = [u for u in users if u["role"] == "donor"]
    receivers = [u for u in users if u["role"] == "receiver"]

    listings = []
    for i in range(240):
        donor = donors[0] if i < 25 else random.choice(donors)
        city = donor["city"]
        food = random.choice(FOOD_TYPES)
        lat, lng = CITIES[city]
        status = random.choices(["available", "claimed", "picked_up", "expired"], [45, 15, 30, 10])[0]
        created = NOW - timedelta(hours=random.randint(1, 24 * 30))
        receiver = receivers[0] if (status == "claimed" and i % 3 == 0) else random.choice(receivers)
        if status in ("available", "claimed"):
            created = NOW - timedelta(hours=random.randint(1, 12))
            expires = NOW + timedelta(hours=random.randint(2, 48))
        else:
            expires = created + timedelta(hours=random.randint(4, 36))
            if expires > NOW:
                expires = NOW - timedelta(minutes=30)
        qty = {"meals": random.randint(10, 150), "items": random.randint(5, 80), "kg": random.randint(2, 60)}[UNIT[food]]
        doc = {
            "listingId": secrets.token_hex(6), "donorId": donor["userId"], "donorName": donor["name"],
            "donorOrg": donor["organization"], "title": random.choice(ITEMS[food]), "description": "",
            "foodType": food, "quantity": float(qty), "unit": UNIT[food], "city": city,
            "address": f"{random.choice(['Main Boulevard', 'Market Road', 'Sector Centre', 'Mall Road', 'Saddar'])}, {city}",
            "lat": round(lat + random.uniform(-0.06, 0.06), 5), "lng": round(lng + random.uniform(-0.06, 0.06), 5),
            "expiresAt": expires, "status": status, "claimedBy": None, "claimedByName": None,
            "claimedAt": None, "pickedUpAt": None, "createdAt": created,
        }
        if status in ("claimed", "picked_up"):
            doc.update(claimedBy=receiver["userId"], claimedByName=receiver["name"],
                       claimedAt=created + timedelta(minutes=random.randint(10, 120)))
        if status == "picked_up":
            doc["pickedUpAt"] = doc["claimedAt"] + timedelta(minutes=random.randint(20, 180))
        listings.append(doc)
    DB.listings.insert_many(listings)
    print(f"Seeded {len(users)} users and {len(listings)} listings")


if __name__ == "__main__":
    main()
