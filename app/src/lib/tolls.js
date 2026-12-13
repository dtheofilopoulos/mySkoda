// What a trip costs in motorway tolls (Greece): the toll stations the road goes through (OpenStreetMap places,
// the operators' prices for a car), with the discounts of the passes the user has.
import { reactive } from "vue";
import { settings, safeJson } from "./store.js";
import { tollBooths } from "./tollPrices.js";

const KEY = "myskoda.tolls.v2";
const kept = safeJson(localStorage.getItem(KEY));
export const T = reactive({ table: Array.isArray(kept?.booths) && kept.booths.length ? kept : null });
let loading = null;

const usable = (j) => Array.isArray(j?.booths) && j.booths.length > 0;

/** The list of toll stations. First the copy that ships with the app (tolls.json, refreshed every week on GitHub),
 *  which is there at once; only if that's missing, OpenStreetMap from the phone (slow), kept for a week. */
export async function loadTolls() {
  if (T.table?.src === "file") return T.table;
  if (!loading) loading = (async () => {
    try {
      const r = await fetch("tolls.json", { signal: AbortSignal.timeout(15000) });
      const j = r.ok ? await r.json() : null;
      if (usable(j)) { T.table = { ...j, src: "file" }; return T.table; }
    } catch { /* not there: ask OpenStreetMap */ }
    try {
      if (T.table && Date.now() - (T.table.at || 0) < 7 * 864e5) return T.table;
      const j = await tollBooths();
      T.table = { asOf: j.asOf, operators: j.operators, at: Date.now(), booths: j.booths.map(({ lat, lon, name, kind, key, op, price, green, drivEV, fromName }) => ({ lat, lon, name, kind, key, op, price, green, drivEV, fromName })) };
      try { localStorage.setItem(KEY, JSON.stringify(T.table)); } catch { /* full: keep it for this session */ }
    } catch (e) { if (!T.table) throw e; }
    return T.table;
  })().finally(() => { loading = null; });
  return loading;
}

// metres from p to the segment a–b (flat-earth: fine for a few hundred metres)
function segDist(p, a, b) {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180), ky = 110540;
  const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky, bx = (b.lon - p.lon) * kx, by = (b.lat - p.lat) * ky;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return { d: Math.hypot(ax + t * dx, ay + t * dy), t };
}

/** The toll stations a road goes through, in order: [{name, op, price, km}]. One per station even when it has a booth per lane. */
export function boothsOnRoute(line, booths, nearM = 50) {
  const pts = line?.pts || []; if (pts.length < 2 || !booths?.length) return [];
  let s = 90, n = -90, w = 180, e = -180;
  for (const p of pts) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
  const hits = [];
  for (const b of booths) {
    if (b.lat < s - 0.01 || b.lat > n + 0.01 || b.lon < w - 0.01 || b.lon > e + 0.01) continue;
    let best = { d: Infinity, km: 0 };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], c = pts[i];
      if (Math.abs(a.lat - b.lat) > 0.02 && Math.abs(c.lat - b.lat) > 0.02) continue;
      const r = segDist(b, a, c);
      if (r.d < best.d) best = { d: r.d, km: a.km + r.t * (c.km - a.km) };
    }
    if (best.d <= nearM) hits.push({ ...b, km: best.km });
  }
  hits.sort((a, b) => a.km - b.km);
  const out = [];
  for (const h of hits) {
    const same = out.find((o) => o.key === h.key && Math.abs(o.km - h.km) < 3);
    if (!same) out.push(h);
  }
  // Attiki Odos charges once each time you get on it: one charge for each stretch on it
  return out.filter((h, i) => h.kind !== "attiki" || !out.slice(0, i).some((o) => o.kind === "attiki" && h.km - o.km < 40));
}

// the e-passes (transponders) of Greek motorways: any one opens the e-pass lanes everywhere,
// but a discount only comes with that motorway's own pass
export const PASSES = [
  { id: "attiki", name: "Attiki Odos e-PASS" },
  { id: "nea", name: "Nea Odos Fast Pass" },
  { id: "kentriki", name: "Kentriki Odos Fast Pass" },
  { id: "aegean", name: "Aegean Motorway eway" },
  { id: "olympia", name: "Olympia Odos O-PASS" },
  { id: "moreas", name: "Moreas e-pass" },
  { id: "egnatia", name: "Egnatia Odos pass" },
  { id: "bridge", name: "Rio–Antirrio bridge e-pass" },
];
/** The passes the user has (DrivEV Green and the bridge's Green e-pass, from before passes could be picked, count too). */
export function myPasses() {
  const p = Array.isArray(settings.tollPasses) ? settings.tollPasses.filter((x) => PASSES.some((q) => q.id === x)) : [];
  if (!Array.isArray(settings.tollPasses)) { if (settings.drivEV) p.push("nea"); if (settings.rioGreen) p.push("bridge"); }
  return p;
}
/** What a car pays at a station with the user's passes. */
export function boothPrice(b) {
  if (b.price == null) return null;
  const mine = myPasses();
  if (b.kind === "bridge") return settings.rioGreen && mine.includes("bridge") ? b.green ?? b.price : b.price;
  if (b.drivEV && settings.drivEV && (mine.includes("nea") || mine.includes("kentriki"))) return Math.round(b.price * 0.8 * 100) / 100;
  return b.price;
}

/** Tolls for one way of a road: { total, n, unknown, list, ops }. */
export function tollsFor(line) {
  const t = T.table; if (!t?.booths || !line) return null;
  const list = boothsOnRoute(line, t.booths).map((b) => ({ ...b, pay: boothPrice(b) }));
  const priced = list.filter((b) => b.pay != null);
  const total = Math.round(priced.reduce((a, b) => a + b.pay, 0) * 100) / 100;
  const ops = [...new Set(priced.map((b) => t.operators?.[b.op]?.name).filter(Boolean))];
  return { total, n: priced.length, unknown: list.length - priced.length, list, ops, asOf: t.asOf };
}

/** "€9.10 (4 stations: Nea Odos, Aegean Motorway)" */
export function tollText(r, cur = "€", round = false) {
  if (!r) return "";
  if (!r.n && !r.unknown) return "No tolls on this road";
  const sum = (round ? 2 : 1) * r.total, m = `${cur}${sum.toFixed(2)}`;
  const what = `${r.n} station${r.n === 1 ? "" : "s"}${round ? " each way" : ""}${r.ops.length ? ": " + r.ops.join(", ") : ""}`;
  return `${m} (${what})${r.unknown ? ` + ${r.unknown} with no price here` : ""}`;
}
