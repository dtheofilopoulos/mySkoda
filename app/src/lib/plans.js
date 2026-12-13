// Saved trips: favourites (no date) and upcoming trips (with a date), kept on the phone per car.
import { reactive } from "vue";
import { settings, safeJson } from "./store.js";
import { planTrip, consumption } from "./extra.js";
import { weatherAlong } from "./routeWeather.js";

const key = () => "myskoda.saved." + settings.vin;
export const saved = reactive({ list: [], vin: null });
function load() { if (saved.vin !== settings.vin) { saved.list = safeJson(localStorage.getItem(key())).list || []; saved.vin = settings.vin; } }
function store() { try { localStorage.setItem(key(), JSON.stringify({ list: saved.list })); } catch {} }

/** All saved trips: upcoming ones by date first, then favourites by name. Dated trips go away a week after. */
export function savedTrips() {
  load();
  const now = Date.now(), keep = saved.list.filter((t) => !t.when || Date.parse(t.when) > now - 7 * 864e5);
  if (keep.length !== saved.list.length) { saved.list = keep; store(); }
  const dated = keep.filter((t) => t.when && Date.parse(t.when) > now - 6 * 36e5).sort((a, b) => Date.parse(a.when) - Date.parse(b.when));
  const fav = keep.filter((t) => !t.when).sort((a, b) => a.name.localeCompare(b.name));
  return { upcoming: dated, favourites: fav };
}
export function getTrip(id) { load(); return saved.list.find((t) => t.id === id) || null; }
export function saveTrip(t) {
  load();
  const trip = { id: t.id || Math.random().toString(36).slice(2, 10), name: String(t.name || "Trip").trim().slice(0, 60), place: t.place || null,
    lat: t.lat ?? null, lon: t.lon ?? null, km: Number(t.km) || 0, mins: Number(t.mins) > 0 ? Math.round(Number(t.mins)) : (saved.list.find((x) => x.id === t.id)?.mins ?? null), round: !!t.round, when: t.when || null, auto: !!t.auto, back: t.back ?? null,
    tolls: t.tolls && Number.isFinite(Number(t.tolls.total)) ? { total: Math.round(Number(t.tolls.total) * 100) / 100, n: Number(t.tolls.n) || 0, unknown: Number(t.tolls.unknown) || 0 } : t.tolls === null ? null : (saved.list.find((x) => x.id === t.id)?.tolls ?? null),
    stop: t.stop?.name ? { name: String(t.stop.name).slice(0, 60), lat: t.stop.lat ?? null, lon: t.stop.lon ?? null, km: Math.round(t.stop.km || 0) } : t.stop === null ? null : (saved.list.find((x) => x.id === t.id)?.stop ?? null), wx: Array.isArray(t.wx) ? t.wx.slice(0, 8) : t.wx === undefined ? (saved.list.find((x) => x.id === t.id)?.wx ?? null) : null, wxAt: t.wxf ? (t.wxAt ?? Date.now()) : null, wxf: t.wxf ?? null, at: Date.now() };
  const i = saved.list.findIndex((x) => x.id === trip.id);
  if (i >= 0) saved.list.splice(i, 1, trip); else { saved.list.push(trip); const k = "myskoda.plannedcount." + settings.vin; localStorage.setItem(k, String((Number(localStorage.getItem(k)) || 0) + 1)); }
  store(); return trip;
}
export function restoreTrip(t) { load(); if (!saved.list.some((x) => x.id === t.id)) saved.list.push(t); store(); }
export function deleteTrip(id) { load(); saved.list = saved.list.filter((t) => t.id !== id); store(); }

