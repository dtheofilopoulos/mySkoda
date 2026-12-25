// Things the bridge keeps for you on request: the calendar feed, read-only links (family, Home Assistant).
// Each is opt-in, has its own random address, and is deleted from the bridge when you switch it off.
import { S, settings, save, bridgeUrl, api, carName, money } from "./store.js";
import { savedTrips, planFor } from "./plans.js";
import { docs, maint, dueOf } from "./garage.js";

const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// ---------------------------------------------------------------- calendar feed
const DAY = 24 * 60;
function calEvents() {
  const out = [], vin = settings.vin, car = carName();
  for (const t of savedTrips().upcoming) {
    const p = planFor(t), leave = Date.parse(t.when), km = Math.round(t.km * (t.round ? 2 : 1));
    const need = !p ? null : p.tooFar ? "Too far for one charge: plan a stop on the way." : p.enough ? `The battery is enough (${p.soc} % now, about ${p.needPct} % needed).` : `Charge to ${p.target} % before you leave (${p.soc} % now).`;
    out.push({ id: `trip-${t.id}`, title: `${car}: ${t.name}`, start: t.when, end: new Date(leave + Math.max(60, Math.round((t.mins || km) * (t.round ? 2 : 1))) * 60e3).toISOString(),
      location: t.name, alarm: 30,
      note: [`${km} km${t.round ? " there and back" : ""}.`, need, t.stop ? `Charging stop: ${t.stop.name}.` : null, t.tolls?.total > 0 ? `Tolls: about ${money(t.tolls.total * (t.round ? 2 : 1))}.` : null, "Planned in mySkoda."].filter(Boolean).join("\n") });
    // when it needs charging: the evening before (or 3 hours before a trip within the day), a reminder to plug in
    if (p && !p.enough && !p.tooFar) {
      const eve = new Date(leave); eve.setDate(eve.getDate() - 1); eve.setHours(20, 0, 0, 0);
      const at = eve.getTime() > Date.now() ? eve.getTime() : leave - 3 * 36e5;
      if (at > Date.now() - 36e5) out.push({ id: `plug-${t.id}`, title: `${car}: plug in for ${t.name}`, start: new Date(at).toISOString(), end: new Date(at + 15 * 60e3).toISOString(), alarm: 0,
        note: t.auto ? `mySkoda sets the charge limit to ${p.target} % for you.` : `Charge to ${p.target} %: set the limit in mySkoda › Charging.` });
    }
  }
  const m = S.data?.maintenance;
  if (m?.inspectionDays != null) out.push({ id: `service-${vin}`, allDay: true, title: `${car}: service due`, start: new Date(Date.now() + m.inspectionDays * 864e5).toISOString().slice(0, 10), alarm: 14 * DAY,
    note: [m.inspectionKm != null ? `Or in ${m.inspectionKm} km, whichever comes first.` : null, m.partner?.name ? `Service partner: ${m.partner.name}.` : null].filter(Boolean).join(" ") });
  if (m?.oilDays != null) out.push({ id: `oil-${vin}`, allDay: true, title: `${car}: oil service due`, start: new Date(Date.now() + m.oilDays * 864e5).toISOString().slice(0, 10), alarm: 14 * DAY,
    note: m.oilKm != null ? `Or in ${m.oilKm} km.` : "" });
  for (const d of docs()) if (d.expires) out.push({ id: `doc-${d.id}`, allDay: true, title: `${car}: ${d.name} expires`, start: d.expires, alarm: 14 * DAY, note: d.number || "" });
  for (const r of maint().reminders) { const u = dueOf(r); if (u.date) out.push({ id: `maint-${r.id}`, allDay: true, title: `${car}: ${r.what}`, start: u.date.toISOString().slice(0, 10), alarm: 7 * DAY, note: "" }); }
  return out;
}
/** The feed's https address, for calendars that subscribe by link (Outlook, Google). */
export const calHttps = () => (settings.calToken ? `${bridgeUrl()}/api/cal/${settings.calToken}.ics` : "");
export const outlookUrl = (work) => `https://outlook.${work ? "office" : "live"}.com/calendar/0/addfromweb?url=${encodeURIComponent(calHttps())}&name=${encodeURIComponent(`${carName()} · mySkoda`)}`;
export const googleCalUrl = () => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calUrl())}`;
export const calUrl = () => (settings.calToken ? `${bridgeUrl().replace(/^https:/, "webcal:")}/api/cal/${settings.calToken}.ics` : "");
async function calUpload() {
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
  // kept in the list unless the bridge confirms, so a link never looks off while it still works
  const r = await fetch(`${bridgeUrl()}/api/share/${t}/revoke`, { method: "POST", headers: { "X-Api-Key": settings.apiKey || "" } }).catch(() => null);
  if (!r?.ok) throw new Error("Couldn't switch the link off. Check your connection and API key, then try again.");
  settings.shares = (settings.shares || []).filter((x) => x.token !== t); save();
}
export const viewUrl = (t) => `${location.href.split("#")[0]}#/shared/${t}?b=${encodeURIComponent(bridgeUrl())}`;
export const dataUrl = (t) => `${bridgeUrl()}/api/share/${t}`;
/** Signing out switches everything off on the bridge too. */
export async function forgetAll() {
  await Promise.all([calDisable().catch(() => {}), ...(settings.shares || []).map((x) => revokeLink(x.token).catch(() => {}))]);
}

/** Puts a trip on every read-only link (or takes it off): family sees where you're going, the charging stops and
 *  when you'll arrive, next to the car's live battery and place. Best-effort: a link that's gone is skipped. */
export async function tripToLinks(t, arriveMs) {
  const links = settings.shares || []; if (!links.length || !bridgeUrl()) return;
  const body = !t || !t.when || !arriveMs ? { remove: true } : { name: t.name, km: t.km, leave: t.when, arrive: new Date(arriveMs).toISOString(),
    dest: t.lat != null ? { lat: t.lat, lon: t.lon } : null, stops: (t.stops || []).map((x) => ({ name: x.name, lat: x.lat, lon: x.lon, km: x.km })) };
  await Promise.all(links.map((l) => api.req(`/api/share/${l.token}/trip`, { method: "POST", body: JSON.stringify(body) }).catch(() => {})));
}
