// Greek motorway tolls for a car (category 2): where every toll station is (OpenStreetMap, through the free
// Overpass API, asked by the phone itself) and what it costs (the operators' 2026 prices, below).
// Prices change every 1 January: update PRICES and AS_OF then.
export const AS_OF = "2026-01-01";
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
  egnatia: { name: "Egnatia Odos" },
  bridge: { name: "Rio–Antirrio bridge" },
  attiki: { name: "Attiki Odos" },
};
export const PRICES = [
  // Nea Odos, Athens–Lamia (A1)
  { op: "nea", stems: ["αφιδν", "afidn"], f: 3.90 },
  { op: "nea", stems: ["καπανδριτ", "kapandrit"], s: 2.35 },
  { op: "nea", stems: ["μαλακασ", "malakas"], s: 1.65, box: [38.1, 23.6, 38.4, 24.0] },
  { op: "nea", stems: ["οινοφυτ", "oinofyt", "inofit"], s: 0.80 },
  { op: "nea", stems: ["θηβ", "thiv", "theb"], f: 4.55, s: 1.80 },
  { op: "nea", stems: ["τραγαν", "tragan"], f: 4.55, s: 3.65 },
  // Nea Odos, Ionia Odos (Antirrio–Ioannina)
  { op: "nea", stems: ["κλοκοβ", "klokov"], f: 3.55 },
  { op: "nea", stems: ["γαβρολιμν", "gavrolimn"], s: 2.50 },
  { op: "nea", stems: ["μεσολογγ", "mesolong", "messolong"], s: 1.50 },
  { op: "nea", stems: ["αγγελοκαστρ", "angelokastr", "aggelokastr"], f: 4.20 },
  { op: "nea", stems: ["κουβαρ", "kouvar"], s: 1.95 },
  { op: "nea", stems: ["μενιδ", "menid"], f: 3.55, box: [38.6, 20.6, 39.8, 21.7] },
  { op: "nea", stems: ["αρτασ", "αρτησ", "arta"], s: 0.90, box: [38.9, 20.7, 39.4, 21.2] },
  { op: "nea", stems: ["γοργομυλ", "gorgomyl"], s: 1.20 },
  { op: "nea", stems: ["τεροβ", "terov"], f: 3.70 },
  // Kentriki Odos (Skarfeia–Rachi and E65)
  { op: "kentriki", stems: ["αγιασ τριαδ", "αγια τριαδ", "agia triad", "agias triad"], f: 2.10, box: [38.6, 22.2, 39.2, 23.0] },
  { op: "kentriki", stems: ["μαυρομαντηλ", "mavromantil"], f: 2.25 },
  { op: "kentriki", stems: ["στυλιδ", "stylid", "stilid"], f: 2.25, s: 0.75 },
  { op: "kentriki", stems: ["μωλου", "μωλοσ", "molos"], s: 0.40 },
  { op: "kentriki", stems: ["μπραλ", "θερμοπυλ", "bral", "thermopyl"], s: 0.70 },
  { op: "kentriki", stems: ["αγιασ μαριν", "αγια μαριν", "agia marina"], s: 1.40, box: [38.7, 22.3, 39.0, 22.8] },
  { op: "kentriki", stems: ["λιανοκλαδ", "lianoklad"], f: 2.05 },
  { op: "kentriki", stems: ["σοφαδ", "sofad"], f: 3.70 },
  { op: "kentriki", stems: ["αναβρ", "anavr"], s: 2.15 },
  { op: "kentriki", stems: ["προαστι", "proasti"], s: 1.25, box: [39.2, 21.6, 39.7, 22.2] },
  { op: "kentriki", stems: ["καλαμπακ", "kalambak", "kalampak"], s: 0.95 },
  { op: "kentriki", stems: ["αγιοφυλλ", "agiofyll"], s: 1.55 },
  { op: "kentriki", stems: ["τρικαλ", "trikal"], f: 3.25, s: 0.90 },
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
  { op: "olympia", stems: ["ελευσιν", "elefsin", "eleusin", "elefsis"], f: 2.50 },
  { op: "olympia", stems: ["ισθμ", "isthm"], f: 2.10 },
  { op: "olympia", stems: ["κιατ", "kiat"], f: 2.70, s: 1.00 },
  { op: "olympia", stems: ["ελαιων", "elaion", "eleon"], f: 3.80, box: [38.0, 21.8, 38.4, 22.4] },
  { op: "olympia", stems: ["ριου", "ριο", "rio"], f: 2.70, word: true, notBridge: true },
  { op: "olympia", stems: ["πατρ", "patr"], f: 3.60 },
  { op: "olympia", stems: ["πυργ", "pyrg", "pirg"], f: 2.10, box: [37.5, 21.2, 38.0, 21.7] },
  { op: "olympia", stems: ["ζευγολατι", "zevgolat"], s: 0.90 },
  { op: "olympia", stems: ["περαμ", "peram"], s: 1.70, box: [37.9, 23.2, 38.1, 23.5] },
  { op: "olympia", stems: ["παχη", "pachi"], s: 1.10 },
  { op: "olympia", stems: ["αγιων θεοδωρ", "αγιοι θεοδωρ", "αγ θεοδωρ", "agioi theodor", "agion theodor"], s: 0.60 },
  { op: "olympia", stems: ["δερβεν", "derven"], s: 1.60 },
  { op: "olympia", stems: ["ακρατ", "akrat"], s: 2.00 },
  { op: "olympia", stems: ["καλαβρυτ", "kalavryt"], s: 2.80 },
  { op: "olympia", stems: ["δρεπαν", "drepan"], s: 2.00, box: [38.2, 21.7, 38.4, 21.9] },
  { op: "olympia", stems: ["αχαι", "achai", "axai"], s: 2.20 },
  { op: "olympia", stems: ["αμαλιαδ", "amaliad"], s: 1.30 },
  // Moreas (Corinth–Tripoli–Kalamata/Sparti)
  { op: "moreas", stems: ["σπαθοβουν", "spathovoun"], f: 2.95 },
  { op: "moreas", stems: ["νεσταν", "nestan"], f: 2.80 },
  { op: "moreas", stems: ["μαναρ", "manar"], f: 2.30 },
  { op: "moreas", stems: ["βελιγοστ", "veligost"], f: 1.45 },
  { op: "moreas", stems: ["καλαματ", "kalamat"], f: 2.25 },
  { op: "moreas", stems: ["πετριν", "petrin"], f: 3.45 },
  { op: "moreas", stems: ["παραδεισ", "paradis"], s: 0.90 },
  { op: "moreas", stems: ["αρφαρ", "arfar"], s: 0.90 },
  { op: "moreas", stems: ["θουρι", "thouri"], s: 0.55 },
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
];
export const BRIDGE = { price: 15.90, green: 12.00 }; // Rio–Antirrio: car; with the bridge's Green e-pass for electric cars
export const ATTIKI = 2.55; // Attiki Odos: one charge for each time you get on it

