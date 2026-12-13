import re
from typing import Optional

from pydantic import BaseModel, Field, field_validator

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_text(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("must not be empty")
    return v


def _check_email(v: str) -> str:
    v = v.strip()
    if not EMAIL_RE.match(v):
        raise ValueError("must be a valid email address")
    return v


class StudentCreate(BaseModel):
    studentId: int = Field(gt=0)
    name: str = Field(max_length=100)
    department: str = Field(max_length=50)
    semester: int = Field(ge=1, le=8)
    email: str = Field(max_length=254)
    cgpa: float = Field(ge=0, le=4)

    @field_validator("name", "department")
    @classmethod
    def _text(cls, v):
        return _clean_text(v)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return _check_email(v)

    @field_validator("cgpa")
    @classmethod
    def _cgpa(cls, v):
        return round(v, 2)


class StudentUpdate(BaseModel):
    """Editable fields only. studentId is the shard key, so it cannot change."""
    studentId: Optional[int] = Field(default=None, gt=0)
    name: Optional[str] = Field(default=None, max_length=100)
    department: Optional[str] = Field(default=None, max_length=50)
    semester: Optional[int] = Field(default=None, ge=1, le=8)
    email: Optional[str] = Field(default=None, max_length=254)
    cgpa: Optional[float] = Field(default=None, ge=0, le=4)

    @field_validator("name", "department")
    @classmethod
    def _text(cls, v):
        return v if v is None else _clean_text(v)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return v if v is None else _check_email(v)

    @field_validator("cgpa")
    @classmethod
    def _cgpa(cls, v):
        return v if v is None else round(v, 2)
