"use strict";

const API = "/api"; // the backend serves this page, so the API is on the same site
const $ = (id) => document.getElementById(id);
const state = { token: null, user: null, meta: null, page: 1, view: "browse", map: null, layer: null, timer: null };

const DEMO = {
  donor: ["donor@demo.pk", "donor123"],
  receiver: ["receiver@demo.pk", "receiver123"],
  admin: ["admin@demo.pk", "admin123"],
};

/* ------------------------------------------------------------ helpers */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) node.append(c instanceof Node ? c : String(c));
  return node;
}

function store(key, value) {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch (_) { /* ignore */ }
}
function load(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }

let toastTimer;
function toast(msg, isError = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 3500);
}

async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers.Authorization = "Bearer " + state.token;
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (_) {
    throw { status: 0, error: "Cannot reach the server. Check your connection." };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.token) logout(false);
    throw { status: res.status, ...data };
  }
  return data;
}

const LABEL = { available: "Available", claimed: "Claimed", picked_up: "Picked up", expired: "Expired" };

function timeLeft(iso) {
  const ms = new Date(iso) - Date.now();
  if (ms <= 0) return "expired";
  const h = Math.floor(ms / 3.6e6), m = Math.floor((ms % 3.6e6) / 6e4);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : `${h}h ${m}m left`;
}

function fmt(iso) { return iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""; }

/* ------------------------------------------------------------ account */
function renderAccount() {
  const box = $("account");
  box.replaceChildren();
  if (state.user) {
    box.append(
      el("span", {}, el("b", {}, state.user.name), " "),
      el("span", { class: "chip " + state.user.role }, state.user.role),
      el("button", { class: "btn small", onclick: () => logout(true) }, "Log out"),
    );
  } else {
    box.append(
      el("span", { class: "demo" }, "Try a demo account:"),
      ...["donor", "receiver", "admin"].map((r) =>
        el("button", { class: "btn small", onclick: () => demoLogin(r) }, r[0].toUpperCase() + r.slice(1))),
      el("button", { class: "btn small", onclick: () => openAuth("login") }, "Log in"),
      el("button", { class: "btn small primary", onclick: () => openAuth("register") }, "Sign up"),
    );
  }
  renderTabs();
  const canPost = state.user && ["donor", "admin"].includes(state.user.role);
  $("btn-post").hidden = !canPost;
  $("btn-post2").hidden = !canPost;
}

function setSession(data) {
  state.token = data.token;
  state.user = data.user;
  store("fw_token", data.token);
  renderAccount();
  toast(`Welcome, ${data.user.name}`);
  show(state.view === "admin" && data.user.role !== "admin" ? "browse" : state.view);
}

function logout(announce) {
  state.token = null;
  state.user = null;
  store("fw_token", null);
  renderAccount();
  if (["mine", "admin"].includes(state.view)) show("browse"); else refresh();
  if (announce) toast("Logged out");
}

async function demoLogin(role) {
  const [email, password] = DEMO[role];
  try { setSession(await api("/auth/login", { method: "POST", body: { email, password } })); }
  catch (e) { toast(e.error || "Login failed", true); }
}

let authMode = "login";
function openAuth(mode) {
  authMode = mode;
  const reg = mode === "register";
  $("auth-title").textContent = reg ? "Create an account" : "Log in";
  $("auth-submit").textContent = reg ? "Sign up" : "Log in";
  $("auth-switch").textContent = reg ? "I already have an account" : "Create an account";
  $("reg-fields").hidden = !reg;
  clearErrors($("form-auth"));
  $("auth-error").textContent = "";
  $("dlg-auth").showModal();
}

function clearErrors(form) { form.querySelectorAll("small.err").forEach((s) => (s.textContent = "")); }
function showErrors(form, e, generalId) {
  clearErrors(form);
  $(generalId).textContent = "";
  if (e.details) {
    for (const d of e.details) {
      const slot = form.querySelector(`small.err[data-for="${d.field}"]`);
      if (slot) slot.textContent = d.message; else $(generalId).textContent = `${d.field}: ${d.message}`;
    }
  } else {
    $(generalId).textContent = e.error || "Something went wrong";
  }
}

$("form-auth").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const body = { email: f.get("email"), password: f.get("password") };
  if (authMode === "register") Object.assign(body, {
    name: f.get("name"), role: f.get("role"), organization: f.get("organization"), city: f.get("city"),
  });
  try {
    const data = await api(authMode === "register" ? "/auth/register" : "/auth/login", { method: "POST", body });
    $("dlg-auth").close();
    ev.target.reset();
    setSession(data);
  } catch (e) { showErrors(ev.target, e, "auth-error"); }
});
$("auth-switch").addEventListener("click", () => openAuth(authMode === "login" ? "register" : "login"));
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

