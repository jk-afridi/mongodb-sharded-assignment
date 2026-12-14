"use strict";

// Local: the API runs on port 8000. Deployed: the API is served from the same site under /api.
const API_BASE = ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:8000/api" : "/api";

const $ = (id) => document.getElementById(id);

const state = {
  page: 1,
  limit: 10,
  name: "",
  department: "",
  total: 0,
  totalPages: 1,
  busy: false,       // true while a create/update/delete request is running
};

let loadCounter = 0;      // ignores out-of-order list responses
let pending = 0;          // number of API requests in flight (drives the spinner)
let lastLoadFailed = false;
let healthState = "unknown";
let formMode = "add";
let editingId = null;
let pendingDelete = null;
let messageTimer = null;

/* ---------- API helper ---------- */

class ApiError extends Error {
  constructor(status, message, details = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function trackPending(delta) {
  pending += delta;
  $("loading").hidden = pending <= 0;
  $("table-wrap").classList.toggle("is-loading", pending > 0);
}

async function api(path, options = {}) {
  const init = { ...options };
  if (init.body !== undefined) {
    init.headers = { "Content-Type": "application/json", ...(init.headers || {}) };
  }
  trackPending(1);
  try {
    let res;
    try {
      res = await fetch(API_BASE + path, init);
    } catch {
      throw new ApiError(0, "Cannot reach the server. Please check that the backend is running.");
    }
    let body = null;
    try { body = await res.json(); } catch { /* empty or non-JSON body */ }
    if (!res.ok) {
      throw new ApiError(
        res.status,
        (body && body.error) || "Something went wrong. Please try again.",
        (body && body.details) || []
      );
    }
    return body;
  } finally {
    trackPending(-1);
  }
}

/* ---------- Messages and status ---------- */

function showMessage(text, type = "success") {
  const box = $("message");
  $("message-text").textContent = text;
  box.className = "message message-" + type;
  box.setAttribute("role", type === "error" ? "alert" : "status");
  box.hidden = false;
  clearTimeout(messageTimer);
  if (type === "success") {
    messageTimer = setTimeout(() => { box.hidden = true; }, 5000);
  }
}

function setStatus(kind, text) {
  const badge = $("api-status");
  badge.className = "badge badge-" + kind;
  badge.textContent = text;
}

async function refreshHealth() {
  let next;
  try {
    const res = await fetch(API_BASE + "/health", { cache: "no-store" });
    const body = await res.json();
    if (body.mongodb === "connected") {
      next = "ok";
      setStatus("ok", "API running · MongoDB connected");
    } else {
      next = "warn";
      setStatus("warn", "API running · MongoDB unreachable");
    }
  } catch {
    next = "down";
    setStatus("down", "API offline");
  }
  // Recovered after a failed load: refresh the table automatically.
  if (next === "ok" && healthState !== "ok" && lastLoadFailed && !state.busy) {
    loadStudents();
  }
  healthState = next;
}

/* ---------- Student list ---------- */

function messageRow(text) {
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = 7;
  td.className = "empty";
  td.textContent = text;
  tr.append(td);
  return tr;
}

function actionButton(label, ariaLabel, onClick, extraClass = "") {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = ("btn btn-small " + extraClass).trim();
  btn.textContent = label;
  btn.setAttribute("aria-label", ariaLabel);
  btn.addEventListener("click", onClick);
  return btn;
}

function renderRows(students) {
  const body = $("students-body");
  body.replaceChildren();
  if (students.length === 0) {
    body.append(messageRow("No students found."));
    return;
  }
  for (const s of students) {
    const tr = document.createElement("tr");
    const cells = [s.studentId, s.name, s.department, s.semester, s.email, Number(s.cgpa).toFixed(2)];
    for (const value of cells) {
      const td = document.createElement("td");
      td.textContent = value;   // textContent, never innerHTML: data is not trusted
      tr.append(td);
    }
    const actions = document.createElement("td");
    actions.className = "actions";
    actions.append(
      actionButton("View", `View student ${s.studentId}`, () => viewStudent(s.studentId)),
      actionButton("Edit", `Edit student ${s.studentId}`, () => editStudent(s.studentId)),
      actionButton("Delete", `Delete student ${s.studentId}`, () => askDelete(s), "btn-danger")
    );
    tr.append(actions);
    body.append(tr);
  }
}

function updatePagination() {
  $("page-info").textContent =
    `Page ${state.page} of ${state.totalPages} · ${state.total} student${state.total === 1 ? "" : "s"}`;
  $("prev-btn").disabled = state.page <= 1;
  $("next-btn").disabled = state.page >= state.totalPages;
}

async function loadStudents() {
  const myLoad = ++loadCounter;
  const params = new URLSearchParams({ page: state.page, limit: state.limit });
  if (state.name) params.set("name", state.name);
  if (state.department) params.set("department", state.department);

  try {
    const result = await api("/students?" + params.toString());
    if (myLoad !== loadCounter) return;
    lastLoadFailed = false;
    state.total = result.total;
    state.totalPages = result.totalPages;
    if (state.page > state.totalPages) {     // e.g. the last row of the last page was deleted
      state.page = state.totalPages;
      return loadStudents();
    }
    renderRows(result.data);
    updatePagination();
  } catch (err) {
    if (myLoad !== loadCounter) return;
    lastLoadFailed = true;
    $("students-body").replaceChildren(messageRow("Could not load students."));
    showMessage(err.message, "error");
    refreshHealth();
  }
}

/* ---------- View ---------- */

function openDetails(student) {
  const list = $("details-list");
  list.replaceChildren();
  const rows = [
    ["Student ID", student.studentId],
    ["Name", student.name],
    ["Department", student.department],
    ["Semester", student.semester],
    ["Email", student.email],
    ["CGPA", Number(student.cgpa).toFixed(2)],
  ];
  for (const [label, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    list.append(dt, dd);
  }
  $("details-dialog").showModal();
}

async function viewStudent(id) {
  try {
    openDetails(await api(`/students/${id}`));
  } catch (err) {
    showMessage(err.message, "error");
    if (err.status === 404) loadStudents();
  }
}

/* ---------- Add / Edit form ---------- */

const FIELDS = ["studentId", "name", "department", "semester", "email", "cgpa"];
const FIELD_LABELS = {
  studentId: "Student ID", name: "Name", department: "Department",
  semester: "Semester", email: "Email", cgpa: "CGPA",
};

function clearFormErrors() {
  $("form-error").hidden = true;
  $("form-error").textContent = "";
  for (const f of FIELDS) {
    $("err-" + f).textContent = "";
    $("f-" + f).removeAttribute("aria-invalid");
  }
}

function openForm(mode, student = null) {
  formMode = mode;
  editingId = student ? student.studentId : null;
  clearFormErrors();
  $("student-form").reset();
  $("form-title").textContent = mode === "edit" ? `Edit student ${student.studentId}` : "Add student";
  $("form-submit").textContent = mode === "edit" ? "Save changes" : "Add student";
  for (const f of FIELDS) {
    $("f-" + f).value = student ? student[f] : "";
  }
  $("f-studentId").readOnly = mode === "edit";   // studentId is the shard key: never editable
  $("form-dialog").showModal();
  (mode === "edit" ? $("f-name") : $("f-studentId")).focus();
}

async function editStudent(id) {
  if (state.busy) return;
  try {
    openForm("edit", await api(`/students/${id}`));   // load the current data from the server
  } catch (err) {
    showMessage(err.message, "error");
    if (err.status === 404) loadStudents();
  }
}

function toNumberOrNull(value) {
  return value.trim() === "" ? null : Number(value);
}

function readForm() {
  return {
    studentId: toNumberOrNull($("f-studentId").value),
    name: $("f-name").value,
    department: $("f-department").value,
    semester: toNumberOrNull($("f-semester").value),
    email: $("f-email").value,
    cgpa: toNumberOrNull($("f-cgpa").value),
  };
}

function showFormError(err) {
  const box = $("form-error");
  const general = [];

  if (err.status === 400 && err.details.length > 0) {
    for (const d of err.details) {
      if (FIELDS.includes(d.field)) {
        $("err-" + d.field).textContent = `${FIELD_LABELS[d.field]}: ${d.message}`;
        $("f-" + d.field).setAttribute("aria-invalid", "true");
      } else {
        general.push(d.message);
      }
    }
    general.unshift("Please correct the highlighted fields.");
  } else if (err.status === 409) {
    $("err-studentId").textContent = "This student ID is already in use.";
    $("f-studentId").setAttribute("aria-invalid", "true");
    general.push(err.message);
  } else {
    general.push(err.message);
  }

  box.textContent = general.join(" ");
  box.hidden = false;
  const firstInvalid = document.querySelector("#student-form [aria-invalid='true']");
  if (firstInvalid) firstInvalid.focus();
}

/* Runs fn() once at a time; disables the button and shows busyText meanwhile. */
async function runExclusive(button, busyText, fn) {
  if (state.busy) return;
  state.busy = true;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    return await fn();
  } finally {
    state.busy = false;
    button.disabled = false;
    button.textContent = original;
  }
}

async function submitForm(event) {
  event.preventDefault();
  clearFormErrors();
  const data = readForm();
  const isEdit = formMode === "edit";

  await runExclusive($("form-submit"), "Saving…", async () => {
    try {
      if (isEdit) {
        const { studentId, ...changes } = data;   // never send the shard key in an update
        await api(`/students/${editingId}`, { method: "PUT", body: JSON.stringify(changes) });
        showMessage(`Student ${editingId} updated successfully.`);
      } else {
        await api("/students", { method: "POST", body: JSON.stringify(data) });
        showMessage(`Student ${data.studentId} created successfully.`);
      }
      $("form-dialog").close();
      await loadStudents();
    } catch (err) {
      showFormError(err);
      if (err.status === 0 || err.status >= 500) refreshHealth();
    }
  });
}

/* ---------- Delete ---------- */

function askDelete(student) {
  if (state.busy) return;
  pendingDelete = student;
  $("confirm-text").textContent =
    `Are you sure you want to delete ${student.name} (ID ${student.studentId})? This cannot be undone.`;
  $("confirm-dialog").showModal();
  $("confirm-cancel").focus();
}

async function confirmDelete() {
  const student = pendingDelete;
  if (!student) return;
  await runExclusive($("confirm-delete"), "Deleting…", async () => {
    try {
      await api(`/students/${student.studentId}`, { method: "DELETE" });
      $("confirm-dialog").close();
      showMessage(`Student ${student.studentId} deleted.`);
      await loadStudents();            // the row disappears only after the server confirmed
    } catch (err) {
      $("confirm-dialog").close();
      showMessage(err.message, "error");
      if (err.status === 404) loadStudents();
      if (err.status === 0 || err.status >= 500) refreshHealth();
    }
  });
  pendingDelete = null;
}

/* ---------- Wiring ---------- */

function init() {
  let searchTimer;
  $("search").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.name = e.target.value.trim();
      state.page = 1;
      loadStudents();
    }, 300);
  });

  $("filter-dept").addEventListener("change", (e) => {
    state.department = e.target.value;
    state.page = 1;
    loadStudents();
  });

  $("page-size").addEventListener("change", (e) => {
    state.limit = Number(e.target.value);
    state.page = 1;
    loadStudents();
  });

  $("prev-btn").addEventListener("click", () => {
    if (state.page > 1) { state.page -= 1; loadStudents(); }
  });
  $("next-btn").addEventListener("click", () => {
    if (state.page < state.totalPages) { state.page += 1; loadStudents(); }
  });

  $("refresh-btn").addEventListener("click", () => { loadStudents(); refreshHealth(); });
  $("add-btn").addEventListener("click", () => { if (!state.busy) openForm("add"); });

  $("lookup-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = $("lookup-id").value.trim();
    const id = Number(raw);
    if (!raw || !Number.isInteger(id) || id <= 0) {
      showMessage("Enter a valid student ID (a positive whole number).", "error");
      return;
    }
    viewStudent(id);
  });

  $("student-form").addEventListener("submit", submitForm);
  $("form-cancel").addEventListener("click", () => $("form-dialog").close());
  $("details-close").addEventListener("click", () => $("details-dialog").close());
  $("confirm-cancel").addEventListener("click", () => $("confirm-dialog").close());
  $("confirm-delete").addEventListener("click", confirmDelete);
  $("message-close").addEventListener("click", () => { $("message").hidden = true; });

  refreshHealth();
  setInterval(refreshHealth, 10000);
  loadStudents();                      // on page load: GET /api/students
}

init();
