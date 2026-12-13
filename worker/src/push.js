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

export const EVENTS = ["charged", "stopped", "unlocked", "low", "moved", "open", "unlockedNight", "plugTonight", "cabinReady", "chargeStarted", "chargeSlow", "service", "key", "weekly", "storm", "farHome", "docs", "leaveSoon", "tripStop", "chargedTo"];

// local clock in the person's time zone
function local(ms, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", hour12: false, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    const h = Number(p.hour) % 24;
    return { day: `${p.year}-${p.month}-${p.day}`, wd: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday), h, m: Number(p.minute), hm: h * 60 + Number(p.minute) };
  } catch { return local(ms, "UTC"); }
}
const inWindow = (hm, from, to) => (from <= to ? hm >= from && hm < to : hm >= from || hm < to);
const toMin = (t, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : d; };
const metres = (a, b) => { const R = 6371e3, r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * R; };

/** What changed since the last check, as notifications. Pure, so it can be tested.
 *  ctx: { at (ms), prefs: { tz, nightFrom, nightTo, plugPct, plugAt, away }, facts: { serviceDue } } */
export function detect(prev, now, events, name = "Your car", ctx = {}) {
  const out = [], flags = { ...(prev?.flags || {}) };
  const on = (e) => events.includes(e);
  const at = ctx.at ?? Date.now(), pr = ctx.prefs || {}, L = local(at, pr.tz);
  const night = inWindow(L.hm, toMin(pr.nightFrom, 23 * 60), toMin(pr.nightTo, 6 * 60));
  if (prev && prev.charging && !now.charging) {
    const target = now.targetPct ?? prev.targetPct ?? 100;
    if (now.socPct != null && now.socPct >= target - 2) { if (on("charged")) out.push({ title: `Charged · ${now.socPct} %${now.rangeKm != null ? ` · ${now.rangeKm} km` : ""}`, body: `${name} is ready to go.`, tag: "charge" }); }
    else if (now.pluggedIn && on("stopped")) out.push({ title: `Charging stopped · ${now.socPct ?? "?"} %`, body: `${name} is still plugged in. Check the charger or the cable.`, tag: "charge", urgent: true });
  }
  // a level you picked (like 80 % when you're waiting to leave), while it carries on charging
  const ap = Number(pr.alertPct);
  if (ap > 0 && on("chargedTo") && now.charging && now.socPct >= ap && prev?.socPct != null && prev.socPct < ap && (now.targetPct ?? 100) > ap + 2)
    out.push({ title: `${ap} % reached${now.rangeKm != null ? ` · ${now.rangeKm} km` : ""}`, body: `${name} is still charging to ${now.targetPct ?? 100} %.`, tag: "charge" });
  // charging started, and charging much slower than usual (AC)
  if (prev && !prev.charging && now.charging && on("chargeStarted"))
    out.push({ title: `Charging${now.socPct != null ? ` · ${now.socPct} %` : ""}${now.powerKw ? ` · ${now.powerKw} kW` : ""}`, body: `${name} started charging.`, tag: "charge" });
  const kws = (prev?.kws || []).slice(-12);
  if (now.charging && now.powerKw > 0 && now.chargeType !== "DC") {
    const usual = kws.length >= 3 ? [...kws].sort((a, b) => a - b)[kws.length >> 1] : null;
    if (usual >= 3 && now.powerKw < usual * 0.5 && prev?.charging && now.socPct < 95 && !flags.slow) {
      if (on("chargeSlow")) out.push({ title: `Slow charging · ${now.powerKw} kW`, body: `${name} usually charges at about ${usual} kW here. Check the charger or the cable.`, tag: "charge" });
      flags.slow = true;
    }
    if (now.powerKw >= 1) kws.push(now.powerKw);
  }
  if (!now.charging) flags.slow = false;
  // unlocked on two checks in a row (so not while you're getting in), once per unlock
  if (now.locked === false && prev?.locked === false && !flags.unlocked) { if (on("unlocked")) out.push({ title: `Unlocked · ${name}`, body: "Unlocked for a while. Lock it in the app.", tag: "lock", urgent: true }); flags.unlocked = true; }
  if (now.locked !== false) flags.unlocked = false;
  // unlocked at night: once a night
  if (now.locked === false && night && flags.nightLock !== L.day && !now.inMotion) {
    if (on("unlockedNight")) out.push({ title: `Unlocked tonight · ${name}`, body: "Lock it in the app before you go to sleep.", tag: "lock", urgent: true });
    flags.nightLock = L.day;
  }
  // something left open (doors, windows, boot, bonnet) on two checks in a row, while parked
  const open = now.open || [], wasOpen = prev?.open || [];
  const still = open.filter((x) => wasOpen.includes(x));
  if (still.length && !now.inMotion && !flags.open) { if (on("open")) out.push({ title: `Open · ${still.join(", ")}`, body: `${name} has been left open for a while.`, tag: "open", urgent: true }); flags.open = true; }
  if (!open.length) flags.open = false;
  // moved while parked: at night, or any time in Away mode
  if (prev?.lat != null && now.lat != null && (night || pr.away) && metres(prev, now) > 300 && on("moved")) {
    out.push({ title: `Moving · ${Math.round(metres(prev, now) / 100) / 10} km`, body: `It moved ${Math.round(metres(prev, now) / 100) / 10} km${now.address ? ` and is near ${now.address}` : ""}.${pr.away ? "" : " If that's you, ignore this."}`, tag: "moved", urgent: true });
  }
  // cabin ready: climate on and its ready time passed
  if (now.climateOn && now.readyAt && Date.parse(now.readyAt) <= at && !flags.cabin) {
    if (on("cabinReady")) out.push({ title: `Cabin ready${now.targetC != null ? ` · ${now.targetC} °C` : ""}`, body: `${name} is ready to drive.`, tag: "climate" });
    flags.cabin = true;
  }
  if (!now.climateOn) flags.cabin = false;
  if (now.socPct != null && now.socPct <= 20 && !now.pluggedIn && !flags.low) { if (on("low")) out.push({ title: `Battery low · ${now.socPct} %${now.rangeKm != null ? ` · ${now.rangeKm} km` : ""}`, body: `${name} needs charging soon.`, tag: "low" }); flags.low = true; }
  if (now.socPct != null && now.socPct > 25) flags.low = false;
  // plug in tonight: once a day, from the chosen time
  const plugPct = Number(pr.plugPct) || 40;
  if (L.hm >= toMin(pr.plugAt, 20 * 60) && L.h < 24 && flags.plug !== L.day && now.socPct != null) {
    if (now.socPct < plugPct && !now.pluggedIn && on("plugTonight")) out.push({ title: `Plug in tonight? · ${now.socPct} %`, body: `${name} has ${now.rangeKm != null ? `${now.rangeKm} km` : "this much"} left.`, tag: "plug" });
    flags.plug = L.day;
  }
  // service due in 30 days (the app tells the bridge the date), and the API key running out
  const due = ctx.facts?.serviceDue ? Date.parse(ctx.facts.serviceDue) : null;
  if (due && due - at < 30 * 864e5 && due > at - 864e5 && flags.service !== ctx.facts.serviceDue) {
    if (on("service")) out.push({ title: "Service due soon", body: `${name}'s inspection is due ${new Date(due).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: pr.tz || "UTC" })}.`, tag: "service" });
    flags.service = ctx.facts.serviceDue;
  }
  const kx = now.keyExpiresAt ? Date.parse(now.keyExpiresAt) : null;
  for (const [d, f] of [[14, "key14"], [2, "key2"]]) if (kx && kx - at < d * 864e5 && kx > at && !flags[f]) {
    if (on("key")) out.push({ title: "Your Škoda API key expires soon", body: `It stops working ${new Date(kx).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: pr.tz || "UTC" })}. Make a new one in the MyŠkoda app and paste it in mySkoda's Settings.`, tag: "key" });
    flags[f] = true;
  }
  // storm or hail on its way where the car is parked (Open-Meteo, looked up every few hours)
  if (now.storm && flags.storm !== L.day && !now.inMotion) {
    if (on("storm")) out.push({ title: now.storm.hail ? "Hail expected near the car" : "Storm expected near the car", body: `${now.storm.when}${now.storm.gust ? `, gusts up to ${now.storm.gust} km/h` : ""}. Park under cover if you can.`, tag: "storm", urgent: true });
    flags.storm = L.day;
  }
  // low battery far from home: not enough range to get back with some to spare
  const home = pr.home;
  if (home?.lat != null && now.lat != null && now.rangeKm != null && !now.charging) {
    const km = (metres(home, now) * 1.3) / 1000;
    const short = km > 5 && now.rangeKm < km + 20;
    if (short && !flags.far) { if (on("farHome")) out.push({ title: `Charge before home · ${now.rangeKm} km left`, body: `About ${Math.round(km)} km to get home.`, tag: "far", urgent: true }); flags.far = true; }
    if (!short) flags.far = false;
  }
  // documents (insurance, registration, inspection) expiring in two weeks
  for (const d of (ctx.facts?.docs || []).slice(0, 20)) {
    const t = Date.parse(d.expires), f = `doc:${d.name}:${d.expires}`;
    if (t && t - at < 14 * 864e5 && t > at - 864e5 && !flags[f]) {
      if (on("docs")) out.push({ title: `${d.name} expires soon`, body: `It runs out ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: pr.tz || "UTC" })}.`, tag: "docs" });
      flags[f] = true;
    }
  }
  // Sunday evening: the week in one line (km from the odometer)
  const week = { ...(prev?.week || {}) };
  if (now.odo != null && (week.odo == null || (L.wd === 0 && week.day !== L.day && L.h < 12))) { week.odo = now.odo; week.day = L.day; }
  if (L.wd === 6 && L.h >= 19 && flags.weekly !== L.day && week.odo != null && now.odo != null) {
    if (on("weekly")) out.push({ title: "Your week", body: `${Math.max(0, now.odo - week.odo)} km this week. ${name} is at ${now.socPct ?? "?"} %${now.rangeKm != null ? `, ${now.rangeKm} km range` : ""}.`, tag: "weekly" });
    flags.weekly = L.day;
  }
  // on a watch, one alert reads better than two: unlocked and left open together become one
  const lockI = out.findIndex((m) => m.tag === "lock"), openI = out.findIndex((m) => m.tag === "open");
  if (lockI >= 0 && openI >= 0) {
    const what = out[openI].title.replace(/^Open · /, "");
    out[lockI] = { title: `Unlocked and open · ${what}`, body: `${name} is unlocked and ${what} ${/,/.test(what) ? "are" : "is"} open. Lock it in the app.`, tag: "lock", urgent: true };
    out.splice(openI, 1);
  }
  return { out, state: { charging: now.charging, locked: now.locked, socPct: now.socPct, rangeKm: now.rangeKm ?? null, targetPct: now.targetPct, open, lat: now.lat ?? prev?.lat ?? null, lon: now.lon ?? prev?.lon ?? null, kws, week, flags } };
}

