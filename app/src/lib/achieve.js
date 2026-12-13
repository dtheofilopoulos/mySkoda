// Achievements: medal families in bronze, silver, gold (and platinum), driver points and levels, the medals you're
// closest to, a weekly challenge, personal bests, trip scores, your own goals. All from data the app already has.
import { S, settings, safeJson, chargeSessions } from "./store.js";
import { docs, maint } from "./garage.js";
import { markOf } from "./extra.js";
import { raiseGoalList, monthKey } from "./goals.js";

export const TIERS = ["bronze", "silver", "gold", "platinum"];
export const TIER_LABEL = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };
const POINTS = [10, 25, 50, 100];
const hourOf = (t) => (t.start ? new Date(t.start).getHours() : null);
const month = (d) => new Date(d).getMonth();
const fmt = (v) => (Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1));

/** Every family: a value from your data and the thresholds for each metal (lower is better where noted). */
function families(o, ctx = {}) {
  const trips = o.trips || [], days = o.days || [], temps = ctx.temps || {}, hist = ctx.history || [];
  const local = chargeSessions().filter((s) => s.end);
  const odo = S.data?.odometer?.km ?? o.pace?.odo ?? 0;
  const longest = Math.max(0, ...trips.map((t) => t.km || 0));
  const effTrip = trips.filter((t) => t.km >= 10 && t.electric > 5).reduce((a, t) => Math.min(a, t.electric), Infinity);
  const monthsCons = Object.values(days.reduce((m, d) => { const k = d.date.slice(0, 7); const x = (m[k] ||= { km: 0, e: 0 }); x.km += d.km || 0; if (d.electric > 3) x.e += d.electric * (d.km || 0); return m; }, {}))
    .filter((x) => x.km >= 300 && x.e).map((x) => x.e / x.km);
  const bestMonth = monthsCons.length ? Math.min(...monthsCons) : Infinity;
  const cold = days.filter((d) => d.km > 0 && temps[d.date] != null && temps[d.date] <= 5).length;
  const hot = days.filter((d) => d.km > 0 && temps[d.date] != null && temps[d.date] >= 30).length;
  const places = new Set(trips.map((t) => t.to).filter(Boolean)).size;
  const commute = (o.routes || [])[0]?.n || 0;
  const roadTrips = trips.filter((t) => t.km >= 150).length;
  const early = trips.filter((t) => { const h = hourOf(t); return h != null && h >= 4 && h < 6; }).length;
  const owl = trips.filter((t) => { const h = hourOf(t); return h != null && h < 4; }).length;
  const weekend = trips.filter((t) => t.start && [0, 6].includes(new Date(t.start).getDay())).reduce((a, t) => a + (t.km || 0), 0);
  const dc = hist.filter((x) => x.type === "DC").length;
  const acShare = o.charging?.dcPct != null ? 100 - o.charging.dcPct : null;
  const gentle = local.filter((s) => s.socEnd != null && s.socEnd <= 85).length + hist.filter((x) => x.socEnd != null && x.socEnd <= 85).length;
  const planned = Math.max((safeJson(localStorage.getItem("myskoda.saved." + settings.vin)).list || []).length, Number(localStorage.getItem("myskoda.plannedcount." + settings.vin)) || 0);
  const business = trips.filter((t) => markOf(t) === "business").length;
  const careDone = maint().log.length + docs().length;
  const score = ctx.score?.week?.main ?? ctx.score?.month?.main ?? null;
  const challenges = (safeJson(localStorage.getItem("myskoda.challenges." + settings.vin)).won || []).length;
  const kmEuro = o.money?.kmPerEuro || 0, trees = o.money?.trees || 0, cycles = o.charging?.cycles || 0;
  const now = new Date(), winter = [11, 0, 1].includes(now.getMonth()), summer = [5, 6, 7].includes(now.getMonth());
  const winterDays = days.filter((d) => d.km > 0 && [11, 0, 1].includes(month(d.date)) && Date.parse(d.date) > Date.now() - 100 * 864e5).length;
  const summerTrips = trips.filter((t) => t.km >= 100 && [5, 6, 7].includes(month(t.start || t.date)) && Date.parse(t.start || t.date) > Date.now() - 100 * 864e5).length;

  const aw = awards(o, { days, local, hist });
  return [
    ...aw,
    { id: "distance", group: "Distance", icon: "road", title: "Distance", unit: "km", value: odo, tiers: [1000, 10000, 50000, 100000], how: (x) => `${fmt(x)} km on the odometer` },
    { id: "long", group: "Distance", icon: "compass", title: "Long hauler", unit: "km", value: longest, tiers: [100, 200, 400], how: (x) => `One trip of ${x} km` },
    { id: "road", group: "Distance", icon: "map", title: "Road tripper", unit: "trips", value: roadTrips, tiers: [1, 5, 20], how: (x) => `${x} trip${x > 1 ? "s" : ""} over 150 km` },
    { id: "weekend", group: "Distance", icon: "sun", title: "Weekend warrior", unit: "km", value: weekend, tiers: [500, 2000, 5000], how: (x) => `${fmt(x)} km at weekends` },
    { id: "eco", group: "Efficiency", icon: "leaf", title: "Feather foot", unit: "kWh/100", value: effTrip, lower: true, tiers: [15, 13, 11.5], how: (x) => `A trip of 10 km+ under ${x} kWh/100 km` },
    { id: "ecomonth", group: "Efficiency", icon: "gauge", title: "Efficient month", unit: "kWh/100", value: bestMonth, lower: true, tiers: [17, 15.5, 14], how: (x) => `A month of 300 km+ under ${x} kWh/100 km` },
    { id: "score", group: "Efficiency", icon: "steering", title: "Smooth operator", unit: "points", value: score ?? 0, tiers: [70, 80, 90], how: (x) => `Škoda driving score of ${x}+` , hidden: score == null },
    { id: "kmeuro", group: "Efficiency", icon: "coin", title: "Penny pincher", unit: "km per €", value: kmEuro, tiers: [20, 30, 40], how: (x) => `${x} km for each € of energy` },
    { id: "drivedays", group: "Habits", icon: "cal", title: "Days on the road", unit: "days", value: days.filter((d) => d.km > 0).length, tiers: [30, 100, 365, 1000], how: (x) => `Drive on ${fmt(x)} different days` },
    { id: "streak", group: "Habits", icon: "flame", title: "On a roll", unit: "days", value: o.streak?.best || 0, tiers: [7, 30, 100], how: (x) => `${x} days of driving in a row` },
    { id: "early", group: "Habits", icon: "sunrise", title: "Early bird", unit: "trips", value: early, tiers: [1, 10, 50], how: (x) => `${x} trip${x > 1 ? "s" : ""} before 6 am` },
    { id: "owl", group: "Habits", icon: "moon", title: "Night owl", unit: "trips", value: owl, tiers: [1, 10, 50], how: (x) => `${x} trip${x > 1 ? "s" : ""} after midnight` },
    { id: "rest", group: "Habits", icon: "pause", title: "Staycation", unit: "days", value: o.streak?.bestRest || 0, tiers: [3, 7, 14], how: (x) => `The car parked ${x} days in a row` },
    { id: "cold", group: "Weather", icon: "snow", title: "Winter warrior", unit: "days", value: cold, tiers: [1, 10, 30], how: (x) => `Drive on ${x} day${x > 1 ? "s" : ""} at 5 °C or colder` },
    { id: "hot", group: "Weather", icon: "thermo", title: "Heatwave hero", unit: "days", value: hot, tiers: [1, 10, 30], how: (x) => `Drive on ${x} day${x > 1 ? "s" : ""} at 30 °C or hotter` },
    { id: "places", group: "Places", icon: "pin", title: "Explorer", unit: "places", value: places, tiers: [10, 50, 150], how: (x) => `Reach ${x} different places` },
    { id: "commute", group: "Places", icon: "repeat", title: "Creature of habit", unit: "trips", value: commute, tiers: [20, 100, 500], how: (x) => `${x} trips on your regular route` },
    { id: "dc", group: "Charging", icon: "bolt", title: "Fast lane", unit: "charges", value: dc, tiers: [1, 10, 50], how: (x) => `${x} fast charge${x > 1 ? "s" : ""}` },
    { id: "home", group: "Charging", icon: "house", title: "Home charger", unit: "% AC", value: acShare ?? 0, tiers: [70, 85, 95], how: (x) => `${x} % of your energy from home or AC`, hidden: acShare == null },
    { id: "gentle", group: "Charging", icon: "battery", title: "Battery whisperer", unit: "charges", value: gentle, tiers: [5, 25, 100], how: (x) => `${x} charges stopping at 85 % or less` },
    { id: "cycles", group: "Charging", icon: "cycle", title: "Full circle", unit: "cycles", value: cycles, tiers: [10, 50, 100], how: (x) => `${x} full battery cycles` },
    { id: "trees", group: "Planet", icon: "tree", title: "Planted a forest", unit: "trees", value: trees, tiers: [1, 10, 50], how: (x) => `Save the CO₂ of ${x} tree${x > 1 ? "s" : ""} a year` },
    { id: "planner", group: "Care", icon: "flag", title: "Planner", unit: "trips", value: planned, tiers: [1, 5, 20], how: (x) => `Plan and save ${x} trip${x > 1 ? "s" : ""}` },
    { id: "logbook", group: "Care", icon: "book", title: "Bookkeeper", unit: "trips", value: business, tiers: [10, 50, 200], how: (x) => `Tag ${x} business trips` },
    { id: "care", group: "Care", icon: "wrench", title: "Caretaker", unit: "entries", value: careDone, tiers: [1, 5, 15], how: (x) => `${x} maintenance or document entr${x > 1 ? "ies" : "y"}` },
    { id: "challenger", group: "Challenges", icon: "trophy", title: "Challenger", unit: "weeks", value: challenges, tiers: [1, 5, 20, 52], how: (x) => `Win ${x} weekly challenge${x > 1 ? "s" : ""}` },
    { id: "winterseason", group: "Seasons", icon: "snow", title: "Winter season", unit: "days", value: winterDays, tiers: [10, 30, 60], how: (x) => `Drive on ${x} days this December–February`, hidden: !winter && !winterDays },
    { id: "summerseason", group: "Seasons", icon: "sun", title: "Summer road trips", unit: "trips", value: summerTrips, tiers: [1, 3, 8], how: (x) => `${x} trip${x > 1 ? "s" : ""} of 100 km+ this June–August`, hidden: !summer && !summerTrips },
  ].filter((f) => !f.hidden);
}


