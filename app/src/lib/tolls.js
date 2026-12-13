// What a trip costs in motorway tolls (Greece): the toll stations the road goes through (OpenStreetMap places,
// the operators' prices for a car), with the discounts of the passes the user has.
import { reactive } from "vue";
import { settings, safeJson } from "./store.js";
import { tollBooths, boothsOnRoute, priceOn, NEXT_FROM } from "./tollPrices.js";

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
      T.table = { asOf: j.asOf, nextFrom: j.nextFrom, operators: j.operators, at: Date.now(), booths: j.booths.map(({ lat, lon, name, kind, key, op, price, next, green, drivEV, fromName }) => ({ lat, lon, name, kind, key, op, price, next, green, drivEV, fromName })) };
      try { localStorage.setItem(KEY, JSON.stringify(T.table)); } catch { /* full: keep it for this session */ }
    } catch (e) { if (!T.table) throw e; }
    return T.table;
  })().finally(() => { loading = null; });
  return loading;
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
/** What a car pays at a station with the user's passes, on the day of the trip (next year's prices from 1 January,
 *  where the operator has announced them). */
export function boothPrice(b, whenMs = Date.now()) {
  const nextFrom = T.table?.nextFrom || NEXT_FROM, base = priceOn(b, whenMs, nextFrom);
  if (base == null) return null;
  const mine = myPasses(), nextYear = whenMs >= Date.parse(nextFrom + "T00:00:00+02:00");
  // the bridge's Green e-pass and DrivEV Green are this year's offers: next year only once they're announced again
  if (b.kind === "bridge") return settings.rioGreen && mine.includes("bridge") && !nextYear ? b.green ?? base : base;
  if (b.drivEV && settings.drivEV && !nextYear && (mine.includes("nea") || mine.includes("kentriki"))) return Math.round(base * 0.8 * 100) / 100;
  return base;
}

/** Tolls for one way of a road on a day: { total, n, unknown, list, ops, asOf, year, pending }.
 *  pending: operators on the road that haven't announced that year's prices yet (this year's are used for them). */
export function tollsFor(line, whenMs = Date.now()) {
  const t = T.table; if (!t?.booths || !line) return null;
  const nextFrom = t.nextFrom || NEXT_FROM, nextYear = whenMs >= Date.parse(nextFrom + "T00:00:00+02:00");
  const list = boothsOnRoute(line, t.booths).map((b) => ({ ...b, base: priceOn(b, whenMs, nextFrom), pay: boothPrice(b, whenMs) }));
  const priced = list.filter((b) => b.pay != null);
  const total = Math.round(priced.reduce((a, b) => a + b.pay, 0) * 100) / 100;
  const ops = [...new Set(priced.map((b) => t.operators?.[b.op]?.name).filter(Boolean))];
  const pending = nextYear ? [...new Set(priced.filter((b) => b.next == null).map((b) => t.operators?.[b.op]?.name).filter(Boolean))] : [];
  return { total, n: priced.length, unknown: list.length - priced.length, list, ops, asOf: t.asOf, year: nextYear ? nextFrom.slice(0, 4) : (t.asOf || "").slice(0, 4), pending };
}

/** "€9.10 (4 stations: Nea Odos, Aegean Motorway)" */
export function tollText(r, cur = "€", round = false) {
  if (!r) return "";
  if (!r.n && !r.unknown) return "No tolls on this road";
  const sum = (round ? 2 : 1) * r.total, m = `${cur}${sum.toFixed(2)}`;
  const what = `${r.n} station${r.n === 1 ? "" : "s"}${round ? " each way" : ""}${r.ops.length ? ": " + r.ops.join(", ") : ""}`;
  return `${m} (${what})${r.unknown ? ` + ${r.unknown} with no price here` : ""}`;
}
