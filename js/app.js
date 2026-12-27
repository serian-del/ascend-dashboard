(() => {
"use strict";
// ---------- constants ----------
const PLAN_START = "2025-02-03"; // Monday, plan week 1
let SEASON_START = "2025-01-28"; // XP counts from here (the days before week 1 are Week 0); config/plan.seasonStart can override
const RACE = "2025-12-06";
const RACE_KM = 42.195;
let PHASES = [
  {name:"Return to running", from:1, to:6},
  {name:"Aerobic base", from:7, to:16},
  {name:"Threshold & speed", from:17, to:24},
  {name:"Marathon general", from:25, to:32},
  {name:"Marathon specific", from:33, to:40},
  {name:"Taper", from:41, to:43},
  {name:"Race week", from:44, to:44},
];
const TRAVEL = [{from:"2025-03-28", to:"2025-04-06", where:"Training camp", tips:"Training as normal. Easy runs by heart rate (under about 150 bpm) and effort, not pace: the routes are hilly. First session in the camp gym: re-find your working weights."}];
let MILESTONES = [
  {d:"2025-02-13", t:"5 km TT"},
  {d:"2025-03-28", t:"Training camp (to Sun 6 Apr)", trip:true},
  {d:"2025-04-26", t:"5 km TT"},
  {d:"2025-07-19", t:"10 km race"},
  {d:"2025-09-06", t:"Half", big:true},
  {d:"2025-11-01", t:"Tune-up half"},
  {d:RACE, t:"Marathon"},
];
// Race day is one summit, not the end: weeks, levels and the ridge carry on. The next goal goes in db doc config/plan, no page change needed:
// milestones [{d:"YYYY-MM-DD", t:"Name", km, big:true}] and, from week 45 on, phases [{name, from, to}].
const BASE_MILESTONES = MILESTONES, BASE_PHASES = PHASES;
const afterRace = () => today() > RACE;
// Weekly schedule from the plan doc. Claude keeps db doc config/plan in sync with the plan; these are the fallback values.
let WEEK = [ // Mon..Sun
  {run:false, gym:"Upper A"},
  {run:true,  gym:null},
  {run:false, gym:"Lower"},
  {run:true,  gym:"Upper B"},
  {run:false, gym:null},
  {run:true,  gym:null},
  {run:false, gym:null},
];
let PLAN_KM = {0:8, 1:14, 2:16, 3:18, 4:16}; // fallback; later weeks come from config/plan
let PLAN_NOTE = "";
const cleanWeek = a => a.map(d => ({run:!!(d&&d.run), gym: d && typeof d.gym === "string" && d.gym ? d.gym.slice(0,40) : null, note: d && typeof d.note === "string" ? d.note.slice(0,80) : ""}));
let WEEK_OVERRIDES = {}; // week number -> 7-day template, for weeks that differ from the usual split (config/plan.weeks)
const weekPlan = n => WEEK_OVERRIDES[n] || WEEK;
let RUNS_PER_WEEK = 3, GYM_PER_WEEK = 3;
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], daysWhere = f => DAYS.filter((_, i) => f(WEEK[i])).join(", ");
let ROUTINES = {}; // session -> [{n, sets, reps:"8-12", kg|null, note}], from config/plan.routines
const repRange = r => { const m = String(r||"").match(/(\d+)\s*[-–]\s*(\d+)/); return m ? [+m[1], +m[2]] : (Number.isFinite(+r) && +r > 0 ? [+r, +r] : null); };
function applyPlan(c){
  if (!c) return;
  ROUTINES = {};
  if (c.routines && typeof c.routines === "object") Object.entries(c.routines).forEach(([k,a]) => { if (Array.isArray(a)) ROUTINES[String(k).slice(0,40)] = a.filter(x => x && x.n).slice(0,12).map(x => ({n:String(x.n).slice(0,60), sets:Math.max(1, Math.min(10, +x.sets||3)), reps:String(x.reps||"").slice(0,12), kg:Number.isFinite(+x.kg) && x.kg !== null && x.kg !== "" ? +x.kg : null, note:typeof x.note === "string" ? x.note.slice(0,80) : ""})); });
  if (Array.isArray(c.week) && c.week.length === 7) WEEK = c.week.map(d => ({run:!!d.run, gym: typeof d.gym === "string" && d.gym ? d.gym.slice(0,40) : null, note: typeof d.note === "string" ? d.note.slice(0,80) : ""}));
  if (c.planKm && typeof c.planKm === "object") { const k = {}; Object.entries(c.planKm).forEach(([w,v]) => { if (Number.isFinite(+v)) k[+w] = +v; }); PLAN_KM = k; }
  WEEK_OVERRIDES = {};
  if (c.weeks && typeof c.weeks === "object") Object.entries(c.weeks).forEach(([n,a]) => { if (Array.isArray(a) && a.length === 7) WEEK_OVERRIDES[+n] = cleanWeek(a); });
  if (typeof c.seasonStart === "string" && /^\d{4}-\d\d-\d\d$/.test(c.seasonStart)) SEASON_START = c.seasonStart;
  MILESTONES = BASE_MILESTONES.concat((Array.isArray(c.milestones) ? c.milestones : []).filter(x => x && /^\d{4}-\d\d-\d\d$/.test(x.d) && typeof x.t === "string" && x.t).slice(0,40).map(x => ({d:x.d, t:x.t.slice(0,40), ...(+x.km > 0 ? {km:Math.min(100, +x.km)} : {}), ...(x.big ? {big:true} : {}), ...(x.trip ? {trip:true} : {})}))).sort((a,b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  PHASES = BASE_PHASES.concat((Array.isArray(c.phases) ? c.phases : []).filter(p => p && typeof p.name === "string" && p.name && +p.from > 44 && +p.to >= +p.from).slice(0,20).map(p => ({name:p.name.slice(0,40), from:+p.from, to:+p.to})));
  PLAN_NOTE = typeof c.note === "string" ? c.note.slice(0,200) : "";
  RUNS_PER_WEEK = WEEK.filter(d => d.run).length;
  GYM_PER_WEEK = WEEK.filter(d => d.gym).length;
}
const dowIdx = s => (parse(s).getDay()+6)%7; // Mon=0
const GYM_NAMES = () => [...new Set(WEEK.map(d => d.gym).filter(Boolean))];
const HIST = {"5k": 1232, "10k": 2585}; // last season's PBs (historical)
const TARGETS = [{s:4*3600,l:"4:00"},{s:3.5*3600,l:"3:30"},{s:3*3600,l:"3:00"}];
const XP = {runBase:20, perKm:10, longBonus:50, gym:60, checkin:15, protein:0, test:150, fullWeek:100, weight:5, weightCap:3, physique:50, lookDaily:3, lookWeekly:10, haircut:20, photos:10, stretch:5, mobility:10, studyPerMin:1, studyCap:40, learned:5, finished:50, reflection:20, readCap:40, lessonWeek:25, lessonTest:100, rpe:3, uniPerMin:0.5, uniDayCap:60};
// Only habits still being built are tracked. Habits that are already automatic are not;
// XP already earned from those ticks is kept. A habit hit 30 days in a row retires automatically (see retireHabits).
const RETIRE_DAYS = 30;
let LOOK_RETIRED = {}; // id -> date it retired
const LOOK_ALL = [
  {id:"water", t:"2.5 L+ water", s:"Water"},
  {id:"food", t:"Fruit or veg every meal", s:"Fruit & veg"},
  {id:"posture", t:"Posture routine at home (6–8 min)", s:"Posture"},
];
let LOOK_DAILY = LOOK_ALL.slice(); // active habits (not retired)
const lookActiveOn = d => LOOK_ALL.filter(h => !LOOK_RETIRED[h.id] || d < LOOK_RETIRED[h.id]);
function retireHabits(looks){
  LOOK_RETIRED = {};
  LOOK_ALL.forEach(h => { const ds = Object.keys(looks).filter(d => d >= SEASON_START && looks[d].set.has(h.id)).sort(); let run = 0, prev = null;
    for (const d of ds) { run = prev && dayDiff(prev, d) === 1 ? run+1 : 1; prev = d; if (run >= RETIRE_DAYS) { LOOK_RETIRED[h.id] = addDays(d, 1); break; } } });
  LOOK_DAILY = LOOK_ALL.filter(h => !LOOK_RETIRED[h.id] || LOOK_RETIRED[h.id] > today());
}
const NO_XP_LOOK = new Set(["food"]); // food habits earn no XP
const LOOK_WEEKLY = [];
const TITLES = [[50,"Lifelong Runner"],[40,"Road Veteran"],[30,"Endurance Athlete"],[25,"Race Ready"],[20,"Marathoner"],[15,"Tempo Hunter"],[10,"Club Runner"],[5,"Base Builder"],[1,"Rookie"]];

// ---------- fuel ----------
// Targets live in db doc config/fuel (Claude keeps it in sync with the plan); these are the fallbacks.
let FUEL = {startKg:78, kcal:2400, p:150, c:290, f:70, fatMin:60, rateLo:0.2, rateHi:0.6, floor:2300, start:"2025-01-28", reviewDays:14, endBy:"2025-07-14", maint:"2,900–3,100", byType:{}, note:""};
function applyFuel(c){
  if (!c) return;
  const n = {...FUEL};
  ["startKg","kcal","p","c","f","fatMin","rateLo","rateHi","floor","reviewDays"].forEach(k => { if (Number.isFinite(+c[k]) && c[k] !== null && c[k] !== "") n[k] = +c[k]; });
  ["start","endBy"].forEach(k => { if (typeof c[k] === "string" && /^\d{4}-\d\d-\d\d$/.test(c[k])) n[k] = c[k]; });
  if (typeof c.maint === "string") n.maint = c.maint.slice(0,40);
  n.note = typeof c.note === "string" ? c.note.slice(0,300) : "";
  n.byType = {}; if (c.byType && typeof c.byType === "object") ["run","gym","rest"].forEach(t => { const o = c.byType[t]; if (o && typeof o === "object") { n.byType[t] = {}; ["kcal","p","c","f"].forEach(k => { if (Number.isFinite(+o[k])) n.byType[t][k] = +o[k]; }); } });
  FUEL = n;
}
const DAY_TYPE = {run:"Run day", gym:"Gym day", rest:"Rest day"};
function fuelTarget(d){
  const wp = weekPlan(weekOf(d))[dowIdx(d)] || {}, type = wp.run ? "run" : wp.gym ? "gym" : "rest", o = FUEL.byType[type] || {};
  return {type, kcal:o.kcal ?? FUEL.kcal, p:o.p ?? FUEL.p, c:o.c ?? FUEL.c, f:o.f ?? FUEL.f};
}
const SLOTS = ["Breakfast","Lunch","Dinner","Snack"];
const guessSlot = () => { const h = new Date().getHours(); return h < 11 ? "Breakfast" : h < 15 ? "Lunch" : h < 17 ? "Snack" : h < 21 ? "Dinner" : "Snack"; };
// Estimates from typical UK supermarket labels, rounded. Custom meals take your own numbers.
const FUEL_PRESETS = [
  {id:"oats", name:"Overnight oats", slot:"Breakfast", kcal:710, p:39, c:96, f:18, how:"80 g oats, 250 ml semi-skimmed milk, 150 g 0% Greek yoghurt, 1 tbsp peanut butter, 1 banana. Make 3 jars on Sunday."},
  {id:"eggs", name:"3 eggs on toast", slot:"Breakfast", kcal:410, p:27, c:34, f:17, how:"3 eggs (scrambled or boiled) on 2 slices of wholemeal toast. Add tomatoes or spinach."},
  {id:"wrap", name:"Chicken wraps ×2", slot:"Lunch", kcal:710, p:63, c:66, f:17, how:"2 large wraps, 150 g cooked chicken, 30 g light cheddar, salad."},
  {id:"tuna", name:"Tuna pasta", slot:"Lunch", kcal:570, p:39, c:82, f:7, how:"100 g dry pasta, 1 tin tuna, 80 g sweetcorn, 1 tbsp light mayo."},
  {id:"bowl", name:"Chicken rice bowl", slot:"Dinner", kcal:705, p:55, c:70, f:23, how:"200 g raw chicken breast cooked in 1 tbsp olive oil, 75 g dry rice, 150 g frozen veg, soy sauce. Batch-cook 4 on Sunday."},
  {id:"chilli", name:"Beef chilli + rice", slot:"Dinner", kcal:655, p:44, c:82, f:14, how:"150 g 5% beef mince, 120 g kidney beans, ½ tin chopped tomatoes, chilli powder, 75 g dry rice. Cook 4 portions at once."},
  {id:"jacket", name:"Jacket potato, tuna & beans", slot:"Dinner", kcal:500, p:40, c:76, f:2, how:"300 g potato (microwave 8–10 min), ½ tin baked beans, 1 tin tuna."},
  {id:"yog", name:"Yoghurt, berries, granola", slot:"Snack", kcal:275, p:23, c:34, f:4, how:"200 g 0% Greek yoghurt, 80 g frozen berries, 30 g granola."},
  {id:"shake", name:"Shake + banana", slot:"Snack", kcal:350, p:33, c:42, f:6, how:"30 g whey in 250 ml semi-skimmed milk, plus a banana. Handy straight after a run or lift."},
  {id:"fruit", name:"Fruit", slot:"Snack", kcal:105, p:1, c:27, f:0, how:"A banana, or 2 apples or satsumas."},
];
let userPresets = []; // db doc fuel/presets {items:[{id,name,slot,kcal,p,c,f}]}
const allPresets = () => userPresets.concat(FUEL_PRESETS);
const SHOP = [
  ["Protein", ["Chicken breast, 1.5 kg (frozen is cheapest)","5% beef mince, 500 g","Eggs, 15","Tuna in spring water, 4 tins","0% Greek yoghurt, 2 × 1 kg","Light cheddar, 1 block","Whey protein (optional; 1 kg lasts about 4 weeks)"]],
  ["Carbs", ["Porridge oats, 1 kg","Rice, 1 kg","Pasta, 500 g","Large wholemeal wraps, 2 packs","Wholemeal bread, 1 loaf","Potatoes, 2.5 kg"]],
  ["Fruit & veg", ["Bananas, 7 or more","Apples or satsumas, 1 bag","Frozen berries, 1 kg","Frozen mixed veg, 1 kg","Salad bag and tomatoes","Onions and peppers"]],
  ["Tins & basics", ["Kidney beans, 2 tins","Chopped tomatoes, 2 tins","Baked beans, 2 tins","Sweetcorn, 1 tin","Semi-skimmed milk, 2 × 4 pints","When they run out: olive oil, peanut butter, light mayo, soy sauce, chilli powder, granola"]],
];
let shopDoc = null; // db doc fuel/shop {week, items:[keys]}

// ---------- state ----------
let logs = [];          // {id, ...data}
let stravaRuns = [];    // {id,date,km,sec,name}
let stravaSyncedAt = null;
let db = null, mcp = null, perms = null, assets = null, userCap = null, uid = null;
// Health history, coach ratings, reading list and photos live in one shared collection, so every device sees the same data.
const MINE = "shared";
let photos = {}; // week -> {id, week, front:{id,date}, side, back}
// Photos can come from this account or be shared from another one the owner invited.
let photosOwn = {}, photosShared = {};
const mergePhotos = () => { photos = {...photosShared}; Object.keys(photosOwn).forEach(w => { photos[w] = photosOwn[w]; }); };
let tab = "checkin";

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const iso = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse = s => { const [y,m,d] = s.slice(0,10).split("-").map(Number); return new Date(y, m-1, d); };
const today = () => iso(new Date());
const dayDiff = (a,b) => Math.round((parse(b)-parse(a))/86400000);
const addDays = (s,n) => { const d = parse(s); d.setDate(d.getDate()+n); return iso(d); };
const weekOf = s => Math.floor(dayDiff(PLAN_START, s)/7)+1;
const inSeason = s => s >= SEASON_START;
function targets(n){ // what week n asks for, counting only days on/after SEASON_START
  const start = addDays(PLAN_START,(n-1)*7); let runs = 0, gym = 0, days = 0;
  for (let i=0;i<7;i++){ if (addDays(start,i) < SEASON_START) continue; days++; const wp = weekPlan(n); if (wp[i].run) runs++; if (wp[i].gym) gym++; }
  return {runs, gym, days};
}
const fmtT = sec => { sec = Math.round(sec); const h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60; return h ? h+":"+pad(m)+":"+pad(s) : m+":"+pad(s); };
const fmtSleep = h => { if (h == null || !Number.isFinite(+h)) return "–"; const t = Math.round(+h*60); return `${Math.floor(t/60)}h ${t%60}m`; };
const fmtSleepD = h => { const t = Math.round(Math.abs(+h)*60), sg = +h < 0 ? "-" : "+"; return t < 60 ? `${sg}${t}m` : `${sg}${Math.floor(t/60)}h ${t%60}m`; };
const fmtDate = s => parse(s).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short", ...(Math.abs(dayDiff(today(), s)) > 330 ? {year:"numeric"} : {})});
const riegel = (sec, km) => sec*Math.pow(RACE_KM/km, 1.06);
const xpForLevel = L => 70*L*(L-1);
const levelOf = xp => { let L = 1; while (L < 999 && xp >= xpForLevel(L+1)) L++; return L; };
const titleOf = L => TITLES.find(t => L >= t[0])[1];
function parseTime(str){
  const p = String(str).trim().split(":").map(Number);
  if (!p.length || p.some(x => !Number.isFinite(x) || x < 0)) return null;
  return p.length === 3 ? p[0]*3600+p[1]*60+p[2] : p.length === 2 ? p[0]*60+p[1] : null;
}

// ---------- derived model ----------
function model(){
  const runs = [
    ...stravaRuns.map(r => ({...r, src:"Strava"})),
    ...logs.filter(l => l.kind === "run").map(l => ({id:l.id, date:l.date, km:+l.km||0, sec:+l.sec||0, name:l.name||l.note||"Run", note:l.name ? l.note||"" : "", src:"Manual", kmEst:!!l.kmEstimated,
      man: +l.avgHr > 0 ? {hasHr:true, avgHr:+l.avgHr, maxHr:+l.maxHr||null, zoneSec:null, zones:null, splits:Array.isArray(l.splits) ? l.splits.filter(x => +x.km > 0 && +x.sec > 0) : []} : null})),
  ].sort((a,b) => a.date < b.date ? 1 : -1);
  const season = runs.filter(r => inSeason(r.date));
  const pre = runs.filter(r => !inSeason(r.date) && r.date >= "2025-01-01");
  const by = k => logs.filter(l => l.kind === k);
  const gym = by("gym").filter(l => inSeason(l.date));
  const checkins = by("checkin").filter(l => inSeason(l.date));
  const protein = by("protein").filter(l => inSeason(l.date));
  const meals = by("meal").filter(l => Number.isFinite(+l.kcal)).sort((a,b) => (a.date+(a.createdAt||"")) < (b.date+(b.createdAt||"")) ? -1 : 1);
  const tests = by("test").filter(l => inSeason(l.date)).sort((a,b) => a.date < b.date ? 1 : -1);
  const weights = by("weight").filter(l => Number.isFinite(+l.kg) && +l.kg > 0).sort((a,b) => a.date < b.date ? -1 : 1);
  const checks = by("physique").sort((a,b) => a.date < b.date ? -1 : 1);
  const looks = {}; by("look").forEach(l => { if (Array.isArray(l.items)) looks[l.date] = {id:l.id, set:new Set(l.items)}; });
  retireHabits(looks);
  const recs = {}; by("recovery").forEach(l => { if (Array.isArray(l.items)) recs[l.date] = {id:l.id, set:new Set(l.items)}; });
  const study = by("study").filter(x => Number.isFinite(+x.minutes) && +x.minutes > 0);
  const learned = by("learned"), finished = by("finished"), reflections = by("reflection");
  const reading = by("reading").filter(x => (+x.minutes||0) > 0 || (+x.pages||0) > 0);
  const uni = by("uni").filter(x => Number.isFinite(+x.minutes) && +x.minutes > 0);
  const haircuts = by("haircut").sort((a,b) => a.date < b.date ? 1 : -1);
  const rpeBy = {}; by("rpe").forEach(x => { if (x.runId && +x.rpe >= 1 && +x.rpe <= 10) rpeBy[String(x.runId)] = {id:x.id, rpe:+x.rpe, date:x.date}; });
  runs.forEach(r => { const q = rpeBy[r.id]; r.rpe = q ? q.rpe : null; r.min = r.sec ? r.sec/60 : null; r.srpe = q && r.sec ? Math.round(q.rpe*r.sec/60) : null; });

  // weeks
  const curWeek = Math.max(weekOf(SEASON_START), weekOf(today()));
  const weeks = {};
  const W = n => weeks[n] ||= {runs:0, km:0, gym:0, checkins:new Set(), protein:new Set(), long:0};
  season.forEach(r => { const w = W(weekOf(r.date)); w.runs++; w.km += r.km; w.long = Math.max(w.long, r.km); });
  gym.forEach(g => W(weekOf(g.date)).gym++);
  checkins.forEach(c => W(weekOf(c.date)).checkins.add(c.date));
  protein.forEach(p => W(weekOf(p.date)).protein.add(p.date));
  const fullWeek = n => { const w = weeks[n], t = targets(n); return !!w && w.runs >= t.runs && w.gym >= t.gym; };

  // XP
  const items = [];
  season.forEach(r => items.push({date:r.date, kind:"run", label:`${r.km.toFixed(2)} km run${r.sec?` · ${fmtT(r.sec)}`:""} · ${r.src}`, xp: XP.runBase + Math.round(r.km*XP.perKm) + (r.km >= 15 ? XP.longBonus : 0), id:r.id, manual:r.src==="Manual"}));
  gym.forEach(g => items.push({date:g.date, kind:"gym", label:`${g.session||"Gym"}${Array.isArray(g.exercises) && g.exercises.length ? ` · ${g.exercises.length} exercises` : ""}${g.note?` · ${g.note}`:""}`, xp:XP.gym, id:g.id, manual:true}));
  checkins.forEach(c => items.push({date:c.date, kind:"check-in", label:`Sleep ${fmtSleep(c.sleep)}${c.sleepScore != null && c.sleepScore !== "" ? ` (score ${c.sleepScore})` : ""} · energy ${c.energy??"–"}/5 · soreness ${c.soreness??"–"}/5${c.hrv ? ` · HRV ${c.hrv}` : ""}${c.rhr ? ` · RHR ${c.rhr}` : ""}${c.pain==="Y"?" · pain reported":""}`, xp:XP.checkin, id:c.id, manual:true}));
  protein.forEach(p => items.push({date:p.date, kind:"protein", label:`Protein target hit${p.g?` · ${p.g} g`:""}`, xp:0, id:p.id, manual:true}));
  meals.forEach(x => items.push({date:x.date, kind:"meal", label:`${x.slot ? x.slot+": " : ""}${x.name||"Meal"} · ${Math.round(+x.kcal)} kcal · ${Math.round(+x.p||0)} g protein`, xp:0, id:x.id, manual:true}));
  { const perWeek = {};
    weights.forEach(x => { const n = weekOf(x.date); perWeek[n] = (perWeek[n]||0)+1;
      items.push({date:x.date, kind:"weigh-in", label:`${(+x.kg).toFixed(1)} kg`, xp: inSeason(x.date) && perWeek[n] <= XP.weightCap ? XP.weight : 0, id:x.id, manual:true}); }); }
  { const months = new Set();
    checks.forEach(c => { const mo = c.date.slice(0,7), first = !months.has(mo); months.add(mo);
      const parts = [c.waist && `waist ${c.waist}`, c.chest && `chest ${c.chest}`, c.arm && `arm ${c.arm}`].filter(Boolean);
      items.push({date:c.date, kind:"physique", label:(parts.length ? parts.join(" · ")+" cm" : "No measurements")+(c.photos==="Y"?" · body photos":""), xp: inSeason(c.date) && first ? XP.physique : 0, id:c.id, manual:true}); }); }
  { const weeklyDone = {};
    Object.keys(looks).sort().forEach(d => { const L = looks[d]; let xp = 0;
      const act = lookActiveOn(d), dn = act.filter(i => L.set.has(i.id)).length; xp += [...L.set].filter(id => LOOK_ALL.some(h => h.id === id) && !NO_XP_LOOK.has(id)).length*XP.lookDaily;
      if (!inSeason(d)) xp = 0;
      if (L.set.size) items.push({date:d, kind:"habits", label:`${dn}/${act.length} daily habits`, xp, id:L.id, manual:true}); }); }
  Object.values(photos).forEach(ph => { const have = POSES.filter(p => ph[p.id]); if (have.length) { const d = have.map(p => ph[p.id].date).sort().pop(); items.push({date:d, kind:"photos", label:`Week ${ph.week} body photos · ${have.map(p => p.t.toLowerCase()).join(", ")}`, xp: have.length === POSES.length && inSeason(d) ? XP.photos : 0}); } });
  Object.keys(recs).sort().forEach(d => { const R = recs[d]; if (!R.set.size) return;
    const xp = inSeason(d) ? (R.set.has("stretch") ? XP.stretch : 0) + (R.set.has("mobility") ? XP.mobility : 0) : 0;
    items.push({date:d, kind:"recovery", label:[R.set.has("stretch") && "Post-run stretch", R.set.has("mobility") && "Foam roll + mobility"].filter(Boolean).join(" · "), xp, id:R.id, manual:true}); });
  Object.entries(rpeBy).forEach(([rid, q]) => { const r = runs.find(x => x.id === rid); if (r) items.push({date:r.date, kind:"effort", label:`Run effort ${q.rpe}/10${r.srpe ? " · load "+r.srpe : ""}`, xp: inSeason(r.date) ? XP.rpe : 0, id:q.id, manual:true}); });
  by("vo2").forEach(x => items.push({date:x.date, kind:"VO2 max", label:`${(+x.vo2).toFixed(1)} ml/kg/min`, xp:0, id:x.id, manual:true}));
  haircuts.forEach(h => items.push({date:h.date, kind:"haircut", label:"Haircut", xp: inSeason(h.date) ? XP.haircut : 0, id:h.id, manual:true}));
  const LS = lessonsDoc && Array.isArray(lessonsDoc.lessons) ? lessonsDoc.lessons : [];
  const testIds = new Set(); { const last = {}; LS.filter(l => l.week === 12 || l.test).forEach(l => { if (l.test) testIds.add(l.id); else { const k = l.subject; if (!last[k] || l.n > last[k].n) last[k] = l; } }); Object.values(last).forEach(l => testIds.add(l.id)); }
  study.forEach(x => { const isTest = x.lesson && testIds.has(x.lesson);
    items.push({date:x.date, kind: isTest ? "test lesson" : "study", label:`${(SUBJ[x.subject]||{n:x.subject||"Study"}).n} · ${+x.minutes} min${x.note ? " · "+x.note : ""}`, xp: !inSeason(x.date) ? 0 : isTest ? XP.lessonTest : Math.min(XP.studyCap, Math.round(+x.minutes*XP.studyPerMin)), id:x.id, manual:true}); });
  { const doneAt = {}; study.forEach(x => { if (x.lesson && (!doneAt[x.lesson] || x.date < doneAt[x.lesson])) doneAt[x.lesson] = x.date; });
    const groups = {}; LS.forEach(l => { (groups[l.subject+"|"+l.week] ||= []).push(l); });
    Object.entries(groups).forEach(([k, ls]) => { if (ls.every(l => doneAt[l.id])) { const [sub, wk] = k.split("|"), d = ls.map(l => doneAt[l.id]).sort().pop();
      items.push({date:d, kind:"bonus", label:`${(SUBJ[sub]||{n:sub}).n}: all week ${wk} lessons done`, xp: inSeason(d) ? XP.lessonWeek : 0}); } }); }
  { const seen = new Set(); learned.slice().sort((a,b) => a.date < b.date ? -1 : 1).forEach(x => { const first = !seen.has(x.date); seen.add(x.date); items.push({date:x.date, kind:"learned", label:x.text||"", xp: inSeason(x.date) && first ? XP.learned : 0, id:x.id, manual:true}); }); }
  reading.forEach(x => items.push({date:x.date, kind:"reading", label:`${x.title || "Reading"}${+x.minutes ? " · "+(+x.minutes)+" min" : ""}${+x.pages ? " · "+(+x.pages)+" pages" : ""}`, xp: inSeason(x.date) ? Math.min(XP.readCap, Math.round((+x.minutes||0)*XP.studyPerMin) || Math.round((+x.pages||0)*2)) : 0, id:x.id, manual:true}));
  { const used = {}; uni.slice().sort((a,b) => (a.date+(a.createdAt||"")) < (b.date+(b.createdAt||"")) ? -1 : 1).forEach(x => { const u = used[x.date] || 0, g = inSeason(x.date) ? Math.max(0, Math.min(XP.uniDayCap - u, Math.round(+x.minutes*XP.uniPerMin))) : 0; used[x.date] = u + g;
    items.push({date:x.date, kind:"uni", label:`Uni${x.module ? " · "+x.module : ""} · ${+x.minutes} min`, xp:g, id:x.id, manual:true}); }); }
  finished.forEach(x => items.push({date:x.date, kind:"finished", label:`${x.title||""}${x.type ? " · "+x.type : ""}`, xp: inSeason(x.date) ? XP.finished : 0, id:x.id, manual:true}));
  { const seen = new Set(); reflections.slice().sort((a,b) => a.date < b.date ? -1 : 1).forEach(x => { const k = weekOf(x.date), first = !seen.has(k); seen.add(k); items.push({date:x.date, kind:"reflection", label:"Weekly reflection", xp: inSeason(x.date) && first ? XP.reflection : 0, id:x.id, manual:true}); }); }
  tests.forEach(t => items.push({date:t.date, kind:"test", label:`${t.name||"Test"} · ${t.km} km in ${fmtT(t.sec)}`, xp:XP.test, id:t.id, manual:true}));
  Object.keys(weeks).forEach(n => { if (fullWeek(+n)) items.push({date:addDays(PLAN_START,(n-1)*7+6), kind:"bonus", label:`Full week ${n}`, xp:XP.fullWeek}); });
  const xp = items.reduce((s,i) => s+i.xp, 0);

  // streaks
  const ciDates = new Set(checkins.map(c => c.date));
  let ciStreak = 0; { let d = ciDates.has(today()) ? today() : addDays(today(),-1); while (ciDates.has(d)) { ciStreak++; d = addDays(d,-1); } }
  let bestCi = 0; { const s = [...ciDates].sort(); let run = 0, prev = null; s.forEach(d => { run = prev && dayDiff(prev,d) === 1 ? run+1 : 1; bestCi = Math.max(bestCi, run); prev = d; }); }
  let wkStreak = 0; { let n = fullWeek(curWeek) ? curWeek : curWeek-1; while (n >= weekOf(SEASON_START) && fullWeek(n)) { wkStreak++; n--; } }
  const fullWeeks = Object.keys(weeks).filter(n => fullWeek(+n)).length;
  let protRun = 0, bestProt = 0; { const s = [...new Set(protein.map(p => p.date))].sort(); let prev = null; s.forEach(d => { protRun = prev && dayDiff(prev,d) === 1 ? protRun+1 : 1; bestProt = Math.max(bestProt, protRun); prev = d; }); }

  const seasonKm = season.reduce((s,r) => s+r.km, 0);
  const longest = season.reduce((m,r) => Math.max(m,r.km), 0);
  const bestWeekKm = Object.values(weeks).reduce((m,w) => Math.max(m,w.km), 0);
  const latestTest = tests[0] || null;
  const pred = latestTest ? riegel(latestTest.sec, latestTest.km) : null;
  const best5 = tests.filter(t => Math.abs(t.km-5) < 0.05).reduce((m,t) => Math.min(m,t.sec), Infinity);
  const best10 = tests.filter(t => Math.abs(t.km-10) < 0.05).reduce((m,t) => Math.min(m,t.sec), Infinity);

  const lifts = liftHistory(gym);
  const bwTrend = weightTrend(weights);
  return {meals, lifts, bwTrend, runs, season, pre, gym, checkins, protein, tests, weights, checks, looks, recs, study, learned, finished, reflections, reading, uni, haircuts, weeks, curWeek, items, xp, ciStreak, bestCi, wkStreak, fullWeeks, bestProt, seasonKm, longest, bestWeekKm, latestTest, pred, best5, best10, ciDates};
}

function lookRun(m, ids){ // best run of consecutive days with all of these habits (all daily habits when null)
  const need = ids || LOOK_DAILY.map(i => i.id);
  const ok = d => { const L = m.looks[d]; return !!L && need.every(i => L.set.has(i)); };
  const ds = Object.keys(m.looks).filter(ok).sort(); let best = 0, run = 0, prev = null;
  ds.forEach(d => { run = prev && dayDiff(prev,d) === 1 ? run+1 : 1; best = Math.max(best, run); prev = d; });
  return best;
}

// ---------- render ----------
function render(){
  const m = model();
  const L = levelOf(m.xp), cur = xpForLevel(L), nxt = xpForLevel(L+1);
  $("lvlNum").textContent = L;
  $("lvlTitle").textContent = titleOf(L);
  const pct = Math.round((m.xp-cur)/(nxt-cur)*100);
  $("xpBar").style.width = pct+"%";
  $("xpBarWrap").setAttribute("aria-valuenow", pct);
  $("xpNow").textContent = m.xp.toLocaleString("en-GB")+" XP";
  $("xpNext").textContent = (nxt-m.xp).toLocaleString("en-GB")+" XP to level "+(L+1);
  const daysToStart = dayDiff(today(), SEASON_START);
  $("heroSub").textContent = daysToStart > 0
    ? `Season starts ${fmtDate(SEASON_START)} (in ${daysToStart} day${daysToStart===1?"":"s"}). Pre-season: ${m.pre.length} runs, ${m.pre.reduce((s,r)=>s+r.km,0).toFixed(1)} km since Jan 2025.`
    : `${weekLine(m)} · ${phaseNow(m).name}`;
  { const g = goalCount(); $("sDays").textContent = g.v; $("sDaysL").textContent = g.l; INFO_MAP[g.l] = "days"; }
  $("sKm").textContent = m.seasonKm.toFixed(1);
  $("sSessions").textContent = m.season.length + m.gym.length;
  const badges = badgesFor(m);
  const got = badges.filter(b => b.v >= 1).length;
  $("sBadges").textContent = got+"/"+badges.length;
  $("badgeCount").textContent = got+" of "+badges.length+" unlocked";

  renderRidge(m); renderRoad(m); renderQuests(m); renderGauge(m); renderStreaks(m); renderChart(m); renderBadges(badges); renderFeed(m); renderBody(m); renderPhysique(m); renderLooks(m);
  renderToday(m); renderTiles(m); renderLong(m); renderPace(m); renderTargets(m); renderBench(m); renderMilestones(); renderRunTable(m); renderLoad(m); renderLatest(m); renderRunDay(m); renderGym(m); renderRecovery(m); renderRating("gym");
  renderOverall(m, renderTrends(m)); renderFuel(m); renderMind(m); renderLessons(m); renderReading(m); renderUni(m);
  markInfo(); drawn = true;
  return m;
}
const phaseOf = w => w < 1 ? {name:"Head start"} : (PHASES.find(p => w >= p.from && w <= p.to) || (w > 44 ? {name:"After the race"} : PHASES[0]));
const phaseNow = m => afterRace() && m.curWeek <= 44 ? {name:"After the race"} : phaseOf(m.curWeek); // the last days of race week count as after
const weekLine = m => afterRace() ? `Week ${m.curWeek}` : `Plan week ${m.curWeek} of 44`;
// The headline count: days to race day, then days to the next race once there is one, otherwise days since race day.
function goalCount(){
  const t = today(), n = afterRace() ? MILESTONES.find(x => !x.trip && x.d >= t) : {d:RACE, t:"race day"};
  if (!n) { const k = dayDiff(RACE, t); return {v:String(k), l:`day${k === 1 ? "" : "s"} since race day`}; }
  const k = dayDiff(t, n.d); return k === 0 ? {v:"Today", l:n.t} : {v:String(k), l:`day${k === 1 ? "" : "s"} to ${n.t}`};
}

// The hero picture: the season as a mountain ridge. Every race and test is a peak, taller for longer races; the lit line is the part already climbed.
// Up to race day it shows the whole season, with open ground past the race. After it, the picture moves along with today, and each week's kilometres shape the ground.
function renderRidge(m){
  const el = $("ridge"), W = el.clientWidth; if (!W) return;
  const wide = W >= 760, H = wide ? 430 : 290, base = H, t = today(), past = afterRace(), xa = wide ? Math.max(40, (W-1180)/2) : 18, xb = W*(wide ? (past ? 0.82 : 0.86) : 0.74);
  const ramp = (x, a, w) => Math.max(0, Math.min(1, (x-a)/w)); // on wide screens older peaks sink as they pass behind the title and level
  const plan = MILESTONES.filter(x => !x.trip), last = plan[plan.length-1].d, start = past && dayDiff(PLAN_START, addDays(t, -240)) > 0 ? addDays(t, -240) : PLAN_START, end = past ? (last > t ? last : t) : RACE;
  const X = d => xa + dayDiff(start, d)/dayDiff(start, end)*(xb-xa);
  const km = t => /marathon/i.test(t) ? 42.2 : /half/i.test(t) ? 21.1 : /10 km/.test(t) ? 10 : 5;
  const top = wide ? H-64 : H-58, peaks = plan.map(x => { const k = x.km || km(x.t); return {...x, k, x:X(x.d), h:top*(0.2 + 0.8*Math.pow(k/42.2, 0.8)), w:(wide ? 0.09 : 0.12)*W*(0.8 + k/22)}; }).map(p => past && wide ? {...p, h:Math.min(p.h, top*(0.4 + 0.32*ramp(p.x, 440, 90) + 0.28*ramp(p.x, 700, 170)))} : p).filter(p => p.x > -p.w && p.x < W + p.w);
  // past weeks lift the ground by their kilometres; from this week on it stays at the recent average
  const kmOf = n => (m.weeks[n]||{}).km || 0, recent = [1,2,3,4].map(i => m.curWeek-i).filter(n => n > 44), avg = recent.length ? recent.reduce((a,n) => a + kmOf(n), 0)/recent.length : 0;
  let maxKm = 20; for (let n = Math.max(45, m.curWeek-34); n <= m.curWeek; n++) maxKm = Math.max(maxKm, kmOf(n));
  const wkH = x => { if (!past) return 0; const f = (dayDiff(PLAN_START, start) + (x-xa)/(xb-xa)*dayDiff(start, end))/7 + 0.5, i = Math.floor(f), u = f - i, v = n => n <= 44 ? 0 : n >= m.curWeek ? Math.max(avg, n === m.curWeek ? kmOf(n) : 0)/maxKm : kmOf(n)/maxKm; return 0.34*top*(v(i)*(1-u) + v(i+1)*u); };
  const noise = seed => { const g = i => { const v = Math.sin(i*127.1 + seed*311.7)*43758.5453; return v - Math.floor(v); }; return (x, step) => { const p = x/step, i = Math.floor(p), f = p - i; return g(i)*(1-f) + g(i+1)*f - 0.5; }; };
  const n1 = noise(3), hAt = x => { let h = 0.12*top + (past ? 0.26 : 0.12)*top*x/W + wkH(x)*Math.min(1, ...peaks.map(p => Math.abs(x-p.x)/(p.w*1.3))); peaks.forEach(p => { const u = Math.abs(x-p.x)/p.w; if (u < 1) h = Math.max(h, p.h*(1 - Math.pow(u, 0.82)*0.78) ); else h = Math.max(h, p.h*0.22*Math.max(0, 2-u)); }); const near = Math.min(1, ...peaks.map(p => Math.abs(x-p.x)/22)); return h + near*(n1(x, 46)*26 + n1(x+900, 15)*11 + n1(x+300, 6)*4)*(wide ? 1 : 0.6); };
  const xs = []; for (let x = 0; x <= W; x += 3) xs.push(x); peaks.forEach(p => { if (p.x >= 0 && p.x <= W) xs.push(p.x); }); const tx = X(t < PLAN_START ? PLAN_START : t); xs.push(tx); xs.push(W); xs.sort((a,b) => a-b);
  const P = xs.map(x => [x, base - hAt(x)]), str = a => a.map(p => p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" L");
  const far = (seed, lift, amp) => { const n = noise(seed), a = []; for (let x = 0; x <= W; x += 5) a.push([x, base - top*(lift + 0.2*x/W) - (n(x, 150)*amp + n(x+500, 48)*amp*0.4 + n(x+90, 14)*amp*0.1)]); return `M0 ${H} L${str(a)} L${W} ${H} Z`; };
  // light comes from the right: each peak's right face catches it, down to a broken spine
  const faces = peaks.map((p,i) => { const right = P.filter(q => q[0] >= p.x && q[0] <= p.x + p.w*0.62), n = noise(20+i), spine = [], y0 = base - p.h; for (let k = 7; k >= 1; k--) spine.push([p.x + (n(k*10, 7)*0.34 + 0.05*k)*p.w*0.34, y0 + (base-y0)*0.8*k/7]); const e = right[right.length-1], foot = []; if (e) for (let k = 1; k < 9; k++) { const u = k/9, sx = spine[0][0], sy = spine[0][1]; foot.push([e[0] + (sx-e[0])*u + n(k*10+300, 7)*p.w*0.12, e[1] + (sy-e[1])*u + n(k*10+600, 7)*p.h*0.26]); }
    return right.length > 2 ? `<path d="M${str(right)} L${str(foot)} L${str(spine)} Z" fill="url(#rFace)" opacity="${(0.45 + 0.55*p.k/42.2).toFixed(2)}"/>` : ""; }).join("");
  const at = x => base - hAt(x), lab = (x, y, a, b, end, hot) => `<text x="${x}" y="${y}" text-anchor="${end}"><tspan class="n"${hot ? ` style="fill:var(--tram)"` : ""}>${esc(a)}</tspan>${b ? `<tspan class="s" x="${x}" dy="17">${esc(b)}</tspan>` : ""}</text>`;
  const days = d => { const n = dayDiff(t, d); return n > 0 ? `${n} day${n === 1 ? "" : "s"}` : n === 0 ? "today" : "done"; };
  let labels = "";
  peaks.forEach(p => { if (p.x < 24 || p.x > W-24) return; const big = p.d === RACE || !!p.big; if (!big && (!wide || p.d < t)) return; if (!big && W < 1000 && p.k === 5) return; const y = at(p.x);
    labels += big ? lab(p.x < 60 ? 18 : p.x, y-33, p.t, days(p.d), p.x < 60 ? "start" : "middle", false) : `<text x="${p.x}" y="${y-12}" text-anchor="${peaks.some(q => q.x > p.x && q.x-p.x < 150 && q.h > p.h) ? "end" : "middle"}" class="s">${esc(p.t)}</text>`; }); // a label beside a taller peak ends at its own, clear of the slope
  // You: above the marker, or beside it when a labelled peak is close enough for the words to touch
  const ty = at(tx), beside = peaks.find(p => (p.d === RACE || p.big) && tx > 80 && Math.abs(p.x-tx) < (wide ? 96 : 70) && Math.abs(at(p.x)-ty) < 80), wk = `week ${m.curWeek}`;
  const you = beside && beside.d === t ? "" : beside ? lab(tx + (tx > beside.x ? 18 : -18), ty - 8, "You", wk, tx > beside.x ? "start" : "end", true)
    : lab(Math.max(tx, wide ? tx : 18), Math.min(ty, ...P.filter(q => Math.abs(q[0]-tx) < 34).map(q => q[1])) - 34, "You", wk, tx < 60 ? "start" : "middle", true);
  const done = P.filter(q => q[0] <= tx);
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your running as a mountain ridge. You are in week ${m.curWeek}. ${esc(plan.filter(x => x.d >= t).slice(0, 3).map(x => `${x.t}: ${days(x.d)}`).join(", ") || "Race day is behind you and the ridge carries on")}."><defs>
    <radialGradient id="rSky" gradientUnits="userSpaceOnUse" cx="${W*0.93}" cy="${H*0.78}" r="${Math.max(W*0.62, 330)}"><stop offset="0" stop-color="#8d9baa" stop-opacity=".62"/><stop offset=".3" stop-color="#4b5661" stop-opacity=".42"/><stop offset=".65" stop-color="#272b30" stop-opacity=".28"/><stop offset="1" stop-color="#0c0c0d" stop-opacity="0"/></radialGradient>
    <linearGradient id="rFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0c0d"/><stop offset=".3" stop-color="#0c0c0d" stop-opacity="0"/></linearGradient>
    <linearGradient id="rFar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#19191b"/><stop offset="1" stop-color="#3a424a"/></linearGradient>
    <linearGradient id="rMid" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#151517"/><stop offset="1" stop-color="#262b30"/></linearGradient>
    <linearGradient id="rRock" gradientUnits="userSpaceOnUse" x1="0" y1="${H-top}" x2="0" y2="${H}"><stop offset="0" stop-color="#272b30"/><stop offset=".55" stop-color="#171618"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>
    <linearGradient id="rFace" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f7fb"/><stop offset=".34" stop-color="#93a2b1" stop-opacity=".7"/><stop offset=".75" stop-color="#424c56" stop-opacity=".22"/><stop offset="1" stop-color="#2e353c" stop-opacity="0"/></linearGradient>
    <linearGradient id="rBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0c0d" stop-opacity="0"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#rSky)"/><rect width="${W}" height="${H}" fill="url(#rFade)"/>
    <path d="${far(11, 0.34, 90)}" fill="url(#rFar)" opacity=".6"/><path d="${far(5, 0.2, 80)}" fill="url(#rMid)" opacity=".9"/>
    <path d="M0 ${H} L${str(P)} L${W} ${H} Z" fill="url(#rRock)"/>${faces}
    <rect y="${H-70}" width="${W}" height="70" fill="url(#rBase)"/>
    <path d="M${str(P)}" fill="none" stroke="#efebe4" stroke-opacity=".2"/>${done.length > 1 ? `<path d="M${str(done)}" fill="none" stroke="var(--tram)" stroke-width="2" stroke-linejoin="round"/>` : ""}
    <circle cx="${tx}" cy="${ty}" r="11" fill="var(--tram)" opacity=".22"/><circle cx="${tx}" cy="${ty}" r="4.5" fill="var(--tram)"/>
    ${you}${labels}</svg>`;
}
function renderRoad(m){
  // Up to race day: the whole build plus open road after it. After race day: about the last 300 days and a little ahead.
  const t = today(), past = afterRace(), last = MILESTONES[MILESTONES.length-1].d, W = 1000, H = 134, x0 = 20, x1 = W-20;
  const from = past && dayDiff(PLAN_START, addDays(t, -300)) > 0 ? addDays(t, -300) : PLAN_START, to = past ? addDays(last > t ? last : t, 42) : addDays(PLAN_START, 48*7), total = dayDiff(from, to);
  const X = s => x0 + Math.max(0, Math.min(1, dayDiff(from, s)/total))*(x1-x0);
  $("roadTitle").textContent = past ? (last > t ? `The road to ${MILESTONES.find(x => !x.trip && x.d >= t)?.t || "what's next"}` : "The road so far") : "The road to race day";
  const shades = ["var(--cobalt-soft)","color-mix(in srgb,var(--cobalt) 30%,var(--cobalt-soft))","color-mix(in srgb,var(--cobalt) 50%,var(--cobalt-soft))","color-mix(in srgb,var(--cobalt) 70%,var(--cobalt-soft))","var(--cobalt)","color-mix(in srgb,var(--tram) 60%,var(--cobalt))","var(--tram)"];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${past ? "Timeline of your running, past race day and on" : "Season timeline from plan week 1 to race day, and on"}">`;
  const own = PHASES.length > 7, block = (a, b, name, fill, extra) => { if (b-a < 3) return; s += `<rect x="${a}" y="58" width="${Math.max(2,b-a-2)}" height="22" rx="4" fill="${fill}"${extra||""}/>`; if (name && b-a > 70) s += `<text x="${a+4}" y="98" class="lab">${esc(name)}</text>`; };
  PHASES.forEach((p,i) => block(X(addDays(PLAN_START,(p.from-1)*7)), X(addDays(PLAN_START,p.to*7)), i < 5 || i > 6 ? p.name : "", shades[i] || shades[1 + i%4]));
  if (!own) { const a = X(addDays(PLAN_START, 44*7)); if (past) { const n = Math.max(a, X(t)); block(a, n, "After the race", shades[3]); block(n, x1, "", "var(--cobalt-soft)"); } else block(a, x1, "Running on", "var(--cobalt-soft)"); }
  let lastX = -1e9, up = false;
  MILESTONES.filter(ms => !ms.trip && ms.d >= from).forEach(ms => {
    const x = X(ms.d); up = x - lastX < 110 ? !up : false; lastX = x;
    s += `<line x1="${x}" x2="${x}" y1="40" y2="58" stroke="var(--muted)" stroke-width="1"/><circle cx="${x}" cy="38" r="${ms.d === RACE || ms.big ? 7 : 4}" fill="${ms.d === RACE || ms.big ? "var(--tram)" : "var(--panel)"}" stroke="var(--ink)" stroke-width="1.5"/>`;
    const isRace = ms.d === RACE;
    s += `<text x="${x}" y="${up ? 12 : 26}" class="lab" text-anchor="${x < 80 ? "start" : "middle"}"${isRace ? ` style="font-weight:700;fill:var(--ink)"` : ""}>${isRace ? "Race 6 Dec" : esc(ms.t)}</text>`;
  });
  const tx = X(t < PLAN_START ? PLAN_START : t);
  s += `<circle cx="${tx}" cy="69" r="6" fill="var(--tram)" stroke="var(--bg)" stroke-width="3"/>`;
  const pctDone = Math.max(0, Math.min(100, dayDiff(PLAN_START, t)/dayDiff(PLAN_START, RACE)*100));
  s += `<text x="${tx < 120 ? Math.max(tx-10, 4) : Math.min(tx, W-110)}" y="124" text-anchor="${tx < 120 ? "start" : "middle"}" style="font-size:12px;font-weight:700">${t < SEASON_START ? "You · pre-season" : t < PLAN_START ? "You · Week 0 head start" : past ? "You · week "+m.curWeek : t === RACE ? "You · race day" : "You · "+pctDone.toFixed(0)+"% of the way to race day"}</text>`;
  s += `</svg>`;
  $("road").innerHTML = s;
  $("phaseChip").textContent = t < SEASON_START ? "Pre-season" : `Week ${m.curWeek} · ${phaseNow(m).name}`;
}

function renderQuests(m){
  const w = m.curWeek, start = addDays(PLAN_START,(w-1)*7), end = addDays(start,6);
  const wk = m.weeks[w] || {runs:0,km:0,gym:0,checkins:new Set(),protein:new Set()};
  const pre = today() < SEASON_START, tg = targets(w);
  $("questTitle").textContent = pre ? `Week ${w} quests (preview)` : w === 0 ? "Week 0 quests · head start" : `Week ${w} quests`;
  $("questDates").textContent = fmtDate(start < SEASON_START ? SEASON_START : start)+" – "+fmtDate(end);
  const planKm = PLAN_KM[w];
  const qs = [
    {q:`Run ${tg.runs} times`, v:wk.runs, g:tg.runs, unit:"runs", a:`<button type="button" class="mini" data-go="sync">Sync Strava</button>`},
    planKm ? {q:`Hit ${planKm} km (don't overshoot)`, v:+wk.km.toFixed(1), g:planKm, unit:"km"} : {q:"Weekly km", v:+wk.km.toFixed(1), g:null, unit:"km"},
    {q:`${tg.gym} gym sessions`, v:wk.gym, g:tg.gym, unit:"sessions", a:`<button type="button" class="mini" data-log="gym">+ Log</button>`},
    {q:"Check in every morning", v:wk.checkins.size, g:tg.days, unit:"days", a:m.checkins.some(c => c.date === today()) ? "" : `<button type="button" class="mini" data-log="checkin">+ Check in</button>`},
    {q:`Protein target (${fuelTarget(today()).p} g)`, v:wk.protein.size, g:tg.days, unit:"days", a:m.protein.some(c => c.date === today()) ? "" : `<button type="button" class="mini" data-log="meal">+ Log a meal</button>`},
    {q:`Posture routine ${POSTURE_PER_WEEK}×`, v:(() => { let n = 0; for (let i=0;i<7;i++){ const d = addDays(start,i); if (m.looks[d] && m.looks[d].set.has("posture")) n++; } return n; })(), g:Math.min(POSTURE_PER_WEEK, tg.days), unit:"days", a:m.looks[today()] && m.looks[today()].set.has("posture") ? "" : `<button type="button" class="mini" data-look="posture">✓ Done today</button>`},
    ...(() => { const rw = recWeek(m, w); return [{q:"Stretch after every run", v:rw.sv, g:rw.sg, unit:"runs", a:recToggle("stretch","Stretched today",!!(m.recs[today()] && m.recs[today()].set.has("stretch")),XP.stretch)}, {q:"Foam roll + mobility on rest days", v:rw.mv, g:rw.mg, unit:"days", a:recToggle("mobility","Mobility today",!!(m.recs[today()] && m.recs[today()].set.has("mobility")),XP.mobility)}].filter(q => q.g); })(),
    {q:"Learn something 5 days", v:(() => { const d = new Set(m.study.concat(m.learned).filter(x => weekOf(x.date) === w).map(x => x.date)); return d.size; })(), g:Math.min(5, tg.days), unit:"days", a:`<button type="button" class="mini" data-log="study">+ Log study</button>`},
    {q:`Read ${READ_DAILY_MIN} min, 5 days`, v:(() => { const d = new Set(m.reading.filter(x => weekOf(x.date) === w && ((+x.minutes||0) >= READ_DAILY_MIN || (+x.pages||0) >= READ_DAILY_PAGES)).map(x => x.date)); return d.size; })(), g:Math.min(5, tg.days), unit:"days", a:`<button type="button" class="mini" data-log="reading">+ Log reading</button>`},
    {q:"Weekly reflection", v:Math.min(1, m.reflections.filter(x => weekOf(x.date) === w).length), g:1, unit:"done", a:m.reflections.some(x => weekOf(x.date) === w) ? "" : `<button type="button" class="mini" data-log="reflection">+ Reflect</button>`},
    {q:"Weigh in 3 mornings", v:m.weights.filter(x => weekOf(x.date) === w).length, g:Math.min(3, tg.days), unit:"weigh-ins", a:m.weights.some(x => x.date === today()) ? "" : `<button type="button" class="mini" data-log="weight">+ Weigh in</button>`},
  ];
  let h = "";
  qs.forEach(q => {
    const done = q.g && q.v >= q.g;
    const pct = q.g ? Math.min(100, q.v/q.g*100) : 0;
    const right = q.g ? `${q.v} / ${q.g} ${q.unit}` : `${q.v} ${q.unit} · target comes from the plan`;
    h += `<div class="quest${done?" done":""}"><span class="q">${done?"✓ ":""}${esc(q.q)}</span><span class="num small">${esc(right)}</span><div class="bar"><i style="width:${pct}%"></i></div>${q.a && pre === false ? `<div class="qa">${q.a}</div>` : ""}</div>`;
  });
  // schedule strip
  const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  let pips = `<div class="sched" aria-label="This week's schedule">`;
  for (let i=0;i<7;i++){
    const d = addDays(start,i), plan = weekPlan(w)[i];
    if (d < SEASON_START) { pips += `<div class="day off"><b>${days[i]}</b><span class="slot rest">Before start</span></div>`; continue; }
    const ran = m.season.some(r => r.date === d), lifted = m.gym.some(g => g.date === d);
    const parts = [];
    if (plan.run) parts.push(`<span class="slot${ran?" on":""}">${ran?"✓ ":""}Run</span>`);
    if (plan.gym) parts.push(`<span class="slot${lifted?" on":""}">${lifted?"✓ ":""}${esc(plan.gym)}</span>`);
    if (!parts.length) parts.push(`<span class="slot rest">Rest</span>`);
    pips += `<div class="day${d===today()?" today":""}" title="${esc(fmtDate(d))}${plan.note?" · "+esc(plan.note):""}"><b>${days[i]}</b>${parts.join("")}</div>`;
  }
  pips += `</div>`;
  const bonus = (wk.runs >= tg.runs && wk.gym >= tg.gym) ? `<div class="chip ok">Full week bonus +${XP.fullWeek} XP earned</div>` : `<div class="small muted">Finish every run and gym quest for a +${XP.fullWeek} XP full-week bonus. Rest days never cost you anything.</div>`;
  $("quests").innerHTML = h + pips + bonus;
}

function renderGauge(m){
  const lo = 4.5*3600, hi = 2.75*3600; // left = slow, right = fast
  const W = 520, x0 = 20, x1 = W-20;
  const X = s => x0 + Math.max(0, Math.min(1, (lo - s)/(lo - hi)))*(x1-x0);
  const hist = riegel(HIST["5k"],5);
  let s = `<svg viewBox="0 0 ${W} 130" role="img" aria-label="Predicted marathon time versus targets">`;
  s += `<rect x="${x0}" y="54" width="${x1-x0}" height="16" rx="8" fill="var(--cobalt-soft)"/>`;
  if (m.pred) s += `<rect x="${x0}" y="54" width="${X(m.pred)-x0}" height="16" rx="8" fill="var(--cobalt)"/>`;
  TARGETS.forEach((t,i) => { const x = X(t.s); s += `<line x1="${x}" x2="${x}" y1="46" y2="78" stroke="var(--ink)" stroke-width="2"/><text x="${x}" y="40" text-anchor="middle" style="font-size:13px;font-weight:700">${["Sub-4","Sub-3:30","Sub-3"][i]}</text><text x="${x}" y="94" text-anchor="middle" class="lab">${t.l}</text>`; });
  const hx = X(hist);
  s += `<circle cx="${hx}" cy="62" r="6" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="3 2"/><text x="${hx}" y="114" text-anchor="middle" class="lab">2024 5 km PB form ≈ ${fmtT(hist)} (historical)</text>`;
  if (m.pred){ const px = X(m.pred); s += `<circle cx="${px}" cy="62" r="10" fill="var(--tram)" stroke="var(--ink)" stroke-width="2"/>`; }
  s += `</svg>`;
  let note;
  if (m.pred){
    const gap = m.pred - 3.5*3600;
    note = `<p class="small" style="margin:6px 0 0">Latest test: <b>${esc(m.latestTest.name||"Test")}</b>, ${m.latestTest.km} km in <span class="num">${fmtT(m.latestTest.sec)}</span> (${fmtDate(m.latestTest.date)}). Predicted marathon <b class="num">${fmtT(m.pred)}</b>, ${gap > 0 ? `<span class="num">${fmtT(gap)}</span> slower than 3:30.` : `<span class="num">${fmtT(-gap)}</span> under 3:30.`} Short-race predictions flatter untrained marathoners, so treat this as a ceiling until long runs back it up.</p>`;
    $("gaugeChip").textContent = gap <= 0 ? "On track" : "Building";
    $("gaugeChip").className = "chip " + (gap <= 0 ? "ok" : "warn");
  } else {
    note = `<div class="empty small" style="margin-top:8px">Unlocks with your first time trial: the 5 km, <b>Thu 13 Feb</b> (moves back two weeks if easy runs aren't under about 150 bpm yet or anything aches). Your 2024 PB is shown faded for reference only.</div>`;
    $("gaugeChip").textContent = "Locked"; $("gaugeChip").className = "chip";
  }
  $("gauge").innerHTML = s + note;
}

function flame(color){ return `<svg class="flame" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4 C24 12 32 16 32 26 A12 12 0 0 1 8 26 C8 19 13 16 14 10 C17 14 18 16 20 18 C21 13 21 9 20 4 Z" fill="${color}"/></svg>`; }
function renderStreaks(m){
  const items = [
    {n:m.ciStreak, l:"day check-in streak", sub:`best ${m.bestCi}`, c:m.ciStreak ? "var(--tram)" : "var(--locked)"},
    {n:m.wkStreak, l:"full-week streak", sub:`${m.fullWeeks} full weeks total`, c:m.wkStreak ? "var(--cobalt)" : "var(--locked)"},
  ];
  $("streaks").innerHTML = items.map(i => `<div class="streak">${flame(i.c)}<div><b>${i.n}</b><span class="small">${esc(i.l)}</span><div class="small muted">${esc(i.sub)}</div></div></div>`).join("");
  let h = "";
  for (let i=27;i>=0;i--){
    const d = addDays(today(),-i);
    const trained = m.runs.some(r => r.date === d) || m.gym.some(g => g.date === d);
    const ci = m.ciDates.has(d);
    const cls = trained && ci ? "l3" : trained ? "l2" : ci ? "l1" : "";
    h += `<i class="${cls}" title="${fmtDate(d)}"></i>`;
  }
  $("heat").innerHTML = h;
}

function fuelDay(m, d){
  const ms = m.meals.filter(x => x.date === d), sum = k => Math.round(ms.reduce((a,x) => a + (+x[k]||0), 0));
  return {ms, n:ms.length, kcal:sum("kcal"), p:sum("p"), c:sum("c"), f:sum("f"), cN:ms.filter(x => Number.isFinite(+x.c) && x.c !== null && x.c !== "").length, fN:ms.filter(x => Number.isFinite(+x.f) && x.f !== null && x.f !== "").length, slots:new Set(ms.map(x => x.slot).filter(Boolean))};
}
function weekAvgs(m){
  const byWeek = {}; m.weights.forEach(x => { const n = weekOf(x.date); (byWeek[n] ||= []).push(+x.kg); });
  return Object.keys(byWeek).map(Number).sort((a,b) => a-b).map(n => ({n, v:byWeek[n].reduce((s,v) => s+v, 0)/byWeek[n].length, c:byWeek[n].length}));
}
function lossRate(pts){ // kg lost per week over the last 2 weeks (positive = losing); null until there are 2 weeks apart
  const last = pts[pts.length-1]; if (!last) return null;
  const p2 = pts.find(p => p.n === last.n-2) || pts.find(p => p.n === last.n-1); if (!p2) return null;
  return (p2.v - last.v)/(last.n - p2.n);
}
function compHTML(m){ // smart-scale estimates: rough trend only. Fat mass and lean mass are worked out from weight x body fat %, not stored.
  const ws = m.weights.filter(x => +x.bf > 0 || +x.mm > 0 || +x.vfi > 0); if (!ws.length) return "";
  const card = (k, lab, unit, dec, extra) => { const v = ws.filter(x => +x[k] > 0); if (!v.length) return ""; const L = v[v.length-1], F = v[0], d = +L[k] - +F[k];
    return `<div class="trend"><span class="l">${lab}</span><b>${(+L[k]).toFixed(dec)}${unit}</b><span class="d">${extra ? extra(L) + " · " : ""}${esc(fmtDate(L.date))}${v.length > 1 ? ` · ${d >= 0 ? "+" : ""}${d.toFixed(dec)}${unit} since ${esc(fmtDate(F.date))}` : " · first reading"}</span>${v.length > 1 ? spark(v.map(x => +x[k]), {minSpan:2, aria:lab}) : ""}</div>`; };
  const fm = L => { const f = +L.kg * +L.bf/100; return `${f.toFixed(1)} kg fat · ${(+L.kg - f).toFixed(1)} kg lean`; };
  return `<h3 class="sub3" style="margin-top:14px">Body composition · smart scale</h3><div class="trends">${card("bf","Body fat","%",1,fm)}${card("mm","Muscle mass"," kg",1)}${card("vfi","Visceral fat index","",0)}</div><p class="small muted" style="margin:6px 0 0">The scale estimates these from a small electrical signal that shifts with water, food and time of day, often by 1–3 points. Read the trend over weeks from morning weigh-ins, not single readings. Visceral fat index 1–9 is the healthy range on most scales.</p>`;
}
function renderBody(m){
  const pts = weekAvgs(m).slice(-14), t = today();
  const rate = lossRate(pts);
  // chip
  let chip = pts.length ? "Building baseline" : "No data", cls = "chip";
  if (rate !== null){ cls = "chip " + (rate > FUEL.rateHi ? "bad" : rate >= FUEL.rateLo ? "ok" : "warn");
    chip = rate > FUEL.rateHi ? `Too fast · −${rate.toFixed(2)} kg/wk` : rate >= FUEL.rateLo ? `On target · −${rate.toFixed(2)} kg/wk` : rate >= 0 ? `Slow · −${rate.toFixed(2)} kg/wk` : `Rising · +${(-rate).toFixed(2)} kg/wk`; }
  $("bwChip").textContent = chip; $("bwChip").className = cls;
  // guardrails
  const g = [];
  if (rate !== null && rate > FUEL.rateHi) g.push(`<div class="flag bad">Losing ${rate.toFixed(2)} kg a week, faster than the ${FUEL.rateHi} kg limit. That starts costing muscle and run quality. Eat about 200 kcal more a day, mostly carbs around runs, from today.</div>`);
  else if (rate !== null && rate >= FUEL.rateLo) g.push(`<div class="flag ok">On target: ${rate.toFixed(2)} kg a week (aim ${FUEL.rateLo}–${FUEL.rateHi}). Keep going.</div>`);
  else if (rate !== null) g.push(`<div class="flag warn">${rate >= 0 ? `Slower than target (${rate.toFixed(2)} kg a week).` : `Weight is rising (+${(-rate).toFixed(2)} kg a week).`} First check every meal is logged for a full week. ${FUEL.kcal <= FUEL.floor ? `Calories stay at ${FUEL.floor.toLocaleString("en-GB")}, the floor while training at this volume: the next lever is daily steps and fewer untracked snacks, not less food.` : "Your coach adjusts calories at the next review."}</div>`);
  const ci = m.checkins.filter(c => dayDiff(c.date, t) < 7 && dayDiff(c.date, t) >= 0);
  if (ci.length >= 3){ const av = k => ci.reduce((a,c) => a + (+c[k]||0), 0)/ci.length, e = av("energy"), sl = av("sleep"), mo = av("motivation");
    if (e <= 2.5 || sl < 7 || mo <= 2.5) g.push(`<div class="flag warn">Recovery flag: last ${ci.length} check-ins average ${fmtSleep(sl)} sleep, energy ${e.toFixed(1)}/5, motivation ${mo.toFixed(1)}/5. If this holds for another week, add 200 kcal on run days. Don't push through it.</div>`); }
  const since = Math.max(0, dayDiff(FUEL.start, t)), step = FUEL.reviewDays || 14, next = addDays(FUEL.start, (Math.floor(since/step)+1)*step);
  g.push(`<div class="small muted">Next review <b>${esc(fmtDate(next))}</b>: your coach checks the 2-week average and the guardrails. Back to maintenance by <b>${esc(fmtDate(FUEL.endBy))}</b> at the latest, before the marathon build.</div>`);
  $("fuelGuard").innerHTML = g.join("");
  if (!pts.length){
    $("bw").innerHTML = `<div class="empty small">Weigh in 3 mornings a week, after the toilet and before food. The weekly average shows here against your target rate; single days swing 1–2 kg with water and food.</div>`; return;
  }
  const base = FUEL.startKg ? {n:weekOf(FUEL.start), v:+FUEL.startKg} : pts[0], tgt = k => p => base.v - k*(p.n - base.n);
  const lo = Math.floor(Math.min(...pts.map(p => p.v), tgt(FUEL.rateHi)(pts[pts.length-1])) - 1), hi = Math.ceil(Math.max(base.v, ...pts.map(p => p.v)) + 1);
  const W = chartW($("bw")), H = 230, l = 38, r = 12, tp = 12, b = 26;
  const X = i => pts.length === 1 ? (l+W-r)/2 : l + i*(W-l-r)/(pts.length-1);
  const Y = v => tp + (hi - v)/(hi - lo)*(H-tp-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-height:240px" role="img" aria-label="Weekly average bodyweight against the target loss rate">`;
  const st = (hi-lo) > 6 ? 2 : 1;
  for (let v=lo; v<=hi; v+=st) s += `<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(v)+3}" text-anchor="end">${v}</text>`;
  if (pts.length > 1) { const band = [...pts.map((p,i) => X(i)+","+Y(tgt(FUEL.rateLo)(p))), ...pts.slice().reverse().map((p,j) => X(pts.length-1-j)+","+Y(tgt(FUEL.rateHi)(p)))].join(" ");
    s += `<polygon points="${band}" fill="color-mix(in srgb,var(--good) 16%,transparent)"/>`;
    s += `<polyline points="${pts.map((p,i) => X(i)+","+Y(p.v)).join(" ")}" fill="none" stroke="var(--cobalt)" stroke-width="1.75" stroke-linejoin="round"/>`; }
  pts.forEach((p,i) => { s += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="${i===pts.length-1?6:4}" fill="${i===pts.length-1?"var(--tram)":"var(--cobalt)"}" stroke="var(--panel)" stroke-width="2"><title>Week ${p.n}: ${p.v.toFixed(1)} kg (${p.c} weigh-ins)</title></circle><text x="${X(i)}" y="${H-8}" text-anchor="middle">W${p.n}</text>`; });
  s += `</svg>`;
  const last = pts[pts.length-1];
  $("bw").innerHTML = `<div class="small" style="margin-bottom:6px">Week ${last.n} average <b class="num">${last.v.toFixed(1)} kg</b> from ${last.c} weigh-in${last.c===1?"":"s"}. Green band = losing ${FUEL.rateLo}–${FUEL.rateHi} kg a week from your ${FUEL.startKg ? `${(+FUEL.startKg).toFixed(1)} kg start (${esc(fmtDate(FUEL.start))})` : "first week's average"}.</div>` + s + compHTML(m);
}
function renderFuel(m){
  const t = today(), T = fuelTarget(t), D = fuelDay(m, t), fmt = n => Math.round(n).toLocaleString("en-GB");
  $("fuelChip").textContent = `${DAY_TYPE[T.type]} · ${fmt(T.kcal)} kcal`;
  const bar = (lab, v, goal, unit, mode, note) => { const pct = goal ? Math.min(100, v/goal*100) : 0, c = mode === "cap" ? (v > goal*1.05 ? " over" : v >= goal*0.9 ? " ok" : "") : (v >= goal ? " ok" : "");
    return `<div class="fbar${c}"><span class="lab">${esc(lab)}</span><span class="v">${fmt(v)} / ${fmt(goal)}${unit}</span><div class="t"><i style="width:${pct}%"></i></div>${note ? `<span class="n">${note}</span>` : ""}</div>`; };
  const left = T.kcal - D.kcal;
  $("fuelBars").innerHTML = bar("Calories", D.kcal, T.kcal, " kcal", "cap", left >= 0 ? `${fmt(left)} kcal left today` : `${fmt(-left)} kcal over. One day doesn't matter; the weekly average does.`)
    + bar("Protein", D.p, T.p, " g", "min", D.p >= T.p ? "Target hit: ticked on your quests." : `${fmt(T.p - D.p)} g to go. About 40 g at each meal gets you there.`)
    + bar("Carbs", D.c, T.c, " g", "cap", D.cN ? (D.cN < D.n ? `from ${D.cN} of ${D.n} meals; the rest had no carbs entered` : "Most of them before and after runs and lifts.") : "Optional. Presets fill it in; custom meals only if you enter it.")
    + bar("Fat", D.f, T.f, " g", "min", D.fN ? `Get at least ${FUEL.fatMin} g over the day for hormones and recovery: eggs, olive oil, peanut butter, cheese.` : "Optional, as for carbs.");
  $("fuelSlots").innerHTML = SLOTS.map(sl => `<span class="${D.slots.has(sl) ? "on" : ""}">${D.slots.has(sl) ? "✓ " : ""}${sl}</span>`).join("");
  $("fuelPresets").innerHTML = allPresets().map(p => `<button type="button" data-preset="${esc(p.id)}"${db ? "" : " disabled"} title="${esc(p.how || p.name)}">${esc(p.name)}<span class="k">${fmt(p.kcal)}</span></button>`).join("") + `<button type="button" class="primary" data-log="meal" style="font-size:12px">Custom meal</button>`;
  $("fuelToday").innerHTML = D.ms.length ? D.ms.map(x => `<div class="meal"><span class="k">${esc(x.slot||"Meal")}</span><span>${esc(x.name||"Meal")}</span><span class="m">${fmt(+x.kcal)} kcal · ${fmt(+x.p||0)} g P</span>${db ? `<button type="button" data-mdel="${esc(x.id)}">Delete</button>` : "<span></span>"}</div>`).join("")
    + (userPresets.length ? `<div class="small muted" style="margin-top:6px">Your saved presets: ${userPresets.map(p => `${esc(p.name)} <button type="button" class="mini" data-pdel="${esc(p.id)}" aria-label="Remove preset ${esc(p.name)}">Remove</button>`).join(" ")}</div>` : "")
    : `<div class="small muted" style="margin-top:8px">Nothing logged today. Tap a preset as you eat, or add a custom meal.</div>`;
  // last 14 days
  const days = []; for (let i = 13; i >= 0; i--) days.push(addDays(t, -i));
  const per = days.map(d => fuelDay(m, d)), logged = per.map((x,i) => ({x, d:days[i]})).slice(7).filter(o => o.x.n && o.d !== t);
  const avgK = logged.length ? logged.reduce((a,o) => a + o.x.kcal, 0)/logged.length : null, avgT = logged.length ? logged.reduce((a,o) => a + fuelTarget(o.d).kcal, 0)/logged.length : null;
  const last7 = days.slice(7), pHit = last7.filter(d => m.protein.some(x => x.date === d)).length, m3 = last7.filter(d => { const D2 = fuelDay(m, d); return D2.ms.filter(x => x.slot !== "Snack").length >= 3; }).length;
  $("fuelStats").innerHTML = [
    tileHTML("fuel","Avg calories, 7 days", avgK != null ? fmt(avgK) : "–", avgK != null ? `vs ${fmt(avgT)} target · ${logged.length} full days logged` : "log full days to see it", avgK != null ? (Math.abs(avgK - avgT) <= 150 ? "ok" : "warn") : ""),
    tileHTML("fuel","Protein hit", `${pHit} / 7`, `days at ${T.p} g or more`, pHit >= 5 ? "ok" : ""),
    tileHTML("fuel","Three-meal days", `${m3} / 7`, "breakfast, lunch, dinner", m3 >= 5 ? "ok" : ""),
  ].join("");
  barChart($("fuelChart"), days.map(d => String(parse(d).getDate())), per.map(x => x.kcal), {plan:days.map(d => fuelTarget(d).kcal), hi:13, min:2500, unit:" kcal", step:500, aria:"Calories logged per day, last 14 days, against target", empty:"Each day's logged calories show here against your target.", every:1});
  // targets
  $("fuelPhase").textContent = `Fat loss · since ${fmtDate(FUEL.start)}`;
  const types = ["run","gym","rest"].map(k => ({k, o:{kcal:FUEL.kcal, p:FUEL.p, c:FUEL.c, f:FUEL.f, ...(FUEL.byType[k]||{})}}));
  const same = types.every(x => JSON.stringify(x.o) === JSON.stringify(types[0].o));
  const rows = same ? [{k:"Every day", o:types[0].o}] : types.map(x => ({k:DAY_TYPE[x.k], o:x.o}));
  $("fuelTargets").innerHTML = `<div class="tablewrap"><table class="dtable"><thead><tr><th></th><th class="num">Calories</th><th class="num">Protein</th><th class="num">Carbs</th><th class="num">Fat</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.k)}</td><td class="num">${fmt(r.o.kcal)}</td><td class="num">${r.o.p} g</td><td class="num">~${r.o.c} g</td><td class="num">${r.o.f} g (min ${FUEL.fatMin})</td></tr>`).join("")}</tbody></table></div>
    <ul class="small" style="margin:12px 0 0;padding-left:18px;display:grid;gap:6px">
      <li><b>Why ${fmt(FUEL.kcal)}:</b> your maintenance is estimated at ${esc(FUEL.maint)} kcal (${PROFILE.age}, ${FUEL.startKg || PROFILE.kg} kg at the start, ${GYM_PER_WEEK} lifts and ${RUNS_PER_WEEK} runs a week; a calculation, not measured). That makes this a deficit of roughly 500–700 kcal a day, about ${FUEL.rateLo}–${FUEL.rateHi} kg a week. Your weekly average weight is the real test.</li>
      <li><b>Floor:</b> ${fmt(FUEL.floor)} kcal is as low as it goes while you train at this volume. If loss stalls, the fix is logging and steps, not fewer calories.</li>
      <li><b>Protein first:</b> ${FUEL.p} g a day, split over 3 meals and a snack (35–45 g each). It's what keeps the muscle while you lose fat.</li>
      <li><b>Carbs around training:</b> eat most of them in the meal 1–3 h before a run or lift and the one after. Long-run Saturdays get the bigger breakfast.</li>
      <li><b>Raise calories (+200 a day) if:</b> you lose more than ${FUEL.rateHi} kg a week over 2 weeks, or runs, lifts, sleep, energy or mood clearly drop. Pain or illness: eat at maintenance until it's sorted.</li>
      <li><b>End of the phase:</b> back to maintenance by ${esc(fmtDate(FUEL.endBy))} at the latest, earlier if photos and waist say you're lean enough. Calories also go up as weekly km rise.</li>
      ${FUEL.note ? `<li>${esc(FUEL.note)}</li>` : ""}
    </ul>`;
  // recipes
  const ex = ["eggs","wrap","yog","bowl","fruit"].map(id => FUEL_PRESETS.find(p => p.id === id)), exT = k => ex.reduce((a,p) => a + p[k], 0);
  $("fuelMeals").innerHTML = `<div class="recipes">${FUEL_PRESETS.filter(p => p.id !== "fruit").map(p => `<div><span><b>${esc(p.name)}</b> <span class="small muted">· ${esc(p.slot)}</span></span><span class="small">${esc(p.how)}</span><span class="m">≈ ${p.kcal} kcal · ${p.p} g protein · ${p.c} g carbs · ${p.f} g fat</span></div>`).join("")}</div>
    <h3 class="sub3" style="margin-top:14px">Example ${fmt(exT("kcal"))} kcal day</h3><p class="small" style="margin:0">${ex.map(p => esc(p.name)).join(" → ")}: about ${exT("p")} g protein, ${exT("c")} g carbs, ${exT("f")} g fat. On run days, swap the eggs for overnight oats and drop the fruit.</p>
    <p class="small muted" style="margin:10px 0 0">Sunday prep (about 1 hour): 4 chicken rice bowls or a 4-portion chilli, plus 3 jars of overnight oats. That covers most weekday lunches and dinners.</p>`;
  // shop
  const wk = weekOf(t), have = new Set(shopDoc && shopDoc.week === wk && Array.isArray(shopDoc.items) ? shopDoc.items : []), total = SHOP.reduce((a,s) => a + s[1].length, 0);
  $("shopChip").textContent = `${have.size}/${total} this week`; $("shopChip").className = "chip" + (have.size >= total ? " ok" : "");
  $("fuelShop").innerHTML = SHOP.map((sec, i) => `<h3>${esc(sec[0])}</h3><div class="toggles">${sec[1].map((it, j) => { const k = i+"-"+j, on = have.has(k); return `<button type="button" class="tog" data-shop="${k}" aria-pressed="${on}"${db ? "" : " disabled"}><span class="box">${on ? "✓" : ""}</span>${esc(it)}</button>`; }).join("")}</div>`).join("")
    + `<p class="small muted" style="margin:12px 0 0">For one week of the meals on the left. Roughly £40–55 at a discount supermarket, less once the basics are stocked (an estimate, not checked against today's prices). Ticks reset each Monday.</p>`;
}
function renderPhysique(m){
  const mo = today().slice(0,7);
  const thisMonth = m.checks.filter(c => c.date.slice(0,7) === mo);
  const nextFirst = (() => { const d = parse(today()); return iso(new Date(d.getFullYear(), d.getMonth()+1, 1)); })();
  const done = thisMonth.length > 0, photos = thisMonth.some(c => c.photos === "Y");
  $("pcChip").textContent = done ? "Done this month" : "Optional"; $("pcChip").className = "chip" + (done ? " ok" : "");
  let h = done ? `<div class="small" style="margin-bottom:8px">This month's measurements are in. Next: <b>${esc(fmtDate(nextFirst))}</b>.</div>` : "";
  if (!m.checks.length){ $("pc").innerHTML = h + `<div class="small muted">No measurements yet.</div>`; return; }
  const first = k => { const c = m.checks.find(c => Number.isFinite(+c[k]) && c[k] !== undefined); return c ? +c[k] : null; };
  const base = {waist:first("waist"), chest:first("chest"), arm:first("arm")};
  const cell = (c,k) => { if (c[k] === undefined) return `<td class="muted">–</td>`; const v = +c[k], d = base[k] != null ? v - base[k] : 0; return `<td class="num">${v.toFixed(1)}${d ? ` <span class="muted">(${d>0?"+":""}${d.toFixed(1)})</span>` : ""}</td>`; };
  h += `<div style="overflow-x:auto"><table class="mtable"><thead><tr><th>Date</th><th>Waist</th><th>Chest</th><th>Arm</th></tr></thead><tbody>`;
  m.checks.slice().reverse().forEach(c => { h += `<tr><td>${esc(fmtDate(c.date))}</td>${cell(c,"waist")}${cell(c,"chest")}${cell(c,"arm")}</tr>`; });
  h += `</tbody></table></div><div class="small muted" style="margin-top:6px">cm; brackets show change since your first measurement. Waist down with chest and arms holding or up is the recomposition you want.</div>`;
  $("pc").innerHTML = h;
}

const SUBJECTS = [
  {id:"es", n:"Spanish (speaking)", lang:true, goal:"Spanish, A2 by race day: order food, chat and ask directions without switching to English.", r:["Language Transfer: Complete Spanish (free audio course)","Dreaming Spanish: comprehensible-input videos by level","RTVE Play: Spanish public TV and radio for listening practice","Tandem or HelloTalk: find a conversation partner from about month 3"], note:"Speak out loud from week one, even alone."},
  {id:"fr", n:"French (reading & writing)", lang:true, goal:"Keep school French alive: read one short article a day and write a short paragraph 3 times a week.", r:["Daily: one short article, read properly, look up every unknown word","Write 3× a week: a short paragraph, e.g. your \"one thing I learned\" in French","RFI: Journal en français facile (free, with transcript)","One book a quarter, starting with Le Petit Prince"], note:"Log reading and writing time here."},
  {id:"fin", n:"Finance & money", goal:"Understand budgeting, saving, index funds, tax basics and how markets work.", r:["The Psychology of Money (Morgan Housel)","The Simple Path to Wealth (JL Collins)","Khan Academy: personal finance and economics (free)","Investopedia: look up every term you don't know"]},
  {id:"psy", n:"Psychology", goal:"Know the main biases, motivation, habits and how people actually decide.", r:["Thinking, Fast and Slow (Daniel Kahneman)","Yale Introduction to Psychology, Paul Bloom (Coursera, free to audit)","Crash Course Psychology (YouTube, free)","Atomic Habits (James Clear)"]},
  {id:"code", n:"Coding", goal:"Build small real projects in Python, then the web.", r:["Harvard CS50x (free)","Automate the Boring Stuff with Python (free online)","freeCodeCamp (free)","Build one tiny tool you'd actually use, e.g. a training log script"]},
  {id:"soc", n:"Social skills & influence", goal:"Be easy to talk to, persuasive and good under pressure. Practise in real conversations weekly.", r:["How to Win Friends and Influence People (Dale Carnegie)","Influence (Robert Cialdini)","Never Split the Difference (Chris Voss)","Weekly challenge: start one conversation with a stranger"]},
  {id:"ai", n:"AI", goal:"Understand how modern AI works, where it fails and how to use it well.", r:["Elements of AI, University of Helsinki (free)","3Blue1Brown: Neural networks series (YouTube, free)","AI for Everyone, Andrew Ng (Coursera, free to audit)"]},
  {id:"cyber", n:"Cybersecurity", goal:"Secure your own accounts first, then learn how attacks and defences work, legally.", r:["TryHackMe (free tier, legal practice labs)","Professor Messer Security+ videos (free)","Darknet Diaries (podcast)","Start with yourself: password manager plus 2FA on every account"]},
  {id:"news", n:"Current affairs & geopolitics", goal:"A 20-minute weekly news brief so you can follow any conversation.", r:["BBC Global News podcast (free)","Prisoners of Geography (Tim Marshall)","One long read a week from a quality paper"]},
  {id:"hist", n:"History", goal:"The big story of the last 5,000 years, so the news makes sense.", r:["Sapiens (Yuval Noah Harari)","The Rest Is History (podcast)","Crash Course World History (YouTube, free)"]},
  {id:"phil", n:"Philosophy", goal:"Read the primary texts, Socrates to Camus, and finish the quarter with your own 1,000-word essay.", r:["Primary texts first: Plato, Aristotle, Epictetus, Descartes, Hume, Kant, Mill, Nietzsche, Sartre, Camus (mostly free on Project Gutenberg)","Stanford Encyclopedia of Philosophy (plato.stanford.edu): only after you've read the text","Philosophize This! (podcast) for walks and runs","Sophie's World (Jostein Gaarder): a gentle map of the whole subject"], note:"Go to the source, not summaries. Each lesson ends with something you write."},
  {id:"sci", n:"Science basics", goal:"Enough physics, biology and chemistry to explain how the world works.", r:["A Short History of Nearly Everything (Bill Bryson)","Kurzgesagt (YouTube, free)","Crash Course (YouTube, free)"]},
  {id:"talk", n:"Conversation & storytelling", goal:"Turn what you learn into good conversation: stories, questions, listening.", r:["Storyworthy (Matthew Dicks)","Keep a story bank: one story from your week, every week","Practise: explain one thing you learned to a friend each week"]},
];
const SUBJ = Object.fromEntries(SUBJECTS.map(x => [x.id, x]));
let mindCfg = {focus:["es","fin","psy"]};
let lessonsDoc = null; // db doc config/lessons, kept in sync by the curriculum thread
const lessonById = id => lessonsDoc && Array.isArray(lessonsDoc.lessons) ? lessonsDoc.lessons.find(l => l.id === id) : null;
function renderLessons(m){
  const el = $("lessons");
  if (!lessonsDoc || !Array.isArray(lessonsDoc.lessons)) { el.innerHTML = `<div class="empty small">Lessons load from your curriculum. If this stays empty, open the dashboard on claude.ai.</div>`; return; }
  const done = new Set(m.study.filter(x => x.lesson).map(x => x.lesson)), t = today();
  const side = lessonsDoc.rules && Array.isArray(lessonsDoc.rules.sideTracks) ? lessonsDoc.rules.sideTracks.filter(id => SUBJ[id]) : [];
  const paused = lessonsDoc.rules && lessonsDoc.rules.pausedTracks && Array.isArray(lessonsDoc.rules.pausedTracks.ids) ? lessonsDoc.rules.pausedTracks.ids : [];
  const habitOnly = new Set(["fr"].filter(id => !mindCfg.focus.includes(id))); // French: daily article only
  const subs = [...new Set(mindCfg.focus.filter(id => SUBJ[id]).concat(["fr"], side))].filter(id => mindCfg.focus.includes(id) || !paused.includes(id));
  $("lessonSub").textContent = lessonsDoc.quarter ? `${lessonsDoc.quarter} curriculum` : "your curriculum";
  el.innerHTML = subs.map(sid => {
    const L = lessonsDoc.lessons.filter(l => l.subject === sid).sort((a,b) => (a.week-b.week) || (a.n-b.n));
    if (habitOnly.has(sid)) { const hab = lessonsDoc.rules && lessonsDoc.rules.dailyHabit && lessonsDoc.rules.dailyHabit[sid]; if (!hab) return ""; const hd = m.study.some(x => x.habit === sid+"-daily" && x.date === t);
      return `<div class="sc2"><div class="top"><div><div class="nm">${esc(SUBJ[sid].n)}</div><div class="lv">Daily habit only</div></div></div><div class="small"><b>Daily:</b> ${esc(hab.title)} (${+hab.minutes||10} min)${hd ? " · ✓ done today" : ""}</div>${hd ? "" : `<div class="acts"><button type="button" class="mini" data-log="study" data-subject="${sid}" data-habit="${sid}-daily">+ Log it</button><button type="button" class="mini" data-timer="study" data-subject="${sid}" data-habit="${sid}-daily" data-label="${esc(hab.title)}">Start timer</button></div>`}</div>`; }
    if (!L.length) return "";
    const nd = L.filter(l => done.has(l.id)).length, next = L.find(l => !done.has(l.id)), doneToday = m.study.some(x => x.lesson && x.date === t && x.subject === sid);
    let h = `<div class="sc2"><div class="top"><div><div class="nm">${esc(SUBJ[sid].n)}</div><div class="lv">${side.includes(sid) && !mindCfg.focus.includes(sid) ? "Side track · " : ""}${nd}/${L.length} lessons done${doneToday ? " · one done today" : ""}</div></div></div><div class="bar"><i style="width:${nd/L.length*100}%"></i></div>`;
    if (!next) h += `<div class="small">All lessons for this quarter done.</div>`;
    else {
      h += `<div><b>Week ${next.week} · Lesson ${next.n}: ${esc(next.title||"")}</b> <span class="small muted">· ${+next.minutes||0} min</span></div>`;
      if (next.outline) h += `<div class="small muted">Outline only for now: the full lesson will be filled in before you reach it.</div>`;
      else h += `<div class="small" style="display:grid;gap:4px">${[["Goal",next.objective],["Do",next.do],["Exercise",next.exercise],["Proof",next.proof]].filter(x => x[1]).map(x => `<div><b>${x[0]}:</b> ${esc(x[1])}</div>`).join("")}</div>`;
      const nu = typeof next.notion === "string" && /^https:\/\/(www\.)?notion\.so\//.test(next.notion) ? next.notion : null;
      h += `<div class="acts"><button type="button" class="mini primary" data-log="study" data-subject="${sid}" data-lesson="${esc(next.id)}">✓ Done · log it</button><button type="button" class="mini" data-timer="study" data-subject="${sid}" data-lesson="${esc(next.id)}" data-label="${esc(next.title || "Lesson")}">Start timer</button>${nu ? `<a class="btn mini" href="${esc(nu)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open in Notion ↗</a>` : ""}</div>`;
    }
    const hab = lessonsDoc.rules && lessonsDoc.rules.dailyHabit && lessonsDoc.rules.dailyHabit[sid];
    if (hab) { const hd = m.study.some(x => x.habit === sid+"-daily" && x.date === t);
      h += `<div class="small" style="border-top:1px solid var(--line);padding-top:8px"><b>Daily:</b> ${esc(hab.title)} (${+hab.minutes||10} min)${hd ? " · ✓ done today" : ""}</div>${hd ? "" : `<div class="acts"><button type="button" class="mini" data-log="study" data-subject="${sid}" data-habit="${sid}-daily">+ Log it</button><button type="button" class="mini" data-timer="study" data-subject="${sid}" data-habit="${sid}-daily" data-label="${esc(hab.title)}">Start timer</button></div>`}`; }
    return h + `</div>`;
  }).join("");
}
const LANG_DAILY = 15, FOCUS_WEEK = 90;
const MIND_LEVELS = [[0,"Curious"],[5,"Beginner"],[15,"Learner"],[30,"Capable"],[60,"Conversational"],[100,"Strong"],[160,"Deep"],[250,"Expert"]];
const mindLevel = h => { let i = 0; MIND_LEVELS.forEach((x,k) => { if (h >= x[0]) i = k; }); const nx = MIND_LEVELS[i+1]; return {name:MIND_LEVELS[i][1], i, pct: nx ? (h - MIND_LEVELS[i][0])/(nx[0]-MIND_LEVELS[i][0])*100 : 100, next: nx ? nx[0] : null}; };
function mindStats(m){
  const t = today(), w = weekOf(t), ws = addDays(PLAN_START,(w-1)*7);
  const st = m.study, by = {}; SUBJECTS.forEach(x => by[x.id] = {min:0, wk:0, days:new Set()});
  st.forEach(x => { const b = by[x.subject]; if (!b) return; b.min += +x.minutes||0; if (x.date >= ws && x.date <= t) b.wk += +x.minutes||0; b.days.add(x.date); });
  const days = new Set(st.map(x => x.date).concat(m.learned.map(x => x.date)));
  const streak = set => { let n = 0, d = set.has(t) ? t : addDays(t,-1); while (set.has(d)) { n++; d = addDays(d,-1); } return n; };
  const wkMin = st.filter(x => x.date >= ws && x.date <= t).reduce((a,x) => a + (+x.minutes||0), 0);
  return {by, streak:streak(days), es:streak(by.es.days), fr:streak(by.fr.days), wkMin, totalMin: st.reduce((a,x) => a + (+x.minutes||0), 0)};
}
function subjCard(x, ms, focus){
  const b = ms.by[x.id], h = b.min/60, L = mindLevel(h), goal = x.lang ? LANG_DAILY*7 : FOCUS_WEEK;
  return `<div class="sc2"><div class="top"><div><div class="nm">${esc(x.n)}</div><div class="lv">${esc(L.name)} · ${h.toFixed(1)} h total${L.next ? ` · next level at ${L.next} h` : ""}</div></div><button type="button" class="star" data-star="${x.id}" aria-pressed="${focus}" aria-label="${focus ? "Remove from" : "Add to"} focus">★</button></div>
    <div class="bar"><i style="width:${Math.min(100,L.pct)}%"></i></div>
    ${focus ? `<div class="small muted">This week ${b.wk} / ${goal} min${x.lang ? ` (${LANG_DAILY} min a day)` : ""}${x.lang ? ` · streak ${x.id === "es" ? ms.es : ms.fr} d` : ""}</div><div class="bar wk"><i style="width:${Math.min(100,b.wk/goal*100)}%"></i></div>` : ""}
    <div class="small"><b>Goal:</b> ${esc(x.goal)}</div>
    ${focus ? `<ul>${x.r.map(r => `<li>${esc(r)}</li>`).join("")}</ul>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ""}` : ""}
    <div class="acts"><button type="button" class="mini primary" data-log="study" data-subject="${x.id}">+ Log time</button><button type="button" class="mini" data-timer="study" data-subject="${x.id}" data-label="${esc(x.n)}">Start timer</button></div></div>`;
}
function renderMind(m){
  const ms = mindStats(m), focus = mindCfg.focus.filter(id => SUBJ[id]);
  $("mindSub").textContent = `${(ms.totalMin/60).toFixed(1)} h learned since ${fmtDate(SEASON_START)}`;
  $("mindStats").innerHTML = [
    tileHTML("mind","Learning streak", `${ms.streak} d`, "days with study or a lesson"),
    // one tile per focus subject
    ...focus.map(id => { const x = SUBJ[id], b = ms.by[id]; if (x.lang) { const t0 = today(); let n = 0, d = b.days.has(t0) ? t0 : addDays(t0,-1); while (b.days.has(d)) { n++; d = addDays(d,-1); } return tileHTML("mind", `${x.n.split(" (")[0]} streak`, `${n} d`, `goal ${LANG_DAILY} min a day`); }
      return tileHTML("mind", `${x.n.split(" (")[0]} this week`, `${b.wk} min`, `goal ${FOCUS_WEEK} min a week`); }),
    tileHTML("mind","Things learned", `${m.learned.length}`, "journal entries"),
    ...(focus.includes("es") ? [tileHTML("mind","Spanish words", vocabStat ? `${vocabStat.known} / ${vocabStat.total}${vocabStat.more ? "+" : ""}` : "–", vocabStat ? "known, from Notion" : "sync Notion to count")] : []),
  ].join("");
  $("focusSubj").innerHTML = focus.map(id => subjCard(SUBJ[id], ms, true)).join("") || `<div class="empty small">Tap ★ on a subject below to make it a focus.</div>`;
  $("exploreSubj").innerHTML = SUBJECTS.filter(x => !focus.includes(x.id)).map(x => { const b = ms.by[x.id], h = b.min/60;
    return `<details><summary><span>${esc(x.n)}</span><span class="small muted">${esc(mindLevel(h).name)} · ${h.toFixed(1)} h</span></summary><div class="small" style="margin-top:6px">${esc(x.goal)}</div><ul>${x.r.map(r => `<li>${esc(r)}</li>`).join("")}</ul>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ""}<div class="acts" style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="mini" data-log="study" data-subject="${x.id}">+ Log time</button><button type="button" class="mini star" data-star="${x.id}" aria-pressed="false">★ Make focus</button></div></details>`; }).join("");
  const S = weekSeries(m);
  barChart($("mindChart"), S.map(x => "W"+x.n), S.map(x => m.study.filter(s => weekOf(s.date) === x.n && s.date >= SEASON_START).reduce((a,s) => a + (+s.minutes||0), 0)), {hi:S.length-1, min:60, unit:" min", aria:"Learning minutes per week", empty:"Log a study session and each week's minutes show here."});
  $("mindChip").textContent = `${ms.wkMin} min this week`;
  const J = m.learned.slice().sort((a,b) => a.date < b.date ? 1 : -1).slice(0,12);
  $("journal").innerHTML = J.length ? J.map(x => `<div><span class="small muted">${esc(fmtDate(x.date))}</span><br>${esc(x.text||"")}</div>`).join("") : `<div class="small muted" style="border:0">One sentence a day adds up to 300+ things you can talk about in a year.</div>`;
  const F = m.finished.slice().sort((a,b) => a.date < b.date ? 1 : -1);
  $("finishedList").innerHTML = F.length ? `<div class="journal">${F.map(x => `<div><b>${esc(x.title||"")}</b> <span class="small muted">· ${esc(x.type||"")}${SUBJ[x.subject] ? " · "+esc(SUBJ[x.subject].n) : ""} · ${esc(fmtDate(x.date))}</span>${x.takeaway ? `<br><span class="small">${esc(x.takeaway)}</span>` : ""}</div>`).join("")}</div>` : `<div class="small muted">Nothing finished yet. Log it with a one-line takeaway when you do (+${XP.finished} XP).</div>`;
}
document.addEventListener("click", async e => {
  const b = e.target.closest("button[data-star]"); if (!b) return;
  const id = b.dataset.star, f = mindCfg.focus.slice(), i = f.indexOf(id);
  if (i >= 0) f.splice(i,1); else { if (f.length >= 3) { toast("Max 3 focus subjects. Remove one first."); return; } f.push(id); }
  mindCfg = {...mindCfg, focus:f}; render();
  if (db) { try { await db.doc("config/mind").set({...mindCfg, updatedAt:new Date().toISOString()}); } catch { toast("Couldn't save focus."); } }
});
$("learnForm").addEventListener("submit", async e => {
  e.preventDefault(); if (!db) { toast("Sign in on claude.ai to save."); return; }
  const text = (new FormData(e.target).get("text")||"").toString().trim(); if (!text) return;
  const doc = {kind:"learned", date:today(), text:text.slice(0,280), createdAt:new Date().toISOString()}, before = model().xp;
  try { const ref = await db.collection("log").add(doc); if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc}); e.target.reset(); const m = render(), g = m.xp - before; toast(g > 0 ? `+${g} XP` : "Saved", ref.id); } catch { toast("Couldn't save that. Try again."); }
});
// Notion data source ids for your own workspace. The demo answers these placeholder ids with made-up rows.
const NOTION = {lessons:"collection://your-lessons-id", reading:"collection://your-reading-list-id", vocab:"collection://your-vocab-id", reflections:"collection://your-reflections-id"};
let notionBusy = false, vocabStat = null;
let readingList = null; // private doc shared/readinglist {kind:"readinglist", items:[...], syncedAt}
const READ_DAILY_MIN = 20, READ_DAILY_PAGES = 10;
// The page you're on in a book.
// Walks that book's logs in date order: a log with a page sets the position, an older log with only pages read adds to it.
// Notion's "Pages read" counts too, whichever is further on. Logs still store pages read (page minus the last position), so goals and XP don't change.
function bookPos(title, before){
  const k = String(title||"").trim().toLowerCase(); if (!k) return 0;
  const L = logs.filter(x => x.kind === "reading" && String(x.title||"").trim().toLowerCase() === k && (!before || (x.createdAt||x.date) < before)).sort((a,b) => (a.createdAt||a.date) < (b.createdAt||b.date) ? -1 : 1);
  let pos = 0; L.forEach(x => { pos = +x.page > 0 ? +x.page : pos + (+x.pages||0); });
  const its = readingList && Array.isArray(readingList.items) ? readingList.items : [], b = its.find(x => String(x.title||"").trim().toLowerCase() === k);
  return Math.max(pos, b ? +b.pagesRead || 0 : 0);
}
function renderReading(m){
  const t = today(), w = weekOf(t), ws = addDays(PLAN_START,(w-1)*7), R = m.reading;
  const hit = d => R.filter(x => x.date === d).some(x => (+x.minutes||0) >= READ_DAILY_MIN || (+x.pages||0) >= READ_DAILY_PAGES);
  const days = new Set(R.filter(x => hit(x.date)).map(x => x.date));
  let streak = 0; { let d = days.has(t) ? t : addDays(t,-1); while (days.has(d)) { streak++; d = addDays(d,-1); } }
  const todayMin = R.filter(x => x.date === t).reduce((a,x) => a + (+x.minutes||0), 0), todayPg = R.filter(x => x.date === t).reduce((a,x) => a + (+x.pages||0), 0);
  const wkMin = R.filter(x => x.date >= ws && x.date <= t).reduce((a,x) => a + (+x.minutes||0), 0);
  const items = readingList && Array.isArray(readingList.items) ? readingList.items : [];
  const now = items.filter(x => x.status === "Reading"), queue = items.filter(x => x.status === "Want");
  const books = m.finished.filter(x => !x.type || /book/i.test(x.type)), yr = t.slice(0,4);
  $("readChip").textContent = hit(t) ? "✓ Read today" : `${todayMin} / ${READ_DAILY_MIN} min today`;
  $("readChip").className = "chip" + (hit(t) ? " ok" : "");
  $("readStats").innerHTML = [
    tileHTML("mind","Reading streak", `${streak} d`, `${READ_DAILY_MIN} min or ${READ_DAILY_PAGES} pages a day`),
    tileHTML("mind","This week", `${wkMin} min`, "reading logged"),
    tileHTML("mind","Books finished", `${books.filter(x => x.date.slice(0,4) === yr).length}`, `in ${yr} · ${books.length} this season`),
  ].join("");
  const logged = title => bookPos(title);
  $("readNow").innerHTML = now.length ? now.map(b => {
    const tot = +b.totalPages || 0, rd = logged(b.title), pct = tot ? Math.min(100, rd/tot*100) : null;
    return `<div class="sc2"><div class="top"><div><div class="nm">${esc(b.title)}</div><div class="lv">${esc([b.author, b.type, SUBJ[b.subject] && SUBJ[b.subject].n].filter(Boolean).join(" · "))}</div></div></div>
      <div class="bar"><i style="width:${pct == null ? 0 : pct}%"></i></div>
      <div class="small muted">${tot ? `${rd} / ${tot} pages · ${Math.round(pct)}%` : rd ? `${rd} pages read · add Total pages in Notion for a %` : "Add Pages read and Total pages in Notion to track progress"}</div>
      <div class="acts"><button type="button" class="mini primary" data-log="reading" data-title="${esc(b.title)}">+ Log reading</button><button type="button" class="mini" data-timer="reading" data-title="${esc(b.title)}" data-label="${esc(b.title)}">Start timer</button>${b.url ? `<a class="btn mini" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Notion ↗</a>` : ""}</div></div>`; }).join("")
    : `<div class="empty small">${readingList ? "Nothing marked Reading in your Notion list. Set a book's Status to Reading, then sync." : "Tap Sync from Notion above to load your books. You can log reading now either way."}</div>`;
  $("readQueue").innerHTML = queue.length ? `<div class="journal">${queue.slice(0,8).map(b => `<div><b>${esc(b.title)}</b>${b.author ? ` <span class="small muted">· ${esc(b.author)}</span>` : ""}</div>`).join("")}</div>${queue.length > 8 ? `<div class="small muted" style="margin-top:6px">+${queue.length-8} more in Notion</div>` : ""}` : `<div class="small muted">${readingList ? "Queue is empty: add books with Status Want in Notion." : "Your Want list from Notion shows here."}</div>`;
  $("readSync").textContent = readingList && readingList.syncedAt ? `Book list from Notion, synced ${fmtDate(readingList.syncedAt.slice(0,10))}. Progress is the page you're on: your latest log here or Notion's Pages read, whichever is further.` : "";
}
async function nq(src, extra){ const res = await mcp.callTool("Notion","notion-query-data-sources", {data:{mode:"rows", data_source_url:src, limit:100, ...(extra||{})}}, {cache:{refresh:true}}); const p = res && res.payload || {}; return {rows: Array.isArray(p.results) ? p.results : [], more: !!p.has_more}; }
const nTxt = v => Array.isArray(v) ? v.map(nTxt).join(", ") : v == null ? "" : String(v);
const nDate = v => { const d = nTxt(v).slice(0,10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; };
const subjFromName = v => { if (typeof v === "string" && /^\s*\[/.test(v)) { try { v = JSON.parse(v); } catch {} } const t = nTxt(Array.isArray(v) ? v[0] : v).trim().toLowerCase(); if (!t) return ""; const hit = SUBJECTS.find(x => x.id === t || x.n.toLowerCase().startsWith(t) || t.startsWith(x.n.toLowerCase().split(" ")[0])); return hit ? hit.id : ""; };
async function syncNotion(){
  if (notionBusy) return;
  const st = $("notionStatus");
  if (!mcp) { st.textContent = "Notion sync isn't available in this view. Open the dashboard on claude.ai."; return; }
  if (!db) { st.textContent = "Sign in on claude.ai to sync."; return; }
  notionBusy = true; $("notionSync").disabled = true; st.textContent = "Syncing from Notion…";
  const before = model().xp, writes = [], notes = [];
  try {
    // 1) lessons marked Done
    const L = await nq(NOTION.lessons, {filter:{type:"group", operator:"and", filters:[{type:"property", property:"Status", propertyType:"status", operator:"status_is", value:{type:"is_option", value:"Done"}}]}});
    const haveLesson = new Set(logs.filter(l => l.kind === "study" && l.lesson).map(l => l.lesson));
    L.rows.forEach(r => { const id = nTxt(r["Lesson ID"]).trim(); if (!id || haveLesson.has(id)) return; haveLesson.add(id);
      const les = lessonById(id), sub = les ? les.subject : subjFromName(r.Subject); if (!SUBJ[sub]) return;
      const mins = Math.max(1, Math.round(+nTxt(r.Minutes) || (les && +les.minutes) || 15));
      writes.push({kind:"study", date:nDate(r["date:Date done:start"]) || today(), subject:sub, minutes:mins, lesson:id, note:(`lesson ${id}: ` + (nTxt(r.Notes).trim() || "via Notion")).slice(0,240), source:"notion"}); });
    if (L.more) notes.push("more than 100 Done lessons: run sync again for the rest");
    // 2) reading list: Finished
    const R = await nq(NOTION.reading);
    const haveTitle = new Set(logs.filter(l => l.kind === "finished").map(l => String(l.title||"").trim().toLowerCase()));
    R.rows.forEach(r => { if (nTxt(r.Status) !== "Finished") return; const title = nTxt(r.Title).trim(); if (!title || haveTitle.has(title.toLowerCase())) return; haveTitle.add(title.toLowerCase());
      writes.push({kind:"finished", date:nDate(r["date:Finished on:start"]) || today(), title:title.slice(0,120), type:nTxt(r.Type) || "Book", subject:subjFromName(r.Subject), takeaway:nTxt(r.Takeaway).slice(0,280), source:"notion"}); });
    { const safeUrl = u => typeof u === "string" && /^https:\/\//.test(u) ? u : "";
      const listItems = R.rows.map(r => ({title:nTxt(r.Title).trim().slice(0,120), author:nTxt(r.Author).trim().slice(0,80), type:nTxt(r.Type), status:nTxt(r.Status), subject:subjFromName(r.Subject), pagesRead:+nTxt(r["Pages read"]) || 0, totalPages:+nTxt(r["Total pages"]) || 0, takeaway:nTxt(r.Takeaway).slice(0,280), finished:nDate(r["date:Finished on:start"]), url:safeUrl(r.url)})).filter(x => x.title);
      readingList = {kind:"readinglist", items:listItems, more:R.more, syncedAt:new Date().toISOString()};
      if (uid) { try { await db.collection(MINE).doc("readinglist").set(readingList); } catch {} } }
    // 3) weekly reflections
    const W = await nq(NOTION.reflections);
    const haveWeek = new Set(logs.filter(l => l.kind === "reflection").map(l => weekOf(l.date)));
    W.rows.forEach(r => { const d = nDate(r["date:Week of:start"]); const wins = nTxt(r.Wins).trim(), nx = nTxt(r["Next week"]).trim(); if (!d || (!wins && !nx)) return; const wk = weekOf(d); if (haveWeek.has(wk)) return; haveWeek.add(wk);
      writes.push({kind:"reflection", date:d, wins:wins.slice(0,400), next:nx.slice(0,300), source:"notion"}); });
    // 4) Spanish vocab: counts only
    const V = await nq(NOTION.vocab);
    vocabStat = {total:V.rows.length, known:V.rows.filter(r => nTxt(r.Known) === "__YES__").length, more:V.more};
    for (const w of writes) { const doc = {...w, createdAt:new Date().toISOString()}; const ref = await db.collection("log").add(doc); if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc}); }
    const m = render(), g = m.xp - before;
    const c = k => writes.filter(w => w.kind === k).length;
    st.textContent = `Synced just now: ${c("study")} lesson${c("study")===1?"":"s"}, ${c("finished")} finished, ${c("reflection")} reflection${c("reflection")===1?"":"s"} added` + (writes.length ? "" : " (nothing new)") + `. Books: ${readingList.items.filter(x => x.status === "Reading").length} reading, ${readingList.items.filter(x => x.status === "Want").length} up next. Spanish vocab: ${vocabStat.known}/${vocabStat.total}${vocabStat.more ? "+" : ""} known.` + (notes.length ? " Note: " + notes.join("; ") + "." : "");
    if (g > 0) toast(`+${g} XP from Notion`);
  } catch (err) {
    const code = err && err.code;
    st.textContent = code === "not_granted" || code === "server_not_connected" ? "Connect Notion on claude.ai and allow this page to use it, then try again."
      : code === "rate_limited" ? "Notion is busy. Try again in a minute."
      : `Notion sync failed${code ? " ("+code+")" : ""}. ${writes.length ? "Nothing partial was lost; run it again." : "Try again."}`;
    render();
  } finally { notionBusy = false; $("notionSync").disabled = false; }
}
$("notionSync").addEventListener("click", syncNotion);
let ratings = {}; // area -> doc, from shared/rating-<area>
const RATE_AREAS = {
  gym: {title:"Coach rating · body & fitness", subs:["Strength for your bodyweight","Running fitness","Body composition","Muscle balance","Posture","Consistency"],
    needs:"Needs this week's body photos (front, side, back), a few logged gym sessions and your first 5 km time trial (Thu 13 Feb). Until then any score would be a guess."},
};
function renderRating(area){
  const A = RATE_AREAS[area], r = ratings[area], el = $("rate-"+area);
  const num = v => Number.isFinite(+v) && v !== null && v !== "" ? +v : null;
  let h = `<div class="head"><h2>${esc(A.title)}</h2><span class="chip${r ? " ok" : ""}">${r && r.date ? "Rated "+esc(fmtDate(r.date)) : "Pending"}</span></div>`;
  if (!r) {
    h += `<p class="small" style="margin:0 0 10px"><b>Pending: needs photos and data.</b> ${esc(A.needs)} Your coach fills this in from your real photos and logs, brutally honest, dated, and re-rated about monthly.</p>`;
    h += `<div class="scores">${A.subs.map(s => `<div class="sc"><span>${esc(s)}</span><span class="v muted">–</span><div class="bar"><i style="width:0"></i></div></div>`).join("")}</div>`;
  } else {
    const o = num(r.overall), pv = num(r.prev);
    h += `<div class="overall">${o !== null ? `<b>${o.toFixed(1)}</b><span class="of">/ 10</span>` : ""}${o !== null && pv !== null ? `<span class="chip${o >= pv ? " ok" : " warn"}">${o >= pv ? "+" : ""}${(o-pv).toFixed(1)} since last</span>` : ""}${r.headline ? `<span class="small">${esc(r.headline)}</span>` : ""}</div>`;
    const sc = Array.isArray(r.scores) ? r.scores : [];
    if (sc.length) h += `<div class="scores">${sc.map(x => { const v = num(x.score); return `<div class="sc"><span>${esc(x.name||"")}</span><span class="v${v === null ? " muted" : ""}">${v === null ? "pending" : v.toFixed(1)}</span><div class="bar"><i style="width:${v === null ? 0 : Math.max(0, Math.min(100, v*10))}%"></i></div>${x.note ? `<span class="n">${esc(x.note)}</span>` : ""}</div>`; }).join("")}</div>`;
    const list = (t, a) => Array.isArray(a) && a.length ? `<div><h3>${t}</h3><ul>${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
    h += `<div class="cols">${list("Strengths now", r.strengths)}${list("Fix next", r.improvements)}${r.potential ? `<div><h3>Realistic potential</h3><p class="small" style="margin:6px 0 0">${esc(r.potential)}</p></div>` : ""}</div>`;
    const hs = Array.isArray(r.history) ? r.history.filter(x => x && Number.isFinite(+x.overall)).sort((a,b) => a.date < b.date ? -1 : 1) : [];
    if (hs.length >= 2) h += `<div style="margin-top:12px"><h3>Rating history</h3><div class="trend" style="border:none;padding:0">${spark(hs.map(x => +x.overall), {minSpan:2, aria:"Rating history"})}<span class="small muted">${hs.map(x => `${esc(fmtDate(x.date))}: ${(+x.overall).toFixed(1)}`).join(" · ")}</span></div></div>`;
    if (r.basis) h += `<p class="small muted" style="margin:10px 0 0">Based on: ${esc(r.basis)}</p>`;
  }
  h += `<p class="small muted" style="margin:10px 0 0">Scores against standards for a recreational runner training for a sub-3:30 marathon, not against bodybuilders.</p>`;
  el.innerHTML = h;
}
function lookToggle(id, label, on, xp){
  return `<button type="button" class="tog" data-look="${id}" aria-pressed="${on}"${db ? "" : " disabled"}><span class="box">${on ? "✓" : ""}</span>${esc(label)}<span class="x">${xp ? "+"+xp : ""}</span></button>`;
}
const POSES = [{id:"front", t:"Front"}, {id:"side", t:"Side"}, {id:"back", t:"Back"}];
let cmpPose = "front", pendingPose = null, photoBusy = false;
const blobUrl = id => assets && assets.url ? assets.url(id) : "/_blob/" + encodeURIComponent(id);
const wkLabel = n => `Week ${n} · ${fmtDate(addDays(PLAN_START,(n-1)*7))}`;
function photoImg(x, alt){ return x && /^[A-Za-z0-9_-]{8,64}$/.test(x.id) ? `<img src="${blobUrl(x.id)}" alt="${esc(alt)}" loading="lazy">` : ""; }
function renderPhotos(){
  const t = today(), w = weekOf(t), cur = photos[w] || {};
  const can = !!(db && assets && uid);
  $("photoChip").textContent = POSES.every(p => cur[p.id]) ? "This week done" : `${POSES.filter(p => cur[p.id]).length}/${POSES.length} this week`;
  $("photoChip").className = "chip" + (POSES.every(p => cur[p.id]) ? " ok" : "");
  $("photoSlots").innerHTML = POSES.map(p => `<button type="button" class="pslot${cur[p.id] ? " has" : ""}" data-pose="${p.id}"${can ? "" : " disabled"} aria-label="${cur[p.id] ? "Replace" : "Add"} ${p.t.toLowerCase()} photo">${cur[p.id] ? photoImg(cur[p.id], p.t+" photo, week "+w) : `+ ${p.t}`}<span class="lab">${p.t}</span></button>`).join("");
  if (can && /^Photo(s need| storage isn't)/.test($("photoMsg").textContent)) $("photoMsg").textContent = "";
  if (!can) $("photoMsg").textContent = !db ? "Photos need you signed in on claude.ai." : "Photo storage isn't available in this view. Open the dashboard on claude.ai as its owner.";
  const weeks = Object.keys(photos).map(Number).filter(n => POSES.some(p => photos[n][p.id])).sort((a,b) => a-b);
  const opts = sel => weeks.map(n => `<option value="${n}"${n===sel?" selected":""}>${esc(wkLabel(n))}</option>`).join("");
  const A = $("cmpA"), B = $("cmpB");
  let a = A.value === "" ? weeks[0] : +A.value, b = B.value === "" ? weeks[weeks.length-1] : +B.value;
  if (!weeks.includes(a)) a = weeks[0]; if (!weeks.includes(b)) b = weeks[weeks.length-1];
  A.innerHTML = opts(a); B.innerHTML = opts(b); A.disabled = B.disabled = weeks.length < 1;
  $("cmpPose").innerHTML = POSES.map(p => `<button type="button" data-cp="${p.id}" aria-selected="${p.id===cmpPose}">${p.t}</button>`).join("");
  const fig = (n, lbl) => { const has = n !== undefined && n !== null, x = has && photos[n] && photos[n][cmpPose]; return `<figure><div class="ph">${x ? photoImg(x, `${cmpPose} ${lbl}`) : "No photo for this pose"}</div><figcaption>${has ? esc(wkLabel(n)) : ""}${has && n === b && a !== b ? ` · ${dayDiff(addDays(PLAN_START,(a-1)*7), addDays(PLAN_START,(b-1)*7))/7} week${dayDiff(addDays(PLAN_START,(a-1)*7), addDays(PLAN_START,(b-1)*7))/7 === 1 ? "" : "s"} later` : ""}</figcaption></figure>`; };
  $("cmpView").innerHTML = weeks.length ? fig(a,"before") + fig(b,"after") : `<div class="empty small" style="grid-column:1/-1">Your first set goes in this week. From next week you can put any two weeks side by side.</div>`;
  const tl = weeks.filter(n => photos[n][cmpPose]);
  $("photoTimeline").innerHTML = tl.length ? tl.map(n => `<figure><div class="ph">${photoImg(photos[n][cmpPose], `${cmpPose} week ${n}`)}</div><figcaption>W${n} · ${esc(parse(photos[n][cmpPose].date).toLocaleDateString("en-GB",{day:"numeric",month:"short"}))}</figcaption></figure>`).join("") : `<div class="small muted">Every week's ${esc((POSES.find(p => p.id === cmpPose)||{t:""}).t.toLowerCase())} photo lines up here.</div>`;
}
async function shrinkImage(file){
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation:"from-image"}); } catch { bmp = null; }
  if (!bmp) { if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size < 20e6) return file; throw {code:"decode"}; }
  const max = 1600, k = Math.min(1, max/Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej({code:"decode"}), "image/jpeg", 0.85));
}
$("photoSlots").addEventListener("click", e => {
  const b = e.target.closest("button[data-pose]"); if (!b || b.disabled || photoBusy) return;
  pendingPose = b.dataset.pose; $("photoFile").value = ""; $("photoFile").click();
});
$("photoFile").addEventListener("change", async e => {
  const file = e.target.files && e.target.files[0]; if (!file || !pendingPose || !assets || !db || !uid) return;
  const pose = pendingPose, w = weekOf(today()), t = today(), before = model().xp;
  photoBusy = true; $("photoMsg").textContent = "Uploading…";
  try {
    const blob = await shrinkImage(file);
    const up = await assets.upload(blob);
    const ref = db.collection(MINE).doc("photos-w"+w);
    const prev = photos[w] || {};
    const data = {kind:"photos", week:w}; POSES.forEach(p => { if (prev[p.id]) data[p.id] = prev[p.id]; });
    data[pose] = {id:up.id, date:t};
    await ref.set(data);
    const old = prev[pose] && prev[pose].id;
    photosOwn[w] = {id:"photos-w"+w, ...data}; mergePhotos();
    if (old && old !== up.id) assets.delete(old).catch(() => {});
    $("photoMsg").textContent = `${(POSES.find(p => p.id === pose)||{t:"Photo"}).t} photo saved.`;
    const m = render(); if (m.xp > before) toast(`+${m.xp - before} XP · full set this week`);
  } catch (err) {
    const c = err && err.code;
    $("photoMsg").textContent = c === "decode" ? "Couldn't read that photo. Try a JPEG or PNG (on iPhone, pick it from Photos rather than Files)." :
      c === "too_large" ? "That photo is too big even after shrinking. Try a smaller one." :
      c === "quota_or_state" ? "Photo storage is full. Delete old weeks' photos to make room." :
      c === "rate_limited" ? "Too many uploads at once. Wait a moment and try again." :
      c === "not_granted" || c === "capability_disabled" ? "Photo storage isn't available in this view." :
      "Upload failed. Check your connection and try again.";
  } finally { photoBusy = false; pendingPose = null; }
});
$("mForm").addEventListener("submit", async e => {
  e.preventDefault(); if (!db) { toast("Sign in on claude.ai to save."); return; }
  const f = Object.fromEntries(new FormData(e.target).entries()), doc = {kind:"physique", date:today(), createdAt:new Date().toISOString()};
  ["waist","chest","arm"].forEach(k => { if (f[k] !== "" && Number.isFinite(+f[k])) doc[k] = +f[k]; });
  if (!doc.waist && !doc.chest && !doc.arm) { toast("Add at least one measurement."); return; }
  const before = model().xp;
  try { const ref = await db.collection("log").add(doc); if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc}); e.target.reset();
    const m = render(), g = m.xp - before; toast(g > 0 ? `+${g} XP` : "Measurements saved", ref.id); }
  catch { toast("Couldn't save that. Try again."); }
});
$("cmpA").addEventListener("change", renderPhotos);
$("cmpB").addEventListener("change", renderPhotos);
$("cmpPose").addEventListener("click", e => { const b = e.target.closest("button[data-cp]"); if (!b) return; cmpPose = b.dataset.cp; renderPhotos(); });

let calMonth = null; // "YYYY-MM"
function monthStats(m, ym){
  const [y,mo] = ym.split("-").map(Number), n = new Date(y, mo, 0).getDate(), t = today();
  const ciBy = {}; m.checkins.forEach(c => ciBy[c.date] = c);
  const habits = [{id:"sleep", s:"Sleep 7h 30m+"}].concat(LOOK_DAILY);
  const calNote = $("calNote"); if (calNote) calNote.textContent = `Each day shows how many of the ${habits.length} habits you hit (${LOOK_DAILY.length} ticks + sleep of 7h 30m or more from your check-in).`;
  const hit = (d, id) => id === "sleep" ? !!(ciBy[d] && +ciBy[d].sleep >= 7.5) : !!(m.looks[d] && m.looks[d].set.has(id));
  const days = []; for (let i=1;i<=n;i++){ const d = `${ym}-${pad(i)}`; days.push({d, fut: d > t, pre: d < SEASON_START, n: habits.filter(h => hit(d,h.id)).length}); }
  const counted = days.filter(x => !x.fut && !x.pre);
  const per = habits.map(h => ({s:h.s, done: counted.filter(x => hit(x.d,h.id)).length, of: counted.length}));
  return {days, per, habits, counted, y, mo};
}
function renderLookMonth(m){
  const t = today(); if (!calMonth) calMonth = t.slice(0,7);
  const st = monthStats(m, calMonth), first = parse(calMonth+"-01");
  $("calTitle").textContent = first.toLocaleDateString("en-GB",{month:"long",year:"numeric"});
  $("calNext").disabled = calMonth >= t.slice(0,7);
  $("calPrev").disabled = calMonth <= SEASON_START.slice(0,7);
  let h = `<div class="cal">${["M","T","W","T","F","S","S"].map(x => `<span class="dh">${x}</span>`).join("")}`;
  for (let i=0;i<(first.getDay()+6)%7;i++) h += `<span class="c e"></span>`;
  st.days.forEach((x,i) => {
    const k = st.habits.length, lvl = x.n === 0 ? "" : x.n >= k ? "l3" : x.n >= k/2 ? "l2" : "l1";
    h += `<span class="c ${x.fut || x.pre ? "fut" : lvl}${x.d === t ? " today" : ""}" title="${esc(fmtDate(x.d))}: ${x.n}/${k}"><b>${i+1}</b>${x.fut || x.pre ? "" : x.n}</span>`;
  });
  $("lookCal").innerHTML = h + `</div>`;
  // per-habit monthly %, vs previous month
  const prevYm = (() => { const d = new Date(st.y, st.mo-2, 1); return d.getFullYear()+"-"+pad(d.getMonth()+1); })();
  const prev = prevYm >= SEASON_START.slice(0,7) ? monthStats(m, prevYm) : null;
  if (!st.counted.length){ $("lookMonth").innerHTML = `<div class="empty small">No days to count in this month yet.</div>`; return; }
  const all = st.per.reduce((s,p) => s+p.done, 0)/(st.per.length*st.counted.length)*100;
  const allPrev = prev && prev.counted.length ? prev.per.reduce((s,p) => s+p.done, 0)/(prev.per.length*prev.counted.length)*100 : null;
  let b = `<div class="small" style="margin-bottom:10px"><b class="num" style="font-size:22px">${all.toFixed(0)}%</b> of habits hit over ${st.counted.length} day${st.counted.length===1?"":"s"}${allPrev !== null ? ` · last month ${allPrev.toFixed(0)}%` : ""}</div><div class="hbars">`;
  st.per.forEach(p => { const pc = p.of ? p.done/p.of*100 : 0; b += `<div class="hbar"><span>${esc(p.s)}</span><span class="t"><i style="width:${pc}%"></i></span><span class="num small">${p.done}/${p.of}</span></div>`; });
  $("lookMonth").innerHTML = b + `</div>`;
}
const POSTURE = [
  {n:"Chin tucks", r:"2 × 10, hold 3 s", w:"Pulls a forward head back over your shoulders."},
  {n:"Wall angels", r:"2 × 10 slow", w:"Opens the chest and trains the upper back to hold your shoulders down and back."},
  {n:"Thoracic extension over a chair back or rolled towel", r:"1 min", w:"Undoes desk and phone rounding in the upper back."},
  {n:"Prone Y-T raises (lying face down)", r:"2 × 8 each", w:"Bodyweight version of band pull-aparts: strengthens the muscles that hold your shoulders back."},
  {n:"Hip flexor stretch (half-kneeling, squeeze glute)", r:"30 s / side", w:"Running tightens the front of the hip, which tilts the pelvis and shows as a swayback."},
  {n:"Doorway chest stretch", r:"30 s / side", w:"Lets the shoulders sit back without forcing them."},
];
const POSTURE_PER_WEEK = 5;
const STRETCH = [
  {n:"Calf stretch (wall, straight then bent knee)", r:"30–45 s each leg", w:"Calves and Achilles take the most load in running."},
  {n:"Hamstring stretch (heel on a low step, hinge forward)", r:"30–45 s each leg", w:"Eases the back of the thigh after the run."},
  {n:"Quad stretch (standing, heel to glute)", r:"30–45 s each leg", w:"Front of the thigh; keep knees together."},
  {n:"Hip flexor stretch (half-kneeling lunge, squeeze glute)", r:"30–45 s each side", w:"Opens the front of the hip that tightens from running and sitting."},
  {n:"Glute stretch (figure-four, lying or seated)", r:"30–45 s each side", w:"Outer hip and glute."},
];
const MOBILITY = [
  {n:"Foam roll calves", r:"1–2 min each", w:"Slow passes; pause on tight spots. Avoid rolling directly on the Achilles."},
  {n:"Foam roll quads and IT band area (outer thigh)", r:"1–2 min each", w:"Ease into it; it should feel firm, not sharp."},
  {n:"Foam roll glutes", r:"1 min each side", w:"Sit on the roller, cross one ankle over the other knee."},
  {n:"Foam roll upper back", r:"1–2 min", w:"Hands behind head, roll mid to upper back only (not the lower back)."},
  {n:"Hip circles (standing or on all fours)", r:"10 each way, each leg", w:"Moves the hip through its full range."},
  {n:"World's greatest stretch", r:"5 each side", w:"Lunge, elbow to instep, rotate arm to the sky. Hips, hamstrings and upper back in one move."},
];
const isRestDay = p => !p.run && !p.gym;
function recWeek(m, w){
  const start = addDays(PLAN_START,(w-1)*7), wp = weekPlan(w); let sv = 0, mv = 0, mg = 0;
  for (let i=0;i<7;i++){ const d = addDays(start,i); if (d < SEASON_START) continue;
    const R = m.recs[d]; if (R && R.set.has("stretch")) sv++; if (R && R.set.has("mobility")) mv++; if (isRestDay(wp[i])) mg++; }
  return {sv, sg:targets(w).runs, mv, mg};
}
function recToggle(id, label, on, xp){
  return `<button type="button" class="tog" data-rec="${id}" aria-pressed="${on}"${db ? "" : " disabled"}><span class="box">${on ? "✓" : ""}</span>${esc(label)}<span class="x">${on ? "tap to undo" : "+"+xp}</span></button>`;
}
function renderSignals(m){
  const t = today(), days = []; for (let i = 29; i >= 0; i--) days.push(addDays(t, -i));
  const ref = (k, a, b) => { const v = health && health.days ? Object.entries(health.days).filter(([d,x]) => d >= a && d <= b && Number.isFinite(+x[k])).map(([d,x]) => +x[k]) : []; return v.length >= 5 ? median(v) : null; };
  const card = (label, k, unit, dec, goodUp, hint) => {
    const F = k === "sleep" ? fmtSleep : v => v.toFixed(dec)+unit, FD = k === "sleep" ? fmtSleepD : v => `${v > 0 ? "+" : ""}${v.toFixed(dec)}${unit}`;
    const vals = days.map(d => dayVal(d, k)), wk = vals.slice(23).filter(v => v != null), have = vals.filter(v => v != null);
    const avg = wk.length ? wk.reduce((x,y) => x+y, 0)/wk.length : null, lastI = vals.map((v,i) => v != null ? i : -1).filter(i => i >= 0).pop();
    const summer = ref(k, "2025-02-01", "2025-02-28");
    const big = avg != null ? F(avg) : lastI != null ? F(vals[lastI]) : "–";
    let sub = avg != null ? `7-day avg · ${wk.length} day${wk.length===1?"":"s"} logged` : lastI != null ? `last reading, ${fmtDate(days[lastI])}` : hint;
    if (k === "sleep") { const sc = days.map(d => { const c = logs.find(l => l.kind === "checkin" && l.date === d); return c && c.sleepScore != null && c.sleepScore !== "" && Number.isFinite(+c.sleepScore) ? +c.sleepScore : null; }), s7 = sc.slice(23).filter(v => v != null);
      if (s7.length) sub += ` · score ${Math.round(s7.reduce((a,b) => a+b, 0)/s7.length)}/100${s7.length > 1 ? " avg" : ""}`; }
    const cmp = summer != null && (avg != null || lastI != null) ? (() => { const x = (avg != null ? avg : vals[lastI]) - summer; return `<span class="d ${Math.abs(x) < Math.pow(10,-dec)/2 ? "" : (x > 0) === goodUp ? "up" : "down"}">${FD(x)} vs your February median (${F(summer)})</span>`; })() : "";
    return `<div class="trend"><span class="l">${esc(label)}</span><b>${big}</b><span class="d">${esc(sub)}</span>${cmp}${have.length >= 2 ? spark(vals, {aria:label+", last 30 days", minSpan: k === "sleep" ? 1 : 4}) : `<span class="small muted" style="margin-top:4px">${have.length ? "1 reading in 30 days" : "No readings in 30 days"}. Wear the watch overnight and add the numbers in the check-in.</span>`}</div>`;
  };
  const voDates = new Set([...(health && health.days ? Object.keys(health.days) : []), ...logs.filter(l => (l.kind === "vo2" || l.kind === "checkin") && +l.vo2 > 0).map(l => l.date)]);
  const vo = [...voDates].sort().map(d => [d, dayVal(d, "vo2")]).filter(x => x[1] != null);
  const voL = vo[vo.length-1], voDue = !voL || dayDiff(voL[0], t) >= 7;
  const voBtn = `<button type="button" class="mini" data-log="vo2" style="justify-self:start;align-self:end;margin-top:6px">${voDue ? "Log this week's VO2 max" : "Log VO2 max"}</button>`;
  const voCard = (() => { const first26 = vo.find(([d]) => d >= "2025-02-01"), x = voL && first26 && first26 !== voL ? voL[1] - first26[1] : null;
    return `<div class="trend"><span class="l">VO2 max · Apple estimate</span><b>${voL ? voL[1].toFixed(1) : "–"}</b><span class="d${voDue ? " down" : ""}">${voL ? `ml/kg/min · ${esc(fmtDate(voL[0]))}${voDue ? " · due this week" : ""}` : "not logged yet · weekly"}</span>${x != null ? `<span class="d ${x >= 0 ? "up" : "down"}">${x > 0 ? "+" : ""}${x.toFixed(1)} since ${esc(fmtDate(first26[0]))} (${first26[1].toFixed(1)})</span>` : ""}${vo.filter(([d]) => d >= "2025-02-01").length >= 2 ? spark(vo.filter(([d]) => d >= "2025-02-01").map(v => v[1]), {aria:"VO2 max since February", minSpan:4}) : ""}${voBtn}</div>`; })();
  $("recSignals").innerHTML = card("Sleep", "sleep", " h", 1, true, "aim for 8h") + card("HRV", "hrv", " ms", 0, true, "higher is better · Apple Watch") + card("Resting HR", "rhr", " bpm", 0, false, "lower is better · Apple Watch") + voCard
    + `<div class="small muted" style="grid-column:1/-1">${health ? `Includes your Apple Health history (export of ${esc(fmtDate(String(health.exportedAt||"").slice(0,10) || today()))}); check-in numbers take priority on the same day. Gaps are days the watch wasn't worn.` : "Values come from your morning check-ins."}</div>`;
}
function renderRecovery(m){
  renderSignals(m);
  const t = today(), w = weekOf(t), wp = weekPlan(w)[dowIdx(t)], R = m.recs[t], set = R ? R.set : new Set(), rw = recWeek(m, w);
  $("recChip").textContent = `Stretch ${rw.sv}/${rw.sg} · mobility ${rw.mv}/${rw.mg}`;
  $("recChip").className = "chip" + (rw.sv >= rw.sg && rw.mv >= rw.mg ? " ok" : "");
  const todays = [];
  if (wp.run || m.season.some(r => r.date === t) || set.has("stretch")) todays.push(recToggle("stretch", "Post-run stretch (5 min)", set.has("stretch"), XP.stretch));
  if (isRestDay(wp) || set.has("mobility")) todays.push(recToggle("mobility", "Foam roll + mobility (10–15 min)", set.has("mobility"), XP.mobility));
  $("recToday").innerHTML = todays.length ? todays.join("") : `<span class="small muted">Nothing scheduled today: recovery work is after runs (${daysWhere(d => d.run)}) and on rest days (${daysWhere(isRestDay)}).</span>`;
  const list = a => `<div class="ex">${a.map(x => `<div><b>${esc(x.n)}</b><span class="r">${esc(x.r)}</span><span class="why">${esc(x.w)}</span></div>`).join("")}</div>`;
  $("recInfo").innerHTML = `<div><h3>After every run · 5 min</h3>${list(STRETCH)}<p class="small muted" style="margin:10px 0 0">Do it straight after the run, before lifting. Gentle tension, no bouncing, no pain.</p></div><div><h3>Rest days (${daysWhere(isRestDay)}) · 10–15 min</h3>${list(MOBILITY)}<p class="small muted" style="margin:10px 0 0">No foam roller yet? Do the hip circles and world's greatest stretch, and tick it anyway. Sharp or worsening pain is a stop sign, not something to roll out.</p></div>`;
}
function renderPosture(m){
  const t = today(), L = m.looks[t], done = !!(L && L.set.has("posture"));
  const w = weekOf(t), start = addDays(PLAN_START,(w-1)*7);
  let n = 0; for (let i=0;i<7;i++){ const d = addDays(start,i); if (m.looks[d] && m.looks[d].set.has("posture")) n++; }
  $("postureChip").textContent = `${n}/${POSTURE_PER_WEEK} this week` + (done ? " · done today" : "");
  $("postureChip").className = "chip" + (n >= POSTURE_PER_WEEK ? " ok" : "");
  $("posture").innerHTML = `<p class="small" style="margin:0 0 10px">At home, 6–8 minutes, no equipment. Aim for <b>5 days a week</b>; every day is better. Tick <b>Posture routine</b> above when it's done.</p><div class="ex">${POSTURE.map(x => `<div><b>${esc(x.n)}</b><span class="r">${esc(x.r)}</span><span class="why">${esc(x.w)}</span></div>`).join("")}</div><p class="small muted" style="margin:10px 0 0">The strength work you already do (rows, pull-ups, RDLs) does most of the long-term work; this routine undoes the daily slouch.</p>`;
}
function renderLooks(m){
  const t = today(), L = m.looks[t], set = L ? L.set : new Set();
  const w = weekOf(t), wkStart = addDays(PLAN_START,(w-1)*7);
  const weekSet = new Set(); for (let i=0;i<7;i++){ const x = m.looks[addDays(wkStart,i)]; if (x) x.set.forEach(v => weekSet.add(v)); }
  const ret = LOOK_ALL.filter(h => !LOOK_DAILY.includes(h));
  $("lookToday").innerHTML = (LOOK_DAILY.length ? LOOK_DAILY.map(i => lookToggle(i.id, i.t, set.has(i.id), NO_XP_LOOK.has(i.id) ? 0 : XP.lookDaily)).join("") : `<div class="empty small">Every daily habit is on autopilot.</div>`)
    + `<div class="small muted" style="margin-top:6px">${ret.length ? `On autopilot, no longer tracked: ${esc(ret.map(h => h.s).join(", "))}. ` : ""}A habit you tick ${RETIRE_DAYS} days in a row retires from this list automatically.</div>`;
  $("lookWeek").innerHTML = LOOK_WEEKLY.map(i => weekSet.has(i.id) && !set.has(i.id)
      ? `<span class="tog" aria-pressed="true"><span class="box">✓</span>${esc(i.t)}<span class="x">done this week</span></span>`
      : lookToggle(i.id, i.t, set.has(i.id), XP.lookWeekly)).join("")
    + (m.haircuts.some(h => h.date === t)
      ? `<button type="button" class="tog" id="haircutBtn" aria-pressed="true"${db ? "" : " disabled"}><span class="box">✓</span>Haircut logged today<span class="x">tap to undo</span></button>`
      : `<button type="button" class="tog" id="haircutBtn" aria-pressed="false"${db ? "" : " disabled"}><span class="box"></span>Got a haircut today<span class="x">+${XP.haircut}</span></button>`);
  const doneToday = LOOK_DAILY.filter(i => set.has(i.id)).length;
  $("lookSub").textContent = `${doneToday}/${LOOK_DAILY.length} done today`;
  renderLookMonth(m);
  renderPosture(m);
  renderPhotos();
  // stats
  const hc = m.haircuts[0], since = hc ? dayDiff(hc.date, t) : null;
  const st = [
    {b: since != null ? since+" d" : "–", l: since != null ? `since haircut${since > 42 ? " · overdue" : since > 28 ? " · book one soon" : ""}` : "since haircut (log your next one)"},
  ];
  $("lookStats").innerHTML = `<div class="lstat">${st.map(x => `<div><b>${esc(x.b)}</b><span class="small muted">${esc(x.l)}</span></div>`).join("")}</div>`;
}

function renderChart(m){
  const w0 = weekOf(SEASON_START), last = Math.max(4, m.curWeek), first = Math.max(w0, last-11);
  const ws = []; for (let w=first; w<=last; w++) ws.push(w);
  const maxV = Math.max(20, ...ws.map(w => Math.max((m.weeks[w]||{}).km||0, PLAN_KM[w]||0)));
  const top = Math.ceil(maxV/10)*10;
  const W = chartW($("chart")), H = 230, l = 34, r = 8, t = 10, b = 26;
  const bw = (W-l-r)/ws.length;
  const Y = v => t + (1 - v/top)*(H-t-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-height:260px" role="img" aria-label="Weekly kilometres, done versus plan">`;
  for (let v=0; v<=top; v+=top/4){ s += `<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(v)+3}" text-anchor="end">${v}</text>`; }
  ws.forEach((w,i) => {
    const ww = Math.min(64, bw*0.7), x = l + i*bw + (bw-ww)/2, km = (m.weeks[w]||{}).km || 0, pk = PLAN_KM[w];
    if (pk) s += `<rect x="${x}" y="${Y(pk)}" width="${ww}" height="${Y(0)-Y(pk)}" rx="3" fill="none" stroke="var(--edge)"/>`;
    if (km > 0) s += `<rect x="${x+3}" y="${Y(km)}" width="${ww-6}" height="${Y(0)-Y(km)}" rx="3" fill="${w===m.curWeek?"var(--tram)":"var(--cobalt)"}"><title>Week ${w}: ${km.toFixed(1)} km</title></rect>`;
    s += `<text x="${x+ww/2}" y="${H-8}" text-anchor="middle">W${w}</text>`;
  });
  s += `</svg>`;
  const empty = !ws.some(w => (m.weeks[w]||{}).km > 0) ? `<div class="small muted">No runs this season yet. Bars fill in from Strava as you run.</div>` : "";
  $("chart").innerHTML = s + empty;
}

const TIER = ["Bronze","Silver","Gold"], TIER_COL = ["#b77f58","#b4b8c0","#dfc389"], TIER_FILL = ["url(#mBronze)","url(#mSilver)","url(#mGold)"];
const BADGE_AREAS = ["Running","Gym & body","Health & consistency","Habits","Mind","Secret"];
function badgeFamilies(m){
  const kg = curKg(m), F = (id, t, area, val, goals, d, mark, o) => ({id, t, area, val:Number.isFinite(val) ? val : 0, goals, d, mark, ...(o||{})});
  const lift = re => { let best = 0; Object.keys(m.lifts).forEach(k => { if (re.test(m.lifts[k].name)) m.lifts[k].sessions.forEach(x => { if (x.e1rm > best) best = x.e1rm; }); }); return best/kg; };
  const wkNums = Object.keys(m.weeks).map(Number).filter(n => n <= m.curWeek).sort((a,b) => a-b);
  const bestRun = ok => { let best = 0, run = 0, prev = null; wkNums.forEach(n => { if (ok(n)) { run = prev === n-1 ? run+1 : 1; prev = n; best = Math.max(best, run); } else { run = 0; prev = null; } }); return best; };
  const easyHr = m.season.filter(r => runDetails[r.id] && runDetails[r.id].avgHr && runDetails[r.id].avgHr <= 150).length;
  const recN = id => Object.values(m.recs).filter(R => R.set.has(id)).length;
  const trip = TRAVEL[0], camp = trip ? m.season.filter(r => r.date >= trip.from && r.date <= trip.to).length : 0;
  const vo2Weeks = new Set(logs.filter(l => (l.kind === "vo2" || l.kind === "checkin") && +l.vo2 > 0 && inSeason(l.date)).map(l => weekOf(l.date))).size;
  const photoWeeks = Object.values(photos).filter(ph => ph && POSES.some(p => ph[p.id])).length;
  const ms = mindStats(m), books = m.finished.filter(x => !x.type || /book/i.test(x.type)).length;
  const readDays = new Set(m.reading.filter(x => (+x.minutes||0) >= READ_DAILY_MIN || (+x.pages||0) >= READ_DAILY_PAGES).map(x => x.date)).size;
  const sorted = m.season.slice().sort((a,b) => a.date < b.date ? -1 : 1);
  const comeback = sorted.some((r,i) => i > 0 && dayDiff(sorted[i-1].date, r.date) >= 8) ? 1 : 0;
  const zen = wkNums.some(n => { const rs = m.season.filter(r => weekOf(r.date) === n && r.sec && r.km); return rs.length >= 3 && rs.every(r => r.sec/r.km >= 360); }) ? 1 : 0;
  const perfect = wkNums.some(n => { const w = m.weeks[n], tg = targets(n); return n < m.curWeek && w.runs >= tg.runs && w.gym >= tg.gym && w.checkins.size >= 7; }) ? 1 : 0;
  return [
    // running
    F("first","First Step","Running", m.season.length, [1], g => "First run of the plan", "M20 40 L32 26 L44 40"),
    F("long","Long Haul","Running", m.longest, [10,15,21.1,30], g => `A single run of ${g} km`, "M18 32 H46 M38 24 L46 32 L38 40", {names:["Double Digits","Long Haul","Halfway Hero","30 km Club"], unit:" km"}),
    F("week","Week Warrior","Running", m.bestWeekKm, [30,50], g => `A ${g} km week (when the plan builds there)`, "M18 42 V30 M28 42 V24 M38 42 V20 M48 42 V16", {names:["Week Warrior","Big Week"], unit:" km"}),
    F("season","Season km","Running", m.seasonKm, [100,500,1000], g => `${g} km this season`, "M20 32 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0", {names:["Century","Five Hundred","Thousand Club"], unit:" km"}),
    F("easy","Easy Does It","Running", easyHr, [5,20,50], g => `${g} runs with average heart rate 150 bpm or under`, "M16 36 Q24 24 32 36 T48 36", {how:"Counts season runs whose heart rate has loaded on the dashboard (Latest run card or the run's details)."}),
    F("cons","Consistent Runner","Running", wkNums.filter(n => targets(n).runs > 0 && m.weeks[n].runs >= targets(n).runs).length, [4,12,30], g => `${g} weeks with every planned run done`, "M18 44 L26 34 L34 40 L46 22"),
    F("rpe","Honest Effort","Running", m.runs.filter(r => r.rpe && inSeason(r.date)).length, [10,30,75], g => `Rate the effort of ${g} runs`, "M20 40 H44 M24 32 H40 M28 24 H36"),
    F("camp","Camp Runner","Running", camp, [3,6,9], g => `${g} runs during the training camp (28 Mar – 6 Apr)`, "M32 16 V48 M18 24 L46 40 M18 40 L46 24", {how:"New routes, hilly ground: run by heart rate, not pace."}),
    F("tt","Time Trialist","Running", m.tests.length, [1,3,6], g => g === 1 ? "Log a time trial" : `Log ${g} time trials or races`, "M32 20 a14 14 0 1 0 0.1 0 M32 24 V34 L38 38"),
    F("sub20","Sub-20","Running", Number.isFinite(m.best5) ? 1200/m.best5 : 0, [1], g => "A 5 km under 20:00 this season", "M22 22 H38 M30 22 V44", {pct:true}),
    F("pb","New PB","Running", (m.best5 < HIST["5k"] || m.best10 < HIST["10k"]) ? 1 : 0, [1], g => `Beat ${fmtT(HIST["5k"])} (5 km) or ${fmtT(HIST["10k"])} (10 km)`, "M32 16 L36 28 L48 28 L38 36 L42 48 L32 40 L22 48 L26 36 L16 28 L28 28 Z"),
    F("form","Sub-3:30 Form","Running", m.pred ? 3.5*3600/m.pred : 0, [1], g => "Latest test predicts under 3:30", "M18 40 Q32 12 46 40", {pct:true}),
    F("recov","Recovery Pro","Running", recN("stretch"), [10,30,75], g => `Post-run stretch ticked ${g} times`, "M20 44 Q32 16 44 44"),
    F("roll","Roller","Running", recN("mobility"), [5,20,50], g => `Rest-day foam roll + mobility ${g} times`, "M18 32 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M30 32 H46"),
    // gym
    F("iron","Iron Legs","Gym & body", m.gym.length, [1], g => "First gym session", "M16 32 H48 M20 24 V40 M44 24 V40"),
    F("gymreg","Gym Regular","Gym & body", m.gym.length, [25,100,200], g => `${g} gym sessions`, "M16 32 H48 M20 22 V42 M26 26 V38 M44 22 V42 M38 26 V38"),
    F("gymwk","Never Skip","Gym & body", bestRun(n => targets(n).gym > 0 && m.weeks[n].gym >= targets(n).gym), [2,4,8], g => `${g} weeks in a row with every planned gym session`, "M18 40 L26 32 L32 38 L46 22"),
    F("bench","Bench","Gym & body", lift(/bench/i), [0.75,1,1.25], g => `Bench press, estimated 1-rep max ${g}× bodyweight`, "M16 36 H48 M22 28 V44 M42 28 V44", {unit:"× bodyweight", dec:2}),
    F("squat","Squat","Gym & body", lift(/squat/i), [1,1.25,1.5], g => `Squat, estimated 1-rep max ${g}× bodyweight`, "M24 18 V30 L20 44 M40 18 V30 L44 44 M18 24 H46", {unit:"× bodyweight", dec:2}),
    F("dead","Deadlift","Gym & body", lift(/deadlift/i), [1.25,1.5,2], g => `Deadlift, estimated 1-rep max ${g}× bodyweight`, "M16 42 H48 M22 34 V48 M42 34 V48 M32 16 V40", {unit:"× bodyweight", dec:2}),
    F("mirror","Mirror Check","Gym & body", m.checks.length, [1], g => "First tape measurements", "M22 18 H42 V46 H22 Z M27 40 L37 24"),
    F("scale","On the Scale","Gym & body", new Set(m.weights.map(x => weekOf(x.date))).size, [4,12,26], g => `Weigh-ins in ${g} different weeks`, "M18 44 H46 L42 24 H22 Z M32 30 L36 36"),
    F("photo","Snapshot","Gym & body", photoWeeks, [4,12,26], g => `Progress photos in ${g} different weeks`, "M18 24 H46 V44 H18 Z M32 34 a5 5 0 1 0 0.1 0 M26 24 L28 20 H36 L38 24"),
    // health & consistency
    F("ci","Check-in streak","Health & consistency", m.bestCi, [7,30,100], g => `A ${g}-day check-in streak`, "M20 33 L28 41 L44 23", {names:["Habit Formed","Iron Habit","Unbreakable"], unit:" days"}),
    F("sleep","Sleep Champ","Health & consistency", m.checkins.filter(c => +c.sleep >= 7.5).length, [10,30,75], g => `${g} nights of 7h 30m or more`, "M38 18 a14 14 0 1 0 8 26 a11 11 0 0 1 -8 -26 Z"),
    F("watch","Data Nerd","Health & consistency", m.checkins.filter(c => +c.hrv > 0 && +c.rhr > 0).length, [7,30,90], g => `${g} check-ins with HRV and resting HR`, "M16 34 H24 L28 24 L34 44 L38 34 H48"),
    F("vo2","Engine Check","Health & consistency", vo2Weeks, [4,12,26], g => `VO2 max logged in ${g} different weeks`, "M32 18 a14 14 0 1 0 0.1 0 M32 32 L40 24"),
    F("full","Full House","Health & consistency", m.fullWeeks, [1,4,12], g => g === 1 ? "First full planned week" : `${g} full planned weeks`, "M18 44 V28 L32 18 L46 28 V44 Z"),
    // looks
    F("glow","Glow Week","Habits", lookRun(m, null), [7], g => "Every daily habit 7 days running", "M32 16 V22 M32 42 V48 M16 32 H22 M42 32 H48 M32 26 a6 6 0 1 0 0.1 0"),
    F("posture","Posture Pro","Habits", Object.values(m.looks).filter(L => L.set.has("posture")).length, [20,60,120], g => `Posture routine on ${g} days`, "M32 16 V48 M24 24 H40 M26 48 H38"),
    // mind
    F("study","Scholar","Mind", ms.totalMin/60, [10,50,100], g => `${g} hours of study`, "M18 24 L32 18 L46 24 L32 30 Z M24 28 V38 Q32 44 40 38 V28", {unit:" h", dec:1}),
    F("es","Español","Mind", ms.by.es ? ms.by.es.min/60 : 0, [10,50,150], g => `${g} hours of Spanish`, "M20 20 H44 V44 H20 Z M20 32 H44", {unit:" h", dec:1}),
    F("books","Bookworm","Mind", books, [1,5,12], g => g === 1 ? "Finish a book" : `Finish ${g} books`, "M20 18 H40 V46 H20 Z M26 18 V46"),
    F("read","Page Turner","Mind", readDays, [10,50,150], g => `Hit the reading goal on ${g} days`, "M16 22 Q24 18 32 22 Q40 18 48 22 V44 Q40 40 32 44 Q24 40 16 44 Z M32 22 V44"),
    F("journal","Curious Mind","Mind", m.learned.length, [10,50,150], g => `${g} 'things I learned'`, "M32 16 a10 10 0 0 1 6 18 V40 H26 V34 a10 10 0 0 1 6 -18 M27 46 H37"),
    F("reflect","Reflector","Mind", new Set(m.reflections.map(x => weekOf(x.date))).size, [4,12,26], g => `${g} weekly reflections`, "M20 20 H44 V36 L36 44 H20 Z"),
    // secret
    F("comeback","Comeback Kid","Secret", comeback, [1], g => "Get back out after a week or more without running", "M20 40 Q20 20 40 20 M34 14 L40 20 L34 26", {hidden:true}),
    F("zen","Zen Week","Secret", zen, [1], g => "A week of 3+ runs where every run stayed at easy pace (6:00 /km or slower)", "M18 38 Q32 20 46 38 M24 44 H40", {hidden:true}),
    F("perfect","Perfect Week","Secret", perfect, [1], g => "Every planned run and gym session, plus a check-in all 7 days", "M32 14 L36 28 L50 28 L39 36 L43 50 L32 41 L21 50 L25 36 L14 28 L28 28 Z", {hidden:true}),
    F("auto","Autopilot","Secret", Object.keys(LOOK_RETIRED).length, [1], g => "Keep a habit 30 days in a row so it retires", "M18 32 H46 M38 24 L46 32 L38 40 M18 24 V40", {hidden:true}),
    F("lvl10","Level Ten","Secret", levelOf(m.xp), [10], g => "Reach level 10", "M22 22 V44 M30 22 h12 v22 h-12 z", {hidden:true}),
    F("finish","Marathon Finisher","Secret", m.season.some(r => r.date === RACE && r.km >= 42) ? 1 : 0, [1], g => "Finish the goal marathon", "M16 44 L32 16 L48 44 Z M32 30 V38", {hidden:true}),
  ];
}
function badgesFor(m){
  return [].concat(...badgeFamilies(m).map(f => f.goals.map((g,i) => ({t: f.names ? f.names[i] : f.goals.length > 1 ? `${f.t} ${TIER[i]}` : f.t, d:f.d(g), v:Math.max(0, Math.min(1, f.val/g)), mark:f.mark, fam:f, tier: f.goals.length > 1 ? i : null, hidden:!!f.hidden}))));
}
const famLevel = f => f.goals.filter(g => f.val >= g).length;
const famName = f => { const k = famLevel(f); return f.names ? f.names[Math.max(0, k-1)] : f.t; };
const famVal = f => f.pct ? `${Math.round(Math.min(1, f.val)*100)}%` : `${f.dec ? f.val.toFixed(f.dec) : Math.floor(f.val).toLocaleString("en-GB")}${f.unit || ""}`;
const METALS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${[["mBronze","#e0ab84","#7d4e30"],["mSilver","#e6e8ec","#7f848d"],["mGold","#f6e3b4","#a88645"],["mPlain","#f3efe9","#a39d95"]].map(([id,a,b]) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("")}</defs></svg>`;
function renderBadges(badges){
  const fams = []; badges.forEach(b => { if (!fams.includes(b.fam)) fams.push(b.fam); });
  const grid = fs => `<div class="badgegrid">${fs.map(f => {
      const k = famLevel(f), n = f.goals.length, done = k >= n, next = f.goals[Math.min(k, n-1)], secret = f.hidden && !k;
      const col = k ? (n > 1 ? TIER_FILL[Math.min(2, Math.round((k-1)*2/Math.max(1,n-1)))] : "url(#mPlain)") : "var(--locked)";
      const pct = done ? 100 : Math.max(0, Math.min(100, f.val/next*100));
      return `<button type="button" class="badge${k ? " on" : ""}${secret ? " secret" : ""}" data-info="badge:${f.id}"><svg class="hex" viewBox="0 0 64 64" aria-hidden="true"><path class="bg" d="M32 2 L58 17 V47 L32 62 L6 47 V17 Z" style="fill:${col}"/>${secret ? `<text x="32" y="41" text-anchor="middle" class="q">?</text>` : `<path class="mark" d="${f.mark}"/>`}</svg>`
        + `<div class="t">${secret ? "???" : esc(famName(f))}</div><div class="d">${secret ? "Secret badge" : done ? "Complete" : esc(f.d(next))}</div>`
        + (n > 1 ? `<div class="pips">${f.goals.map((g,i) => `<i class="${i < k ? "on" : ""}" style="${i < k ? `background:${TIER_COL[Math.min(2, Math.round(i*2/Math.max(1,n-1)))]}` : ""}"></i>`).join("")}</div>` : "")
        + (secret ? "" : done ? `<span class="chip ok">Unlocked</span>` : `<div class="mini" aria-label="${Math.round(pct)}% progress"><i style="width:${pct}%"></i></div>`) + `</button>`; }).join("")}</div>`;
  const won = fams.filter(f => famLevel(f)), more = $("badgeMore"), open = !!(more && more.open), left = fams.length - won.length;
  $("badges").innerHTML = METALS + (won.length ? grid(won) : `<div class="empty small">Your first badge shows here.</div>`)
    + (left ? `<details id="badgeMore"${open ? " open" : ""}><summary>${left} more to earn</summary>${BADGE_AREAS.map(a => { const all = fams.filter(f => f.area === a), fs = all.filter(f => !famLevel(f)); if (!fs.length) return "";
      return `<h3 class="barea">${esc(a)} <span class="small muted">${all.reduce((n,f) => n + famLevel(f), 0)}/${all.reduce((n,f) => n + f.goals.length, 0)}</span></h3>${grid(fs)}`; }).join("")}</details>` : "");
}


function renderFeed(m){
  const preItems = m.pre.slice(0,6).map(r => ({date:r.date, kind:"pre-season", label:`${r.km.toFixed(2)} km · ${r.sec?fmtT(r.sec):""} · ${r.src}`, xp:0}));
  const all = [...m.items.filter(i => i.kind !== "bonus" || true)].sort((a,b) => a.date < b.date ? 1 : -1).slice(0,40).concat(preItems);
  if (!all.length){ $("feed").innerHTML = `<div class="empty small">Nothing logged yet.</div>`; return; }
  $("feed").innerHTML = all.map(i => `<div class="item"><span class="k">${esc(i.kind)}</span><span class="txt small"><b>${esc(fmtDate(i.date))}</b> · ${esc(i.label)}</span><span class="xp">${i.xp?"+"+i.xp:""}</span>${i.manual && db ? `<button type="button" data-del="${esc(i.id)}" aria-label="Delete this entry">Delete</button>` : "<span></span>"}</div>`).join("");
}

// ---------- exercises ----------
const titleCase = s => s.replace(/\s+/g," ").trim().replace(/\b\w/g, c => c.toUpperCase());
// One lift = one key, so small name differences don't split its history: "Y-Cable Curls" = "Y Cable Curl",
// "Lat Pullthroughs" = "Lat Pull Through", "Incline Bench" = "Incline Bench Press", "Tricep Pushdowns" = "Tricep Pushdown".
const exKey = s => String(s||"").toLowerCase().replace(/[-–_/]/g," ").replace(/[^a-z0-9 ]/g,"").replace(/\bbench press\b/g,"bench").replace(/\b([a-z]{3,}?)(?<!s)s\b/g,"$1").replace(/\s+/g,"").trim();
function parseExercises(text){
  const ok = [], bad = [];
  String(text).split(/\r?\n/).forEach(raw => {
    let line = raw.replace(/^[\s\-•*·\d.)]*(?=[A-Za-z])/, "").trim();
    if (!line) return;
    const unit = /\blbs?\b/i.test(line) ? 0.4536 : 1;
    let m, ex = null;
    // weight x reps list: "Leg press 120 x 10, 10, 8"
    if ((m = line.match(/^(.*?[A-Za-z].*?)[\s:,-]+(\d+(?:\.\d+)?)\s*(?:kg|kgs|lb|lbs)?\s*[x×*]\s*(\d+(?:\s*[,/]\s*\d+)+)\s*$/i))) {
      const reps = m[3].split(/[,/]/).map(x => +x.trim());
      ex = {name:m[1], sets:reps.length, reps, kg:+m[2]*unit};
    }
    // sets x reps [@] weight: "Squat 3x8 60kg", "RDL 3 x 10 @ 50 kg", "Pull-ups 3x8"
    else if ((m = line.match(/^(.*?[A-Za-z].*?)[\s:,-]+(\d+)\s*[x×*]\s*(\d+)(?:\s*(?:@|at|,|-)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs|lb|lbs)?)?\s*(?:each|per side)?\s*$/i))) {
      ex = {name:m[1], sets:+m[2], reps:+m[3], kg: m[4] ? +m[4]*unit : null};
    }
    // weight first: "Squat 60kg 3x8"
    else if ((m = line.match(/^(.*?[A-Za-z].*?)[\s:,-]+(\d+(?:\.\d+)?)\s*(?:kg|kgs|lb|lbs)\s*[,@-]?\s*(\d+)\s*[x×*]\s*(\d+)\s*$/i))) {
      ex = {name:m[1], sets:+m[3], reps:+m[4], kg:+m[2]*unit};
    }
    if (ex && ex.sets > 0 && ex.sets <= 20 && [].concat(ex.reps).every(r => r > 0 && r <= 100) && (ex.kg === null || (ex.kg >= 0 && ex.kg <= 500))) {
      ex.name = titleCase(ex.name.replace(/[:\-–,]+$/,""));
      if (ex.kg !== null) ex.kg = Math.round(ex.kg*10)/10;
      ok.push(ex);
    } else bad.push(raw.trim());
  });
  return {ok, bad};
}
// Routine target for one exercise, using the last logged session of that lift.
function routineTarget(x, lifts){
  const L = lifts[exKey(x.n)], last = L && L.sessions.length ? L.sessions[L.sessions.length-1] : null, rr = repRange(x.reps);
  const kg = last && last.kg ? last.kg : x.kg;
  const reps = last ? [].concat(last.reps) : [];
  const ready = !!(last && rr && last.kg && (Array.isArray(last.reps) ? last.reps.length >= x.sets && last.reps.every(r => r >= rr[1]) : (+last.sets >= x.sets && +last.reps >= rr[1])));
  const lineReps = last ? (Array.isArray(last.reps) ? Math.min(...last.reps) : +last.reps) : (rr ? rr[0] : 8);
  return {last, kg, ready, rr, line:`${x.n} ${x.sets}x${lineReps}${kg ? " "+kg+"kg" : ""}`};
}
const routineTxt = x => `${x.sets} × ${String(x.reps).replace("-", "–")}${x.kg ? " @ "+x.kg+" kg" : ""}`;
const topReps = e => Array.isArray(e.reps) ? Math.max(...e.reps) : +e.reps;
const totalReps = e => Array.isArray(e.reps) ? e.reps.reduce((a,b) => a+b, 0) : e.sets * e.reps;
const e1rm = e => e.kg ? Math.round(e.kg*(1+Math.min(topReps(e),12)/30)*10)/10 : null;
const repsTxt = e => Array.isArray(e.reps) ? e.reps.join(", ") : `${e.sets}×${e.reps}`;
function liftHistory(gym){
  const out = {};
  gym.slice().sort((a,b) => a.date < b.date ? -1 : 1).forEach(g => (Array.isArray(g.exercises) ? g.exercises : []).forEach(e => {
    if (!e || !e.name) return;
    const k = exKey(e.name); const L = out[k] ||= {name:e.name, sessions:[]}; L.name = e.name; // latest name shown
    L.sessions.push({date:g.date, kg:e.kg, reps:e.reps, sets:e.sets, e1rm:e1rm(e), vol: e.kg ? Math.round(e.kg*totalReps(e)) : 0, txt:`${repsTxt(e)}${e.kg ? " @ "+e.kg+" kg" : ""}`});
  }));
  return out;
}
function weightTrend(weights){
  const byWeek = {}; weights.forEach(x => { const n = weekOf(x.date); (byWeek[n] ||= []).push(+x.kg); });
  const wks = Object.keys(byWeek).map(Number).sort((a,b) => a-b); if (!wks.length) return null;
  const avg = n => byWeek[n].reduce((s,v) => s+v,0)/byWeek[n].length;
  const last = wks[wks.length-1], v = avg(last), p2 = byWeek[last-2] ? avg(last-2) : null;
  let label = "building baseline", cls = "";
  if (p2 !== null){ const d = v - p2; label = d > 0.5 ? `rising ${d.toFixed(1)} kg / 2 wks` : d < -0.5 ? `falling ${(-d).toFixed(1)} kg / 2 wks` : "stable"; cls = Math.abs(d) > 0.5 ? "warn" : "ok"; }
  return {avg:v, label, cls};
}

// ---------- pages ----------
const VIEWS = ["summary","running","gym","looks","fuel","mind","log"];
let drawn = false; // true after the first full render
let sizeT = null, lastW = innerWidth; addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(sizeT); sizeT = setTimeout(() => { if (drawn) render(); }, 150); });
function showView(){
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "summary";
  try { renderPhotos(); } catch {}
  VIEWS.forEach(x => { $("view-"+x).hidden = x !== v; });
  document.querySelectorAll(".nav a").forEach(a => { if (a.dataset.v === v) { a.setAttribute("aria-current","page"); const n = a.parentElement; n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth)/2; } else a.removeAttribute("aria-current"); });
  $("hero").classList.toggle("slim", v !== "summary");
  $("lvlTitle").hidden = v !== "summary"; $("pageTitle").hidden = v === "summary"; $("pageTitle").textContent = document.querySelector(`.nav a[data-v="${v}"]`).textContent;
  if (drawn) { try { render(); } catch {} } // charts need the width of a page that is showing

}
window.addEventListener("hashchange", () => { showView(); window.scrollTo({top:0}); });
const SHEET_TITLES = {vo2:"Log VO2 max", checkin:"Morning check-in", gym:"Log gym session", protein:"Protein", meal:"Log a meal", run:"Run not on Strava", test:"Time trial / race", weight:"Weigh-in", physique:"Tape measurements", study:"Log study time", reading:"Log reading", finished:"Finished a book or course", reflection:"Weekly reflection"};
function readHint(){
  const ti = $("f-rd-title"), h = $("f-rd-hint"), pg = $("f-rd-page"); if (!ti || !h) return;
  const pos = bookPos(ti.value), v = +pg.value, done = v > pos ? v - pos : 0;
  pg.placeholder = pos ? String(pos + READ_DAILY_PAGES) : "e.g. 42";
  h.textContent = `${pos ? `Last logged: page ${pos}. ` : ti.value.trim() ? "First log for this book: counting from page 0. " : ""}${v ? (v > pos ? `That's ${done} page${done === 1 ? "" : "s"} read. ` : `That's not past page ${pos}. `) : ""}Daily goal: ${READ_DAILY_MIN} minutes or ${READ_DAILY_PAGES} pages. Fill in either one.`;
}
document.addEventListener("input", e => { if (e.target && (e.target.id === "f-rd-title" || e.target.id === "f-rd-page")) readHint(); });
function goLog(t, subject, lesson, habit, title){
  tab = t; showForm();
  if (t === "reading" && $("f-rd-list")) { const its = readingList && Array.isArray(readingList.items) ? readingList.items : []; const titles = [...new Set(its.filter(x => x.status === "Reading").map(x => x.title).concat(logs.filter(l => l.kind === "reading").map(l => l.title)).filter(Boolean))]; $("f-rd-list").innerHTML = titles.map(x => `<option value="${esc(x)}"></option>`).join(""); if (title) $("f-rd-title").value = title; else if (titles.length === 1) $("f-rd-title").value = titles[0]; readHint(); } $("formMsg").textContent = ""; $("sheetTitle").textContent = SHEET_TITLES[t] || "Log";
  if (subject && $("f-st-subj")) $("f-st-subj").value = subject;
  if (t === "study" && (lesson || habit)) {
    const L = lesson ? lessonById(lesson) : null, H = habit && lessonsDoc && lessonsDoc.rules && lessonsDoc.rules.dailyHabit ? lessonsDoc.rules.dailyHabit[subject] : null;
    $("f-st-lesson").value = lesson || ""; $("f-st-habit").value = habit || "";
    const mins = L ? +L.minutes : H ? +H.minutes : 0; if (mins) $("f-st-min").value = mins;
    $("f-st-notelab").textContent = L ? `Proof: ${L.proof || "one line on what you did"}` : H ? `Proof: ${H.proof || "what you read"}` : "What you did (optional)";
    $("f-st-note").required = true; $("f-st-note").placeholder = L ? (L.title || "") : "";
    $("sheetTitle").textContent = L ? `Lesson done: ${L.title || lesson}` : H ? H.title : "Log study time";
  }
  const sh = $("sheet");
  if (typeof sh.showModal !== "function") { location.hash = "log"; return; }
  $("sheetBody").appendChild($("logBox")); $("tabs").hidden = true;
  if (!sh.open) sh.showModal();
  const first = $("logForm").querySelector("input:not([type=date]),select,textarea"); if (first) setTimeout(() => first.focus(), 30);
}
function closeSheet(){ const sh = $("sheet"); if (sh.open) sh.close(); }
// ---------- built-in timer for study and reading. Kept in this browser so it survives a reload. ----------
const TIMER_KEY = "ascend-timer";
let timer = null, timerTick = null;
try { const v = JSON.parse(localStorage.getItem(TIMER_KEY) || "null"); if (v && v.kind) timer = v; } catch {}
// The running timer is also kept in the database (doc config/timer), so a reload, a new version of the page or another device can't lose it.
const timerLocal = () => { try { timer ? localStorage.setItem(TIMER_KEY, JSON.stringify(timer)) : localStorage.removeItem(TIMER_KEY); } catch {} };
const timerSave = () => { timerLocal(); if (db) db.doc("config/timer").set(timer ? {...timer, on:true, savedAt:new Date().toISOString()} : {on:false, savedAt:new Date().toISOString()}).catch(() => {}); };
function timerFromDb(snap){
  const v = snap.exists ? snap.data() : null;
  if (v && v.on && v.kind) { const {on, savedAt, ...t} = v; if (!timer || timer.start !== t.start || timer.running !== t.running || timer.acc !== t.acc) { timer = t; timerLocal(); drawTimer(); } }
  else if (v && v.on === false) { if (timer && v.savedAt > (timer.startedAt || "")) { timer = null; timerLocal(); drawTimer(); } }
  else if (!v && timer) timerSave(); // a timer from before this change: copy it up
}
const timerMs = () => !timer ? 0 : (timer.acc || 0) + (timer.running ? Date.now() - timer.start : 0);
const fmtClock = ms => { const t = Math.floor(ms/1000), h = Math.floor(t/3600), mm = Math.floor(t%3600/60), ss = t%60; return h ? `${h}:${String(mm).padStart(2,"0")}:${String(ss).padStart(2,"0")}` : `${mm}:${String(ss).padStart(2,"0")}`; };
// Sits top right, just under the tab bar.
const placeTimer = () => { const bar = $("timerBar"); if (bar.hidden) return; const nv = document.querySelector(".nav"), r = nv ? nv.getBoundingClientRect() : null; bar.style.top = Math.max(8, r && r.bottom > 0 ? r.bottom + 8 : 8) + "px"; };
addEventListener("scroll", placeTimer, {passive:true}); addEventListener("resize", placeTimer);
function drawTimer(){
  const bar = $("timerBar"); document.body.classList.toggle("timing", !!timer); bar.hidden = !timer;
  if (!timer) { clearInterval(timerTick); timerTick = null; return; }
  $("timerLabel").textContent = (timer.kind === "reading" ? "Reading" : timer.kind === "uni" ? "Uni" : "Study") + (timer.label ? " · " + timer.label : "") + (timer.kind === "uni" && !timer.running ? " · on break" : "");
  $("timerTime").textContent = fmtClock(timerMs()); bar.classList.toggle("paused", !timer.running);
  $("timerPause").textContent = timer.kind === "uni" ? (timer.running ? "Break" : "Back to work") : timer.running ? "Pause" : "Resume"; placeTimer();
  if (timer.running && !timerTick) timerTick = setInterval(() => { $("timerTime").textContent = fmtClock(timerMs()); }, 1000);
  if (!timer.running && timerTick) { clearInterval(timerTick); timerTick = null; }
}
// ---------- Uni revision: log kind "uni" {module, minutes}; half XP, max 60 a day ----------
async function saveUni(mins, module){
  if (!db) { toast("Sign in on claude.ai to save."); return; }
  const doc = {kind:"uni", date:today(), minutes:Math.min(600, Math.max(1, Math.round(+mins||0))), module:String(module||"").trim().slice(0,60), createdAt:new Date().toISOString()}, before = model().xp;
  try { const ref = await db.collection("log").add(doc); if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc}); const m = render(), g = m.xp - before; toast(`${doc.minutes} min uni saved${g > 0 ? ` · +${g} XP` : ""}`, ref.id); } catch { toast("Couldn't save that. Try again."); }
}
function renderUni(m){
  const t = today(), w = weekOf(t), ws = addDays(PLAN_START,(w-1)*7), U = m.uni;
  const sum = a => a.reduce((s,x) => s + (+x.minutes||0), 0), hm = n => n >= 60 ? `${Math.floor(n/60)} h ${n%60} min` : `${n} min`;
  const td = sum(U.filter(x => x.date === t)), wk = sum(U.filter(x => x.date >= ws && x.date <= t));
  const xpToday = m.items.filter(i => i.kind === "uni" && i.date === t).reduce((s,i) => s + i.xp, 0);
  $("uniChip").textContent = `${hm(td)} today`;
  $("uniStats").innerHTML = [tileHTML("mind","Today", hm(td), `${xpToday} / ${XP.uniDayCap} XP`), tileHTML("mind","This week", hm(wk), "uni revision"), tileHTML("mind","Total", `${(sum(U)/60).toFixed(1)} h`, "since you started logging")].join("");
  const mods = {}; U.forEach(x => { const k = x.module || "Unlabelled"; mods[k] = (mods[k]||0) + (+x.minutes||0); });
  const names = Object.keys(mods).filter(k => k !== "Unlabelled");
  $("uniMods").innerHTML = names.map(k => `<option value="${esc(k)}"></option>`).join("");
  const rows = Object.entries(mods).sort((a,b) => b[1]-a[1]);
  $("uniByMod").innerHTML = rows.length ? `<h3 class="sub3">Time per module</h3><div class="journal">${rows.map(([k,v]) => `<div><b>${esc(k)}</b> <span class="small muted">· ${hm(v)}</span></div>`).join("")}</div>` : `<div class="small muted">Type a module, start the timer, and stop it when you're done: it saves itself.</div>`;
}
$("uniStart").addEventListener("click", () => { const mod = $("uniModule").value.trim().slice(0,60); startTimer({timer:"uni", title:mod, label:mod || "Revision"}); render(); });
$("uniForm").addEventListener("submit", e => { e.preventDefault(); const f = new FormData(e.target), mins = +f.get("minutes"); if (!(mins > 0)) return; saveUni(mins, $("uniModule").value); e.target.reset(); });
function startTimer(d){
  if (timer) { toast(`A timer is already running (${timer.label || timer.kind}). Stop it first.`); return; }
  timer = {kind:d.timer, subject:d.subject || "", lesson:d.lesson || "", habit:d.habit || "", title:d.title || "", label:d.label || "", start:Date.now(), startedAt:new Date().toISOString(), acc:0, running:true};
  timerSave(); drawTimer(); toast("Timer started");
}
$("timerPause").addEventListener("click", () => { if (!timer) return; if (timer.running) { timer.acc = timerMs(); timer.running = false; } else { timer.start = Date.now(); timer.running = true; } timerSave(); drawTimer(); });
$("timerStop").addEventListener("click", () => { if (!timer) return; if (timer.kind === "uni") { const t = timer, mins = Math.max(1, Math.round(timerMs()/60000)); timer = null; timerSave(); drawTimer(); saveUni(mins, t.title); return; } const t = timer, mins = Math.max(1, Math.round(timerMs()/60000)); timer = null; timerSave(); drawTimer();
  goLog(t.kind, t.subject || undefined, t.lesson || undefined, t.habit || undefined, t.title || undefined);
  const f = $(t.kind === "reading" ? "f-rd-min" : "f-st-min"); if (f) f.value = mins; toast(`${mins} min on the timer: check and save`); });
$("timerDrop").addEventListener("click", () => { if (!timer) return; timer = null; timerSave(); drawTimer(); toast("Timer discarded"); });
document.addEventListener("click", e => { const b = e.target.closest("button[data-timer]"); if (b) startTimer(b.dataset); });
drawTimer();
$("sheet").addEventListener("close", () => { $("logHome").appendChild($("logBox")); $("tabs").hidden = false; if (tab === "physique" || tab === "vo2") { tab = "checkin"; showForm(); } });
$("sheetClose").addEventListener("click", closeSheet);
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) closeSheet(); });
document.addEventListener("click", e => { const b = e.target.closest("button[data-log]"); if (!b) return; goLog(b.dataset.log, b.dataset.subject, b.dataset.lesson, b.dataset.habit, b.dataset.title); });

function tileHTML(href, label, big, sub, cls){
  return `<a class="tile" href="#${href}"><span class="l">${esc(label)}</span><b>${esc(big)}</b><span class="s ${cls||""}">${esc(sub)}</span></a>`;
}
let health = null; // private doc shared/health: {days:{date:{rhr,hrv,sleep,vo2,walkHr}}} from the Apple Health export
function dayVal(date, k){ // check-in value first, then Apple Health history
  const c = logs.find(l => l.kind === "checkin" && l.date === date);
  if (c && Number.isFinite(+c[k]) && +c[k] > 0) return +c[k];
  if (k === "vo2") { const v = logs.find(l => l.kind === "vo2" && l.date === date); if (v && +v.vo2 > 0) return +v.vo2; }
  const h = health && health.days && health.days[date];
  return h && Number.isFinite(+h[k]) && +h[k] > 0 ? +h[k] : null;
}
const median = a => { const v = a.slice().sort((x,y) => x-y), n = v.length; return n ? (n % 2 ? v[(n-1)/2] : (v[n/2-1]+v[n/2])/2) : null; };
function watchBase(m, k, date){ // median of the previous 30 days with a value, needs 3
  const v = []; for (let i = 1; i <= 30; i++) { const x = dayVal(addDays(date, -i), k); if (x != null) v.push(x); }
  return v.length >= 3 ? {avg: median(v), n: v.length} : {avg:null, n: v.length};
}
function watchSignals(m, ci){
  const out = {warn:[], txt:[]}; if (!ci) return out;
  // readiness uses only the numbers entered in the morning check-in; Health history feeds the norm
  const num = v => Number.isFinite(+v) && +v > 0 ? +v : null, rhr = num(ci.rhr), hrv = num(ci.hrv);
  if (rhr != null) { const b = watchBase(m, "rhr", ci.date), d = b.avg != null ? rhr - b.avg : null;
    out.txt.push(`resting HR ${rhr}${d != null ? ` (${d >= 0 ? "+" : ""}${d.toFixed(0)} vs your 30-day norm)` : ""}`); if (d != null && d >= 5) out.warn.push(`resting HR ${d.toFixed(0)} bpm above your 30-day norm`); }
  if (hrv != null) { const b = watchBase(m, "hrv", ci.date), r = b.avg ? hrv / b.avg - 1 : null;
    out.txt.push(`HRV ${hrv} ms${r != null ? ` (${r >= 0 ? "+" : ""}${Math.round(r*100)}% vs your 30-day norm)` : ""}`); if (r != null && r <= -0.15) out.warn.push(`HRV ${Math.round(-r*100)}% below your 30-day norm`); }
  // overnight vitals (Apple Watch Vitals). Thresholds: respiratory rate +1.5/min vs your norm, wrist temp +0.5 °C, SpO2 under 95%
  const resp = num(ci.resp); if (resp != null) { const b = watchBase(m, "resp", ci.date); if (b.avg != null && resp - b.avg >= 1.5) out.warn.push(`respiratory rate ${(resp - b.avg).toFixed(1)} breaths/min above your norm`); }
  if (ci.wtemp != null && ci.wtemp !== "" && +ci.wtemp >= 0.5) out.warn.push(`wrist temperature +${(+ci.wtemp).toFixed(1)} °C`);
  const sp = num(ci.spo2); if (sp != null && sp < 95) out.warn.push(`blood oxygen ${sp}%`);
  return out;
}
function vitalsRow(m, ci){
  const num = v => Number.isFinite(+v) && +v > 0 ? +v : null, parts = [], flags = [];
  const shr = num(ci.sleepHr), resp = num(ci.resp), sp = num(ci.spo2), wt = ci.wtemp != null && ci.wtemp !== "" && Number.isFinite(+ci.wtemp) ? +ci.wtemp : null;
  if (shr != null) parts.push(`sleeping HR ${shr} bpm`);
  if (resp != null) { const b = watchBase(m, "resp", ci.date), d = b.avg != null ? resp - b.avg : null; parts.push(`breathing ${resp}/min${d != null ? ` (${d >= 0 ? "+" : ""}${d.toFixed(1)} vs norm)` : ""}`); if (d != null && d >= 1.5) flags.push("breathing rate up"); }
  if (sp != null) { parts.push(`blood oxygen ${sp}%`); if (sp < 95) flags.push("blood oxygen low"); }
  if (wt != null) { parts.push(`wrist temp ${wt >= 0 ? "+" : ""}${wt.toFixed(2)} °C`); if (wt >= 0.5) flags.push("temperature up"); }
  if (!parts.length) return null;
  return ["Overnight", parts.join(", ") + ". " + (flags.length ? `${flags.join(", ")[0].toUpperCase() + flags.join(", ").slice(1)}: this can be an early sign of illness, so take it easy today.` : "All in the normal range."), flags.length ? "warn" : "ok"];
}
function renderToday(m){
  const t = today(), w = weekOf(t), wp = weekPlan(w)[dowIdx(t)];
  $("todayDate").textContent = `${parse(t).toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"short"})} · Week ${w}`;
  const runsToday = m.season.filter(r => r.date === t), gymToday = m.gym.filter(g => g.date === t);
  const ci = m.checkins.find(c => c.date === t);
  const L = m.looks[t], lookN = L ? LOOK_DAILY.filter(i => L.set.has(i.id)).length : 0;
  let h = "";
  { // ---- daily health summary (Health panel) ----
    const ws = ci ? watchSignals(m, ci) : {warn:[], txt:[]};
    const low = ci && ((Number.isFinite(+ci.sleep) && ci.sleep != null && +ci.sleep < 6) || +ci.energy <= 2 || +ci.soreness >= 4);
    const level = !ci ? "none" : ci.pain === "Y" ? "pain" : (low || ws.warn.length >= 2) ? "low" : ws.warn.length ? "caution" : "ready";
    const st = {none:["Check in",""], pain:["Rest: pain"," bad"], low:["Take it easy"," warn"], caution:["Train, easy"," warn"], ready:["Ready"," ok"]}[level];
    $("readyChip").textContent = ci ? st[0] + " · edit" : "Check in"; $("readyChip").className = "chip" + st[1];
    const planTxt = wp.run && wp.gym ? `${wp.note || "easy run"} + ${wp.gym}` : wp.run ? (wp.note || "easy run") : wp.gym ? wp.gym : "rest day";
    const head = {
      none: `Not checked in yet. Log this morning's sleep, energy and soreness to get today's read.`,
      pain: `Pain reported this morning. No running until you've told your coach where it is and how bad (0–10).`,
      low: `Low readiness today. Keep it easy or swap to rest.`,
      caution: `Mostly fine, with one warning sign. Train as planned, but keep easy runs truly easy.`,
      ready: ws.txt.length ? `You're recovered. Train as planned.` : (ci && Number.isFinite(+ci.sleep) && ci.sleep != null ? `Good to go on sleep and feel. Train as planned (add HRV and resting HR for a fuller read).` : `Feel is good, but there's no watch data, so this is based on how you feel only. Train as planned and keep easy runs truly easy.`)}[level];
    const cls = {none:"warn", pain:"bad", low:"warn", caution:"warn", ready:"ok"}[level];
    const rows = [];
    const num = v => Number.isFinite(+v) && +v > 0 ? +v : null;
    // sleep
    { const sl = ci ? num(ci.sleep) : null; const prev = []; for (let i = 1; i <= 7; i++) { const x = dayVal(addDays(t,-i), "sleep"); if (x != null) prev.push(x); }
      const avg = prev.length >= 3 ? prev.reduce((a,b) => a+b, 0)/prev.length : null;
      const sc = ci && Number.isFinite(+ci.sleepScore) && ci.sleepScore !== "" && ci.sleepScore != null ? +ci.sleepScore : null;
      rows.push(["Sleep", sl == null ? (ci ? "no watch data last night" : "not logged yet") : `${fmtSleep(sl)}${sc != null ? `, score ${sc}/100` : ""}${avg != null ? `, ${fmtSleepD(sl - avg)} vs your 7-day average (${fmtSleep(avg)})` : ""}. ${sl < 6 ? "Short night: recovery will be slower." : sl < 7.5 ? "Below the 8h target." : "Good."}`, sl == null ? "" : sl < 6 ? "bad" : sl < 7.5 ? "warn" : "ok"]); }
    // HRV + RHR
    { const v = ci ? num(ci.hrv) : null, b = watchBase(m, "hrv", t), r = v != null && b.avg ? v/b.avg - 1 : null;
      rows.push(["HRV", v == null ? "not logged today (Health app → Heart → Heart Rate Variability)" : `${v} ms${r != null ? `, ${r >= 0 ? "+" : ""}${Math.round(r*100)}% vs your 30-day norm (${Math.round(b.avg)} ms). ${r <= -0.15 ? "Lower than usual: your body is still recovering." : r >= 0.15 ? "Higher than usual: well recovered." : "Normal range."}` : `. Not enough history yet for a norm (${b.n}/3 days).`}`, v == null ? "" : r == null ? "" : r <= -0.15 ? "warn" : "ok"]); }
    { const v = ci ? num(ci.rhr) : null, b = watchBase(m, "rhr", t), d = v != null && b.avg != null ? v - b.avg : null;
      rows.push(["Resting HR", v == null ? "not logged today (Health app → Heart → Resting Heart Rate)" : `${v} bpm${d != null ? `, ${d >= 0 ? "+" : ""}${Math.round(d)} vs your 30-day norm (${Math.round(b.avg)} bpm). ${d >= 5 ? "Raised: possible fatigue, stress or illness coming on." : "Normal."}` : `. Not enough history yet for a norm (${b.n}/3 days).`}`, v == null ? "" : d == null ? "" : d >= 5 ? "warn" : "ok"]); }
    if (ci) { const vr = vitalsRow(m, ci); if (vr) rows.push(vr); }
    if (ci) rows.push(["Feel", `energy ${ci.energy}/5, soreness ${ci.soreness}/5, motivation ${ci.motivation}/5${ci.pain === "Y" ? ", pain reported" : ""}.`, (+ci.energy <= 2 || +ci.soreness >= 4 || ci.pain === "Y") ? "warn" : "ok"]);
    const todayAdvice = !ci ? `Plan today: ${planTxt}.` : level === "pain" ? `Plan today was ${planTxt}. Skip running; upper-body gym only if it doesn't hurt.` : level === "low" ? `Plan today: ${planTxt}. ${wp.run ? "Cut the run to 20 min very easy, or rest." : wp.gym ? "Lift, but drop a set per exercise." : "Rest and mobility."}` : level === "caution" ? `Plan today: ${planTxt}. Do it, but hold back: talk-test pace on the run, no extra volume.` : `Plan today: ${planTxt}.`;
    const addBtn = ci && (ci.hrv == null || ci.rhr == null) ? `<button type="button" class="mini" data-log="checkin">+ Add HRV / resting HR</button>` : !ci ? `<button type="button" class="mini" data-log="checkin">Check in now</button>` : "";
    $("readyFlag").innerHTML = `<div class="flag ${cls}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${esc(head)}</span>${addBtn}</div>`
      + `<div class="hsum">${rows.map(([k,v,c]) => `<div><span class="k">${esc(k)}</span><span class="v ${c}">${esc(v)}</span></div>`).join("")}<div><span class="k">Today</span><span class="v"><b>${esc(todayAdvice)}</b></span></div></div>`;
  }
  { const tr = TRAVEL.find(x => t >= addDays(x.from, -3) && t <= x.to);
    if (tr) h += `<div class="flag ${t >= tr.from ? "ok" : "warn"}" style="margin-bottom:10px">${t >= tr.from ? `In ${esc(tr.where)} until ${esc(fmtDate(tr.to))}.` : `${esc(tr.where)} trip starts ${esc(fmtDate(tr.from))} (to ${esc(fmtDate(tr.to))}).`} ${esc(tr.tips)}</div>`; }
  h += `<div class="todo">`;
  const item = (done, ic, title, sub, btn) => `<div class="todo-item${done?" done":""}"><span class="ic">${done ? "✓" : ""}</span><div class="tx"><b>${esc(title)}</b><span class="small muted">${esc(sub)}</span></div><div class="acts">${btn||""}</div></div>`;
  if (!ci) h += item(false, "☀", "Morning check-in", "Sleep, energy, soreness, pain, plus HRV and resting HR from your watch. 30 seconds.", `<button type="button" data-go="checkin">Check in</button>`);
  if (wp.run) h += item(runsToday.length > 0, "R", runsToday.length ? `Run done · ${runsToday.reduce((s,r)=>s+r.km,0).toFixed(1)} km` : "Run", wp.note || "Easy effort; pace is only a check.", runsToday.length ? runsToday.filter(r => r.src === "Strava").slice(0,1).map(r => `<button type="button" data-run="${esc(r.id)}">${r.rpe ? "Details" : "Rate effort"}</button>`).join("") : `<button type="button" data-go="sync">Sync Strava</button>`);
  if (!wp.run && runsToday.length) { const r = runsToday[0]; h += item(!!r.rpe, "R", `Run done · ${r.km.toFixed(1)} km`, r.rpe ? `Effort ${r.rpe}/10 logged.` : "How hard did it feel? One tap.", r.src === "Strava" ? `<button type="button" data-run="${esc(r.id)}">${r.rpe ? "Details" : "Rate effort"}</button>` : ""); }
  if (wp.gym) h += item(gymToday.length > 0, "G", gymToday.length ? `${gymToday[0].session} done` : wp.gym, gymToday.length ? `${(gymToday[0].exercises||[]).length} exercises logged` : (wp.run ? "After the run." : "Log your exercises after."), gymToday.length ? "" : `<button type="button" data-go="gym">Log gym</button>`);
  const Rt = m.recs[t];
  if (wp.run) { const on = !!(Rt && Rt.set.has("stretch")); h += item(on, "S", "Post-run stretch · 5 min", "Calf, hamstring, quad, hip flexor, glute: 30–45 s each.", recToggle("stretch", on ? "Done" : "Tick", on, XP.stretch)); }
  if (!wp.run && !wp.gym) { const on = !!(Rt && Rt.set.has("mobility")); h += item(on, "M", "Rest day · foam roll + mobility", "10–15 min: roll calves, quads, glutes, upper back; hip circles; world's greatest stretch.", recToggle("mobility", on ? "Done" : "Tick", on, XP.mobility) + ` <a class="btn" href="#running" style="text-decoration:none;font-size:13px;padding:6px 10px">How</a>`); }
  { const voLast = logs.filter(l => (l.kind === "vo2" || l.kind === "checkin") && +l.vo2 > 0).map(l => l.date).concat(health && health.days ? Object.keys(health.days).filter(d => +health.days[d].vo2 > 0) : []).sort().pop();
    const voToday = logs.some(l => (l.kind === "vo2" || l.kind === "checkin") && +l.vo2 > 0 && l.date === t);
    if (voToday || !voLast || dayDiff(voLast, t) >= 7) h += item(voToday, "V", voToday ? "VO2 max logged" : "VO2 max · weekly", voToday ? "Logged today." : `From the Health app (Cardio Fitness).${voLast ? ` Last: ${fmtDate(voLast)}.` : ""}`, voToday ? "" : `<button type="button" data-log="vo2">Log</button>`); }
  { const wkW = m.weights.filter(x => weekOf(x.date) === w).length, wT = m.weights.find(x => x.date === t);
    if (wT || wkW < 3) h += item(!!wT, "W", wT ? `Weigh-in · ${(+wT.kg).toFixed(1)} kg` : "Weigh-in", wT ? "Logged this morning." : `${wkW}/3 this week. Morning, after the toilet, before food.`, wT ? "" : `<button type="button" data-log="weight">Log weight</button>`); }
  { const T = fuelTarget(t), D = fuelDay(m, t), pT = m.protein.find(x => x.date === t), main = D.slots.size - (D.slots.has("Snack") ? 1 : 0);
    h += item(!!pT && main >= 3, "F", `Fuel · ${D.kcal.toLocaleString("en-GB")} / ${T.kcal.toLocaleString("en-GB")} kcal · ${D.p} / ${T.p} g protein`, `${SLOTS.map(s => (D.slots.has(s) ? "✓ " : "")+s).join(" · ")}. Three meals and a snack.`, `<button type="button" data-log="meal">+ Meal</button> <a class="btn" href="#fuel" style="text-decoration:none;font-size:13px;padding:6px 10px">Fuel</a>`); }
  { const mins = m.study.filter(x => x.date === t).reduce((a,x) => a + (+x.minutes||0), 0), lt = m.learned.some(x => x.date === t);
    h += item(mins > 0 && lt, "M", mins ? `Learning · ${mins} min today` : "Learning · 15 min Spanish", lt ? "One thing learned: logged." : "Then add one thing you learned today.", `<button type="button" data-log="study" data-subject="es">Log</button> <a class="btn" href="#mind" style="text-decoration:none;font-size:13px;padding:6px 10px">Mind</a>`); }
  { const rm = m.reading.filter(x => x.date === t), mins = rm.reduce((a,x) => a + (+x.minutes||0), 0), pg = rm.reduce((a,x) => a + (+x.pages||0), 0), ok = mins >= READ_DAILY_MIN || pg >= READ_DAILY_PAGES;
    h += item(ok, "B", ok ? `Read today · ${mins ? mins+" min" : pg+" pages"}` : `Read ${READ_DAILY_MIN} min (or ${READ_DAILY_PAGES} pages)`, ok ? "Daily reading done." : (mins || pg) ? `${mins} min / ${pg} pages so far.` : "Any book counts.", ok ? "" : `<button type="button" data-log="reading">Log</button> <button type="button" data-timer="reading">Timer</button>`); }
  if (LOOK_DAILY.length) h += item(lookN === LOOK_DAILY.length, "L", `Daily habits ${lookN}/${LOOK_DAILY.length}`, LOOK_DAILY.map(h => h.s).join(", ") + ".", `<a class="btn" href="#looks" style="text-decoration:none;font-size:13px;padding:6px 10px">Open</a>`);
  h += `</div>`;
  $("today").innerHTML = h;
}
$("quests").addEventListener("click", e => { const b = e.target.closest("button[data-go=sync]"); if (b) { location.hash = "log"; syncStrava(true); } });
$("loadChart").addEventListener("click", e => { const b = e.target.closest("button[data-go=sync]"); if (b) syncStrava(true); });
$("today").addEventListener("click", e => {
  const b = e.target.closest("button[data-go]"); if (!b) return;
  if (b.dataset.go === "sync") { location.hash = "log"; syncStrava(true); } else goLog(b.dataset.go);
});
function nextMilestone(){ const t = today(); return MILESTONES.find(x => x.d >= t); }
const inDays = d => { const n = dayDiff(today(), d); return n === 0 ? "today" : `in ${n} day${n === 1 ? "" : "s"}`; };
function renderTiles(m){
  const w = m.curWeek, wk = m.weeks[w] || {km:0, gym:0}, tg = targets(w), pk = PLAN_KM[w];
  const ms = nextMilestone(), L = m.looks[today()], lookN = L ? LOOK_DAILY.filter(i => L.set.has(i.id)).length : 0;
  const pct = Math.max(0, Math.min(100, dayDiff(SEASON_START, today())/dayDiff(SEASON_START, RACE)*100));
  $("tiles").innerHTML = [
    tileHTML("running","Next up", ms ? ms.t : "Nothing booked", ms ? `${fmtDate(ms.d)} · ${inDays(ms.d)}` : "add a race when you pick one"),
    tileHTML("running","Sub-3:30", m.pred ? fmtT(m.pred) : "Locked", m.pred ? (m.pred <= 3.5*3600 ? "on track" : `${fmtT(m.pred - 3.5*3600)} to find`) : "unlocks with the 5 km TT, 13 Feb", m.pred ? (m.pred <= 3.5*3600 ? "ok" : "warn") : ""),
    afterRace() ? (() => { const r = m.season.filter(x => x.date > RACE); return tileHTML("running","Since the race", `${r.reduce((a,x) => a + x.km, 0).toFixed(0)} km`, `${r.length} run${r.length === 1 ? "" : "s"} since race day`); })()
      : tileHTML("running","Season", `${pct.toFixed(0)}%`, "of the way from season start to race day"),
  ].join("");
}

// Charts are drawn at the width of their box, so text and lines keep their size. Hidden boxes have no width yet: showView draws again.
const chartW = el => Math.max(300, Math.round((el && el.clientWidth) || 520));
// ---------- running page ----------
const paceOf = r => r.km > 0 && r.sec > 0 ? r.sec / r.km : null;
const fmtP = s => s ? `${Math.floor(s/60)}:${pad(Math.round(s%60) === 60 ? 59 : Math.round(s%60))}` : "–";
function barChart(el, labels, vals, opts){
  opts = opts || {};
  if (labels.length > 16 && !opts.every) { const c = labels.length - 16; opts = {...opts, hi:opts.hi - c, plan:opts.plan && opts.plan.slice(c)}; labels = labels.slice(c); vals = vals.slice(c); }
  const top = Math.max(opts.min||10, ...vals.map(v => v||0), ...(opts.plan||[]).map(v => v||0));
  const step = opts.step || (top > 1000 ? Math.pow(10, Math.floor(Math.log10(top)))/(String(Math.round(top))[0] < 4 ? 2 : 1) : top > 400 ? 100 : top > 200 ? 50 : top > 100 ? 20 : top > 40 ? 10 : top > 20 ? 5 : 2), ymax = Math.ceil(top/step)*step;
  const W = chartW(el), H = 230, l = 38, r = 8, t = 10, b = 26, bw = (W-l-r)/Math.max(1,labels.length);
  const Y = v => t + (1 - v/ymax)*(H-t-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-height:260px" role="img" aria-label="${esc(opts.aria||"chart")}">`;
  for (let v=0; v<=ymax; v+=step) s += `<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(v)+3}" text-anchor="end">${v}</text>`;
  labels.forEach((lb,i) => {
    const ww = Math.min(64, bw*0.7), x = l + i*bw + (bw-ww)/2, v = vals[i]||0, pv = opts.plan ? opts.plan[i] : null;
    if (pv) s += `<rect x="${x}" y="${Y(pv)}" width="${ww}" height="${Y(0)-Y(pv)}" rx="3" fill="none" stroke="var(--edge)"/>`;
    if (v > 0) s += `<rect x="${x+2}" y="${Y(v)}" width="${Math.max(1,ww-4)}" height="${Y(0)-Y(v)}" rx="3" fill="${i===opts.hi?"var(--tram)":"var(--cobalt)"}"><title>${esc(lb)}: ${v.toFixed(1)}${opts.unit||""}</title></rect>`;
    if (opts.every ? i % opts.every === (labels.length-1) % opts.every : (labels.length <= 16 || i % 2 === 0)) s += `<text x="${x+ww/2}" y="${H-8}" text-anchor="middle">${esc(lb)}</text>`;
  });
  el.innerHTML = s + `</svg>` + (vals.some(v => v > 0) ? "" : `<div class="small muted">${esc(opts.empty||"No data yet.")}</div>`);
}
function spark(vals, opts){
  opts = opts || {}; const pts = vals.map((v,i) => [i,v]).filter(p => p[1] !== null && Number.isFinite(p[1]));
  if (pts.length < 2) return "";
  const W = 200, H = 48, pad = 4, xs = vals.length - 1 || 1;
  let lo = Math.min(...pts.map(p => p[1]), ...(opts.plan||[]).filter(Number.isFinite)), hi = Math.max(...pts.map(p => p[1]), ...(opts.plan||[]).filter(Number.isFinite));
  if (opts.zero) lo = Math.min(lo, 0); if (hi - lo < (opts.minSpan||1)) { const c = (hi+lo)/2; lo = c - (opts.minSpan||1)/2; hi = c + (opts.minSpan||1)/2; }
  const X = i => pad + i/xs*(W-2*pad), Y = v => pad + (1-(v-lo)/(hi-lo))*(H-2*pad);
  let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(opts.aria||"trend")}">`;
  if (opts.plan) { const pp = opts.plan.map((v,i) => Number.isFinite(v) ? `${X(i)},${Y(v)}` : null).filter(Boolean); if (pp.length > 1) svg += `<polyline points="${pp.join(" ")}" fill="none" stroke="var(--muted)" stroke-dasharray="4 3" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`; }
  const line = pts.map(p => `${X(p[0])},${Y(p[1])}`).join(" ");
  svg += `<polyline points="${line}" fill="none" stroke="var(--cobalt)" stroke-width="1.75" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const L = pts[pts.length-1]; svg += `<path d="M${X(L[0])} ${Y(L[1])} h0" fill="none" stroke="var(--tram)" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  return svg + `</svg>`;
}
function weekSeries(m){
  const w0 = weekOf(SEASON_START), t = today(), out = [];
  for (let n = w0; n <= m.curWeek; n++){
    const start = addDays(PLAN_START,(n-1)*7), wp = weekPlan(n), wk = m.weeks[n] || {runs:0,km:0,gym:0,checkins:new Set()};
    let tr = 0, tgm = 0, td = 0, lookHit = 0, lookPos = 0;
    for (let i=0;i<7;i++){ const d = addDays(start,i); if (d < SEASON_START || d > t) continue; td++; if (wp[i].run) tr++; if (wp[i].gym) tgm++; const act = lookActiveOn(d); lookPos += act.length; const L = m.looks[d]; if (L) lookHit += act.filter(h => L.set.has(h.id)).length; }
    const ck = [...wk.checkins].filter(d => d <= t).length;
    const need = tr + tgm + td, got = Math.min(wk.runs, tr) + Math.min(wk.gym, tgm) + Math.min(ck, td);
    const ws = m.weights.filter(x => weekOf(x.date) === n);
    out.push({n, km:wk.km, plan:PLAN_KM[n], adh: need ? got/need*100 : null, habit: lookPos ? lookHit/lookPos*100 : null, bw: ws.length ? ws.reduce((a,x) => a + +x.kg, 0)/ws.length : null,
      xp: m.items.filter(it => weekOf(it.date) === n && it.date >= SEASON_START).reduce((a,it) => a+it.xp, 0), gym:wk.gym, gymPlan:targets(n).gym, days:td});
  }
  return out;
}
function renderTrends(m){
  const S = weekSeries(m), last = S[S.length-1], prev = S[S.length-2];
  const card = (label, val, d, sv, empty) => `<div class="trend"><span class="l">${esc(label)}</span><b>${val}</b>${d}${sv || `<span class="small muted" style="margin-top:4px">${esc(empty)}</span>`}</div>`;
  const delta = (a, b, unit, dec, goodUp) => { if (a == null || b == null) return `<span class="d">this week so far</span>`; const x = a - b; if (Math.abs(x) < Math.pow(10,-dec)/2) return `<span class="d">same as last week</span>`; const cls = goodUp == null ? "" : (x > 0) === goodUp ? " up" : " down"; return `<span class="d${cls}">${x > 0 ? "+" : ""}${x.toFixed(dec)}${unit} vs last week</span>`; };
  const g = k => S.map(x => x[k]), e2 = "The line starts once there are 2 weeks.";
  $("trends").innerHTML = [
    card("Run km per week", last.km.toFixed(1) + (last.plan ? ` <small style="font-size:13px;color:var(--muted)">/ ${last.plan}</small>` : ""), delta(last.km, prev && prev.km, " km", 1, null), spark(g("km"), {plan:g("plan"), zero:true, aria:"Weekly km"}), e2),
    card("Plan adherence", last.adh == null ? "–" : Math.round(last.adh)+"%", delta(last.adh, prev && prev.adh, " pts", 0, true), spark(g("adh"), {zero:true, minSpan:20, aria:"Plan adherence by week"}), "Runs, gym and check-ins done vs planned, so far. "+e2),
    card("Daily habits", last.habit == null ? "–" : Math.round(last.habit)+"%", delta(last.habit, prev && prev.habit, " pts", 0, true), spark(g("habit"), {zero:true, minSpan:20, aria:"Habit % by week"}), e2),
    card("Bodyweight (week avg)", last.bw == null ? "–" : last.bw.toFixed(1)+" kg", last.bw == null ? `<span class="d">no weigh-ins this week</span>` : delta(last.bw, prev && prev.bw, " kg", 1, null), spark(g("bw"), {minSpan:1, aria:"Weekly average bodyweight"}), "Needs weigh-ins in 2 different weeks."),
    card("XP per week", last.xp.toLocaleString("en-GB"), delta(last.xp, prev && prev.xp, " XP", 0, true), spark(g("xp"), {zero:true, aria:"XP per week"}), e2),
  ].join("");
  // gym and habits weekly charts
  barChart($("gymWeekChart"), S.map(x => "W"+x.n), S.map(x => x.gym), {plan:S.map(x => x.gymPlan), hi:S.length-1, min:5, unit:" sessions", aria:"Gym sessions per week vs plan", empty:"Each week's gym sessions show here against the plan."});
  barChart($("lookWeekChart"), S.map(x => "W"+x.n), S.map(x => x.habit == null ? 0 : Math.round(x.habit)), {hi:S.length-1, min:100, unit:"%", aria:"Daily habits ticked by week", empty:"Tick habits on this tab and each week's % shows here."});
  return S;
}
function consistencyScore(S){
  const days = S.reduce((a,x) => a + x.days, 0); if (days < 7) return null;
  const w = S.filter(x => x.adh != null); return w.reduce((a,x) => a + x.adh*x.days, 0) / w.reduce((a,x) => a + x.days, 0) / 10;
}
function renderOverall(m, S){
  const num = v => Number.isFinite(+v) && v !== null && v !== "" ? +v : null;
  const gr = ratings.gym ? num(ratings.gym.overall) : null, cs = consistencyScore(S);
  const parts = [
    {t:"Body & fitness", v:gr, s:gr == null ? "pending: photos + data" : "coach rating "+fmtDate(ratings.gym.date), href:"#gym"},
    {t:"Consistency", v:cs, s:cs == null ? "after your first 7 days" : "plan adherence this season", href:"#summary"},
  ];
  const have = parts.filter(p => p.v != null), ready = gr != null;
  const ov = ready ? have.reduce((a,p) => a+p.v, 0)/have.length : null;
  const pg = ratings.gym && num(ratings.gym.prev);
  const prevOv = ready && pg != null ? (cs != null ? (pg + cs)/2 : pg) : null;
  let h = `<div class="head"><h2>Overall rating</h2><span class="chip${ready ? " ok" : ""}">${ready ? "Live" : "Pending"}</span></div><div class="ovr"><div><div class="big">${ov == null ? "–" : ov.toFixed(1)}<small> / 10</small></div>${ov != null && prevOv != null ? `<div class="small ${ov >= prevOv ? "" : "muted"}">${ov >= prevOv ? "+" : ""}${(ov-prevOv).toFixed(1)} since last rating</div>` : ""}</div><div class="parts">${parts.map(p => `<a class="pt" href="${p.href}" style="text-decoration:none;color:inherit"><span class="small muted">${esc(p.t)}</span><b>${p.v == null ? "–" : p.v.toFixed(1)}</b><span class="small muted">${esc(p.s)}</span></a>`).join("")}</div></div>`;
  h += `<p class="small muted" style="margin:10px 0 0">${ready ? "Average of the two. Running fitness sits inside Body & fitness. Re-rated about monthly from your real photos and logs." : "Shows once the coach rating is in. Nothing here is estimated: upload this week's body photos and the first rating follows."}</p>`;
  $("overall").innerHTML = h;
}
function renderLong(m){
  const w0 = weekOf(SEASON_START), last = Math.max(w0+4, m.curWeek), first = Math.max(w0, last-15), ws = [];
  for (let w=first; w<=last; w++) ws.push(w);
  barChart($("longChart"), ws.map(w => "W"+w), ws.map(w => (m.weeks[w]||{}).long||0), {unit:" km", hi:ws.indexOf(m.curWeek), aria:"Longest run per week", empty:"Your longest run each week shows here. The plan builds it slowly toward 32–35 km by late summer.", min:10});
}
function renderPace(m){
  const t = today(), runs = m.runs.filter(r => paceOf(r) && dayDiff(r.date, t) <= 120 && dayDiff(r.date,t) >= 0 && paceOf(r) > 150 && paceOf(r) < 600).sort((a,b) => a.date < b.date ? -1 : 1);
  if (!runs.length){ $("paceChart").innerHTML = `<div class="empty small">No runs with a time in the last 120 days.</div>`; return; }
  const ps = runs.map(paceOf), lo = Math.min(...ps, 360) - 15, hi = Math.max(...ps, 405) + 15;
  const W = chartW($("paceChart")), H = 230, l = 44, r = 10, tp = 10, b = 26, d0 = addDays(t,-120);
  const X = d => l + dayDiff(d0, d)/120*(W-l-r), Y = p => tp + (p - lo)/(hi - lo)*(H-tp-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" style="max-height:260px" role="img" aria-label="Pace of each run">`;
  s += `<rect x="${l}" y="${Y(360)}" width="${W-l-r}" height="${Y(405)-Y(360)}" fill="color-mix(in srgb,var(--good) 16%,transparent)"/>`;
  for (let p = Math.ceil(lo/30)*30; p <= hi; p += 30) s += `<line x1="${l}" x2="${W-r}" y1="${Y(p)}" y2="${Y(p)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(p)+3}" text-anchor="end">${fmtP(p)}</text>`;
  [0,30,60,90,120].forEach(dd => { const d = addDays(d0,dd); s += `<text x="${X(d)}" y="${H-8}" text-anchor="${dd===120?"end":dd===0?"start":"middle"}">${parse(d).toLocaleDateString("en-GB",{day:"numeric",month:"short"})}</text>`; });
  runs.forEach(r => { s += `<circle cx="${X(r.date)}" cy="${Y(paceOf(r))}" r="${Math.max(3, Math.min(9, r.km))}" fill="${inSeason(r.date)?"var(--cobalt)":"var(--muted)"}" fill-opacity=".8" stroke="var(--panel)"><title>${esc(fmtDate(r.date))}: ${r.km.toFixed(1)} km at ${fmtP(paceOf(r))}/km</title></circle>`; });
  $("paceChart").innerHTML = s + `</svg><div class="small muted">Faster is higher. Bigger dot = longer run. Grey = before the season started. Most of your running should land in the green easy band; only planned quality sessions go faster.</div>`;
}
function renderTargets(m){
  const rows = [{l:"Sub-4:00", s:4*3600}, {l:"Sub-3:30", s:3.5*3600}, {l:"Sub-3:00", s:3*3600}];
  if (m.pred) rows.push({l:"Current prediction", s:m.pred, cur:true});
  let h = `<div class="tablewrap"><table class="dtable"><thead><tr><th>Goal</th><th class="num">Pace /km</th><th class="num">10 km</th><th class="num">Half</th><th class="num">30 km</th></tr></thead><tbody>`;
  rows.forEach(r => { const p = r.s/RACE_KM; h += `<tr${r.cur?' style="font-weight:700"':""}><td>${esc(r.l)}</td><td class="num">${fmtP(p)}</td><td class="num">${fmtT(p*10)}</td><td class="num">${fmtT(p*21.0975)}</td><td class="num">${fmtT(p*30)}</td></tr>`; });
  h += `</tbody></table></div><p class="small muted" style="margin:8px 0 0">Even splits at goal pace. Marathon pace only becomes a session from the marathon-specific phase (week 33).</p>`;
  $("targets").innerHTML = h;
}
function renderBench(m){
  let h = `<div class="tablewrap"><table class="dtable"><thead><tr><th>Date</th><th>Test</th><th class="num">Time</th><th class="num">Pace</th><th class="num">Marathon est.</th></tr></thead><tbody>`;
  m.tests.forEach(x => { h += `<tr><td>${esc(fmtDate(x.date))}</td><td>${esc(x.name||"Test")}</td><td class="num">${fmtT(x.sec)}</td><td class="num">${fmtP(x.sec/x.km)}</td><td class="num">${fmtT(riegel(x.sec,x.km))}</td></tr>`; });
  [{d:"2024-09-14", n:"5 km PB (2024)", km:5, sec:HIST["5k"]}, {d:"2024-10-06", n:"10 km PB (2024)", km:10, sec:HIST["10k"]}].forEach(x => { h += `<tr class="faded"><td>${esc(fmtDate(x.d))}</td><td>${esc(x.n)}</td><td class="num">${fmtT(x.sec)}</td><td class="num">${fmtP(x.sec/x.km)}</td><td class="num">${fmtT(riegel(x.sec,x.km))}</td></tr>`; });
  h += `</tbody></table></div><p class="small muted" style="margin:8px 0 0">${m.tests.length ? "" : "No tests this season yet. First one: 5 km time trial, Thu 13 Feb. "}Faded rows are history, not current fitness. Short-race estimates assume full marathon training behind them.</p>`;
  $("bench").innerHTML = h;
}
function renderMilestones(){
  const t = today();
  $("milestones").innerHTML = `<div class="mlist">${MILESTONES.map(x => { const d = dayDiff(t, x.d); return `<div><span class="${d<0?"past":""}"><b>${esc(x.t)}</b> · ${esc(fmtDate(x.d))}</span><span class="num small">${d < 0 ? "done" : d === 0 ? "today" : "in "+d+" d"}</span></div>`; }).join("")}<div><span><b>Plan week 1</b> · ${esc(fmtDate(PLAN_START))}</span><span class="num small">${dayDiff(t,PLAN_START) > 0 ? "in "+dayDiff(t,PLAN_START)+" d" : "started"}</span></div></div>`;
}
function renderRunTable(m){
  const rows = m.runs.filter(r => r.date >= "2025-01-01");
  $("runCount").textContent = `${rows.length} runs since Jan 2025`;
  if (!rows.length){ $("runTable").innerHTML = `<div class="empty small">No runs yet. Sync Strava from the Log page.</div>`; return; }
  $("runTable").innerHTML = `<table class="dtable"><thead><tr><th>Date</th><th>Run</th><th class="num">km</th><th class="num">Time</th><th class="num">Pace</th><th class="num">Strain</th><th class="num">Effort</th><th>Source</th><th></th></tr></thead><tbody>${rows.map(r => `<tr class="clickrow${inSeason(r.date)?"":" faded"}" data-runrow="${esc(r.id)}" tabindex="0" title="Open full breakdown"><td>${esc(fmtDate(r.date))}</td><td>${esc(r.name)}</td><td class="num">${r.km.toFixed(2)}</td><td class="num">${r.sec?fmtT(r.sec):"–"}</td><td class="num">${fmtP(paceOf(r))}</td><td class="num">${r.re != null ? r.re : "–"}</td><td class="num">${r.rpe ? r.rpe+"/10" : "–"}</td><td>${esc(r.src)}${inSeason(r.date)?"":" · pre-season"}</td><td><button type="button" class="mini" data-run="${esc(r.id)}">Open</button></td></tr>`).join("")}</tbody></table>`;
}

// ---------- gym page ----------
let liftPick = null;
function renderGym(m){
  const w = m.curWeek, wk = m.weeks[w] || {gym:0}, tg = targets(w);
  const keys = Object.keys(m.lifts), last = m.gym.slice().sort((a,b) => a.date < b.date ? 1 : -1)[0];
  const improve = keys.map(k => { const ss = m.lifts[k].sessions.filter(x => x.e1rm); return ss.length > 1 ? {n:m.lifts[k].name, d:(ss[ss.length-1].e1rm/ss[0].e1rm-1)*100} : null; }).filter(Boolean).sort((a,b) => b.d-a.d)[0];
  const setsWk = m.gym.filter(g => weekOf(g.date) === w).reduce((s,g) => s + (g.exercises||[]).reduce((a,e) => a + (+e.sets||0), 0), 0);
  $("gymSub").textContent = `week ${w}`;
  $("gymStats").innerHTML = [
    tileHTML("gym","Season sessions", String(m.gym.length), `since ${fmtDate(SEASON_START)}`),
    tileHTML("gym","Working sets this week", String(setsWk), "from logged exercises"),
    tileHTML("gym","Most improved", improve ? improve.n : "–", improve ? `${improve.d >= 0 ? "+" : ""}${improve.d.toFixed(1)}% (weight and reps combined)` : "needs 2+ sessions of a lift", improve && improve.d > 0 ? "ok" : ""),
  ].join("");
  // split
  const wp = WEEK, names = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const count = n => m.gym.filter(g => g.session === n).length;
  const rt = n => { const r = ROUTINES[n]; return r && r.length ? `<details class="rtn"><summary class="small muted">${r.length} exercises</summary><div class="small">${r.map(x => `<div>${esc(x.n)} <span class="muted">${esc(routineTxt(x))}${x.note ? " · "+esc(x.note) : ""}</span></div>`).join("")}</div></details>` : ""; };
  $("gymSplit").innerHTML = `<div class="mlist">${wp.map((d,i) => `<div style="flex-wrap:wrap"><span><b>${names[i]}</b> · ${d.gym ? esc(d.gym) : d.run ? "Run" : "Rest"}${d.gym && d.run ? " <span class=\"muted\">(after run)</span>" : ""}</span><span class="num small">${d.gym ? count(d.gym)+" logged" : ""}</span>${d.gym ? rt(d.gym) : ""}</div>`).join("")}</div><p class="small muted" style="margin:8px 0 0">Progression: once every set hits the top of the rep range, add 2.5 kg, or go up one pin or dumbbell on cable and dumbbell stacks. Finish most sets with 1–2 reps left, leg sets with 2–3. Holding a weight for a few weeks is fine while cutting. In a new gym, the first session sets new machine baselines.</p>`;
  // recent sessions
  const rs = m.gym.slice().sort((a,b) => a.date < b.date ? 1 : -1).slice(0,15);
  $("gymTable").innerHTML = rs.length ? `<table class="dtable"><thead><tr><th>Date</th><th>Session</th><th>Exercises</th></tr></thead><tbody>${rs.map(g => `<tr class="clickrow" data-gymrow="${esc(g.id)}" tabindex="0" title="Open session breakdown"><td>${esc(fmtDate(g.date))}</td><td>${esc(g.session||"Gym")}</td><td class="wrap small">${(g.exercises||[]).map(e => `${esc(e.name)} ${esc(repsTxt(e))}${e.kg ? " @ "+esc(e.kg)+" kg" : ""}`).join("<br>") || esc(g.note || "–")}</td></tr>`).join("")}</tbody></table>` : `<div class="empty small">No sessions yet. Log one on the Log page and paste your exercises.</div>`;
  // lift progress
  const sel = $("liftSel");
  const sorted = keys.sort((a,b) => m.lifts[b].sessions.length - m.lifts[a].sessions.length);
  if (!sorted.length){ sel.innerHTML = `<option>No lifts yet</option>`; sel.disabled = true; $("liftChart").innerHTML = `<div class="empty small">Log a gym session with exercises (for example "Back squat 3x8 60kg") and each lift gets its own progress chart here.</div>`; $("liftTable").innerHTML = ""; return; }
  sel.disabled = false;
  if (!liftPick || !m.lifts[liftPick]) liftPick = sorted[0];
  sel.innerHTML = sorted.map(k => `<option value="${esc(k)}"${k===liftPick?" selected":""}>${esc(m.lifts[k].name)} (${m.lifts[k].sessions.length})</option>`).join("");
  const L = m.lifts[liftPick], pts = L.sessions.filter(x => +x.kg > 0);
  if (!pts.length) $("liftChart").innerHTML = `<div class="empty small">${esc(L.name)} has no weight logged (bodyweight exercise). Reps: ${L.sessions.map(x => esc(x.txt)).join(" → ")}</div>`;
  else {
    const lo = Math.floor(Math.min(...pts.map(p => +p.kg))*0.9), hi = Math.ceil(Math.max(...pts.map(p => +p.kg))*1.1);
    const W = chartW($("liftChart")), H = 230, l = 40, r = 30, tp = 12, b = 26;
    const X = i => pts.length === 1 ? (l+W-r)/2 : l + i*(W-l-r)/(pts.length-1), Y = v => tp + (hi - v)/(hi - lo || 1)*(H-tp-b);
    let s = `<svg viewBox="0 0 ${W} ${H}" style="max-height:260px" role="img" aria-label="Weight lifted for ${esc(L.name)}">`;
    const st = Math.max(1, Math.round((hi-lo)/4));
    for (let v=lo; v<=hi; v+=st) s += `<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(v)+3}" text-anchor="end">${v}</text>`;
    if (pts.length > 1) s += `<polyline points="${pts.map((p,i) => X(i)+","+Y(+p.kg)).join(" ")}" fill="none" stroke="var(--cobalt)" stroke-width="2.5"/>`;
    pts.forEach((p,i) => { s += `<circle cx="${X(i)}" cy="${Y(+p.kg)}" r="5" fill="${i===pts.length-1?"var(--tram)":"var(--cobalt)"}" stroke="var(--panel)" stroke-width="2"><title>${esc(fmtDate(p.date))}: ${esc(p.txt)}</title></circle><text x="${X(i)}" y="${Y(+p.kg)-9}" text-anchor="middle">${esc(repsTxt(p))}</text>`; if (pts.length <= 12 || i % 2 === 0) s += `<text x="${X(i)}" y="${H-8}" text-anchor="middle">${parse(p.date).toLocaleDateString("en-GB",{day:"numeric",month:"short"})}</text>`; });
    $("liftChart").innerHTML = s + `</svg><div class="small muted">The weight you lifted each session, with sets × reps above each point. More reps at the same weight is progress too.</div>`;
  }
  $("liftTable").innerHTML = `<table class="dtable"><thead><tr><th>Lift</th><th class="num">Sessions</th><th>Latest</th><th class="num">Current weight</th><th class="num">Change</th></tr></thead><tbody>${sorted.map(k => { const ss = m.lifts[k].sessions, w1 = ss.filter(x => +x.kg > 0), best = w1.length ? +w1[w1.length-1].kg : null, ch = w1.length > 1 ? +w1[w1.length-1].kg - +w1[0].kg : null; return `<tr><td>${esc(m.lifts[k].name)}</td><td class="num">${ss.length}</td><td>${esc(ss[ss.length-1].txt)}</td><td class="num">${best ? best+" kg" : "–"}</td><td class="num">${ch === null ? "–" : (ch > 0 ? "+" : "")+ch.toFixed(1)+" kg"}</td></tr>`; }).join("")}</tbody></table>`;
}
$("calPrev").addEventListener("click", () => { const [y,mo] = calMonth.split("-").map(Number); const d = new Date(y, mo-2, 1); calMonth = d.getFullYear()+"-"+pad(d.getMonth()+1); renderLookMonth(model()); });
$("calNext").addEventListener("click", () => { const [y,mo] = calMonth.split("-").map(Number); const d = new Date(y, mo, 1); calMonth = d.getFullYear()+"-"+pad(d.getMonth()+1); renderLookMonth(model()); });
$("liftSel").addEventListener("change", e => { liftPick = e.target.value; renderGym(model()); });

// ---------- forms ----------
const FORMS = {
  reading: `<label>Date<input type="date" name="date" required></label>
    <label style="grid-column:span 2">Book<input type="text" name="title" id="f-rd-title" list="f-rd-list" maxlength="120" required placeholder="What are you reading?"></label><datalist id="f-rd-list"></datalist>
    <label>Minutes<input type="number" name="minutes" id="f-rd-min" min="0" max="600" placeholder="${READ_DAILY_MIN}"></label>
    <label>Page you're on now<input type="number" name="page" id="f-rd-page" min="1" max="5000" placeholder="e.g. 42"></label>
    <button class="primary" type="submit">Log reading · 1 XP per minute (max 40)</button>
    <span class="small muted" style="grid-column:1/-1" id="f-rd-hint">Daily goal: ${READ_DAILY_MIN} minutes or ${READ_DAILY_PAGES} pages. Fill in either one.</span>`,
  study: `<label>Date<input type="date" name="date" required></label>
    <label>Subject<select name="subject" id="f-st-subj">${SUBJECTS.map(x => `<option value="${x.id}">${x.n}</option>`).join("")}</select></label>
    <label>Minutes<input type="number" name="minutes" id="f-st-min" min="1" max="600" required placeholder="15"></label>
    <label style="grid-column:1/-1"><span id="f-st-notelab">What you did (optional)</span><input type="text" name="note" id="f-st-note" maxlength="200" placeholder="e.g. Language Transfer track 12, CS50 week 1 lecture"></label>
    <input type="hidden" name="lesson" id="f-st-lesson"><input type="hidden" name="habit" id="f-st-habit">
    <button class="primary" type="submit">Log · 1 XP per minute (max ${XP.studyCap})</button>`,
  finished: `<label>Date<input type="date" name="date" required></label>
    <label style="grid-column:span 2">Title<input type="text" name="title" maxlength="120" required placeholder="e.g. The Psychology of Money"></label>
    <label>Type<select name="type"><option>Book</option><option>Course</option><option>Podcast series</option><option>Documentary</option><option>Other</option></select></label>
    <label>Subject<select name="subject">${SUBJECTS.map(x => `<option value="${x.id}">${x.n}</option>`).join("")}</select></label>
    <label style="grid-column:1/-1">Biggest takeaway, in one sentence<input type="text" name="takeaway" maxlength="280" required></label>
    <button class="primary" type="submit">Finished · +${XP.finished} XP</button>`,
  reflection: `<label>Date<input type="date" name="date" required></label>
    <label style="grid-column:1/-1">What did you learn this week that you could explain to a friend?<input type="text" name="wins" maxlength="400" required></label>
    <label style="grid-column:1/-1">What will you focus on next week?<input type="text" name="next" maxlength="300" required></label>
    <button class="primary" type="submit">Save · +${XP.reflection} XP once a week</button>`,
  checkin: `<label>Date<input type="date" name="date" id="f-ci-date" required></label>
    <label>Sleep hours · optional<input type="number" name="sleepH" id="f-ci-sleep" step="1" min="0" max="14" placeholder="7"></label>
    <label>Sleep minutes<input type="number" name="sleepM" id="f-ci-sleepm" step="1" min="0" max="59" placeholder="32"></label>
    <label>Sleep score 0–100 · optional<input type="number" name="sleepScore" id="f-ci-sscore" step="1" min="0" max="100" placeholder="Apple Health"></label>
    <label>Energy 1–5<input type="number" name="energy" id="f-ci-energy" min="1" max="5" required></label>
    <label>Soreness 1–5<input type="number" name="soreness" id="f-ci-sore" min="1" max="5" required></label>
    <label>Motivation 1–5<input type="number" name="motivation" id="f-ci-mot" min="1" max="5" required></label>
    <label>Pain?<select name="pain" id="f-ci-pain"><option value="N">No</option><option value="Y">Yes</option></select></label>
    <label>HRV (ms) · optional<input type="number" name="hrv" id="f-ci-hrv" min="5" max="250" step="1" placeholder="Apple Watch"></label>
    <label>Resting HR (bpm) · optional<input type="number" name="rhr" id="f-ci-rhr" min="30" max="120" step="1" placeholder="Apple Watch"></label>
    <label>Sleeping HR (bpm) · optional<input type="number" name="sleepHr" id="f-ci-shr" min="25" max="120" step="1" placeholder="Vitals"></label>
    <label>Respiratory rate · optional<input type="number" name="resp" id="f-ci-resp" min="5" max="40" step="0.1" placeholder="breaths/min"></label>
    <label>Blood oxygen % · optional<input type="number" name="spo2" id="f-ci-spo2" min="70" max="100" step="0.1" placeholder="Vitals"></label>
    <label>Wrist temp (°C vs usual) · optional<input type="number" name="wtemp" id="f-ci-wtemp" min="-5" max="5" step="0.01" placeholder="e.g. +0.2"></label>
    <label>VO2 max · optional, weekly<input type="number" name="vo2" id="f-ci-vo2" min="20" max="90" step="0.1" placeholder="Apple Watch"></label>
    <p class="small muted" id="f-ci-hint" style="margin:0;grid-column:1/-1">From the Health app: Heart → Heart Rate Variability, Resting Heart Rate and Cardio Fitness (VO2 max; it only updates after outdoor runs, so once a week is enough). Sleep time and Sleep score are under Sleep. Sleeping HR, respiratory rate, blood oxygen and wrist temperature are under Browse → Vitals (overnight). Watch died or not worn? Leave the watch fields blank: they stay empty, never zero. Already checked in? Pick the date and the form fills in, so you can add these later.</p>
    <button class="primary" type="submit" id="f-ci-btn">Check in · +${XP.checkin} XP</button>`,
  gym: `<label>Date<input type="date" name="date" id="f-gym-date" required></label>
    <label>Session<select name="session" id="f-gym-s"></select></label>
    <label>Note<input type="text" name="note" id="f-gym-note" maxlength="120" placeholder="how it felt, any pain"></label>
    <div class="small tgt" id="f-gym-tgt" style="grid-column:1/-1"></div>
    <label style="grid-column:1/-1">Exercises: one per line, or paste from your notes app<textarea name="ex" id="f-gym-ex" placeholder="Back squat 3x8 60kg&#10;RDL 3x10 @ 50 kg&#10;Leg press 120 x 10, 10, 8&#10;Calf raise 4x12 40kg"></textarea></label>
    <div class="preview" id="exPreview"></div>
    <button class="primary" type="submit">Log gym · +${XP.gym} XP</button>`,
  meal: `<div class="qlog presets" id="f-m-presets" style="grid-column:1/-1;margin:0"></div>
    <label>Date<input type="date" name="date" id="f-m-date" required></label>
    <label>Meal<select name="slot" id="f-m-slot">${SLOTS.map(x => `<option>${x}</option>`).join("")}</select></label>
    <label style="grid-column:span 2">What<input type="text" name="name" id="f-m-name" maxlength="80" required placeholder="e.g. Chicken wrap"></label>
    <label>Calories<input type="number" name="kcal" min="0" max="3000" required></label>
    <label>Protein (g)<input type="number" name="p" min="0" max="300" required></label>
    <label>Carbs (g, optional)<input type="number" name="c" min="0" max="600"></label>
    <label>Fat (g, optional)<input type="number" name="f" min="0" max="300"></label>
    <label style="grid-column:1/-1;display:flex;flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="save" style="width:auto">Save as a one-tap preset</label>
    <button class="primary" type="submit">Log meal</button>
    <span class="small muted" style="grid-column:1/-1">Tap a preset above to log it in one go, or type your own. Numbers from the label or an app are fine; a good estimate beats nothing.</span>`,
  protein: `<label>Date<input type="date" name="date" id="f-p-date" required></label>
    <label>Protein (g, optional)<input type="number" name="g" id="f-p-g" min="0" max="400"></label>
    <button class="primary" type="submit">Hit ${FUEL.p} g</button>`,
  run: `<label>Date<input type="date" name="date" id="f-r-date" required></label>
    <label>Distance (km)<input type="number" name="km" id="f-r-km" step="0.01" min="0.1" max="60" required></label>
    <label>Time (h:mm:ss or mm:ss)<input type="text" name="time" id="f-r-time" placeholder="30:00" required></label>
    <label>Note<input type="text" name="note" id="f-r-note" maxlength="80" placeholder="treadmill, no watch…"></label>
    <button class="primary" type="submit">Log run</button>`,
  test: `<label>Date<input type="date" name="date" id="f-t-date" required></label>
    <label>Test<select name="name" id="f-t-name"><option>5 km time trial</option><option>10 km race</option><option>Half marathon</option><option>Other</option></select></label>
    <label>Distance (km)<input type="number" name="km" id="f-t-km" step="0.001" min="1" max="42.195" value="5" required></label>
    <label>Time (h:mm:ss or mm:ss)<input type="text" name="time" id="f-t-time" placeholder="22:30" required></label>
    <button class="primary" type="submit">Log test · +${XP.test} XP</button>`,
  weight: `<label>Date<input type="date" name="date" id="f-w-date" required></label>
    <label>Bodyweight (kg)<input type="number" name="kg" id="f-w-kg" step="0.1" min="35" max="200" required></label>
    <label>Body fat % · optional<input type="number" name="bf" id="f-w-bf" step="0.1" min="3" max="60" placeholder="BFR on the scale"></label>
    <label>Muscle mass kg · optional<input type="number" name="mm" id="f-w-mm" step="0.1" min="10" max="120" placeholder="Muscle Mass"></label>
    <label>Visceral fat index · optional<input type="number" name="vfi" id="f-w-vfi" step="1" min="1" max="30" placeholder="Visceral fat"></label>
    <button class="primary" type="submit">Log weigh-in · +${XP.weight} XP</button>
    <span class="small muted" style="grid-column:1/-1">Morning, after the toilet, before food or drink. 2–3 mornings a week is enough.</span>`,
  vo2: `<label>Date<input type="date" name="date" id="f-v-date" required></label>
    <label>VO2 max (ml/kg/min)<input type="number" name="vo2" id="f-v-val" min="20" max="90" step="0.1" required placeholder="e.g. 54.1"></label>
    <p class="small muted" style="margin:0;grid-column:1/-1">Health app → Heart → Cardio Fitness. Apple only updates it after an outdoor run or walk with GPS, so log it once a week.</p>
    <button class="primary" type="submit">Save VO2 max</button>`,
  physique: `<label>Date<input type="date" name="date" id="f-pc-date" required></label>
    <label>Waist (cm)<input type="number" name="waist" id="f-pc-waist" step="0.5" min="40" max="200" placeholder="at the navel"></label>
    <label>Chest (cm)<input type="number" name="chest" id="f-pc-chest" step="0.5" min="50" max="200" placeholder="at nipple line"></label>
    <label>Arm (cm)<input type="number" name="arm" id="f-pc-arm" step="0.5" min="15" max="70" placeholder="flexed, right"></label>
    <button class="primary" type="submit">Save measurements · +${XP.physique} XP once a month</button>
    <span class="small muted" style="grid-column:1/-1">Optional. Leave any blank.`,
};
function showForm(){
  $("logForm").innerHTML = FORMS[tab];
  const gs = $("f-gym-s");
  if (gs) {
    const names = GYM_NAMES().concat(["Other"]);
    names.forEach(n => { const o = document.createElement("option"); o.textContent = n; gs.appendChild(o); });
    let auto = "";
    const fillEx = () => { const exa = $("f-gym-ex"), r = ROUTINES[gs.value], box = $("f-gym-tgt"); if (!exa || !box) return;
      if (!r || !r.length) { box.innerHTML = ""; if (exa.value === auto) { exa.value = ""; auto = ""; } exa.dispatchEvent(new Event("input")); return; }
      const lifts = liftHistory(logs.filter(l => l.kind === "gym" && l.date < ($("f-gym-date").value || today()))), ts = r.map(x => ({x, t:routineTarget(x, lifts)}));
      box.innerHTML = `<b>${esc(gs.value)} targets</b>` + ts.map(({x,t}) => `<div>${esc(x.n)} · ${esc(x.sets+" × "+String(x.reps).replace("-","–"))}${t.kg ? " @ "+esc(t.kg)+" kg" : ""}${t.ready ? ' <span class="ok">↑ hit the top last time: add 2.5 kg or the next pin</span>' : ""}${!t.last && x.note ? ` <span class="muted">(${esc(x.note)})</span>` : ""}</div>`).join("") + `<div class="muted">Pre-filled with what you did last time. Change the reps and kg to what you actually lifted before saving.</div>`;
      if (!exa.value.trim() || exa.value === auto) { auto = ts.map(({t}) => t.line).join("\n"); exa.value = auto; }
      exa.dispatchEvent(new Event("input")); };
    const syncGym = () => { const dt = $("f-gym-date").value; const want = dt && weekPlan(weekOf(dt))[dowIdx(dt)].gym; gs.value = want && names.includes(want) ? want : "Other"; fillEx(); };
    $("f-gym-date").addEventListener("change", syncGym); gs.addEventListener("change", fillEx);
    setTimeout(syncGym, 0);
  }
  const d = $("logForm").querySelector('input[type="date"]'); if (d) d.value = today();
  if (tab === "checkin") { const fill = () => { const c = logs.find(l => l.kind === "checkin" && l.date === $("f-ci-date").value);
      { const t = c && Number.isFinite(+c.sleep) ? Math.round(+c.sleep*60) : null; $("f-ci-sleep").value = t != null ? Math.floor(t/60) : ""; $("f-ci-sleepm").value = t != null ? t%60 : ""; }
      [["energy","f-ci-energy"],["soreness","f-ci-sore"],["motivation","f-ci-mot"],["hrv","f-ci-hrv"],["rhr","f-ci-rhr"],["vo2","f-ci-vo2"],["sleepScore","f-ci-sscore"],["sleepHr","f-ci-shr"],["resp","f-ci-resp"],["spo2","f-ci-spo2"],["wtemp","f-ci-wtemp"]].forEach(([k,id]) => { $(id).value = c && c[k] != null ? c[k] : ""; });
      $("f-ci-pain").value = c && c.pain === "Y" ? "Y" : "N"; $("f-ci-btn").textContent = c ? "Update check-in" : `Check in · +${XP.checkin} XP`; };
    $("f-ci-date").addEventListener("change", fill); fill(); }
  if ($("f-m-presets")) { $("f-m-presets").innerHTML = allPresets().map(p => `<button type="button" data-preset="${esc(p.id)}"${db ? "" : " disabled"}>${esc(p.name)}<span class="k">${Math.round(p.kcal)}</span></button>`).join(""); $("f-m-slot").value = guessSlot(); }
  const exa = $("f-gym-ex");
  if (exa) { const pv = () => { const px = parseExercises(exa.value); $("exPreview").innerHTML = (px.ok.length ? `<b>${px.ok.length} exercise${px.ok.length===1?"":"s"} read:</b> ` + px.ok.map(e => `${esc(e.name)} ${esc(repsTxt(e))}${e.kg ? " @ "+e.kg+" kg" : ""}`).join(" · ") : "") + (px.bad.length ? `<div class="bad">Couldn't read: ${px.bad.map(esc).join(" · ")}. Try "Name 3x8 60kg". These lines are kept as a note.</div>` : ""); }; exa.addEventListener("input", pv); pv(); }
  const nm = $("f-t-name"); if (nm) nm.addEventListener("change", () => { const k = {"5 km time trial":5,"10 km race":10,"Half marathon":21.0975}[nm.value]; if (k) $("f-t-km").value = k; });
  [...$("tabs").children].forEach(b => b.setAttribute("aria-selected", b.dataset.t === tab ? "true" : "false"));
  $("logForm").querySelector("button[type=submit]").disabled = !db;
}
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-t]"); if (!b) return; tab = b.dataset.t; showForm(); $("formMsg").textContent = ""; });

$("logForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!db) return;
  const f = Object.fromEntries(new FormData(e.target).entries());
  const doc = {kind:tab, date:f.date, createdAt:new Date().toISOString()};
  if (tab === "checkin") { const hasSl = (f.sleepH !== "" && f.sleepH != null) || (f.sleepM !== "" && f.sleepM != null); if (hasSl) doc.sleep = Math.round(((+f.sleepH||0) + (+f.sleepM||0)/60)*10000)/10000; Object.assign(doc, {energy:+f.energy, soreness:+f.soreness, motivation:+f.motivation, pain:f.pain}); if (f.hrv) doc.hrv = Math.round(+f.hrv); if (f.rhr) doc.rhr = Math.round(+f.rhr); if (f.vo2) doc.vo2 = Math.round(+f.vo2*10)/10; if (f.sleepScore !== "" && f.sleepScore != null) doc.sleepScore = Math.round(+f.sleepScore);
    const VIT = {sleepHr:1, resp:10, spo2:10, wtemp:100}, has = k => f[k] !== "" && f[k] != null && Number.isFinite(+f[k]);
    Object.keys(VIT).forEach(k => { if (has(k)) doc[k] = Math.round(+f[k]*VIT[k])/VIT[k]; });
    const old = logs.find(l => l.kind === "checkin" && l.date === doc.date);
    if (old) { const upd = {...doc, createdAt: old.createdAt || doc.createdAt, updatedAt:new Date().toISOString()}; if (!hasSl) delete upd.sleep; Object.keys(VIT).forEach(k => { if (!has(k)) delete upd[k]; }); if (!f.hrv) delete upd.hrv; if (!f.rhr) delete upd.rhr; if (!f.vo2) delete upd.vo2; if (f.sleepScore === "" || f.sleepScore == null) delete upd.sleepScore;
      const keep = {...old}; delete keep.id; if (!hasSl) delete keep.sleep; Object.keys(VIT).forEach(k => { if (!has(k)) delete keep[k]; }); if (!f.hrv) delete keep.hrv; if (!f.rhr) delete keep.rhr; if (!f.vo2) delete keep.vo2; if (f.sleepScore === "" || f.sleepScore == null) delete keep.sleepScore; const data = {...keep, ...upd};
      try { await db.doc("log/"+old.id).set(data); logs = logs.map(l => l.id === old.id ? {id:old.id, ...data} : l); render(); $("formMsg").textContent = "Check-in updated."; toast("Check-in updated"); showForm(); if ($("sheet").open && data.pain !== "Y") closeSheet(); }
      catch { $("formMsg").textContent = "Could not save. Check your connection and try again."; }
      return; } }
  if (tab === "gym") { const px = parseExercises(f.ex||""); Object.assign(doc, {session:f.session, note:f.note||"", exercises:px.ok}); if (px.bad.length) doc.unparsed = px.bad.join("\n").slice(0,1000); }
  if (tab === "protein") { if (f.g) doc.g = +f.g; }
  if (tab === "meal") { Object.assign(doc, {slot:SLOTS.includes(f.slot) ? f.slot : "Snack", name:(f.name||"").trim().slice(0,80), kcal:Math.round(+f.kcal), p:Math.round(+f.p||0)}); if (f.c !== "" && f.c != null) doc.c = Math.round(+f.c); if (f.f !== "" && f.f != null) doc.f = Math.round(+f.f);
    if (f.save && db) { const pr = {id:"u"+Date.now().toString(36), name:doc.name.slice(0,40), slot:doc.slot, kcal:doc.kcal, p:doc.p}; if (doc.c != null) pr.c = doc.c; if (doc.f != null) pr.f = doc.f; try { await db.doc("fuel/presets").set({items:[pr, ...userPresets].slice(0,30)}); userPresets = [pr, ...userPresets].slice(0,30); } catch {} } }
  if (tab === "reading") { const title = (f.title||"").trim().slice(0,120), pos = bookPos(title), page = Math.round(+f.page||0);
    Object.assign(doc, {title, minutes:Math.round(+f.minutes||0), pages: page > pos ? page - pos : 0}); if (page > 0) { doc.page = page; doc.fromPage = pos; }
    if (page > 0 && page <= pos && !doc.minutes) { $("formMsg").textContent = `Page ${page} isn't past your last logged page (${pos}). Check the page, or add minutes.`; return; }
    if (!doc.minutes && !doc.pages) { $("formMsg").textContent = "Add minutes or the page you're on."; return; } }
  if (tab === "study") { Object.assign(doc, {subject:f.subject, minutes:Math.round(+f.minutes), note:(f.note||"").slice(0,200)}); if (f.lesson) { doc.lesson = f.lesson; doc.note = (`lesson ${f.lesson}: ` + (f.note||"")).slice(0,240); } if (f.habit) doc.habit = f.habit;
    if (f.lesson && logs.some(l => l.kind === "study" && l.lesson === f.lesson)) { $("formMsg").textContent = "That lesson is already logged."; return; } }
  if (tab === "finished") Object.assign(doc, {title:(f.title||"").slice(0,120), type:f.type, subject:f.subject, takeaway:(f.takeaway||"").slice(0,280)});
  if (tab === "reflection") Object.assign(doc, {wins:(f.wins||"").slice(0,400), next:(f.next||"").slice(0,300)});
  if (tab === "weight") { doc.kg = Math.round(+f.kg*10)/10; const o = k => f[k] !== "" && f[k] != null && +f[k] > 0; if (o("bf")) doc.bf = Math.round(+f.bf*10)/10; if (o("mm")) doc.mm = Math.round(+f.mm*10)/10; if (o("vfi")) doc.vfi = Math.round(+f.vfi); }
  if (tab === "vo2") { doc.vo2 = Math.round(+f.vo2*10)/10; if (!(doc.vo2 >= 20 && doc.vo2 <= 90)) { $("formMsg").textContent = "Enter a VO2 max between 20 and 90."; return; } if (logs.some(l => l.kind === "vo2" && l.date === doc.date)) { $("formMsg").textContent = "VO2 max is already logged for that date. Delete it in Recent to replace it."; return; } }
  if (tab === "physique") { ["waist","chest","arm"].forEach(k => { if (f[k]) doc[k] = +f[k]; }); if (!doc.waist && !doc.chest && !doc.arm) { $("formMsg").textContent = "Add at least one measurement."; return; } }
  if (tab === "run" || tab === "test") {
    const sec = parseTime(f.time);
    if (!sec) { $("formMsg").textContent = "Enter the time as h:mm:ss or mm:ss, for example 22:30."; return; }
    Object.assign(doc, {km:+f.km, sec});
    if (tab === "run") doc.note = f.note||""; else doc.name = f.name;
  }
  if (tab === "weight" && logs.some(l => l.kind === "weight" && l.date === doc.date)) { $("formMsg").textContent = "There's already a weigh-in for that date. Delete it in Recent to replace it."; return; }
  if (tab === "protein" && logs.some(l => l.kind === "protein" && l.date === doc.date)) { $("formMsg").textContent = "Protein is already logged for that date."; return; }
  const before = model().xp, beforeL = levelOf(before);
  const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    const ref = await db.collection("log").add(doc);
    if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc});
    const m = render();
    const gain = m.xp - before;
    const msg = (gain > 0 ? `+${gain} XP` : "Logged") + (levelOf(m.xp) > beforeL ? ` · Level ${levelOf(m.xp)}!` : "") + (!inSeason(doc.date) ? " (pre-season, no XP)" : "");
    toast(msg, ref.id);
    $("formMsg").textContent = tab === "checkin" && doc.pain === "Y" ? "Pain logged. No running until you've told your coach where and how bad (0–10)." : "Saved.";
    showForm();
    if ($("sheet").open && !(tab === "checkin" && doc.pain === "Y")) closeSheet();
  } catch (err) {
    $("formMsg").textContent = err && err.code === "permission_denied" ? "Only the owner of this page can log entries." : "Could not save. Check your connection and try again.";
    btn.disabled = false;
  }
});
let mealBusy = false;
async function addMeal(doc){
  const before = model().xp;
  const ref = await db.collection("log").add(doc);
  if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc});
  const m = render(), g = m.xp - before; toast(`${doc.name} · ${doc.kcal} kcal` + (g > 0 ? ` · +${g} XP` : ""), ref.id);
  scheduleProtein();
}
document.addEventListener("click", async e => {
  const b = e.target.closest("button[data-preset]"); if (!b || !db || mealBusy) return;
  const p = allPresets().find(x => x.id === b.dataset.preset); if (!p) return;
  const inForm = !!b.closest("#logForm"), date = inForm && $("f-m-date") && $("f-m-date").value ? $("f-m-date").value : today();
  const slot = inForm && $("f-m-slot") ? $("f-m-slot").value : guessSlot();
  const doc = {kind:"meal", date, slot, name:p.name, kcal:p.kcal, p:p.p, preset:p.id, createdAt:new Date().toISOString()}; if (p.c != null) doc.c = p.c; if (p.f != null) doc.f = p.f;
  mealBusy = true;
  try { await addMeal(doc); if (inForm && $("sheet").open) closeSheet(); } catch { toast("Couldn't save that. Try again."); } finally { mealBusy = false; }
});
document.addEventListener("click", async e => {
  const b = e.target.closest("button[data-mdel],button[data-pdel]"); if (!b || !db) return;
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; const t0 = b.textContent; b.textContent = "Sure?"; setTimeout(() => { if (b.isConnected){ b.dataset.armed = ""; b.textContent = t0; } }, 3000); return; }
  try {
    if (b.dataset.mdel) { await db.doc("log/"+b.dataset.mdel).delete(); logs = logs.filter(l => l.id !== b.dataset.mdel); render(); scheduleProtein(); }
    else { const items = userPresets.filter(p => p.id !== b.dataset.pdel); await db.doc("fuel/presets").set({items}); userPresets = items; render(); }
  } catch { toast("Couldn't delete that."); }
});
let shopBusy = false;
document.addEventListener("click", async e => {
  const b = e.target.closest("button[data-shop]"); if (!b || !db || shopBusy) return;
  const wk = weekOf(today()), set = new Set(shopDoc && shopDoc.week === wk && Array.isArray(shopDoc.items) ? shopDoc.items : []);
  set.has(b.dataset.shop) ? set.delete(b.dataset.shop) : set.add(b.dataset.shop);
  shopDoc = {week:wk, items:[...set], updatedAt:new Date().toISOString()}; render();
  shopBusy = true; try { await db.doc("fuel/shop").set(shopDoc); } catch { toast("Couldn't save that tick."); } finally { shopBusy = false; }
});
// Protein quest ticks itself from logged meals: adds {kind:"protein", auto:true} when a day's meals reach the target, removes it if they drop below.
let protT = null, protBusy = false;
function scheduleProtein(){ clearTimeout(protT); protT = setTimeout(syncProtein, 800); }
async function syncProtein(){
  if (!db || protBusy) return; protBusy = true;
  try {
    const t = today(), dates = new Set(logs.filter(l => (l.kind === "meal" || (l.kind === "protein" && l.auto)) && dayDiff(l.date, t) <= 14 && dayDiff(l.date, t) >= 0).map(l => l.date));
    for (const d of dates) {
      const tot = Math.round(logs.filter(l => l.kind === "meal" && l.date === d).reduce((a,l) => a + (+l.p||0), 0)), goal = fuelTarget(d).p;
      const ex = logs.filter(l => l.kind === "protein" && l.date === d), auto = ex.filter(l => l.auto);
      if (tot >= goal && !ex.length) { const doc = {kind:"protein", date:d, g:tot, auto:true, createdAt:new Date().toISOString()}; const before = model().xp; const ref = await db.collection("log").add(doc); if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc}); render(); toast("Protein target hit"); }
      else if (tot < goal && auto.length) { for (const a of auto) await db.doc("log/"+a.id).delete(); logs = logs.filter(l => !auto.includes(l)); render(); }
      else if (auto.length === 1 && auto[0].g !== tot) { await db.doc("log/"+auto[0].id).set({...Object.fromEntries(Object.entries(auto[0]).filter(([k]) => k !== "id")), g:tot}); }
    }
  } catch {} finally { protBusy = false; }
}
let lookBusy = false;
document.addEventListener("click", async e => {
  if (!db || lookBusy) return;
  const hb = e.target.closest("#haircutBtn");
  const b = e.target.closest("button[data-look]");
  if (!hb && !b) return;
  const t = today(), before = model().xp;
  lookBusy = true;
  try {
    if (hb) {
      const existing = logs.filter(l => l.kind === "haircut" && l.date === t);
      if (existing.length) {
        for (const h of existing) await db.doc("log/"+h.id).delete();
        logs = logs.filter(l => !existing.includes(l)); render(); toast("Haircut removed"); return;
      }
      const doc = {kind:"haircut", date:t, createdAt:new Date().toISOString()};
      const ref = await db.collection("log").add(doc);
      if (!logs.some(l => l.id === ref.id)) logs.push({id:ref.id, ...doc});
      const m2 = render(); toast(`+${m2.xp - before} XP`, ref.id); return;
    } else {
      const id = b.dataset.look, docId = "look-"+t;
      const cur = logs.find(l => l.id === docId);
      const set = new Set(cur && Array.isArray(cur.items) ? cur.items : []);
      set.has(id) ? set.delete(id) : set.add(id);
      const data = {kind:"look", date:t, items:[...set], updatedAt:new Date().toISOString()};
      if (set.size) await db.doc("log/"+docId).set(data); else await db.doc("log/"+docId).delete();
      logs = logs.filter(l => l.id !== docId); if (set.size) logs.push({id:docId, ...data});
    }
    const m = render(), gain = m.xp - before;
    if (gain > 0) toast(`+${gain} XP`);
  } catch { toast("Couldn't save that. Try again."); }
  finally { lookBusy = false; }
});
let recBusy = false;
document.addEventListener("click", async e => {
  const b = e.target.closest("button[data-rec]"); if (!b || !db || recBusy) return;
  const t = today(), id = b.dataset.rec, docId = "rec-"+t, before = model().xp;
  recBusy = true;
  try {
    const cur = logs.find(l => l.id === docId);
    const set = new Set(cur && Array.isArray(cur.items) ? cur.items : []);
    set.has(id) ? set.delete(id) : set.add(id);
    const data = {kind:"recovery", date:t, items:[...set], updatedAt:new Date().toISOString()};
    if (set.size) await db.doc("log/"+docId).set(data); else await db.doc("log/"+docId).delete();
    logs = logs.filter(l => l.id !== docId); if (set.size) logs.push({id:docId, ...data});
    const m = render(), gain = m.xp - before;
    if (gain > 0) toast(`+${gain} XP`);
  } catch { toast("Couldn't save that. Try again."); }
  finally { recBusy = false; }
});
$("feed").addEventListener("click", async e => {
  const b = e.target.closest("button[data-del]"); if (!b || !db) return;
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Sure?"; setTimeout(() => { if (b.isConnected){ b.dataset.armed = ""; b.textContent = "Delete"; } }, 3000); return; }
  try { await db.doc("log/"+b.dataset.del).delete(); logs = logs.filter(l => l.id !== b.dataset.del); render(); scheduleProtein(); } catch { $("formMsg").textContent = "Could not delete that entry."; }
});

let toastT;
let undoId = null;
function toast(msg, id){
  const t = $("toast"); $("toastMsg").textContent = msg; t.hidden = false;
  undoId = id || null; $("toastUndo").hidden = !undoId;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; undoId = null; }, undoId ? 7000 : 2600);
}
$("toastUndo").addEventListener("click", async () => {
  const id = undoId; if (!id || !db) return;
  undoId = null; $("toastUndo").hidden = true;
  try { await db.doc("log/"+id).delete(); logs = logs.filter(l => l.id !== id); render(); scheduleProtein(); if (tab) showForm(); $("toastMsg").textContent = "Undone"; clearTimeout(toastT); toastT = setTimeout(() => $("toast").hidden = true, 1800); }
  catch { $("toastMsg").textContent = "Couldn't undo. Delete it under Recent."; }
});

// ---------- strain / load ----------
const RPE_TXT = ["","Very easy","Very easy","Easy, could chat","Easy, could chat","Steady","Steady","Hard","Hard","All-out","All-out"];
let runDet = null;
const monOf = d => addDays(d, -dowIdx(d));
function loadSums(m, end){ // Strava Relative Effort sums, by calendar date
  const reRuns = m.runs.filter(r => r.re != null);
  const sum = (a, b) => reRuns.filter(r => r.date > a && r.date <= b).reduce((s,r) => s + r.re, 0);
  const acute = sum(addDays(end,-7), end), chronic = sum(addDays(end,-28), end)/4;
  return {acute, chronic, ratio: chronic > 0 ? acute/chronic : null, n28: reRuns.filter(r => r.date > addDays(end,-28) && r.date <= end).length};
}
function acwrLabel(x){
  if (x == null) return {t:"needs data", c:""};
  if (x > 1.5) return {t:"spike", c:"bad"}; if (x > 1.3) return {t:"rising fast", c:"warn"};
  if (x >= 0.8) return {t:"sweet spot", c:"ok"}; return {t:"below base", c:""};
}
function renderLoad(m){
  const t = today(), L = loadSums(m, t), lab = acwrLabel(L.ratio), first = m.runs.filter(r => r.re != null).map(r => r.date).sort()[0];
  const young = !first || dayDiff(first, t) < 28;
  const r28 = m.runs.filter(r => dayDiff(r.date, t) < 28 && dayDiff(r.date, t) >= 0), km28 = r28.reduce((s,r) => s+r.km, 0), sec28 = r28.reduce((s,r) => s+(r.sec||0), 0), km28t = r28.filter(r => r.sec).reduce((s,r) => s+r.km, 0);
  const w0 = monOf(t), wkRuns = m.runs.filter(r => r.date >= w0 && r.date <= t), wkS = wkRuns.reduce((s,r) => s + (r.srpe||0), 0), rated = wkRuns.filter(r => r.rpe).length;
  $("loadStats").innerHTML = [
    tileHTML("running","Last 28 days", `${km28.toFixed(1)} km`, `${r28.length} runs, all sources`),
    tileHTML("running","Avg pace, 28 days", km28t ? fmtP(sec28/km28t)+" /km" : "–", "easy target 6:00–6:45"),
    tileHTML("running","7-day strain", String(Math.round(L.acute)), "acute load"),
    tileHTML("running","4-week avg strain", L.chronic ? String(Math.round(L.chronic)) : "–", "chronic, per week"),
    tileHTML("running","Acute : chronic", L.ratio != null ? L.ratio.toFixed(2) : "–", L.ratio != null ? lab.t + (young ? " · early data" : "") : "needs a few weeks of runs", lab.c),
    tileHTML("running","Effort load this week", wkS ? String(wkS) : "–", `RPE × min · ${rated}/${wkRuns.length} runs rated`),
  ].join("");
  const weeks = []; for (let i = 11; i >= 0; i--) weeks.push(addDays(w0, -7*i));
  const vals = weeks.map(ws => m.runs.filter(r => r.re != null && r.date >= ws && r.date <= addDays(ws,6)).reduce((s,r) => s + r.re, 0));
  barChart($("loadChart"), weeks.map(ws => parse(ws).toLocaleDateString("en-GB",{day:"numeric",month:"short"})), vals, {unit:" strain", hi:11, aria:"Weekly strain, last 12 weeks", every:2, empty:"Weekly strain shows here once runs with heart rate sync from Strava.", min:50});
  const noRe = m.runs.some(r => r.src === "Strava") && !m.runs.some(r => r.re != null);
  if (noRe) $("loadChart").innerHTML = `<div class="flag warn" style="margin:0">Strain needs a fresh Strava sync. <button type="button" class="mini" data-go="sync">Sync Strava</button></div>`;
  const latest = m.runs.find(r => r.src === "Strava"); // the Latest run card already asks for this one
  const due = m.runs.filter(r => r.src === "Strava" && r !== latest && !r.rpe && inSeason(r.date) && dayDiff(r.date, t) <= 14);
  $("rpeDue").innerHTML = due.length ? due.map(r => `<div class="flag warn" style="margin:0"><span>Rate your effort: ${esc(fmtDate(r.date))} · ${r.km.toFixed(1)} km</span> <button type="button" class="mini" data-run="${esc(r.id)}">Rate</button></div>`).join("") : "";
}

// ---------- latest run ----------
let runDetails = {}; // id -> summary, from db cache/rundetail and live fetches
let lrState = {};    // id -> "loading" | "err" | "ask"
function summarizeDet(det){
  const perf = det.perf || {}, st = det.st || {}, zs = det.zones || {};
  const zones = Array.isArray(zs.heart_rate_zones) ? zs.heart_rate_zones : null;
  const hasHr = !!perf.has_heartrate && Number.isFinite(+perf.average_heartrate);
  return {hasHr, avgHr: hasHr ? Math.round(+perf.average_heartrate) : null, maxHr: hasHr && Number.isFinite(+perf.max_heartrate) ? Math.round(+perf.max_heartrate) : null,
    zoneSec: hasHr && zones ? (zoneTimes(st, zones) || []).map(Math.round) : null, zones: zones ? zones.map(z => ({min:+z.min||0, max: z.max == null ? null : +z.max})) : null, zoneSrc: zs.heart_rate_zone_source || null,
    splits: kmSplits(st).map(x => ({km:Math.round(x.km*1000)/1000, sec:Math.round(x.sec), hr:x.hr})), at:new Date().toISOString()};
}
async function fetchRunSummary(id){
  const [perf, st, zs] = await Promise.all([
    stravaCall("get_activity_performance", {activity_id:id}),
    stravaCall("get_activity_streams", {activity_id:id, streams:["time","distance","heart_rate"], resolution:1000}),
    zonesCache ? Promise.resolve(zonesCache) : stravaCall("get_athlete_zones", {}).catch(() => null),
  ]);
  if (zs) zonesCache = zs;
  return {det:{perf, st, zones:zonesCache}, sum:summarizeDet({perf, st, zones:zonesCache})};
}
async function loadLatest(id, userAsked){
  if (lrState[id] === "loading") return;
  if (!mcp) { lrState[id] = "none"; renderLatest(model()); return; }
  if (!userAsked) { let st = "prompt"; try { st = perms ? await perms.state("mcp:Strava") : "prompt"; } catch {} if (st !== "granted") { lrState[id] = "ask"; renderLatest(model()); return; } }
  lrState[id] = "loading"; renderLatest(model());
  try {
    const {sum} = await fetchRunSummary(id);
    runDetails[id] = sum; lrState[id] = "ok";
    if (db) { try { const keep = Object.fromEntries(Object.entries(runDetails).sort((a,b) => (b[1].at||"").localeCompare(a[1].at||"")).slice(0,20)); await db.doc("cache/rundetail").set({runs:keep}); } catch {} }
  } catch { lrState[id] = "err"; }
  renderLatest(model());
}
function planFor(date){
  const wp = weekPlan(weekOf(date))[dowIdx(date)] || {};
  const mm = /(\d+)\s*min/i.exec(wp.note || ""), km = /(\d+(?:\.\d+)?)\s*km/i.exec(wp.note || "");
  const tt = /\bTT\b|time trial/i.test(wp.note || ""); // a test day is never judged as an easy run, even if the note names an easy fallback
  return {run:!!wp.run, note:wp.note || "", tt, min: mm && !tt ? +mm[1] : null, km: km && !tt ? +km[1] : null, easy: !tt && (!wp.note || /easy|long|recovery/i.test(wp.note))};
}
function splitsSvg(sp){
  const ps = sp.map(x => x.sec/x.km).filter(v => v > 120 && v < 900); if (ps.length < 2) return "";
  const lo = Math.min(...ps, 360) - 10, hi = Math.max(...ps, 405) + 10, cw = $("lrBody").clientWidth, W = cw ? Math.round(cw > 620 ? (cw-72)/2 : cw) : 320, H = 160, l = 36, r = 4, t = 6, b = 18, bw = (W-l-r)/sp.length;
  const Y = v => t + (v - lo)/(hi - lo)*(H-t-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pace per km">`;
  s += `<rect x="${l}" y="${Y(360)}" width="${W-l-r}" height="${Y(405)-Y(360)}" fill="color-mix(in srgb,var(--good) 16%,transparent)"/>`;
  [lo+10, (lo+hi)/2, hi-10].forEach(v => { s += `<text x="${l-4}" y="${Y(v)+3}" text-anchor="end">${fmtP(v)}</text>`; });
  sp.forEach((x,i) => { const v = x.sec/x.km, cx = l + i*bw + bw/2, fast = v < 360;
    s += `<rect x="${l+i*bw+bw*0.2}" y="${Y(v)-3}" width="${bw*0.6}" height="6" rx="3" fill="${fast ? "var(--warn)" : "var(--cobalt)"}"><title>km ${i+1}: ${fmtP(v)}/km${x.hr ? " · "+x.hr+" bpm" : ""}</title></rect>`;
    if (sp.length <= 12 || i % 2 === 0) s += `<text x="${cx}" y="${H-5}" text-anchor="middle">${x.km < 0.999 ? (i + x.km).toFixed(1) : i+1}</text>`; });
  return s + `</svg><div class="small muted">Pace per km (higher = slower). Green band = easy pace 6:00–6:45. Orange = faster than easy.</div>`;
}
function zoneBarHTML(d){
  if (!d || !d.hasHr || !d.zoneSec) return "";
  const tot = d.zoneSec.reduce((a,b) => a+b, 0); if (!tot) return "";
  return `<div class="zbar">${d.zoneSec.map((x,i) => x ? `<span style="width:${(x/tot*100).toFixed(1)}%;background:${ZCOL[i]||"var(--ink)"}" title="${ZNAME[i]}: ${fmtT(x)}"></span>` : "").join("")}</div><div class="zleg">${d.zoneSec.map((x,i) => x ? `<span><i style="background:${ZCOL[i]||"var(--ink)"}"></i>${ZNAME[i]||"Z"+(i+1)} ${fmtT(x)}</span>` : "").join("")}</div>${d.zoneSrc === "MaxHeartRateFromAge" ? `<div class="small muted" style="margin-top:6px">Zones are Strava's estimate from your age.</div>` : ""}`;
}
function renderLatest(m){
  const r = m.runs[0]; // newest run from any source (Strava or logged by hand)
  if (!r) { $("lrChip").textContent = "–"; return; }
  $("lrChip").textContent = `${fmtDate(r.date)}${dayDiff(r.date, today()) === 0 ? " · today" : dayDiff(r.date, today()) === 1 ? " · yesterday" : ""}`;
  const zs = zonesCache && Array.isArray(zonesCache.heart_rate_zones) ? zonesCache.heart_rate_zones.map(z => ({min:+z.min||0, max: z.max == null ? null : +z.max})) : null;
  const d = runDetails[r.id] || (r.man ? {...r.man, zones:zs} : null), stt = lrState[r.id];
  if (r.src === "Strava" && !d && stt === undefined) { lrState[r.id] = "pending"; setTimeout(() => loadLatest(r.id, false), 0); }
  const pl = {...planFor(r.date)}, pace = paceOf(r), mins = r.sec ? r.sec/60 : null;
  const isTest = pl.tt || /\bTT\b|time trial|parkrun|\brace\b/i.test(r.name || "") || m.tests.some(x => x.date === r.date);
  if (isTest) { pl.easy = false; pl.min = null; }
  const zi = d && d.hasHr && d.zones ? d.zones.findIndex(z => d.avgHr >= z.min && (z.max == null || z.max < 0 || d.avgHr <= z.max)) : -1;
  // verdict
  const notes = []; let cls = "ok";
  if (isTest) { const tst = m.tests.find(x => x.date === r.date); notes.push(`Time trial: a hard effort was the point, so the easy-run rules don't apply.${tst ? ` Logged as a benchmark: ${tst.km} km in ${fmtT(tst.sec)} (${fmtP(tst.sec/tst.km)}/km).` : " Log it as a benchmark with + Log time trial below."}`); }
  else if (!pl.run) notes.push("Unplanned run: fine if it was easy, but keep rest days for resting.");
  if (pl.easy && pace) {
    const ahr = d && d.hasHr ? d.avgHr : null;
    if (pace < 360 && ahr != null && ahr <= 150) notes.push(`Quicker than the 6:00–6:45 band (${fmtP(pace)}/km), but your heart rate averaged ${ahr}, under the ~150 easy cap, so it was still easy. Heart rate wins.`);
    else if (pace < 360) { cls = "warn"; notes.push(`Too fast for an easy run: ${fmtP(pace)}/km against 6:00–6:45. Slow down next time; it should feel 3–4/10.`); }
    else if (pace <= 405) notes.push(`Easy pace, right in the 6:00–6:45 band.`);
    else notes.push(`Slower than the easy band. That's fine on an easy day.`);
  }
  if (pl.min && mins) { if (mins < pl.min*0.8) { cls = "warn"; notes.push(`Shorter than planned (${Math.round(mins)} of ${pl.min} min).`); } else if (mins > pl.min*1.25) { cls = "warn"; notes.push(`Longer than planned (${Math.round(mins)} vs ${pl.min} min). Don't add volume early.`); } else notes.push(`Duration on plan (${Math.round(mins)} of ${pl.min} min).`); }
  if (pl.easy && zi >= 2) { cls = "warn"; notes.push(`Average heart rate in ${ZNAME[zi]}: too hard for easy.`); }
  if (r.rpe && pl.easy && r.rpe >= 6) { cls = "warn"; notes.push(`Felt ${r.rpe}/10, which is hard for an easy day.`); }
  const tile = (l, b, sub, c) => `<div class="tile"><span class="l">${esc(l)}</span><b>${b}</b><span class="s ${c||""}">${sub}</span></div>`;
  const paceCls = pl.easy && pace ? (pace < 360 ? "warn" : "ok") : "";
  let h = `<div class="lr-top"><b>${r.km.toFixed(2)} km</b><b>${r.sec ? fmtT(r.sec) : "–"}</b><b>${pace ? fmtP(pace)+" /km" : "–"}</b><span>${esc(r.name)}${r.elev != null ? " · "+Math.round(r.elev)+" m climb" : ""}${r.src === "Manual" ? " · logged by hand"+(r.kmEst ? ", distance estimated" : "") : ""}</span></div>${r.note ? `<div class="small muted" style="margin:-4px 0 10px">${esc(r.note)}</div>` : ""}`;
  h += `<div class="flag ${cls}">${esc(notes.join(" ") || "Logged.")}</div>`;
  h += `<div class="tiles six lr-tiles" style="margin-top:12px">` + [
    tile("Plan", esc(pl.run ? (pl.note || "Run") : "Rest day"), "planned for this day"),
    tile("Pace vs plan", pl.easy && pace ? (pace < 360 ? `${fmtP(360 - pace)} fast` : pace <= 405 ? "On target" : `${fmtP(pace - 405)} slow`) : "–", esc(pl.easy && pace ? (pace < 360 ? "per km, faster than easy" : pace <= 405 ? "inside 6:00–6:45" : "per km, slower than easy") : ""), paceCls),
    tile("Heart rate", d && d.hasHr ? `${d.avgHr} avg` : d ? "none" : "…", esc(d && d.hasHr ? `max ${d.maxHr}${zi >= 0 ? " · "+ZNAME[zi] : ""}` : d ? "no HR on this run" : stt === "loading" ? "loading from Strava" : "")),
    tile("Strain", r.re != null ? String(r.re) : "–", "Strava Relative Effort"),
    tile("Effort", r.rpe ? `${r.rpe}/10` : "–", r.rpe ? esc(`${RPE_TXT[r.rpe].toLowerCase()} · load ${r.srpe}`) : `not rated <button type="button" class="mini" data-run="${esc(r.id)}">Rate</button>`),
  ].join("") + `</div>`;
  if (d) h += `<div class="lr-grid"><div class="lr-splits"><h3>Splits</h3>${splitsSvg(d.splits) || `<div class="small muted">Too short for splits.</div>`}</div><div><h3>Heart-rate zones</h3>${zoneBarHTML(d) || `<div class="small muted">${d.hasHr ? (r.src === "Manual" ? "Zone times need the full heart-rate recording from Strava." : "No zone data.") : "No heart rate on this run."}</div>`}</div></div>`;
  else if (stt === "ask" || stt === "err") h += `<div class="small muted" style="margin-top:12px">${stt === "err" ? "Couldn't load splits and heart rate from Strava." : "Splits and heart rate load from Strava."} <button type="button" class="mini" id="lrLoad">Load from Strava</button></div>`;
  else if (stt === "loading" || stt === "pending") h += `<div class="small muted" style="margin-top:12px">Loading splits and heart rate from Strava…</div>`;
  h += `<div style="margin-top:12px"><button type="button" class="mini primary" data-run="${esc(r.id)}">${r.src === "Strava" ? "Full breakdown · route, pace, heart rate, splits" : "Full breakdown"}</button></div>`;
  $("lrBody").innerHTML = h;
}
$("lrBody").addEventListener("click", e => { if (e.target.closest("#lrLoad")) { const r = model().runs.find(x => x.src === "Strava"); if (r) loadLatest(r.id, true); } });

// Today's run: the plan for today in detail (what, how hard, how to run it), from config/plan. Nothing here is invented: durations and km come from the plan note.
function runKind(note){
  const n = note || "";
  return /\bTT\b|time trial/i.test(n) ? "tt" : /long/i.test(n) ? "long" : /very easy/i.test(n) ? "veasy" : "easy";
}
const runLabel = note => /\d/.test(note || "") ? note : runKind(note) === "long" ? "Long run, easy" : "Easy run";
function renderRunDay(m){
  const t = today(), w = weekOf(t), wp = weekPlan(w)[dowIdx(t)] || {}, pl = planFor(t), chip = $("rdChip");
  const done = m.season.filter(r => r.date === t), row = (k, v, c) => `<div><span class="k">${esc(k)}</span><span class="v ${c||""}">${v}</span></div>`;
  let h = "";
  if (!pl.run && !done.length) {
    let nx = null; for (let i = 1; i <= 10 && !nx; i++) { const d = addDays(t, i), p = planFor(d); if (p.run) nx = {d, p}; }
    chip.textContent = "Rest day"; chip.className = "chip";
    h += `<div class="flag ok">${esc(pl.note && !/^rest$/i.test(pl.note) ? pl.note.replace(/\.?$/, ".") : "No run today.")} Rest days are when the training sinks in.</div>`;
    if (nx) h += `<div class="hsum">${row("Next run", `<b>${esc(parse(nx.d).toLocaleDateString("en-GB",{weekday:"long", day:"numeric", month:"short"}))}</b> · ${esc(runLabel(nx.p.note))}`)}</div>`;
    $("rdBody").innerHTML = h; return;
  }
  const kind = runKind(pl.note), strides = /stride/i.test(pl.note);
  // readiness from this morning's check-in (same rule as Health today)
  const ci = m.checkins.find(c => c.date === t), ws = ci ? watchSignals(m, ci) : {warn:[]};
  const low = ci && ((Number.isFinite(+ci.sleep) && ci.sleep != null && +ci.sleep < 6) || +ci.energy <= 2 || +ci.soreness >= 4);
  const level = !ci ? "none" : ci.pain === "Y" ? "pain" : (low || ws.warn.length >= 2) ? "low" : ws.warn.length ? "caution" : "ready";
  if (done.length) {
    const km = done.reduce((a,r) => a + r.km, 0), sec = done.reduce((a,r) => a + (r.sec||0), 0), r0 = done[0];
    chip.textContent = `Done · ${km.toFixed(1)} km`; chip.className = "chip ok";
    h += `<div class="flag ok" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>Done: ${km.toFixed(2)} km${sec ? ` in ${fmtT(sec)}` : ""}${pl.min ? ` (plan ${pl.min} min${pl.km ? `, about ${pl.km} km` : ""})` : ""}. The verdict on pace and heart rate is in Latest run at the top.</span><button type="button" class="mini" data-run="${esc(r0.id)}">Full breakdown</button></div>`;
  } else {
    chip.textContent = `Week ${w} · ${parse(t).toLocaleDateString("en-GB",{weekday:"short"})}`; chip.className = "chip";
    const rd = {none:["warn", "Check in first: your sleep, HRV and soreness decide whether today goes as planned."], pain:["bad", "Pain reported this morning: no run today. Tell your coach where it hurts and how much (0–10)."], low:["warn", "Readiness is low this morning: cut it to 20 min very easy, or rest."], caution:["warn", "One warning sign this morning: run it, but stay at the bottom of the effort range and add nothing."], ready:["ok", "Readiness is good this morning: run it as planned."]}[level];
    h += `<div class="flag ${rd[0]}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${esc(rd[1])}</span>${level === "none" ? `<button type="button" class="mini" data-log="checkin">Check in</button>` : ""}</div>`;
  }
  // the prescription
  const estKm = pl.km ? `about ${pl.km} km` : pl.min && kind !== "tt" ? `about ${(pl.min/6.75).toFixed(1)}–${(pl.min/6).toFixed(1)} km at easy pace` : "–";
  const rows = [];
  rows.push(row("Session", `<b>${esc(runLabel(pl.note))}</b>`));
  if (kind === "tt") {
    const tot = /(\d+(?:\.\d+)?)\s*km total/i.exec(pl.note || "");
    rows.push(row("Distance", esc(`5 km on a flat route, hard but evenly paced${tot ? ` (${tot[1]} km in total with warm-up and cool-down)` : ""}`)));
    rows.push(row("Pace", esc("Start at about 4:40/km, a little slower than goal pace. Hold it to 3 km, then push if you can.")));
    rows.push(row("Effort", esc("9/10 by the last km. Heart rate will go well over 150: that's expected today.")));
    const since = m.season.filter(r => r.date < t && dayDiff(r.date, t) <= 7), hrs = since.map(r => { const d = runDetails[r.id] || r.man; return d && d.avgHr ? d.avgHr : null; }).filter(Boolean);
    const ok = hrs.length && hrs.every(x => x <= 150);
    rows.push(row("Go / no-go", esc(hrs.length ? `Easy runs in the last 7 days averaged ${hrs.join(", ")} bpm. ${ok ? "All under ~150, so it's a go if nothing aches." : "Not all under ~150, so the plan says 20 min easy today and the test moves back two weeks."}` : "Needs heart rate from this week's easy runs (under ~150) and no aches. Otherwise 20 min easy and the test moves back two weeks."), hrs.length ? (ok ? "ok" : "warn") : ""));
  } else {
    if (pl.min) rows.push(row("Time", esc(`${pl.min} min`)));
    if (estKm !== "–") rows.push(row("Distance", esc(estKm)));
    rows.push(row("Heart rate", esc(kind === "veasy" ? "Keep it well under 150 bpm the whole way." : "Under about 150 bpm (an estimate until your max HR is tested). Over it? Slow down or walk 30 s."), "ok"));
    rows.push(row("Pace", esc(kind === "veasy" ? "Slower than 6:45/km is fine. Pace doesn't matter today." : "6:00–6:45/km is a guide only. Heart rate wins if they disagree.")));
    rows.push(row("Effort", esc(kind === "veasy" ? "2–3/10: barely running." : "3–4/10: you could hold a full conversation.")));
  }
  { const prev = m.runs.find(r => r.date < t), d = prev ? (runDetails[prev.id] || prev.man) : null, pace = prev ? paceOf(prev) : null;
    if (prev && kind !== "tt" && d && d.avgHr) rows.push(row("Last time", esc(`${fmtDate(prev.date)}: ${pace ? fmtP(pace)+"/km at " : ""}${d.avgHr} bpm average. ${d.avgHr > 150 ? `That was over the cap, so start slower than ${pace ? fmtP(pace)+"/km" : "that"} today.` : "Under the cap: same again."}`), d.avgHr > 150 ? "warn" : "ok")); }
  { const pk = PLAN_KM[w], wkKm = m.season.filter(r => weekOf(r.date) === w).reduce((a,r) => a + r.km, 0), days = weekPlan(w).map((x,i) => x && x.run ? i : -1).filter(i => i >= 0), k = days.indexOf(dowIdx(t));
    rows.push(row("This week", esc(`${k >= 0 ? `Run ${k+1} of ${days.length}. ` : ""}${wkKm.toFixed(1)}${pk ? ` of ${pk}` : ""} km done so far.`))); }
  h += `<div class="hsum">${rows.join("")}</div>`;
  // how to run it
  const steps = kind === "tt" ? [
    "Warm up 10–15 min very easy, then 4 strides of 15 s with a walk back.",
    "Run the 5 km on a flat route you know. Start the watch as you start the 5 km so the split is clean.",
    "First km at about 4:40, not faster. Most people go out too fast and fade.",
    "Cool down 10 min very easy. Log it with + Log time trial in Benchmarks below.",
  ] : [
    "Start with 3–5 min of brisk walking or very slow jogging.",
    kind === "long" ? "Settle into easy effort and keep it there the whole way. The last 10 min should feel the same as the first." : "Settle into talk-test pace: if you can't speak in full sentences, slow down.",
    ...(strides ? ["Then 4 × 15 s strides on flat ground: build to fast but relaxed (not a sprint), walk 45–60 s back between each."] : []),
    "Finish easy, then 5 min of stretching (tick it in Recovery below).",
    ...(wp.gym ? [`Then the gym: ${wp.gym}.`] : []),
  ];
  h += `<h3 style="margin-top:14px">How to run it</h3><ol class="small" style="margin:6px 0 0;padding-left:20px;display:grid;gap:4px">${steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol>`;
  if (!done.length) h += `<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="mini primary" data-go="sync">Done? Sync Strava</button><button type="button" class="mini" data-log="run">Run not on Strava</button>${wp.gym ? `<a class="btn mini" href="#gym" style="text-decoration:none">${esc(wp.gym)} routine</a>` : ""}</div>`;
  $("rdBody").innerHTML = h;
}
$("rdBody").addEventListener("click", e => { if (e.target.closest("button[data-go=sync]")) syncStrava(true); });

let zonesCache = null, runOpen = null;
async function stravaCall(tool, input){
  const res = await mcp.callTool("Strava", tool, input, {cache:{staleTime:86400000, gcTime:30*86400000}});
  return res.payload || {};
}
function kmSplits(st){
  const d = st.distance || [], tm = st.time || [], hr = st.heart_rate || [];
  if (d.length < 2 || tm.length !== d.length) return [];
  const at = target => { for (let i = 1; i < d.length; i++) if (d[i] >= target) { const f = (target - d[i-1])/((d[i]-d[i-1])||1); return tm[i-1] + f*(tm[i]-tm[i-1]); } return null; };
  const out = [], total = d[d.length-1]; let prevT = tm[0] || 0;
  for (let k = 1; k*1000 <= total + 1; k++){ const tt = at(k*1000); if (tt == null) break; out.push({km:1, sec:tt - prevT, from:(k-1)*1000, to:k*1000}); prevT = tt; }
  const rest = total - out.length*1000; if (rest >= 100) out.push({km:rest/1000, sec:tm[tm.length-1] - prevT, from:out.length*1000, to:total});
  out.forEach(s => { const hs = hr.filter((h,i) => d[i] > s.from && d[i] <= s.to && h > 0); s.hr = hs.length ? Math.round(hs.reduce((a,b) => a+b, 0)/hs.length) : null; });
  return out;
}
// Route drawn from Strava GPS points as a line (no street map: the page can't load map tiles). Location is read live, never stored.
function runMapHTML(st){
  const L = (st.location || []).filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]));
  if (L.length < 5) return "";
  const lat0 = L.reduce((a,p) => a + +p[0], 0)/L.length, kx = Math.cos(lat0*Math.PI/180);
  const xs = L.map(p => +p[1]*kx), ys = L.map(p => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), span = Math.max(x1-x0, y1-y0) || 1e-6;
  const W = 440, H = Math.max(200, Math.min(380, Math.round(W*(y1-y0)/((x1-x0)||span)))), pad = 18, sc = Math.min((W-2*pad)/((x1-x0)||span), (H-2*pad)/((y1-y0)||span));
  const ox = (W - (x1-x0)*sc)/2, oy = (H - (y1-y0)*sc)/2, P = i => [ox + (xs[i]-x0)*sc, oy + (ys[i]-y0)*sc];
  const hr = st.heart_rate || [], d = st.distance || [], hasHr = hr.length === L.length && hr.some(h => h > 0);
  const col = h => h <= 0 || !Number.isFinite(h) ? "var(--cobalt)" : h <= 150 ? "var(--good)" : h <= 165 ? "var(--warn)" : "var(--bad)";
  let segs = "";
  if (hasHr) { for (let i = 1; i < L.length; i++){ const [a,b] = P(i-1), [c,e] = P(i); segs += `<line x1="${a.toFixed(1)}" y1="${b.toFixed(1)}" x2="${c.toFixed(1)}" y2="${e.toFixed(1)}" stroke="${col(hr[i])}"/>`; } }
  else segs = `<polyline fill="none" stroke="var(--cobalt)" points="${L.map((_,i) => P(i).map(v => v.toFixed(1)).join(",")).join(" ")}"/>`;
  let marks = "";
  if (d.length === L.length) for (let k = 1; k*1000 < d[d.length-1]; k++){ const i = d.findIndex(v => v >= k*1000); if (i > 0) { const [a,b] = P(i); marks += `<g><circle cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="9" fill="var(--panel)" stroke="var(--ink)" stroke-width="1"/><text x="${a.toFixed(1)}" y="${(b+3.5).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--ink)">${k}</text></g>`; } }
  const [sx,sy] = P(0), [fx,fy] = P(L.length-1);
  const wkm = (x1-x0)*111.32; // route width in km (x is already scaled by cos lat)
  const bar = wkm > 0 ? (wkm >= 2 ? 1 : wkm >= 1 ? 0.5 : 0.2) : 0, bpx = bar ? bar/wkm*((x1-x0)*sc) : 0;
  return `<h3>Route</h3><div class="routemap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Route of this run${hasHr ? ", coloured by heart rate" : ""}"><g stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${segs}</g>${marks}<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7" fill="var(--good)" stroke="var(--panel)" stroke-width="2"/><rect x="${(fx-6).toFixed(1)}" y="${(fy-6).toFixed(1)}" width="12" height="12" fill="var(--ink)" stroke="var(--panel)" stroke-width="2"/>${bpx ? `<g><line x1="${(W-pad-bpx).toFixed(1)}" y1="14" x2="${W-pad}" y2="14" stroke="var(--muted)" stroke-width="2"/><text x="${W-pad}" y="28" text-anchor="end" font-size="13" fill="var(--muted)">${bar < 1 ? bar*1000+" m" : bar+" km"}</text></g>` : ""}</svg></div>
    <div class="zleg">${hasHr ? `<span><i style="background:var(--good)"></i>HR ≤150 (easy)</span><span><i style="background:var(--warn)"></i>151–165</span><span><i style="background:var(--bad)"></i>over 165</span>` : ""}<span><i style="background:var(--good);border-radius:50%"></i>Start</span><span><i style="background:var(--ink)"></i>Finish</span><span>Numbers = km</span></div>
    <div class="small muted" style="margin-top:4px">Your GPS track from Strava, drawn as a line. There's no street map behind it because this page can't load map tiles. Open the run in Strava for the full map.</div>`;
}
// Pace, heart rate and elevation along the run, from Strava streams.
function runTraceHTML(st){
  const d = st.distance || [], v = st.velocity_smooth || [], hr = st.heart_rate || [], alt = st.altitude || [];
  if (d.length < 10) return "";
  const n = d.length, D = d[n-1] || 1, W = 440, PH = 100, gap = 14, hasHr = hr.length === n && hr.some(h => h > 0), hasAlt = alt.length === n;
  const sm = (arr, k) => arr.map((_,i) => { let s = 0, c = 0; for (let j = Math.max(0,i-k); j <= Math.min(n-1,i+k); j++) if (Number.isFinite(arr[j]) && arr[j] > 0) { s += arr[j]; c++; } return c ? s/c : null; });
  const pace = sm(v.map(x => x >= 1.2 ? x : 0), 6).map(x => x && x >= 1.2 ? 1000/x : null); // sec per km; ignore walking-stop noise
  const panels = [];
  const line = (vals, lo, hi, invert, color, y0) => { const pts = []; vals.forEach((x,i) => { if (x == null) return; const t = (x - lo)/((hi-lo)||1); pts.push(`${(d[i]/D*W).toFixed(1)},${(y0 + (invert ? t : 1-t)*PH).toFixed(1)}`); }); return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts.join(" ")}"/>`; };
  const pv = pace.filter(x => x != null).sort((a,b) => a-b);
  if (pv.length > 5) { const lo = Math.max(150, pv[Math.floor(pv.length*0.03)] - 10), hi = Math.min(600, pv[Math.floor(pv.length*0.97)] + 10); panels.push({t:"Pace", lo, hi, inv:false, vals:pace.map(x => x == null ? null : Math.min(hi, Math.max(lo, x))), col:"var(--cobalt)", lab:[fmtP(lo)+"/km", fmtP(hi)+"/km"], band:[360,405]}); }
  if (hasHr) { const hv = sm(hr, 2), lo = Math.min(...hv.filter(Boolean)) - 3, hi = Math.max(...hv.filter(Boolean)) + 3; panels.push({t:"Heart rate", lo, hi, inv:false, vals:hv, col:"var(--bad)", lab:[Math.round(hi)+" bpm", Math.round(lo)+" bpm"], cap:150}); }
  if (hasAlt) { const lo = Math.min(...alt) - 2, hi = Math.max(...alt) + 2; panels.push({t:"Elevation", lo, hi, inv:false, vals:alt, col:"var(--muted)", lab:[Math.round(hi)+" m", Math.round(lo)+" m"], area:true}); }
  if (!panels.length) return "";
  const TH = panels.length*(PH+gap+16) + 16;
  let g = "";
  panels.forEach((p, k) => { const y0 = k*(PH+gap+16) + 16;
    g += `<text x="0" y="${y0-5}" font-size="13" fill="var(--muted)">${p.t}</text><rect x="0" y="${y0}" width="${W}" height="${PH}" fill="none" stroke="var(--line)"/>`;
    if (p.t === "Pace") { // easy band 6:00-6:45 (lower on chart = slower) : pace axis: top = fast (lo), bottom = slow (hi)
      const yy = x => y0 + (x - p.lo)/((p.hi-p.lo)||1)*PH, a = Math.max(p.lo, p.band[0]), b = Math.min(p.hi, p.band[1]);
      if (b > a) g += `<rect x="0" y="${yy(a).toFixed(1)}" width="${W}" height="${(yy(b)-yy(a)).toFixed(1)}" fill="var(--good)" opacity=".14"/>`;
      const pts = []; p.vals.forEach((x,i) => { if (x != null) pts.push(`${(d[i]/D*W).toFixed(1)},${yy(x).toFixed(1)}`); }); g += `<polyline fill="none" stroke="${p.col}" stroke-width="2" points="${pts.join(" ")}"/>`;
      g += `<text x="${W-4}" y="${y0+12}" text-anchor="end" font-size="12" fill="var(--muted)">${p.lab[0]}</text><text x="${W-4}" y="${y0+PH-4}" text-anchor="end" font-size="12" fill="var(--muted)">${p.lab[1]}</text>`;
    } else {
      if (p.cap && p.cap > p.lo && p.cap < p.hi) { const y = y0 + (1 - (p.cap-p.lo)/(p.hi-p.lo))*PH; g += `<line x1="0" x2="${W}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--good)" stroke-dasharray="4 4"/><text x="4" y="${(y-3).toFixed(1)}" font-size="12" fill="var(--good)">150 easy cap</text>`; }
      if (p.area) { const pts = p.vals.map((x,i) => `${(d[i]/D*W).toFixed(1)},${(y0 + (1-(x-p.lo)/((p.hi-p.lo)||1))*PH).toFixed(1)}`); g += `<polygon fill="var(--muted)" opacity=".25" points="0,${y0+PH} ${pts.join(" ")} ${W},${y0+PH}"/>`; }
      g += line(p.vals, p.lo, p.hi, false, p.col, y0);
      g += `<text x="${W-4}" y="${y0+12}" text-anchor="end" font-size="12" fill="var(--muted)">${p.lab[0]}</text><text x="${W-4}" y="${y0+PH-4}" text-anchor="end" font-size="12" fill="var(--muted)">${p.lab[1]}</text>`;
    } });
  let ticks = ""; for (let k = 1; k*1000 < D; k++) ticks += `<text x="${(k*1000/D*W).toFixed(1)}" y="${TH-2}" text-anchor="middle" font-size="12" fill="var(--muted)">${k}</text>`;
  return `<h3>Pace, heart rate and elevation</h3><div class="routemap"><svg viewBox="0 0 ${W} ${TH+12}" role="img" aria-label="Pace, heart rate and elevation along the run">${g}<g transform="translate(0,12)">${ticks}</g></svg></div><div class="small muted" style="margin-top:4px">Across = km. Green band on pace = easy 6:00–6:45/km; higher on the chart is faster. Dashed line = ~150 bpm easy cap (an estimate until your max HR is tested).</div>`;
}
function zoneTimes(st, zones){
  const hr = st.heart_rate || [], tm = st.time || []; if (!hr.length || !zones || !zones.length) return null;
  const out = zones.map(() => 0);
  for (let i = 1; i < hr.length; i++){ const dt = (tm[i] - tm[i-1]) || 0, h = hr[i]; let z = zones.findIndex(zz => h >= (zz.min||0) && (zz.max == null || zz.max < 0 || h <= zz.max)); if (z < 0) z = h < (zones[0].min||0) ? 0 : zones.length-1; out[z] += dt; }
  return out;
}
const ZCOL = ["var(--muted)","var(--good)","var(--cobalt)","var(--warn)","var(--bad)"], ZNAME = ["Z1 easy","Z2 moderate","Z3 tempo","Z4 threshold","Z5 anaerobic"];
// Gym session breakdown: sets, volume and weight per exercise, compared with the last time you did it.
function openGym(id){
  const m = model(), g = m.gym.find(x => x.id === id); if (!g) return;
  runOpen = null; const ex = g.exercises || [];
  const reps = e => Array.isArray(e.reps) ? e.reps.reduce((a,b) => a + (+b||0), 0) : (+e.sets||0)*(+e.reps||0);
  const prevOf = e => { const k = exKey(e.name); const ps = m.gym.filter(x => x.date < g.date).sort((a,b) => a.date < b.date ? 1 : -1);
    for (const p of ps) { const f = (p.exercises||[]).find(y => exKey(y.name) === k); if (f) return {e:f, date:p.date}; } return null; };
  const vol = ex.reduce((a,e) => a + (e.kg ? reps(e)*+e.kg : 0), 0), sets = ex.reduce((a,e) => a + (Array.isArray(e.reps) ? e.reps.length : (+e.sets||0)), 0);
  $("runTitle").textContent = `${g.session || "Gym"} · ${fmtDate(g.date)}`;
  let h = `<div class="tiles six">` + [
    tileHTML("gym","Exercises", String(ex.length), ""), tileHTML("gym","Working sets", String(sets), ""),
    tileHTML("gym","Volume", vol ? Math.round(vol).toLocaleString("en-GB")+" kg" : "–", "kg × reps, weighted lifts"),
  ].join("") + `</div>`;
  if (ex.length) {
    h += `<h3>Lift by lift</h3><div class="tablewrap"><table class="dtable"><thead><tr><th>Exercise</th><th>Sets × reps</th><th class="num">kg</th><th>vs last time</th></tr></thead><tbody>${ex.map(e => { const p = prevOf(e), a = e1rm(e), b = p ? e1rm(p.e) : null;
      const dk = +e.kg - +p?.e.kg, dr = topReps(e) - topReps(p?.e || {reps:0});
      const vs = !p ? "first log" : (e.kg && p.e.kg && Math.abs(dk) >= 0.05 ? (dk > 0 ? `▲ +${dk.toFixed(1)} kg` : `▼ ${dk.toFixed(1)} kg`) : dr > 0 ? `▲ +${dr} reps` : dr < 0 ? `▼ ${dr} reps` : "same") + ` (was ${repsTxt(p.e)}${p.e.kg ? " @ "+p.e.kg+" kg" : ""})`;
      return `<tr><td>${esc(e.name)}</td><td>${esc(repsTxt(e))}</td><td class="num">${e.kg ? esc(e.kg) : "–"}</td><td class="small">${esc(vs)}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="small muted" style="margin-top:6px">"vs last time" compares with the last session that had the same exercise name: weight first, then reps.</div>`;
  } else h += `<p class="small muted">No exercises were logged for this session.</p>`;
  if (g.note) h += `<h3>Notes</h3><p class="small">${esc(g.note)}</p>`;
  $("runBody").innerHTML = h; const sh = $("runSheet"); if (typeof sh.showModal === "function" && !sh.open) sh.showModal();
}
async function openRun(id){
  const m = model(), r = m.runs.find(x => x.id === id); if (!r) return;
  runOpen = id; runDet = null;
  const sh = $("runSheet"); $("runTitle").textContent = `${r.name} · ${fmtDate(r.date)}`;
  drawRun(r, null, "Loading splits and heart rate from Strava…");
  if (typeof sh.showModal === "function" && !sh.open) sh.showModal();
  if (r.src === "Manual") { drawRun(r, null, r.man ? `Logged by hand. Heart rate: ${r.man.avgHr} avg${r.man.maxHr ? ", max "+r.man.maxHr : ""}. ${r.note || ""}` : "Logged by hand, so there are no splits or heart rate from Strava."); return; }
  if (!mcp) { drawRun(r, null, "Strava details aren't available in this view."); return; }
  try {
    const [perf, st, zs] = await Promise.all([
      stravaCall("get_activity_performance", {activity_id:id}),
      stravaCall("get_activity_streams", {activity_id:id, streams:["time","distance","heart_rate","location","altitude","velocity_smooth","cadence"], resolution:1000}),
      zonesCache ? Promise.resolve(zonesCache) : stravaCall("get_athlete_zones", {}).catch(() => null),
    ]);
    if (zs) zonesCache = zs;
    if (!runDetails[id]) { runDetails[id] = summarizeDet({perf, st, zones:zonesCache}); lrState[id] = "ok"; renderLatest(model()); }
    if (runOpen === id) { runDet = {perf, st, zones:zonesCache}; drawRun(r, runDet, ""); }
  } catch (err) {
    const c = err && err.code;
    if (runOpen === id) drawRun(r, null, c === "not_in_manifest" || c === "approval_required" ? "Allow Strava access for this page to see splits and heart rate." : c === "needs_reauth" ? "Reconnect Strava in claude.ai Settings → Connectors." : "Couldn't load the details from Strava. Try again in a minute.");
  }
}
function drawRun(r, det, msg){
  const perf = det && det.perf || {}, st = det && det.st || {}, zs = det && det.zones;
  const hasHr = det ? !!perf.has_heartrate && Number.isFinite(+perf.average_heartrate) : null;
  const zones = zs && Array.isArray(zs.heart_rate_zones) ? zs.heart_rate_zones : null;
  const avgZ = hasHr && zones ? zones.findIndex(z => +perf.average_heartrate >= (z.min||0) && (z.max == null || z.max < 0 || +perf.average_heartrate <= z.max + 0.99)) : -1;
  let h = `<div class="tiles six">` + [
    tileHTML("running","Distance", `${r.km.toFixed(2)} km`, r.elev != null ? `${Math.round(r.elev)} m climb` : ""),
    tileHTML("running","Moving time", r.sec ? fmtT(r.sec) : "–", ""),
    tileHTML("running","Avg pace", paceOf(r) ? fmtP(paceOf(r))+" /km" : "–", "easy target 6:00–6:45"),
    tileHTML("running","Strain", r.re != null ? String(r.re) : "–", "Strava Relative Effort"),
    tileHTML("running","Heart rate", hasHr ? `${Math.round(perf.average_heartrate)} avg` : det ? "none" : "…", hasHr ? `max ${Math.round(perf.max_heartrate)}${avgZ >= 0 ? " · avg in "+ZNAME[avgZ] : ""}` : det ? "no HR on this run" : ""),
    tileHTML("running","Effort", r.rpe ? `${r.rpe}/10` : "–", r.rpe ? `load ${r.srpe} (RPE × min)` : "rate it below"),
  ].join("") + `</div>`;
  h += `<h3>How hard did it feel?</h3><div class="rpe">${[1,2,3,4,5,6,7,8,9,10].map(n => `<button type="button" data-rpe="${n}" class="${r.rpe === n ? "primary" : ""}" title="${RPE_TXT[n]}" aria-pressed="${r.rpe === n}">${n}</button>`).join("")}</div><div class="small muted" style="margin-top:6px">1–2 very easy · 3–4 easy, could chat · 5–6 steady · 7–8 hard · 9–10 all-out. Easy runs should feel 3–4.</div><div class="small" id="rpeMsg" style="margin-top:4px"></div>`;
  if (msg) h += `<p class="small muted" style="margin-top:14px">${esc(msg)}</p>`;
  if (det) {
    if (hasHr) {
      const zt = zones ? zoneTimes(st, zones) : null, tot = zt ? zt.reduce((a,b) => a+b, 0) : 0;
      if (zt && tot) {
        h += `<h3>Time in heart-rate zones</h3><div class="zbar">${zt.map((s,i) => s ? `<span style="width:${(s/tot*100).toFixed(1)}%;background:${ZCOL[i]||"var(--ink)"}" title="${ZNAME[i]}: ${fmtT(s)}"></span>` : "").join("")}</div><div class="zleg">${zt.map((s,i) => `<span><i style="background:${ZCOL[i]||"var(--ink)"}"></i>${ZNAME[i] || "Z"+(i+1)} ${fmtT(s)}</span>`).join("")}</div>`;
        if (zs.heart_rate_zone_source === "MaxHeartRateFromAge") h += `<div class="small muted" style="margin-top:6px">Zones are Strava's estimate from your age, not a tested max heart rate. A hard hill or 5 km effort will show your real max later.</div>`;
      }
    } else h += `<p class="small muted" style="margin-top:14px">No heart rate on this run, so strain can't be measured from HR. Your effort rating still gives a load number.</p>`;
    h += runMapHTML(st) + runTraceHTML(st);
    const sp = kmSplits(st), alt = st.altitude || [], cad = st.cadence || [], dd = st.distance || [];
    sp.forEach(s => { const ix = dd.map((x,i) => i).filter(i => dd[i] >= s.from && dd[i] <= s.to);
      let up = 0, dn = 0; for (let j = 1; j < ix.length; j++){ const a = alt[ix[j]], b = alt[ix[j-1]]; if (Number.isFinite(a) && Number.isFinite(b)) { if (a > b) up += a-b; else dn += b-a; } }
      s.elev = alt.length ? Math.round(up - dn) : null; const cs = ix.map(i => cad[i]).filter(c => c > 0); s.cad = cs.length ? Math.round(cs.reduce((a,b) => a+b, 0)/cs.length) : null; });
    const hasCad = sp.some(s => s.cad), hasEl = sp.some(s => s.elev != null);
    if (sp.length) {
      const pmin = Math.min(...sp.filter(s => s.km >= 0.5).map(s => s.sec/s.km));
      h += `<h3>Splits</h3><div class="tablewrap"><table class="dtable"><thead><tr><th>km</th><th class="num">Time</th><th class="num">Pace</th><th class="num">Avg HR</th>${hasEl ? `<th class="num">Elev</th>` : ""}${hasCad ? `<th class="num">Cadence</th>` : ""}</tr></thead><tbody>${sp.map((s,i) => `<tr${s.km >= 0.5 && s.sec/s.km === pmin && sp.length > 1 ? ' class="cur"' : ""}><td>${s.km < 0.999 ? (i + s.km).toFixed(2) : i+1}</td><td class="num">${fmtT(s.sec)}</td><td class="num">${fmtP(s.sec/s.km)}</td><td class="num">${s.hr || "–"}</td>${hasEl ? `<td class="num">${s.elev == null ? "–" : (s.elev > 0 ? "+" : "")+s.elev+" m"}</td>` : ""}${hasCad ? `<td class="num">${s.cad || "–"}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
    }
  }
  $("runBody").innerHTML = h;
}
// ---------- detail sheet: tap any number for what it is, how it's worked out, your history, ranges, what to do ----------
const INFO_MAP = {
  // hero
  "days to race":"days", "season km":"seasonKm", "sessions done":"sessions", "badges":"badges",
  // summary
  "Sleep":"sleep", "HRV":"hrv", "Resting HR":"rhr", "VO2 max · Apple estimate":"vo2",
  "Run km per week":"wkKm", "Plan adherence":"adh", "Daily habits":"habit", "Bodyweight (week avg)":"bw", "XP per week":"xpWeek",
  "Next up":"next", "Sub-3:30":"sub330", "Season":"season", "Since the race":"sinceRace",
  "day check-in streak":"ciStreak", "full-week streak":"wkStreak",
  // running
  "Last 28 days":"km28", "Avg pace, 28 days":"pace28", "7-day strain":"acute", "4-week avg strain":"chronic", "Acute : chronic":"acwr", "Effort load this week":"effort",
  // gym
  "Season sessions":"gymSessions", "Working sets this week":"gymSets", "Most improved":"improved",
  // fuel
  "Calories":"kcal", "Protein":"protein", "Carbs":"carbs", "Fat":"fat", "Avg calories, 7 days":"kcal7", "Protein hit":"proteinHit", "Three-meal days":"meals3",
  // mind
  "Learning streak":"learnStreak", "Spanish streak":"esStreak", "French streak":"frStreak", "Things learned":"learned", "Spanish words":"esWords",
  "Reading streak":"readStreak", "This week":"readWeek", "Books finished":"books",
};
function markInfo(){
  const set = (el, k) => { if (!el || !k || el.closest("dialog")) return; el.dataset.info = k; if (!/^(A|BUTTON)$/.test(el.tagName)) { el.tabIndex = 0; el.setAttribute("role","button"); } };
  document.querySelectorAll(".tile > .l, .trend > .l, .stat > span, .fbar > .lab").forEach(l => set(l.parentElement, INFO_MAP[l.textContent.trim()]));
  document.querySelectorAll(".streak").forEach(s => { const l = s.querySelector(".small"); if (l) set(s, INFO_MAP[l.textContent.trim()]); });
  set(document.querySelector(".hero .lvl"), "xp"); set($("xpBarWrap"), "xp");
  const ob = document.querySelector("#overall .big"); if (ob) set(ob, "overall");
  set($("gauge"), "sub330"); set($("bwChip"), "bw"); set($("phaseChip"), "phase");
}
const lastDays = n => { const t = today(), a = []; for (let i = n-1; i >= 0; i--) a.push(addDays(t, -i)); return a; };
const avgOf = a => a.length ? a.reduce((x,y) => x+y, 0)/a.length : null;
function infoLine(dates, vals, o){ // daily line with y labels, optional band [lo,hi]
  o = o || {}; const pts = vals.map((v,i) => [i,v]).filter(p => p[1] != null && Number.isFinite(p[1]));
  if (pts.length < 2) return `<div class="empty small">${pts.length ? "Only 1 reading so far" : "Nothing logged yet"}. The chart appears once there are 2.</div>`;
  const W = 520, H = 170, l = 58, r = 8, t = 10, b = 24, F = o.fmt || (v => String(Math.round(v)));
  let lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
  if (o.band) { lo = Math.min(lo, o.band[0]); hi = Math.max(hi, o.band[1]); }
  if (o.zero) lo = Math.min(lo, 0);
  const span = Math.max(hi - lo, o.minSpan || 1); lo -= span*0.08; hi = lo + span*1.16;
  const X = i => l + i/Math.max(1, vals.length-1)*(W-l-r), Y = v => t + (1-(v-lo)/(hi-lo))*(H-t-b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria||"history")}">`;
  if (o.band) s += `<rect x="${l}" y="${Y(o.band[1])}" width="${W-l-r}" height="${Y(o.band[0])-Y(o.band[1])}" fill="color-mix(in srgb,var(--good) 16%,transparent)"/>`;
  [lo + (hi-lo)*0.1, (lo+hi)/2, hi - (hi-lo)*0.1].forEach(v => { s += `<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l-6}" y="${Y(v)+3}" text-anchor="end">${esc(F(v))}</text>`; });
  s += `<polyline points="${pts.map(p => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="none" stroke="var(--cobalt)" stroke-width="1.75" stroke-linejoin="round"/>`;
  pts.forEach(p => { s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${p === pts[pts.length-1] ? 4.5 : 2.5}" fill="${p === pts[pts.length-1] ? "var(--tram)" : "var(--cobalt)"}"><title>${esc(fmtDate(dates[p[0]]))}: ${esc(F(p[1]))}</title></circle>`; });
  s += `<text x="${l}" y="${H-6}">${esc(fmtDate(dates[0]))}</text><text x="${W-r}" y="${H-6}" text-anchor="end">${esc(fmtDate(dates[dates.length-1]))}</text>`;
  const vs = pts.map(p => p[1]);
  return s + `</svg><div class="small muted">${pts.length} reading${pts.length === 1 ? "" : "s"} · low ${esc(F(Math.min(...vs)))} · high ${esc(F(Math.max(...vs)))} · average ${esc(F(avgOf(vs)))}</div>`;
}
function infoBars(labels, vals, o){ const d = document.createElement("div"); barChart(d, labels, vals, {hi:labels.length-1, ...o}); return d.innerHTML; }
const calWeeks = n => { const w0 = monOf(today()), a = []; for (let i = n-1; i >= 0; i--) a.push(addDays(w0, -7*i)); return a; };
const wkLab = ws => parse(ws).toLocaleDateString("en-GB",{day:"numeric",month:"short"});
const ciOf = d => logs.find(l => l.kind === "checkin" && l.date === d);
const seeOnPage = txt => `<p class="small muted" style="margin:0">${txt}</p>`;
function infoFor(key, m){
  if (key.startsWith("badge:")) { const f = badgeFamilies(m).find(x => x.id === key.slice(6)); if (!f) return null;
    const k = famLevel(f), n = f.goals.length, secret = f.hidden && !k, next = f.goals[Math.min(k, n-1)];
    if (secret) return {t:"Secret badge", v:"???", s:"locked", what:"A hidden badge. It unlocks by surprise when you do something worth celebrating.", how:"It rewards good habits and smart training, never extra volume.", ranges:null, todo:"Keep training to plan and logging honestly."};
    const nm = i => f.names ? f.names[i] : n > 1 ? `${f.t} ${TIER[i]}` : f.t;
    return {t: famName(f), v: k ? (n > 1 ? (f.names ? `Tier ${k} of ${n}` : TIER[Math.min(2, k-1)]) : "Unlocked") : "Locked", s:`${famVal(f)} so far`, cls: k ? "ok" : "",
      chart:`<table class="dtable"><thead><tr><th>Badge</th><th>Needs</th><th></th></tr></thead><tbody>${f.goals.map((g,i) => `<tr${i < k ? ' class="cur"' : ""}><td>${esc(nm(i))}</td><td>${esc(f.d(g))}</td><td class="num">${f.val >= g ? "✓" : f.pct ? Math.round(Math.min(1, f.val)*100)+"%" : Math.round(Math.min(1, f.val/g)*100)+"%"}</td></tr>`).join("")}</tbody></table>`, chartTitle: n > 1 ? "Tiers" : "Criteria",
      what: f.hidden ? "A secret badge you've found." : `A ${f.area.toLowerCase()} badge${n > 1 ? " with " + n + " tiers" : ""}.`, how: f.how || "Counted automatically from what you log. Nothing is unlocked by hand, and no badge rewards food or sudden jumps in volume.",
      ranges:null, todo: k >= n ? "Complete. Nice." : `Next: ${f.d(next)}.`}; }
  const t = today(), S = weekSeries(m), last = S[S.length-1];
  const fmt = n => Math.round(n).toLocaleString("en-GB");
  switch (key){
  case "acwr": case "acute": case "chronic": {
    const L = loadSums(m, t), lab = acwrLabel(L.ratio), ds = lastDays(56), ser = ds.map(d => loadSums(m, d));
    const first = m.runs.filter(r => r.re != null).map(r => r.date).sort()[0], young = !first || dayDiff(first, t) < 28;
    const common = {ranges:[["Under 0.8","Below base: you're doing less than you're used to. Fine in a recovery week or taper."],["0.8–1.3","Sweet spot: building steadily."],["1.3–1.5","Rising fast: OK for a week, not several in a row."],["Over 1.5","Spike: the zone most linked to overuse injuries in team-sport studies."]], est:true,
      how:"Strain is Strava's Relative Effort for each run (from your heart rate, weighted by time in each zone). Acute = the sum over the last 7 days. Chronic = the sum over the last 28 days divided by 4, so a 'normal week' for you. Acute : chronic = acute ÷ chronic."};
    if (key === "acwr") return {t:"Acute : chronic load", v:L.ratio != null ? L.ratio.toFixed(2) : "–", s:L.ratio != null ? lab.t + (young ? " · early data" : "") : "needs a few weeks of runs with heart rate", cls:lab.c,
      chart:infoLine(ds, ser.map(x => x.ratio), {band:[0.8,1.3], fmt:v => v.toFixed(2), minSpan:0.6, aria:"Acute to chronic ratio, last 8 weeks"}), chartNote:"Last 8 weeks. Green band = 0.8–1.3.",
      what:"How this week's training compares with what your body is used to. Fitness and injury risk both follow load; a sudden jump is riskier than a high but steady load.", ...common,
      todo: L.ratio == null ? "Keep syncing runs with heart rate. It fills in over the next few weeks." : young ? `You've only got ${dayDiff(first, t)+1} days of strain data, so chronic load is still low and the ratio reads high. Treat it as a rough guide until you have four weeks of runs. Follow the plan rather than chasing the number.` : L.ratio > 1.5 ? "Make the next few days easy or rest, and don't add extra runs. Check soreness and resting HR in the check-in." : L.ratio > 1.3 ? "Fine for a single build week. Keep the easy runs truly easy (under about 150 bpm)." : L.ratio >= 0.8 ? "Carry on with the plan." : "Normal for a recovery week. If it isn't one, you've missed sessions: get back to the plan without making up the missed ones.",
      go:"running"};
    const isA = key === "acute";
    return {t: isA ? "7-day strain (acute load)" : "4-week average strain (chronic load)", v: isA ? fmt(L.acute) : L.chronic ? fmt(L.chronic) : "–", s: isA ? `${m.runs.filter(r => r.re != null && r.date > addDays(t,-7)).length} runs with heart rate in the last 7 days` : `${L.n28} runs in the last 28 days`,
      chart:infoLine(ds, ser.map(x => isA ? x.acute : x.chronic || null), {zero:true, minSpan:20, aria: isA ? "Rolling 7-day strain" : "Rolling 4-week average strain"}), chartNote:"Rolling value for each of the last 8 weeks.",
      what: isA ? "Your training stress over the last week: the 'fatigue' side." : "Your average weekly training stress over the last 4 weeks: what your body is adapted to, the 'fitness' side.",
      how:common.how, ranges:[["Rising slowly","Fitness building. Aim for a ratio of 0.8–1.3 between the two."],["Flat","Maintaining."],["Falling","Detraining or a planned recovery/taper."]], est:true,
      todo: isA ? "Compare it with the 4-week average: the Acute : chronic tile does that for you." : "Let this rise gradually through the plan. Bigger isn't better week to week; steady is.", go:"running"}; }
  case "km28": { const ws = calWeeks(12), v = ws.map(w => m.runs.filter(r => r.date >= w && r.date <= addDays(w,6)).reduce((a,r) => a + r.km, 0));
    const r28 = m.runs.filter(r => dayDiff(r.date, t) < 28 && dayDiff(r.date, t) >= 0);
    return {t:"Distance, last 28 days", v:`${r28.reduce((a,r) => a+r.km, 0).toFixed(1)} km`, s:`${r28.length} runs, Strava and manual`, chart:infoBars(ws.map(wkLab), v, {unit:" km", every:2, aria:"Km per calendar week, last 12 weeks", empty:"No runs in the last 12 weeks."}), chartNote:"Km per calendar week (Mon–Sun), last 12 weeks, including pre-season runs.",
      what:"Total running distance over the last 4 weeks.", how:"Sum of every run dated in the last 28 days, from Strava plus any run you logged by hand.",
      ranges:[["Plan weeks 1–4","14, 16, 18 and 16 km a week (about 64 km over 4 weeks)"],["Race build (later phases)","Your plan rises towards 50–65 km a week; reviewed each block"]],
      todo:"Follow the weekly plan. Distance should creep up, not jump: no more than about 10–15% more than the previous week as a rule of thumb.", go:"running"}; }
  case "pace28": { const ws = calWeeks(12), v = ws.map(w => { const rs = m.runs.filter(r => r.sec && r.km && r.date >= w && r.date <= addDays(w,6)), k = rs.reduce((a,r) => a+r.km, 0); return k ? rs.reduce((a,r) => a+r.sec, 0)/k : null; });
    const r28 = m.runs.filter(r => r.sec && dayDiff(r.date, t) < 28 && dayDiff(r.date, t) >= 0), k28 = r28.reduce((a,r) => a+r.km, 0), p = k28 ? r28.reduce((a,r) => a+r.sec, 0)/k28 : null;
    return {t:"Average pace, last 28 days", v:p ? fmtP(p)+" /km" : "–", s:p ? (p < 360 ? "faster than your easy range" : p <= 405 ? "inside your easy range" : "slower than your easy range") : "no timed runs", cls:p && p < 360 ? "warn" : p ? "ok" : "",
      chart:infoLine(ws, v, {band:[360,405], fmt:fmtP, minSpan:60, aria:"Average pace per week"}), chartNote:"Average pace per calendar week. Green band = easy pace 6:00–6:45 /km.",
      what:"How fast your runs have been on average. At this stage almost every run should be easy.", how:"Total moving time ÷ total distance over runs in the last 28 days (so longer runs count more).",
      ranges:[["6:00–6:45 /km","Easy: where most of your running should be now (estimated from your PBs and heart rate)"],["5:15–5:35 /km","Steady: later in the plan, not yet"],["Faster than 6:00","Too quick for easy days: the main thing to fix right now"]], est:true,
      todo: p && p < 360 ? "Slow your easy runs down. Run by heart rate (under about 150 bpm) and let the pace be whatever it is, even if it feels too slow." : "Keep it there. Speed comes later in the plan.", go:"running"}; }
  case "effort": { const ws = calWeeks(8), v = ws.map(w => m.runs.filter(r => r.srpe && r.date >= w && r.date <= addDays(w,6)).reduce((a,r) => a+r.srpe, 0));
    const w0 = monOf(t), wr = m.runs.filter(r => r.date >= w0 && r.date <= t), s = wr.reduce((a,r) => a+(r.srpe||0), 0);
    return {t:"Effort load this week", v:s ? String(s) : "–", s:`${wr.filter(r => r.rpe).length} of ${wr.length} runs rated`, chart:infoBars(ws.map(wkLab), v, {unit:" load", every:1, aria:"Effort load per week", empty:"Rate runs (1–10) and weekly load shows here."}), chartNote:"Sum of RPE × minutes per week, rated runs only.",
      what:"How hard the week felt to you, not to your watch. It catches fatigue heart rate misses, like heat, poor sleep or stress.", how:"Session RPE: each run's effort rating (1–10) × its minutes. The week's runs are added up.",
      ranges:[["Easy run","RPE 2–4"],["Long run","RPE 4–5"],["Time trial / race","RPE 8–10"],["Week to week","Your own trend matters more than the number. A jump of more than about 15% is worth noticing."]], est:true,
      todo: wr.some(r => !r.rpe) ? "Rate each run right after it, on the Latest run card or in the run's details." : "If easy runs keep coming in at RPE 5 or more, you're running them too hard or under-recovered.", go:"running"}; }
  case "sleep": case "hrv": case "rhr": {
    const ds = lastDays(60), v = ds.map(d => dayVal(d, key)), wk = v.slice(-7).filter(x => x != null), base = watchBase(m, key, t);
    const F = key === "sleep" ? fmtSleep : key === "hrv" ? (x => Math.round(x)+" ms") : (x => Math.round(x)+" bpm");
    const ci = ciOf(t), sc = ds.map(d => { const c = ciOf(d); return c && c.sleepScore != null && c.sleepScore !== "" && Number.isFinite(+c.sleepScore) ? +c.sleepScore : null; });
    const D = {
      sleep:{t:"Sleep", what:"Time asleep last night. Sleep is when you recover from training and when most muscle repair happens.", how:"From your morning check-in (Apple Watch sleep, hours and minutes). Older nights come from your Apple Health export. The card shows the 7-day average.",
        ranges:[["Under 7h","Short: performance, mood and appetite control suffer"],["7–9h","Recommended for adults"],["8h+","Where athletes in hard training tend to do best"]], band:[7,9],
        todo: wk.length && avgOf(wk) < 7.5 ? "Your week is averaging under 7h 30m. Set a fixed bedtime 8h 30m before your alarm and keep the phone out of bed." : "Keep the routine. Aim for 8h on the nights before long runs."},
      hrv:{t:"HRV (heart-rate variability)", what:"The variation in time between heartbeats, measured overnight by your Apple Watch. Higher usually means your nervous system is recovered.", how:"Apple's SDNN value in ms, from your check-in or your Apple Health day average. It's compared with your own 30-day median, because HRV varies a lot between people.",
        ranges:[["Within 15% of your norm","Normal: train as planned"],["15%+ below your norm","Possible fatigue, illness or poor sleep: go easy if you also feel rough"],["Above your norm","Usually good recovery"]], band: base.avg ? [base.avg*0.85, base.avg*1.15] : null,
        todo:"Look at the trend over days, not one morning. A single low reading with good sleep and feel means nothing."},
      rhr:{t:"Resting heart rate", what:"Your heart rate at rest. It drops as aerobic fitness improves and rises with fatigue, illness, alcohol or poor sleep.", how:"Apple Watch resting HR, from your check-in or Apple Health history, compared with your own 30-day median.",
        ranges:[["Within 4 bpm of your norm","Normal"],["5+ bpm above your norm","Under-recovered or getting ill: make today easy"],["Slowly falling over months","Aerobic fitness improving"]], band: base.avg ? [base.avg-4, base.avg+4] : null,
        todo:"If it's 5+ bpm up and you feel off, swap today's session for rest or a very easy 20 minutes."},
    }[key];
    const cur = ci && Number.isFinite(+ci[key]) && +ci[key] > 0 ? +ci[key] : null;
    return {t:D.t, v: cur != null ? F(cur) : wk.length ? F(avgOf(wk)) : "–", s: cur != null ? `today${base.avg != null ? ` · your 30-day norm ${F(base.avg)}` : ""}` : wk.length ? "7-day average · not logged today" : "nothing logged in the last week",
      chart: infoLine(ds, v, {band:D.band, fmt:F, minSpan: key === "sleep" ? 1 : 6, aria:D.t+", last 60 days"}) + (key === "sleep" && sc.some(x => x != null) ? `<h3>Sleep score</h3>${infoLine(ds, sc, {minSpan:10, aria:"Sleep score"})}` : ""),
      chartNote: `Last 60 days.${D.band ? " Green band = " + (key === "sleep" ? "7–9h." : "your normal range.") : ""}`,
      what:D.what, how:D.how + (key === "sleep" ? " Sleep score is Apple's 0–100 score, entered in the check-in." : ""), ranges: key === "sleep" ? D.ranges.concat([["Sleep score","Higher is better. Apple shows its rating band next to the score in the Health app."]]) : D.ranges, est: key !== "sleep", todo:D.todo, logKind:"checkin", logLabel:"Open check-in"}; }
  case "vo2": { const ds = lastDays(365), v = ds.map(d => dayVal(d, "vo2")), have = v.filter(x => x != null), lastV = have[have.length-1];
    return {t:"VO2 max (Apple estimate)", v:lastV != null ? lastV.toFixed(1) : "–", s:"ml/kg/min", chart:infoLine(ds, v, {fmt:x => x.toFixed(1), minSpan:4, aria:"VO2 max, last 12 months"}), chartNote:"Last 12 months.",
      what:"The most oxygen your body can use, per kg of bodyweight. It sets the ceiling for endurance.", how:"Apple Watch estimates it from heart rate vs pace on outdoor runs and walks (Health app, Cardio Fitness). You log it weekly. It's an estimate, typically a few points off a lab test.",
      ranges:[["Rising over months","Aerobic fitness improving"],["Apple's categories","Depend on age and sex: see Cardio Fitness in the Health app"]], est:true,
      todo:"Log it once a week. It moves slowly: expect changes over months of consistent easy running, not weeks.", logKind:"vo2", logLabel:"Log VO2 max"}; }
  case "wkKm": return {t:"Run km per week", v:`${last.km.toFixed(1)} km`, s:last.plan ? `plan ${last.plan} km this week` : "no plan km set for this week",
      chart:infoBars(S.map(x => "W"+x.n), S.map(x => x.km), {plan:S.map(x => x.plan), unit:" km", aria:"Km per plan week vs plan"}), chartNote:"Bars = done, outline = plan. Plan weeks run Mon–Sun; W0 is the head start before week 1.",
      what:"Your running volume per plan week. Volume is the biggest driver of marathon fitness.", how:"Sum of run distances in each plan week, counting runs from the season start.",
      ranges:[["Close to plan","Right on track"],["Well over plan","Injury risk goes up, especially after a long break"],["Well under plan","Fine for one week; a pattern means the plan needs adjusting"]],
      todo:"Hit the plan, not more. If a week goes badly, don't make up the km the next week.", go:"running"};
  case "adh": return {t:"Plan adherence", v:last.adh == null ? "–" : Math.round(last.adh)+"%", s:"this week so far",
      chart:infoBars(S.map(x => "W"+x.n), S.map(x => x.adh == null ? 0 : Math.round(x.adh)), {unit:"%", min:100, aria:"Plan adherence by week"}), chartNote:"Per plan week.",
      what:"How much of the planned work you've done so far.", how:"(Runs done + gym sessions done + check-ins) ÷ (runs planned + gym planned + days so far) in the week, each capped at what was planned. Extra sessions don't push it over 100%.",
      ranges:[["90–100%","Excellent"],["70–89%","Good: one or two things slipped"],["Under 70%","The plan may not fit your week: worth adjusting it"]], est:true,
      todo:"The check-in is the easiest part to keep at 100%: it takes 30 seconds each morning.", logKind:"checkin", logLabel:"Open check-in"};
  case "habit": return {t:"Daily habits", v:last.habit == null ? "–" : Math.round(last.habit)+"%", s:"of daily habits ticked this week",
      chart:infoBars(S.map(x => "W"+x.n), S.map(x => x.habit == null ? 0 : Math.round(x.habit)), {unit:"%", min:100, aria:"Habits by week"}), chartNote:"Per plan week.",
      what:"How consistently you do the habits you're still building on the Habits tab (now: " + (LOOK_DAILY.map(h => h.s).join(", ") || "none") + "). Automatic ones aren't tracked.", how:"Habits ticked ÷ (active habits × days so far this week). A habit ticked 30 days in a row retires and drops out of the count, so it never lowers the %.",
      ranges:[["80%+","Habit is forming"],["50–79%","Patchy"],["Under 50%","Pick the 2–3 that matter most and make those automatic first"]], est:true, todo:"Tick them on the Habits tab as you do them.", go:"looks"};
  case "bw": { const pts = m.weights.filter(x => x.date >= addDays(t,-120)), ds = lastDays(120), v = ds.map(d => { const w = pts.filter(x => x.date === d); return w.length ? +w[w.length-1].kg : null; });
    const wa = weekAvgs(m), rate = lossRate(wa);
    return {t:"Bodyweight", v:last.bw != null ? last.bw.toFixed(1)+" kg" : pts.length ? (+pts[pts.length-1].kg).toFixed(1)+" kg" : "–", s:last.bw != null ? "this week's average" : pts.length ? "last weigh-in" : "no weigh-ins yet",
      chart:infoLine(ds, v, {fmt:x => x.toFixed(1), minSpan:2, aria:"Weigh-ins, last 120 days"}), chartNote:"Every weigh-in, last 120 days." + (rate != null ? ` Recent rate: ${rate >= 0 ? "losing" : "gaining"} ${Math.abs(rate).toFixed(2)} kg a week.` : ""),
      what:"Your weight, tracked as a weekly average because daily weight swings 1–2 kg with water, salt and food.", how:"Average of your weigh-ins in each plan week. The rate compares the latest week with 2 weeks earlier.",
      ranges:[[`${FUEL.rateLo}–${FUEL.rateHi} kg a week`,"Your fat-loss target: loses fat while keeping muscle and running quality"],["Faster than that","Risk of losing muscle and training badly"],["Flat for 2+ weeks","Check logging accuracy and daily steps before cutting calories"]],
      todo:"Weigh in 3 mornings a week, after the toilet, before food. Judge the weekly average, never one day.", logKind:"weight", logLabel:"Log weigh-in"}; }
  case "xpWeek": case "xp": { const L = levelOf(m.xp), cur = xpForLevel(L), nxt = xpForLevel(L+1);
    let cum = 0; const cs = S.map(x => cum += x.xp);
    return key === "xp" ? {t:`Level ${L} · ${titleOf(L)}`, v:`${fmt(m.xp)} XP`, s: `${fmt(nxt - m.xp)} XP to level ${L+1}`,
      chart:infoBars(S.map(x => "W"+x.n), cs, {unit:" XP", aria:"Total XP by week"}), chartNote:"Running total at the end of each plan week.",
      what:"Your overall progress score across running, gym, check-ins, habits and learning.", how:"Each logged action earns XP (the full table is under 'How XP, levels and badges work' on the Log tab). Level L needs 70 × L × (L − 1) XP in total, so each level takes a little longer.",
      ranges:[[`Level ${L}`,`${fmt(cur)} XP`],[`Level ${L+1}`,`${fmt(nxt)} XP`],["After level 25","Levels carry on, no maximum"]], todo:"The quickest steady XP: check in daily, do the planned runs and gym sessions, and log them.", go:"log"}
    : {t:"XP per week", v:fmt(last.xp), s:"this plan week so far", chart:infoBars(S.map(x => "W"+x.n), S.map(x => x.xp), {unit:" XP", aria:"XP per week"}), chartNote:"Per plan week.",
      what:"How much you've done this week, in one number.", how:"Sum of XP from everything dated in the week, plus the full-week bonus when all planned runs and gym sessions are done.",
      ranges:[["Full week bonus","+100 XP"],["Typical full week",`Planned runs, ${GYM_PER_WEEK} gym sessions and daily check-ins`]], todo:"Finish the week's planned sessions for the 100 XP bonus.", go:"log"}; }
  case "days": case "season": case "phase": { const rows = PHASES.map(p => [p.name, `${fmtDate(addDays(PLAN_START,(p.from-1)*7))} – ${fmtDate(addDays(PLAN_START,p.to*7-1))}`]);
    const pct = Math.max(0, Math.min(100, dayDiff(SEASON_START, t)/dayDiff(SEASON_START, RACE)*100));
    const gc = goalCount(), done = afterRace(), dl = gc.l.charAt(0).toUpperCase() + gc.l.slice(1), nx = done && MILESTONES.find(x => !x.trip && x.d >= t);
    return {t: key === "days" ? dl : key === "season" ? "Season progress" : "Current phase", v: key === "days" ? gc.v : key === "season" ? pct.toFixed(0)+"%" : phaseNow(m).name, s: key === "phase" ? weekLine(m).toLowerCase() : nx ? `${nx.t} · ${fmtDate(nx.d)}` : "Harbour City Marathon · Sat 6 Dec 2025",
      chart:`<table class="dtable"><thead><tr><th>Phase</th><th>Dates</th></tr></thead><tbody>${rows.map(r => `<tr${r[0] === phaseNow(m).name ? ' class="cur"' : ""}><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join("")}</tbody></table>`, chartTitle:"Phases",
      what: done ? "Race day was one summit. Weeks keep counting from the same start, so all your history stays in one line." : "Where you are in the 44-week build to race day. The weeks keep counting after it.", how: key === "season" ? "Days since the season started ÷ days from season start to race day." : "Plan week 1 starts Mon 3 Feb. The days before it are Week 0, a head start.",
      ranges:null, todo: m.curWeek < 7 ? "Return to running is about rebuilding tendons and joints after time off: easy running only, slowly more of it." : done ? "Keep your normal week going. When you pick a next race, add it to the plan and the countdown and ridge follow it." : "Follow the week's plan.", go:"running"}; }
  case "sinceRace": { const r = m.season.filter(x => x.date > RACE);
    return {t:"Since the race", v:`${r.reduce((a,x) => a + x.km, 0).toFixed(1)} km`, s:`${r.length} run${r.length === 1 ? "" : "s"}`, chart:infoBars(S.map(x => "W"+x.n), S.map(x => x.km), {unit:" km", aria:"Km per week"}), chartNote:"Kilometres per week, latest 16 weeks.",
      what:"Everything you've run since race day.", how:"Sum of all runs after race day (Strava + manual).", ranges:null, todo:"Keep it regular. Consistency beats big weeks.", go:"running"}; }
  case "seasonKm": case "sessions": { const ws = S.map(x => "W"+x.n);
    const v = key === "seasonKm" ? (() => { let c = 0; return S.map(x => c += x.km); })() : S.map(x => (m.weeks[x.n] ? m.weeks[x.n].runs : 0) + x.gym);
    return {t: key === "seasonKm" ? "Season km" : "Sessions done", v: key === "seasonKm" ? m.seasonKm.toFixed(1) : String(m.season.length + m.gym.length), s: key === "seasonKm" ? `${m.season.length} runs this season` : `${m.season.length} runs + ${m.gym.length} gym sessions`,
      chart:infoBars(ws, v, {unit: key === "seasonKm" ? " km" : " sessions", aria: key === "seasonKm" ? "Cumulative km" : "Sessions per week"}), chartNote: key === "seasonKm" ? "Running total at the end of each plan week." : "Runs + gym sessions per plan week.",
      what: key === "seasonKm" ? "Everything you've run since the season started." : "Every run and gym session this season.", how: key === "seasonKm" ? "Sum of all runs from the season start (Strava + manual). Earlier 2025 runs count as pre-season." : "Count of runs (Strava + manual) and logged gym sessions from the season start.",
      ranges:null, todo:`Consistency beats big weeks. The plan has ${RUNS_PER_WEEK} runs and ${GYM_PER_WEEK} gym sessions a week.`, go: key === "seasonKm" ? "running" : "gym"}; }
  case "badges": { const bs = badgesFor(m), next = bs.filter(b => b.v < 1 && !b.hidden).sort((a,b) => b.v - a.v).slice(0,4);
    return {t:"Badges", v:`${bs.filter(b => b.v >= 1).length} / ${bs.length}`, s:"unlocked",
      chart:`<table class="dtable"><thead><tr><th>Closest to unlocking</th><th class="num">Progress</th></tr></thead><tbody>${next.map(b => `<tr><td>${esc(b.t)}<div class="small muted">${esc(b.d)}</div></td><td class="num">${Math.round(b.v*100)}%</td></tr>`).join("")}</tbody></table>`, chartTitle:"Next up",
      what:"Milestones for running, gym, health, habits and learning, many with bronze, silver and gold tiers, plus a few secret ones.", how:"Each tier counts as one badge and unlocks when its target is met from your logged data. Nothing is unlocked by hand, and nothing rewards food or sudden jumps in volume.", ranges:null, todo:"The full set is in the Badges panel lower down the Summary page.", go:"summary"}; }
  case "overall": { const hist = ratings.gym && Array.isArray(ratings.gym.history) ? ratings.gym.history.filter(x => Number.isFinite(+x.overall)) : [];
    return {t:"Overall rating", v: (document.querySelector("#overall .big") || {}).textContent || "–", s:"out of 10",
      chart: hist.length ? `<table class="dtable"><thead><tr><th>Rating</th><th>Date</th><th class="num">Score</th></tr></thead><tbody>${hist.map(x => `<tr><td>Body & fitness</td><td>${esc(fmtDate(x.date))}</td><td class="num">${(+x.overall).toFixed(1)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty small">No rating history yet. The first rating follows your first full photo set.</div>`, chartTitle:"Rating history",
      what:"One score for where you are overall.", how:"Average of two parts: Body & fitness (coach rating from photos and logs) and Consistency (plan adherence this season ÷ 10). It shows only once the coach rating exists; nothing is estimated.",
      ranges:[["Re-rated","About monthly, from real photos and logs"]], todo:"Consistency is the part you control day to day: it's your plan adherence.", go:"gym"}; }
  case "next": { const ms = nextMilestone(); if (!ms) return {t:"Next up", v:"Nothing booked", s:"no race or test in the plan", what:"Your next race or test shows here once there is one.", how:"From the plan's milestone list.", ranges:null, todo:"No rush. Add a race to the plan when you pick one and the countdown and ridge follow it.", go:"running"};
    const pf = planFor(ms.d);
    return {t:ms.t, v:fmtDate(ms.d), s:inDays(ms.d), chart: pf.note ? `<p class="small" style="margin:0">Plan for that day: <b>${esc(pf.note)}</b></p>` : "", chartTitle:"Plan",
      what:afterRace() ? "Your next milestone." : "Your next milestone on the road to race day.", how:"From the plan's milestone list.", ranges:null,
      todo: /TT/.test(ms.t) ? "Only run it if your easy runs are genuinely easy (under about 150 bpm) and nothing aches; otherwise it moves back two weeks. Flat route, 10–15 min warm-up, run evenly, log it on the Log tab." : "Follow the plan in the week before.", go:"running"}; }
  case "sub330": return {t:"Sub-3:30 meter", v: m.pred ? fmtT(m.pred) : "Locked", s: m.pred ? `predicted marathon from ${m.latestTest.km} km in ${fmtT(m.latestTest.sec)}` : "unlocks with your first time trial",
      chart: m.tests.length ? `<table class="dtable"><thead><tr><th>Test</th><th>Date</th><th class="num">Time</th><th class="num">Predicts</th></tr></thead><tbody>${m.tests.map(x => `<tr><td>${esc(x.name||"Test")} · ${x.km} km</td><td>${esc(fmtDate(x.date))}</td><td class="num">${fmtT(x.sec)}</td><td class="num">${fmtT(riegel(x.sec, x.km))}</td></tr>`).join("")}</tbody></table>` : `<div class="empty small">No tests this season yet.</div>`, chartTitle:"Your tests",
      what:"What your latest time trial or race predicts for the marathon.", how:"Riegel's formula: marathon time = test time × (42.195 ÷ test km)^1.06. It assumes marathon-specific training, so early in the build it's optimistic for the marathon itself.",
      ranges:[["Under 4:00","Sub-4 target"],["Under 3:30","Main target: about a 21:00 5 km or 43:40 10 km"],["Under 3:00","Stretch: about an 18:00 5 km"]], est:true,
      todo:"Re-test every 6–8 weeks. Easy volume moves this more than speedwork does right now.", logKind:"test", logLabel:"Log time trial", go:"running"};
  case "ciStreak": case "wkStreak": { const ci = key === "ciStreak";
    const ws = S.map(x => "W"+x.n), v = S.map(x => ci ? (m.weeks[x.n] ? [...m.weeks[x.n].checkins].length : 0) : 0);
    return ci ? {t:"Check-in streak", v:`${m.ciStreak} days`, s:`best ${m.bestCi}`, chart:infoBars(ws, v, {unit:" check-ins", min:7, aria:"Check-ins per week"}), chartNote:"Check-ins per plan week.",
      what:"Days in a row with a morning check-in.", how:"Counts back from today (or yesterday, if you haven't checked in yet today).", ranges:[["7 days","Habit Formed badge"],["30 days","Iron Habit badge"]],
      todo:"Do it before you look at anything else in the morning: sleep, feel, and the watch numbers.", logKind:"checkin", logLabel:"Open check-in"}
    : {t:"Full-week streak", v:`${m.wkStreak} weeks`, s:`${m.fullWeeks} full weeks in total`,
      chart:`<table class="dtable"><thead><tr><th>Week</th><th class="num">Runs</th><th class="num">Gym</th><th></th></tr></thead><tbody>${S.slice(-8).map(x => { const w = m.weeks[x.n] || {runs:0,gym:0}, tg = targets(x.n); return `<tr><td>W${x.n}</td><td class="num">${w.runs} / ${tg.runs}</td><td class="num">${w.gym} / ${tg.gym}</td><td>${w.runs >= tg.runs && w.gym >= tg.gym ? "✓" : ""}</td></tr>`; }).join("")}</tbody></table>`, chartTitle:"Recent weeks",
      what:"Weeks in a row where you did every planned run and gym session.", how:"A week is full when runs ≥ planned runs and gym sessions ≥ planned sessions.", ranges:[["Each full week","+100 XP"]], todo:"If you miss a session, move it within the same week rather than skipping it.", go:"summary"}; }
  case "gymSessions": case "gymSets": case "improved": {
    if (key === "gymSets") { const ws = calWeeks(8), v = ws.map(w => m.gym.filter(g => g.date >= w && g.date <= addDays(w,6)).reduce((s,g) => s + (g.exercises||[]).reduce((a,e) => a + (+e.sets||0), 0), 0));
      return {t:"Working sets this week", v:String(v[v.length-1]), s:"all exercises", chart:infoBars(ws.map(wkLab), v, {unit:" sets", every:1, aria:"Working sets per week"}), chartNote:"Sets per calendar week from logged exercises.",
        what:"Training volume in the gym.", how:"Sum of the sets you logged for each exercise this week.",
        ranges:[["10–20 hard sets per muscle a week","Research-backed range for muscle growth"],["Under 10 per muscle","Maintenance"]], est:true,
        todo:"This counts all muscles together. Log every set so volume per muscle can be checked in the monthly review.", logKind:"gym", logLabel:"Log gym session", go:"gym"}; }
    if (key === "improved") return {t:"Most improved lift", v:(document.querySelector('#gymStats [data-info="improved"] b') || {}).textContent || "–", s:"weight and reps combined",
      chart:seeOnPage("Every lift's sessions, current weight and change are in the <b>Lift progress</b> table at the bottom of this tab."), chartTitle:"History",
      what:"The lift where your strength has gone up most since your first logged session of it.", how:"Estimated 1-rep max (Epley: weight × (1 + reps ÷ 30), reps capped at 12) for your best set each session, latest vs first.",
      ranges:[["+2–5% a month","Normal for a trained lifter in a calorie deficit"],["Flat","Expected at times during fat loss; holding strength is a win"]], est:true, todo:"Add weight or a rep when you hit the top of the rep range on all sets.", go:"gym"};
    return {t:"Season sessions", v:String(m.gym.length), s:`since ${fmtDate(SEASON_START)}`, chart:seeOnPage("The week-by-week view is the <b>Sessions per week</b> chart on this tab."), chartTitle:"History",
      what:"Gym sessions logged this season.", how:"Count of gym logs from the season start.", ranges:[["Plan",`${GYM_PER_WEEK} sessions a week: ${GYM_NAMES().join(", ")}`]], todo:"Log each session right after it, with weights.", logKind:"gym", logLabel:"Log gym session", go:"gym"}; }
  case "kcal": case "protein": case "carbs": case "fat": case "kcal7": case "proteinHit": case "meals3": {
    const ds = lastDays(14), per = ds.map(d => fuelDay(m, d)), T = fuelTarget(t), D = fuelDay(m, t);
    const k = {kcal:"kcal", kcal7:"kcal", protein:"p", proteinHit:"p", carbs:"c", fat:"f"}[key];
    const N = {kcal:"Calories", kcal7:"Average calories, 7 days", protein:"Protein", proteinHit:"Protein target days", carbs:"Carbs", fat:"Fat", meals3:"Three-meal days"}[key];
    const tgt = {kcal:T.kcal, kcal7:T.kcal, protein:T.p, proteinHit:T.p, carbs:T.c, fat:T.f}[key];
    const chart = key === "meals3" ? `<table class="dtable"><thead><tr><th>Day</th>${SLOTS.map(s => `<th>${esc(s)}</th>`).join("")}</tr></thead><tbody>${ds.slice(7).map((d,i) => `<tr><td>${esc(fmtDate(d))}</td>${SLOTS.map(s => `<td>${per[i+7].slots.has(s) ? "✓" : ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`
      : (key === "kcal" || key === "kcal7") ? seeOnPage("Each day against target is in the <b>Last 14 days</b> chart on this tab.")
      : infoBars(ds.map(d => String(parse(d).getDate())), per.map(x => x[k]), {plan:ds.map(() => tgt), unit:" g", every:1, aria:N+" per day, last 14 days", empty:"Nothing logged in the last 14 days."});
    const W = {kcal:"Energy eaten today against your target.", kcal7:"Your average intake over the last 7 complete days you logged.", protein:"Protein eaten today. It protects muscle while you lose fat and repairs it after training.", proteinHit:"Days in the last 7 you reached your protein target.", carbs:"Carbohydrate eaten today: the main fuel for running.", fat:"Fat eaten today. A minimum matters for hormones and recovery.", meals3:"Days in the last 7 with breakfast, lunch and dinner logged."}[key];
    const R = {kcal:[[`${fmt(T.kcal)} kcal`,"Your daily target (fat-loss phase)"],[`${fmt(FUEL.floor)} kcal`,"The floor while training at this volume"],["Over by a little","Fine: the weekly average is what counts"]],
      kcal7:[["Within 150 kcal of target","On track"],["More than 150 under","Check you're logging everything"],["More than 150 over","Fat loss will be slower"]],
      protein:[[`${T.p} g`,`Target: about ${(FUEL.p/curKg(m)).toFixed(1)} g per kg`],["1.6 g/kg+","Research minimum for keeping muscle in a deficit"],["About 40 g a meal","Easiest way to get there"]], proteinHit:[["5–7 days","On track"],["Under 5","Add a protein source to breakfast"]],
      carbs:[[`About ${T.c} g`,"Rough guide, most of it around runs and lifts"],["Optional to log","Presets fill it in"]], fat:[[`${FUEL.fatMin} g`,"Minimum per day"],[`About ${T.f} g`,"Typical"]], meals3:[["5–7 days","Regular eating"],["Under 5","Breakfast is the gap to close"]]}[key];
    const V = key === "kcal7" ? ((document.querySelector('#fuelStats [data-info="kcal7"] b') || {}).textContent || "–") : key === "proteinHit" ? ds.slice(7).filter(d => m.protein.some(x => x.date === d)).length + " / 7" : key === "meals3" ? ds.slice(7).filter((d,i) => per[i+7].ms.filter(x => x.slot !== "Snack").length >= 3).length + " / 7" : `${fmt(D[k])} ${key === "kcal" ? "kcal" : "g"}`;
    return {t:N, v:V, s: key === "kcal" || key === "protein" || key === "carbs" || key === "fat" ? `of ${fmt(tgt)}${key === "kcal" ? " kcal" : " g"} today` : "last 7 days", chart, chartNote: key === "meals3" || key === "kcal" || key === "kcal7" ? "" : "Per day, last 14 days. Outline = target.",
      what:W, how:"Adds up the meals you've logged (presets or custom). Numbers on presets are estimates.", ranges:R, est:true, todo: key === "protein" || key === "proteinHit" ? "Eggs, Greek yoghurt, chicken, tuna, cottage cheese or a shake at breakfast closes most of the gap." : key === "meals3" ? "Breakfast is usually the easiest meal to add." : "Log as you eat, not at night from memory.", logKind:"meal", logLabel:"Log a meal", go:"fuel"}; }
  case "learnStreak": case "esStreak": case "frStreak": case "readStreak": case "readWeek": {
    const ds = lastDays(28), isR = key.startsWith("read"), sub = key === "esStreak" ? "es" : key === "frStreak" ? "fr" : null;
    const v = ds.map(d => isR ? m.reading.filter(x => x.date === d).reduce((a,x) => a + (+x.minutes||0), 0) : m.study.filter(x => x.date === d && (!sub || x.subject === sub)).reduce((a,x) => a + (+x.minutes||0), 0));
    const ms = mindStats(m), N = {learnStreak:"Learning streak", esStreak:"Spanish streak", frStreak:"French streak", readStreak:"Reading streak", readWeek:"Reading this week"}[key];
    const val = (document.querySelector(`[data-info="${key}"] b`) || {}).textContent || "–";
    return {t:N, v:val, s:"", chart:infoBars(ds.map(d => String(parse(d).getDate())), v, {unit:" min", every:2, aria:N+", minutes per day", empty:"Nothing logged in the last 28 days."}), chartNote:"Minutes logged per day, last 28 days.",
      what:{learnStreak:"Days in a row you studied anything or did a lesson.", esStreak:"Days in a row with Spanish practice.", frStreak:"Days in a row with French reading or writing.", readStreak:"Days in a row you hit your reading goal.", readWeek:"Reading minutes logged this plan week."}[key],
      how: isR ? `A day counts when you log ${READ_DAILY_MIN}+ minutes or ${READ_DAILY_PAGES}+ pages. Counts back from today, or yesterday if today isn't logged yet.` : "A day counts when you log a study session (or, for the learning streak, a 'thing I learned'). Counts back from today, or yesterday if today isn't logged yet.",
      ranges: sub === "es" ? [[`${LANG_DAILY} min a day`,"Goal: A2 by race day"]] : sub === "fr" ? [["Daily reading, writing 3× a week","Goal"]] : isR ? [[`${READ_DAILY_MIN} min or ${READ_DAILY_PAGES} pages`,"Daily goal"]] : [["2–3 focus subjects","At a time"]],
      todo:"Small and daily beats long and rare. Log it straight after.", logKind: isR ? "reading" : "study", logLabel: isR ? "Log reading" : "Log study", go:"mind"}; }
  case "learned": case "esWords": case "books":
    return {t:{learned:"Things learned", esWords:"Spanish words", books:"Books finished"}[key], v:(document.querySelector(`[data-info="${key}"] b`) || {}).textContent || "–", s:"",
      chart:seeOnPage(key === "learned" ? "Every entry is in the <b>Learning journal</b> at the bottom of this tab." : key === "books" ? "Titles and takeaways are under <b>Finished &amp; takeaways</b> in the Reading panel." : "Counted from your vocabulary database in Notion (words marked known)."), chartTitle:"Details",
      what:{learned:"One-line notes of something new you learned.", esWords:"Spanish words you've marked as known.", books:"Books you've finished this year."}[key],
      how:{learned:"Each entry in 'One thing I learned today'. The first each day earns 5 XP.", esWords:"Read from Notion when you press Sync from Notion.", books:"Each 'Finished a book / course' log with type book."}[key],
      ranges: key === "esWords" ? [["About 1,000–1,500 words","Roughly A2 (common estimate)"]] : null, est:key === "esWords", todo: key === "esWords" ? "Sync from Notion after each study session." : "Keep logging.", go:"mind"};
  }
  return null;
}
// ---------- how you compare ----------
const PROFILE = {sex:"male", age:27, heightCm:178, kg:78}; // fictional demo athlete; put your own numbers here
const curKg = m => m.weights.length ? +m.weights[m.weights.length-1].kg : PROFILE.kg;
function vdotOf(sec, km){ // Daniels & Gilbert oxygen-cost and drop-dead formulas
  const t = sec/60, v = km*1000/t, vo2 = -4.60 + 0.182258*v + 0.000104*v*v;
  const pct = 0.8 + 0.1894393*Math.exp(-0.012778*t) + 0.2989558*Math.exp(-0.1932605*t);
  return vo2/pct;
}
function paceAtVo2(vo2){ const a = 0.000104, b = 0.182258, c = -4.60 - vo2, v = (-b + Math.sqrt(b*b - 4*a*c))/(2*a); return 60000/v; } // sec per km
function compareFor(key, m){
  const t = today(), kg = curKg(m), F1 = x => x.toFixed(1), fmt = n => Math.round(n).toLocaleString("en-GB");
  const P = (rows, src) => ({kind:"pop", rows, src}), O = (rows, note) => ({kind:"own", rows, note}), T = (rows, src) => ({kind:"target", rows, src});
  const test = m.latestTest, vd = test ? vdotOf(test.sec, test.km) : vdotOf(HIST["5k"], 5), vdSrc = test ? `your ${test.km} km test on ${fmtDate(test.date)}` : `your 2024 5 km PB (${fmtT(HIST["5k"])}, historical)`;
  const v330 = vdotOf(3.5*3600, RACE_KM), v300 = vdotOf(3*3600, RACE_KM), v400 = vdotOf(4*3600, RACE_KM);
  const ownAvg = (k, days) => { const v = []; for (let i = 1; i <= days; i++) { const x = dayVal(addDays(t,-i), k); if (x != null) v.push(x); } return v.length >= 3 ? avgOf(v) : null; };
  switch (key){
  case "sleep": { const ci = ciOf(t), s = ci && +ci.sleep > 0 ? +ci.sleep : null, a = ownAvg("sleep", 30);
    return P([["Recommended, ages 18–64","7–9 h a night (National Sleep Foundation)"],["Adults","7 h or more (AASM and Sleep Research Society)"],
      ["You", s != null ? `${fmtSleep(s)} last night${s >= 7 ? ", inside the recommendation" : ", under the recommendation"}` : "not logged today"], ["Your 30-day average", a != null ? fmtSleep(a) : "needs 3+ nights logged"],
      ["Sleep score","Apple hasn't published population norms for it, so compare it with your own scores over time"]], "Population guidance, not a percentile."); }
  case "hrv": { const a = watchBase(m, "hrv", t);
    return O([["Your 30-day norm", a.avg != null ? `${Math.round(a.avg)} ms (median of ${a.n} days)` : "needs 3+ days"],["People your age","No fair comparison: published HRV norms use lab ECG recordings, and Apple's overnight SDNN isn't measured the same way. HRV also differs a lot between healthy people."]],
      "Compared with your own baseline, because there's no valid population norm for this measurement."); }
  case "rhr": { const a = watchBase(m, "rhr", t), ci = ciOf(t), r = ci && +ci.rhr > 0 ? +ci.rhr : a.avg;
    return P([["Typical adult range","60–100 bpm (American Heart Association)"],["Endurance-trained people","Often 40–60 bpm (general clinical guidance, not a percentile)"],
      ["You", r != null ? `${Math.round(r)} bpm${r < 60 ? ": below the typical adult range, as is common in fit people" : r <= 100 ? ": inside the typical range" : ""}` : "not logged yet"],
      ["Your 30-day norm", a.avg != null ? `${Math.round(a.avg)} bpm` : "needs 3+ days"]], "Population ranges, not percentiles."); }
  case "vo2": { const ds = lastDays(365), have = ds.map(d => dayVal(d, "vo2")).filter(x => x != null), v = have[have.length-1];
    return P([["Median, men 20–29","about 48 ml/kg/min on a lab treadmill test (FRIEND registry, Kaminsky et al. 2015)."],
      ["You", v != null ? `${v.toFixed(1)}${v >= 48 ? ": above that median" : ": below that median"}. Apple's figure is an estimate and can differ from a lab test by several points.` : "not logged yet"],
      ["Race equivalents (VDOT)", `sub-4 ≈ ${F1(v400)}, sub-3:30 ≈ ${F1(v330)}, sub-3 ≈ ${F1(v300)}`],["Your VDOT", `${F1(vd)}, from ${vdSrc}`]],
      "Population median and Daniels' VDOT. VDOT is race-performance based, so it isn't the same as a measured VO2 max."); }
  case "sub330": case "pace28": case "next": {
    const ez = [paceAtVo2(0.59*vd), paceAtVo2(0.74*vd)];
    const rows = [["Your VDOT", `${F1(vd)}, from ${vdSrc}`],["Needed for sub-4 / sub-3:30 / sub-3", `${F1(v400)} / ${F1(v330)} / ${F1(v300)}`]];
    if (key === "pace28") rows.push(["Daniels' easy pace at VDOT "+F1(vd), `${fmtP(ez[1])}–${fmtP(ez[0])} /km`], ["Why your easy range is slower", test ? "Your plan's range is set by heart rate as well as pace." : "That VDOT is from last season, so the plan uses 6:00–6:45 and heart rate until a time trial gives a current VDOT."]);
    return T(rows, "Calculated with Daniels and Gilbert's published formulas. There's no reliable percentile for recreational runners, so this compares you with your targets."); }
  case "bw": { const bmi = kg/Math.pow(PROFILE.heightCm/100, 2), wa = weekAvgs(m), rate = lossRate(wa);
    return P([["Your BMI", `${bmi.toFixed(1)} at ${kg.toFixed(1)} kg and ${PROFILE.heightCm} cm`],["WHO healthy range",`18.5–24.9. Your healthy range at ${PROFILE.heightCm} cm is about ${Math.round(18.5*Math.pow(PROFILE.heightCm/100,2))}–${Math.round(24.9*Math.pow(PROFILE.heightCm/100,2))} kg.`],
      ["BMI's limits","It ignores muscle, so it's a rough screen, not a body-fat measure. Your progress photos and waist measurement say more."],
      ["Recommended rate of loss for athletes", `0.5–1% of bodyweight a week (Helms et al. 2014): ${(kg*0.005).toFixed(2)}–${(kg*0.01).toFixed(2)} kg for you`],
      ["Your rate", rate != null ? `${rate >= 0 ? "losing" : "gaining"} ${Math.abs(rate).toFixed(2)} kg a week` : "needs weigh-ins 2 weeks apart"]], "Population guidance."); }
  case "kcal": case "kcal7": { const bmr = 10*kg + 6.25*PROFILE.heightCm - 5*PROFILE.age + 5;
    return P([["Your resting energy (BMR)", `about ${fmt(bmr)} kcal a day (Mifflin–St Jeor equation, male, ${PROFILE.age}, ${kg.toFixed(0)} kg, ${PROFILE.heightCm} cm)`],["Estimated maintenance", `about ${fmt(bmr*1.55)}–${fmt(bmr*1.725)} kcal at your activity level (×1.55–1.725)`],
      ["Your target", `${fmt(FUEL.kcal)} kcal, a deficit of about ${fmt(bmr*1.55 - FUEL.kcal)}–${fmt(bmr*1.725 - FUEL.kcal)} kcal a day`],["The real test","Your weekly average weight: equations are ±10% for individuals"]], "Prediction equation, not a measurement."); }
  case "protein": case "proteinHit": { const p = FUEL.p/kg;
    return P([["Your target", `${FUEL.p} g = ${p.toFixed(1)} g per kg`],["General athletes","1.4–2.0 g/kg a day (International Society of Sports Nutrition, 2017)"],
      ["Muscle gain benefit levels off","around 1.6 g/kg, with an upper estimate of 2.2 g/kg (Morton et al. 2018 meta-analysis)"],["In a calorie deficit","higher intakes help keep muscle: 2.3–3.1 g per kg of lean mass (Helms et al. 2014)"]], "Published guidelines."); }
  case "carbs": { const c = FUEL.c/kg;
    return P([["Your target", `about ${FUEL.c} g = ${c.toFixed(1)} g per kg`],["Moderate training (about 1 h a day)","5–7 g/kg a day (ACSM, Academy of Nutrition and Dietetics and Dietitians of Canada, 2016)"],["Light, skill-based training","3–5 g/kg a day"],
      ["Why yours is lower","Your training is still light and you're in a fat-loss phase. As long runs grow, carbs go up first, on run days."]], "Published guidelines."); }
  case "fat": { const pct = FUEL.f*9/FUEL.kcal*100;
    return P([["Your target", `${FUEL.f} g = about ${Math.round(pct)}% of your calories`],["Athletes","20–35% of energy from fat (ACSM, Academy of Nutrition and Dietetics and Dietitians of Canada, 2016)"],["Below 20%","Not recommended: affects hormones and vitamin absorption"]], "Published guidelines."); }
  case "meals3": return T([["Your goal","3 meals a day, with about 40 g protein each"],["Population norm","None that's useful: meal frequency matters less than total intake. Here it's a practical way to reach your protein target."]], "Compared with your target.");
  case "gymSessions": return P([["WHO guideline","Muscle-strengthening on 2 or more days a week (WHO, 2020)"],["Your plan",`${GYM_PER_WEEK} sessions a week`],["You", `${m.gym.length} sessions this season`]], "Population guideline.");
  case "gymSets": return P([["Muscle growth","10 or more sets per muscle a week did better than fewer (Schoenfeld et al. 2017 meta-analysis)"],["Your tile","counts all muscles together, so divide by the muscles trained to compare"]], "Published research.");
  case "improved": { const rows = Object.keys(m.lifts).map(k => { const ss = m.lifts[k].sessions.filter(x => +x.kg > 0); if (!ss.length) return null; const top = ss[ss.length-1]; return [m.lifts[k].name, `current ${F1(+top.kg)} kg (${repsTxt(top)}) = ${(+top.kg/kg).toFixed(2)}× bodyweight`]; }).filter(Boolean).slice(0, 8);
    return O(rows.length ? rows.concat([["Population norms","None used. Popular strength-standard tables aren't from peer-reviewed population data, so this shows your lifts relative to your bodyweight instead."]]) : [["Your lifts","Log sessions with weights to see each lift relative to bodyweight"]], "Relative to your own bodyweight; no reliable population norm."); }
  case "acwr": case "acute": case "chronic": case "effort": { const L = loadSums(m, t), L4 = loadSums(m, addDays(t,-28));
    return O([["Evidence-based zone","0.8–1.3 acute : chronic (Gabbett 2016, team sports; the evidence is debated)"],["Your chronic load now vs 4 weeks ago", `${L.chronic ? fmt(L.chronic) : "–"} vs ${L4.chronic ? fmt(L4.chronic) : "–"} a week`],
      ["People your age","No norms: Strava's Relative Effort and RPE load depend on your own heart-rate zones and feel, so they only compare with you"]], "Compared with your own baseline."); }
  case "km28": case "wkKm": case "seasonKm": { const r = (a, b) => m.runs.filter(x => x.date > a && x.date <= b).reduce((s,x) => s + x.km, 0);
    return O([["Last 28 days", `${F1(r(addDays(t,-28), t))} km`],["The 28 days before", `${F1(r(addDays(t,-56), addDays(t,-28)))} km`],["Your plan, weeks 1–4","14, 16, 18 and 16 km"],
      ["Population norm","None meaningful: volume depends on the runner's history. Your plan builds from where you are now."]], "Compared with your own history and plan."); }
  case "learnStreak": case "esStreak": case "frStreak": { const ms = mindStats(m), h = ms.by.es ? ms.by.es.min/60 : 0;
    return key === "esStreak" ? T([["Your Spanish time", `${h.toFixed(1)} h this season`],["Reaching A2","Cambridge English estimates about 180–200 guided learning hours (for English). Spanish is one of the closest languages to English for the US Foreign Service Institute (Category I), so a similar order is a fair guide."],
      [`At ${LANG_DAILY} min a day`, `about ${Math.round(LANG_DAILY*7*44/60)} h by race day, plus apps and reading. A2 is a stretch at that rate, so extra sessions help.`]], "Published learning-hour estimates (approximate).")
      : O([["Your current streak", (document.querySelector(`[data-info="${key}"] b`) || {}).textContent || "–"],["Population norm","None meaningful. Your own longest run and your daily goal are the benchmark."]], "Compared with your own record."); }
  case "readStreak": case "readWeek": case "books": return T([["Your goal", `${READ_DAILY_MIN} min or ${READ_DAILY_PAGES} pages a day`],["Population norm","No useful one for the goal you've set, so this compares with that goal."]], "Compared with your target.");
  case "learned": case "esWords": return T(key === "esWords" ? [["A2 vocabulary","Roughly 1,000–1,500 words is a common estimate; CEFR doesn't fix a word count"],["You", (document.querySelector('[data-info="esWords"] b') || {}).textContent || "–"]] : [["Your goal","One a day"],["You", `${m.learned.length} entries this season`]], key === "esWords" ? "Approximate estimate." : "Compared with your target.");
  case "ciStreak": return O([["Current", `${m.ciStreak} days`],["Your best", `${m.bestCi} days`],["Badges","7 days (Habit Formed), 30 days (Iron Habit)"]], "Compared with your own record.");
  case "wkStreak": return O([["Current", `${m.wkStreak} weeks`],["Full weeks in total", String(m.fullWeeks)]], "Compared with your own record.");
  case "adh": case "habit": { const S = weekSeries(m), k = key === "adh" ? "adh" : "habit", v = S.map(x => x[k]).filter(x => x != null), prev = v.slice(0,-1);
    return O([["This week", v.length ? Math.round(v[v.length-1])+"%" : "–"],["Your average before this week", prev.length ? Math.round(avgOf(prev))+"%" : "needs a full week"],["Target", key === "adh" ? "90% or more" : "80% or more"]], "Compared with your own weeks and the target."); }
  case "xp": case "xpWeek": case "badges": case "sessions": case "overall": case "days": case "season": case "phase":
    return O([["Population norm","None: this is your own game. Compare with your previous weeks on the chart above."]], "No population comparison applies.");
  }
  return null;
}

let infoKey = null;
function openInfo(key){
  const m = model(), I = infoFor(key, m); if (!I) return;
  infoKey = key; $("infoTitle").textContent = I.t;
  const rows = I.ranges && I.ranges.length ? `<h3>Ranges${I.est ? " · guidelines, not exact limits" : ""}</h3><table class="dtable irange"><tbody>${I.ranges.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join("")}</tbody></table>` : "";
  const tabName = {running:"Running", gym:"Gym & body", fuel:"Fuel", looks:"Habits", mind:"Mind", log:"Log", summary:"Summary"}[I.go];
  const here = I.go && (location.hash || "#summary").slice(1) === I.go;
  $("infoBody").innerHTML = `<div class="ihead"><b class="iv">${esc(I.v)}</b><span class="is ${I.cls||""}">${esc(I.s||"")}</span></div>`
    + (I.chart ? `<h3>${esc(I.chartTitle || "Your history")}</h3><div class="ichart">${I.chart}</div>${I.chartNote ? `<div class="small muted">${esc(I.chartNote)}</div>` : ""}` : "")
    + (I.what ? `<h3>What it is</h3><p>${esc(I.what)}</p>` : "") + (I.how ? `<h3>How it's worked out</h3><p>${esc(I.how)}</p>` : "") + rows
    + (() => { const C = compareFor(key, m); if (!C) return "";
        const lab = C.kind === "pop" ? `Compared with ${PROFILE.sex === "male" ? "men" : "people"} your age (${PROFILE.age}, ${PROFILE.heightCm} cm, about ${Math.round(curKg(m))} kg) where published norms exist. ${C.src || ""}` : (C.note || C.src || "");
        return `<h3>How you compare</h3><div class="small muted" style="margin:-2px 0 8px">${esc(lab)}</div><table class="dtable irange"><tbody>${C.rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join("")}</tbody></table>`; })()
    + (I.todo ? `<h3>What to do</h3><p>${esc(I.todo)}</p>` : "")
    + `<div class="iacts">${I.logKind ? `<button type="button" class="mini primary" data-ilog="${esc(I.logKind)}">${esc(I.logLabel || "Log")}</button>` : ""}${I.go && !here ? `<a class="mini" href="#${I.go}" data-iclose>Open ${esc(tabName)}</a>` : ""}</div>`;
  const sh = $("infoSheet"); if (typeof sh.showModal === "function" && !sh.open) sh.showModal();
  $("infoBody").scrollTop = 0;
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-info]"); if (!el || el.closest("dialog")) return;
  const inner = e.target.closest("button, input, select, textarea, label, [data-log]");
  if (inner && inner !== el && el.contains(inner)) return;
  e.preventDefault(); openInfo(el.dataset.info);
});
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset && e.target.dataset.info && e.target.tagName !== "A" && e.target.tagName !== "BUTTON") { e.preventDefault(); openInfo(e.target.dataset.info); } });
$("infoClose").addEventListener("click", () => $("infoSheet").close());
$("infoSheet").addEventListener("click", e => {
  if (e.target === $("infoSheet") || e.target.closest("[data-iclose]")) { $("infoSheet").close(); return; }
  const b = e.target.closest("[data-ilog]"); if (b) { $("infoSheet").close(); goLog(b.dataset.ilog); }
});
$("infoSheet").addEventListener("close", () => { infoKey = null; });

$("runClose").addEventListener("click", () => $("runSheet").close());
$("runSheet").addEventListener("click", e => { if (e.target === $("runSheet")) $("runSheet").close(); });
$("runSheet").addEventListener("close", () => { runOpen = null; });
document.addEventListener("click", e => { const b = e.target.closest("button[data-run]"); if (b) { openRun(b.dataset.run); return; }
  const tr = e.target.closest("tr[data-runrow]"); if (tr && !e.target.closest("button,a,input,select")) { openRun(tr.dataset.runrow); return; }
  const gr = e.target.closest("tr[data-gymrow]"); if (gr && !e.target.closest("button,a,input,select")) openGym(gr.dataset.gymrow); });
document.addEventListener("keydown", e => { if (e.key !== "Enter" && e.key !== " ") return; const tr = e.target.closest && e.target.closest("tr[data-runrow],tr[data-gymrow]"); if (!tr || e.target !== tr) return; e.preventDefault(); tr.dataset.runrow ? openRun(tr.dataset.runrow) : openGym(tr.dataset.gymrow); });
let rpeBusy = false;
$("runBody").addEventListener("click", async e => {
  const b = e.target.closest("button[data-rpe]"); if (!b || !runOpen || rpeBusy) return;
  if (!db) { $("rpeMsg").textContent = "Sign in on claude.ai to save this."; return; }
  const id = runOpen, m0 = model(), r = m0.runs.find(x => x.id === id); if (!r) return;
  const docId = "rpe-" + id.replace(/[^A-Za-z0-9_-]/g,""), n = +b.dataset.rpe, before = m0.xp;
  const data = {kind:"rpe", date:r.date, runId:id, rpe:n, minutes: r.sec ? Math.round(r.sec/60) : null, updatedAt:new Date().toISOString()};
  rpeBusy = true;
  try {
    await db.doc("log/"+docId).set(data);
    logs = logs.filter(l => l.id !== docId); logs.push({id:docId, ...data});
    const m = render(), r2 = m.runs.find(x => x.id === id);
    if (r2) drawRun(r2, runDet, runDet ? "" : (mcp ? "" : "Strava details aren't available in this view."));
    $("rpeMsg").textContent = `Saved: ${n}/10, ${RPE_TXT[n].toLowerCase()}${r2 && r2.srpe ? " · load "+r2.srpe : ""}.`;
    if (m.xp > before) toast(`+${m.xp - before} XP`);
  } catch { $("rpeMsg").textContent = "Couldn't save that. Try again."; }
  finally { rpeBusy = false; }
});

// ---------- Strava ----------
async function syncStrava(userAsked){
  if (!mcp) { $("stravaStatus").textContent = "Strava sync isn't available in this view."; return; }
  $("syncBtn").disabled = true; $("stravaStatus").textContent = "Syncing…";
  try {
    const out = []; let after; let pages = 0;
    do {
      const input = {range_start:"2025-01-01T00:00:00", first:100, use_preferred_units:true, ordering:"StartDateLocalAsc"};
      if (after) input.after = after;
      const res = await mcp.callTool("Strava","list_activities", input, userAsked ? {cache:{refresh:true, staleTime:600000, gcTime:86400000}} : {cache:{staleTime:600000, gcTime:86400000}});
      const p = res.payload || {};
      (p.activities || []).forEach(a => {
        if (!/Run$/.test(a.sport_type || "")) return;
        const s = a.summary || {};
        out.push({id:String(a.id), date:String(a.start_local||"").slice(0,10), km:Math.round((+s.distance||0)*100)/100, sec:+s.moving_time||0, name:String(a.name||"Run"), re:Number.isFinite(+s.relative_effort) && s.relative_effort !== null ? +s.relative_effort : null, elev:Number.isFinite(+s.elevation_gain) ? +s.elevation_gain : null});
      });
      after = p.has_next_page ? p.end_cursor : null; pages++;
    } while (after && pages < 60);
    out.sort((a,b) => a.date < b.date ? 1 : -1);
    const before = model().xp;
    const changed = JSON.stringify(out) !== JSON.stringify(stravaRuns);
    stravaRuns = out; stravaSyncedAt = new Date().toISOString();
    const m = render();
    $("stravaStatus").textContent = `Synced ${out.length} runs since Jan 2025 · just now`;
    if (m.xp > before) toast(`+${m.xp - before} XP from Strava`);
    if (changed && db) { try { await db.doc("cache/strava").set({runs:out, syncedAt:stravaSyncedAt}); } catch {} }
  } catch (err) {
    const c = err && err.code;
    $("stravaStatus").textContent =
      c === "needs_reauth" ? "Reconnect Strava in claude.ai Settings → Connectors." :
      c === "server_not_connected" || c === "selection_required" ? "Add the Strava connector in claude.ai Settings → Connectors." :
      c === "not_in_manifest" || c === "approval_required" ? "Strava access wasn't allowed for this page. Press Sync to allow it." :
      c === "tool_error" ? "Strava answered with an error. Strava's connector needs an active subscription." :
      c === "server_unavailable" ? "Strava is not responding right now. Try again in a minute." :
      "Strava sync failed. Showing the last saved runs.";
  } finally { $("syncBtn").disabled = false; }
}
$("syncBtn").addEventListener("click", () => syncStrava(true));

// ---------- boot ----------
showView(); render(); showForm();
$("feed").innerHTML = `<div class="empty small">Loading your log…</div>`;
(async () => {
  const c = window.claude;
  if (!c || !c.use) { $("dbStatus").textContent = "Open this page on claude.ai to log entries."; render(); return; }
  const [d, m, p] = await Promise.all([c.use("db").catch(()=>null), c.use("mcp").catch(()=>null), c.use("permissions").catch(()=>null)]);
  db = d; mcp = m; perms = p;
  try { assets = await c.use("assets"); } catch { assets = null; }
  try { userCap = await c.use("user"); uid = userCap ? await userCap.id() : null; } catch { uid = null; }
  if (db && uid) {
    db.collection(MINE).where("kind","==","health").onSnapshot(snap => { const d = snap.docs[0]; health = d ? d.data() : null; render(); }, () => {});
    db.collection(MINE).where("kind","==","readinglist").onSnapshot(snap => { const d = snap.docs[0]; if (d) { readingList = d.data(); render(); } }, () => {});
    db.collection(MINE).where("kind","==","rating").onSnapshot(snap => {
      ratings = {}; snap.docs.forEach(x => { const v = x.data() || {}; if (RATE_AREAS[v.area]) ratings[v.area] = v; });
      render();
    }, () => {});
    db.collection(MINE).where("kind","==","photos").onSnapshot(snap => {
      photosOwn = {}; snap.docs.forEach(x => { const v = x.data() || {}; if (Number.isFinite(+v.week)) photosOwn[+v.week] = {id:x.id, ...v}; });
      mergePhotos(); render();
    }, () => { $("photoMsg").textContent = "Couldn't load your photos."; });
  }
  if (!db) { $("dbStatus").textContent = "Sign in on claude.ai to log entries."; render(); showForm(); }
  else {
    const timer = setTimeout(() => { $("dbStatus").textContent = "Still loading your log…"; }, 10000);
    // One subscription holds at most 1,000 entries, about seven months of logging. So the log is read in quarters, the last one open-ended.
    const cuts = []; for (let y = +SEASON_START.slice(0,4), q = 1; ; q === 3 ? (y++, q = 0) : q++) { const d = `${y}-${pad(q*3+1)}-01`; if (d > today()) break; cuts.push(d); }
    const parts = new Array(cuts.length+1).fill(null); let logDead = false;
    parts.forEach((_, i) => {
      let q = db.collection("log"); if (i > 0) q = q.where("date", ">=", cuts[i-1]); if (i < cuts.length) q = q.where("date", "<", cuts[i]);
      q.limit(1000).onSnapshot(snap => {
        parts[i] = snap.docs.map(x => ({id:x.id, ...x.data()}));
        if (logDead || parts.some(p => !p)) return; // wait for every part, so XP and streaks are never worked out from half a log
        clearTimeout(timer);
        const seen = new Set(); logs = parts.flat().filter(x => !seen.has(x.id) && seen.add(x.id));
        $("dbStatus").textContent = `${logs.length} entries saved`;
        render(); showForm(); scheduleProtein();
      }, () => { logDead = true; clearTimeout(timer); $("dbStatus").textContent = "Couldn't load your log."; });
    });
    db.doc("config/timer").onSnapshot(timerFromDb, () => {});
    db.doc("config/lessons").onSnapshot(snap => { lessonsDoc = snap.exists ? snap.data() : null; render(); }, () => {});
    db.doc("config/mind").onSnapshot(snap => { if (snap.exists) { const v = snap.data() || {}; if (Array.isArray(v.focus)) { mindCfg = {...mindCfg, focus:v.focus.filter(id => SUBJ[id]).slice(0,3)}; render(); } } }, () => {});
    db.doc("config/fuel").onSnapshot(snap => { if (snap.exists) { applyFuel(snap.data()); render(); } }, () => {});
    db.doc("fuel/presets").onSnapshot(snap => { const v = snap.exists ? snap.data() : null; userPresets = v && Array.isArray(v.items) ? v.items.filter(p => p && p.id && p.name && Number.isFinite(+p.kcal)).map(p => ({id:String(p.id).slice(0,40), name:String(p.name).slice(0,40), slot:SLOTS.includes(p.slot) ? p.slot : "Snack", kcal:+p.kcal, p:+p.p||0, ...(Number.isFinite(+p.c) ? {c:+p.c} : {}), ...(Number.isFinite(+p.f) ? {f:+p.f} : {}), how:""})) : []; render(); if (tab === "meal") showForm(); }, () => {});
    db.doc("fuel/shop").onSnapshot(snap => { shopDoc = snap.exists ? snap.data() : null; render(); }, () => {});
    db.doc("config/plan").onSnapshot(snap => {
      if (snap.exists) { applyPlan(snap.data()); render(); if (tab === "gym") showForm(); }
    }, () => {});
    db.doc("cache/rundetail").onSnapshot(snap => { const v = snap.exists ? snap.data() : null; if (v && v.runs && typeof v.runs === "object") { Object.entries(v.runs).forEach(([k, x]) => { if (!runDetails[k] && x && typeof x === "object") { runDetails[k] = x; lrState[k] = "ok"; } }); render(); } }, () => {});
    db.doc("cache/strava").onSnapshot(snap => {
      const v = snap.exists ? snap.data() : null;
      if (v && Array.isArray(v.runs) && !stravaSyncedAt) {
        stravaRuns = v.runs.map(r => ({id:String(r.id), date:String(r.date).slice(0,10), km:+r.km||0, sec:+r.sec||0, name:String(r.name||"Run"), re:Number.isFinite(+r.re) && r.re !== null ? +r.re : null, elev:Number.isFinite(+r.elev) && r.elev !== null ? +r.elev : null}));
        $("stravaStatus").textContent = v.syncedAt ? `Last saved sync: ${new Date(v.syncedAt).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}` : "Saved runs loaded";
        render();
      }
    }, () => {});
  }
  if (!mcp) { $("syncBtn").disabled = true; $("stravaStatus").textContent = "Strava sync isn't available in this view."; return; }
  let st = "prompt";
  try { st = perms ? await perms.state("mcp:Strava") : "prompt"; } catch { st = "prompt"; }
  if (st === "granted") syncStrava(false);
  else if (st === "unavailable" || st === "denied") { $("syncBtn").disabled = st === "unavailable"; }
})();
// ---------- desktop app (Claude desktop: Install as app) ----------
// Icon drawn on a canvas: graphite square with a bone peak and a platinum summit. template = black on transparent for the menu bar.
function appIcon(size, template){
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d"), u = size/256;
  if (!template) { const bg = g.createLinearGradient(0, 0, 0, size); bg.addColorStop(0, "#2a2a2d"); bg.addColorStop(1, "#0c0c0d"); g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  g.lineJoin = "round"; g.lineCap = "round";
  g.beginPath(); g.moveTo(40*u, 200*u); g.lineTo(128*u, 62*u); g.lineTo(216*u, 200*u);
  g.lineWidth = (template ? 34 : 26)*u; g.strokeStyle = template ? "#000" : "#ece7e0";
  if (!template) { g.shadowColor = "#ece7e0"; g.shadowBlur = 24*u; }
  g.stroke(); g.shadowBlur = 0;
  g.beginPath(); g.moveTo(88*u, 200*u); g.lineTo(128*u, 140*u); g.lineTo(168*u, 200*u); g.lineWidth = (template ? 26 : 18)*u; g.strokeStyle = template ? "#000" : "#8d8780"; g.stroke();
  if (!template) { g.beginPath(); g.arc(128*u, 44*u, 14*u, 0, Math.PI*2); g.fillStyle = "#cddcea"; g.shadowColor = "#cddcea"; g.shadowBlur = 20*u; g.fill(); }
  return c.toDataURL("image/png");
}
(async () => {
  const c = window.claude; if (!c || !c.use) return;
  let dk = null; try { dk = await c.use("desktop"); } catch { dk = null; }
  const bar = $("appBar"); if (!dk) return;
  const say = (html) => { bar.innerHTML = html; bar.hidden = !html; };
  if (!dk.tray) { // a normal view: offer to install where the Claude desktop app can
    let st = "unavailable"; try { st = await dk.install.state(); } catch {}
    if (st !== "available") return;
    say(`<span>Use Ascend as a Mac app, with its own window and a menu bar item for quick logging.</span><button type="button" class="mini primary" id="appInstall">Install as app</button>`);
    $("appInstall").addEventListener("click", async () => {
      const r = await dk.install.request().catch(() => "failed");
      if (r === "installed") say(""); else if (r === "failed" || r === "unavailable") say(`<span>Install didn't work here. Use Install as app in the artifact's menu in the Claude desktop app.</span>`);
    });
    return;
  }
  // inside the installed app's own window
  dk.app.dock.setIcon(appIcon(256, false)).catch(() => {});
  const show = async () => { try { await dk.window.show(); } catch {} };
  const quick = kind => async () => { await show(); goLog(kind); };
  const menu = [
    {label:"Morning check-in", click: quick("checkin")},
    {label:"Weigh-in", click: quick("weight")},
    {label:"Log gym session", click: quick("gym")},
    {label:"Log meal", click: quick("meal")},
    {label:"Log reading", click: quick("reading")},
    {label:"Log run not on Strava", click: quick("run")},
    {type:"separator"},
    {label:"Sync Strava", click: async () => { await show(); location.hash = "running"; syncStrava(true); }},
    {label:"Open Ascend", click: async () => { await show(); location.hash = "summary"; }},
  ];
  const setup = async () => {
    let st = {}; try { st = await dk.permissions.state(); } catch { st = {}; }
    if (st["menu-bar"] === "granted") dk.tray.set({icon: appIcon(44, true), toolTip: "Quick log", menu}).catch(() => {});
    try { dk.globalShortcut.unregisterAll().catch(() => {}); } catch {}
    say(""); // no permission banner in the app: the menu bar item shows once it is allowed
  };
  setup();
  // Dock badge = things still open on Today's list
  const badge = () => { const n = document.querySelectorAll("#today .todo-item:not(.done)").length; dk.app.dock.setBadge(n ? String(n) : "").catch(() => {}); };
  new MutationObserver(badge).observe($("today"), {childList:true, subtree:true}); badge();
})();
})();
