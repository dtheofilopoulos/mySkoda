// When you usually leave, learned from your own trips (on this phone): per weekday, the first trip of the day,
// over the last 8 weeks. A weekday counts once you left within half an hour of the same time on 3 days or more.
import { settings, save } from "./store.js";

const pad = (n) => String(n).padStart(2, "0");
/** trips: [{ start: ISO }] → { "0": "08:10", … } with 0 = Monday */
export function learnHabits(trips, now = Date.now()) {
  const firsts = new Map(); // day → minutes after midnight of the first trip
  for (const t of trips) {
    const ms = Date.parse(t.start || "");
    if (!ms || now - ms > 56 * 864e5 || ms > now) continue;
    const d = new Date(ms), day = d.toDateString(), m = d.getHours() * 60 + d.getMinutes();
    if (m < 4 * 60) continue; // night drives aren't departures
    if (!firsts.has(day) || m < firsts.get(day).m) firsts.set(day, { m, wd: (d.getDay() + 6) % 7 });
  }
  const by = {};
  for (const { m, wd } of firsts.values()) (by[wd] ||= []).push(m);
  const out = {};
  for (const [wd, ms] of Object.entries(by)) {
    if (ms.length < 3) continue;
    const sorted = [...ms].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    const near = ms.filter((m) => Math.abs(m - med) <= 30);
    if (near.length < 3 || near.length / ms.length < 0.6) continue;
    const avg = Math.round(near.reduce((a, b) => a + b, 0) / near.length / 5) * 5;
    out[wd] = `${pad(Math.floor(avg / 60))}:${pad(avg % 60)}`;
  }
  return out;
}
/** Keeps what was learned in Settings, so the bridge gets it with the notification preferences. True when it changed. */
export function updateHabits(trips) {
  const h = learnHabits(trips);
  if (JSON.stringify(h) === JSON.stringify(settings.habits || {})) return false;
  settings.habits = h; save(); return true;
}
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** "Mon–Fri around 08:10, Sat around 10:30" */
export function habitsText(h = settings.habits || {}) {
  const groups = [];
  for (let d = 0; d < 7; d++) {
    if (!h[d]) continue;
    const last = groups[groups.length - 1];
    if (last && last.t === h[d] && last.to === d - 1) last.to = d; else groups.push({ from: d, to: d, t: h[d] });
  }
  return groups.map((g) => `${g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]}–${DAYS[g.to]}`} around ${g.t}`).join(", ");
}
