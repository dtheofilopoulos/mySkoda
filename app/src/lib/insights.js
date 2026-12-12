// Insights: everything here is worked out on the phone from data the app already has
// (Škoda's trips and charging history, the app's own logs) plus past weather from Open-Meteo.
import { fuelPrice, co2PerLitre } from "./fuel.js";
import { S, settings, api, safeJson, dec, chargeSessions, batteryKwh, parkSamples, X, price } from "./store.js";
import { sessionCost } from "./extra.js";
import { parseWhen } from "./format.js";

// ------------------------------------------------------------------ data
const monthStart = (o) => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - o); return d; };
const monthKey = (o) => { const d = monthStart(o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

/** Škoda's trips per month for the last 12 months, cached on the phone (past months don't change). */
export async function loadTripMonths() {
  const key = "myskoda.tripmonth." + settings.vin, cache = safeJson(localStorage.getItem(key));
  if (!X()) return cache;
  const todo = [...Array(13).keys()].filter((o) => o <= 1 || !cache[monthKey(o)]);
  const run = async (o) => { try { cache[monthKey(o)] = await api.trips(settings.vin, "month", o); } catch {} };
  for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(run));
  try { localStorage.setItem(key, JSON.stringify(cache)); } catch {}
  return cache;
}
async function loadHistory12() {
  if (S.history?.months >= 12) return S.history.data;
  const h = await api.history(settings.vin, 12);
  S.history = { key: `${settings.vin}|12`, months: 12, data: h };
  return h;
}
export async function loadAll() {
  const out = { months: {}, history: [], extras: X() };
  if (out.extras) {
    const [m, h] = await Promise.all([loadTripMonths(), loadHistory12().catch(() => ({ sessions: [] }))]);
    out.months = m; out.history = h.sessions || [];
  }
  return out;
}

const day10 = (s) => String(s || "").slice(0, 10);
const median = (xs) => { const a = xs.filter((x) => x != null && isFinite(x)).sort((p, q) => p - q); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const kmWeighted = (rows, f = "electric") => { const r = rows.filter((x) => x[f] > 3 && x.km > 0); const km = r.reduce((a, x) => a + x.km, 0); return km ? r.reduce((a, x) => a + x[f] * x.km, 0) / km : null; };

/** Every day and every trip across the cached months, without duplicates. */
export function flatten(months) {
  const days = new Map(), trips = new Map();
  for (const m of Object.values(months || {})) {
    for (const d of m?.days || []) { const k = day10(d.date); if (k && (d.km || 0) >= (days.get(k)?.km || 0)) days.set(k, { ...d, date: k }); }
    for (const t of m?.tripList || []) {
      const k = `${t.date}|${t.start || ""}|${t.km}|${t.from}`; if (trips.has(k)) continue;
      // Škoda may give only the time of day: make every start a full date and time, so hours, weekdays and order are right
      const w = parseWhen(t.start, t.date);
      trips.set(k, w?.hasTime ? { ...t, start: w.d.toISOString() } : { ...t, start: null });
    }
  }
  return { days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), trips: [...trips.values()].filter((t) => t.km > 0).sort((a, b) => String(a.start || a.date).localeCompare(String(b.start || b.date))) };
}

// ------------------------------------------------------------------ weather (past days)
const fmt = (d) => d.toISOString().slice(0, 10);
/** Daily mean temperature for past dates at the car's area: { "2026-11-02": 14.3, ... }. */
export async function pastTemps(lat, lon, from) {
  if (lat == null || !from) return {};
  const key = `myskoda.temps.${lat.toFixed(1)},${lon.toFixed(1)}`;
  const cache = safeJson(localStorage.getItem(key));
  const today = new Date(), cut = new Date(Date.now() - 6 * 864e5);
  const need = (a, b) => { for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) if (cache[fmt(d)] == null) return true; return false; };
  const put = (j) => { const t = j?.daily?.time || [], v = j?.daily?.temperature_2m_mean || []; t.forEach((d, i) => { if (v[i] != null) cache[d] = v[i]; }); };
  const ll = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&daily=temperature_2m_mean&timezone=auto`;
  try {
    if (new Date(from) < cut && need(from, cut)) put(await (await fetch(`https://archive-api.open-meteo.com/v1/archive?${ll}&start_date=${from}&end_date=${fmt(cut)}`, { signal: AbortSignal.timeout(20000) })).json());
    if (need(cut, today)) put(await (await fetch(`https://api.open-meteo.com/v1/forecast?${ll}&past_days=7&forecast_days=1`, { signal: AbortSignal.timeout(20000) })).json());
    localStorage.setItem(key, JSON.stringify(cache));
  } catch {}
  return cache;
}

