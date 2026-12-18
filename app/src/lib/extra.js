// Features built on data the app already has: battery health, tariffs, trip planning, weather,
// nearby chargers, parking note, calendar, reports helpers and backup. Nothing here uses Škoda requests
// unless it says so.
import { offRoute, isPit, isServiceArea, PIT_M } from "./roadside.js";
import { reactive } from "vue";
import { inGreece, registryAlong, mine } from "./registry.js";
import { S, settings, save, safeJson, dec, chargeSessions, batteryKwh, price, act, toast } from "./store.js";
import { distanceM } from "./format.js";

// ------------------------------------------------------------------ sharing files (CSV, calendar, backup)
/** Share sheet on the phone where possible (works in the installed app), else a download. */
export async function shareFile(name, text, type) {
  const file = new File([text], name, { type });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e?.name === "AbortError") return; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------ time-of-use tariff
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Share of a charge (start, minutes) that fell inside the cheaper hours. */
function cheapShare(startIso, mins) {
  const a = hm(settings.nightStart), b = hm(settings.nightEnd);
  if (a == null || b == null || !mins) return 0;
  const start = new Date(startIso); let inside = 0;
  for (let i = 0; i < mins; i += 5) {
    const t = new Date(start.getTime() + i * 60000), m = t.getHours() * 60 + t.getMinutes();
    if (a < b ? m >= a && m < b : m >= a || m < b) inside += Math.min(5, mins - i);
  }
  return inside / mins;
}
/** Cost of one session: DC at the DC price; AC split between day and night price. */
export function sessionCost(x) {
  if (!x?.kwh) return null;
  if (x.type === "DC") { const p = price("DC"); return p ? x.kwh * p : null; }
  const day = price("AC"), night = dec(settings.nightPrice) > 0 ? dec(settings.nightPrice) : null;
  if (!day && !night) return null;
  if (!night) return x.kwh * day;
  const f = cheapShare(x.start, x.minutes);
  return x.kwh * (f * night + (1 - f) * (day ?? night));
}
export const hasNightTariff = () => dec(settings.nightPrice) > 0 && hm(settings.nightStart) != null && hm(settings.nightEnd) != null;

// ------------------------------------------------------------------ battery health
/**
 * Usable capacity estimates: Škoda's charging history gives kWh per session; the app's own log knows
 * the charge level at the start and end. Matched sessions with a big enough jump give kWh per 100 %.
 */
export function capacityEstimates(historySessions) {
  const mine = chargeSessions().filter((s) => s.soc0 != null && s.socEnd != null && s.socEnd - s.soc0 >= 20);
  const out = [];
  for (const s of mine) {
    const h = (historySessions || []).find((x) => Math.abs(Date.parse(x.start) - s.start) < 45 * 60000 && x.kwh > 0);
    if (!h) continue;
    const kwh = (h.kwh * 100) / (s.socEnd - s.soc0);
    if (kwh > 20 && kwh < 150) out.push({ t: s.start, kwh, from: s.soc0, to: s.socEnd, type: h.type });
  }
  // Škoda's newer history has the battery % at both ends of each session: no need to have watched it
  for (const h of historySessions || []) {
    const d = (h.socEnd ?? 0) - (h.socStart ?? 0), t = Date.parse(h.start);
    // kWh comes rounded ("~ 17 kWh"), so only bigger charges give a fair estimate
    if (h.socStart == null || h.socEnd == null || d < 30 || !(h.kwh >= 15) || out.some((e) => Math.abs(e.t - t) < 45 * 60000)) continue;
    const kwh = (h.kwh * 100) / d;
    if (kwh > 20 && kwh < 150) out.push({ t, kwh, from: h.socStart, to: h.socEnd, type: h.type });
  }
  // the app keeps its own history of estimates, so it survives Škoda's 12-month window
  const key = "myskoda.cap." + settings.vin, kept = safeJson(localStorage.getItem(key)).list || [];
  for (const e of out) if (!kept.some((k) => Math.abs(k.t - e.t) < 60000)) kept.push(e);
  kept.sort((a, b) => a.t - b.t);
  try { localStorage.setItem(key, JSON.stringify({ list: kept.slice(-200) })); } catch {}
  return kept;
}
/** Health in %: recent estimates against the battery's rated usable capacity. */
export function batteryHealth(list) {
  const cap = batteryKwh(); if (!cap || !list.length) return null;
  const recent = list.slice(-5).map((e) => e.kwh).sort((a, b) => a - b);
  const median = recent[Math.floor(recent.length / 2)];
  return { kwh: median, pct: Math.min(100, (100 * median) / cap.kwh), rated: cap.kwh, n: list.length };
}