/* ------------------------------------------------------------ tabs */
function tabsFor(user) {
  const t = [["browse", "Browse food"], ["map", "Map"]];
  if (user?.role === "donor") t.push(["mine", "My listings"]);
  if (user?.role === "receiver") t.push(["mine", "My claims"]);
  t.push(["dashboard", "Dashboard"]);
  if (user?.role === "admin") t.push(["admin", "Admin"]);
  t.push(["cluster", "Cluster"]);
  return t;
}

function renderTabs() {
  $("tabs").replaceChildren(...tabsFor(state.user).map(([id, label]) =>
    el("button", { role: "tab", "aria-selected": String(state.view === id), onclick: () => show(id) }, label)));
}

function show(view) {
  if (!tabsFor(state.user).some(([id]) => id === view)) view = "browse";
  state.view = view;
  document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "view-" + view));
  renderTabs();
  clearInterval(state.timer);
  if (view === "cluster" && $("auto").checked) state.timer = setInterval(loadCluster, 3000);
  refresh();
}

function refresh() {
  ({ browse: loadBrowse, map: loadMap, mine: loadMine, dashboard: loadStats, admin: loadUsers, cluster: loadCluster })[state.view]?.();
}

/* ------------------------------------------------------------ listings */
function card(l) {
  const me = state.user;
  const owner = me && (me.userId === l.donorId || me.role === "admin");
  const claimer = me && me.userId === l.claimedBy;
  const left = timeLeft(l.expiresAt);
  const buttons = [];
  if (l.status === "available" && me?.role === "receiver")
    buttons.push(el("button", { class: "btn primary small", onclick: () => act(l, "claim", "Claimed! Please collect it before it expires.") }, "Claim"));
  if (l.status === "claimed" && (claimer || owner))
    buttons.push(el("button", { class: "btn primary small", onclick: () => act(l, "pickup", "Marked as picked up. Food rescued!") }, "Mark picked up"));
  if (l.status === "claimed" && claimer)
    buttons.push(el("button", { class: "btn small", onclick: () => act(l, "release", "Released, the food is available again") }, "Release"));
  if (owner && l.status === "available")
    buttons.push(el("button", { class: "btn small", onclick: () => openListing(l) }, "Edit"));
  if (owner)
    buttons.push(el("button", { class: "btn small danger", onclick: () => removeListing(l) }, "Delete"));
  if (!me && l.status === "available")
    buttons.push(el("span", { class: "muted" }, "Log in as a receiver to claim"));

  return el("article", { class: "card" },
    el("div", { class: "row", style: "margin:0" }, el("span", { class: "chip " + l.status }, LABEL[l.status]), el("span", { class: "meta" }, l.foodType)),
    el("h3", {}, l.title),
    el("div", { class: "qty" }, `${l.quantity} ${l.unit}`),
    el("div", { class: "meta" }, `📍 ${l.address}`),
    el("div", { class: "meta" }, `🏪 ${l.donorName}${l.donorOrg && l.donorOrg !== l.donorName ? " · " + l.donorOrg : ""}`),
    l.status === "available"
      ? el("div", { class: "exp" + (new Date(l.expiresAt) - Date.now() < 3 * 3.6e6 ? " soon" : "") }, `⏱ ${left} (until ${fmt(l.expiresAt)})`)
      : el("div", { class: "meta" }, l.claimedByName ? `🤝 Claimed by ${l.claimedByName}` : `Expired ${fmt(l.expiresAt)}`),
    l.description ? el("div", { class: "meta" }, l.description) : null,
    el("div", { class: "buttons" }, buttons),
  );
}

async function act(l, action, message) {
  try { await api(`/listings/${l.listingId}/${action}`, { method: "POST" }); toast(message); refresh(); }
  catch (e) { toast(e.error || "Action failed", true); refresh(); }
}

async function removeListing(l) {
  if (!window.confirm(`Delete "${l.title}"?`)) return;
  try { await api(`/listings/${l.listingId}`, { method: "DELETE" }); toast("Listing deleted"); refresh(); }
  catch (e) { toast(e.error || "Delete failed", true); }
}

function query() {
  const p = new URLSearchParams({ status: $("f-status").value, page: state.page, limit: 12 });
  if ($("f-q").value.trim()) p.set("q", $("f-q").value.trim());
  if ($("f-city").value) p.set("city", $("f-city").value);
  if ($("f-type").value) p.set("foodType", $("f-type").value);
  return p;
}

