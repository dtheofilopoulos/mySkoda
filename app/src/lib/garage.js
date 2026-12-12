// The car's paperwork and upkeep, kept on this phone: documents with expiry dates (photos in the phone's file store)
// and a maintenance log with reminders by date or km.
import { reactive } from "vue";
import { S, settings, safeJson } from "./store.js";

const dkey = () => "myskoda.docs." + settings.vin, mkey = () => "myskoda.maint." + settings.vin;
export const garage = reactive({ docs: [], maint: { log: [], reminders: [] }, vin: null });
function load() { if (garage.vin === settings.vin) return; garage.docs = safeJson(localStorage.getItem(dkey())).list || []; garage.maint = { log: [], reminders: [], ...safeJson(localStorage.getItem(mkey())) }; garage.vin = settings.vin; }
const id = () => Math.random().toString(36).slice(2, 10);

// photos go to the Cache Storage (much more room than the settings store)
const photoCache = () => caches.open("myskoda-photos");
export async function putPhoto(dataUrl) { const k = "p-" + id(); await (await photoCache()).put(k, await fetch(dataUrl)); return k; }
export async function photoUrl(k) { const r = k && (await (await photoCache()).match(k)); return r ? URL.createObjectURL(await r.blob()) : null; }
export async function dropPhoto(k) { if (k) await (await photoCache()).delete(k); }

export function docs() { load(); return garage.docs; }
export function saveDoc(d) {
  load();
  const doc = { id: d.id || id(), name: String(d.name || "Document").slice(0, 60), expires: d.expires || null, number: String(d.number || "").slice(0, 60), note: String(d.note || "").slice(0, 300), photos: d.photos || [] };
  const i = garage.docs.findIndex((x) => x.id === doc.id); i >= 0 ? garage.docs.splice(i, 1, doc) : garage.docs.push(doc);
  localStorage.setItem(dkey(), JSON.stringify({ list: garage.docs })); return doc;
}
export async function deleteDoc(docId, keepPhotos = false) { load(); const d = garage.docs.find((x) => x.id === docId); if (!keepPhotos) for (const p of d?.photos || []) await dropPhoto(p); garage.docs = garage.docs.filter((x) => x.id !== docId); localStorage.setItem(dkey(), JSON.stringify({ list: garage.docs })); }
export const daysTo = (iso) => (iso ? Math.ceil((Date.parse(iso) - Date.now()) / 864e5) : null);

export function maint() { load(); return garage.maint; }
function storeMaint() { localStorage.setItem(mkey(), JSON.stringify(garage.maint)); }
export function logService(e) {
  load();
  const entry = { id: e.id || id(), date: e.date || new Date().toISOString().slice(0, 10), km: e.km != null && e.km !== "" ? Number(e.km) : S.data?.odometer?.km ?? null,
    what: String(e.what || "").slice(0, 80), cost: e.cost != null && e.cost !== "" ? Number(String(e.cost).replace(",", ".")) : null, note: String(e.note || "").slice(0, 300) };
  const i = garage.maint.log.findIndex((x) => x.id === entry.id); i >= 0 ? garage.maint.log.splice(i, 1, entry) : garage.maint.log.push(entry);
  garage.maint.log.sort((a, b) => b.date.localeCompare(a.date));
  // a matching reminder starts again from this visit
  for (const r of garage.maint.reminders) if (r.what.toLowerCase() === entry.what.toLowerCase()) { r.lastDate = entry.date; r.lastKm = entry.km; }
  storeMaint(); return entry;
}
export function restoreService(e) { load(); garage.maint.log.push(e); garage.maint.log.sort((a, b) => b.date.localeCompare(a.date)); storeMaint(); }
export function deleteService(eid) { load(); garage.maint.log = garage.maint.log.filter((x) => x.id !== eid); storeMaint(); }
export function saveReminder(r) {
  load();
  const rem = { id: r.id || id(), what: String(r.what || "").slice(0, 60), everyKm: Number(r.everyKm) || null, everyMonths: Number(r.everyMonths) || null,
    lastDate: r.lastDate || new Date().toISOString().slice(0, 10), lastKm: r.lastKm != null && r.lastKm !== "" ? Number(r.lastKm) : S.data?.odometer?.km ?? null };
  const i = garage.maint.reminders.findIndex((x) => x.id === rem.id); i >= 0 ? garage.maint.reminders.splice(i, 1, rem) : garage.maint.reminders.push(rem);
  storeMaint(); return rem;
}
export function deleteReminder(rid) { load(); garage.maint.reminders = garage.maint.reminders.filter((x) => x.id !== rid); storeMaint(); }
/** When each reminder is due: the date or the km, whichever comes first. */
export function dueOf(r) {
  const odo = S.data?.odometer?.km ?? null;
  const byDate = r.everyMonths && r.lastDate ? (() => { const d = new Date(r.lastDate); d.setMonth(d.getMonth() + r.everyMonths); return d; })() : null;
  const kmLeft = r.everyKm && r.lastKm != null && odo != null ? r.lastKm + r.everyKm - odo : null;
  const days = byDate ? Math.ceil((byDate - Date.now()) / 864e5) : null;
  return { date: byDate, days, kmLeft, soon: (days != null && days <= 30) || (kmLeft != null && kmLeft <= 1000), over: (days != null && days < 0) || (kmLeft != null && kmLeft < 0) };
}
/** Everything needing attention soon, for the dashboard's check line. */
export function attention() {
  load();
  const out = [];
  for (const d of garage.docs) { const n = daysTo(d.expires); if (n != null && n <= 30) out.push({ t: n < 0 ? `${d.name} expired` : `${d.name} in ${n} days`, bad: n < 0 }); }
  for (const r of garage.maint.reminders) { const u = dueOf(r); if (u.soon) out.push({ t: u.over ? `${r.what} overdue` : `${r.what} due`, bad: u.over }); }
  return out;
}
export const PRESETS = [{ what: "Tyres check", everyMonths: 6 }, { what: "Cabin air filter", everyMonths: 24, everyKm: 30000 }, { what: "Brake fluid", everyMonths: 24 },
  { what: "Wiper blades", everyMonths: 12 }, { what: "Winter tyres on", everyMonths: 12 }, { what: "Tyre rotation", everyKm: 10000 }];
