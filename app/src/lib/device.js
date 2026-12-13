// iPhone extras: the battery % on the app icon, and privacy mode.
import { watch } from "vue";
import { settings, save } from "./store.js";

// ---------------------------------------------------------------- badge
/** The service worker reads this to badge the icon from notifications too. */
async function badgePref(on) { try { await (await caches.open("myskoda-prefs")).put("badge", new Response(on ? "1" : "0")); } catch {} }
/** Opening the app means you've seen them: clear the count on the icon. */
async function updateBadge() {
  if (document.hidden) return;
  try { await (await caches.open("myskoda-prefs")).put("unseen", new Response("0")); } catch {}
  navigator.clearAppBadge?.().catch(() => {});
}
document.addEventListener("visibilitychange", updateBadge);
export const badgeSupported = () => "setAppBadge" in navigator;
export async function setBadge(on) {
  settings.badge = on; save(); await badgePref(on);
  // iPhone shows badges only for apps allowed to notify
  if (on && "Notification" in window && Notification.permission === "default") await Notification.requestPermission().catch(() => {});
  updateBadge();
}

// ---------------------------------------------------------------- privacy mode: blur where the car is, plate and VIN
function applyPrivacy() { document.documentElement.classList.toggle("privacy", !!settings.privacy); }
watch(() => settings.privacy, applyPrivacy, { immediate: true });
updateBadge();
badgePref(settings.badge !== false);
