// Sync between your devices through the bridge, end-to-end encrypted: the phone encrypts with a key made from your
// sync code (AES-GCM, PBKDF2 200 000 rounds); the bridge only ever sees ciphertext under an id derived from the code.
// Photos stay on each device (the store takes up to ~120 KB). The API key, sign-in and lock never leave the phone.
import { reactive } from "vue";
import { settings, save, bridgeUrl, safeJson, toast } from "./store.js";

export const sync = reactive({ busy: false, at: Number(localStorage.getItem("myskoda.syncat") || 0) || null, error: "" });
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode() { const r = crypto.getRandomValues(new Uint8Array(20)); return [...r].map((x) => ALPHA[x % 32]).join("").match(/.{4}/g).join("-"); }
const norm = (code) => String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// settings worth syncing (never the key, the sign-in, the lock or this sync itself)
const SYNC_SETTINGS = ["carName", "plate", "priceAc", "priceDc", "batteryKwh", "currency", "nightPrice", "nightStart", "nightEnd", "petrolPrice", "petrolL100", "fuelType", "fuelAuto", "reservePct", "drivEV", "rioGreen", "tollPasses", "speak", "stopMinPct", "stopChargePct", "tripPeople", "tripLuggage", "tripRoof", "tripNoTolls", "heatPump", "tripClimate", "verifyCmds",
  "nightFrom", "nightTo", "plugPct", "plugAt", "limitRules", "networks", "monthBudget", "officialKm", "theme", "notifyEvents", "mapsApp", "goals"];
// not synced: this phone's own bookkeeping and caches, rebuilt on each device (several of them change every time the
// app opens, which would otherwise make every other device take them in, again and again)
const skip = (k) => /^myskoda\.(settings|last\.|syncmeta|syncat|achat\.|chg\.|countries|fuel|tolls\.|said|seenversion|setupLater|chmem|tripmonth\.|score\.|build|building|reloaded|rescued)/.test(k);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i); return (h >>> 0).toString(36) + s.length; };

async function keyFrom(code) {
  const base = await crypto.subtle.importKey("raw", enc.encode(norm(code)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: enc.encode("mySkoda sync v1"), iterations: 200000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}
async function idFrom(code) { return b64u(await crypto.subtle.digest("SHA-256", enc.encode("mySkoda sync id:" + norm(code)))); }
async function key() { return crypto.subtle.importKey("raw", unb64u(settings.syncKey), "AES-GCM", false, ["encrypt", "decrypt"]); }
async function gz(text, mode) { return new Response(new Blob([text]).stream().pipeThrough(mode === "c" ? new CompressionStream("gzip") : new DecompressionStream("gzip"))).arrayBuffer(); }

/** What's on this phone, with when each part last changed. */
function snapshot() {
  const meta = safeJson(localStorage.getItem("myskoda.syncmeta")), now = Date.now(), out = { keys: {} };
  const put = (k, v) => { const h = hash(v); if (meta[k]?.h !== h) meta[k] = { h, at: now }; out.keys[k] = { v, at: meta[k].at }; };
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("myskoda.") && !skip(k)) put(k, stripPhotos(k, localStorage.getItem(k))); }
  put("settings", JSON.stringify(Object.fromEntries(SYNC_SETTINGS.map((k) => [k, settings[k]]))));
  localStorage.setItem("myskoda.syncmeta", JSON.stringify(meta));
  return { out, meta };
}
function stripPhotos(k, v) { if (!/^myskoda\.park\.[^.]+$/.test(k)) return v; const o = safeJson(v); delete o.photo; return JSON.stringify(o); }

async function pull() {
  const r = await (await fetch(`${bridgeUrl()}/api/sync/${settings.syncId}`, { signal: AbortSignal.timeout(20000) })).json();
  if (!r.blob) return null;
  const [iv, ct] = r.blob.split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, await key(), unb64u(ct));
  return JSON.parse(dec.decode(await gz(plain, "d")));
}
async function push(data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), await gz(JSON.stringify(data), "c"));
  const blob = `${b64u(iv)}.${b64u(ct)}`;
  if (blob.length > 124000) throw new Error("Too much to sync: remove some old logs or notes.");
  const r = await fetch(`${bridgeUrl()}/api/sync/${settings.syncId}`, { signal: AbortSignal.timeout(20000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blob }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The bridge didn't take the sync.");
}
/** Newest change wins, part by part; then this phone's newer parts go up. */
export async function syncNow({ quiet = true } = {}) {
  if (!settings.syncId || !settings.syncKey || sync.busy) return;
  sync.busy = true; sync.error = "";
  try {
    const remote = await pull();
    const { out, meta } = snapshot();
    let changed = false, newer = !remote;
    for (const [k, r] of Object.entries(remote?.keys || {})) {
      const mine = out.keys[k];
      if (!mine || r.at > mine.at) {
        if (k === "settings") { Object.assign(settings, safeJson(r.v)); save(); }
        else if (k === "myskoda.park." + (k.split(".")[2] || "") && localStorage.getItem(k)) { const o = safeJson(r.v), photo = safeJson(localStorage.getItem(k)).photo; localStorage.setItem(k, JSON.stringify(photo ? { ...o, photo } : o)); }
        else localStorage.setItem(k, r.v);
        meta[k] = { h: hash(r.v), at: r.at }; out.keys[k] = r; changed = true;
      } else if (mine.at > r.at) newer = true;
    }
    for (const k of Object.keys(out.keys)) if (!remote?.keys?.[k]) newer = true;
    localStorage.setItem("myskoda.syncmeta", JSON.stringify(meta));
    if (newer) await push(out);
    sync.at = Date.now(); localStorage.setItem("myskoda.syncat", String(sync.at));
    // in the background: settings take effect at once, the rest the next time the app opens; it never restarts by itself
    if (changed && !quiet) { toast("Synced: reloading with the newest data", "ok"); setTimeout(() => location.reload(), 900); }
    else if (!quiet) toast("Synced", "ok");
  } catch (e) { sync.error = e.message || "Sync failed"; if (!quiet) toast(sync.error, "bad"); }
  finally { sync.busy = false; }
}
export async function startSync(code) {
  if (norm(code).length < 16) throw new Error("Use the full sync code (20 letters and numbers).");
  const k = await keyFrom(code);
  settings.syncKey = b64u(await crypto.subtle.exportKey("raw", k)); settings.syncId = await idFrom(code); save();
  await syncNow({ quiet: false });
}
export async function stopSync(deleteRemote) {
  if (deleteRemote && settings.syncId) await fetch(`${bridgeUrl()}/api/sync/${settings.syncId}`, { signal: AbortSignal.timeout(20000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remove: true }) }).catch(() => {});
  settings.syncKey = ""; settings.syncId = ""; save(); localStorage.removeItem("myskoda.syncmeta");
}
// keep in step: when the app opens, and when it goes to the background
if (settings.syncId) setTimeout(() => syncNow(), 2500);
document.addEventListener("visibilitychange", () => { if (document.hidden && settings.syncId) syncNow(); });
