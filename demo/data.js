// Demo data: a made-up athlete, generated from a fixed seed so every visit looks the same.
// Nothing here comes from a real person. Swap this file and demo/platform.js for a real backend to use your own data.
(() => {
"use strict";
const NOW = "2025-05-08T18:40:00"; // the demo is always this moment: Thursday of plan week 14
const START = "2025-01-28", PLAN_START = "2025-02-03";

let seed = 20250203;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + rnd() * (b - a);
const chance = p => rnd() < p;
const pick = a => a[Math.floor(rnd() * a.length)];
const round = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
const pad = n => String(n).padStart(2, "0");
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const TODAY = NOW.slice(0, 10), DAYS = diff(START, TODAY);

const log = {}, shared = {}, runs = [], streams = {};
const put = (id, doc) => { log[id] = {createdAt: `${doc.date}T08:00:00.000Z`, ...doc}; };

// ---------- plan ----------
const PLAN_KM = {0: 9, 1: 14, 2: 16, 3: 18, 4: 16, 5: 20, 6: 22, 7: 25, 8: 22, 9: 27, 10: 30, 11: 32, 12: 26, 13: 33, 14: 36, 15: 38, 16: 30};
const week = [
  {run: false, gym: "Upper A"},
  {run: true, gym: null, note: "Easy run"},
  {run: false, gym: "Lower"},
  {run: true, gym: "Upper B", note: "Easy run + 4 strides"},
  {run: false, gym: null},
  {run: true, gym: null, note: "Long run, easy"},
  {run: false, gym: null},
];
const withDay = (i, d) => week.map((x, k) => k === i ? {...x, ...d} : x);
const weeks = {2: withDay(3, {note: "5 km TT, 9 km total"}), 12: withDay(5, {note: "5 km TT, 9 km total"})};
const routines = {
  "Upper A": [{n: "Bench Press", sets: 3, reps: "6-10", kg: 55}, {n: "Seated Cable Row", sets: 3, reps: "8-12", kg: 50}, {n: "Overhead Press", sets: 3, reps: "6-10", kg: 32.5}, {n: "Lat Pulldown", sets: 3, reps: "8-12", kg: 52.5}],
  "Lower": [{n: "Back Squat", sets: 3, reps: "6-10", kg: 70}, {n: "Romanian Deadlift", sets: 3, reps: "8-12", kg: 65}, {n: "Leg Curl", sets: 3, reps: "10-15", kg: 35}, {n: "Standing Calf Raise", sets: 3, reps: "10-15", kg: 60}],
  "Upper B": [{n: "Incline Dumbbell Press", sets: 3, reps: "8-12", kg: 20}, {n: "Pull-Up", sets: 3, reps: "5-10"}, {n: "Lateral Raise", sets: 3, reps: "12-15", kg: 8}, {n: "Cable Curl", sets: 3, reps: "10-15", kg: 20}],
};

// ---------- runs ----------
// A loop drawn from sine waves around a point in the mid-Atlantic: no real route or place.
function makeStream(km, pace, hrAvg) {
  const n = 220, s = {time: [], distance: [], heart_rate: [], altitude: [], velocity_smooth: [], cadence: [], location: []};
  const ph = between(0, 6.28); let t = 0, d = 0;
  const step = km * 1000 / (n - 1);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), hill = Math.sin(u * 9 + ph) + 0.5 * Math.sin(u * 21);
    const p = pace * (1 + 0.025 * hill + between(-0.015, 0.015) - (u > 0.9 ? 0.02 : 0));
    if (i) { d += step; t += p * step / 1000; }
    s.distance.push(round(d, 1)); s.time.push(Math.round(t));
    s.velocity_smooth.push(round(1000 / p, 2));
    s.heart_rate.push(Math.round(hrAvg - 22 * Math.exp(-u * 14) + 6 * (u - 0.5) + 2.5 * hill));
    s.altitude.push(round(40 + 9 * hill, 1)); s.cadence.push(Math.round(168 + between(-3, 3)));
    const a = u * 2 * Math.PI, r = km / 6.6 / 111 * (1 + 0.22 * Math.sin(3 * a + ph) + 0.1 * Math.cos(5 * a));
    s.location.push([round(30 + r * Math.sin(a), 6), round(-40 + r * 1.35 * Math.cos(a), 6)]);
  }
  return s;
}
function addRun(date, km, pace, hr, name) {
  const id = `demo-run-${date}`, st = makeStream(km, pace, hr), sec = st.time[st.time.length - 1];
  const avg = Math.round(st.heart_rate.reduce((a, b) => a + b, 0) / st.heart_rate.length);
  streams[id] = {st, perf: {has_heartrate: true, average_heartrate: avg, max_heartrate: Math.max(...st.heart_rate)}};
  runs.push({id, date, km: round(km, 2), sec, name, re: Math.round(sec / 60 * Math.max(0.35, (avg - 105) / 45)), elev: Math.round(km * between(5, 11))});
  return {id, sec, avg};
}
for (let i = 1; i <= 7; i++) addRun(add(START, -i * 4), between(3, 4.5), between(395, 415), 146, "Easy run"); // pre-season

