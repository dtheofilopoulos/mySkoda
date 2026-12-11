// Opt-in push notifications: Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) with WebCrypto only.
// Storage: the Durable Object bound as NOTIFY_DO (created on deploy by wrangler.toml), or a KV namespace bound as NOTIFY.
// The VAPID key is made on first use and kept there (or set your own as the secret VAPID_JWK). VAPID_SUBJECT is optional.

const enc = new TextEncoder();
export const b64u = {
  encode: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  decode: (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0)),
};
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** The storage notifications use: a KV-like get/put/delete/list over the Durable Object (or a KV namespace). */
export function withStore(env) {
  if (!env || env.NOTIFY || !env.NOTIFY_DO) return env;
  const stub = env.NOTIFY_DO.get(env.NOTIFY_DO.idFromName("notify"));
  const call = async (op, args) => (await stub.fetch("https://notify/", { method: "POST", body: JSON.stringify({ op, ...args }) })).json();
  return { ...env, NOTIFY: {
    get: async (key) => (await call("get", { key })).value ?? null,
    put: async (key, value) => { await call("put", { key, value }); },
    delete: async (key) => { await call("delete", { key }); },
    list: ({ prefix }) => call("list", { prefix }),
  } };
}
/** The Durable Object behind it: one small key-value store (subscriptions and the VAPID key). */
export class Notifier {
  constructor(state) { this.storage = state.storage; }
  async fetch(req) {
    const b = await req.json(), st = this.storage;
    let out = {};
    if (b.op === "get") out = { value: (await st.get(b.key)) ?? null };
    else if (b.op === "put") await st.put(b.key, String(b.value));
    else if (b.op === "delete") await st.delete(b.key);
    else if (b.op === "list") out = { keys: [...(await st.list({ prefix: b.prefix || "" })).keys()].map((name) => ({ name })), list_complete: true };
    return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
  }
}

export function pushReady(env) { return !!(env && env.NOTIFY); }

let vapidCache = null;
/** The bridge's own VAPID key: VAPID_JWK if set, else made once and kept in the store. */
async function vapidJwk(env) {
  if (vapidCache) return vapidCache;
  let jwk = env.VAPID_JWK ? (typeof env.VAPID_JWK === "string" ? JSON.parse(env.VAPID_JWK) : env.VAPID_JWK) : JSON.parse((await env.NOTIFY.get("vapid")) || "null");
  if (!jwk) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const made = await crypto.subtle.exportKey("jwk", pair.privateKey);
    jwk = { kty: "EC", crv: "P-256", d: made.d, x: made.x, y: made.y };
    // two first requests at once: keep whichever was stored first
    const again = JSON.parse((await env.NOTIFY.get("vapid")) || "null");
    if (again) jwk = again; else await env.NOTIFY.put("vapid", JSON.stringify(jwk));
  }
  if (jwk?.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d || !jwk.x || !jwk.y) throw new Error("the VAPID key must be a private P-256 JWK");
  return (vapidCache = jwk);
}
/** The public key the browser needs (applicationServerKey), uncompressed point, base64url. */
export async function vapidPublic(env) { const j = await vapidJwk(env); return b64u.encode(concat(new Uint8Array([4]), b64u.decode(j.x), b64u.decode(j.y))); }
export const _resetVapid = () => { vapidCache = null; };

