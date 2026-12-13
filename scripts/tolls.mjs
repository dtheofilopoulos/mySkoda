// Builds tolls.json: every toll station in Greece (OpenStreetMap) with its price for a car (app/src/lib/tollPrices.js),
// so the app has the list at once instead of asking OpenStreetMap from the phone. Run by .github/workflows/tolls.yml.
import { writeFileSync, readFileSync } from "node:fs";
import { tollBooths } from "../app/src/lib/tollPrices.js";

// the public Overpass servers get busy: up to three tries, a minute apart
let j;
for (let i = 1; ; i++) {
  try { j = await tollBooths(); break; } catch (e) {
    console.log(`Try ${i}: ${e.message}`);
    if (i === 3) throw e;
    await new Promise((r) => setTimeout(r, 60000));
  }
}
const booths = j.booths
  .map(({ lat, lon, name, kind, key, op, price, green, drivEV, fromName }) => ({ lat, lon, name, kind, key, op, price, ...(green != null ? { green } : {}), ...(drivEV ? { drivEV } : {}), ...(fromName ? { fromName } : {}) }))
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