/** Reminders and scheduled charge limits: no request to Škoda unless a limit is due. */
export function dueJobs(rec, at, lastRun) {
  const jobs = [], pr = rec.prefs || {}, from = lastRun ?? at - 5 * 60e3;
  if (rec.parking?.endsAt) { const t = Date.parse(rec.parking.endsAt) - 10 * 60e3; if (t <= at) jobs.push({ kind: "parking" }); }
  for (const r of rec.limits || []) {
    let when = null;
    if (r.at) when = Date.parse(r.at);
    else if (Array.isArray(r.days) && r.time) {
      // the most recent weekly slot at or before now
      const L = local(at, pr.tz), mins = toMin(r.time, null);
      for (let back = 0; back < 7 && when == null; back++) {
        const wd = (L.wd - back + 7) % 7;
        if (!r.days.includes(wd)) continue;
        const t = at - ((back * 1440 + L.hm - mins) * 60e3);
        if (t <= at) when = t;
      }
    }
    if (when != null && when <= at && when > from && when > at - 36e5) jobs.push({ kind: "limit", rule: r });
  }
  // a saved trip leaving soon: whether today's battery needs the planned charging stop, 15 minutes before
  if ((rec.events || []).includes("tripStop")) for (const t of rec.trips || []) {
    const due = Date.parse(t.when) - 15 * 60e3;
    if (due <= at && due > at - 30 * 60e3 && !(rec.tripSent || []).includes(t.id + t.when)) jobs.push({ kind: "tripStop", trip: t });
  }
  // an automatic trip: 4 hours before leaving, check again and raise the limit if the forecast or your driving needs more
  for (const t of rec.trips || []) {
    if (!t.auto) continue;
    const due = Date.parse(t.when) - 4 * 36e5;
    if (due <= at && due > at - 30 * 60e3 && !(rec.topSent || []).includes(t.id + t.when)) jobs.push({ kind: "tripTopUp", trip: t });
  }
  // your usual departure on this weekday, learned from your trips: a heads-up 20 minutes before, once a day
  const hab = (rec.events || []).includes("leaveSoon") && pr.habits ? pr.habits[String(local(at, pr.tz).wd)] : null;
  if (hab) {
    const L = local(at, pr.tz), t = toMin(hab, null) - 20;
    if (t != null && L.hm >= t && L.hm < t + 10 && rec.leaveDay !== L.day) jobs.push({ kind: "leave", time: hab, day: L.day });
  }
  return jobs;
}
const subKey = async (endpoint) => "sub:" + b64u.encode(await crypto.subtle.digest("SHA-256", enc.encode(endpoint))).slice(0, 32);

