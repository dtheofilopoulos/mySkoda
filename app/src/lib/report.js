// Printable reports (trip logbook, home charging statement), shown inside the app by ReportViewer.vue.
// One look for all of them: the car from the dashboard, its name, plate and VIN, the key figures, the table,
// and when it was made. The file you share is self-contained (the car picture is inside it).
import { reactive } from "vue";
import { S, settings, carName, carPlate } from "./store.js";
import { num } from "./format.js";

export const R = reactive({ html: "", title: "", file: "", pdf: null, pdfErr: false });
export function closeReport() { R.html = ""; R.pdf = null; }

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const asData = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(blob); });
let carPic = { key: "", data: null };
/** The dashboard's car picture, as data inside the report: Škoda's render, else the copy the app keeps. */
export async function carPicture() {
  const render = S.data?.vehicle?.render, key = `${settings.vin}|${render || ""}`;
  if (carPic.key === key && carPic.data) return carPic.data;
  for (const u of [render, `car-photo?vin=${encodeURIComponent(settings.vin || "")}`].filter(Boolean)) {
    try {
      const r = await fetch(u, { mode: "cors", signal: AbortSignal.timeout(8000) });
      if (r.ok && /^image\//.test(r.headers.get("content-type") || "image/")) { const d = await asData(await r.blob()); if (d) { carPic = { key, data: d }; return d; } }
    } catch {}
  }
  return render || null; // not readable here: link it (shows on screen and online)
}

const CSS = `
*{box-sizing:border-box}body{font:13px/1.4 -apple-system,system-ui,"Segoe UI",sans-serif;margin:28px;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.top{display:flex;align-items:center;gap:20px;padding:16px 20px;border-radius:16px;background:linear-gradient(135deg,#eef3ff,#f7f9fc);margin-bottom:18px}
.top img{width:190px;max-width:42%;height:auto;object-fit:contain}
.top .who{flex:1;min-width:0}.top h1{font-size:20px;margin:0 0 2px}.top .car{font-weight:600;margin:0}.top .meta{color:#555;margin:2px 0 0;font-size:12px}.meta span+span::before{content:" · "}.top .period{margin:6px 0 0;font-weight:600;color:#2f62e0}
.stats{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 18px}.stats div{flex:1;min-width:110px;padding:10px 12px;border:1px solid #e3e7ee;border-radius:12px}
.stats b{display:block;font-size:17px}.stats span{color:#666;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
p.note{color:#555;margin:0 0 6px}h2.sub{font-size:15px;margin:22px 0 8px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e3e7ee;padding:7px 8px;text-align:left;vertical-align:top}
th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#666;border-bottom:1px solid #bbb}.n{text-align:right;font-variant-numeric:tabular-nums}
tbody tr:nth-child(even) td{background:#fafbfd}tfoot td{font-weight:700;border-top:2px solid #111;border-bottom:0}
tr{break-inside:avoid}thead{display:table-header-group}
.sig{margin-top:48px;display:flex;gap:60px}.sig div{border-top:1px solid #999;padding-top:4px;width:200px;color:#666}
footer{margin-top:28px;color:#888;font-size:11px;display:flex;justify-content:space-between;gap:12px}
@page{size:A4 portrait;margin:14mm}
@media print{body{margin:0}}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}@media screen{html{background:#e9edf3}body{width:720px;margin:20px auto;padding:28px;background:#fff;border-radius:6px;box-shadow:0 2px 12px rgba(0,0,0,.08)}}`;

/**
 * Make and show a report.
 * { title, period, stats: [[label, value]], notes: [text], head: [[label, numeric?]], rows: [[cells]], foot: [cells], after (html), file }
 */
export async function openReport(r) {
  const pic = await carPicture();
  const plate = carPlate(), vin = settings.vin, odo = S.data?.odometer?.km;
  const model = [S.data?.vehicle?.title || S.data?.vehicle?.model, S.data?.vehicle?.modelYear].filter(Boolean).join(" ");
  const made = new Date().toLocaleString(undefined, { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const cell = (c, i, tag = "td") => `<${tag}${r.head[i]?.[1] ? ' class="n"' : ""}>${esc(c ?? "")}</${tag}>`;
  const html = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(r.title)}${r.period ? " · " + esc(r.period) : ""}</title><style>${CSS}</style>
<div class="top">${pic && /^(data:image\/|https:)/.test(pic) ? `<img src="${esc(pic)}" alt="">` : ""}<div class="who"><h1>${esc(r.title)}</h1>
<p class="car">${esc(carName())}${plate ? " · " + esc(plate) : ""}</p><p class="meta">${[model, vin ? "VIN " + vin : null, odo != null ? `Odometer ${num(odo)} km` : null].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("")}</p>${r.period ? `<p class="period">${esc(r.period)}</p>` : ""}</div></div>
${r.stats?.length ? `<div class="stats">${r.stats.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>` : ""}
${(r.notes || []).map((n) => `<p class="note">${esc(n)}</p>`).join("")}
<div class="wrap"><table><thead><tr>${r.head.map((h, i) => cell(h[0], i, "th")).join("")}</tr></thead><tbody>${r.rows.map((row) => `<tr>${row.map((c, i) => cell(c, i)).join("")}</tr>`).join("")}</tbody>
${r.foot ? `<tfoot><tr>${r.foot.map((c, i) => cell(c, i)).join("")}</tr></tfoot>` : ""}</table></div>
${(r.more || []).map((t) => `<h2 class="sub">${esc(t.title || "")}</h2><div class="wrap"><table><thead><tr>${t.head.map((h) => `<th${h[1] ? ' class="n"' : ""}>${esc(h[0])}</th>`).join("")}</tr></thead><tbody>${t.rows.map((row) => `<tr>${row.map((c, i) => `<td${t.head[i]?.[1] ? ' class="n"' : ""}>${esc(c ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>${t.foot ? `<tfoot><tr>${t.foot.map((c, i) => `<td${t.head[i]?.[1] ? ' class="n"' : ""}>${esc(c ?? "")}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`).join("")}
${r.after || ""}<footer><span>Made with mySkoda · ${esc(made)}</span><span>${esc(r.source || "")}</span></footer></html>`;
  R.html = html; R.title = r.title; R.file = r.file.replace(/\.html$/, ".pdf"); R.pdf = null; R.pdfErr = false;
  // the PDF is made straight away, so Share can hand it over the moment you tap (the phone only allows sharing right after a tap)
  const meta = { pic, car: `${carName()}${plate ? " · " + plate : ""}`, made,
    meta: [model, vin ? "VIN " + vin : null, odo != null ? `Odometer ${num(odo)} km` : null].filter(Boolean) };
  const mine = R.html;
  import("./pdf.js").then((m) => m.makePdf({ ...r, sig: /class="sig"/.test(r.after || "") }, meta))
    .then((b) => { if (R.html === mine) R.pdf = b; })
    .catch(() => { if (R.html === mine) R.pdfErr = true; });
}
