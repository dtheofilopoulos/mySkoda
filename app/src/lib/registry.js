// Greece's national charger registry (ΜΥΦΑΗ / electrokinisi.yme.gov.gr): every public charger with its operator,
// live status (every 10 minutes) and declared prices, as open OCPI 2.2 data. The bridge passes the two zip files
// through; this file unzips and reads them on the phone.
import { settings, bridgeUrl } from "./store.js";
import { distanceM } from "./format.js";

export const inGreece = (p) => p && p.lat > 34.5 && p.lat < 42 && p.lon > 19 && p.lon < 30;

// ---------------------------------------------------------------- zip (one JSON file inside)
async function unzipFirst(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  // end of central directory → the first entry's sizes and where its data starts
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip file");
  const cd = v.getUint32(eocd + 16, true);
  if (v.getUint32(cd, true) !== 0x02014b50) throw new Error("bad zip directory");
  const method = v.getUint16(cd + 10, true), csize = v.getUint32(cd + 20, true), lho = v.getUint32(cd + 42, true);
  const start = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
  const data = u8.subarray(start, start + csize);
  if (method === 0) return new TextDecoder().decode(data);
  if (method !== 8) throw new Error("unsupported zip compression");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

// ---------------------------------------------------------------- reading OCPI 2.2, whatever the wrapping
function walk(x, visit, depth = 0) {
  if (!x || typeof x !== "object" || depth > 6) return;
  if (Array.isArray(x)) { for (const y of x) walk(y, visit, depth + 1); return; }
  if (visit(x) === false) return;
  for (const k in x) if (x[k] && typeof x[k] === "object") walk(x[k], visit, depth + 1);
}
const POWER = { AC_1_PHASE: 1, AC_2_PHASE: 2, AC_2_PHASE_SPLIT: 2, AC_3_PHASE: 3 };
function connKw(c) {
  if (c.max_electric_power) return c.max_electric_power / 1000;
  const v = Number(c.max_voltage), a = Number(c.max_amperage); if (!v || !a) return null;
  return (v * a * (c.power_type === "DC" ? 1 : POWER[c.power_type] || 1)) / 1000;
}
/** Price per kWh incl. VAT where the tariff says so (OCPI prices exclude VAT; a "vat" field adds it). */
function energyPrice(t) {
  let best = null;
  for (const e of t?.elements || []) for (const pc of e.price_components || []) if (pc.type === "ENERGY" && pc.price != null) {
    const p = Number(pc.price) * (pc.vat != null ? 1 + Number(pc.vat) / 100 : 1);
    if (best == null || p < best) best = p;
  }
  return best;
}
function parseStatic(json) {
  const tariffs = {}, locs = [];
  walk(json, (o) => {
    if (Array.isArray(o.elements) && o.id != null && (o.currency || o.elements.some((e) => e.price_components))) { tariffs[o.id] = { price: energyPrice(o), currency: o.currency || "EUR", text: (o.tariff_alt_text || []).find((x) => x.language === "en")?.text || (o.tariff_alt_text || [])[0]?.text || null }; return false; }
    if (Array.isArray(o.evses) && o.coordinates) { locs.push(o); return false; }
  });
  return locs.map((l) => {
    const lat = Number(l.coordinates.latitude), lon = Number(l.coordinates.longitude);
    const evses = l.evses.filter((e) => e.status !== "REMOVED").map((e) => ({ uid: e.uid, id: e.evse_id || e.uid, status: e.status || "UNKNOWN",
      conns: (e.connectors || []).map((c) => ({ std: c.standard, dc: c.power_type === "DC", kw: connKw(c), price: (c.tariff_ids || []).map((id) => tariffs[id]?.price).find((x) => x != null) ?? null })) }));
    const conns = evses.flatMap((e) => e.conns), dc = conns.filter((c) => c.dc), ac = conns.filter((c) => !c.dc);
    const minP = (xs) => { const ps = xs.map((c) => c.price).filter((p) => p != null); return ps.length ? Math.min(...ps) : null; };
    return { id: `${l.party_id || ""}:${l.id}`, name: l.name || l.address || "Charging point", op: l.operator?.name || l.owner?.name || l.party_id || "", party: l.party_id || "",
      lat, lon, address: [l.address, l.city].filter(Boolean).join(", "), evses,
      maxKw: Math.max(0, ...conns.map((c) => c.kw || 0)) || null, fast: dc.length > 0, priceAc: minP(ac), priceDc: minP(dc),
      types: [...new Set(conns.map((c) => (c.std === "IEC_62196_T2_COMBO" ? "CCS" : c.std === "CHADEMO" ? "CHAdeMO" : /T2/.test(c.std || "") ? "Type 2" : null)).filter(Boolean))] };
  }).filter((s) => isFinite(s.lat) && isFinite(s.lon) && s.evses.length);
}
function parseDynamic(json) {
  const st = {};
  walk(json, (o) => {
    const uid = o.evse_uid || o.uid || o.evse_id;
    if (uid && typeof o.status === "string") { st[uid] = o.status; if (o.evse_id) st[o.evse_id] = o.status; }
  });
  return st;
}

// ---------------------------------------------------------------- loading, with the phone's cache
const mem = { stations: null, at: 0, status: {}, statusAt: 0 };
async function getZip(kind, maxAge) {
  const key = `gr-${kind}`, c = await caches.open("myskoda-gr").catch(() => null);
  const hit = c && (await c.match(key));
  if (hit && Date.now() - Number(hit.headers.get("X-Saved") || 0) < maxAge) return hit.arrayBuffer();
  try {
    const r = await fetch(`${bridgeUrl()}/api/gr/${kind}`, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error();
    const buf = await r.arrayBuffer();
    if (c) await c.put(key, new Response(buf, { headers: { "X-Saved": String(Date.now()) } }));
    return buf;
  } catch { if (hit) return hit.arrayBuffer(); throw new Error("Greece's charger registry isn't answering right now."); }
}
async function stations() {
  if (mem.stations && Date.now() - mem.at < 6 * 36e5) return mem.stations;
  mem.stations = parseStatic(JSON.parse(await unzipFirst(await getZip("static", 24 * 36e5))));
  mem.at = Date.now();
  return mem.stations;
}
async function liveStatus() {
  if (Date.now() - mem.statusAt < 5 * 60e3) return mem.status;
  try { mem.status = parseDynamic(JSON.parse(await unzipFirst(await getZip("dynamic", 9 * 60e3)))); mem.statusAt = Date.now(); } catch { /* keep the last */ }
  return mem.status;
}
/** Free and total charging points of a station, with live status where the registry has it. */
function freeOf(s, status) {
  let free = 0, known = 0, down = 0;
  for (const e of s.evses) { const x = status[e.uid] || status[e.id] || e.status; if (x && x !== "UNKNOWN") known++; if (x === "AVAILABLE") free++; if (x === "OUTOFORDER" || x === "INOPERATIVE") down++; }
  return { free, total: s.evses.length, known, down };
}
/** Live status of particular stations by id (for the charger memory). */
export async function statusOf(ids) {
  const [all, status] = await Promise.all([stations(), liveStatus()]);
  const want = new Set(ids);
  return all.filter((s) => want.has(s.id)).map((s) => ({ id: s.id, avail: freeOf(s, status) }));
}

// ---------------------------------------------------------------- your networks
export const NETWORKS = [
  { id: "ppc", label: "PPC blue (ΔΕΗ blue)", match: /ΔΕΗ|\bDEI\b|\bPPC\b|blue/i },
  { id: "eko", label: "EKO Charge&Go", match: /EKO|ΕΚΟ|Charge\s*&\s*Go|\bHEC\b|ELPE|ΕΛΠΕ/i },
  { id: "incharge", label: "InCharge", match: /in\s?charge|protergia|metlen|mytilineos|μυτιληναι/i },
];
export function networkOf(s) {
  const hay = `${s.op || s.operator || ""} ${s.party || ""} ${s.name || ""}`;
  return (NETWORKS.find((n) => n.match.test(hay)) || {}).id || null;
}
export const mine = (s) => (settings.networks || []).length ? (settings.networks || []).includes(networkOf(s)) : false;

/** Stations within maxOffM of a road (a route line), with live status: the whole registry is on the phone, so no lookups. */
export async function registryAlong(line, maxOffM = 4000) {
  const [all, status] = await Promise.all([stations(), liveStatus()]);
  // the road every ~2 km, to throw out the far-away stations quickly
  const pts = line.pts.filter((p, i) => i === 0 || i === line.pts.length - 1 || Math.floor(p.km / 2) !== Math.floor(line.pts[i - 1].km / 2));
  let s = 90, n = -90, w = 180, e = -180;
  for (const p of pts) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
  const pad = (maxOffM + 2500) / 90000;
  return all.filter((st) => st.lat > s - pad && st.lat < n + pad && st.lon > w - pad * 1.3 && st.lon < e + pad * 1.3 && pts.some((p) => distanceM(p, st) < maxOffM + 2500))
    .map((st) => ({ ...st, avail: freeOf(st, status), net: networkOf(st), mine: mine(st), registry: true }));
}

/** Stations near a point, nearest first, with live status. */
export async function registryNear(lat, lon, radiusM = 4000, onlyMine = false) {
  const [all, status] = await Promise.all([stations(), liveStatus()]);
  return all.filter((s) => Math.abs(s.lat - lat) < radiusM / 90000 && Math.abs(s.lon - lon) < radiusM / 70000)
    .map((s) => ({ ...s, m: distanceM({ lat, lon }, s), avail: freeOf(s, status), net: networkOf(s), mine: mine(s), registry: true }))
    .filter((s) => s.m <= radiusM && (!onlyMine || s.mine)).sort((a, b) => a.m - b.m).slice(0, 30);
}