export function validSub(s) {
  try { return s && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1024 && b64u.decode(s.keys.p256dh).length === 65 && b64u.decode(s.keys.auth).length === 16; }
  catch { return false; }
}

const clean = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keys.includes(k)));
// ---- weather along a saved trip's road, at the time it passes each point (same rules as the app's planner)
export function hazardsOf(h) {
  const out = [], code = h.code ?? 0;
  if ((h.snow ?? 0) > 0.1 || [71, 73, 75, 77, 85, 86].includes(code)) out.push({ k: "snow", t: "Snow", bad: true });
  else if ([56, 57, 66, 67].includes(code) || (h.temp != null && h.temp <= 1 && (h.rain ?? 0) > 0.1)) out.push({ k: "ice", t: "Ice risk", bad: true });
  if ([95, 96, 99].includes(code)) out.push({ k: "storm", t: "Thunderstorm", bad: true });
  else if ((h.rain ?? 0) >= 4 || [65, 82].includes(code)) out.push({ k: "rain", t: "Heavy rain" });
  if ((h.gust ?? 0) >= 60) out.push({ k: "wind", t: `Strong wind (gusts ${Math.round(h.gust)} km/h)`, bad: h.gust >= 80 });
  if ([45, 48].includes(code) || (h.vis != null && h.vis < 1000)) out.push({ k: "fog", t: "Fog" });
  return out;
}
// The same rules as the app's planner (app/src/lib/routeWeather.js): the climate keeping the cabin at the trip's
// temperature, a cold battery, rain and headwind; baseTemp: the temperature the usual consumption was measured at.
export function climateKw(outside, cabin = 21, heatPump = false) {
  if (outside == null) return 0.3;
  // a heat pump moves heat instead of making it: about half the draw in mild cold, less of a saving in a hard frost
  if (outside < cabin - 3) return 0.3 + (Math.min(3.5, 0.3 + 0.13 * (cabin - 3 - outside)) - 0.3) * (heatPump ? (outside >= 0 ? 0.5 : outside >= -10 ? 0.5 - outside * 0.03 : 0.8) : 1);
  if (outside > cabin + 3) return Math.min(2, 0.3 + 0.08 * (outside - cabin - 3));
  return 0.3;
}
export function weatherFactor(hours, baseTemp = null, o = null) {
  if (!hours.length) return 1;
  const avg = (f) => hours.reduce((a, h) => a + (f(h) || 0), 0) / hours.length;
  const temp = avg((h) => h.temp);
  let cold;
  if (o?.kmh > 0 && o?.cons > 0) {
    const per100 = (t, cabin) => (climateKw(t, cabin, !!o.heatPump) / o.kmh) * 100;
    // climate off for the trip: nothing drawn, while your usual consumption still had it in
    const hvac = (o.off ? 0 : avg((h) => per100(h.temp, o.cabin ?? 21))) - per100(baseTemp ?? 15, 21);
    const battery = Math.max(0, 10 - temp) * 0.004 - (baseTemp != null ? Math.max(0, 10 - baseTemp) * 0.004 : 0);
    cold = Math.max(-0.15, hvac / o.cons + battery);
  } else {
    const chill = (t) => Math.min(0.35, Math.max(0, 15 - t) * 0.013);
    cold = Math.max(-0.15, chill(temp) - (baseTemp != null ? chill(baseTemp) : 0));
  }
  const wet = avg((h) => ((h.rain ?? 0) > 0.5 ? 1 : 0)) * 0.06;
  const head = avg((h) => (h.wind != null && h.wdir != null && h.dir != null ? h.wind * Math.cos(((h.wdir - h.dir) * Math.PI) / 180) : 0));
  return Math.max(0.85, 1 + Math.min(0.45, cold + wet + Math.max(0, head - 10) * 0.005));
}
/** What a saved trip needs now: the app's plan with the weather checked again, and never less than the car's own
 *  range estimate says (it follows how you've been driving lately and the cold), plus your spare. */
