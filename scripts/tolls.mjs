// Builds tolls.json: every toll station in Greece (OpenStreetMap) with its price for a car (app/src/lib/tollPrices.js),
// so the app has the list at once instead of asking OpenStreetMap from the phone. Run by .github/workflows/tolls.yml.
import { writeFileSync, readFileSync } from "node:fs";
import { tollBooths } from "../app/src/lib/tollPrices.js";

const j = await tollBooths();
const booths = j.booths
  .map(({ lat, lon, name, kind, key, op, price, green, drivEV }) => ({ lat, lon, name, kind, key, op, price, ...(green != null ? { green } : {}), ...(drivEV ? { drivEV } : {}) }))
  .sort((a, b) => a.lat - b.lat || a.lon - b.lon);
if (booths.length < 50) throw new Error(`Only ${booths.length} toll stations: not replacing the list`);
const out = JSON.stringify({ asOf: j.asOf, operators: j.operators, booths });
for (const f of ["app/public/tolls.json", "docs/tolls.json"]) {
  let old = ""; try { old = readFileSync(f, "utf8"); } catch { /* new */ }
  if (old !== out) writeFileSync(f, out);
}
const priced = booths.filter((b) => b.price != null).length;
console.log(`${booths.length} toll stations, ${priced} with a price`);
const unknown = [...new Set(booths.filter((b) => b.price == null && b.name).map((b) => b.name))].sort();
if (unknown.length) console.log("No price for:\n" + unknown.join("\n"));
