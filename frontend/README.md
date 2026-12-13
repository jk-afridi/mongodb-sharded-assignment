# Frontend: students CRUD interface

A dependency-free web UI (plain HTML, CSS and JavaScript) for the students API.

## Run

The backend must be running on `http://localhost:8000` (see `../backend/README.md`).

```bash
cd frontend
python3 -m http.server 5500
```

Open <http://localhost:5500>.

Use port **5500**, **3000** or **8080**: these are the origins the backend allows by default. For a
different port, add it to `CORS_ORIGINS` in `backend/.env` and restart the backend.

If the backend runs somewhere else, change `API_BASE` at the top of `app.js`.

## Files

```
index.html   page structure, form and dialogs
style.css    responsive styling
app.js       API calls, rendering and event handling
```

## Features

- Header with a live API / MongoDB status badge (checked every 10 seconds)
- Student table with ID, name, department, semester, email and CGPA
- Search by name, filter by department, rows per page, Previous / Next pagination
- **Create:** Add student form (POST)
- **Read:** View details dialog, and Find by student ID
- **Update:** Edit form pre-filled from the server (PUT); the student ID is locked
- **Delete:** confirmation dialog, then DELETE; the table refreshes only after the server confirms
- Success and error messages; field-level backend validation errors in the forms
- Loading indicator; buttons are disabled while a request is running, so nothing is submitted twice
- Friendly message when the API or database is unreachable; the table reloads automatically once the
  database is back

## Notes

- Forms deliberately skip browser-side validation so that the **backend's** validation messages are
  what the user sees.
- All server data is written to the page with `textContent`, never `innerHTML`.
- Labels, `aria-live` message regions and descriptive button names are used for accessibility.