// ------------------------------------------------------------------ maths
/** Weighted least squares, degree 1 or 2: returns coefficients [a, b, c] for a + bx + cx². */
function fit(points, degree) {
  const n = degree + 1, A = Array.from({ length: n }, () => Array(n + 1).fill(0));
  for (const { x, y, w } of points) {
    const p = [1, x, x * x];
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += w * p[i] * p[j]; A[i][n] += w * p[i] * y; }
  }
  for (let i = 0; i < n; i++) {
    let piv = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
  }
  const out = A.map((row, i) => row[n] / row[i]); while (out.length < 3) out.push(0); return out;
}
const at = (co, x) => co[0] + co[1] * x + co[2] * x * x;

// ------------------------------------------------------------------ the insights
export function compute({ months, history, temps = {}, now = new Date() }) {
  const { days, trips } = flatten(months);
  const cap = batteryKwh()?.kwh || null;
  const local = chargeSessions().filter((s) => s.end);
  const out = { days, trips, cap };

  // --- temperature vs consumption
  const pts = days.filter((d) => d.km >= 5 && d.electric > 5 && d.electric < 45 && temps[d.date] != null).map((d) => ({ x: temps[d.date], y: d.electric, w: Math.min(d.km, 150), date: d.date, km: d.km }));
  if (pts.length >= 6) {
    const xs = pts.map((p) => p.x), span = Math.max(...xs) - Math.min(...xs);
    const lin = fit(pts, 1);
    let quad = pts.length >= 15 && span >= 15 ? fit(pts, 2) : null;
    // a U-shape only when it really bends upward and its lowest point is inside the data
    let sweet = null;
    if (quad && quad[2] > 0.002) { const v = -quad[1] / (2 * quad[2]); if (v > Math.min(...xs) + 2 && v < Math.max(...xs) - 2) sweet = v; else quad = null; } else quad = null;
    const model = quad || lin;
    // kWh/100 km more at 10 °C below the best (or a mild 20 °C), read off the fitted curve
    const ref = sweet ?? Math.min(20, Math.max(...xs)), mid = at(model, ref);
    const colder = Math.max(Math.min(...xs), ref - 10), per10 = ref - colder >= 5 ? ((at(model, colder) - mid) * 10) / (ref - colder) : null;
    out.temp = { pts, lin, quad, model, sweet, span, per10, ref, pct10: per10 != null && mid ? (100 * per10) / mid : null,
      min: Math.min(...xs), max: Math.max(...xs), yMin: Math.min(...pts.map((p) => p.y)), yMax: Math.max(...pts.map((p) => p.y)) };
  }
  const consAt = (c) => (out.temp ? Math.max(8, at(out.temp.model, c)) : null);

  // --- real range
  const cons = kmWeighted(days) ?? kmWeighted(trips);
  if (cap && cons) {
    const r = (c) => Math.round((cap * 100) / c);
    out.range = { typical: r(cons), cons,
      cold: out.temp ? r(consAt(0)) : null, mild: out.temp ? r(consAt(out.temp.sweet ?? 20)) : null, hot: out.temp && out.temp.max >= 28 ? r(consAt(32)) : null,
      bestTrip: (() => { const t = trips.filter((x) => x.electric > 5 && x.km >= 10).sort((a, b) => a.electric - b.electric)[0]; return t ? { range: r(t.electric), trip: t } : null; })() };
  }

  // --- speed sweet spot (trips have their average speed; days as a fallback)
  const sp = (trips.filter((t) => t.speed > 0 && t.electric > 5).length >= 8 ? trips : days).filter((t) => t.speed > 0 && t.electric > 5 && t.km > 0);
  if (sp.length >= 5) {
    const edges = [0, 25, 40, 55, 70, 90, 110, 999];
    const buckets = edges.slice(0, -1).map((lo, i) => { const hi = edges[i + 1]; const rows = sp.filter((t) => t.speed >= lo && t.speed < hi);
      return { label: hi === 999 ? `${lo}+` : `${lo}–${hi}`, lo, hi, km: rows.reduce((a, t) => a + t.km, 0), n: rows.length, cons: kmWeighted(rows) }; }).filter((b) => b.n);
    const best = buckets.filter((b) => b.km >= 10).sort((a, b) => a.cons - b.cons)[0];
    const fast = buckets.filter((b) => b.lo >= 90 && b.km >= 10).sort((a, b) => b.lo - a.lo)[0];
    out.speed = { buckets, best, fast, fastPenalty: best && fast ? (100 * (fast.cons - best.cons)) / best.cons : null };
  }

  // --- when you drive: weekday × 3-hour block
  const timed = trips.filter((t) => t.start);
  if (timed.length >= 5) {
    const grid = Array.from({ length: 7 }, () => Array(8).fill(0));
    const byHour = Array(24).fill(0), byDay = Array(7).fill(0);
    for (const t of timed) { const d = new Date(t.start), wd = (d.getDay() + 6) % 7, h = d.getHours(); grid[wd][Math.floor(h / 3)] += t.km || 1; byHour[h] += t.km || 1; byDay[wd] += t.km || 1; }
    const total = byHour.reduce((a, x) => a + x, 0);
    const night = [22, 23, 0, 1, 2, 3, 4, 5].reduce((a, h) => a + byHour[h], 0);
    const rush = [7, 8, 9, 17, 18, 19].reduce((a, h) => a + byHour[h], 0);
    const weekend = byDay[5] + byDay[6];
    out.when = { grid, max: Math.max(...grid.flat()), byDay, busiestDay: byDay.indexOf(Math.max(...byDay)), peakHour: byHour.indexOf(Math.max(...byHour)),
      nightPct: (100 * night) / total, rushPct: (100 * rush) / total, weekendPct: (100 * weekend) / total, n: timed.length };
  }

  // --- places and routes
  const named = trips.filter((t) => t.from || t.to);
  if (named.length >= 3) {
    const places = new Map(), routes = new Map();
    for (const t of named) {
      if (t.to) places.set(t.to, (places.get(t.to) || 0) + 1);
      if (t.from && t.to && t.from !== t.to) {
        const [a, b] = [t.from, t.to].sort(), k = a + "\u0000" + b, r = routes.get(k) || { a, b, n: 0, km: 0, min: [], cons: [] };
        r.n++; r.km += t.km; if (t.minutes) r.min.push(t.minutes); if (t.electric > 5) r.cons.push({ km: t.km, electric: t.electric }); routes.set(k, r);
      }
    }
    out.places = [...places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, n }));
    out.routes = [...routes.values()].filter((r) => r.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3).map((r) => ({ ...r, avgKm: r.km / r.n, minutes: median(r.min), cons: kmWeighted(r.cons) }));
  }

  // --- trip shapes
  if (trips.length >= 5) {
    const short = trips.filter((t) => t.km < 5), long = trips.filter((t) => t.km >= 5);
    const cs = kmWeighted(short), cl = kmWeighted(long);
    out.shape = { n: trips.length, medianKm: median(trips.map((t) => t.km)), medianMin: median(trips.map((t) => t.minutes)), shortPct: (100 * short.length) / trips.length,
      shortPenalty: cs && cl ? (100 * (cs - cl)) / cl : null, longest: trips.reduce((a, t) => (t.km > (a?.km || 0) ? t : a), null),
      bestTrip: trips.filter((t) => t.electric > 5 && t.km >= 5).sort((a, b) => a.electric - b.electric)[0] || null,
      batteryUsed: (() => { const r = trips.filter((t) => t.socStart != null && t.socEnd != null && t.socStart > t.socEnd && t.km >= 5); return r.length ? r.reduce((a, t) => a + t.socStart - t.socEnd, 0) / r.reduce((a, t) => a + t.km, 0) * 100 : null; })() };
  }
  // streaks: driving days in a row and the longest rest
  if (days.length >= 7) {
    const drove = new Set(days.filter((d) => d.km > 0).map((d) => d.date));
    const first = new Date(days[0].date), last = new Date(Math.min(now, new Date(days[days.length - 1].date).getTime() + 864e5));
    let run = 0, best = 0, rest = 0, bestRest = 0, active = 0, total = 0;
    for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      total++; if (drove.has(fmt(d))) { active++; run++; rest = 0; } else { rest++; run = 0; }
      best = Math.max(best, run); bestRest = Math.max(bestRest, rest);
    }
    out.streak = { best, bestRest, active, total, pct: (100 * active) / total };
  }

  // --- charging habits (the app's own log has the % at plug-in; Škoda's history has kWh and AC/DC)
  const startSoc = local.map((s) => s.soc0).filter((x) => x != null);
  const plugHours = local.map((s) => new Date(s.start).getHours());
  const hist = history || [];
  const kwh = hist.reduce((a, x) => a + (x.kwh || 0), 0), dc = hist.filter((x) => x.type === "DC").reduce((a, x) => a + (x.kwh || 0), 0);
  if (startSoc.length >= 2 || hist.length >= 2) {
    const histo = [0, 20, 40, 60, 80].map((lo) => ({ lo, n: startSoc.filter((x) => x >= lo && x < lo + 20).length }));
    const costs = hist.map((x) => ({ x, c: sessionCost(x) })).filter((r) => r.c != null);
    const hs = hist.map((x) => new Date(x.start).getHours()), allHours = plugHours.length >= 3 ? plugHours : hs;
    const nightPct = allHours.length ? (100 * allHours.filter((h) => h >= 22 || h < 7).length) / allHours.length : null;
    out.charging = { n: hist.length || local.length, kwh, dcPct: kwh ? (100 * dc) / kwh : null, perSession: hist.length ? kwh / hist.length : null,
      avgStart: startSoc.length ? startSoc.reduce((a, x) => a + x, 0) / startSoc.length : null, histo, nStart: startSoc.length,
      avgEnd: (() => { const e = local.map((s) => s.socEnd).filter((x) => x != null); return e.length ? e.reduce((a, x) => a + x, 0) / e.length : null; })(),
      nightPct, cycles: cap && kwh ? kwh / cap : null,
      cheapest: costs.length ? costs.reduce((a, r) => (r.c / (r.x.kwh || 1) < a.c / (a.x.kwh || 1) ? r : a)) : null,
      dearest: costs.length ? costs.reduce((a, r) => (r.c / (r.x.kwh || 1) > a.c / (a.x.kwh || 1) ? r : a)) : null,
      gap: (() => { const t = hist.map((x) => Date.parse(x.start)).filter(Boolean).sort((a, b) => a - b); if (t.length < 3) return null; return median(t.slice(1).map((v, i) => (v - t[i]) / 864e5)); })() };
  }

  // --- parked drain: % lost per day between samples with the same odometer and no charging in between
  const ps = parkSamples(), rates = [];
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1], b = ps[i], h = (b.t - a.t) / 36e5;
    if (a.km === b.km && h >= 6 && h <= 24 * 14 && b.soc <= a.soc && !local.some((s) => s.start < b.t && (s.end || s.last) > a.t)) rates.push(((a.soc - b.soc) * 24) / h);
  }
  if (rates.length >= 2) out.drain = { perDay: median(rates), perWeek: median(rates) * 7, n: rates.length };

  // --- pace and projections (odometer log, else trips)
  const odo = safeJson(localStorage.getItem("myskoda.odo." + settings.vin)).log || [];
  const odoNow = S.data?.odometer?.km ?? odo[odo.length - 1]?.km ?? null;
  let perDay = null;
  if (days.length >= 14) { const spanD = (new Date(days[days.length - 1].date) - new Date(days[0].date)) / 864e5 + 1; perDay = days.reduce((a, d) => a + (d.km || 0), 0) / spanD; }
  else if (odo.length >= 2 && odo[odo.length - 1].t - odo[0].t > 7 * 864e5) perDay = (odo[odo.length - 1].km - odo[0].km) / ((odo[odo.length - 1].t - odo[0].t) / 864e5);
  if (perDay) {
    const m = S.data?.maintenance || {};
    const step = odoNow >= 10000 ? 5000 : 1000, next = odoNow != null ? (Math.floor(odoNow / step) + 1) * step : null;
    const inDays = (km) => (perDay > 0.5 ? Math.round(km / perDay) : null);
    const viaKm = m.inspectionKm != null ? inDays(m.inspectionKm) : null;
    out.pace = { perDay, perYear: perDay * 365, odo: odoNow, next, nextIn: next != null ? inDays(next - odoNow) : null,
      service: m.inspectionDays != null || viaKm != null ? { days: m.inspectionDays, viaKm, km: m.inspectionKm, first: viaKm != null && (m.inspectionDays == null || viaKm < m.inspectionDays) ? "km" : "date" } : null };
  }

  // --- money and planet
  const totKm = days.reduce((a, d) => a + (d.km || 0), 0) || null;
  const costs = hist.map(sessionCost).filter((c) => c != null);
  const pp = fuelPrice(), pl = dec(settings.petrolL100);
  if (totKm) {
    const energy = costs.length ? costs.reduce((a, c) => a + c, 0) : null;
    const petrol = pp > 0 && pl > 0 ? (totKm * pl * pp) / 100 : null;
    const co2 = pl > 0 ? Math.max(0, (totKm * pl * co2PerLitre()) / 100 - kwh * 0.3) : null;
    out.money = { km: totKm, energy, petrol, perKm: energy != null ? energy / totKm : null, kmPerEuro: energy ? totKm / energy : null, petrolKmPerEuro: pp > 0 && pl > 0 ? 100 / (pl * pp) : null,
      co2, trees: co2 != null ? co2 / 21 : null, earth: (100 * totKm) / 40075, litres: pl > 0 ? (totKm * pl) / 100 : null,
      phones: kwh ? kwh / 0.015 : null, kettles: kwh ? kwh / 0.1 : null };
  }

  // --- money per charger type (AC is mostly home or destination, DC is fast charging)
  if (hist.length >= 2) {
    const by = (t) => { const xs = hist.filter((x) => (x.type || "AC") === t); const k = xs.reduce((a, x) => a + (x.kwh || 0), 0);
      const cs = xs.map(sessionCost).filter((c) => c != null); const eur = cs.length ? cs.reduce((a, c) => a + c, 0) : null; return { n: xs.length, kwh: k, eur, perKwh: eur != null && k ? eur / k : null }; };
    out.byType = { ac: by("AC"), dc: by("DC") };
  }

  // --- charging speed by battery %: the app's own samples while charging, plus Škoda's sessions (average power at the middle %)
  const pts2 = [];
  for (const s of chargeSessions()) for (const x of s.samples || []) if (x.kw > 0.5 && x.soc != null) pts2.push({ soc: x.soc, kw: x.kw, dc: (s.type || "AC") === "DC" || x.kw > 23 });
  for (const h of hist) if (h.socStart != null && h.socEnd > h.socStart && h.kwh > 0 && (h.activeMinutes || h.minutes) > 4)
    pts2.push({ soc: (h.socStart + h.socEnd) / 2, kw: h.kwh / ((h.activeMinutes || h.minutes) / 60), dc: h.type === "DC" });
  const band = (rows) => [0, 20, 40, 60, 80].map((lo) => { const k = rows.filter((p) => p.soc >= lo && p.soc < lo + 20).map((p) => p.kw); return { lo, kw: median(k), n: k.length }; });
  const dcPts = pts2.filter((p) => p.dc), acPts = pts2.filter((p) => !p.dc);
  if (dcPts.length >= 3 || acPts.length >= 3) {
    const dcb = band(dcPts), peak = Math.max(0, ...dcb.map((b) => b.kw || 0));
    const slow = dcb.find((b) => b.lo >= 40 && b.kw && peak && b.kw < peak * 0.6);
    out.speed2 = { dc: dcb, ac: band(acPts), peak, slowFrom: slow ? slow.lo : null, slowKw: slow?.kw ?? null, n: pts2.length };
  }

  // --- charging losses: energy into the battery against what Škoda counted (only when it looks like grid-side kWh)
  if (cap) {
    const eff = (t) => median(hist.filter((h) => h.type === t && h.socStart != null && h.socEnd - h.socStart >= 25 && h.kwh >= 10).map((h) => ((h.socEnd - h.socStart) * cap) / 100 / h.kwh));
    const a = eff("AC"), d = eff("DC");
    if ((a && a > 0.7 && a < 0.985) || (d && d > 0.7 && d < 0.985)) out.losses = { ac: a && a < 0.985 ? a : null, dc: d && d < 0.985 ? d : null };
  }

  // --- the official (WLTP) range against yours
  const official = dec(settings.officialKm) || officialGuess();
  if (official && out.range) out.official = { km: official, pct: (100 * out.range.typical) / official, guess: !dec(settings.officialKm) };

  // --- best run on each regular route
  for (const r of out.routes || []) {
    const runs = trips.filter((t) => t.from && t.to && [t.from, t.to].sort().join("\u0000") === [r.a, r.b].sort().join("\u0000") && t.electric > 5);
    const best = runs.sort((x, y) => x.electric - y.electric)[0];
    if (best && runs.length >= 3) r.best = best;
  }

  // --- rush hour: average speed by time of day, and the minutes it costs a week
  const sp2 = trips.filter((t) => t.start && t.speed > 0 && t.km > 2);
  if (sp2.length >= 12) {
    const rushH = (h) => (h >= 7 && h < 10) || (h >= 16 && h < 20);
    const rush = sp2.filter((t) => rushH(new Date(t.start).getHours())), calm = sp2.filter((t) => !rushH(new Date(t.start).getHours()));
    const kmSpeed = (xs) => { const km = xs.reduce((a, t) => a + t.km, 0), h = xs.reduce((a, t) => a + t.km / t.speed, 0); return h ? km / h : null; };
    const vr = kmSpeed(rush), vc = kmSpeed(calm);
    if (vr && vc && rush.length >= 5 && calm.length >= 5 && vc > vr) {
      const weeks = Math.max(1, (Date.parse(sp2[sp2.length - 1].start) - Date.parse(sp2[0].start)) / (7 * 864e5));
      const lost = rush.reduce((a, t) => a + (t.km / vr - t.km / vc) * 60, 0) / weeks;
      out.rush = { vr, vc, lostPerWeek: lost, share: (100 * rush.length) / sp2.length };
    }
  }

  // --- personal records
  if (days.length) {
    const bestDay = days.reduce((a, d) => ((d.km || 0) > (a?.km || 0) ? d : a), null);
    const mostTrips = days.reduce((a, d) => ((d.trips || 0) > (a?.trips || 0) ? d : a), null);
    const longestDay = days.filter((d) => d.minutes).reduce((a, d) => (d.minutes > (a?.minutes || 0) ? d : a), null);
    const months = Object.entries(months_(days)).filter(([, m]) => m.km >= 100 && m.cons).sort((a, b) => a[1].cons - b[1].cons);
    out.records = { bestDay, mostTrips: mostTrips?.trips >= 3 ? mostTrips : null, longestDay, bestMonth: months[0] ? { key: months[0][0], ...months[0][1] } : null };
  }

  // --- what standing still costs, and next month's forecast
  const kwhPrice = (() => { const k = hist.reduce((a, x) => a + (x.kwh || 0), 0), cs = hist.map(sessionCost).filter((c) => c != null); return cs.length && k ? cs.reduce((a, c) => a + c, 0) / k : price("AC"); })();
  if (out.drain && cap && kwhPrice) out.drain.eurMonth = (out.drain.perDay / 100) * cap * 30 * kwhPrice;
  if (days.length >= 30 && cons) {
    const recent = days.filter((d) => Date.parse(d.date) > Date.now() - 91 * 864e5);
    const kmMonth = recent.reduce((a, d) => a + (d.km || 0), 0) / 3;
    const nm = new Date(now.getFullYear(), now.getMonth() + 1, 1), key = `${nm.getFullYear() - 1}-${String(nm.getMonth() + 1).padStart(2, "0")}`;
    const lastYear = Object.entries(temps).filter(([d]) => d.startsWith(key)).map(([, v]) => v);
    const tAvg = lastYear.length >= 10 ? lastYear.reduce((a, v) => a + v, 0) / lastYear.length : null;
    const c2 = tAvg != null && out.temp ? consAt(tAvg) : cons;
    const kwh = (kmMonth * c2) / 100;
    out.forecast = { month: nm.toLocaleDateString(undefined, { month: "long" }), km: kmMonth, cons: c2, kwh, eur: kwhPrice ? kwh * kwhPrice : null, temp: tAvg };
  }

  // --- since new (odometer)
  const odoAll = S.data?.odometer?.km ?? null;
  if (odoAll && cons) {
    const kwh = (odoAll * cons) / 100, eur = kwhPrice ? kwh * kwhPrice : null;
    const pp2 = fuelPrice(), pl2 = dec(settings.petrolL100);
    out.lifetime = { km: odoAll, kwh, eur, petrol: pp2 > 0 && pl2 > 0 ? (odoAll * pl2 * pp2) / 100 : null, co2: pl2 > 0 ? Math.max(0, (odoAll * pl2 * co2PerLitre()) / 100 - kwh * 0.3) : null };
  }
  out.kwhPrice = kwhPrice;

  out.badges = badges(out, trips, days, temps);
  return out;
}

