# Backend: FastAPI REST API

Async REST API for the `students` collection. It connects to MongoDB **through `mongos`**
(`localhost:27017`), never to a shard directly.

## Install

Requires Python 3.10+ and a running cluster (see `../cluster/README.md`).

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # then edit .env if your settings differ
```

## Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `MONGODB_URI` | `mongodb://localhost:27017` | Address of `mongos` |
| `DATABASE_NAME` | `UniversityDB` | Database |
| `COLLECTION_NAME` | `students` | Collection |
| `CORS_ORIGINS` | `http://localhost:5500,http://127.0.0.1:5500,http://localhost:3000,http://localhost:8080` | Allowed browser origins (comma separated, optional) |

`.env` is excluded from version control; only `.env.example` is committed.

## Run

```bash
cd backend
source venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: <http://localhost:8000/docs>

## Code layout

```
app/db.py       MongoDB connection (Motor client, 3 s server-selection timeout)
app/models.py   Pydantic validation rules
app/routes.py   The six endpoints
app/main.py     App setup, CORS and error handlers
```

## Student document and validation

```json
{ "studentId": 1001, "name": "Ali Khan", "department": "CS", "semester": 5, "email": "ali@example.edu", "cgpa": 3.45 }
```

| Field | Rule |
|---|---|
| `studentId` | positive integer, unique (checked by the application) |
| `name`, `department` | required, non-empty after trimming |
| `semester` | integer 1 to 8 |
| `email` | basic format `name@domain.tld` |
| `cgpa` | number 0.00 to 4.00 (rounded to 2 decimals) |

## Endpoints

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/api/health` | 200 | none (reports MongoDB state in the body) |
| GET | `/api/students` | 200 | 400 invalid query, 500 |
| GET | `/api/students/{studentId}` | 200 | 400, 404, 500 |
| POST | `/api/students` | 201 | 400 validation, 409 duplicate, 500 |
| PUT | `/api/students/{studentId}` | 200 | 400, 404, 500 |
| DELETE | `/api/students/{studentId}` | 200 | 400, 404, 500 |

`GET /api/students` query parameters: `name` (case-insensitive substring), `department`
(case-insensitive exact), `page` (default 1), `limit` (default 10, max 100).

### Sample requests and responses

**Health**
```
GET /api/health
200  {"status":"ok","api":"running","mongodb":"connected"}
```

**List**
```
GET /api/students?name=Student%2010&department=CS&page=1&limit=10
200  {"data":[{"studentId":10,"name":"Student 10","department":"CS","semester":3,
          "email":"student10@example.edu","cgpa":2.63}],
      "page":1,"limit":10,"total":7,"totalPages":1}
```

**Get one**
```
GET /api/students/5
200  {"studentId":5,"name":"Student 5","department":"SE","semester":6,"email":"student5@example.edu","cgpa":2.12}

GET /api/students/99999
404  {"error":"Student 99999 not found"}
```

**Create**
```
POST /api/students
{"studentId":1001,"name":"Ali Khan","department":"CS","semester":5,"email":"ali@example.edu","cgpa":3.45}
201  {"studentId":1001,"name":"Ali Khan","department":"CS","semester":5,"email":"ali@example.edu","cgpa":3.45}

same request again
409  {"error":"Student 1001 already exists"}

{"studentId":1002,"name":"Bad","department":"CS","semester":9,"email":"nope","cgpa":4.5}
400  {"error":"Validation failed","details":[
       {"field":"semester","message":"Input should be less than or equal to 8"},
       {"field":"email","message":"must be a valid email address"},
       {"field":"cgpa","message":"Input should be less than or equal to 4"}]}
```

**Update** (any subset of `name`, `department`, `semester`, `email`, `cgpa`; `studentId` cannot change)
```
PUT /api/students/1001
{"department":"SE","cgpa":3.9}
200  {"studentId":1001,"name":"Ali Khan","department":"SE","semester":5,"email":"ali@example.edu","cgpa":3.9}
```

**Delete**
```
DELETE /api/students/1001
200  {"message":"Student 1001 deleted","studentId":1001}
```

**Database unavailable** (for example `mongos` stopped)
```
500  {"error":"The database is currently unavailable. Please try again shortly."}
```

## Design notes

- **Uniqueness:** the collection is sharded on a *hashed* `studentId`, and MongoDB cannot enforce a
  unique index on a hashed shard key. Duplicates are therefore rejected by the application with a
  lookup before insert. Two requests at exactly the same instant could in theory both pass the check.
- **`studentId` is immutable** (it is the shard key). All lookups filter on it, so each query is
  routed to a single shard.
- **Errors:** database failures and unexpected exceptions return a generic message. Stack traces and
  connection details are logged on the server only, never sent to the client.