// ------------------------------------------------------------------ trip charge planner
/** kWh per 100 km to plan with: this week's figure from Škoda, else a typical Elroq value. */
/** Your driving model from Insights (set when it's worked out), so trip plans use what the car really uses. */
export const M = { o: null };
const meanTemp = (o, days) => { const t = days.map((d) => o?.temps?.[d.date]).filter((x) => x != null); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null; };
/** kWh/100 km for a trip: at its speed when your own trips show it (motorway vs town), else this week's average.
 *  baseTemp is the temperature that figure comes from, so the forecast only adds what's colder than usual. */
export function consumption({ speed } = {}) {
  const o = M.o, w = S.week && !S.week.failed ? S.week.avgElectric : null;
  const recent = (o?.days || []).filter((d) => d.km > 0 && Date.parse(d.date) > Date.now() - 8 * 864e5);
  const b = speed > 0 ? o?.speed?.buckets?.find((x) => speed >= x.lo && speed < x.hi && x.km >= 30 && x.cons > 5) : null;
  if (b) return { v: b.cons, est: false, src: "speed", speed, baseTemp: meanTemp(o, (o.days || []).filter((d) => d.km > 0)) };
  return w > 5 && w < 50 ? { v: w, est: false, src: "week", baseTemp: meanTemp(o, recent) } : { v: 18, est: true, src: "default", baseTemp: null };
}
/** Your own consumption-against-temperature curve, once there are enough days to trust it (Insights works it out). */
export const ownModel = () => (M.o?.temp?.model && (M.o.temp.pts?.length || 0) >= 15 ? M.o.temp.model : null);
export function planTrip({ km, roundTrip, reservePct = 15, departAt, weather = 1, speed = null }) {
  const cap = batteryKwh(), soc = S.data?.charging?.socPct, base = consumption({ speed });
  if (!cap || soc == null || !(km > 0)) return null;
  // weather on the way (cold, rain, headwind) makes each km cost more
  const cons = { ...base, v: base.v * (weather || 1) };
  const dist = km * (roundTrip ? 2 : 1);
  const needKwh = (dist * cons.v) / 100, drivePct = (100 * needKwh) / cap.kwh, needPct = Math.ceil(drivePct + reservePct);
  const target = Math.min(100, Math.max(50, Math.ceil(needPct / 10) * 10));
  const enough = soc >= needPct;
  const kw = typicalAcKw();
  const chargeKwh = Math.max(0, ((Math.min(100, needPct) - soc) * cap.kwh) / 100);
  const hours = kw ? chargeKwh / kw : null;
  const startBy = departAt && hours ? new Date(departAt.getTime() - hours * 3600e3 * 1.1) : null;
  // range you can use from a full battery down to the spare (the planner suggests charging to the target first)
  const usable = (pct) => ((Math.max(0, pct - reservePct) / 100) * cap.kwh * 100) / cons.v;
  const rangeNow = usable(Math.max(soc, Math.min(100, target)));
  return { drivePct: Math.round(drivePct), reservePct, weather: weather || 1, dist, needKwh, needPct, target, enough, soc, kw, hours, startBy, cons, cap, tooFar: needPct > 100, rangeNow, needStop: km > usable(100) * 0.98 || needPct > 100 && km > rangeNow };
}
/** The car's usual AC charging power from the app's own log (11 kW if unknown). */
function typicalAcKw() {
  const kws = chargeSessions().filter((s) => (s.type || "AC") !== "DC").flatMap((s) => s.samples.map((x) => x.kw)).filter((k) => k > 1 && k < 23);
  if (!kws.length) return 11;
  kws.sort((a, b) => a - b);
  return kws[Math.floor(kws.length / 2)];
}

