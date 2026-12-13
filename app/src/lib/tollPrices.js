// Greek motorway tolls for a car (category 2): where every toll station is (OpenStreetMap, through the free
// Overpass API, asked by the phone itself) and what it costs (the operators' 2026 prices and, where announced, 2027's, below).
// Prices change every 1 January: the new ones go in as n: (with NEXT_FROM) as soon as they're announced, so trips planned
// for January already use them; once the year has turned, move n: into f:/s: and AS_OF on.
export const AS_OF = "2026-01-01";
// Next year's prices, as far as the operators have announced them (n: in the list below): used for trips from this day on.
// Announced for 2027 by 13 December 2026: Attiki Odos, Nea Odos (Athens–Lamia and Ionia Odos), Kentriki Odos (E65 and
// Skarfeia–Raches), Olympia Odos, Moreas; Egnatia Odos stays as it is. Still to come: Aegean Motorway, the Rio–Antirrio bridge.
export const NEXT_FROM = "2027-01-01";
export const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
// Greece, as a box (a box is much quicker for Overpass than the country's outline)
const GREECE = "34.8,19.3,41.8,28.3";

// Every 1 January: the operators publish new prices (most rise with inflation). Prices for a car, in euro.
// f = main (frontal) station, s = side station on a slip road. drivEV: Nea Odos and Kentriki Odos give electric
// cars 20 % off with their DrivEV Green Fast Pass. box: [south, west, north, east] where a name is ambiguous.
export const OPERATORS = {
  nea: { name: "Nea Odos", drivEV: true },
  kentriki: { name: "Kentriki Odos", drivEV: true },
  aegean: { name: "Aegean Motorway" },
  olympia: { name: "Olympia Odos" },
  moreas: { name: "Moreas" },
  egnatia: { name: "Egnatia Odos", steady: true }, // no rise announced for 2027: next year's price is this year's
  aktio: { name: "Aktio–Preveza tunnel" },
  bridge: { name: "Rio–Antirrio bridge" },
  attiki: { name: "Attiki Odos" },
};
export const PRICES = [
  // Nea Odos, Athens–Lamia (A1)
  { op: "nea", stems: ["αφιδν", "afidn"], f: 3.90, n: { f: 4.10 } },
  { op: "nea", stems: ["καπανδριτ", "kapandrit"], s: 2.35, n: { s: 2.45 } },
  { op: "nea", stems: ["μαλακασ", "malakas"], s: 1.65, box: [38.1, 23.6, 38.4, 24.0], n: { s: 1.75 } },
  { op: "nea", stems: ["οινοφυτ", "oinofyt", "inofit"], s: 0.80, n: { s: 0.80 } },
  { op: "nea", stems: ["θηβ", "thiv", "theb"], f: 4.55, s: 1.80, n: { f: 4.80, s: 1.90 } },
  { op: "nea", stems: ["τραγαν", "tragan"], f: 4.55, s: 3.65, n: { f: 4.75, s: 3.80 } },
  // Nea Odos, Ionia Odos (Antirrio–Ioannina)
  { op: "nea", stems: ["κλοκοβ", "klokov"], f: 3.55, n: { f: 3.75 } },
  { op: "nea", stems: ["γαβρολιμν", "gavrolimn"], s: 2.50, n: { s: 2.65 } },
  { op: "nea", stems: ["μεσολογγ", "mesolong", "messolong"], s: 1.50, n: { s: 1.55 } },
  { op: "nea", stems: ["αγγελοκαστρ", "angelokastr", "aggelokastr"], f: 4.20, n: { f: 4.40 } },
  { op: "nea", stems: ["κουβαρ", "kouvar"], s: 1.95, n: { s: 2.05 } },
  { op: "nea", stems: ["μενιδ", "menid"], f: 3.55, box: [38.6, 20.6, 39.8, 21.7], n: { f: 3.75 } },
  { op: "nea", stems: ["αρτασ", "αρτησ", "arta"], s: 0.90, box: [38.9, 20.7, 39.4, 21.2], n: { s: 0.95 } },
  { op: "nea", stems: ["γοργομυλ", "gorgomyl"], s: 1.20, n: { s: 1.25 } },
  { op: "nea", stems: ["τεροβ", "terov"], f: 3.70, n: { f: 3.85 } },
  // Kentriki Odos (Skarfeia–Rachi and E65)
  { op: "kentriki", stems: ["αγιασ τριαδ", "αγια τριαδ", "agia triad", "agias triad"], f: 2.10, box: [38.6, 22.2, 39.2, 23.0], n: { f: 2.20 } },
  { op: "kentriki", stems: ["μαυρομαντηλ", "mavromantil"], f: 2.25, n: { f: 2.35 } },
  { op: "kentriki", stems: ["στυλιδ", "stylid", "stilid"], f: 2.25, s: 0.75, n: { f: 2.35, s: 0.80 } },
  { op: "kentriki", stems: ["μωλου", "μωλοσ", "molos"], s: 0.40, n: { s: 0.40 } },
  { op: "kentriki", stems: ["μπραλ", "θερμοπυλ", "bral", "thermopyl"], s: 0.70, n: { s: 0.75 } },
  { op: "kentriki", stems: ["αγιασ μαριν", "αγια μαριν", "agia marina"], s: 1.40, box: [38.7, 22.3, 39.0, 22.8], n: { s: 1.50 } },
  { op: "kentriki", stems: ["λιανοκλαδ", "lianoklad"], f: 2.05, n: { f: 2.15 } },
  { op: "kentriki", stems: ["σοφαδ", "sofad"], f: 3.70, n: { f: 3.90 } },
  { op: "kentriki", stems: ["αναβρ", "anavr"], s: 2.15, n: { s: 2.30 } },
  { op: "kentriki", stems: ["προαστι", "proasti"], s: 1.25, box: [39.2, 21.6, 39.7, 22.2], n: { s: 1.30 } },
  { op: "kentriki", stems: ["καλαμπακ", "kalambak", "kalampak"], s: 0.95, n: { s: 1.00 } },
  { op: "kentriki", stems: ["αγιοφυλλ", "agiofyll"], s: 1.55, n: { s: 1.65 } },
  { op: "kentriki", stems: ["οξυνει", "oxynei", "oxinia"], f: 4.50, n: { f: 4.70 } }, // the E65's northern section, open since July 2026
  { op: "kentriki", stems: ["τρικαλ", "trikal"], f: 3.25, s: 0.90, n: { f: 3.40, s: 0.95 } },
  // Aegean Motorway (Pelasgia–Kleidi)
  { op: "aegean", stems: ["πελασγ", "pelasg"], f: 4.10 },
  { op: "aegean", stems: ["μοσχοχωρ", "moschochor", "moschohor", "mosxoxor"], f: 4.70 },
  { op: "aegean", stems: ["μακρυχωρ", "makrychor", "makrihor", "makryhor"], f: 3.00, s: 1.30 },
  { op: "aegean", stems: ["λεπτοκαρυ", "leptokar"], f: 3.80, s: 2.10 },
  { op: "aegean", stems: ["κλειδ", "kleid", "klidi"], f: 2.60, box: [40.4, 22.4, 40.7, 22.7] },
  { op: "aegean", stems: ["γλυφ", "glyf", "glif"], s: 3.00, box: [38.8, 22.8, 39.1, 23.2] },
  { op: "aegean", stems: ["βελεστιν", "velestin"], s: 1.40 },
  { op: "aegean", stems: ["μοναστηρ", "monastir"], s: 2.20, box: [39.1, 22.2, 39.5, 22.7] },
  { op: "aegean", stems: ["κιλελερ", "kileler"], s: 2.80 },
  { op: "aegean", stems: ["γυρτων", "gyrton", "girton"], s: 0.80 },
  { op: "aegean", stems: ["ευαγγελισμ", "evangelism", "evaggelism"], s: 1.40, box: [39.7, 22.3, 40.0, 22.7] },
  { op: "aegean", stems: ["πυργετ", "pyrget"], s: 2.00 },
  { op: "aegean", stems: ["πλαταμων", "platamon"], s: 0.80 },
  // Olympia Odos (Elefsina–Patra–Pyrgos)
  { op: "olympia", stems: ["ελευσιν", "elefsin", "eleusin", "elefsis"], f: 2.50, n: { f: 2.60 } },
  { op: "olympia", stems: ["ισθμ", "isthm"], f: 2.10, n: { f: 2.20 } },
  { op: "olympia", stems: ["κιατ", "kiat"], f: 2.70, s: 1.00, n: { f: 2.80, s: 1.10 } },
  { op: "olympia", stems: ["ελαιων", "elaion", "eleon"], f: 3.80, box: [38.0, 21.8, 38.4, 22.4], n: { f: 4.00 } },
  { op: "olympia", stems: ["ριου", "ριο", "rio"], f: 2.70, word: true, notBridge: true, n: { f: 2.80 } },
  { op: "olympia", stems: ["πατρ", "patr"], f: 3.60, n: { f: 3.80 } },
  { op: "olympia", stems: ["πυργ", "pyrg", "pirg"], f: 2.10, box: [37.5, 21.2, 38.0, 21.7], n: { f: 2.30 } },
  { op: "olympia", stems: ["ζευγολατι", "zevgolat"], s: 0.90, n: { s: 0.90 } },
  { op: "olympia", stems: ["περαμ", "peram"], s: 1.70, box: [37.9, 23.2, 38.1, 23.5], n: { s: 1.80 } },
  { op: "olympia", stems: ["παχη", "pachi"], s: 1.10, n: { s: 1.10 } },
  { op: "olympia", stems: ["αγιων θεοδωρ", "αγιοι θεοδωρ", "αγ θεοδωρ", "agioi theodor", "agion theodor"], s: 0.60, n: { s: 0.60 } },
  { op: "olympia", stems: ["δερβεν", "derven"], s: 1.60, n: { s: 1.60 } },
  { op: "olympia", stems: ["ακρατ", "akrat"], s: 2.00, n: { s: 2.10 } },
  { op: "olympia", stems: ["καλαβρυτ", "kalavryt"], s: 2.80, n: { s: 3.00 } },
  { op: "olympia", stems: ["δρεπαν", "drepan"], s: 2.00, box: [38.2, 21.7, 38.4, 21.9], n: { s: 2.10 } },
  { op: "olympia", stems: ["αχαι", "achai", "axai"], s: 2.20, n: { s: 2.30 } },
  { op: "olympia", stems: ["αμαλιαδ", "amaliad"], s: 1.30, n: { s: 1.30 } },
  // Moreas (Corinth–Tripoli–Kalamata/Sparti)
  { op: "moreas", stems: ["σπαθοβουν", "spathovoun"], f: 2.95, n: { f: 3.10 } },
  { op: "moreas", stems: ["νεσταν", "nestan"], f: 2.80, n: { f: 2.95 } },
  { op: "moreas", stems: ["μαναρ", "manar"], f: 2.30, n: { f: 2.40 } },
  { op: "moreas", stems: ["βελιγοστ", "veligost"], f: 1.45, n: { f: 1.55 } },
  { op: "moreas", stems: ["καλαματ", "kalamat"], f: 2.25, n: { f: 2.35 } },
  { op: "moreas", stems: ["πετριν", "petrin"], f: 3.45, n: { f: 3.60 } },
  { op: "moreas", stems: ["παραδεισ", "paradis"], s: 0.90, n: { s: 0.95 } },
  { op: "moreas", stems: ["αρφαρ", "arfar"], s: 0.90, n: { s: 0.90 } },
  { op: "moreas", stems: ["θουρι", "thouri"], s: 0.55, n: { s: 0.60 } },
  // Egnatia Odos (Igoumenitsa–Kipoi; all its main stations add up to 30.45)
  { op: "egnatia", stems: ["τυρια", "tyria", "tiria"], f: 3.35, box: [39.2, 20.2, 39.7, 20.8] },
  { op: "egnatia", stems: ["παμβωτ", "pamvot"], f: 1.95 },
  { op: "egnatia", stems: ["μαλακασι", "malakasi"], f: 2.35, box: [39.6, 21.0, 39.9, 21.5] },
  { op: "egnatia", stems: ["παναγι", "panagi"], s: 1.75, box: [39.9, 21.0, 40.3, 21.6] },
  { op: "egnatia", stems: ["σιατιστ", "siatist"], f: 2.40, s: 1.20 },
  { op: "egnatia", stems: ["καλαμια", "kalamia"], s: 0.60, box: [40.2, 21.4, 40.6, 22.0] },
  { op: "egnatia", stems: ["πολυμυλ", "polymyl", "polimil"], f: 2.35 },
  { op: "egnatia", stems: ["μαλγαρ", "malgar"], f: 1.15 },
  { op: "egnatia", stems: ["θεσσαλονικ", "thessalonik"], f: 0.65, box: [40.5, 22.7, 40.8, 23.2] },
  { op: "egnatia", stems: ["λαγκαδ", "lagkad", "langad"], s: 0.35 },
  { op: "egnatia", stems: ["αναληψ", "analips", "analipsi"], f: 2.90 },
  { op: "egnatia", stems: ["προφητ", "profit"], s: 1.40, box: [40.5, 23.0, 40.8, 23.5] },
  { op: "egnatia", stems: ["βαγιοχωρ", "vagiochor", "vayiochor"], s: 0.95 },
  { op: "egnatia", stems: ["ασπροβαλτ", "asprovalt"], f: 1.40, s: 0.45 },
  { op: "egnatia", stems: ["γαληψ", "ορφαν", "galips", "orfan"], s: 0.45 },
  { op: "egnatia", stems: ["μουσθεν", "mousthen"], f: 2.65, s: 1.20 },
  { op: "egnatia", stems: ["ελευθερουπολ", "elefther"], s: 0.85 },
  { op: "egnatia", stems: ["αγιου ανδρεα", "αγ ανδρεα", "agios andreas", "agiou andrea"], s: 0.55, box: [40.8, 24.2, 41.1, 24.6] },
  { op: "egnatia", stems: ["ασπρα χωματα", "ασπρων χωματων", "aspra chomata"], s: 0.50 },
  { op: "egnatia", stems: ["καβαλ", "kaval"], f: 2.30 },
  { op: "egnatia", stems: ["βαφεικ", "vafeik"], s: 0.45 },
  { op: "egnatia", stems: ["ιασμ", "iasm"], f: 2.25, s: 0.75 },
  { op: "egnatia", stems: ["κομοτην", "φυλακα", "komotin"], s: 0.55 },
  { op: "egnatia", stems: ["μεστη", "mesti"], f: 2.75, s: 1.25 },
  { op: "egnatia", stems: ["αρδανι", "ardani"], f: 2.00 },
  // Egnatia's branches to the borders
  { op: "egnatia", stems: ["ιεροπηγ", "ieropig"], f: 2.30 },
  { op: "egnatia", stems: ["ευζων", "evzon"], f: 2.95 },
  { op: "egnatia", stems: ["στρυμονικ", "strymonik", "strimonik"], f: 2.35 },
  { op: "egnatia", stems: ["προμαχων", "promachon", "promahon"], f: 2.35 },
  // the undersea tunnel between Preveza and Aktio
  { op: "aktio", stems: ["ακτιο", "ακτιου", "aktio", "πρεβεζ"], f: 3.00, box: [38.85, 20.65, 39.05, 20.9] },
];
export const BRIDGE = { price: 15.90, green: 12.00 }; // Rio–Antirrio: car; with the bridge's Green e-pass for electric cars
export const ATTIKI = 2.55; // Attiki Odos: one charge for each time you get on it
export const ATTIKI_NEXT = 2.60;