const TESTS = {"2025-02-13": 1358, "2025-04-26": 1278}; // 5 km time trials: 22:38, then 21:18
const missed = new Set(["2025-02-25", "2025-03-20"]);
for (let i = 0; i <= DAYS; i++) {
  const date = add(START, i), dow = (parse(date).getDay() + 6) % 7, w = Math.floor(diff(PLAN_START, date) / 7) + 1;
  if (![1, 3, 5].includes(dow) || missed.has(date)) continue;
  if (TESTS[date]) {
    const r = addRun(date, 5, TESTS[date] / 5, 176, "5 km time trial");
    put(`test-${date}`, {kind: "test", date, name: "5 km time trial", km: 5, sec: TESTS[date]});
    put(`rpe-${r.id}`, {kind: "rpe", date, runId: r.id, rpe: 9});
    continue;
  }
  const share = [0, 0.29, 0, 0.26, 0, 0.45][dow];
  const km = Math.max(2.8, PLAN_KM[w] * share * between(0.95, 1.05));
  const r = addRun(date, km, 398 - w * 1.5 + between(-6, 6), 147 - w * 0.4 + between(-3, 3), dow === 5 ? "Long run" : "Easy run");
  if (date !== TODAY) put(`rpe-${r.id}`, {kind: "rpe", date, runId: r.id, rpe: dow === 5 ? pick([4, 4, 5]) : pick([3, 3, 4])});
}
runs.sort((a, b) => a.date < b.date ? 1 : -1);

// ---------- days ----------
const MEALS = [
  ["Breakfast", [["Overnight oats", 710, 39, 96, 18], ["3 eggs on toast", 410, 27, 34, 17]]],
  ["Lunch", [["Chicken wraps ×2", 710, 63, 66, 17], ["Tuna pasta", 570, 39, 82, 7]]],
  ["Dinner", [["Chicken rice bowl", 705, 55, 70, 23], ["Beef chilli + rice", 655, 44, 82, 14]]],
  ["Snack", [["Shake + banana", 350, 33, 42, 6], ["Yoghurt, berries, granola", 275, 23, 34, 4]]],
];
const LEARNED = ["Money roughly doubles in 72 ÷ interest-rate years", "Loss aversion: losses feel about twice as strong as equal gains", "Ser is for what something is, estar for how it is right now", "Index funds win mostly by charging less", "Spacing practice out beats cramming the same hours", "Anchoring: the first number in a negotiation pulls every later one", "Epictetus split the world into what is up to us and what isn't", "Slow running builds capillaries, which is why easy days stay easy", "Habits stick better when tied to something you already do", "Diversification lowers risk only when things don't move together"];
const NOTES = {es: "Audio lesson and speaking out loud", fin: "Chapter notes and a worked example", psy: "Lecture and flashcards", fr: "Short article, new words looked up"};
const BOOKS = [["The Psychology of Money", "Morgan Housel", 252, "2025-01-28", "2025-03-08"], ["Atomic Habits", "James Clear", 320, "2025-03-09", "2025-04-19"], ["Thinking, Fast and Slow", "Daniel Kahneman", 499, "2025-04-20", null]];
let page = 0, book = null;

