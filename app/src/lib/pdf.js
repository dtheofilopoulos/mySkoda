// Real PDF files for the reports (trip logbook, charging history, home charging statement).
// Loaded only when a report opens. Noto Sans (SIL Open Font License, public/fonts/OFL.txt) so Greek
// place names, "Škoda", €, ≈ and → all print properly.
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

const ACCENT = [47, 98, 224], INK = [17, 17, 17], MUTED = [102, 102, 102], LINE = [227, 231, 238], TINT = [238, 243, 255];
let fonts = null;
async function loadFonts() {
  if (fonts) return fonts;
  const b64 = async (u) => { const buf = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); };
  fonts = await Promise.all([b64("fonts/NotoSans-Regular.ttf"), b64("fonts/NotoSans-Bold.ttf")]);
  return fonts;
}
const imgSize = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = src; });

// Noto Sans has no arrows or ≈: write them so they still read right
const clean = (t) => String(t ?? "").replace(/₂/g, "2").replace(/\s*→\s*/g, " – ").replace(/≈\s*/g, "~").replace(/[✓✔]/g, "yes").replace(/[✕✗]/g, "no").replace(/[▲▼]/g, "");
const deep = (v) => (Array.isArray(v) ? v.map(deep) : typeof v === "string" ? clean(v) : v);
/** r: the report (see report.js); m: { pic, car, meta: [..], made } → a PDF Blob */
export async function makePdf(r0, m0) {
  const r = { ...r0, title: clean(r0.title), period: clean(r0.period), stats: deep(r0.stats), notes: deep(r0.notes), head: deep(r0.head), rows: deep(r0.rows), foot: deep(r0.foot), source: clean(r0.source) };
  const m = { ...m0, car: clean(m0.car), meta: deep(m0.meta) };
  const [reg, bold] = await loadFonts();
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: r.landscape ? "landscape" : "portrait" });
  doc.addFileToVFS("NotoSans-Regular.ttf", reg); doc.addFont("NotoSans-Regular.ttf", "Noto", "normal");
  doc.addFileToVFS("NotoSans-Bold.ttf", bold); doc.addFont("NotoSans-Bold.ttf", "Noto", "bold");
  doc.setFont("Noto", "normal");
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14;
  doc.setProperties({ title: `${r.title}${r.period ? " · " + r.period : ""}`, subject: m.car, creator: "mySkoda" });

  // header: the car, the title, the car's details
  let y = M, hh = 38;
  doc.setFillColor(...TINT); doc.roundedRect(M, y, W - 2 * M, hh, 4, 4, "F");
  let tx = M + 6;
  if (m.pic?.startsWith("data:image/")) {
    const sz = await imgSize(m.pic), fmt = /^data:image\/(png|jpe?g|webp)/i.exec(m.pic)?.[1]?.toUpperCase().replace("JPG", "JPEG");
    if (sz && fmt) {
      const iw = Math.min(62, (hh - 6) * (sz[0] / sz[1])), ih = (iw * sz[1]) / sz[0];
      try { doc.addImage(m.pic, fmt === "JPEG" || fmt === "JPG" ? "JPEG" : fmt, M + 4, y + (hh - ih) / 2, iw, ih); tx = M + 8 + iw + 4; } catch {}
    }
  }
  doc.setTextColor(...INK); doc.setFont("Noto", "bold"); doc.setFontSize(17); doc.text(r.title, tx, y + 11);
  doc.setFontSize(11); doc.text(m.car, tx, y + 18);
  doc.setFont("Noto", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  doc.text(doc.splitTextToSize(m.meta.join("  ·  "), W - M - tx - 4), tx, y + 24);
  if (r.period) { doc.setFont("Noto", "bold"); doc.setFontSize(10); doc.setTextColor(...ACCENT); doc.text(r.period, tx, y + hh - 5); }
  y += hh + 6;

  // the key figures, in boxes
  const st = r.stats || [];
  if (st.length) {
    const gap = 3, n = Math.min(st.length, 6), bw = (W - 2 * M - gap * (n - 1)) / n;
    st.slice(0, 6).forEach(([l, v], i) => {
      const x = M + i * (bw + gap);
      doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.roundedRect(x, y, bw, 15, 2.5, 2.5, "S");
      doc.setFont("Noto", "bold"); doc.setFontSize(11.5); doc.setTextColor(...INK); doc.text(String(v), x + 3, y + 7, { maxWidth: bw - 6 });
      doc.setFont("Noto", "normal"); doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text(String(l).toUpperCase(), x + 3, y + 12, { maxWidth: bw - 6 });
    });
    y += 15 + 5;
  }
  doc.setFont("Noto", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED);
  for (const n of r.notes || []) { const ls = doc.splitTextToSize(n, W - 2 * M); doc.text(ls, M, y + 3); y += ls.length * 4.2 + 1.5; }

  // the table, then any more (with a title each: a trip plan has its stops, then its tolls)
  const table = (t) => {
    const num = t.head.map((h) => !!h[1]);
    if (t.title) {
      if (y + 16 > H - M - 8) { doc.addPage(); y = M + 6; }
      doc.setFont("Noto", "bold"); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(t.title, M, y + 3); y += 6;
    }
    autoTable(doc, {
      startY: y + 1, margin: { left: M, right: M, top: M, bottom: M + 6 },
      head: [t.head.map((h) => h[0])], body: t.rows.map((row) => row.map((c) => (c == null ? "" : String(c)))), foot: t.foot ? [t.foot.map((c) => (c == null ? "" : String(c)))] : undefined,
      showHead: "everyPage", showFoot: "lastPage", theme: "plain",
      styles: { font: "Noto", fontSize: 8.5, textColor: INK, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, lineColor: LINE, lineWidth: { bottom: 0.2 } },
      headStyles: { font: "Noto", fontStyle: "bold", fontSize: 7.5, textColor: MUTED, lineColor: [187, 187, 187], lineWidth: { bottom: 0.3 } },
      footStyles: { font: "Noto", fontStyle: "bold", textColor: INK, lineColor: INK, lineWidth: { top: 0.5 } },
      alternateRowStyles: { fillColor: [250, 251, 253] },
      columnStyles: Object.fromEntries(num.map((v, i) => [i, v ? { halign: "right" } : {}])),
      didParseCell: (d) => { if ((d.section === "head" || d.section === "foot") && num[d.column.index]) d.cell.styles.halign = "right"; },
    });
    y = doc.lastAutoTable.finalY + 8;
  };
  table(r);
  for (const t of r.more || []) table(t);

  if (r.sig) {
    if (y + 24 > H - M - 8) { doc.addPage(); y = M + 10; }
    y += 14; doc.setDrawColor(150); doc.setLineWidth(0.3);
    doc.line(M, y, M + 60, y); doc.line(M + 80, y, M + 140, y);
    doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text("Date", M, y + 4); doc.text("Signature", M + 80, y + 4);
  }

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFont("Noto", "normal"); doc.setFontSize(7.5); doc.setTextColor(140);
    doc.text(`Made with mySkoda · ${m.made}${r.source ? "  ·  " + r.source : ""}`, M, H - 8, { maxWidth: W - 2 * M - 22 });
    doc.text(`Page ${p} of ${pages}`, W - M, H - 8, { align: "right" });
  }
  return doc.output("blob");
}