async function vapidAuth(env, endpoint) {
  const jwk = await vapidJwk(env);
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: jwk.d, x: jwk.x, y: jwk.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u.encode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u.encode(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: env.VAPID_SUBJECT || "mailto:mySkoda@users.noreply.github.com" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u.encode(sig)}, k=${await vapidPublic(env)}`;
}

async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

/** Encrypts one message for one subscription (RFC 8291, aes128gcm, a single record). */
export async function encryptPayload(sub, text, { salt = crypto.getRandomValues(new Uint8Array(16)), local = null } = {}) {
  const uaPublic = b64u.decode(sub.keys.p256dh), auth = b64u.decode(sub.keys.auth);
  const pair = local || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, pair.privateKey, 256));
  const ikm = await hkdf(auth, secret, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const data = concat(enc.encode(text), new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, data));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPublic.length;
  return concat(head, asPublic, ct);
}

/** Sends one notification. Returns the push service's status (404/410 = the subscription is gone). */
export async function sendPush(env, sub, msg) {
  const body = await encryptPayload(sub, JSON.stringify(msg));
  const r = await fetch(sub.endpoint, { method: "POST", body, headers: { Authorization: await vapidAuth(env, sub.endpoint),
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "21600", Urgency: msg.urgent ? "high" : "normal" } });
  return r.status;
}

export const EVENTS = ["charged", "stopped", "unlocked", "low"];

/** What changed since the last check, as notifications. Pure, so it can be tested. */
export function detect(prev, now, events, name = "Your car") {
  const out = [], flags = { ...(prev?.flags || {}) };
  const on = (e) => events.includes(e);
  if (prev && prev.charging && !now.charging) {
    const target = now.targetPct ?? prev.targetPct ?? 100;
    if (now.socPct != null && now.socPct >= target - 2) { if (on("charged")) out.push({ title: `${name} is charged`, body: `${now.socPct} %${now.rangeKm != null ? ` · ${now.rangeKm} km range` : ""}.`, tag: "charge" }); }
    else if (now.pluggedIn && on("stopped")) out.push({ title: "Charging stopped", body: `${name} stopped at ${now.socPct ?? "?"} % and is still plugged in.`, tag: "charge", urgent: true });
  }
  // unlocked on two checks in a row (so not while you're getting in), once per unlock
  if (now.locked === false && prev?.locked === false && !flags.unlocked) { if (on("unlocked")) out.push({ title: `${name} is unlocked`, body: "It has been unlocked for a while. Lock it in the app.", tag: "lock", urgent: true }); flags.unlocked = true; }
  if (now.locked !== false) flags.unlocked = false;
  if (now.socPct != null && now.socPct <= 20 && !now.pluggedIn && !flags.low) { if (on("low")) out.push({ title: "Battery low", body: `${name} is at ${now.socPct} %${now.rangeKm != null ? ` (${now.rangeKm} km)` : ""}.`, tag: "low" }); flags.low = true; }
  if (now.socPct != null && now.socPct > 25) flags.low = false;
  return { out, state: { charging: now.charging, locked: now.locked, socPct: now.socPct, targetPct: now.targetPct, flags } };
}

const subKey = async (endpoint) => "sub:" + b64u.encode(await crypto.subtle.digest("SHA-256", enc.encode(endpoint))).slice(0, 32);

export function validSub(s) {
  try { return s && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1024 && b64u.decode(s.keys.p256dh).length === 65 && b64u.decode(s.keys.auth).length === 16; }
  catch { return false; }
}

export async function subscribe(env, { subscription, vin, apiKey, events, name }) {
  const rec = { sub: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, vin, apiKey,
    events: (events || []).filter((e) => EVENTS.includes(e)), name: String(name || "").slice(0, 40) || null, state: null, at: Date.now() };
  await env.NOTIFY.put(await subKey(subscription.endpoint), JSON.stringify(rec));
  return rec;
}
export async function unsubscribe(env, endpoint) { await env.NOTIFY.delete(await subKey(endpoint)); }
export async function getSub(env, endpoint) { const t = await env.NOTIFY.get(await subKey(endpoint)); return t ? JSON.parse(t) : null; }

/** The cron: one look at each subscribed car (shared with the app's cache), then any notifications. */
export async function runChecks(env, look) {
  if (!pushReady(env)) return { checked: 0 };
  let cursor, checked = 0, sent = 0;
  do {
    const page = await env.NOTIFY.list({ prefix: "sub:", cursor });
    for (const k of page.keys) {
      const rec = JSON.parse((await env.NOTIFY.get(k.name)) || "null");
      if (!rec || !rec.events?.length) continue;
      try {
        const now = await look(rec);
        const { out, state } = detect(rec.state, now, rec.events, rec.name || "Your car");
        let gone = false;
        for (const m of out) { const st = await sendPush(env, rec.sub, m); sent++; if (st === 404 || st === 410) { gone = true; break; } }
        if (gone) { await env.NOTIFY.delete(k.name); continue; }
        rec.state = state; rec.checked = Date.now(); delete rec.error;
        await env.NOTIFY.put(k.name, JSON.stringify(rec));
      } catch (e) {
        rec.error = String(e.message || e).slice(0, 160);
        await env.NOTIFY.put(k.name, JSON.stringify(rec));
      }
      checked++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return { checked, sent };
}