for (let i = 0; i <= DAYS; i++) {
  const date = add(START, i), dow = (parse(date).getDay() + 6) % 7, u = i / DAYS, isToday = date === TODAY, w = Math.floor(diff(PLAN_START, date) / 7) + 1;
  if (isToday || !chance(0.06) || i > DAYS - 16) put(`ci-${date}`, {kind: "checkin", date, sleep: round(between(6.9, 8.4), 2), sleepScore: Math.round(between(74, 93)), energy: pick([3, 4, 4, 4, 5]), soreness: pick([1, 2, 2, 3]), motivation: pick([3, 4, 4, 5]), pain: "N", hrv: Math.round(52 + 9 * u + between(-6, 6)), rhr: Math.round(57 - 4 * u + between(-2, 2)), sleepHr: Math.round(54 - 4 * u + between(-2, 2)), resp: round(14.4 + between(-0.4, 0.4), 1), spo2: pick([96, 97, 97, 98]), wtemp: round(between(-0.2, 0.2), 2)});
  if ([0, 2, 4].includes(dow) || (isToday)) { const kg = 78.2 - 4.1 * u + between(-0.35, 0.35), bf = 19.4 - 3 * u + between(-0.3, 0.3); put(`w-${date}`, {kind: "weight", date, kg: round(kg, 1), bf: round(bf, 1), mm: round(kg * (1 - bf / 100) * 0.95, 1), vfi: u > 0.6 ? 5 : 6}); }
  if (dow === 6) put(`vo2-${date}`, {kind: "vo2", date, vo2: round(46.2 + 4.1 * u + between(-0.3, 0.3), 1)});

  const s = week[dow].gym;
  if (s && !["2025-02-19", "2025-03-24"].includes(date)) put(`gym-${date}`, {kind: "gym", date, session: s, note: "", exercises: routines[s].map(x => {
    const [lo, hi] = x.reps.split("-").map(Number), blocks = Math.floor((Math.max(0, w) + 1) / 3), prog = (Math.max(0, w) + 1) % 3 / 2;
    const top = Math.round(lo + (hi - lo) * (x.kg ? prog : u));
    const e = {name: x.n, sets: x.sets, reps: [top, Math.max(lo, top - 1), Math.max(lo, top - pick([1, 2]))]};
    return {...e, kg: x.kg ? round(x.kg + blocks * (x.kg < 10 ? 0.5 : x.kg < 25 ? 1 : 2.5), 1) : null};
  })});

  // habits: "food" is ticked so often that it retires; the others are patchier
  const items = [chance(0.62 + 0.25 * u) && "posture", (chance(0.9) && !isToday) && "water", (i < 34 || chance(0.9)) && "food"].filter(Boolean);
  if (items.length) put(`look-${date}`, {kind: "look", date, items});
  const rec = [week[dow].run && (chance(0.85) || i > DAYS - 6) && "stretch", !week[dow].run && !week[dow].gym && chance(0.8) && "mobility"].filter(Boolean);
  if (rec.length) put(`rec-${date}`, {kind: "recovery", date, items: rec});

  // study and reading
  if (chance(0.8) || i > DAYS - 9) put(`st-es-${date}`, {kind: "study", date, subject: "es", minutes: pick([15, 15, 20, 25]), note: NOTES.es});
  if ([1, 4].includes(dow) || chance(0.15)) { const sub = pick(["fin", "psy"]); put(`st-${sub}-${date}`, {kind: "study", date, subject: sub, minutes: pick([25, 30, 40, 45]), note: NOTES[sub]}); }
  if (chance(0.3)) put(`st-fr-${date}`, {kind: "study", date, subject: "fr", minutes: 10, note: NOTES.fr, habit: "fr-daily"});
  if ([0, 2, 6].includes(dow)) put(`uni-${date}`, {kind: "uni", date, minutes: pick([45, 60, 75, 90]), module: pick(["Statistics", "Statistics", "Microeconomics", "Accounting"])});
  if (chance(0.55)) put(`le-${date}`, {kind: "learned", date, text: LEARNED[i % LEARNED.length]});
  if (dow === 6 && w % 5 !== 0) put(`rf-${date}`, {kind: "reflection", date, wins: "Explained index funds to a friend without notes.", next: "Keep easy runs easy and finish the next Spanish unit."});
  const b = BOOKS.find(x => date >= x[3] && (!x[4] || date <= x[4]));
  if (b !== book) { book = b; page = 0; }
  if (!isToday && (chance(0.8) || i > DAYS - 7)) { const from = page, last = b[4] ? b[2] : 214; page = Math.min(last, page + Math.round(between(7, 15))); if (page > from) put(`rd-${date}`, {kind: "reading", date, title: b[0], minutes: pick([20, 20, 25, 30]), pages: page - from, page, fromPage: from}); }

  // meals: the last 16 days in full, protein ticks for the whole season
  if (i > DAYS - 16) { let p = 0; MEALS.forEach(([slot, opts]) => { if (isToday && slot === "Dinner") return; const o = opts[chance(0.68) ? 0 : 1]; p += o[2]; put(`me-${date}-${slot}`, {kind: "meal", date, slot, name: o[0], kcal: o[1], p: o[2], c: o[3], f: o[4]}); }); if (p >= 150) put(`pr-${date}`, {kind: "protein", date, g: p, auto: true}); }
  else if (chance(0.72)) put(`pr-${date}`, {kind: "protein", date, g: Math.round(between(150, 178))});
}
put("fin-1", {kind: "finished", date: "2025-03-08", title: BOOKS[0][0], type: "Book", subject: "fin", takeaway: "Staying in the game matters more than being clever."});
put("fin-2", {kind: "finished", date: "2025-04-19", title: BOOKS[1][0], type: "Book", subject: "psy", takeaway: "Make the good habit the easy one."});
[["2025-02-02", 86, 98, 34], ["2025-03-02", 84.5, 98, 34.5], ["2025-04-06", 83, 98.5, 34.5], ["2025-05-04", 82, 99, 35]].forEach(([date, waist, chest, arm]) => put(`ph-${date}`, {kind: "physique", date, waist, chest, arm}));
["2025-02-15", "2025-03-22", "2025-04-26"].forEach(date => put(`hc-${date}`, {kind: "haircut", date}));

