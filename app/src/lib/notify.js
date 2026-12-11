// Opt-in notifications. The bridge only offers them when its owner has set them up (KV + VAPID key);
// then it keeps this phone's push address and the API key, and looks at the car every 15 minutes.
import { reactive } from "vue";
import { settings, save, bridgeUrl, api, carName } from "./store.js";

export const EVENT_LABELS = [
  { id: "charged", label: "Charging finished", sub: "When the car reaches its charge limit" },
  { id: "stopped", label: "Charging stopped early", sub: "Stopped below the limit while still plugged in" },
  { id: "unlocked", label: "Left unlocked", sub: "Unlocked for 15 minutes or more" },
  { id: "low", label: "Battery low", sub: "20 % or less and not plugged in" },
];
export const N = reactive({ available: false, checked: false, on: false, busy: false, error: "", lastCheck: null });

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
    info = await (await fetch(bridgeUrl() + "/api/notify")).json();
    N.available = !!info.available;
    if (N.available && !pushBlocker()) {
      const sub = await (await reg()).pushManager.getSubscription();
      if (sub && api) {
        const st = await api.req("/api/notify/status", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) });
        N.on = !!st.subscribed; N.lastCheck = st.checked; N.error = st.error || "";
        if (st.subscribed && st.events) { settings.notifyEvents = st.events; save(); }
      } else N.on = false;
    }
  } catch { N.available = false; }
  N.checked = true;
}
const events = () => (settings.notifyEvents?.length ? settings.notifyEvents : ["charged", "stopped", "unlocked"]);

async function send(sub) {
  await api.req("/api/notify/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON(), vin: settings.vin, events: events(), name: carName() }) });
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
