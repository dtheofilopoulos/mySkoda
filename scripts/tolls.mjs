// Builds tolls.json: every toll station in Greece (OpenStreetMap) with its price for a car (app/src/lib/tollPrices.js),
// so the app has the list at once instead of asking OpenStreetMap from the phone. Run by .github/workflows/tolls.yml.
import { writeFileSync, readFileSync } from "node:fs";
import { tollBooths, boothsOnRoute, priceOn } from "../app/src/lib/tollPrices.js";

// the public Overpass servers get busy: up to three tries, a minute apart
let j, kept = false;
for (let i = 1; ; i++) {
  try { j = await tollBooths(); break; } catch (e) {
    console.log(`Try ${i}: ${e.message}`);
    if (i === 3) {
      // OpenStreetMap's servers are busy: keep the list already shipped (the prices in it are worked out on the
      // phone from tollPrices.js anyway) and still check the roads, instead of failing the run
      try { j = JSON.parse(readFileSync("app/public/tolls.json", "utf8")); } catch { /* none */ }
      if (!Array.isArray(j?.booths) || j.booths.length < 50) throw e;
      kept = true; console.log(`::warning::OpenStreetMap's servers were busy: kept the current list of ${j.booths.length} stations`);
      break;
    }
    await new Promise((r) => setTimeout(r, 60000));
  }
}
const booths = j.booths
  .map(({ lat, lon, name, kind, key, op, price, next, green, drivEV, fromName }) => ({ lat, lon, name, kind, key, op, price, ...(next != null ? { next } : {}), ...(green != null ? { green } : {}), ...(drivEV ? { drivEV } : {}), ...(fromName ? { fromName } : {}) }))
  .sort((a, b) => a.lat - b.lat || a.lon - b.lon);
if (booths.length < 50) throw new Error(`Only ${booths.length} toll stations: not replacing the list`);
const out = JSON.stringify({ asOf: j.asOf, nextFrom: j.nextFrom, operators: j.operators, booths });
for (const f of kept ? [] : ["app/public/tolls.json", "docs/tolls.json"]) {
  let old = ""; try { old = readFileSync(f, "utf8"); } catch { /* new */ }
  if (old !== out) writeFileSync(f, out);
}
const priced = booths.filter((b) => b.price != null).length;
console.log(`${booths.length} toll stations, ${priced} with a price`);
const unknown = [...new Set(booths.filter((b) => b.price == null && b.name).map((b) => b.name))].sort();
if (unknown.length) console.log("No price for:\n" + unknown.join("\n"));

// A check on real roads (OSRM's route against the list just built): the published totals for a car are the yardstick.
// It only reports: a road closure or a mapping change shouldn't stop the list from being refreshed.
const ROADS = [
  { name: "Athens → Thessaloniki", from: [23.7275, 37.9838], to: [22.9444, 40.6401], expect: "≈36.70 (2026): Nea Odos, Kentriki, Aegean main stations, Malgara; Attiki Odos extra if the road uses it" },
  { name: "Athens → Patras", from: [23.7275, 37.9838], to: [21.7346, 38.2466], expect: "Elefsina to Rio: 13.80 (2026), less Rio if you leave before it" },
  { name: "Athens → Kalamata", from: [23.7275, 37.9838], to: [22.1142, 37.0389], expect: "Elefsina 2.50 + Isthmos 2.10 + Corinth–Kalamata 11.75 (2026)" },
  { name: "Antirrio → Ioannina", from: [21.7640, 38.3300], to: [20.8509, 39.6650], expect: "15.00 (2026)" },
  { name: "Igoumenitsa → Alexandroupoli", from: [20.2660, 39.5030], to: [25.8743, 40.8457], expect: "≈28–30 (2026): Egnatia's main stations, end to end" },
];
for (const r of ROADS) {
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${r.from.join(",")};${r.to.join(",")}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(60000), headers: { "User-Agent": "mySkoda toll list (https://github.com/dtheofilopoulos/mySkoda)" } });
    const route = (await res.json()).routes?.[0]; if (!route) throw new Error("no route");
    let km = 0, prev = null; const pts = [];
    for (const [lon, lat] of route.geometry.coordinates) { if (prev) { const x = ((lon - prev.lon) * Math.PI / 180) * Math.cos(((lat + prev.lat) / 2) * Math.PI / 180), y = ((lat - prev.lat) * Math.PI) / 180; km += 6371 * Math.hypot(x, y); } prev = { lat, lon }; pts.push({ lat, lon, km }); }
    const list = boothsOnRoute({ pts }, booths);
    const sum = (when) => list.reduce((a, b) => a + (priceOn(b, when, j.nextFrom) ?? 0), 0).toFixed(2);
    console.log(`\n${r.name}: ${Math.round(route.distance / 1000)} km, ${list.length} stations, this year ${sum(Date.parse(j.asOf))}, next ${sum(Date.parse(j.nextFrom) + 864e5)}  (expect: ${r.expect})`);
    console.log("  " + list.map((b) => `${b.name || b.key} ${b.price ?? "?"}`).join(" · "));
  } catch (e) { console.log(`\n${r.name}: check skipped (${e.message})`); }
}
