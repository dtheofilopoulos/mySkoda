// Weather along a route, at the time you'll pass each point (Open-Meteo, free, no key). It flags what changes
// a drive (snow, ice, heavy rain, storms, strong wind, fog) and how much more energy cold, rain and headwind
// take, so the trip plan can allow for it.
import { num } from "./format.js";

const R = Math.PI / 180;
const bearing = (a, b) => {
  const y = Math.sin((b.lon - a.lon) * R) * Math.cos(b.lat * R);
  const x = Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos((b.lon - a.lon) * R);
  return (Math.atan2(y, x) / R + 360) % 360;
};

/** Points about every 50 km (at most 8), each with the minutes after leaving and the direction of travel there. */
export function samplePoints(line) {
  if (!line?.pts?.length) return [];
  const n = Math.min(8, Math.max(2, Math.ceil(line.km / 50) + 1)), out = [];
  for (let i = 0; i < n; i++) {
    const k = (line.km * i) / (n - 1);
    const j = line.pts.findIndex((p) => p.km >= k), p = line.pts[Math.max(0, j)] || line.pts[line.pts.length - 1];
    const q = line.pts[Math.min(line.pts.length - 1, Math.max(1, j) + 3)], o = line.pts[Math.max(0, Math.max(1, j) - 1)];
    out.push({ lat: p.lat, lon: p.lon, km: Math.round(k), min: Math.round((line.minutes * k) / (line.km || 1)), dir: bearing(o, q) });
  }
  return out;
}

/** What the weather at one point and hour means for the drive. Shared with the bridge's morning note. */
export function hazardsOf(h) {
  const out = [], code = h.code ?? 0;
  if ((h.snow ?? 0) > 0.1 || [71, 73, 75, 77, 85, 86].includes(code)) out.push({ k: "snow", t: "Snow", bad: true });
  else if ([56, 57, 66, 67].includes(code) || (h.temp != null && h.temp <= 1 && (h.rain ?? 0) > 0.1)) out.push({ k: "ice", t: "Ice risk", bad: true });
  if ([95, 96, 99].includes(code)) out.push({ k: "storm", t: "Thunderstorm", bad: true });
  else if ((h.rain ?? 0) >= 4 || [65, 82].includes(code)) out.push({ k: "rain", t: "Heavy rain" });
  if ((h.gust ?? 0) >= 60) out.push({ k: "wind", t: `Strong wind, gusts ${Math.round(h.gust)} km/h`, bad: h.gust >= 80 });
  if ([45, 48].includes(code) || (h.vis != null && h.vis < 1000)) out.push({ k: "fog", t: "Fog" });
  return out;
}

/** How much more energy the drive takes in this weather (1 = none): cold, rain, and wind against you.
 *  baseTemp: the temperature your usual consumption was measured at, so the cold isn't counted twice
 *  (a winter average already has the cold in it; a colder day than usual still adds, a milder one takes off). */
export function weatherFactor(hours, baseTemp = null) {
  if (!hours.length) return 1;
  const avg = (f) => hours.reduce((a, h) => a + (f(h) || 0), 0) / hours.length;
  const temp = avg((h) => h.temp);
  const chill = (t) => Math.min(0.35, Math.max(0, 15 - t) * 0.013);
  const cold = Math.max(-0.15, chill(temp) - (baseTemp != null ? chill(baseTemp) : 0));
  const wet = avg((h) => ((h.rain ?? 0) > 0.5 ? 1 : 0)) * 0.06;
  // the part of the wind blowing straight at you, on average
  const head = avg((h) => (h.wind != null && h.wdir != null && h.dir != null ? h.wind * Math.cos(((h.wdir - h.dir) * Math.PI) / 180) : 0));
  const wind = Math.max(0, head - 10) * 0.005;
  return Math.max(0.85, 1 + Math.min(0.45, cold + wet + wind));
}