async function loadBrowse() {
  try {
    const res = await api("/listings?" + query());
    const cards = $("cards");
    cards.replaceChildren(...(res.data.length ? res.data.map(card) : [el("div", { class: "empty" }, "No food matches these filters.")]));
    $("list-summary").textContent = `${res.total} listing${res.total === 1 ? "" : "s"} found`;
    $("pageinfo").textContent = `Page ${res.page} of ${res.totalPages}`;
    $("prev").disabled = res.page <= 1;
    $("next").disabled = res.page >= res.totalPages;
  } catch (e) { toast(e.error || "Could not load listings", true); }
}

let debounce;
["f-q", "f-city", "f-type", "f-status"].forEach((id) => $(id).addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => { state.page = 1; loadBrowse(); }, 250);
}));
$("prev").addEventListener("click", () => { state.page--; loadBrowse(); });
$("next").addEventListener("click", () => { state.page++; loadBrowse(); });

async function loadMine() {
  const donor = state.user?.role === "donor";
  $("mine-title").textContent = donor ? "My listings" : "My claims";
  try {
    const res = await api(`/listings?status=all&limit=100&${donor ? "mine" : "claimedByMe"}=true`);
    $("mine-cards").replaceChildren(...(res.data.length ? res.data.map(card)
      : [el("div", { class: "empty" }, donor ? "You have not posted any food yet." : "You have not claimed any food yet.")]));
  } catch (e) { toast(e.error || "Could not load", true); }
}

/* ------------------------------------------------------------ post / edit */
let editing = null;
function localInput(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 6e4);
  return d.toISOString().slice(0, 16);
}

function openListing(l = null) {
  editing = l;
  const f = $("form-listing");
  f.reset();
  clearErrors(f);
  $("listing-error").textContent = "";
  $("listing-title").textContent = l ? "Edit listing" : "Post surplus food";
  ["foodType", "unit", "city"].forEach((n) => (f.elements[n].disabled = !!l));
  if (l) {
    for (const n of ["title", "foodType", "quantity", "unit", "city", "address", "description"]) f.elements[n].value = l[n] ?? "";
    f.elements.expiresAt.value = localInput(new Date(l.expiresAt));
  } else {
    f.elements.city.value = state.user?.city || "Islamabad";
    f.elements.expiresAt.value = localInput(new Date(Date.now() + 6 * 3.6e6));
  }
  $("dlg-listing").showModal();
}
$("btn-post").addEventListener("click", () => openListing());
$("btn-post2").addEventListener("click", () => openListing());

$("form-listing").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = ev.target.elements;
  const expires = f.expiresAt.value ? new Date(f.expiresAt.value).toISOString() : null;
  const body = { title: f.title.value, description: f.description.value, address: f.address.value,
    quantity: f.quantity.value === "" ? null : Number(f.quantity.value), expiresAt: expires };
  if (!editing) Object.assign(body, { foodType: f.foodType.value, unit: f.unit.value, city: f.city.value });
  try {
    if (editing) await api(`/listings/${editing.listingId}`, { method: "PUT", body });
    else await api("/listings", { method: "POST", body });
    $("dlg-listing").close();
    toast(editing ? "Listing updated" : "Food posted. Receivers nearby can claim it now.");
    refresh();
  } catch (e) { showErrors(ev.target, e, "listing-error"); }
});

/* ------------------------------------------------------------ map */
async function loadMap() {
  if (!window.L) { $("map").textContent = "The map library could not be loaded."; return; }
  if (!state.map) {
    state.map = L.map("map").setView([30.8, 70.5], 5);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18, attribution: "© OpenStreetMap contributors" }).addTo(state.map);
    state.layer = L.layerGroup().addTo(state.map);
  }
  setTimeout(() => state.map.invalidateSize(), 50);
  try {
    const res = await api("/listings?status=available&limit=200");
    state.layer.clearLayers();
    for (const l of res.data) {
      const box = el("div", {}, el("b", {}, l.title), el("br"), `${l.quantity} ${l.unit} · ${l.foodType}`, el("br"),
        l.donorName, el("br"), timeLeft(l.expiresAt));
      if (state.user?.role === "receiver") {
        box.append(el("br"), el("button", { class: "btn primary small", onclick: () => act(l, "claim", "Claimed!") }, "Claim"));
      }
      L.marker([l.lat, l.lng]).bindPopup(box).addTo(state.layer);
    }
  } catch (e) { toast(e.error || "Could not load the map", true); }
}