function months_(days) {
  const m = {};
  for (const d of days) { const k = d.date.slice(0, 7), x = (m[k] ||= { km: 0, e: 0 }); x.km += d.km || 0; if (d.electric > 3) x.e += d.electric * (d.km || 0); }
  for (const x of Object.values(m)) x.cons = x.km && x.e ? x.e / x.km : null;
  return m;
}
/** Škoda's official WLTP range for the model, when the name says which (technical data, June 2025). */
export function officialGuess() {
  const v = S.data?.vehicle || {}, t = `${v.title || ""} ${v.model || ""} ${v.name || ""}`;
  if (/\bRS\b/.test(t)) return 549;
  if (/\b85x\b/i.test(t)) return null;
  const m = /\b(85|60|50)\b/.exec(t);
  return m ? { 85: 574, 60: 430, 50: 377 }[m[1]] : null;
}

function badges(o, trips, days, temps) {
  const hour = (t) => (t.start ? new Date(t.start).getHours() : null);
  const coldDay = days.find((d) => d.km > 0 && temps[d.date] != null && temps[d.date] <= 0);
  const odo = o.pace?.odo ?? o.money?.km ?? 0;
  const bestTrip = Math.max(0, ...trips.map((t) => t.km || 0));
  const list = [
    { id: "k1", icon: "road", tone: "blue", title: "First 1,000 km", got: odo >= 1000, progress: Math.min(1, odo / 1000), how: "Drive 1,000 km" },
    { id: "k10", icon: "earth", tone: "teal", title: "10,000 km club", got: odo >= 10000, progress: Math.min(1, odo / 10000), how: "Reach 10,000 km on the odometer" },
    { id: "eco", icon: "leaf", tone: "green", title: "Feather foot", got: trips.some((t) => t.km >= 10 && t.electric > 5 && t.electric < 13), how: "A trip of 10 km or more under 13 kWh/100 km" },
    { id: "long", icon: "compass", tone: "violet", title: "Long hauler", got: bestTrip >= 200, progress: Math.min(1, bestTrip / 200), how: "One trip of 200 km or more" },
    { id: "early", icon: "sunrise", tone: "amber", title: "Early bird", got: trips.some((t) => { const h = hour(t); return h != null && h >= 4 && h < 6; }), how: "Set off between 4 and 6 am" },
    { id: "owl", icon: "moon", tone: "indigo", title: "Night owl", got: trips.some((t) => { const h = hour(t); return h != null && h < 4; }), how: "Drive after midnight" },
    { id: "streak", icon: "flame", tone: "orange", title: "Seven-day streak", got: (o.streak?.best || 0) >= 7, progress: Math.min(1, (o.streak?.best || 0) / 7), how: "Drive seven days in a row" },
    { id: "cold", icon: "snow", tone: "ice", title: "Winter warrior", got: !!coldDay, how: "Drive on a day at or below 0 °C" },
    { id: "gentle", icon: "battery", tone: "green", title: "Battery whisperer", got: (o.charging?.avgEnd ?? 101) <= 85 && (o.charging?.nStart || 0) >= 5, how: "Five charges, stopping at 85 % or less on average" },
    { id: "cheap", icon: "coin", tone: "gold", title: "Penny pincher", got: o.money?.kmPerEuro >= 30, progress: o.money?.kmPerEuro ? Math.min(1, o.money.kmPerEuro / 30) : 0, how: "Drive 30 km or more for each € of energy" },
    { id: "tree", icon: "tree", tone: "green", title: "Planted a forest", got: (o.money?.trees || 0) >= 10, progress: Math.min(1, (o.money?.trees || 0) / 10), how: "Save the CO₂ of ten trees for a year" },
    { id: "rest", icon: "pause", tone: "slate", title: "Staycation", got: (o.streak?.bestRest || 0) >= 7, progress: Math.min(1, (o.streak?.bestRest || 0) / 7), how: "Leave the car parked for a whole week" },
  ];
  return list;
}

