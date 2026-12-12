// Opt-in notifications, reminders and scheduled charge limits. While they're on, the bridge keeps this phone's
// push address and the API key, looks at the car every 15 minutes and runs reminders every 5.
import { reactive } from "vue";
import { S, settings, save, bridgeUrl, api, carName, safeJson } from "./store.js";
import { tripRules, tripNotes } from "./plans.js";
import { saveChargePlaces } from "./spend.js";

export const EVENT_LABELS = [
  { id: "charged", group: "Charging", label: "Charging finished", sub: "When the car reaches its charge limit" },
  { id: "stopped", group: "Charging", label: "Charging stopped early", sub: "Stopped below the limit while still plugged in" },
  { id: "chargedTo", group: "Charging", label: "Reached a level", sub: "While it keeps charging, like 80 % when you're waiting to leave" },
  { id: "chargeStarted", group: "Charging", label: "Charging started", sub: "With the power and the battery %" },
  { id: "chargeSlow", group: "Charging", label: "Charging slower than usual", sub: "Under half the usual power at home" },
  { id: "plugTonight", group: "Charging", label: "Plug in tonight", sub: "An evening reminder when the battery is low" },
  { id: "low", group: "Charging", label: "Battery low", sub: "20 % or less and not plugged in" },
  { id: "farHome", group: "Charging", label: "Low battery far from home", sub: "When the range left is close to the way back" },
  { id: "unlocked", group: "Safety", label: "Left unlocked", sub: "Unlocked for 15 minutes or more" },
  { id: "unlockedNight", group: "Safety", label: "Unlocked at night", sub: "Once a night, during your night hours" },
  { id: "open", group: "Safety", label: "Left open", sub: "A door, window, the boot or bonnet" },
  { id: "moved", group: "Safety", label: "Car moved", sub: "During your night hours, or any time in Away mode" },
  { id: "storm", group: "Safety", label: "Storm or hail coming", sub: "In the next 12 hours where the car is parked" },
  { id: "cabinReady", group: "Climate", label: "Cabin ready", sub: "When climate reaches its temperature" },
  { id: "service", group: "Reminders", label: "Service due", sub: "A month before the inspection date" },
  { id: "key", group: "Reminders", label: "API key expiring", sub: "Two weeks and two days before" },
  { id: "docs", group: "Reminders", label: "Documents expiring", sub: "Two weeks before, from Car documents" },
  { id: "leaveSoon", group: "Your day", label: "Before you usually leave", sub: "20 minutes before, with the battery and the weather. Learned from your trips" },
  { id: "tripStop", group: "Your day", label: "Charging stop coming up", sub: "On a saved trip: when your planned stop is near, or if you can skip it" },
  { id: "weekly", group: "Reminders", label: "Sunday summary", sub: "The week's kilometres, Sunday evening" },
];
export const N = reactive({ available: false, checked: false, on: false, busy: false, error: "", lastCheck: null, limits: [] });

const ios = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
/** Why this phone can't get notifications, or "" when it can. */
export function pushBlocker() {
  if (ios() && !standalone()) return "On iPhone, notifications work once mySkoda is on your Home Screen: Share › Add to Home Screen, then open it from there.";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "This browser can't receive notifications.";
  if (Notification.permission === "denied") return "Notifications are blocked for mySkoda in your phone's settings.";
  return "";
}
const reg = () => navigator.serviceWorker.ready;
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

