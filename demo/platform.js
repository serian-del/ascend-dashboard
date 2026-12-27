// Demo platform. On claude.ai the host page provides window.claude (database, connectors, file storage, user).
// Here the same small surface is backed by memory, so the app code runs unchanged and nothing leaves the browser.
// Reload to reset.
(() => {
"use strict";
if (window.claude) return;
const DEMO = window.ASCEND_DEMO;

// ---------- fixed clock: the app always opens at the same moment, then time runs normally ----------
const RealDate = Date, offset = new RealDate(DEMO.now).getTime() - RealDate.now();
window.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + offset); }
  static now() { return RealDate.now() + offset; }
};
try { localStorage.removeItem("ascend-timer"); } catch {}

// ---------- database: collections of JSON documents with live listeners ----------
const store = new Map(), listeners = new Set();
Object.entries(DEMO.docs).forEach(([col, docs]) => store.set(col, new Map(Object.entries(docs))));
const col = p => { if (!store.has(p)) store.set(p, new Map()); return store.get(p); };
const copy = v => JSON.parse(JSON.stringify(v));
const changed = path => listeners.forEach(l => { if (l.path === path) queueMicrotask(l.fire); });
const listen = (path, fire) => { const l = {path, fire}; listeners.add(l); queueMicrotask(fire); return () => listeners.delete(l); };
let nextId = 1;

const docRef = (c, id) => ({
  id,
  async set(data) { col(c).set(id, copy(data)); changed(c); },
  async delete() { col(c).delete(id); changed(c); },
  onSnapshot: cb => listen(c, () => { const has = col(c).has(id); cb({id, exists: has, data: () => has ? copy(col(c).get(id)) : undefined}); }),
});
const ops = {"==": (a, b) => a === b, ">=": (a, b) => a >= b, "<": (a, b) => a < b};
const query = (c, filters, max) => ({
  where: (field, op, value) => { if (!ops[op]) throw new Error(`demo database: unsupported operator ${op}`); return query(c, [...filters, [field, op, value]], max); },
  limit: n => query(c, filters, n),
  onSnapshot: cb => listen(c, () => cb({docs: [...col(c)].filter(([, d]) => filters.every(([f, op, v]) => ops[op](d[f], v))).slice(0, max).map(([id, d]) => ({id, data: () => copy(d)}))})),
});
const db = {
  collection: c => ({...query(c, [], Infinity), doc: id => docRef(c, id), async add(data) { const ref = docRef(c, `demo-${nextId++}`); await ref.set(data); return ref; }}),
  doc: path => { const i = path.lastIndexOf("/"); return docRef(path.slice(0, i), path.slice(i + 1)); },
};

// ---------- connectors: canned Strava and Notion answers in the shape the real tools return ----------
const strava = {
  list_activities: () => ({has_next_page: false, activities: DEMO.runs.map(r => ({id: r.id, start_local: `${r.date}T07:30:00`, sport_type: "Run", name: r.name, summary: {distance: r.km, moving_time: r.sec, relative_effort: r.re, elevation_gain: r.elev}}))}),
  get_activity_performance: ({activity_id}) => DEMO.streams[activity_id].perf,
  get_activity_streams: ({activity_id}) => DEMO.streams[activity_id].st,
  get_athlete_zones: () => DEMO.zones,
};
const notionRows = src => {
  if (src.includes("reading-list")) return DEMO.notion.readinglist.items.map(b => ({Title: b.title, Author: b.author, Type: b.type, Status: b.status, Subject: b.subject, "Total pages": b.totalPages, "date:Finished on:start": b.finished}));
  if (src.includes("vocab")) return Array.from({length: DEMO.notion.vocab.total}, (_, i) => ({Known: i < DEMO.notion.vocab.known ? "__YES__" : "__NO__"}));
  return [];
};
const mcp = {
  async callTool(server, tool, input) {
    await new Promise(r => setTimeout(r, 250));
    if (server === "Strava" && strava[tool]) return {payload: copy(strava[tool](input))};
    if (server === "Notion") return {payload: {results: notionRows(input.data.data_source_url), has_more: false}};
    throw Object.assign(new Error("unknown tool"), {code: "tool_error"});
  },
};

// ---------- photos: kept as object URLs in this tab only ----------
const blobs = new Map();
const assets = {
  async upload(blob) { const id = `demophoto${String(nextId++).padStart(4, "0")}`; blobs.set(id, URL.createObjectURL(blob)); return {id}; },
  async delete(id) { URL.revokeObjectURL(blobs.get(id)); blobs.delete(id); },
  url: id => blobs.get(id) || "",
};

const capabilities = {db, mcp, assets, permissions: {state: async () => "granted"}, user: {id: async () => "demo-athlete"}};
window.claude = {use: async name => { if (!capabilities[name]) throw new Error(`${name} is not available in the demo`); return capabilities[name]; }};

const note = document.createElement("div");
note.className = "demo-note";
note.textContent = "Demo · fictional athlete, sample data, date fixed at 8 May 2025. Try logging something: changes last until you reload.";
document.querySelector(".wrap").prepend(note);
})();