/** Lower case, no accents, final sigma as sigma: so "Σταθμός Διοδίων Αφιδνών" and "afidnes" compare well. */
export const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ς/g, "σ").replace(/[^a-z0-9α-ω ]+/g, " ").replace(/\s+/g, " ").trim();
const inBox = (b, lat, lon) => !b || (lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3]);

/** What a toll booth from OpenStreetMap is: Attiki Odos, the bridge, a priced station, or unknown. */
export function classify(tags, lat, lon) {
  const n = norm([tags.name, tags["name:el"], tags["name:en"], tags.operator, tags["operator:en"]].filter(Boolean).join(" "));
  if (/αττικ|attik|attica tollway/.test(n)) return { kind: "attiki", key: "attiki", op: "attiki", price: ATTIKI, next: ATTIKI_NEXT };
  if (/γεφυρ|bridge|gefyra/.test(n) && /ριου|rio|αντιρρ|antirr/.test(n)) return { kind: "bridge", key: "bridge", op: "bridge", price: BRIDGE.price, green: BRIDGE.green };
  const side = /πλευρ|side|ramp|κλαδοσ εισοδ|εξοδ/.test(n);
  for (const p of PRICES) {
    if (!inBox(p.box, lat, lon)) continue;
    if (p.notBridge && /γεφυρ|bridge/.test(n)) continue;
    const hit = p.stems.some((s) => (p.word ? new RegExp(`(^| )${s}( |$)`).test(n) : n.includes(s)));
    if (!hit) continue;
    const price = side ? (p.s ?? p.f) : (p.f ?? p.s);
    // next year's price where it's announced (or the operator has said it stays): null means "not announced yet"
    const next = p.n ? (side ? (p.n.s ?? p.n.f) : (p.n.f ?? p.n.s)) ?? null : OPERATORS[p.op]?.steady ? price : null;
    return { kind: side && p.s != null ? "side" : "main", key: p.op + ":" + p.stems[0] + (side ? ":s" : ""), op: p.op, price, next, drivEV: !!OPERATORS[p.op]?.drivEV };
  }
  // a price written in the station's OpenStreetMap name ("Πλευρικά Μέστης 1€"): mappers' figure, used when the list has none
  const raw = [tags.name, tags["name:el"]].filter(Boolean).join(" ");
  const m = raw.match(/(\d+[.,]\d{1,2}|\d+)\s*€/);
  if (m) { const v = Number(m[1].replace(",", ".")); if (v > 0 && v < 20) return { kind: side ? "side" : "main", key: "osm:" + n.replace(/[\d€ ]+$/, "").slice(0, 40), op: null, price: v, fromName: true }; }
  // a booth with no usable name on the ramps around Athens: Attiki Odos is the only toll road there
  if (lat >= 37.93 && lat <= 38.12 && lon >= 23.62 && lon <= 23.98) return { kind: "attiki", key: "attiki", op: "attiki", price: ATTIKI, next: ATTIKI_NEXT };
  return { kind: "unknown", key: "?" + n.slice(0, 40), op: null, price: null };
}