const near = (times, t) => times.reduce((best, x, i) => (Math.abs(Date.parse(x + "Z") - t) < Math.abs(Date.parse(times[best] + "Z") - t) ? i : best), 0);
/** Weather for each point at the time you'll be there. Null when the departure is beyond the forecast. */
export async function routeWeather(line, departMs, baseTemp = null) { return weatherAlong(samplePoints(line), departMs, baseTemp); }
/** The same for points already sampled (a saved trip keeps them). */
export async function weatherAlong(pts, departMs, baseTemp = null) {
  if (!pts?.length || departMs - Date.now() > 6.5 * 864e5) return null;
  return weatherAt(await forecastFor(pts), pts, departMs, baseTemp);
}
// the hourly forecast for a set of points, asked for once (a week of hours, so other departures need no new call)
const fc = new Map();
export async function forecastFor(pts) {
  const key = pts.map((p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join(";");
  const hit = fc.get(key); if (hit && Date.now() - hit.at < 30 * 60e3) return hit.data;
  const qs = new URLSearchParams({ latitude: pts.map((p) => p.lat.toFixed(3)).join(","), longitude: pts.map((p) => p.lon.toFixed(3)).join(","),
    hourly: "temperature_2m,rain,snowfall,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility", forecast_days: "7", timezone: "GMT" });
  const r = await fetch("https://api.open-meteo.com/v1/forecast?" + qs, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("No weather forecast right now.");
  let data = await r.json(); if (!Array.isArray(data)) data = [data];
  fc.set(key, { data, at: Date.now() });
  return data;
}
export function weatherAt(data, pts, departMs, baseTemp) {
  const hours = pts.map((p, i) => {
    const H = data[i]?.hourly; if (!H) return null;
    const at = departMs + p.min * 60e3, j = near(H.time, at);
    return { ...p, at, temp: H.temperature_2m[j], rain: H.rain[j], snow: H.snowfall[j], code: H.weather_code[j], wind: H.wind_speed_10m[j], wdir: H.wind_direction_10m[j], gust: H.wind_gusts_10m[j], vis: H.visibility?.[j] };
  }).filter(Boolean);
  const hazards = [];
  for (const h of hours) for (const z of hazardsOf(h)) {
    const same = hazards.find((x) => x.k === z.k);
    if (same) { same.to = h; continue; } // one line per kind of weather, from where it starts to where it ends
    hazards.push({ ...z, from: h, to: h });
  }
  const temps = hours.map((h) => h.temp).filter((t) => t != null);
  return { hours, hazards, factor: weatherFactor(hours, baseTemp), min: temps.length ? Math.min(...temps) : null, max: temps.length ? Math.max(...temps) : null };
}
/**
 * A better time to leave, if there is one: tries from 3 hours earlier to 4 hours later (never in the past, within the
 * forecast) and weighs bad weather on the way (snow, ice, storms count most) and the energy the weather costs.
 * Returns null, or { at, wx, gain: { hazards: [kinds avoided], energyPct } } when it's clearly better.
 */
export async function bestDeparture(pts, departMs, baseTemp = null) {
  if (!pts?.length || departMs - Date.now() > 6.3 * 864e5) return null;
  const data = await forecastFor(pts);
  const cost = (w) => w.hazards.reduce((a, z) => a + (z.bad ? 40 : 15), 0) + (w.factor - 1) * 100;
  const now = weatherAt(data, pts, departMs, baseTemp), base = cost(now);
  let best = null;
  for (let h = -3; h <= 4; h++) {
    if (!h) continue;
    const t = departMs + h * 36e5; if (t < Date.now() + 15 * 60e3) continue;
    const w = weatherAt(data, pts, t, baseTemp), c = cost(w);
    if (c < base - 10 && (!best || c < best.c - 2 || (Math.abs(c - best.c) <= 2 && Math.abs(h) < Math.abs(best.h)))) best = { h, c, at: t, wx: w };
  }
  if (!best) return null;
  const kinds = new Set(best.wx.hazards.map((z) => z.k));
  return { at: best.at, wx: best.wx, gain: { hazards: [...new Set(now.hazards.filter((z) => !kinds.has(z.k)).map((z) => z.t.split(",")[0]))], energyPct: Math.round((now.factor - best.wx.factor) * 100) } };
}

/** Town names for where the weather turns (OpenStreetMap, only for the few points that need one). */
const names = new Map(), known = new Map();
const nameKey = (p) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
/** A name already looked up for this point, or null (no new lookup). */
export const nameNow = (p) => known.get(nameKey(p)) || null;
export async function placeName(p) {
  const k = nameKey(p);
  if (!names.has(k)) names.set(k, fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${p.lat}&lon=${p.lon}`, { signal: AbortSignal.timeout(20000), headers: { "Accept-Language": "en" } })
    .then((r) => r.json()).then((j) => { const n = j.address?.town || j.address?.city || j.address?.village || j.address?.municipality || j.address?.county || null; if (n) known.set(k, n); return n; }).catch(() => null));
  return names.get(k);
}
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** "Snow from Lamia to Domokos, around 11:20–11:50" */
export async function hazardText(z) {
  const [a, b] = await Promise.all([placeName(z.from), z.to !== z.from ? placeName(z.to) : null]);
  const where = a && b && a !== b ? `from ${a} to ${b}` : a ? `near ${a}` : `about ${num(z.from.km)} km in`;
  const when = z.to !== z.from && Math.abs(z.to.at - z.from.at) > 10 * 60e3 ? `${clock(z.from.at)}–${clock(z.to.at)}` : clock(z.from.at);
  return `${z.t} ${where}, around ${when}`;
}