export function tripNeed(t, state, w) {
  if (t.reservePct == null) return t.needPct;
  const app = t.drivePct != null ? t.drivePct * (w?.factor ?? 1) : null;
  const kpp = state?.rangeKm > 0 && state?.socPct >= 15 ? state.rangeKm / state.socPct : null;
  const car = kpp && t.km > 0 ? t.km / kpp : null;
  const drive = Math.max(app ?? 0, car ?? 0);
  return drive > 0 ? Math.ceil(drive + t.reservePct) : t.needPct;
}
export const limitFor = (needPct) => Math.min(100, Math.max(50, Math.ceil(needPct / 10) * 10));
export async function routeWeatherNow(pts, departMs, fetcher = fetch, baseTemp = null, o = null) {
  const qs = new URLSearchParams({ latitude: pts.map((p) => p.lat).join(","), longitude: pts.map((p) => p.lon).join(","),
    hourly: "temperature_2m,rain,snowfall,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility", forecast_days: "3", timezone: "GMT" });
  const r = await fetcher("https://api.open-meteo.com/v1/forecast?" + qs, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  let data = await r.json(); if (!Array.isArray(data)) data = [data];
  const hours = pts.map((p, i) => {
    const H = data[i]?.hourly; if (!H) return null;
    const at = departMs + p.min * 60e3;
    let j = 0; for (let k = 1; k < H.time.length; k++) if (Math.abs(Date.parse(H.time[k] + "Z") - at) < Math.abs(Date.parse(H.time[j] + "Z") - at)) j = k;
    return { ...p, temp: H.temperature_2m[j], rain: H.rain[j], snow: H.snowfall[j], code: H.weather_code[j], wind: H.wind_speed_10m[j], wdir: H.wind_direction_10m[j], gust: H.wind_gusts_10m[j], vis: H.visibility?.[j] };
  }).filter(Boolean);
  const hazards = [];
  for (const h of hours) for (const z of hazardsOf(h)) if (!hazards.some((x) => x.k === z.k)) hazards.push({ ...z, from: h });
  return { hours, hazards, factor: weatherFactor(hours, baseTemp, o) };
}

// weekday (0 = Monday) → usual departure "HH:MM"
const cleanHabits = (h) => Object.fromEntries(Object.entries(h || {}).filter(([d, t]) => /^[0-6]$/.test(d) && /^\d{1,2}:\d{2}$/.test(t)));
export async function subscribe(env, { subscription, vin, apiKey, events, name, prefs, facts, limits, parking, trips }) {
  const k = await subKey(subscription.endpoint), old = JSON.parse((await env.NOTIFY.get(k)) || "null");
  const rules = (Array.isArray(limits) ? limits : []).slice(0, 20).map((r) => ({ id: String(r.id || "").slice(0, 40), limit: Math.max(50, Math.min(100, Math.round(Number(r.limit) / 10) * 10)), ...(r.trip ? { trip: String(r.trip).slice(0, 40) } : {}),
    ...(r.at ? { at: new Date(r.at).toISOString() } : { days: (r.days || []).filter((d) => d >= 0 && d < 7), time: /^\d{1,2}:\d{2}$/.test(r.time) ? r.time : "18:00" }), label: String(r.label || "").slice(0, 60) }))
    .filter((r) => r.at ? !isNaN(Date.parse(r.at)) : r.days.length);
  const rec = { sub: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, vin, apiKey,
    events: (events || []).filter((e) => EVENTS.includes(e)), name: String(name || "").slice(0, 40) || null,
    prefs: { ...clean(prefs, ["tz", "nightFrom", "nightTo", "plugPct", "plugAt", "away", "home", "alertPct"]), ...(prefs?.habits ? { habits: cleanHabits(prefs.habits) } : {}) }, facts: clean(facts, ["serviceDue", "docs"]), limits: rules,
    parking: parking?.endsAt && !isNaN(Date.parse(parking.endsAt)) ? { endsAt: new Date(parking.endsAt).toISOString(), note: String(parking.note || "").slice(0, 80) } : null,
    trips: (Array.isArray(trips) ? trips : []).slice(0, 5).filter((t) => t && !isNaN(Date.parse(t.when)) && Number.isFinite(Number(t.needPct)))
      .map((t) => ({ id: String(t.id || "").slice(0, 40), name: String(t.name || "Your trip").slice(0, 60), when: new Date(t.when).toISOString(), needPct: Math.round(Number(t.needPct)),
        drivePct: Number.isFinite(Number(t.drivePct)) && t.drivePct !== null ? Number(t.drivePct) : null, reservePct: Number.isFinite(Number(t.reservePct)) && t.reservePct !== null ? Number(t.reservePct) : null,
        wx: Array.isArray(t.wx) ? t.wx.slice(0, 8).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)).map((p) => ({ lat: p.lat, lon: p.lon, min: Math.round(Number(p.min) || 0), km: Math.round(Number(p.km) || 0), dir: Number(p.dir) || 0, name: p.name ? String(p.name).slice(0, 40) : null })) : null,
        km: Number(t.km) > 0 ? Math.min(5000, Number(t.km)) : null, auto: !!t.auto, baseTemp: Number.isFinite(Number(t.baseTemp)) && t.baseTemp !== null ? Number(t.baseTemp) : null,
        climate: t.climate && Number(t.climate.kmh) > 0 && Number(t.climate.cons) > 0 ? { cabin: Math.max(10, Math.min(30, Number(t.climate.cabin) || 21)), kmh: Math.min(200, Number(t.climate.kmh)), cons: Math.min(60, Number(t.climate.cons)), heatPump: !!t.climate.heatPump, off: !!t.climate.off } : null,
        stop: t.stop?.name ? { name: String(t.stop.name).slice(0, 60), km: Math.round(Number(t.stop.km) || 0) } : null })),
    tripSent: old?.tripSent || [], topSent: old?.topSent || [], charges: old && old.vin === vin ? old.charges || [] : [],
    state: old && old.vin === vin ? old.state : null, lastRun: old?.lastRun ?? null, at: Date.now() };
  await env.NOTIFY.put(k, JSON.stringify(rec));
  return rec;
}
export async function unsubscribe(env, endpoint) { await env.NOTIFY.delete(await subKey(endpoint)); }
export async function getSub(env, endpoint) { const t = await env.NOTIFY.get(await subKey(endpoint)); return t ? JSON.parse(t) : null; }