/** Whether a toll booth from the box around Greece is in Greece, and a booth at all (not a Fast Pass shop). */
export function inGreece(lat, lon, tags) {
  const names = `${tags.name || ""} ${tags["name:en"] || ""}`;
  if (/gişe|[şğı]|[\u0400-\u04FF]/i.test(names)) return false; // Turkish or Cyrillic: Turkey, Bulgaria, North Macedonia
  if (tags["addr:country"] && tags["addr:country"] !== "GR") return false;
  if (lon > 26.65 || lat > 41.75 || (lon < 20.0 && lat > 39.6)) return false; // past Evros, north of the border, Albania
  if (lat > 39.9 && lat < 40.6 && lon > 26.0) return false; // the Dardanelles (Turkey), across from Lemnos
  if (/fast ?pass|e-?pass|εξυπηρετ/i.test(names)) return false;
  return true;
}

const metres = (a, b) => { const x = ((b.lon - a.lon) * Math.PI / 180) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), y = ((b.lat - a.lat) * Math.PI) / 180; return 6371000 * Math.hypot(x, y); };
/** A booth with no name of its own that stands in a priced station (another lane of the same plaza, within 150 m)
 *  is that station: it takes its price, so the road is matched whichever lane the map drew. */
export function adoptNeighbours(booths) {
  const priced = booths.filter((b) => b.price != null && !b.fromName);
  for (const b of booths) {
    if (b.price != null) continue;
    let best = null, bd = 150;
    for (const p of priced) { if (Math.abs(p.lat - b.lat) > 0.003) continue; const d = metres(b, p); if (d < bd) { bd = d; best = p; } }
    if (best) Object.assign(b, { kind: best.kind, key: best.key, op: best.op, price: best.price, next: best.next ?? null, green: best.green, drivEV: best.drivEV, name: b.name || best.name });
  }
  return booths;
}