// ---------- lessons, books, ratings ----------
const TITLES = {
  es: ["Greetings and introductions", "Numbers, prices and paying", "Ordering food and coffee", "Directions and transport", "Talking about your day", "Past tense in small stories"],
  fin: ["Compound growth by hand", "Risk, return and diversification", "Reading a balance sheet", "Bonds and interest rates", "Index funds and fees", "Taxes on savings"],
  psy: ["How memory works", "Attention and its limits", "Heuristics and biases", "Motivation", "Habit loops", "Social influence"],
};
const lessons = [];
Object.entries(TITLES).forEach(([subject, ts]) => ts.forEach((title, i) => lessons.push({id: `${subject}-${i + 1}`, subject, week: Math.floor(i / 2) + 1, n: i + 1, title, minutes: subject === "es" ? 15 : 30, objective: `Explain ${title.toLowerCase()} in plain words.`, do: "Work through the material once, then again without notes.", exercise: "Write three examples of your own.", proof: "One sentence on what you can do now that you couldn't before."})));
lessons.filter(l => l.n <= 4).forEach(l => { const date = add("2025-04-02", l.n * 7); put(`ls-${l.id}`, {kind: "study", date, subject: l.subject, minutes: l.minutes, lesson: l.id, note: `lesson ${l.id}: ${l.title}`}); });

const readinglist = {kind: "readinglist", syncedAt: "2025-05-07T19:00:00.000Z", items: [
  ...BOOKS.map(b => ({title: b[0], author: b[1], type: "Book", status: b[4] ? "Finished" : "Reading", subject: b[1] === "Morgan Housel" ? "fin" : "psy", pagesRead: 0, totalPages: b[2], takeaway: "", finished: b[4], url: ""})),
  ...[["Influence", "Robert Cialdini", "soc"], ["Prisoners of Geography", "Tim Marshall", "news"], ["A Short History of Nearly Everything", "Bill Bryson", "sci"], ["Storyworthy", "Matthew Dicks", "talk"]].map(([title, author, subject]) => ({title, author, type: "Book", status: "Want", subject, pagesRead: 0, totalPages: 0, takeaway: "", finished: null, url: ""})),
]};
shared.readinglist = readinglist;
const rating = (area, names, scores, extra) => ({kind: "rating", area, date: "2025-05-01", overall: round(scores.reduce((a, b) => a + b, 0) / scores.length, 1), scores: names.map((name, i) => ({name, score: scores[i]})), ...extra});
shared["rating-gym"] = rating("gym", ["Strength for your bodyweight", "Running fitness", "Body composition", "Muscle balance", "Posture", "Consistency"], [5.8, 6.4, 6.6, 6, 6.2, 8.4], {prev: 5.9, headline: "Fitness is climbing on steady, unspectacular weeks.", strengths: ["Almost no missed sessions", "Easy runs are genuinely easy"], improvements: ["Pull-up strength", "Hip mobility before long runs"], history: [{date: "2025-03-01", overall: 5.3}, {date: "2025-04-01", overall: 5.9}, {date: "2025-05-01", overall: 6.6}], basis: "sample data"});

const zones = {heart_rate_zones: [{min: 0, max: 124}, {min: 125, max: 150}, {min: 151, max: 165}, {min: 166, max: 180}, {min: 181, max: null}], heart_rate_zone_source: "Custom"};

window.ASCEND_DEMO = {
  now: NOW, runs, streams, zones,
  notion: {readinglist, vocab: {total: 86, known: 61}},
  docs: {
    log, shared,
    config: {
      plan: {week, weeks, planKm: PLAN_KM, routines, seasonStart: START},
      mind: {focus: ["es", "fin", "psy"]},
      lessons: {quarter: "Q2", lessons, rules: {sideTracks: [], dailyHabit: {fr: {title: "Read one short article in French", minutes: 10, proof: "Three new words"}}}},
    },
    cache: {strava: {runs, syncedAt: "2025-05-08T18:35:00"}},
    fuel: {},
  },
};
})();