/** The plan for a saved trip, with today's battery and consumption. */
/** The road's average speed for a saved trip: from the route, or from the weather points (they carry the minutes). */
export const speedOf = (t) => { const m = t.mins || t.wx?.[t.wx.length - 1]?.min; return m > 0 && t.km > 0 ? t.km / (m / 60) : null; };
export function planFor(t) {
  return planTrip({ km: t.km, roundTrip: t.round, reservePct: Number(settings.reservePct) || 15, departAt: t.when ? new Date(t.when) : null, weather: t.wxf || 1, speed: speedOf(t) });
}
/** Fresh weather for saved trips in the coming week (at most every 3 hours each), so their plans and the bridge stay current. */
let refreshing = false;
export async function refreshTripWeather() {
  load(); if (refreshing) return false; refreshing = true;
  let changed = false;
  try {
    const now = Date.now();
    for (const t of saved.list) {
      if (!t.when || !t.wx?.length || Date.parse(t.when) < now || Date.parse(t.when) - now > 6.5 * 864e5 || now - (t.wxAt || 0) < 3 * 36e5) continue;
      const w = await weatherAlong(t.wx, Date.parse(t.when), consumption({ speed: speedOf(t) }).baseTemp).catch(() => null);
      if (w) { t.wxf = Math.round(w.factor * 1000) / 1000; t.wxAt = now; changed = true; }
    }
    if (changed) store();
  } finally { refreshing = false; }
  return changed;
}
/** One short status for a list: ready, charge to X %, or needs a stop. */
export function statusOf(p) {
  if (!p) return { text: "–", cls: "off" };
  if (p.tooFar) return { text: "Needs a stop", cls: "bad" };
  if (p.enough) return { text: "Ready", cls: "" };
  return { text: `Charge to ${p.target} %`, cls: "warn" };
}
/** The next dated trip within the coming day and a half, for the dashboard. */
export function soonTrip() {
  const { upcoming } = savedTrips(), now = Date.now();
  return upcoming.find((t) => Date.parse(t.when) > now && Date.parse(t.when) - now < 36 * 36e5) || null;
}
export const whenText = (iso) => {
  const d = new Date(iso), today = new Date(), tom = new Date(Date.now() + 864e5);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (same(d, today)) return `Today ${time}`;
  if (same(d, tom)) return `Tomorrow ${time}`;
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " " + time;
};

/** Saved trips set to "charge for it automatically": the limit goes up the evening before and back 3 hours after leaving. */
/** Saved trips in the next day and a half, for the bridge's morning-of note about the charging stop. */
export function tripNotes() {
  load();
  const now = Date.now();
  return saved.list.filter((t) => t.when && Date.parse(t.when) > now && Date.parse(t.when) - now < 36 * 36e5).slice(0, 5).map((t) => {
    const p = planFor(t);
    // without the weather: the bridge checks the forecast again that morning and adds it
    const sp = speedOf(t), dry = planTrip({ km: t.km, roundTrip: t.round, reservePct: Number(settings.reservePct) || 15, speed: sp });
    // the distance too, so the bridge can work it out again from the car's own range estimate (it follows how you've been driving)
    return { id: t.id, name: t.name, when: t.when, needPct: p ? (p.tooFar ? 101 : p.needPct) : null, drivePct: dry ? (100 * dry.needKwh) / dry.cap.kwh : null, reservePct: dry?.reservePct ?? null,
      km: dry?.dist ?? null, auto: !!t.auto, baseTemp: consumption({ speed: sp }).baseTemp, wx: t.wx || null, stop: t.stop ? { name: t.stop.name, km: t.stop.km } : null };
  }).filter((t) => t.needPct != null);
}
export function tripRules() {
  load();
  const out = [], now = Date.now();
  for (const t of saved.list) {
    if (!t.auto || !t.when) continue;
    const leave = Date.parse(t.when); if (leave < now) continue;
    const p = planFor(t); if (!p || p.tooFar && p.target < 100) continue;
    const eve = new Date(leave - 864e5); eve.setHours(20, 0, 0, 0);
    const up = Math.max(eve.getTime(), now + 2 * 60e3);
    if (up < leave) out.push({ id: `trip-${t.id}`, trip: t.id, at: new Date(up).toISOString(), limit: Math.min(100, p.target), label: `For ${t.name}` });
    if (t.back) out.push({ id: `trip-${t.id}-back`, at: new Date(leave + 3 * 36e5).toISOString(), limit: t.back, label: `Back to ${t.back} % after ${t.name}` });
  }
  return out;
}
