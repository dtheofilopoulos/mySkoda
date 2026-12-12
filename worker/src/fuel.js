// Petrol and diesel prices for EU countries, from the European Commission's Weekly Oil Bulletin
// ("prices with taxes", published every week, free). The file is an Excel workbook: a zip of XML parts,
// read here without any library. Countries are found by name (or code), the columns by their headings.
export const WOB_URL = "https://energy.ec.europa.eu/document/download/264c2d0f-f161-4ea3-a777-78faae59bea0_en";

const COUNTRIES = {
  AT: ["austria", "österreich", "at"], BE: ["belgium", "belgique", "be"], BG: ["bulgaria", "bg"], HR: ["croatia", "hrvatska", "hr"],
  CY: ["cyprus", "cy"], CZ: ["czechia", "czech republic", "cz"], DK: ["denmark", "dk"], EE: ["estonia", "ee"], FI: ["finland", "fi"],
  FR: ["france", "fr"], DE: ["germany", "deutschland", "de"], GR: ["greece", "hellas", "el", "gr"], HU: ["hungary", "hu"], IE: ["ireland", "ie"],
  IT: ["italy", "italia", "it"], LV: ["latvia", "lv"], LT: ["lithuania", "lt"], LU: ["luxembourg", "lu"], MT: ["malta", "mt"],
  NL: ["netherlands", "nederland", "nl"], PL: ["poland", "pl"], PT: ["portugal", "pt"], RO: ["romania", "ro"], SK: ["slovakia", "sk"],
  SI: ["slovenia", "si"], ES: ["spain", "españa", "es"], SE: ["sweden", "se"],
};
const codeOf = (text) => {
  const t = String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!t || t.length > 40) return null;
  for (const [code, names] of Object.entries(COUNTRIES)) if (names.includes(t) || names.some((n) => n.length > 2 && t.startsWith(n))) return code;
  return null;
};

// ---- a small zip reader (stored and deflated entries)
async function unzip(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf instanceof ArrayBuffer ? buf : b.buffer);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip");
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true);
    const extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method, size, local };
    p += 46 + nameLen + extra + comment;
  }
  return async (name) => {
    const f = files[name]; if (!f) return null;
    const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true), raw = b.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(raw);
    const out = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")));
    return out.text();
  };
}
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, "&");
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** The first worksheet as rows of cells (text or numbers). */
export async function readSheet(buf) {
  const get = await unzip(buf);
  const ss = await get("xl/sharedStrings.xml");
  const strings = ss ? [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""))) : [];
  const wb = (await get("xl/workbook.xml")) || "", rels = (await get("xl/_rels/workbook.xml.rels")) || "";
  const rid = (wb.match(/<sheet [^>]*r:id="([^"]+)"/) || [])[1];
  const target = rid && (rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`)) || [])[1];
  const xml = (target && (await get("xl/" + target.replace(/^\/?xl\//, "")))) || (await get("xl/worksheets/sheet1.xml"));
  if (!xml) throw new Error("no worksheet");
  const rows = [];
  for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = (c[2].match(/t="(\w+)"/) || [])[1], body = c[3] || "";
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1], inline = (body.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      row[colIndex(c[1])] = type === "s" ? strings[Number(v)] : type === "inlineStr" ? unxml(inline || "") : type === "str" ? unxml(v || "") : v != null ? Number(v) : null;
    }
    rows.push(row);
  }
  return rows;
}

/** { GR: { petrol: 1.789, diesel: 1.632 }, … } per litre, plus the date of the prices when the sheet says it. */
export function pricesFrom(rows) {
  let hdr = -1, cPetrol = -1, cDiesel = -1;
  for (let i = 0; i < Math.min(rows.length, 40) && hdr < 0; i++) {
    const r = rows[i] || [];
    r.forEach((v, j) => {
      const t = String(v ?? "").toLowerCase();
      if (cPetrol < 0 && /euro.?super\s*95/.test(t)) cPetrol = j;
      if (cDiesel < 0 && /(gas.?oil auto|automotive gas.?oil|diesel)/.test(t)) cDiesel = j;
    });
    if (cPetrol >= 0 && cDiesel >= 0) hdr = i;
  }
  if (hdr < 0) throw new Error("columns not found");
  const toLitre = (v) => { const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/\s/g, "").replace(/,(\d{3})/g, "$1").replace(",", ".")); return n > 0 ? (n > 50 ? n / 1000 : n) : null; };
  const out = {};
  for (let i = hdr + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = r.slice(0, Math.max(1, Math.min(cPetrol, cDiesel))).map(codeOf).find(Boolean);
    if (!code || out[code]) continue;
    const petrol = toLitre(r[cPetrol]), diesel = toLitre(r[cDiesel]);
    if (petrol || diesel) out[code] = { petrol: petrol && +petrol.toFixed(3), diesel: diesel && +diesel.toFixed(3) };
  }
  // the date the prices are for, if the sheet states one ("Prices in force on 8/12/2026", or an Excel date)
  let date = null;
  for (const r of rows.slice(0, hdr + 1)) for (const v of r || []) {
    const m = String(v ?? "").match(/(\d{1,2})[./-](\d{1,2})[./-](20\d{2})/);
    if (m && !date) date = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (!date && typeof v === "number" && v > 40000 && v < 60000) date = new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  }
  if (!Object.keys(out).length) throw new Error("no countries found");
  return { prices: out, date };
}

/** Fetched at most every 12 hours; the last good copy is kept if the Commission's site is down. */
export async function fuelPrices(cache, fetcher = fetch) {
  const key = new Request("https://myskoda.cache/fuel-v1");
  const hit = cache && (await cache.match(key)), old = hit ? await hit.json() : null;
  if (old && Date.now() - old.fetched < 12 * 36e5) return old;
  try {
    const r = await fetcher(WOB_URL, { headers: { "User-Agent": "mySkoda bridge (personal use)" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const { prices, date } = pricesFrom(await readSheet(await r.arrayBuffer()));
    const j = { source: "European Commission, Weekly Oil Bulletin", date: date || (r.headers.get("last-modified") ? new Date(r.headers.get("last-modified")).toISOString().slice(0, 10) : null), prices, fetched: Date.now() };
    if (cache) await cache.put(key, new Response(JSON.stringify(j), { headers: { "Cache-Control": "max-age=604800" } }));
    return j;
  } catch (e) {
    if (old) return { ...old, stale: true };
    throw e;
  }
}