// ---------------------------------------------------------------- which stations a road goes through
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
      // a stretch wholly north or south of the booth can't pass it (a long straight one that spans it can)
      if ((a.lat - b.lat > 0.02 && c.lat - b.lat > 0.02) || (b.lat - a.lat > 0.02 && b.lat - c.lat > 0.02)) continue;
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
  const once = out.filter((h, i) => h.kind !== "attiki" || !out.slice(0, i).some((o) => o.kind === "attiki" && h.km - o.km < 40));
  // a side station stands on a slip road: it's paid only where you get on or off, so only as the first or the last
  // station of the trip. In between, the road passes its ramp within metres, but a car going straight on doesn't pay it.
  return once.filter((h, i) => h.kind !== "side" || i === 0 || i === once.length - 1);
}
/** What a station costs a car on a day: next year's price from the day it starts, where it's been announced. */
export function priceOn(b, whenMs = Date.now(), nextFrom = NEXT_FROM) {
  if (b.price == null) return null;
  return b.next != null && whenMs >= Date.parse(nextFrom + "T00:00:00+02:00") ? b.next : b.price;
}

/** Every toll booth in Greece, with what it costs: [{lat, lon, name, kind, key, op, price}]. Tries the other servers
 *  when one is busy or answers with something that isn't the list; says what each one answered when none works. */