let info = null;
/** Asks the bridge once whether it offers notifications, and whether this phone is subscribed. */
export async function checkNotify() {
  if (!bridgeUrl() || !settings.apiKey) { N.available = false; N.checked = true; return; }
  try {
    info = await (await fetch(bridgeUrl() + "/api/notify", { signal: AbortSignal.timeout(20000) })).json();
    N.available = !!info.available;
    if (N.available && !pushBlocker()) {
      const sub = await (await reg()).pushManager.getSubscription();
      if (sub && api) {
        const st = await api.req("/api/notify/status", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) });
        N.on = !!st.subscribed; N.lastCheck = st.checked; N.error = st.error || "";
        saveChargePlaces(st.charges);
        if (st.subscribed && st.events) { settings.notifyEvents = st.events; save(); N.limits = st.limits || []; syncNotify(); }
      } else N.on = false;
    }
  } catch { N.available = false; }
  N.checked = true;
}
const events = () => (settings.notifyEvents?.length ? settings.notifyEvents : ["charged", "stopped", "unlocked", "open", "moved", "unlockedNight", "service", "key", "leaveSoon", "tripStop"]);
// new kinds that are on for everyone who already has notifications: added once
if (settings.notifyEvents?.length && !settings.addedDay) { settings.notifyEvents = [...new Set([...settings.notifyEvents, "leaveSoon", "tripStop"])]; settings.addedDay = true; save(); }

/** Everything the bridge works with: your preferences, dates to remind you of, scheduled limits, the parking reminder. */
function payload(sub) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const m = S.data?.maintenance;
  const home = (S.data?.profiles?.profiles || S.plans?.profiles?.profiles || []).find((p) => /home|σπίτι/i.test(p.name || "") && p.lat != null);
  const docs = (safeJson(localStorage.getItem("myskoda.docs." + settings.vin)).list || []).filter((d) => d.expires).map((d) => ({ name: d.name, expires: d.expires }));
  const park = safeJson(localStorage.getItem("myskoda.parkend." + settings.vin));
  return { subscription: sub.toJSON(), vin: settings.vin, events: events(), name: carName(),
    prefs: { tz, nightFrom: settings.nightFrom || "23:00", nightTo: settings.nightTo || "06:00", plugPct: Number(settings.plugPct) || 40, plugAt: settings.plugAt || "20:00",
      away: !!settings.away, alertPct: settings.alertPct || 80, home: home ? { lat: home.lat, lon: home.lon } : null, habits: settings.habits || {} },
    facts: { serviceDue: m?.inspectionDays != null ? new Date(Date.now() + m.inspectionDays * 864e5).toISOString().slice(0, 10) : null, docs },
    limits: [...(settings.limitRules || []), ...tripRules()], trips: tripNotes(), parking: park?.endsAt && Date.parse(park.endsAt) > Date.now() ? park : null };
}
async function send(sub) {
  const r = await api.req("/api/notify/subscribe", { method: "POST", body: JSON.stringify(payload(sub)) });
  N.limits = r.limits || [];
}
let timer = null;
/** Tell the bridge about changes (debounced); does nothing while notifications are off. */
export function syncNotify() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!N.on || !api) return;
    try { const sub = await (await reg()).pushManager.getSubscription(); if (sub) await send(sub); } catch {}
  }, 800);
}
export async function enableNotify() {
  N.busy = true;
  try {
    if ((await Notification.requestPermission()) !== "granted") throw new Error("Allow notifications for mySkoda to switch them on.");
    const r = await reg();
    const sub = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(info.publicKey) }));
    if (!settings.notifyEvents?.length) settings.notifyEvents = events();
    save(); await send(sub); N.on = true; N.error = "";
  } finally { N.busy = false; }
}
export async function disableNotify() {
  N.busy = true;
  try {
    const sub = await (await reg()).pushManager.getSubscription();
    if (sub) { await api.req("/api/notify/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    N.on = false;
  } finally { N.busy = false; }
}
export async function setEvent(id, on) {
  const set = new Set(events()); on ? set.add(id) : set.delete(id);
  settings.notifyEvents = EVENT_LABELS.map((e) => e.id).filter((x) => set.has(x)); save();
  if (!N.on) return;
  if (!settings.notifyEvents.length) return disableNotify();
  const sub = await (await reg()).pushManager.getSubscription();
  if (sub) await send(sub);
}
export const eventOn = (id) => events().includes(id);
export async function testNotify() {
  const sub = await (await reg()).pushManager.getSubscription();
  if (!sub) throw new Error("This phone isn't subscribed.");
  await api.req("/api/notify/test", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) });
}