/* ------------------------------------------------------------ dashboard */
function bars(target, rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  $(target).replaceChildren(...(rows.length ? rows.map(([label, n]) => el("div", { class: "bar" },
    el("span", {}, label), el("div", { class: "track" }, el("div", { class: "fill", style: `width:${(n / max) * 100}%` })), el("span", {}, n)))
    : [el("p", { class: "muted" }, "No data yet")]));
}

async function loadStats() {
  try {
    const s = await api("/stats");
    const tile = (n, label) => el("div", { class: "tile" }, el("b", {}, n), el("span", {}, label));
    $("tiles").replaceChildren(
      tile(s.byStatus.available || 0, "available right now"),
      tile(s.byStatus.picked_up || 0, "pickups completed"),
      tile(Math.round(s.rescued.meals || 0), "meals rescued"),
      tile(Math.round(s.rescued.kg || 0) + " kg", "produce rescued"),
      tile(Math.round(s.rescued.items || 0), "items rescued"),
      tile(s.users.donor || 0, "donors"),
      tile(s.users.receiver || 0, "receivers"),
    );
    bars("bars-type", Object.entries(s.byFoodType));
    bars("bars-city", s.byCity.map((c) => [c.city, c.listings]));
    bars("bars-donors", s.topDonors.map((d) => [d.name, d.pickups]));
  } catch (e) { toast(e.error || "Could not load stats", true); }
}

/* ------------------------------------------------------------ admin */
async function loadUsers() {
  try {
    const res = await api("/admin/users");
    $("users").replaceChildren(...res.data.map((u) => {
      const self = u.userId === state.user.userId;
      const role = el("select", { disabled: self, "aria-label": "Role of " + u.name,
        onchange: (e) => patchUser(u, { role: e.target.value }) },
        ...["donor", "receiver", "admin"].map((r) => el("option", { value: r, selected: u.role === r }, r)));
      const active = el("input", { type: "checkbox", checked: u.active, disabled: self, "aria-label": "Active: " + u.name,
        onchange: (e) => patchUser(u, { active: e.target.checked }) });
      return el("tr", {}, el("td", {}, u.name), el("td", {}, u.email), el("td", {}, u.organization || "—"),
        el("td", {}, u.city), el("td", {}, role), el("td", {}, active));
    }));
  } catch (e) { toast(e.error || "Could not load users", true); }
}

async function patchUser(u, body) {
  try { await api(`/admin/users/${u.userId}`, { method: "PATCH", body }); toast(`Updated ${u.name}`); }
  catch (e) { toast(e.error || "Update failed", true); loadUsers(); }
}

/* ------------------------------------------------------------ cluster */
async function loadCluster() {
  try {
    const c = await api("/cluster");
    $("sets").replaceChildren(...c.replicaSets.map((rs) => el("div", { class: "panel" },
      el("h3", {}, `${rs.name} `, el("span", { class: "chip" }, rs.role === "config" ? "config servers" : "shard"),
        " ", el("span", { class: "muted" }, `${rs.members.length} member${rs.members.length > 1 ? "s" : ""}`)),
      ...rs.members.map((m) => el("div", { class: "member" }, el("span", {}, m.host),
        el("span", { class: "state-" + m.state.split(" ")[0] }, m.state))))));
    $("colls").replaceChildren(...Object.entries(c.collections).map(([name, info]) => {
      const list = (obj) => Object.entries(obj).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—";
      return el("tr", {}, el("td", {}, `FoodWasteDB.${name}`),
        el("td", {}, info.shardKey ? JSON.stringify(info.shardKey) + (info.unique ? " (unique)" : "") : "not sharded"),
        el("td", {}, list(info.documents)), el("td", {}, list(info.chunks)));
    }));
  } catch (e) { toast(e.error || "Could not read the cluster", true); }
}
$("auto").addEventListener("change", () => show("cluster"));

/* ------------------------------------------------------------ start */
(async function init() {
  try { state.meta = await api("/meta"); } catch (e) { toast(e.error || "Server unavailable", true); return; }
  const opts = (list) => list.map((v) => el("option", { value: v }, v));
  const cities = Object.keys(state.meta.cities);
  $("f-city").append(...opts(cities));
  $("f-type").append(...opts(state.meta.foodTypes));
  document.querySelectorAll('select[name="city"]').forEach((s) => s.append(...opts(cities)));
  document.querySelector('#form-listing select[name="foodType"]').append(...opts(state.meta.foodTypes));
  document.querySelector('#form-listing select[name="unit"]').append(...opts(state.meta.units));

  state.token = load("fw_token");
  if (state.token) {
    try { state.user = await api("/auth/me"); } catch (_) { state.token = null; store("fw_token", null); }
  }
  renderAccount();
  show("browse");
})();