/** Lower case, no accents, final sigma as sigma: so "Σταθμός Διοδίων Αφιδνών" and "afidnes" compare well. */
export const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ς/g, "σ").replace(/[^a-z0-9α-ω ]+/g, " ").replace(/\s+/g, " ").trim();
const inBox = (b, lat, lon) => !b || (lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3]);

/** What a toll booth from OpenStreetMap is: Attiki Odos, the bridge, a priced station, or unknown. */
export function classify(tags, lat, lon) {
  const n = norm([tags.name, tags["name:el"], tags["name:en"], tags.operator, tags["operator:en"]].filter(Boolean).join(" "));
  if (/αττικ|attik|attica tollway/.test(n)) return { kind: "attiki", key: "attiki", op: "attiki", price: ATTIKI };
  if (/γεφυρ|bridge|gefyra/.test(n) && /ριου|rio|αντιρρ|antirr/.test(n)) return { kind: "bridge", key: "bridge", op: "bridge", price: BRIDGE.price, green: BRIDGE.green };
  const side = /πλευρ|side|ramp|κλαδοσ εισοδ|εξοδ/.test(n);
  for (const p of PRICES) {
    if (!inBox(p.box, lat, lon)) continue;
    if (p.notBridge && /γεφυρ|bridge/.test(n)) continue;
    const hit = p.stems.some((s) => (p.word ? new RegExp(`(^| )${s}( |$)`).test(n) : n.includes(s)));
    if (!hit) continue;
    const price = side ? (p.s ?? p.f) : (p.f ?? p.s);
    return { kind: side && p.s != null ? "side" : "main", key: p.op + ":" + p.stems[0] + (side ? ":s" : ""), op: p.op, price, drivEV: !!OPERATORS[p.op]?.drivEV };
  }
  // a price written in the station's OpenStreetMap name ("Πλευρικά Μέστης 1€"): mappers' figure, used when the list has none
  const raw = [tags.name, tags["name:el"]].filter(Boolean).join(" ");
  const m = raw.match(/(\d+[.,]\d{1,2}|\d+)\s*€/);
  if (m) { const v = Number(m[1].replace(",", ".")); if (v > 0 && v < 20) return { kind: side ? "side" : "main", key: "osm:" + n.replace(/[\d€ ]+$/, "").slice(0, 40), op: null, price: v, fromName: true }; }
  // a booth with no usable name on the ramps around Athens: Attiki Odos is the only toll road there
  if (lat >= 37.93 && lat <= 38.12 && lon >= 23.62 && lon <= 23.98) return { kind: "attiki", key: "attiki", op: "attiki", price: ATTIKI };
  return { kind: "unknown", key: "?" + n.slice(0, 40), op: null, price: null };
}

/** Whether a toll booth from the box around Greece is in Greece, and a booth at all (not a Fast Pass shop). */
export function inGreece(lat, lon, tags) {
  const names = `${tags.name || ""} ${tags["name:en"] || ""}`;
  if (/gişe|[şğı]|[\u0400-\u04FF]/i.test(names)) return false; // Turkish or Cyrillic: Turkey, Bulgaria, North Macedonia
  if (tags["addr:country"] && tags["addr:country"] !== "GR") return false;
  if (lon > 26.65 || lat > 41.75 || (lon < 20.0 && lat > 39.6)) return false; // past Evros, north of the border, Albania
  if (/fast ?pass|e-?pass|εξυπηρετ/i.test(names)) return false;
  return true;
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
      if (booths.length) return { asOf: AS_OF, operators: OPERATORS, booths };
      throw new Error("no toll stations in the answer");
    } catch (e) { why.push(`${new URL(url).host}: ${e.message}`); }
  }
  throw new Error("No Overpass server gave the toll list.\n" + why.join("\n"));
}
