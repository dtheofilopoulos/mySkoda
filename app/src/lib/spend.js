// What charging really cost, by where you charged. The bridge notes where the car is while it charges
// (when notifications are on); each session is matched to that place, then to Greece's charger registry
// for the network and its price per kWh. Home charging uses your home price; anything else your AC/DC price.
import { S, settings, safeJson } from "./store.js";
import { sessionCost } from "./extra.js";
import { inGreece, registryNear, NETWORKS } from "./registry.js";
import { distanceM } from "./format.js";

const key = () => "myskoda.charges." + settings.vin;
export const chargePlaces = () => safeJson(localStorage.getItem(key())).list || [];
/** Keeps the places the bridge saw, merged with earlier ones (the bridge keeps only the latest 80). */
export function saveChargePlaces(list) {
  if (!Array.isArray(list) || !list.length) return;
  const all = new Map(chargePlaces().map((c) => [c.from, c]));
  for (const c of list) if (c?.from && c.lat != null) all.set(c.from, { from: c.from, to: c.to, lat: c.lat, lon: c.lon });
  try { localStorage.setItem(key(), JSON.stringify({ list: [...all.values()].sort((a, b) => a.from - b.from).slice(-400) })); } catch {}
}

const home = () => (S.data?.profiles?.profiles || S.plans?.profiles?.profiles || []).find((p) => /home|σπίτι/i.test(p.name || "") && p.lat != null) || null;
const placeOf = (x, places) => {
  const t = Date.parse(x.start || ""); if (!t) return null;
  return places.find((c) => t >= c.from - 45 * 60e3 && t <= c.to + 45 * 60e3) || null;
};
const netLabel = (s) => NETWORKS.find((n) => n.id === s.net)?.label || s.op || s.name || "Public charger";
const near = new Map();
async function chargerAt(p) {
  const k = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;
  if (!near.has(k)) near.set(k, inGreece(p) ? registryNear(p.lat, p.lon, 150).then((l) => l[0] || null).catch(() => null) : Promise.resolve(null));
  return near.get(k);
}

/** Sessions grouped by where: [{ id, label, kwh, cost, n, perKwh, priced }] most money first, plus how many sessions had a place. */
export async function spendBy(sessions) {
  const places = chargePlaces(), h = home(), groups = new Map();
  let placed = 0;
  for (const x of sessions) {
    if (!x.kwh) continue;
    const p = placeOf(x, places);
    let g, cost = sessionCost(x), priced = false;
    if (p) placed++;
    if (p && h && distanceM(p, h) < 250) g = { id: "home", label: "Home" };
    else if (p) {
      const c = await chargerAt(p);
      if (c) {
        const pr = x.type === "DC" ? c.priceDc ?? c.priceAc : c.priceAc ?? c.priceDc;
        if (pr != null) { cost = x.kwh * pr; priced = true; }
        g = { id: c.net || c.op || c.id, label: netLabel(c) };
      } else g = { id: "public", label: "Other public chargers" };
    } else g = x.type === "DC" ? { id: "fast", label: "Fast charging, place unknown" } : { id: "unknown", label: "Place unknown" };
    const o = groups.get(g.id) || { ...g, kwh: 0, cost: 0, n: 0, priced: false, anyCost: false };
    o.kwh += x.kwh; o.n++; if (cost != null) { o.cost += cost; o.anyCost = true; } o.priced ||= priced;
    groups.set(g.id, o);
  }
  const list = [...groups.values()].map((o) => ({ ...o, cost: o.anyCost ? o.cost : null, perKwh: o.anyCost && o.kwh ? o.cost / o.kwh : null }))
    .sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.kwh - a.kwh);
  return { list, placed, total: sessions.filter((x) => x.kwh).length };
}