export async function tollBooths(fetcher = fetch) {
  const q = `[out:json][timeout:50];nwr["barrier"="toll_booth"](${GREECE});out center tags;`;
  // outside a browser (the weekly GitHub workflow), say who's asking: Overpass turns away anonymous scripts
  const who = typeof window === "undefined" ? { "User-Agent": "mySkoda toll list (https://github.com/dtheofilopoulos/mySkoda)" } : {};
  const why = [];
  for (const url of OVERPASS) {
    try {
      const r = await fetcher(url, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...who }, signal: AbortSignal.timeout(90000) });
      const text = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200)}`);
      let j; try { j = JSON.parse(text); } catch { throw new Error(`not JSON: ${text.replace(/\s+/g, " ").slice(0, 300)}`); }
      if (j.remark && !j.elements?.length) throw new Error(`Overpass: ${j.remark}`);
      const booths = [];
      for (const e of j.elements || []) {
        const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
        if (lat == null || lon == null) continue;
        // the box around Greece also takes in bits of Turkey, Bulgaria and North Macedonia: not ours to price
        if (!inGreece(lat, lon, e.tags || {})) continue;
        const c = classify(e.tags || {}, lat, lon);
        booths.push({ lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, name: e.tags?.["name:el"] || e.tags?.name || e.tags?.["name:en"] || "", ...c });
      }
      adoptNeighbours(booths);
      if (booths.length) return { asOf: AS_OF, nextFrom: NEXT_FROM, operators: OPERATORS, booths };
      throw new Error("no toll stations in the answer");
    } catch (e) { why.push(`${new URL(url).host}: ${e.message}`); }
  }
  throw new Error("No Overpass server gave the toll list.\n" + why.join("\n"));
}
