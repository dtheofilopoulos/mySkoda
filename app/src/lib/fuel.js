// The petrol or diesel price used for "versus a fuel car" figures: by default this week's price in the country
// where the car is (European Commission's Weekly Oil Bulletin, through your bridge), or your own price.
import { reactive } from "vue";
import { S, settings, safeJson, bridgeUrl } from "./store.js";

const dec = (v) => Number(String(v ?? "").replace(",", "."));
export const F = reactive({ table: safeJson(localStorage.getItem("myskoda.fuel")) || null, country: null });

const COUNTRY_NAMES = { AT: "Austria", BE: "Belgium", BG: "Bulgaria", HR: "Croatia", CY: "Cyprus", CZ: "Czechia", DK: "Denmark", EE: "Estonia", FI: "Finland",
  FR: "France", DE: "Germany", GR: "Greece", HU: "Hungary", IE: "Ireland", IT: "Italy", LV: "Latvia", LT: "Lithuania", LU: "Luxembourg", MT: "Malta",
  NL: "Netherlands", PL: "Poland", PT: "Portugal", RO: "Romania", SK: "Slovakia", SI: "Slovenia", ES: "Spain", SE: "Sweden" };
export const countryName = (c) => COUNTRY_NAMES[c] || c;
export const fuelType = () => (settings.fuelType === "diesel" ? "diesel" : "petrol");

/** Which country the car is in (looked up once per area and remembered). */
async function whereIsCar() {
  const p = S.data?.position; if (p?.lat == null) return null;
  const k = `${(Math.round(p.lat * 2) / 2).toFixed(1)},${(Math.round(p.lon * 2) / 2).toFixed(1)}`;
  const known = safeJson(localStorage.getItem("myskoda.countries")) || {};
  if (known[k]) return known[k];
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${p.lat}&lon=${p.lon}`, { signal: AbortSignal.timeout(20000), headers: { "Accept-Language": "en" } });
  const code = ((await r.json()).address?.country_code || "").toUpperCase() || null;
  if (code) { known[k] = code; try { localStorage.setItem("myskoda.countries", JSON.stringify(known)); } catch {} }
  return code;
}
/** Fetches this week's prices (at most twice a day) and works out the country. */
export async function loadFuel() {
  try { F.country = await whereIsCar(); } catch {}
  if (F.table && Date.now() - (F.table.at || 0) < 12 * 36e5) return;
  try {
    const r = await fetch(`${bridgeUrl()}/api/fuel`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return;
    F.table = { ...(await r.json()), at: Date.now() };
    localStorage.setItem("myskoda.fuel", JSON.stringify(F.table));
  } catch {}
}

/** { price, live, country, date } — live when this week's price for the car's country is known and wanted. */
export function fuelNow() {
  const own = dec(settings.petrolPrice), t = fuelType();
  if (settings.fuelAuto !== false && F.country && F.table?.prices?.[F.country]?.[t]) return { price: F.table.prices[F.country][t], live: true, country: F.country, date: F.table.date };
  return { price: own > 0 ? own : null, live: false, country: F.country, date: null };
}
export const fuelPrice = () => fuelNow().price;
/** "petrol" or "diesel", for sentences like "a petrol car". */
export const fuelWord = () => fuelType();
/** kg of CO₂ per litre burned: 2.31 for petrol, 2.68 for diesel. */
export const co2PerLitre = () => (fuelType() === "diesel" ? 2.68 : 2.31);