// ---------------------------------------------------------------- awards, like the Apple Watch's
// Perfect weeks, new records, anniversaries and limited editions, in bronze to platinum like every other badge.
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mondayOf = (ds) => { const d = new Date(ds + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const LIMITED = [
  { id: "newyear", md: "01-01", icon: "star", title: "New Year's drive", how: "Drive on New Year's Day" },
  { id: "earthday", md: "04-22", icon: "earth", title: "Earth Day", how: "Drive electric on Earth Day, 22 April" },
  { id: "evday", md: "09-09", icon: "bolt", title: "World EV Day", how: "Drive on World EV Day, 9 September" },
  { id: "holiday", md: ["12-24", "12-25", "12-26"], icon: "gift", title: "Holiday drive", how: "Drive between 24 and 26 December" },
];
function awards(o, { days, local, hist }) {
  const driven = days.filter((d) => d.km > 0), on = new Set(driven.map((d) => d.date)), today = iso(new Date());
  // perfect weeks: the car out every day, Monday to Sunday
  const weeks = {}; for (const d of driven) (weeks[mondayOf(d.date)] ||= new Set()).add(d.date);
  const thisMon = mondayOf(today);
  const perfect = Object.entries(weeks).filter(([w, s]) => w !== thisMon && s.size >= 7).length;
  // records: a new best day (after two weeks of data), a new most efficient week of 50 km+ (after four weeks)
  let best = 0, dayRec = 0; driven.forEach((d, i) => { if (d.km > best) { if (i >= 14) dayRec++; best = d.km; } });
  const wk = Object.values(driven.reduce((m, d) => { const k = mondayOf(d.date), x = (m[k] ||= { k, km: 0, e: 0 }); x.km += d.km; if (d.electric > 3) x.e += d.electric * d.km; return m; }, {}))
    .filter((x) => x.km >= 50 && x.e).sort((a, b) => a.k.localeCompare(b.k));
  let low = Infinity, effRec = 0; wk.forEach((x, i) => { const c = x.e / x.km; if (c < low) { if (i >= 4) effRec++; low = c; } });
  // perfect charging months: three or more charges, every one stopping at 85 % or less
  const cm = {}; for (const c of [...local.map((x) => ({ at: x.start, soc: x.socEnd })), ...hist.map((x) => ({ at: x.start, soc: x.socEnd }))]) {
    if (c.soc == null || !c.at) continue; const k = iso(new Date(c.at)).slice(0, 7); const x = (cm[k] ||= { n: 0, ok: true }); x.n++; if (c.soc > 85) x.ok = false; }
  const gentleMonths = Object.entries(cm).filter(([k, x]) => k !== today.slice(0, 7) && x.n >= 3 && x.ok).length;
  // anniversaries: whole years since the first day the app knows about
  const first = driven[0]?.date, years = first ? Math.floor((Date.now() - Date.parse(first)) / (365.25 * 864e5)) : 0;
  const pl = (x, one, many) => `${x} ${x > 1 ? many : one}`;
  const out = [
    { id: "perfectweek", group: "Awards", icon: "cal", title: "Perfect week", unit: "weeks", value: perfect, tiers: [1, 5, 20, 52],
      how: (x) => `${pl(x, "week", "weeks")} driving every day, Monday to Sunday` },
    { id: "dayrecord", group: "Awards", icon: "star", title: "New day record", unit: "records", value: dayRec, tiers: [1, 5, 15], how: (x) => `Beat your most km in one day ${x > 1 ? `${x} times` : "once"}` },
    { id: "effrecord", group: "Awards", icon: "leaf", title: "Efficiency record", unit: "records", value: effRec, tiers: [1, 5, 15], how: (x) => `Your most efficient week yet (50 km+), ${x > 1 ? `${x} times` : "once"}` },
    { id: "gentlemonth", group: "Awards", icon: "battery", title: "Perfect charging month", unit: "months", value: gentleMonths, tiers: [1, 3, 12],
      how: (x) => `${pl(x, "month", "months")} with 3+ charges, all stopping at 85 % or less` },
    { id: "anniversary", group: "Awards", icon: "gift", title: "Anniversary", unit: "years", value: years + (first && !years ? Math.min(0.99, (Date.now() - Date.parse(first)) / (365.25 * 864e5)) : 0),
      tiers: [1, 2, 5, 10], how: (x) => `${pl(x, "year", "years")} of driving with the app` },
  ];
  // limited editions: earned on the day, once a year; shown once earned or in the month before
  for (const l of LIMITED) {
    const mds = [].concat(l.md), yrs = new Set([...on].filter((d) => mds.includes(d.slice(5))).map((d) => d.slice(0, 4)));
    const soon = mds.some((md) => { const t = Date.parse(`${today.slice(0, 4)}-${md}T23:59:59`); return t >= Date.now() && t - Date.now() < 31 * 864e5; });
    if (yrs.size || soon) out.push({ id: l.id, group: "Limited edition", icon: l.icon, title: l.title, unit: "years", value: yrs.size, tiers: [1, 3, 5],
      how: (x) => `${l.how}${x > 1 ? `, in ${x} different years` : ""}` });
  }
  return out;
}

/** Medals, points and level from the families. */
export function medals(o, ctx) {
  const fam = families(o, ctx).map((f) => {
    const v = isFinite(f.value) ? f.value : f.lower ? Infinity : 0;
    const reached = f.tiers.filter((t) => (f.lower ? v <= t : v >= t)).length;
    const next = f.tiers[reached];
    let progress = 0;
    if (next != null) {
      if (f.lower) { const from = reached ? f.tiers[reached - 1] : next * 1.4; progress = isFinite(v) ? Math.max(0, Math.min(1, (from - v) / (from - next))) : 0; }
      else { const from = reached ? f.tiers[reached - 1] : 0; progress = Math.max(0, Math.min(1, (v - from) / (next - from))); }
    }
    const togo = next == null ? null : f.lower ? (isFinite(v) ? v - next : null) : next - v;
    return { ...f, v, reached, tier: reached ? TIERS[reached - 1] : null, nextTier: next != null ? TIERS[reached] : null, next, progress, togo,
      points: POINTS.slice(0, reached).reduce((a, p) => a + p, 0) };
  });
  const points = fam.reduce((a, f) => a + f.points, 0);
  const lv = level(points);
  const nextUp = fam.filter((f) => f.next != null && f.progress > 0).sort((a, b) => b.progress - a.progress).slice(0, 3);
  const count = fam.reduce((a, f) => a + f.reached, 0), total = fam.reduce((a, f) => a + f.tiers.length, 0);
  return { fam, points, ...lv, nextUp, count, total };
}
const LEVELS = ["Learner", "Learner", "Commuter", "Commuter", "Road regular", "Road regular", "Eco driver", "Eco driver", "Eco pro", "Eco pro", "Range master", "Range master", "Electric legend"];
export function level(points) {
  // each level needs a little more than the last: 40, 100, 180, 280, …
  let lvl = 1, need = 40, base = 0;
  while (points >= base + need) { base += need; lvl++; need += 20; }
  return { level: lvl, title: LEVELS[Math.min(lvl - 1, LEVELS.length - 1)], into: points - base, need };
}
/** "Bronze · 0.4 trees to go", for a list that already shows the badge's name. */
export const togoShort = (f) => { const t = togoText(f); return t ? `${TIER_LABEL[f.nextTier]} · ${t.replace(` to ${TIER_LABEL[f.nextTier]} ${f.title}`, " to go")}` : TIER_LABEL[f.nextTier]; };
export function togoText(f) {
  if (f.togo == null) return "";
  const n = f.lower ? `${f.togo.toFixed(1)} ${f.unit} lower` : f.unit === "% AC" ? `${f.togo.toFixed(1)} % more AC charging` : f.unit === "km per €" ? `${f.togo.toFixed(1)} more km per €` : `${fmt(f.togo >= 10 ? Math.ceil(f.togo) : Math.ceil(f.togo * 10) / 10)} ${f.togo === 1 && f.unit.endsWith("s") ? f.unit.slice(0, -1) : f.unit}`;
  return `${n} to ${TIER_LABEL[f.nextTier]} ${f.title}`;
}

// ---------------------------------------------------------------- what's new since last time (for the celebration)
const seenKey = () => "myskoda.medals." + settings.vin;
export function newSince(m) {
  const seen = safeJson(localStorage.getItem(seenKey()));
  const first = !seen.at, out = [];
  for (const f of m.fam) if (f.reached > (seen.t?.[f.id] || 0)) out.push({ ...f, tier: TIERS[f.reached - 1] });
  const lvlUp = seen.level && m.level > seen.level;
  return { first, medals: out, levelUp: lvlUp ? m.level : null };
}
export function markSeen(m) {
  localStorage.setItem(seenKey(), JSON.stringify({ at: Date.now(), level: m.level, t: Object.fromEntries(m.fam.map((f) => [f.id, f.reached])),
    summary: { level: m.level, title: m.title, points: m.points, count: m.count, total: m.total, next: m.nextUp[0] ? togoText(m.nextUp[0]) : null } }));
}
export const summary = () => safeJson(localStorage.getItem(seenKey())).summary || null;

// ---------------------------------------------------------------- personal bests
export function bests(o) {
  const key = "myskoda.bests." + settings.vin, old = safeJson(localStorage.getItem(key)), now = {}, beaten = [];
  const eff = (o.trips || []).filter((t) => t.km >= 10 && t.electric > 5).sort((a, b) => a.electric - b.electric)[0];
  const cand = [["eff", "Most efficient trip", eff?.electric, true, (v) => `${v.toFixed(1)} kWh/100 km`],
    ["long", "Longest trip", o.shape?.longest?.km, false, (v) => `${Math.round(v)} km`],
    ["day", "Most km in a day", o.records?.bestDay?.km, false, (v) => `${Math.round(v)} km`],
    ["month", "Most efficient month", o.records?.bestMonth?.cons, true, (v) => `${v.toFixed(1)} kWh/100 km`]];
  for (const [k, label, v, lower, f] of cand) {
    if (v == null) continue;
    now[k] = old[k] == null ? v : lower ? Math.min(old[k], v) : Math.max(old[k], v);
    if (old[k] != null && (lower ? v < old[k] - 0.05 : v > old[k] + 0.5)) beaten.push({ label, text: f(v), was: f(old[k]) });
  }
  localStorage.setItem(key, JSON.stringify(now));
  return beaten;
}

// ---------------------------------------------------------------- weekly challenge (Monday to Sunday)
const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const weekNo = (d) => Math.floor(weekStart(d).getTime() / (7 * 864e5));
function weekDays(o, start) { const a = start.getTime(), b = a + 7 * 864e5; return (o.days || []).filter((d) => { const t = Date.parse(d.date + "T12:00:00"); return t >= a && t < b; }); }
function kmw(ds) { const km = ds.reduce((a, d) => a + (d.km || 0), 0), e = ds.reduce((a, d) => a + (d.electric > 3 ? d.electric * (d.km || 0) : 0), 0); return { km, cons: km && e ? e / km : null }; }
/** This week's challenge, picked from your own habits so it's reachable but not automatic. */
export function challenge(o, when = new Date()) {
  const start = weekStart(when), prev4 = [1, 2, 3, 4].map((i) => kmw(weekDays(o, new Date(start.getTime() - i * 7 * 864e5)))).filter((x) => x.cons);
  const usual = prev4.length ? prev4.reduce((a, x) => a + x.cons, 0) / prev4.length : null;
  const short = (o.trips || []).filter((t) => t.km < 3).length;
  const options = [];
  if (usual) options.push({ id: "cons", title: `Average under ${(usual - 0.5).toFixed(1)} kWh/100 km`, sub: "Half a kWh better than your last four weeks", target: usual - 0.5,
    check: (ds) => { const w = kmw(ds); return { done: w.km >= 30 && w.cons != null && w.cons <= usual - 0.5, progress: w.cons ? Math.max(0, Math.min(1, (usual + 1.5 - w.cons) / 2)) : 0, now: w.cons ? `${w.cons.toFixed(1)} so far` : "No trips yet" }; } });
  options.push({ id: "gentle", title: "Stop charging at 80 % or less, three times", sub: "Kinder to the battery", target: 3,
    check: (_, a, b) => { const n = chargeSessions().filter((s) => s.end && s.start >= a && s.start < b && s.socEnd != null && s.socEnd <= 80).length; return { done: n >= 3, progress: Math.min(1, n / 3), now: `${n} of 3` }; } });
  if (short > 10) options.push({ id: "short", title: "No trips under 2 km this week", sub: "Short hops cost the most per km", target: 0,
    check: (ds, a, b) => { const n = (o.trips || []).filter((t) => t.start && Date.parse(t.start) >= a && Date.parse(t.start) < b && t.km < 2).length; const over = Date.now() >= b; return { done: over && n === 0, progress: n ? 0 : Math.min(1, (Date.now() - a) / (b - a)), now: n ? `${n} short trip${n > 1 ? "s" : ""}` : "None so far" }; } });
  const pick = options[weekNo(when) % options.length];
  const a = start.getTime(), b = a + 7 * 864e5;
  return { ...pick, ...pick.check(weekDays(o, start), a, b), ends: new Date(b) };
}
/** Last week's result counts once, for the Challenger medal. */
export function settleLastWeek(o) {
  const key = "myskoda.challenges." + settings.vin, rec = safeJson(localStorage.getItem(key)), wk = weekNo(new Date(Date.now() - 7 * 864e5));
  if ((rec.checked || []).includes(wk)) return null;
  const c = challenge(o, new Date(Date.now() - 7 * 864e5));
  rec.checked = [...(rec.checked || []), wk].slice(-60);
  if (c.done) rec.won = [...(rec.won || []), wk];
  localStorage.setItem(key, JSON.stringify(rec));
  return c.done ? c : null;
}

// ---------------------------------------------------------------- trip score and a tip
export function tripScore(t, o) {
  if (!(t.electric > 5) || !(t.km > 0)) return null;
  // mostly standing still (climate on while parked, a long queue): the figure isn't about the driving
  if (t.minutes > 0 && t.km / (t.minutes / 60) < 10) return null;
  const temp = o?.temp && o.temps?.[String(t.start || t.date).slice(0, 10)];
  let expect = o?.range?.cons || 16;
  if (o?.temp?.model && temp != null) { const m = o.temp.model; expect = Math.max(10, m[0] + m[1] * temp + m[2] * temp * temp); }
  if (o?.speed?.buckets && t.speed) { const b = o.speed.buckets.find((x) => t.speed >= x.lo && t.speed < x.hi); if (b?.cons) expect = (expect + b.cons) / 2; }
  const score = Math.round(Math.max(0, Math.min(100, 60 + ((expect - t.electric) / expect) * 300)));
  const tip = t.km < 4 ? "Short trips cost the most per km: combine errands when you can."
    : t.speed >= 95 ? "Above 90 km/h the air pushes back hard: 10 km/h slower saves a lot."
    : temp != null && temp <= 8 ? "Warm the cabin while plugged in, so the battery doesn't pay for it."
    : score >= 80 ? "Lovely and smooth. Keep it up." : "Ease off earlier and let the car recover energy before you brake.";
  return { score, tip };
}

// ---------------------------------------------------------------- your goals (this month)
/** Goals that are reached move up to the next one (goals.js); returns what was reached, for the celebration. */
export function raiseGoals(o, now = new Date()) {
  const list = settings.goals || []; if (!list.length || !o?.days) return [];
  const r = raiseGoalList(list, o.days, now);
  if (JSON.stringify(r.goals) !== JSON.stringify(list)) settings.goals = r.goals;
  return r.reached;
}
export function goalProgress(g, o) {
  const now = new Date(), k = monthKey(now);
  const ds = (o.days || []).filter((d) => d.date.startsWith(k)), w = kmw(ds);
  if (g.type === "km") return { v: w.km, p: Math.min(1, w.km / g.target), ok: w.km >= g.target, text: w.km >= g.target ? `Done · ${Math.round(w.km)} km so far` : `${Math.round(w.km)} of ${g.target} km` };
  if (g.type === "cons") return { v: w.cons, p: w.cons ? Math.max(0, Math.min(1, (g.target + 3 - w.cons) / 3)) : 0, text: w.cons ? `${w.cons.toFixed(1)} now, aiming under ${g.target}` : "No trips yet this month", ok: w.cons != null && w.cons <= g.target };
  return { v: 0, p: 0, text: "" };
}