/** The cron (every 5 minutes): reminders and scheduled limits each time; a look at the car every 15 minutes. */
export async function runChecks(env, look, { act = null, car = true, at = Date.now() } = {}) {
  if (!pushReady(env)) return { checked: 0 };
  let cursor, checked = 0, sent = 0;
  do {
    const page = await env.NOTIFY.list({ prefix: "sub:", cursor });
    for (const k of page.keys) {
      const rec = JSON.parse((await env.NOTIFY.get(k.name)) || "null");
      if (!rec) continue;
      const msgs = [];
      try {
        for (const j of dueJobs(rec, at, rec.lastRun)) {
          if (j.kind === "tripStop") {
            const t = j.trip, soc = rec.state?.socPct;
            // the weather along the road, checked again now: what to watch for, and what it does to the battery
            const w = t.wx?.length ? await routeWeatherNow(t.wx, Date.parse(t.when), fetch, t.baseTemp, t.climate).catch(() => null) : null;
            const needPct = tripNeed(t, rec.state, w);
            const warn = w?.hazards.length ? ` ${w.hazards.slice(0, 2).map((z) => `${z.t} ${z.from.name ? `near ${z.from.name}` : `about ${z.from.km} km in`}`).join("; ")}.` : "";
            if (soc != null) {
              const enough = soc >= needPct, need = needPct > 100 ? "more than a full battery" : `about ${needPct} %${w && w.factor > 1.03 ? " with the weather" : ""}`;
              msgs.push(enough
                ? { title: `${t.name}: no charging stop needed${w?.hazards.some((z) => z.bad) ? " · ⚠︎ weather" : ""}`, body: `${soc} % is enough (the trip needs ${need}).${t.stop ? ` You can skip ${t.stop.name}.` : ""}${warn}`, tag: "trip" }
                : { title: `${t.name}: plan a charging stop${w?.hazards.some((z) => z.bad) ? " · ⚠︎ weather" : ""}`, body: (t.stop ? `Stop at ${t.stop.name}${t.stop.km ? ` after about ${t.stop.km} km` : ""}. You have ${soc} %, the trip needs ${need}.` : `You have ${soc} %, the trip needs ${need}. Pick a stop in the trip planner.`) + warn, tag: "trip" });
            }
            rec.tripSent = [...(rec.tripSent || []), t.id + t.when].slice(-20);
          }
          if (j.kind === "leave") {
            const s = rec.state || {}, out = s.outsideC;
            const bits = [s.socPct != null ? `${s.socPct} %${s.rangeKm != null ? ` (${s.rangeKm} km)` : ""}` : null,
              out != null ? `${Math.round(out)} °C outside${out < 12 ? ": tap to warm the cabin" : out > 26 ? ": tap to cool the cabin" : ""}` : null];
            msgs.push({ title: `Leaving at ${j.time}?${rec.state?.socPct != null ? ` · ${rec.state.socPct} %` : ""}`, body: `${rec.name || "Your car"}${bits[0] ? " has " + bits[0] : ""}.${bits[1] ? " " + bits[1] + "." : ""}`, tag: "leave" });
            rec.leaveDay = j.day;
          }
          if (j.kind === "parking") { msgs.push({ title: "Parking ends in 10 minutes", body: rec.parking.note || "Time to move the car or top up the ticket.", tag: "parking", urgent: true }); rec.parking = null; }
          if (j.kind === "tripTopUp" && act) {
            const t = j.trip, w = t.wx?.length ? await routeWeatherNow(t.wx, Date.parse(t.when), fetch, t.baseTemp, t.climate).catch(() => null) : null;
            const want = limitFor(tripNeed(t, rec.state, w)), set = rec.state?.targetPct;
            if (set != null && want > set) {
              try { await act(rec, "charge_limit", { limit: want }); msgs.push({ title: `Charge limit ${want} % · ${t.name}`, body: `Raised from ${set} %: ${w && w.factor > 1.05 ? "the forecast on the way is colder or wetter than planned" : "your recent driving uses more than planned"}.`, tag: "limit" }); }
              catch (e) { msgs.push({ title: `${t.name}: charge to ${want} %`, body: `Couldn't raise the limit from ${set} %: ${String(e.message || e).slice(0, 100)}`, tag: "limit" }); }
            }
            rec.topSent = [...(rec.topSent || []), t.id + t.when].slice(-20);
          }
          if (j.kind === "limit" && j.rule.trip) {
            // a saved trip's limit: worked out again now, with the forecast and the car's latest range estimate
            const t = (rec.trips || []).find((x) => x.id === j.rule.trip);
            if (t) { const w = t.wx?.length ? await routeWeatherNow(t.wx, Date.parse(t.when), fetch, t.baseTemp, t.climate).catch(() => null) : null; j.rule = { ...j.rule, limit: Math.max(j.rule.limit, limitFor(tripNeed(t, rec.state, w))) }; }
          }
          if (j.kind === "limit" && act) {
            try { await act(rec, "charge_limit", { limit: j.rule.limit }); msgs.push({ title: `Charge limit ${j.rule.limit} %`, body: j.rule.label || "Set by your schedule.", tag: "limit" }); }
            catch (e) { msgs.push({ title: "Couldn't change the charge limit", body: `${j.rule.label ? j.rule.label + ": " : ""}${String(e.message || e).slice(0, 120)}`, tag: "limit" }); }
            if (j.rule.at) rec.limits = rec.limits.filter((r) => !(r.at && r.id === j.rule.id && r.at === j.rule.at));
          }
        }
        rec.lastRun = at;
        if (car && rec.events?.length) {
          const now = await look(rec);
          // weather where the car is: at most every 3 hours
          if (rec.events.includes("storm") && now.lat != null) {
            const wx = rec.wx || {};
            if (!wx.at || at - wx.at > 3 * 36e5) { rec.wx = { at, alert: await stormAhead(now.lat, now.lon, rec.prefs?.tz).catch(() => null) }; }
            now.storm = rec.wx.alert;
          }
          const { out, state } = detect(rec.state, now, rec.events, rec.name || "Your car", { at, prefs: rec.prefs, facts: rec.facts });
          msgs.push(...out); rec.state = state; rec.checked = at; delete rec.error;
          // where the car charges, so the app can tell which charger (and price) each session was
          if (now.charging && now.lat != null) {
            const last = (rec.charges ||= [])[rec.charges.length - 1];
            if (!last || at - last.to > 2 * 36e5 || metres(last, now) > 200) rec.charges.push({ from: at, to: at, lat: now.lat, lon: now.lon, dc: now.chargeType === "DC" });
            else last.to = at;
            rec.charges = rec.charges.slice(-80);
          }
        }
      } catch (e) { rec.error = String(e.message || e).slice(0, 160); }
      let gone = false;
      for (const m of msgs) { const st = await sendPush(env, rec.sub, { ...m, soc: rec.state?.socPct ?? null }); sent++; if (st === 404 || st === 410) { gone = true; break; } }
      if (gone) { await env.NOTIFY.delete(k.name); continue; }
      await env.NOTIFY.put(k.name, JSON.stringify(rec));
      checked++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return { checked, sent };
}

/** Thunderstorm, hail or strong gusts in the next 12 hours (Open-Meteo, free and keyless). */
export async function stormAhead(lat, lon, tz = "UTC") {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=weather_code,wind_gusts_10m&forecast_hours=12&timezone=${encodeURIComponent(tz || "UTC")}`);
  const j = await r.json(), h = j.hourly || {};
  for (let i = 0; i < (h.time || []).length; i++) {
    const code = h.weather_code?.[i], gust = h.wind_gusts_10m?.[i];
    if ([95, 96, 99].includes(code) || gust >= 75) {
      const when = String(h.time[i]).slice(11, 16);
      return { hail: code === 96 || code === 99, gust: gust >= 60 ? Math.round(gust) : null, when: `Around ${when}` };
    }
  }
  return null;
}