/** One line per finding, for the top of the screen. */
export function headlines(o) {
  const h = [];
  if (o.temp?.per10 > 0.3) h.push(`10 °C colder than ${Math.round(o.temp.ref)} °C costs you about ${Math.round((100 * o.temp.pct10) / (100 + o.temp.pct10))} % of your range.`);
  if (o.temp?.sweet != null) h.push(`Your car is most efficient at around ${Math.round(o.temp.sweet)} °C outside.`);
  if (o.speed?.fastPenalty > 8) h.push(`Above ${o.speed.fast.lo} km/h you use ${Math.round(o.speed.fastPenalty)} % more than at ${o.speed.best.label} km/h.`);
  if (o.shape?.shortPenalty > 10) h.push(`Trips under 5 km use ${Math.round(o.shape.shortPenalty)} % more energy per km than longer ones.`);
  if (o.charging?.avgStart != null && o.charging.avgStart >= 45) h.push(`You plug in at ${Math.round(o.charging.avgStart)} % on average: you could charge less often.`);
  if (o.drain?.perDay != null) h.push(o.drain.perDay < 0.1 ? "Parked, the battery loses almost nothing." : `Parked, the battery loses about ${o.drain.perDay.toFixed(1)} % a day.`);
  if (o.pace?.service?.first === "km") h.push(`At your pace you'll reach the service mileage before the service date.`);
  return h;
}
