import math
import re
from typing import Optional

from fastapi import APIRouter, HTTPException, Path, Query
from pymongo.errors import PyMongoError

from .db import get_collection
from .models import StudentCreate, StudentUpdate

router = APIRouter(prefix="/api")
NO_ID = {"_id": 0}


@router.get("/health")
async def health():
    try:
        await get_collection().database.command("ping")
        mongo = "connected"
    except PyMongoError:
        mongo = "unreachable"
    return {"status": "ok", "api": "running", "mongodb": mongo}


@router.get("/students")
async def list_students(
    name: Optional[str] = Query(None, max_length=100),
    department: Optional[str] = Query(None, max_length=50),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
):
    col = get_collection()
    query = {}
    if name and name.strip():
        query["name"] = {"$regex": re.escape(name.strip()), "$options": "i"}
    if department and department.strip():
        query["department"] = {
            "$regex": f"^{re.escape(department.strip())}$",
            "$options": "i",
        }

    total = await col.count_documents(query)
    cursor = col.find(query, NO_ID).sort("studentId", 1).skip((page - 1) * limit).limit(limit)
    data = await cursor.to_list(length=limit)
    return {
        "data": data,
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": max(1, math.ceil(total / limit)),
    }


@router.get("/students/{studentId}")
async def get_student(studentId: int = Path(gt=0)):
    student = await get_collection().find_one({"studentId": studentId}, NO_ID)
    if student is None:
        raise HTTPException(status_code=404, detail=f"Student {studentId} not found")
    return student


@router.post("/students", status_code=201)
async def create_student(student: StudentCreate):
    col = get_collection()
    doc = student.model_dump()
    # The shard key is hashed, so MongoDB cannot enforce a unique index on
    # studentId. Uniqueness is checked here in the application instead.
    if await col.find_one({"studentId": doc["studentId"]}, {"_id": 1}):
        raise HTTPException(status_code=409, detail=f"Student {doc['studentId']} already exists")
    await col.insert_one(dict(doc))  # copy: insert_one adds _id to the dict it receives
    return doc


@router.put("/students/{studentId}")
async def update_student(student: StudentUpdate, studentId: int = Path(gt=0)):
    if student.studentId is not None and student.studentId != studentId:
        raise HTTPException(status_code=400, detail="studentId cannot be changed")
    changes = student.model_dump(exclude_none=True)
    changes.pop("studentId", None)
    if not changes:
        raise HTTPException(status_code=400, detail="No editable fields were provided")

    col = get_collection()
    result = await col.update_one({"studentId": studentId}, {"$set": changes})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail=f"Student {studentId} not found")
    return await col.find_one({"studentId": studentId}, NO_ID)


@router.delete("/students/{studentId}")
async def delete_student(studentId: int = Path(gt=0)):
    result = await get_collection().delete_one({"studentId": studentId})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail=f"Student {studentId} not found")
    return {"message": f"Student {studentId} deleted", "studentId": studentId}
