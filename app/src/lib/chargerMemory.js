// Charger memory, on this phone: every time the app sees a charger's live status (Greece's registry), it notes
// whether it was busy or out of order, by weekday and hour. Over a few weeks that says "often busy around 6 pm".
import { safeJson } from "./store.js";
import { statusOf } from "./registry.js";

const KEY = "myskoda.chmem";
let mem = safeJson(localStorage.getItem(KEY));
const slot = (d = new Date()) => `${(d.getDay() + 6) % 7}-${d.getHours()}`;
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {} };

/** Notes what a list of chargers looks like right now (at most once per charger per half hour). */
export function remember(list) {
  const now = Date.now(), s = slot();
  let changed = false;
  for (const c of list || []) {
    const a = c.avail; if (!c.registry && !a) continue;
    if (!a?.known) continue;
    const m = (mem[c.id] ||= { h: {}, down: [], ok: 0, at: 0 });
    if (now - m.at < 30 * 60e3) continue;
    m.at = now; changed = true;
    const busy = a.free === 0 && a.down < a.known, broken = a.down > 0 && a.down >= a.known;
    const h = (m.h[s] ||= [0, 0]); h[0]++; if (busy) h[1]++;
    if (broken) m.down = [...m.down, now].slice(-10); else m.ok = now;
  }
  if (changed) persist();
}
/** Looks up saved chargers in the background, so the memory grows even when you don't open the list. */
export async function sampleSaved() {
  const favs = safeJson(localStorage.getItem("myskoda.favchargers")).list || [];
  const ids = favs.map((f) => f.id).filter((id) => String(id).includes(":"));
  if (!ids.length) return;
  try { remember((await statusOf(ids)).map((x) => ({ ...x, registry: true }))); } catch {}
}

const hourText = (h) => new Date(2026, 0, 1, Number(h)).toLocaleTimeString([], { hour: "numeric" });
/** A short warning for a charger, or null: out of order lately, or usually busy at this time or at its busiest hour. */
export function chargerHint(id) {
  const m = mem[id]; if (!m) return null;
  const now = Date.now();
  if (m.down.length && m.down[m.down.length - 1] > m.ok && now - m.down[m.down.length - 1] < 14 * 864e5) return { k: "bad", t: "Out of order when last seen" };
  const often = (x) => x && x[0] >= 3 && x[1] / x[0] >= 0.6;
  const d = new Date(), wd = (d.getDay() + 6) % 7, hr = d.getHours();
  if ([hr - 1, hr, hr + 1].some((h) => often(m.h[`${wd}-${h}`]))) return { k: "warn", t: "Often busy around now" };
  // the busiest hour across the week, when it's clearly busy
  const byHour = {};
  for (const [k, v] of Object.entries(m.h)) { const h = k.split("-")[1]; const b = (byHour[h] ||= [0, 0]); b[0] += v[0]; b[1] += v[1]; }
  const best = Object.entries(byHour).filter(([, v]) => v[0] >= 4 && v[1] / v[0] >= 0.6).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0])[0];
  return best ? { k: "warn", t: `Often busy around ${hourText(best[0])}` } : null;
}
/** Whether a charger is usually busy (or broken lately) around a given time: for picking stops on a trip. */
export function busyAt(id, at) {
  const m = mem[id]; if (!m) return false;
  if (m.down.length && m.down[m.down.length - 1] > m.ok && Date.now() - m.down[m.down.length - 1] < 14 * 864e5) return true;
  const d = new Date(at), wd = (d.getDay() + 6) % 7, hr = d.getHours();
  return [hr - 1, hr, hr + 1].some((h) => { const x = m.h[`${wd}-${h}`]; return x && x[0] >= 3 && x[1] / x[0] >= 0.6; });
}