// ------------------------------------------------------------------ "full charge for the next trip"
const tripKey = () => "myskoda.tripmode." + settings.vin;
export const tripMode = reactive({ v: safeJson(localStorage.getItem(tripKey())) });
/** Raise the charge limit for a trip (100 %, or what a saved trip needs), and put it back after leaving. */
export async function startTripMode(until, limit = 100, name = "the next trip") {
  const prev = S.data?.charging?.targetPct;
  if (!prev || prev >= limit) { toast(`The charge limit is already ${prev ?? limit} %.`); return; }
  if (!(await act("charge_limit", { limit }, `${limit} % for ${name}`))) return;
  tripMode.v = { revertTo: prev, until: until.getTime(), vin: settings.vin, limit };
  localStorage.setItem(tripKey(), JSON.stringify(tripMode.v));
}
export function cancelTripMode(revert = true) {
  const t = tripMode.v; tripMode.v = {}; localStorage.removeItem(tripKey());
  if (revert && t?.revertTo) act("charge_limit", { limit: t.revertTo }, `Charge limit back to ${t.revertTo} %`);
}
/** Called after each refresh: once the departure has passed, put the limit back. */
export function checkTripMode() {
  const t = tripMode.v;
  if (!t?.until || Date.now() < t.until) return;
  if (S.data?.charging?.state === "CHARGING") return; // wait until this charge is over
  cancelTripMode(true);
}
/** The next departure: the earliest enabled departure timer, else tomorrow at 07:30. */
export function nextDeparture() {
  const ts = (S.plans?.departure?.timers || []).filter((t) => t.enabled && t.time);
  const now = new Date(); let best = null;
  const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  for (const t of ts) {
    const [h, m] = t.time.split(":").map(Number);
    for (let i = 0; i < 8; i++) {
      const d = new Date(now); d.setDate(now.getDate() + i); d.setHours(h, m, 0, 0);
      if (d <= now) continue;
      const okDay = t.type === "ONE_OFF" ? (!t.oneOffDay || DAYS[d.getDay()] === t.oneOffDay) : (t.days || []).includes(DAYS[d.getDay()]);
      if (okDay) { if (!best || d < best.at) best = { at: d, timer: t }; break; }
    }
  }
  if (best) return best;
  const d = new Date(now); d.setDate(now.getDate() + 1); d.setHours(7, 30, 0, 0);
  return { at: d, timer: null, assumed: true };
}

