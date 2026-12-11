// Things the bridge keeps for you on request: the calendar feed, read-only links (family, Home Assistant).
// Each is opt-in, has its own random address, and is deleted from the bridge when you switch it off.
import { S, settings, save, bridgeUrl, api, carName } from "./store.js";
import { savedTrips } from "./plans.js";
import { docs, maint, dueOf } from "./garage.js";

const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// ---------------------------------------------------------------- calendar feed
function calEvents() {
  const out = [], vin = settings.vin;
  for (const t of savedTrips().upcoming) out.push({ id: `trip-${t.id}`, title: `${carName()}: ${t.name}`, start: t.when, end: new Date(Date.parse(t.when) + 2 * 36e5).toISOString(),
    note: `${Math.round(t.km * (t.round ? 2 : 1))} km${t.round ? " return" : ""}. Planned in mySkoda.` });
  const m = S.data?.maintenance;
  if (m?.inspectionDays != null) out.push({ id: `service-${vin}`, allDay: true, title: `${carName()}: service due`, start: new Date(Date.now() + m.inspectionDays * 864e5).toISOString().slice(0, 10),
    note: m.inspectionKm != null ? `Or in ${m.inspectionKm} km, whichever comes first.` : "" });
  for (const d of docs()) if (d.expires) out.push({ id: `doc-${d.id}`, allDay: true, title: `${carName()}: ${d.name} expires`, start: d.expires, note: d.number || "" });
  for (const r of maint().reminders) { const u = dueOf(r); if (u.date) out.push({ id: `maint-${r.id}`, allDay: true, title: `${carName()}: ${r.what}`, start: u.date.toISOString().slice(0, 10), note: "Maintenance reminder from mySkoda" }); }
  return out;
}
export const calUrl = () => (settings.calToken ? `${bridgeUrl().replace(/^https:/, "webcal:")}/api/cal/${settings.calToken}.ics` : "");
export async function calUpload() {
  if (!settings.calToken || !bridgeUrl()) return;
  await fetch(`${bridgeUrl()}/api/cal/${settings.calToken}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: `${carName()} · mySkoda`, events: calEvents() }) });
}
export async function calEnable() { settings.calToken = token(); save(); await calUpload(); }
export async function calDisable() {
  const t = settings.calToken; settings.calToken = ""; save();
  if (t) await fetch(`${bridgeUrl()}/api/cal/${t}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remove: true }) }).catch(() => {});
}
let calTimer = null;
export function calSoon() { clearTimeout(calTimer); calTimer = setTimeout(() => calUpload().catch(() => {}), 1500); }

// ---------------------------------------------------------------- read-only links
export async function makeLink({ name, location = true, days = null }) {
  const r = await api.req("/api/share", { method: "POST", body: JSON.stringify({ vin: settings.vin, name, location, days }) });
  const link = { token: r.token, name, location, created: new Date().toISOString(), expires: days ? new Date(Date.now() + days * 864e5).toISOString() : null };
  settings.shares = [...(settings.shares || []), link]; save();
  return link;
}
export async function revokeLink(t) {
  await fetch(`${bridgeUrl()}/api/share/${t}/revoke`, { method: "POST" }).catch(() => {});
  settings.shares = (settings.shares || []).filter((x) => x.token !== t); save();
}
export const viewUrl = (t) => `${location.href.split("#")[0]}#/shared/${t}?b=${encodeURIComponent(bridgeUrl())}`;
export const dataUrl = (t) => `${bridgeUrl()}/api/share/${t}`;
/** Signing out switches everything off on the bridge too. */
export async function forgetAll() {
  await Promise.all([calDisable().catch(() => {}), ...(settings.shares || []).map((x) => revokeLink(x.token).catch(() => {}))]);
}
