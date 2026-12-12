// iPhone extras: the battery % on the app icon, a Face ID lock, and privacy mode.
import { reactive, watch } from "vue";
import { S, settings, save, toast } from "./store.js";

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

// ---------------------------------------------------------------- Face ID lock (a passkey on this phone; nothing leaves it)
export const lock = reactive({ locked: !!settings.faceLock, busy: false, hiddenAt: 0 });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
export const faceSupported = () => !!(window.PublicKeyCredential && navigator.credentials?.create);
export async function enableLock() {
  if (!faceSupported()) throw new Error("This browser can't use Face ID or Touch ID.");
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "mySkoda" },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "mySkoda lock", displayName: "mySkoda" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000 } });
  if (!cred) throw new Error("Face ID wasn't set up.");
  settings.faceId = b64u(cred.rawId); settings.faceLock = true; save();
}
export function disableLock() { settings.faceLock = false; settings.faceId = ""; save(); lock.locked = false; }
export async function unlock() {
  if (lock.busy) return;
  lock.busy = true;
  try {
    const ok = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: settings.faceId ? [{ type: "public-key", id: unb64u(settings.faceId) }] : [], userVerification: "required", timeout: 60000 } });
    if (ok) lock.locked = false;
  } catch (e) { if (e?.name !== "NotAllowedError") toast(e.message || "Couldn't unlock.", "bad"); }
  finally { lock.busy = false; }
}
// lock again after 5 minutes in the background
document.addEventListener("visibilitychange", () => {
  if (document.hidden) lock.hiddenAt = Date.now();
  else if (settings.faceLock && lock.hiddenAt && Date.now() - lock.hiddenAt > 5 * 60e3) lock.locked = true;
});

// ---------------------------------------------------------------- privacy mode: blur where the car is, plate and VIN
function applyPrivacy() { document.documentElement.classList.toggle("privacy", !!settings.privacy); }
watch(() => settings.privacy, applyPrivacy, { immediate: true });
updateBadge();
badgePref(settings.badge !== false);
