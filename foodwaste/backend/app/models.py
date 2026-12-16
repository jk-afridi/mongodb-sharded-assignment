"""Request bodies and their validation rules (Pydantic v2)."""
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
FOOD_TYPES = ("Cooked meals", "Bakery", "Fruits & vegetables", "Dairy", "Packaged", "Other")
UNITS = ("kg", "meals", "items")
CITIES = {
    "Islamabad": (33.6844, 73.0479),
    "Rawalpindi": (33.5651, 73.0169),
    "Lahore": (31.5204, 74.3587),
    "Karachi": (24.8607, 67.0011),
    "Peshawar": (34.0151, 71.5249),
}
City = Literal["Islamabad", "Rawalpindi", "Lahore", "Karachi", "Peshawar"]


def _strip(v):
    return v.strip() if isinstance(v, str) else v


def _future(v):
    """Store times as naive UTC; reject times in the past."""
    if v is None:
        return v
    if v.tzinfo is None:
        v = v.replace(tzinfo=timezone.utc)
    v = v.astimezone(timezone.utc).replace(tzinfo=None)
    if v <= datetime.now(timezone.utc).replace(tzinfo=None):
        raise ValueError("must be in the future")
    return v


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(pattern=EMAIL_RE, max_length=120)
    password: str = Field(min_length=6, max_length=100)
    role: Literal["donor", "receiver"]
    organization: str = Field(default="", max_length=100)
    city: City

    _s = field_validator("name", "email", "organization", mode="before")(_strip)

    @field_validator("email")
    @classmethod
    def lower(cls, v):
        return v.lower()


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=100)


class ListingIn(BaseModel):
    title: str = Field(min_length=3, max_length=100)
    description: str = Field(default="", max_length=500)
    foodType: Literal[FOOD_TYPES]
    quantity: float = Field(gt=0, le=10000)
    unit: Literal[UNITS]
    city: City
    address: str = Field(min_length=3, max_length=200)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    expiresAt: datetime

    _s = field_validator("title", "description", "address", mode="before")(_strip)

    _f = field_validator("expiresAt")(_future)


class ListingUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=100)
    description: Optional[str] = Field(default=None, max_length=500)
    quantity: Optional[float] = Field(default=None, gt=0, le=10000)
    address: Optional[str] = Field(default=None, min_length=3, max_length=200)
    expiresAt: Optional[datetime] = None

    _s = field_validator("title", "description", "address", mode="before")(_strip)
    _f = field_validator("expiresAt")(_future)


class AdminUserUpdate(BaseModel):
    active: Optional[bool] = None
    role: Optional[Literal["donor", "receiver", "admin"]] = None