// ------------------------------------------------------------------ weather at the car (Open-Meteo, no key)
const wx = reactive({ data: null, at: 0, pos: null });
export async function weather() {
  const p = S.data?.position; if (!p?.lat) return null;
  const fresh = Date.now() - wx.at < 30 * 60000 && wx.pos && distanceM(wx.pos, p) < 5000;
  if (fresh) return wx.data;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=temperature_2m,precipitation_probability,weather_code&forecast_days=3&timezone=auto`, { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    wx.data = j.hourly ? j.hourly : null; wx.at = Date.now(); wx.pos = { lat: p.lat, lon: p.lon };
  } catch { /* offline: no suggestion */ }
  return wx.data;
}
/** Temperature (and a hint) at a given time, from the hourly forecast. */
export function forecastAt(h, when) {
  if (!h?.time) return null;
  const target = when.getTime(); let best = -1, diff = Infinity;
  h.time.forEach((t, i) => { const d = Math.abs(Date.parse(t) - target); if (d < diff) { diff = d; best = i; } });
  if (best < 0 || diff > 2 * 3600e3) return null;
  const c = h.temperature_2m[best], code = h.weather_code?.[best] ?? 0, rain = h.precipitation_probability?.[best] ?? 0;
  const advice = c <= 5 ? "warm" : c >= 26 ? "cool" : null;
  const sky = code >= 71 && code <= 77 ? "snow" : code >= 51 && code <= 67 || code >= 80 ? "rain" : code >= 45 && code <= 48 ? "fog" : code >= 2 ? "cloud" : "clear";
  return { c, rain, sky, advice, frost: c <= 2 };
}

// ------------------------------------------------------------------ chargers nearby (OpenStreetMap via Overpass, no key)
export async function chargersNear(lat, lon, radius = 4000) {
  const q = `[out:json][timeout:20];(node["amenity"="charging_station"](around:${radius},${lat},${lon});way["amenity"="charging_station"](around:${radius},${lat},${lon}););out center tags 60;`;
  const r = await fetch("https://overpass-api.de/api/interpreter", { signal: AbortSignal.timeout(20000), method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  if (!r.ok) throw new Error("The charger map didn't answer. Try again in a minute.");
  const j = await r.json();
  return (j.elements || []).map((e) => {
    const t = e.tags || {}, la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon;
    const kws = Object.entries(t).filter(([k]) => /^socket:.*:output$/.test(k) || k === "charging_station:output").map(([, v]) => parseFloat(String(v).replace(",", "."))).filter((v) => v > 0);
    const types = [t["socket:type2_combo"] ? "CCS" : null, t["socket:type2"] || t["socket:type2_cable"] ? "Type 2" : null, t["socket:chademo"] ? "CHAdeMO" : null].filter(Boolean);
    const maxKw = kws.length ? Math.max(...kws) : null;
    return { id: e.id, lat: la, lon: lo, name: t.name || t.operator || t.network || "Charging point", operator: t.operator || t.network || "",
      types, maxKw, fast: maxKw ? maxKw >= 40 : types.includes("CCS"), m: distanceM({ lat, lon }, { lat: la, lon: lo }), fee: t.fee, access: t.access };
  }).filter((c) => c.lat != null && c.access !== "private").sort((a, b) => a.m - b.m).slice(0, 25);
}

/** The road from the car to a place (OSRM), as points with the km from the start. */
export async function routeLine(from, to, exclude = "") {
  // with the speed of every stretch (OSRM's "annotations"), so a plan knows the motorway from the mountain road
  // OSRM's demo server first, then the OpenStreetMap Germany one (the same router, free too) when it's busy or down
  const path = `/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson&annotations=speed${exclude ? "&exclude=" + exclude : ""}`;
  let j = null, err = null;
  for (const base of ["https://router.project-osrm.org", "https://routing.openstreetmap.de/routed-car"]) {
    try { const r = await fetch(base + path, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(`Route server ${r.status}`); j = await r.json(); if (j.routes?.[0]) break; }
    catch (e) { err = e; j = null; }
  }
  if (!j) throw err || new Error("No road route found.");
  const r = j.routes?.[0]; if (!r) throw new Error("No road route found.");
  const coords = r.geometry?.coordinates || [], sp = r.legs?.length === 1 ? r.legs[0].annotation?.speed : null;
  const speeds = Array.isArray(sp) && sp.length === coords.length - 1 ? sp : null;
  const pts = []; let km = 0, prev = null;
  coords.forEach(([lon, lat], i) => {
    const p = { lat, lon }; if (prev) km += distanceM(prev, p) / 1000;
    pts.push(speeds && i > 0 && speeds[i - 1] > 0 ? { ...p, km, v: speeds[i - 1] * 3.6 } : { ...p, km }); prev = p;
  });
  const scale = km ? r.distance / 1000 / km : 1; for (const p of pts) p.km *= scale;
  return { pts, km: r.distance / 1000, minutes: r.duration / 60 };
}
/** Every fast charger (50 kW and up) along the road, with how far along it is, how far off it, which side, and whether
 *  it's a motorway service area. Pit stops only: just the ones on your side and right at the road. In Greece from the
 *  national registry (already on the phone), elsewhere one OpenStreetMap lookup along the whole road. */
export async function chargersAlong(line, pitOnly = false) {
  const maxOff = pitOnly ? PIT_M : 4000;
  const greek = line.pts.filter((_, i) => i % 50 === 0).filter((p) => inGreece(p)).length * 2 >= Math.ceil(line.pts.length / 50);
  let raw = greek ? await registryAlong(line, maxOff).catch(() => []) : [];
  if (!raw.length) raw = await chargersAlongOsm(line, maxOff);
  const out = [];
  for (const c of raw) {
    if (!c.fast || (c.maxKw && c.maxKw < 50)) continue;
    const o = offRoute(line, c), pit = isPit(o);
    if (pitOnly ? !pit : o.d > 4000) continue;
    out.push({ ...c, mine: c.registry ? c.mine : mine(c), routeKm: o.km, offM: o.d, pit, across: !pit && o.d < PIT_M, sea: isServiceArea(c) });
  }
  return out.sort((a, b) => a.routeKm - b.routeKm);
}
// one Overpass "around" along the road itself (a point every ~3 km)
async function chargersAlongOsm(line, radius) {
  const pts = line.pts.filter((p, i) => i === 0 || Math.floor(p.km / 3) !== Math.floor(line.pts[i - 1].km / 3));
  const poly = pts.map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(",");
  const q = `[out:json][timeout:50];(node["amenity"="charging_station"](around:${radius + 1500},${poly});way["amenity"="charging_station"](around:${radius + 1500},${poly}););out center tags;`;
  const r = await fetch("https://overpass-api.de/api/interpreter", { signal: AbortSignal.timeout(60000), method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  if (!r.ok) throw new Error("The charger map didn't answer. Try again in a minute.");
  const j = await r.json();
  return (j.elements || []).map((e) => {
    const t = e.tags || {}, la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon;
    const kws = Object.entries(t).filter(([k]) => /^socket:.*:output$/.test(k) || k === "charging_station:output").map(([, v]) => parseFloat(String(v).replace(",", "."))).filter((v) => v > 0);
    const types = [t["socket:type2_combo"] ? "CCS" : null, t["socket:type2"] || t["socket:type2_cable"] ? "Type 2" : null, t["socket:chademo"] ? "CHAdeMO" : null].filter(Boolean);
    const maxKw = kws.length ? Math.max(...kws) : null;
    return { id: e.id, lat: la, lon: lo, name: t.name || t.operator || t.network || "Charging point", operator: t.operator || t.network || "", address: [t["addr:street"], t["addr:city"]].filter(Boolean).join(", "),
      types, maxKw, fast: maxKw ? maxKw >= 40 : types.includes("CCS"), access: t.access };
  }).filter((c) => c.lat != null && c.access !== "private");
}
/** Directions in the maps app you chose (Settings), with a charging stop on the way when there is one. */
export function mapsUrl(to, via = null, mode = "driving", app = settings.mapsApp || "apple", avoid = "") {
  const stops = (Array.isArray(via) ? via : via ? [via] : []).filter((v) => v?.lat != null);
  if (app === "google") {
    // Google Maps URLs: stops as "waypoints" (the app takes up to nine), "avoid" for tolls, highways or ferries
    const u = new URL("https://www.google.com/maps/dir/");
    u.searchParams.set("api", "1"); u.searchParams.set("destination", `${to.lat},${to.lon}`);
    if (stops.length) u.searchParams.set("waypoints", stops.slice(0, 9).map((v) => `${v.lat},${v.lon}`).join("|"));
    u.searchParams.set("travelmode", mode);
    if (avoid) u.searchParams.set("avoid", avoid);
    return u.href;
  }
  // Apple's unified Maps URLs (iOS 18.4 and later): one "waypoint" for each stop, "avoid" for tolls or highways
  const u = new URL("https://maps.apple.com/directions");
  u.searchParams.set("destination", `${to.lat},${to.lon}`);
  for (const v of stops) u.searchParams.append("waypoint", `${v.lat},${v.lon}`);
  u.searchParams.set("mode", mode);
  if (avoid) u.searchParams.set("avoid", avoid);
  return u.href;
}
export const mapsName = () => ((settings.mapsApp || "apple") === "google" ? "Google Maps" : "Apple Maps");

// ------------------------------------------------------------------ parking note (this phone only)
const noteKey = () => "myskoda.park." + settings.vin;
export const parking = reactive({ v: safeJson(localStorage.getItem(noteKey())) });
export function saveParking(note) {
  const p = S.data?.position;
  parking.v = { ...note, at: Date.now(), lat: p?.lat ?? null, lon: p?.lon ?? null };
  try { localStorage.setItem(noteKey(), JSON.stringify(parking.v)); } catch { toast("Not enough space on this phone for the photo. Try without it.", "bad"); }
}
export function clearParking() { parking.v = {}; localStorage.removeItem(noteKey()); }
/** The note belongs to where the car is now; once the car has moved, it's from an earlier spot. */
export function parkingCurrent() {
  const n = parking.v, p = S.data?.position;
  if (!n?.at) return null;
  if (n.lat != null && p?.lat != null && distanceM(n, p) > 150) return { ...n, old: true };
  return n;
}
/** Shrinks a photo to about 900 px so it fits in the phone's storage for this app. */
export function shrinkPhoto(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 900 / Math.max(img.width, img.height));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => no(new Error("That photo couldn't be read."));
    img.src = url;
  });
}

// ------------------------------------------------------------------ service date in the calendar (.ics)
export function serviceIcs(days, km, partner) {
  const due = new Date(Date.now() + days * 864e5);
  const d = (x) => x.toISOString().slice(0, 10).replace(/-/g, "");
  const end = new Date(due.getTime() + 864e5);
  const esc = (s) => String(s || "").replace(/[,;\\]/g, (c) => "\\" + c);
  const desc = [`Inspection due${km != null ? ` (or in ${km} km)` : ""}.`, partner?.name ? `Service partner: ${partner.name}` : "", partner?.phone ? `Phone: ${partner.phone}` : ""].filter(Boolean).join("\\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//mySkoda//EN", "BEGIN:VEVENT",
    `UID:myskoda-service-${settings.vin}-${d(due)}@mySkoda`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d(due)}`, `DTEND;VALUE=DATE:${d(end)}`, `SUMMARY:${esc("Car service due")}`, `DESCRIPTION:${desc}`,
    "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY", `DESCRIPTION:${esc("Car service due in a week")}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}

// ------------------------------------------------------------------ trip logbook marks (business / private)
const markKey = () => "myskoda.tripmarks." + settings.vin;
export const marks = reactive({ v: safeJson(localStorage.getItem(markKey())) });
const tripId = (x) => `${x.date || ""}|${x.start || ""}|${x.km ?? ""}`;
export function toggleMark(x) {
  const id = tripId(x), cur = marks.v[id] || "private";
  marks.v = { ...marks.v, [id]: cur === "private" ? "business" : "private" };
  try { localStorage.setItem(markKey(), JSON.stringify(marks.v)); } catch {}
}
export const markOf = (x) => marks.v[tripId(x)] || "private";

// ------------------------------------------------------------------ backup and restore (this phone's own data)
// caches and bookkeeping that belong to this phone at this moment, not to a backup (the same ones sync leaves out)
const VOLATILE = /^myskoda\.(last\.|syncmeta|syncat|achat\.|chg\.|countries|fuel|tolls\.|said|seenversion|setupLater|chmem|tripmonth\.|score\.|build|building|reloaded|rescued)/;
const SECRET = ["apiKey", "access", "refresh", "syncKey", "syncId", "faceId", "faceLock", "cmdKey", "spinVault", "shares", "calToken", "cars"];
export function backupJson() {
  const out = { app: "mySkoda", version: 1, at: new Date().toISOString(), data: {} };
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith("myskoda.") || VOLATILE.test(k)) continue;
    let v = localStorage.getItem(k);
    if (k === "myskoda.settings") { const s = safeJson(v); SECRET.forEach((x) => delete s[x]); v = JSON.stringify(s); }
    out.data[k] = v;
  }
  return JSON.stringify(out, null, 1);
}
export function restoreJson(text) {
  const b = safeJson(text);
  if (b.app !== "mySkoda" || !b.data) throw new Error("That isn't a mySkoda backup file.");
  let n = 0;
  for (const [k, v] of Object.entries(b.data)) {
    if (!k.startsWith("myskoda.") || VOLATILE.test(k) || typeof v !== "string") continue;
    if (k === "myskoda.settings") {
      // keep this phone's sign-in; take everything else from the backup
      const keep = {}; SECRET.forEach((x) => { if (settings[x]) keep[x] = settings[x]; });
      Object.assign(settings, safeJson(v), keep); save();
    } else localStorage.setItem(k, v);
    n++;
  }
  return n;
}
