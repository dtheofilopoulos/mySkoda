// What a road really takes, beyond its length: the hills (up costs, down gives some back), how fast each stretch is
// driven (air drag grows with the square of speed), what's in the car, and a roof box or bikes. The weather and the
// climate are counted before this (routeWeather.js); this spreads the trip's energy along the road, so the charge
// you'd have at each charging stop is right even when the first half is a mountain and the second a plain.
// Pure, except elevationFor (one free Open-Meteo lookup), so it can be tested on its own.

const G = 9.81, UP = 0.88, REGEN = 0.68; // drive-train efficiency going up; share of the descent the car wins back
export const CAR_KG = 2200; // an Elroq 85 with a driver
// extra consumption for every kg on board, from rolling resistance (about 0.27 kWh/100 km per 100 kg)
const KWH_PER_KM_KG = 2.7e-5;
/** How consumption changes with speed, as a shape (rolling resistance plus air drag ∝ v²): kWh/100 km for a compact SUV. */
export const speedShape = (kmh) => { const v = Math.max(15, Math.min(150, kmh || 90)); return 6 + 9.7 * (v / 100) ** 2; };
/** What a roof box or bikes add, as a share of the consumption at that speed (hardly anything in town, 12 % at 110 km/h). */
export const roofShare = (kmh) => Math.max(0.02, Math.min(0.2, 0.12 * ((kmh || 90) / 110) ** 2));

/** Points along the road to ask the height of: at most `max`, evenly spaced, always the two ends. */
export function elevationPoints(line, max = 100) {
  const pts = line?.pts || []; if (pts.length < 2) return [];
  const n = Math.max(2, Math.min(max, Math.ceil(line.km / 2) + 1)), out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const k = (line.km * i) / (n - 1);
    while (j < pts.length - 1 && pts[j].km < k) j++;
    out.push({ lat: pts[j].lat, lon: pts[j].lon, km: pts[j].km });
  }
  return out;
}
const eleCache = new Map();
/** The height of the road along the way: [{ km, ele }] (Open-Meteo's elevation service: free, no key), or null. */
export async function elevationFor(line, fetcher = fetch) {
  const pts = elevationPoints(line); if (pts.length < 2) return null;
  const key = `${pts[0].lat.toFixed(3)},${pts[0].lon.toFixed(3)}>${pts[pts.length - 1].lat.toFixed(3)},${pts[pts.length - 1].lon.toFixed(3)}|${Math.round(line.km)}`;
  if (eleCache.has(key)) return eleCache.get(key);
  const qs = new URLSearchParams({ latitude: pts.map((p) => p.lat.toFixed(4)).join(","), longitude: pts.map((p) => p.lon.toFixed(4)).join(",") });
  const r = await fetcher("https://api.open-meteo.com/v1/elevation?" + qs, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  const e = (await r.json()).elevation;
  if (!Array.isArray(e) || e.length !== pts.length) return null;
  const out = pts.map((p, i) => ({ km: p.km, ele: Number(e[i]) || 0 }));
  eleCache.set(key, out);
  return out;
}

/** The hills of a profile for a car of this weight: metres climbed and dropped, and the net energy they cost
 *  along the way ([{ km, kwh }], cumulative; it goes down on a long descent). back: the same road driven the other way. */
export function hillEnergy(profile, massKg = CAR_KG, back = false) {
  const p = back ? [...(profile || [])].reverse() : profile || [];
  const at = [{ km: 0, kwh: 0 }]; let up = 0, down = 0, kwh = 0, km = 0;
  for (let i = 1; i < p.length; i++) {
    const dh = p[i].ele - p[i - 1].ele, j = massKg * G * Math.abs(dh) / 3.6e6; // kWh of height
    if (dh > 0) { up += dh; kwh += j / UP; } else { down -= dh; kwh -= j * REGEN; }
    km += Math.abs(p[i].km - p[i - 1].km);
    at.push({ km, kwh });
  }
  return { up: Math.round(up), down: Math.round(down), kwh, at };
}
const interp = (at, km) => {
  if (!at?.length) return 0;
  if (km <= at[0].km) return at[0].kwh;
  for (let i = 1; i < at.length; i++) if (km <= at[i].km) { const a = at[i - 1], b = at[i], t = b.km > a.km ? (km - a.km) / (b.km - a.km) : 1; return a.kwh + t * (b.kwh - a.kwh); }
  return at[at.length - 1].kwh;
};

/**
 * The energy a road takes, spread along it.
 *   line: { pts: [{ km, v? }], km, minutes }  (v: km/h on the stretch ending at that point, when the router gives it)
 *   o: { cons: kWh/100 km for this trip with the weather in it, profile: [{ km, ele }] | null, extraKg, roof, back }
 * Returns { total, base, hills, load, roofKwh, up, down, at(km): kWh used by that point, eff(km): the km of plain
 * driving at the trip's average that use as much, so eff(line.km) === line.km }.
 */
export function routeEnergy(line, o) {
  const pts = line?.pts || [], L = line?.km || 0, c0 = (o.cons || 18) / 100;
  if (pts.length < 2 || !(L > 0)) return { total: c0 * L, base: c0 * L, hills: 0, load: 0, roofKwh: 0, up: 0, down: 0, at: (km) => c0 * km, eff: (km) => km };
  const avg = line.minutes > 0 ? L / (line.minutes / 60) : 90;
  const seq = o.back ? [...pts].reverse().map((p, i, a) => ({ km: L - p.km, v: a[i - 1]?.v ?? p.v })) : pts;
  // the base consumption follows the speed of each stretch, without changing the trip's total
  let wsum = 0;
  for (let i = 1; i < seq.length; i++) wsum += (seq[i].km - seq[i - 1].km) * speedShape(seq[i].v ?? avg);
  const mean = wsum / L || speedShape(avg);
  const hill = o.profile ? hillEnergy(o.profile, CAR_KG + (o.extraKg || 0), !!o.back) : { up: 0, down: 0, kwh: 0, at: null };
  const cum = [{ km: 0, kwh: 0 }]; let base = 0, load = 0, roofKwh = 0;
  for (let i = 1; i < seq.length; i++) {
    const d = seq[i].km - seq[i - 1].km, v = seq[i].v ?? avg, b = d * c0 * (speedShape(v) / mean);
    base += b; load += d * (o.extraKg || 0) * KWH_PER_KM_KG; if (o.roof) roofKwh += b * roofShare(v);
    cum.push({ km: seq[i].km, kwh: base + load + roofKwh + interp(hill.at, seq[i].km) });
  }
  const total = cum[cum.length - 1].kwh;
  // never less than a third of the plain figure: a long descent doesn't refill the battery for free in this estimate
  const floor = (km) => (c0 * km) / 3;
  const at = (km) => Math.max(floor(km), interp(cum, Math.max(0, Math.min(L, km))));
  const tot = Math.max(floor(L), total);
  return { total: tot, base, hills: hill.kwh, load, roofKwh, up: hill.up, down: hill.down, at, eff: (km) => (tot > 0 ? (at(km) / tot) * L : km) };
}
