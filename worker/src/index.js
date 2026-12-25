import { fuelPrices } from "./fuel.js";
import { withStore, Notifier, b64u, pushReady, vapidPublic, validSub, subscribe, unsubscribe, getSub, sendPush, runChecks, EVENTS } from "./push.js";
/**
 * mySkoda bridge for Cloudflare Workers.
 *
 * Signs in to the MyŠkoda cloud exactly like the MyŠkoda app (Škoda ID, OAuth2 + PKCE),
 * then relays the web app's requests. It stores nothing: the app keeps Škoda's tokens and
 * sends them with every request. When the access token is about to expire, the Worker
 * refreshes it and returns the new tokens in response headers.
 *
 * The sign-in flow and API addresses follow the community `myskoda` library
 * (https://github.com/skodaconnect/myskoda).
 */

export const VERSION = "2.3.0";

const CLIENT_ID = "7f045eee-7003-4379-9968-9355ed2adb06@apps_vw-dilab_com";
const REDIRECT_URI = "myskoda://redirect/login/";
const IDENT = "https://identity.vwgroup.io";
const API = "https://mysmob.api.connect.skoda-auto.cz/api";
const SCOPE = "address badge birthdate cars driversLicense dealers email mileage mbb nationalIdentifier openid phone profession profile vin";
const GARAGE_Q = "connectivityGenerations=MOD1&connectivityGenerations=MOD2&connectivityGenerations=MOD3&connectivityGenerations=MOD4";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

// --------------------------------------------------------------------------- errors

class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const bad = (msg) => new HttpError(400, msg);
const signIn = (msg) => new HttpError(401, msg, { signIn: true });

// --------------------------------------------------------------------------- small helpers

const enc = new TextEncoder();
function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function nonce(n = 16) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const r = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(r, (x) => chars[x % chars.length]).join("");
}
export function jwtExp(token) {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).exp || 0;
  } catch { return 0; }
}
const g = (obj, path, dflt = null) => {
  let cur = obj;
  for (const k of path.split(".")) { if (cur == null) return dflt; cur = cur[k]; }
  return cur ?? dflt;
};
const hhmm = (v) => (typeof v === "string" ? v.slice(0, 5) : null);
function dropNulls(o) {
  if (Array.isArray(o)) return o.map(dropNulls);
  if (o && typeof o === "object") {
    const r = {};
    for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) r[k] = dropNulls(v);
    return r;
  }
  return o;
}
function localIso(d = new Date()) {
  // e.g. 2026-12-10T16:00:00.000+00:00 (the Worker runs in UTC)
  return d.toISOString().replace("Z", "+00:00");
}

// --------------------------------------------------------------------------- sign-in (Škoda ID)

/** Minimal cookie jar for the identity.vwgroup.io redirect chain. */
class Jar {
  constructor() { this.items = []; }
  store(url, headers) {
    const host = new URL(url).hostname;
    const list = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : (headers.get("set-cookie") ? [headers.get("set-cookie")] : []);
    for (const line of list) {
      const [pair, ...attrs] = line.split(";");
      const i = pair.indexOf("=");
      if (i < 1) continue;
      const name = pair.slice(0, i).trim(), value = pair.slice(i + 1).trim();
      let domain = host, hostOnly = true;
      for (const a of attrs) {
        const [k, v] = a.split("=");
        if (k && k.trim().toLowerCase() === "domain" && v) { domain = v.trim().replace(/^\./, ""); hostOnly = false; }
      }
      this.items = this.items.filter((c) => !(c.name === name && c.domain === domain));
      if (value) this.items.push({ name, value, domain, hostOnly });
    }
  }
  header(url) {
    const host = new URL(url).hostname;
    return this.items.filter((c) => (c.hostOnly ? host === c.domain : host === c.domain || host.endsWith("." + c.domain)))
      .map((c) => `${c.name}=${c.value}`).join("; ");
  }
}

async function jarFetch(jar, url, init = {}, follow = true) {
  for (let hops = 0; hops < 15; hops++) {
    const headers = new Headers(init.headers || {});
    headers.set("User-Agent", UA);
    const ck = jar.header(url);
    if (ck) headers.set("Cookie", ck);
    const res = await fetch(url, { ...init, headers, redirect: "manual" });
    jar.store(url, res.headers);
    const loc = res.headers.get("location");
    if (!follow || !loc || res.status < 300 || res.status >= 400) return { res, url };
    const next = new URL(loc, url).toString();
    if (!next.startsWith("http")) return { res, url, location: next };
    url = next;
    init = { method: "GET" };
  }
  throw new Error("Too many redirects during sign-in");
}

export function parseCsrf(html) {
  const pick = (key) => {
    const m = html.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
    return m ? m[1] : null;
  };
  const csrf = pick("csrf_token"), hmac = pick("hmac"), relayState = pick("relayState");
  if (!csrf || !hmac || !relayState) return null;
  return { csrf, hmac, relayState };
}

export async function login(email, password) {
  const jar = new Jar();
  const verifier = nonce();
  const challenge = b64url(await crypto.subtle.digest("SHA-256", enc.encode(verifier)));
  const params = new URLSearchParams({
    client_id: CLIENT_ID, nonce: nonce(), redirect_uri: REDIRECT_URI, response_type: "code",
    scope: SCOPE, code_challenge: challenge, code_challenge_method: "s256", prompt: "login",
  });

  // 1. Start the login: the page carries CSRF, HMAC and relay state.
  let { res } = await jarFetch(jar, `${IDENT}/oidc/v1/authorize?${params}`);
  let state = parseCsrf(await res.text());
  if (!state) throw new HttpError(502, "Škoda's sign-in page changed. Please try again later.");

  // 2. Email.
  const form1 = new URLSearchParams({ relayState: state.relayState, email, hmac: state.hmac, _csrf: state.csrf });
  ({ res } = await jarFetch(jar, `${IDENT}/signin-service/v1/${CLIENT_ID}/login/identifier`, {
    method: "POST", body: form1, headers: { "Content-Type": "application/x-www-form-urlencoded" },
  }));
  const html2 = await res.text();
  state = parseCsrf(html2);
  if (!state) throw signIn("No Škoda ID found for that email.");

  // 3. Password: follow redirects until the app redirect (myskoda://…?code=…).
  const form2 = new URLSearchParams({ relayState: state.relayState, email, password, hmac: state.hmac, _csrf: state.csrf });
  let url = `${IDENT}/signin-service/v1/${CLIENT_ID}/login/authenticate`;
  let init = { method: "POST", body: form2, headers: { "Content-Type": "application/x-www-form-urlencoded" } };
  let code = null;
  for (let hops = 0; hops < 15 && !code; hops++) {
    const { res: r } = await jarFetch(jar, url, init, false);
    const loc = r.headers.get("location");
    if (!loc) throw signIn("Wrong email or password.");
    if (loc.startsWith("myskoda://")) { code = new URL(loc.replace("myskoda://", "https://x/")).searchParams.get("code"); break; }
    if (/terms-and-conditions|consent\/marketing/.test(loc)) {
      throw signIn("Škoda needs you to accept new terms first. Open the MyŠkoda app once, accept them, then try again.");
    }
    if (/[?&]error=|\/error\b/.test(loc)) throw signIn("Wrong email or password.");
    url = new URL(loc, url).toString();
    init = { method: "GET" };
  }
  if (!code) throw signIn("Wrong email or password.");

  // 4. Exchange the code for Škoda tokens.
  const tr = await fetch(`${API}/v1/authentication/exchange-authorization-code?tokenType=CONNECT`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, redirectUri: REDIRECT_URI, verifier }),
  });
  if (!tr.ok) throw new HttpError(502, `Škoda refused the sign-in (HTTP ${tr.status}).`);
  const t = await tr.json();
  return { accessToken: t.accessToken, refreshToken: t.refreshToken };
}

export async function refreshTokens(refreshToken) {
  if (!refreshToken || jwtExp(refreshToken) * 1000 < Date.now() + 60_000) throw signIn("Your sign-in has expired. Please sign in again.");
  const r = await fetch(`${API}/v1/authentication/refresh-token?tokenType=CONNECT`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: refreshToken }),
  });
  if (!r.ok) throw signIn("Your sign-in has expired. Please sign in again.");
  const t = await r.json();
  return { accessToken: t.accessToken, refreshToken: t.refreshToken };
}

// --------------------------------------------------------------------------- Škoda API client

class Skoda {
  constructor(tokens) { this.tokens = tokens; this.changed = false; }
  async token() {
    if (!this.tokens.accessToken || jwtExp(this.tokens.accessToken) * 1000 < Date.now() + 10 * 60_000) {
      this.tokens = await refreshTokens(this.tokens.refreshToken);
      this.changed = true;
    }
    return this.tokens.accessToken;
  }
  async req(method, path, body) {
    const r = await fetch(API + path, {
      method,
      headers: { authorization: `Bearer ${await this.token()}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again.");
    if (!r.ok) {
      let msg = `Škoda answered HTTP ${r.status}`;
      try { const j = JSON.parse(text); msg = j.message || j.title || j.detail || msg; } catch {}
      // Škoda's own trouble: say so plainly
      if (r.status >= 500) msg = `Škoda's servers aren't answering right now (error ${r.status}). Try again in a few minutes.`;
      throw Object.assign(new HttpError(r.status === 404 ? 404 : 502, msg), { upstream: r.status });
    }
    return text ? JSON.parse(text) : null;
  }
  /** A request whose answer is wanted whatever the status: { status, text }. For the beta route sending, which reads Škoda's refusals. */
  async raw(method, path, body) {
    const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${await this.token()}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: (await r.text().catch(() => "")).slice(0, 2000) };
  }
  /** Škoda's charging service (same sign-in, its own host). */
  async chargingPost(path, body) {
    const r = await fetch(CHARGING + path, { method: "POST", body: JSON.stringify(body), headers: { authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json",
      Accept: "application/json", "Accept-Language": "en-US", "X-Brand": "skoda", "X-Device-Timezone": "GMT", "X-Api-Version": "1" } });
    const text = await r.text();
    if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again.");
    if (!r.ok) throw Object.assign(new HttpError(502, r.status >= 500 ? `Škoda's servers aren't answering right now (error ${r.status}). Try again in a few minutes.` : `Škoda's charging service answered ${r.status}`), { upstream: r.status });
    return text ? JSON.parse(text) : {};
  }
  get(p) { return this.req("GET", p); }
  post(p, b) { return this.req("POST", p, b); }
  put(p, b) { return this.req("PUT", p, b); }
}

// --------------------------------------------------------------------------- car details cache

function jwtSub(token) {
  try {
    const p = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).sub || null;
  } catch { return null; }
}
async function sha(text) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}
/** Model, capabilities and picture rarely change: keep them 6 hours, per account and car. */
async function carInfo(api, vin, fresh = false) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const sub = jwtSub(await api.token());
  const key = cache && sub ? new Request(`https://myskoda-cache.invalid/info/${await sha(sub)}/${vin}`) : null;
  if (key && !fresh) {
    const hit = await cache.match(key);
    if (hit) return hit.json();
  }
  const info = await api.get(`/v2/garage/vehicles/${vin}?${GARAGE_Q}`);
  if (key) await cache.put(key, new Response(JSON.stringify(info), { headers: { "Cache-Control": "max-age=21600", "Content-Type": "application/json" } }));
  return info;
}

// --------------------------------------------------------------------------- normalisers (same shapes as the app expects)

const ts = (o) => g(o, "carCapturedTimestamp") || g(o, "timestamp") || null;

export function pickRender(i) {
  // Škoda's own pictures of this car: plain renders first, then layered "composite" renders.
  const renders = i.renders || [];
  const isSide = (v) => /SIDE/i.test(String(v || ""));
  const plain = [...renders.filter((r) => isSide(r.viewPoint)), ...renders].find((r) => r.url);
  if (plain) return plain.url;
  const comps = i.compositeRenders || [];
  const order = ["UNMODIFIED_EXTERIOR_SIDE", "HOME", "UNMODIFIED_EXTERIOR_FRONT"];
  const sorted = [...comps].sort((a, b) => (order.indexOf(a.viewType) + 1 || 99) - (order.indexOf(b.viewType) + 1 || 99));
  for (const c of sorted) {
    const layer = [...(c.layers || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).find((l) => l.url);
    if (layer) return layer.url;
  }
  return null;
}

export function normInfo(i) {
  const render = pickRender(i);
  return {
    vin: i.vin, name: i.name, title: g(i, "specification.title"), model: g(i, "specification.model"),
    modelYear: g(i, "specification.modelYear"), engine: g(i, "specification.engine.type"),
    plate: i.licensePlate || null, software: i.softwareVersion || null, render,
    capabilities: (g(i, "capabilities.capabilities", []) || []).map((c) => c.id).filter(Boolean),
    workshopMode: i.workshopModeEnabled ?? null,
  };
}
export function normStatus(s) {
  const rel = g(s, "overall.reliableLockStatus"), raw = g(s, "overall.locked");
  const locked = rel === "LOCKED" ? true : rel === "UNLOCKED" ? false : raw === "YES" ? true : raw === "NO" ? false : null;
  return { updated: ts(s), locked, lockDetail: raw, doors: g(s, "overall.doors"), windows: g(s, "overall.windows"),
    lights: g(s, "overall.lights"), trunk: g(s, "detail.trunk"), bonnet: g(s, "detail.bonnet"), sunroof: g(s, "detail.sunroof"),
    doorsLocked: g(s, "overall.doorsLocked") };
}
const eng = (e) => e && { type: e.engineType ?? null, fuelPct: e.currentFuelLevelInPercent ?? null, socPct: e.currentSoCInPercent ?? null, km: e.remainingRangeInKm ?? null };
export function normRange(r) {
  return { updated: ts(r), carType: r.carType ?? null, totalKm: r.totalRangeInKm ?? null,
    primary: eng(r.primaryEngineRange) || {}, secondary: eng(r.secondaryEngineRange) || null, adBlueKm: r.adBlueRange ?? null };
}
export function normCharging(c) {
  const m = g(c, "status.battery.remainingCruisingRangeInMeters");
  return { updated: ts(c), state: g(c, "status.state"), socPct: g(c, "status.battery.stateOfChargeInPercent"),
    rangeKm: typeof m === "number" ? Math.round(m / 1000) : null, powerKw: g(c, "status.chargePowerInKw"),
    rateKmh: g(c, "status.chargingRateInKilometersPerHour"), type: g(c, "status.chargeType"),
    minutesToFull: g(c, "status.remainingTimeToFullyChargedInMinutes"), targetPct: g(c, "settings.targetStateOfChargeInPercent"),
    maxCurrent: g(c, "settings.maxChargeCurrentAc"), batteryCare: g(c, "settings.chargingCareMode"),
    autoUnlockPlug: g(c, "settings.autoUnlockPlugWhenCharged"), mode: g(c, "settings.preferredChargeMode"),
    atSavedLocation: c.isVehicleInSavedLocation ?? null };
}
export function normClimate(a) {
  return { updated: ts(a), state: a.state ?? null, targetC: g(a, "targetTemperature.temperatureValue"),
    outsideC: g(a, "outsideTemperature.temperatureValue"), windowHeatingFront: g(a, "windowHeatingState.front"),
    windowHeatingRear: g(a, "windowHeatingState.rear"), seatLeft: g(a, "seatHeatingActivated.frontLeft"),
    seatRight: g(a, "seatHeatingActivated.frontRight"), acAtUnlock: a.airConditioningAtUnlock ?? null,
    withoutExternalPower: a.airConditioningWithoutExternalPower ?? null, readyAt: a.estimatedDateTimeToReachTargetTemperature ?? null,
    plug: a.chargerConnectionState ?? null, camping: g(a, "campingMode.enabled"), campingEndsAt: g(a, "campingMode.endsAt"),
    timers: (a.timers || []).map((t) => ({ id: t.id, enabled: t.enabled, time: t.time, type: t.type, days: t.selectedDays || [] })) };
}
export function normPosition(p) {
  return { updated: ts(p), lat: g(p, "parkingPosition.gpsCoordinates.latitude"), lon: g(p, "parkingPosition.gpsCoordinates.longitude"),
    address: g(p, "parkingPosition.formattedAddress") };
}
export function normMaintenance(m) {
  const r = m.maintenanceReport || {}, p = m.preferredServicePartner;
  return { updated: ts(m), mileageKm: r.mileageInKm ?? null, inspectionDays: r.inspectionDueInDays ?? null, inspectionKm: r.inspectionDueInKm ?? null,
    oilDays: r.oilServiceDueInDays ?? null, oilKm: r.oilServiceDueInKm ?? null,
    partner: p ? { name: p.name, street: g(p, "address.street"), house: g(p, "address.houseNumber"), zip: g(p, "address.zipCode"),
      city: g(p, "address.city"), phone: g(p, "contact.phone"), email: g(p, "contact.email"), url: g(p, "contact.url"),
      lat: g(p, "location.latitude"), lon: g(p, "location.longitude") } : null };
}
export function normHealth(h) {
  return { updated: ts(h), mileageKm: h.mileageInKm ?? null,
    warnings: (h.warningLights || []).map((w) => ({ category: w.category, defects: (w.defects || []).length })) };
}
export function normTrips(t) {
  // Škoda's overall total can lag behind (or read 0) while the day-by-day figures are right.
  const daySum = (t.detailedStatistics || []).reduce((a, d) => a + (Number(d.mileageInKm) || 0), 0);
  const total = Math.max(Number(t.overallMileageInKm) || 0, daySum);
  return { updated: ts(t), vehicleType: t.vehicleType ?? null, totalKm: t.overallMileageInKm == null && !daySum ? null : total, totalMinutes: t.overallTravelTimeInMin ?? null,
    avgSpeed: t.overallAverageSpeedInKmph ?? null, avgFuel: t.overallAverageFuelConsumption ?? null,
    avgElectric: t.overallAverageElectricConsumption ?? null, cost: g(t, "overallCost.totalCost"), currency: g(t, "overallCost.totalCostCurrency"),
    days: (t.detailedStatistics || []).map((d) => ({ date: d.date, km: d.mileageInKm ?? null, minutes: d.travelTimeInMin ?? null,
      speed: d.averageSpeedInKmph ?? null, fuel: d.averageFuelConsumption ?? null, electric: d.averageElectricConsumption ?? null,
      trips: (d.tripIds || []).length })) };
}
export function normConnection(c) {
  return { updated: ts(c), unreachable: c.unreachable ?? null, inMotion: c.inMotion ?? null, ignitionOn: c.ignitionOn ?? null,
    batteryProtection: c.batteryProtectionLimitOn ?? null, softwareUpdate: c.softwareUpdateStatus ?? null };
}

export function normHistory(sessions) {
  return historyFromRows(sessions.map((x) => ({ start: x.startAt, kwh: x.chargedInKWh ?? null, minutes: x.durationInMinutes ?? null, type: x.currentType ?? null })));
}
/** Škoda's newer charging statistics (the service the MyŠkoda app uses): display text plus a CSV with the exact times. */
export function normChargingStats(j) {
  const csv = {};
  if (j?.csvFile) {
    try {
      const text = new TextDecoder().decode(Uint8Array.from(atob(j.csvFile), (c) => c.charCodeAt(0))).replace(/^\uFEFF/, "");
      const rows = text.split(/\r?\n/).filter(Boolean).map((l) => [...l.matchAll(/"((?:[^"]|"")*)"|([^,]+)/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/""/g, '"')));
      const head = rows.shift() || [], i = (n) => head.indexOf(n);
      for (const r of rows) if (r[i("Session ID")]) csv[r[i("Session ID")]] = { start: r[i("Started on")] || null, end: r[i("Ended on")] || null };
    } catch { /* the display times are enough */ }
  }
  const num = (v) => { const m = /(\d+(?:[.,]\d+)?)/.exec(String(v ?? "")); return m ? Number(m[1].replace(",", ".")) : null; };
  const mins = (v) => { const t = String(v ?? ""); const h = /(\d+)\s*h/.exec(t), m = /(\d+)\s*min/.exec(t); return h || m ? (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) : null; };
  // "10/06/2026, 05:14" in GMT (we ask for X-Device-Timezone: GMT)
  const when = (v) => { const m = /(\d{2})\/(\d{2})\/(\d{4}),\s*(\d{1,2}):(\d{2})/.exec(String(v ?? "")); return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4].padStart(2, "0")}:${m[5]}:00Z` : null; };
  const rows = [];
  for (const sec of j?.monthSections || []) for (const e of sec.entries || []) {
    const d = e.details || {}, c = csv[d.sessionId] || {};
    if (d.isActiveSession) continue; // still charging: the dashboard shows it
    rows.push({ start: c.start || when(d.formattedChargingStartTime), end: c.end || when(d.formattedChargingEndTime), kwh: num(d.formattedTotalEnergy ?? e.primaryValue),
      minutes: mins(d.formattedTotalChargingTime ?? e.secondaryValue), activeMinutes: mins(d.formattedActiveChargingTime), type: d.chargingPowerType === "DC" ? "DC" : "AC",
      socStart: num(d.formattedStartSoc), socEnd: num(d.formattedEndSoc) });
  }
  return historyFromRows(rows.filter((r) => r.start));
}
function historyFromRows(rows) {
  const out = rows.sort((a, b) => String(b.start).localeCompare(String(a.start)));
  const months = {};
  for (const r of out) {
    const k = String(r.start || "").slice(0, 7);
    const m = (months[k] ||= { month: k, kwh: 0, sessions: 0, ac: 0, dc: 0 });
    const kwh = r.kwh || 0;
    m.kwh += kwh; m.sessions++; m[r.type === "DC" ? "dc" : "ac"] += kwh;
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return { sessions: out, months: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ ...m, kwh: r1(m.kwh), ac: r1(m.ac), dc: r1(m.dc) })) };
}
const times = (arr) => (arr || []).map((c) => ({ id: c.id, enabled: c.enabled, start: hhmm(c.startTime), end: hhmm(c.endTime) }));
export function normDeparture(d) {
  return { updated: ts(d), firstTimerId: d.firstOccurringTimerId ?? null, minSoc: d.minimumBatteryStateOfChargeInPercent ?? null,
    targetC: g(d, "targetTemperature.celsius"),
    timers: (d.timers || []).map((t) => ({ id: t.id, enabled: t.enabled, time: hhmm(t.time), type: t.type ?? null, days: t.recurringOn || [],
      oneOffDay: t.oneOffDay ?? null, charging: t.charging ?? null, climatisation: t.climatisation ?? null,
      targetSoc: t.targetBatteryStateOfChargeInPercent ?? null, chargingTimes: times(t.preferredChargingTimes) })) };
}
export function normProfiles(p) {
  const cur = p.currentVehiclePositionProfile;
  return { updated: ts(p), currentId: cur ? cur.id : null, nextChargingTime: cur ? hhmm(cur.nextChargingTime) : null,
    currentName: cur?.name ?? null, currentTargetSoc: cur?.targetStateOfChargeInPercent ?? null,
    profiles: (p.chargingProfiles || p.profiles || []).map((x) => ({ id: x.id, name: x.name, lat: g(x, "location.latitude"), lon: g(x, "location.longitude"),
      targetSoc: g(x, "settings.targetStateOfChargeInPercent"), minSoc: g(x, "settings.minBatteryStateOfCharge.minimumBatteryStateOfChargeInPercent"),
      maxCurrent: g(x, "settings.maxChargingCurrent"), autoUnlock: g(x, "settings.autoUnlockPlugWhenCharged"), times: times(x.preferredChargingTimes),
      minSocOn: g(x, "settings.minBatteryStateOfCharge.enabled"),
      timers: (x.timers || []).map((t) => ({ id: t.id, enabled: !!t.enabled, time: hhmm(t.time), type: t.type ?? null, days: t.recurringOn || [], oneOffDay: t.oneOffDay ?? null })) })) };
}

// --------------------------------------------------------------------------- validation

function parseHHMM(v) {
  const m = String(v ?? "").match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) throw bad("time must be HH:MM");
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}
function parsePct(v, lo = 0, hi = 100, step = 10) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi || n % step) throw bad(`percentage must be ${lo}–${hi} in steps of ${step}`);
  return n;
}
function parseDays(v) {
  const days = (v || []).map((d) => String(d).toUpperCase());
  if (!days.length || days.some((d) => !WEEKDAYS.includes(d))) throw bad("pick at least one weekday");
  return WEEKDAYS.filter((d) => days.includes(d));
}
function parseTemp(v) {
  const t = Number(v);
  if (!Number.isFinite(t)) throw bad("temperature required");
  if (t < 16 || t > 30) throw bad("16–30 °C only");
  return Math.round(t * 2) / 2;
}
function parseSpin(v) {
  const s = String(v ?? "");
  if (!/^\d{4}$/.test(s)) throw bad("A 4-digit S-PIN is required");
  return s;
}

// --------------------------------------------------------------------------- features

async function vehicles(api) {
  const garage = await api.get(`/v2/garage?${GARAGE_Q}`);
  const out = [];
  for (const v of garage.vehicles || []) {
    try { out.push(normInfo(await carInfo(api, v.vin, true))); }
    catch { out.push({ vin: v.vin, name: v.name || v.vin, title: v.title || null, capabilities: [] }); }
  }
  return out;
}

async function overview(api, vin, fresh = false) {
  const info = await carInfo(api, vin, fresh);
  const vehicle = normInfo(info);
  const caps = new Set(vehicle.capabilities);
  const has = (...n) => !caps.size || n.some((x) => caps.has(x));
  const parts = {
    status: [`/v2/vehicle-status/${vin}`, normStatus],
    range: [`/v2/vehicle-status/${vin}/driving-range`, normRange],
    health: [`/v1/vehicle-health-report/warning-lights/${vin}`, normHealth],
    maintenance: [`/v3/vehicle-maintenance/vehicles/${vin}`, normMaintenance],
    connection: [`/v2/connection-status/${vin}/readiness`, normConnection],
  };
  if (has("CHARGING", "CHARGING_MEB", "CHARGING_MQB")) parts.charging = [`/v1/charging/${vin}`, normCharging];
  if (has("AIR_CONDITIONING", "AUXILIARY_HEATING", "ACTIVE_VENTILATION")) parts.climate = [`/v2/air-conditioning/${vin}`, normClimate];
  if (has("PARKING_POSITION")) parts.position = [`/v3/maps/positions/vehicles/${vin}/parking`, normPosition];
  const data = { vehicle, errors: {} };
  await Promise.all(Object.entries(parts).map(async ([name, [path, norm]]) => {
    try { data[name] = norm(await api.get(path)); }
    catch (e) { if (e.extra?.signIn) throw e; data[name] = null; data.errors[name] = String(e.message).slice(0, 200); }
  }));
  data.fetched = new Date().toISOString();
  return data;
}

function periodWindow(period, offset, now = new Date()) {
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  if (period === "month") return [new Date(Date.UTC(y, m - offset, 1)), new Date(Date.UTC(y, m - offset + 1, 1))];
  const monday = d - ((now.getUTCDay() + 6) % 7) - 7 * offset;
  return [new Date(Date.UTC(y, m, monday)), new Date(Date.UTC(y, m, monday + 7))];
}

export function tripKm(t) {
  const byOdo = Number(t.endMileageInKm) - Number(t.startMileageInKm);
  return Math.max(Number(t.mileageInKm) || 0, Number.isFinite(byOdo) && byOdo > 0 ? byOdo : 0);
}

/** Merge Škoda's single trips into the summary: per-trip odometer readings are more reliable. */
export function mergeSingleTrips(stats, single) {
  const list = [];
  const dayKm = {};
  for (const day of single?.dailyTrips || []) {
    const date = String(day.date || "").slice(0, 10);
    let sum = 0;
    for (const t of day.trips || []) {
      const km = tripKm(t);
      sum += km;
      list.push({ date, start: t.startTimeUTC || t.startTime || null, end: t.endTimeUTC || t.endTime || null, km,
        minutes: t.travelTimeInMin ?? t.drivingTimeInMin ?? null, from: t.startLocationName || null, to: t.endLocationName || null,
        electric: t.averageElectricConsumption ?? null, fuel: t.averageFuelConsumption ?? null, speed: t.averageSpeedInKmph ?? null,
        socStart: t.startBatteryStateOfChargeInPercent ?? null, socEnd: t.endBatteryStateOfChargeInPercent ?? null, short: !!t.isShortTrip });
    }
    dayKm[date] = Math.max(Number(day.overallMileage) || 0, sum);
  }
  const days = stats.days.map((d) => ({ ...d, km: Math.max(Number(d.km) || 0, dayKm[String(d.date).slice(0, 10)] || 0) }));
  for (const [date, km] of Object.entries(dayKm)) if (!days.some((d) => String(d.date).slice(0, 10) === date)) days.push({ date, km, minutes: null, trips: 0 });
  days.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sum = days.reduce((a, d) => a + (Number(d.km) || 0), 0);
  // Škoda sometimes gives only a time of day ("14:11") as the start, so sort on the day and the time together
  const when = (x) => { const st = String(x.start || ""); return /^\d{1,2}:\d{2}/.test(st) ? `${x.date}T${st.padStart(5, "0")}` : st || x.date; };
  list.sort((a, b) => when(b).localeCompare(when(a)));
  return { ...stats, days, totalKm: Math.max(Number(stats.totalKm) || 0, sum) || (stats.totalKm ?? null), tripList: list.slice(0, 50) };
}

async function trips(api, vin, period, offset) {
  const q = new URLSearchParams({ offsetType: period, offset: String(offset), timezone: "Europe/Berlin" });
  const [from, to] = periodWindow(period, offset);
  const sq = new URLSearchParams({ timezone: "Europe/Berlin", from: from.toISOString(), to: to.toISOString() });
  const [summary, single] = await Promise.all([
    api.get(`/v1/trip-statistics/${vin}?${q}`),
    api.get(`/v1/trip-statistics/${vin}/single-trips?${sq}`).catch((e) => { if (e.extra?.signIn) throw e; return null; }),
  ]);
  return mergeSingleTrips(normTrips(summary), single);
}

const CHARGING = "https://prod.emea.mobile.charging.cariad.digital";
async function history(api, vin, months) {
  const end = new Date(), start = new Date(Date.now() - months * 31 * 86400_000);
  // the service the MyŠkoda app uses now; the older address stopped returning sessions
  let first;
  try {
    const day = (d) => d.toISOString().slice(0, 10);
    const j = await api.chargingPost("/charging_statistics", { startedAfter: day(start), startedBefore: day(new Date(end.getTime() + 864e5)),
      selectedFilterOptions: [{ filterType: "VEHICLE", vin }], capabilities: [], fetchFilterOptions: true, isExportEnabled: true });
    const h = normChargingStats(j);
    if (j?.missingElliConsent && !h.sessions.length)
      throw new HttpError(409, "Škoda needs your OK to share charging history: open the charging history in the MyŠkoda app once and accept the terms there.");
    return h;
  } catch (e) { if (e.status === 409) throw e; first = e; }
  try { return await historyOld(api, vin, start, end); }
  catch { throw first; }
}
async function historyOld(api, vin, start, end) {
  let url = `/v1/charging/${vin}/history?userTimezone=UTC&limit=50&from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`;
  const sessions = [];
  for (let page = 0; page < 10; page++) {
    let h;
    try { h = await api.get(url); }
    catch (e) {
      // Škoda sometimes fails on a date range: ask once more for the latest sessions without one
      if (page > 0 || !(e.upstream >= 500)) throw e;
      h = await api.get(`/v1/charging/${vin}/history?userTimezone=UTC&limit=50`);
      sessions.push(...(h.periods || []).flatMap((p) => p.sessions || []).filter((x) => !x.startAt || Date.parse(x.startAt) >= start.getTime()));
      break;
    }
    const got = (h.periods || []).flatMap((p) => p.sessions || []);
    sessions.push(...got);
    if (got.length < 50 || !h.nextCursor) break;
    url = `/v1/charging/${vin}/history?userTimezone=UTC&limit=50&cursor=${encodeURIComponent(h.nextCursor)}`;
  }
  return normHistory(sessions);
}

const departurePath = (vin) => `/v1/vehicle-automatization/${vin}/departure/timers?deviceDateTime=${encodeURIComponent(localIso())}`;

async function plans(api, vin) {
  const info = normInfo(await carInfo(api, vin));
  const caps = new Set(info.capabilities);
  const has = (...n) => !caps.size || n.some((x) => caps.has(x));
  const out = { departure: null, profiles: null, errors: {} };
  const jobs = [];
  if (has("DEPARTURE_TIMERS")) jobs.push(["departure", departurePath(vin), normDeparture]);
  if (has("CHARGING_PROFILES")) jobs.push(["profiles", `/v1/charging/${vin}/profiles`, normProfiles]);
  await Promise.all(jobs.map(async ([name, path, norm]) => {
    try { out[name] = norm(await api.get(path)); }
    catch (e) { if (e.extra?.signIn) throw e; out.errors[name] = String(e.message).slice(0, 200); }
  }));
  return out;
}

async function updateDepartureTimer(api, vin, body) {
  const info = await api.get(departurePath(vin));
  const timer = (info.timers || []).find((t) => t.id === body.id);
  if (!timer) throw bad("unknown departure timer");
  const t = { ...timer };
  if ("enabled" in body) t.enabled = !!body.enabled;
  if ("time" in body) t.time = parseHHMM(body.time);
  if ("charging" in body) t.charging = !!body.charging;
  if ("climatisation" in body) t.climatisation = !!body.climatisation;
  if (body.targetSoc != null) t.targetBatteryStateOfChargeInPercent = parsePct(body.targetSoc);
  if ("type" in body) {
    if (body.type === "ONE_OFF") {
      const day = String(body.oneOffDay || "").toUpperCase();
      if (!WEEKDAYS.includes(day)) throw bad("pick the day for a one-off timer");
      t.type = "ONE_OFF"; t.oneOffDay = day; t.recurringOn = null;
    } else {
      t.type = "RECURRING"; t.oneOffDay = null; t.recurringOn = parseDays(body.days);
    }
  }
  if (typeof t.time === "string") t.time = t.time.slice(0, 5);
  await api.post(`/v1/vehicle-automatization/${vin}/departure/timers`, { deviceDateTime: new Date().toISOString().replace("Z", "+00:00"), timers: [dropNulls(t)] });
}

/** Apply the app's edits to a full charging profile (same shape in the old and the public API). */
function applyProfileEdits(profile, body) {
  const p = JSON.parse(JSON.stringify(profile));
  delete p.tings;
  p.settings = p.settings || {};
  let changed = false;
  if (body.targetSoc != null) { p.settings.targetStateOfChargeInPercent = parsePct(body.targetSoc, 50, 100); changed = true; }
  if (body.minSoc != null) { p.settings.minBatteryStateOfCharge = { enabled: true, ...(p.settings.minBatteryStateOfCharge || {}), minimumBatteryStateOfChargeInPercent: parsePct(body.minSoc, 0, 50) }; changed = true; }
  if (["MAXIMUM", "REDUCED"].includes(body.maxCurrent)) { p.settings.maxChargingCurrent = body.maxCurrent; changed = true; }
  if (["PERMANENT", "ON", "OFF"].includes(body.autoUnlock)) { p.settings.autoUnlockPlugWhenCharged = body.autoUnlock; changed = true; }
  if (Array.isArray(body.times)) {
    const byId = new Map((p.preferredChargingTimes || []).map((x) => [x.id, x]));
    for (const t of body.times) {
      const cur = byId.get(t.id);
      if (!cur) throw bad("unknown charging time slot");
      cur.enabled = !!t.enabled; cur.startTime = parseHHMM(t.start); cur.endTime = parseHHMM(t.end);
    }
    changed = true;
  }
  if (Array.isArray(body.timers)) {
    const byId = new Map((p.timers || []).map((x) => [x.id, x]));
    for (const t of body.timers) {
      const cur = byId.get(t.id);
      if (!cur) throw bad("unknown timer");
      if (t.enabled != null) cur.enabled = !!t.enabled;
      if (t.time != null) cur.time = parseHHMM(t.time);
      if (t.days != null) { cur.type = "RECURRING"; cur.recurringOn = parseDays(t.days); delete cur.oneOffDay; }
    }
    changed = true;
  }
  if (typeof body.minSocOn === "boolean") { p.settings.minBatteryStateOfCharge = { ...(p.settings.minBatteryStateOfCharge || {}), enabled: body.minSocOn }; changed = true; }
  if (!changed) throw bad("nothing to change");
  for (const x of p.preferredChargingTimes || []) { x.startTime = hhmm(x.startTime); x.endTime = hhmm(x.endTime); }
  for (const x of p.timers || []) if (typeof x.time === "string") x.time = x.time.slice(0, 5);
  return p;
}

async function updateChargingProfile(api, vin, body) {
  const all = await api.get(`/v1/charging/${vin}/profiles`);
  const profile = (all.chargingProfiles || []).find((p) => p.id === body.id);
  if (!profile) throw bad("unknown charging location");
  const p = applyProfileEdits(profile, body);
  await api.put(`/v1/charging/${vin}/profiles/${p.id}`, p);
}

async function vehiclePosition(api, vin) {
  const p = await api.get(`/v1/maps/positions?vin=${vin}`);
  const pos = (p.positions || []).find((x) => x.type === "VEHICLE");
  if (!pos) throw bad("The car's position is unknown right now, so it can't honk or flash.");
  return { latitude: pos.gpsCoordinates.latitude, longitude: pos.gpsCoordinates.longitude };
}

async function action(api, vin, name, b) {
  // Locking, unlocking, honk and flash: the MyŠkoda app moved them to v2 (its 8.15, where the S-PIN field became
  // "spin"). v2 first; v1 only when Škoda says v2 isn't there or the body isn't its shape — the car never got
  // those, so trying the other is safe. Anything else (sent, refused, timed out) is not tried twice.
  const access = async (what, v2, v1) => {
    try { return await api.post(`/v2/vehicle-access/${vin}/${what}`, v2); }
    catch (e) { if (![400, 404, 405, 415].includes(e.upstream)) throw e; return api.post(`/v1/vehicle-access/${vin}/${what}`, v1); }
  };
  const ac = `/v2/air-conditioning/${vin}`;
  const ch = `/v1/charging/${vin}`;
  const actions = {
    lock: () => access("lock", { spin: parseSpin(b.spin) }, { currentSpin: parseSpin(b.spin) }),
    unlock: () => access("unlock", { spin: parseSpin(b.spin) }, { currentSpin: parseSpin(b.spin) }),
    honk_flash: async () => { const body = { mode: "HONK_AND_FLASH", vehiclePosition: await vehiclePosition(api, vin) }; return access("honk-and-flash", body, body); },
    flash: async () => { const body = { mode: "FLASH", vehiclePosition: await vehiclePosition(api, vin) }; return access("honk-and-flash", body, body); },
    wakeup: () => api.post(`/v1/vehicle-wakeup/${vin}?applyRequestLimiter=true`),
    ac_start: () => api.post(`${ac}/start`, { heaterSource: "ELECTRIC", targetTemperature: { temperatureValue: parseTemp(b.temperature), unitInCar: "CELSIUS" } }),
    ac_stop: () => api.post(`${ac}/stop`),
    target_temperature: () => api.post(`${ac}/settings/target-temperature`, { temperatureValue: parseTemp(b.temperature), unitInCar: "CELSIUS" }),
    window_heating_start: () => api.post(`${ac}/start-window-heating`),
    window_heating_stop: () => api.post(`${ac}/stop-window-heating`),
    ventilation_start: () => api.post(`${ac}/active-ventilation/start`),
    ventilation_stop: () => api.post(`${ac}/active-ventilation/stop`),
    aux_heating_start: () => api.post(`${ac}/auxiliary-heating/start`, { spin: parseSpin(b.spin) }),
    aux_heating_stop: () => api.post(`${ac}/auxiliary-heating/stop`),
    seat_heating: () => api.post(`${ac}/settings/seats-heating`, dropNulls({ frontLeft: b.left == null ? null : !!b.left, frontRight: b.right == null ? null : !!b.right })),
    ac_at_unlock: () => api.post(`${ac}/settings/ac-at-unlock`, { airConditioningAtUnlockEnabled: !!b.enabled }),
    ac_without_external_power: () => api.post(`${ac}/settings/ac-without-external-power`, { airConditioningWithoutExternalPowerEnabled: !!b.enabled }),
    departure_min_soc: () => api.post(`/v1/vehicle-automatization/${vin}/departure/timers/settings`, { minimumBatteryStateOfChargeInPercent: parsePct(b.minSoc, 0, 50) }),
    camping_start: () => api.post(`${ac}/camping/start`, { temperatureValue: parseTemp(b.temperature), unitInCar: "CELSIUS" }),
    camping_stop: () => api.post(`${ac}/camping/stop`),
    charge_start: () => api.post(`${ch}/start`),
    charge_stop: () => api.post(`${ch}/stop`),
    charge_limit: () => api.put(`${ch}/set-charge-limit`, { targetSOCInPercent: parsePct(b.limit, 50, 100) }),
    battery_care: () => api.put(`${ch}/set-care-mode`, { chargingCareMode: b.enabled ? "ACTIVATED" : "DEACTIVATED" }),
    reduced_current: () => api.put(`${ch}/set-charging-current`, { chargingCurrent: b.enabled ? "REDUCED" : "MAXIMUM" }),
    auto_unlock_plug: () => api.put(`${ch}/set-auto-unlock-plug`, { autoUnlockPlug: b.enabled ? "PERMANENT" : "OFF" }),
    departure_timer: () => updateDepartureTimer(api, vin, b),
    climate_timer: async () => {
      const ac = await api.get(`/v2/air-conditioning/${vin}`);
      const t = (ac.timers || []).find((x) => x.id === b.id);
      if (!t) throw bad("unknown climate timer");
      const out = { id: t.id, enabled: "enabled" in b ? !!b.enabled : !!t.enabled, time: String("time" in b ? parseHHMM(b.time) : t.time).slice(0, 5),
        type: "RECURRING", selectedDays: "days" in b ? parseDays(b.days) : t.selectedDays || [] };
      await api.post(`/v2/air-conditioning/${vin}/timers`, { timers: [out] });
    },
    charging_profile: () => updateChargingProfile(api, vin, b),
  };
  if (!actions[name]) throw new HttpError(404, `unknown action ${name}`);
  await actions[name]();
}


// --------------------------------------------------------------------------- BETA: a trip to the car's own navigation
// Two ways in, as the MyŠkoda app itself has them:
//  · one place: POST /api/v3/maps/navigation/destination with the app's SendDestinationRequestDto,
//    { id, type, vin, name, coordinates: { latitude, longitude } } (id, type and vin required, type "LOCATION" for a point).
//    That shape is read from the decoded app (8.15), not guessed, so it's the first thing tried when there are no stops,
//    and the fallback when a route with stops isn't taken.
//  · a route with stops: PUT /api/v{3,2,1}/maps/{vin}/route. Its body was never published, so it's a short list of educated
//    guesses: the waypoints as places in the destination's own shape first (a plain "waypoints" list once got a 500
//    rather than a 400 from Škoda, i.e. the name was right and the places weren't). A refusal that names a field moves the
//    guesses with it to the front; sign-in, not allowed and too many requests stop it at once.
// At most ROUTE_TRIES requests for one tap, and the app remembers the way that worked.
const ROUTE_TRIES = 8;
const ROUTE_KEYS = ["waypoints", "destinations", "places", "stops"];
const gpsOf = (pt) => ({ latitude: pt.lat, longitude: pt.lon });
const routePlace = (pt, form) => {
  const gps = gpsOf(pt), name = pt.name, addr = pt.address || pt.name;
  if (form === "dto") return { id: crypto.randomUUID(), type: "LOCATION", name, coordinates: gps };
  if (form === "wrapped") return { type: pt.charger ? "CHARGING_STATION" : "LOCATION", placeDetail: { gpsCoordinates: gps, formattedAddress: addr, name } };
  if (form === "location") return { name, location: gps };
  return { gpsCoordinates: gps, formattedAddress: addr, name };
};
/** The guesses for a route with stops, likeliest first: [{ id, key, form }]. */
export function routeGuesses() {
  return [["waypoints", "dto"], ["waypoints", "flat"], ["destinations", "dto"], ["waypoints", "location"], ["waypoints", "wrapped"], ["places", "wrapped"], ["stops", "location"], ["destinations", "wrapped"]]
    .map(([key, form]) => ({ id: `${key}.${form}`, key, form }));
}
export const routeBody = (g, points) => ({ [g.key]: points.map((pt) => routePlace(pt, g.form)) });
/** The one-place body: the app's own (dto), then the flat one another project sends. */
export const destBody = (form, vin, pt) => form === "dto" ? { id: crypto.randomUUID(), type: "LOCATION", vin, name: pt.name, coordinates: gpsOf(pt) } : { vin, name: pt.name, latitude: pt.lat, longitude: pt.lon };
/** Which guesses a refusal points to: the field names Škoda's own message mentions. */
export function routeHints(text) {
  const t = String(text || "");
  return { keys: ROUTE_KEYS.filter((k) => new RegExp(`\\b${k}\\b`, "i").test(t)), wrapped: /placeDetail/i.test(t), location: /\blocation\b/i.test(t) && !/gpsCoordinates|coordinates/i.test(t), dto: /\b(id|coordinates|type)\b/.test(t) && !/gpsCoordinates|placeDetail/.test(t) };
}
function cleanPoint(x, charger) {
  const lat = Number(x?.lat), lon = Number(x?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const name = String(x.name || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 80) || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, name, address: String(x.address || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 160) || null, charger: !!charger };
}
const stopNow = (st) => st === 401 || st === 403 || st === 429 || st >= 501; // sign-in, not allowed, too many, their servers down
export async function sendRoute(api, vin, b) {
  const dest = cleanPoint(b?.dest, false);
  if (!dest) throw bad("Pick a destination first.");
  const stops = (Array.isArray(b.stops) ? b.stops : []).slice(0, 9).map((x) => cleanPoint(x, true)).filter(Boolean);
  const points = [...stops, dest];
  const tried = []; let last = null;
  const [pv, pid] = String(b.prefer || "").split(":");
  const done = (r, via, destOnly = false) => ({ sent: true, via, status: r.status, tried: tried.length, stops: destOnly ? 0 : stops.length, destOnly: destOnly && stops.length > 0 });
  const signInCheck = (r) => { if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again."); };

  // 1 · with stops: the route, led by what worked last time
  if (stops.length) {
    let guesses = routeGuesses();
    const first = guesses.find((g) => g.id === pid); if (first) guesses = [first, ...guesses.filter((g) => g !== first)];
    let versions = ["v3", "v2", "v1"]; if (versions.includes(pv)) versions = [pv, ...versions.filter((v) => v !== pv)];
    // last time only the destination went through: one look at the route, then straight to the destination
    const most = pv === "dest" ? 1 : ROUTE_TRIES - 2;
    while (tried.length < most && versions.length && guesses.length) {
      const v = versions[0], g = guesses[0];
      const r = await api.raw("PUT", `/${v}/maps/${vin}/route`, routeBody(g, points));
      tried.push({ v, id: g.id, status: r.status }); last = r; signInCheck(r);
      if (r.status >= 200 && r.status < 300) return done(r, `${v}:${g.id}`);
      if (r.status === 404 || r.status === 405) { versions.shift(); continue; } // not at this version
      if (stopNow(r.status)) break;
      // 400/415/422, and a 500 (Škoda's servers trip over a body they half-understand): the next guess, led by the refusal
      guesses.shift();
      const h = routeHints(r.text);
      const score = (x) => (h.keys.includes(x.key) ? 4 : 0) + (h.wrapped && x.form === "wrapped" ? 2 : 0) + (h.location && x.form === "location" ? 2 : 0) + (h.dto && x.form === "dto" ? 2 : 0);
      guesses = guesses.map((x, i) => ({ x, i })).sort((a, c) => score(c.x) - score(a.x) || a.i - c.i).map((o) => o.x);
    }
  }
  // 2 · the destination on its own, in the app's own shape (and, failing that, the flat one); the stops are then added in the car
  if (!last || !stopNow(last.status)) {
    const forms = pv === "dest" && pid === "flat" ? ["flat", "dto"] : ["dto", "flat"];
    for (const f of forms) {
      if (tried.length >= ROUTE_TRIES) break;
      const r = await api.raw("POST", "/v3/maps/navigation/destination", destBody(f, vin, dest));
      tried.push({ v: "v3", id: `destination.${f}`, status: r.status }); last = r; signInCheck(r);
      if (r.status >= 200 && r.status < 300) return done(r, `dest:${f}`, true);
      if (stopNow(r.status) || r.status === 404) break;
    }
  }
  const why = !last ? "nothing was sent" : last.status === 403 ? "the car or the account isn't allowed to (the navigation service may not be active for it)"
    : last.status === 429 ? "Škoda is limiting requests right now" : last.status >= 501 ? "Škoda's servers aren't answering right now"
    : last.status === 404 ? "Škoda's service has no such address any more" : "none of the forms it was tried in was accepted";
  // Škoda's own words, so the form can be put right: plain text only, no ids
  let said = ""; try { const j = JSON.parse(last?.text || ""); said = [j.message, j.title, j.detail, j.error, ...(Array.isArray(j.errors) ? j.errors.map((e) => (typeof e === "string" ? e : [e.field, e.message || e.defaultMessage].filter(Boolean).join(": "))) : [])].filter((x) => typeof x === "string" && x).join(" · "); } catch { said = /^\s*</.test(last?.text || "") ? "" : String(last?.text || ""); }
  said = said.replace(/[A-HJ-NPR-Z0-9]{17}/g, "(VIN)").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "(id)").replace(/[\u0000-\u001f]/g, " ").slice(0, 300);
  return { sent: false, why, said, tried: tried.map((t) => `${t.v} ${t.id} → ${t.status}`) };
}

// --------------------------------------------------------------------------- who can use the car, favourite places, the manual
const person = (u) => (u && typeof u === "object" ? { id: String(u.id || ""), name: [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.nickname || "", nickname: u.nickname || null,
  email: typeof u.email === "string" ? u.email.slice(0, 120) : null, known: u.knownToVehicle ?? null, consent: u.hasConsent ?? null } : null);
/** The main user of the car and the guests it's shared with (as MyŠkoda's "Users" shows them). */
async function carAccess(api, vin) {
  const [primary, guests] = await Promise.all([api.get(`/v2/garage/vehicles/${vin}/users/primary`).catch((e) => { if (e.extra?.signIn) throw e; return null; }), api.get(`/v2/garage/vehicles/${vin}/users/guests`)]);
  return { primary: person(primary?.user || (primary?.users || [])[0] || primary), guests: (guests?.users || []).map(person).filter((u) => u?.id) };
}
const guestId = (id) => { if (!/^[A-Za-z0-9-]{8,64}$/.test(String(id || ""))) throw bad("unknown user"); return id; };

const favPlace = (p) => ({ id: String(p.id || ""), name: p.placeDetail?.name || p.placeDetail?.formattedAddress || "Place", address: p.placeDetail?.formattedAddress || null,
  lat: p.placeDetail?.gpsCoordinates?.latitude ?? null, lon: p.placeDetail?.gpsCoordinates?.longitude ?? null, type: p.type || null });
/** The favourite places of the account (they show in the car's navigation): v3, or v1 where v3 isn't there. */
async function favourites(api) {
  for (const v of ["v3", "v1"]) {
    const r = await api.raw("GET", `/${v}/maps/places/favourites`);
    if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again.");
    if (r.status === 404) continue;
    if (r.status >= 300) throw new HttpError(502, `Škoda answered HTTP ${r.status}`);
    let j = {}; try { j = JSON.parse(r.text); } catch { /* empty */ }
    return { v, places: (j.places || []).map(favPlace).filter((p) => p.id) };
  }
  throw new HttpError(404, "Škoda's service has no favourite places for this account.");
}
// BETA: adding one. Reading them is published (above); what the app sends to add one isn't, so: the same place as it's
// read back, then two plainer forms. One place is tried in at most FAV_TRIES requests; the form that works does the rest.
const FAV_TRIES = 5;
const FAV_FORMS = ["wrapped", "flat", "place"];
const favBody = (pt, form) => {
  const d = { gpsCoordinates: { latitude: pt.lat, longitude: pt.lon }, formattedAddress: pt.address || pt.name, name: pt.name };
  return form === "wrapped" ? { type: "LOCATION", placeDetail: d } : form === "place" ? { place: { type: "LOCATION", placeDetail: d } } : d;
};
const nearM = (a, b) => 6371000 * Math.hypot(((b.lon - a.lon) * Math.PI / 180) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), ((b.lat - a.lat) * Math.PI) / 180);
export async function addFavourites(api, b) {
  const points = (Array.isArray(b?.places) ? b.places : []).slice(0, 10).map((x) => cleanPoint(x, false)).filter(Boolean);
  if (!points.length) throw bad("Nothing to save.");
  const have = await favourites(api);
  let forms = [...FAV_FORMS]; const [pv, pf] = String(b.prefer || "").split(":"); if (forms.includes(pf)) forms = [pf, ...forms.filter((f) => f !== pf)];
  let versions = [have.v, ...["v3", "v1"].filter((v) => v !== have.v)]; if (versions.includes(pv)) versions = [pv, ...versions.filter((v) => v !== pv)];
  const out = { saved: [], already: [], tried: [], via: null, said: "", why: "" }; let tries = 0, last = null;
  for (const pt of points) {
    if (have.places.some((h) => h.lat != null && nearM(h, pt) < 60)) { out.already.push(pt.name); continue; }
    let done = false;
    while (!done && tries < FAV_TRIES + out.saved.length && versions.length && forms.length) {
      const r = await api.raw("POST", `/${versions[0]}/maps/places/favourites`, favBody(pt, forms[0]));
      tries++; last = r; out.tried.push(`${versions[0]} ${forms[0]} → ${r.status}`);
      if (r.status >= 200 && r.status < 300) { out.saved.push(pt.name); out.via = `${versions[0]}:${forms[0]}`; forms = [forms[0]]; versions = [versions[0]]; done = true; }
      else if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again.");
      else if (r.status === 404 || r.status === 405) versions.shift();
      else if ((r.status === 400 || r.status === 422 || r.status === 415) && !out.saved.length) forms.shift();
      else { versions = []; }
    }
    if (!done) break;
  }
  if (out.saved.length + out.already.length < points.length) {
    out.why = !last ? "" : last.status === 403 ? "the account isn't allowed to" : last.status === 429 ? "Škoda is limiting requests right now" : last.status >= 500 ? "Škoda's servers aren't answering right now" : "the form it was sent in wasn't accepted";
    try { const j = JSON.parse(last?.text || ""); out.said = [j.message, j.title, j.detail, ...(Array.isArray(j.errors) ? j.errors.map((e) => (typeof e === "string" ? e : [e.field, e.message].filter(Boolean).join(": "))) : [])].filter((x) => typeof x === "string" && x).join(" · ").slice(0, 300); } catch { /* not JSON */ }
  }
  return out;
}
/** The owner's manual for this car: Škoda answers with a web address. */
async function manualUrl(api, vin) {
  let j = null;
  for (const q of [`?vin=${vin}`, ""]) { try { j = await api.get(`/v2/manuals/url${q}`); if (j) break; } catch (e) { if (e.extra?.signIn) throw e; } }
  const url = typeof j === "string" ? j : j?.url || j?.manualUrl || Object.values(j || {}).find((x) => typeof x === "string" && /^https:\/\//.test(x));
  if (!/^https:\/\/[^\s"<>]+$/.test(url || "")) throw new HttpError(404, "Škoda has no manual link for this car right now.");
  return { url };
}

// --------------------------------------------------------------------------- Škoda's official public API
// https://public.api.connect.skoda-auto.cz/docs — an API key made in the MyŠkoda app, personal use,
// a limited number of requests per hour per car (failed ones count too), so answers are cached here.

const PUB = "https://public.api.connect.skoda-auto.cz";
const PUB_PARTS = "info,status,fuelStatus,odometer,parkingPosition,airConditioning,auxiliaryHeating,activeVentilation,charging,chargingProfiles,operations";
const PUB_TTL = { normal: 8 * 60, force: 90, fresh: 0 }; // seconds a cached answer is good for (longer when requests run low)
const PUB_RESERVE = 5;

function parseQuota(h) {
  const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
  let limit = num(h.get("RateLimit-Limit")), remaining = num(h.get("RateLimit-Remaining")), reset = num(h.get("RateLimit-Reset"));
  const combined = h.get("RateLimit");
  if (combined) {
    const f = (k) => num((combined.match(new RegExp(`(?:^|[;,\\s])${k}=(\\d+)`)) || [])[1]);
    limit ??= f("limit"); remaining ??= f("remaining"); reset ??= f("reset") ?? f("t");
  }
  const policy = h.get("RateLimit-Policy");
  if (limit == null && policy) limit = num((policy.match(/^(\d+)/) || [])[1]);
  if (limit == null && remaining == null) return null;
  return { limit, remaining, resetAt: reset != null ? new Date(Date.now() + reset * 1000).toISOString() : null };
}

function pubError(status, p, retryAfter) {
  const type = String(p.type || "");
  const is = (k) => type.includes(k);
  const wait = Number(retryAfter);
  const later = Number.isFinite(wait) && wait > 0 ? ` Try again in ${wait >= 90 ? Math.ceil(wait / 60) + " min" : Math.ceil(wait) + " s"}.` : " Try again later.";
  if (status === 401 || is("api-key-expired")) return new HttpError(401, "Your MyŠkoda API key has expired. Create a new one in the MyŠkoda app.", { apiKey: true });
  if (is("api-key-not-authorized")) return new HttpError(403, "This API key doesn't cover this car. Check the VIN, or create a key for it in the MyŠkoda app.", { apiKey: true });
  if (is("operation-not-authorized")) return new HttpError(403, "The car refused this command for your account.");
  if (is("operation-not-supported")) return new HttpError(422, "This car doesn't support that command.");
  if (is("operation-disabled")) return new HttpError(422, "That function is switched off in the car right now.");
  if (is("vehicle-not-accepting-requests")) return new HttpError(429, "The car isn't accepting commands right now." + later);
  if (status === 429) return new HttpError(429, "Škoda's hourly request limit for this car is used up." + later);
  if (status === 404) return new HttpError(404, "Škoda doesn't know this car for this API key. Check the VIN.", { apiKey: true });
  if (status === 400) return new HttpError(400, p.detail || p.title || "Škoda rejected the request.");
  if (status === 503 || status === 504) return new HttpError(503, "Škoda's service is busy." + later);
  return new HttpError(502, `Škoda's public API answered ${status}${p.detail ? ": " + String(p.detail).slice(0, 160) : ""}`);
}

class PublicApi {
  constructor(key) { this.key = key; this.quota = null; this.keyExpiresAt = null; }
  async req(method, path, body) {
    let r;
    try {
      r = await fetch(PUB + path, { method, headers: { "X-API-Key": this.key, Accept: "application/json", "User-Agent": "mySkoda/" + VERSION,
        ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch { throw new HttpError(503, "Can't reach Škoda's public API right now."); }
    this.quota = parseQuota(r.headers) || this.quota;
    this.keyExpiresAt = r.headers.get("X-API-Key-Expires-At") || this.keyExpiresAt;
    const text = await r.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!r.ok) throw pubError(r.status, data, r.headers.get("Retry-After"));
    return data;
  }
}

const pubCacheKey = async (key, vin) => new Request(`https://myskoda-cache.invalid/public/${await sha(key)}/${vin}`);

/** The whole car in one request, cached so the hourly limit lasts. */
async function pubVehicle(pub, vin, mode = "normal") {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const ck = cache ? await pubCacheKey(pub.key, vin) : null;
  let hit = null;
  if (ck) { const r = await cache.match(ck); if (r) hit = await r.json(); }
  const age = hit ? (Date.now() - hit.at) / 1000 : Infinity;
  // Budget: keep the last PUB_RESERVE requests of the hour for commands and the checks right after them.
  const q = hit?.quota;
  const resetLater = q?.resetAt && Date.parse(q.resetAt) > Date.now();
  const left = q?.remaining != null && resetLater ? q.remaining : null;
  const share = left != null && q.limit ? left / q.limit : 1;
  // the fewer requests left, the longer a cached answer stays good
  const ttl = mode === "fresh" ? 0 : PUB_TTL[mode] * (share < 0.25 ? 4 : share < 0.5 ? 2 : 1);
  // the check right after a command (cache made stale by it) may use the reserve, down to the last request
  const afterCommand = hit && hit.at === 0;
  const saving = mode !== "fresh" && left != null && (afterCommand ? left <= 1 : left <= PUB_RESERVE);
  if (hit && (age < ttl || saving)) {
    pub.quota = hit.quota; pub.keyExpiresAt = hit.keyExpiresAt;
    return { raw: hit.raw, at: hit.at, cached: true, note: saving && mode === "force" ? `Saving Škoda's last ${left} requests this hour for commands, so this is the latest data the bridge already has.` : null };
  }
  try {
    const raw = await pub.req("GET", `/api/v1/vehicles/${vin}?include=${PUB_PARTS}`);
    const entry = { at: Date.now(), raw, quota: pub.quota, keyExpiresAt: pub.keyExpiresAt };
    if (ck) await cache.put(ck, new Response(JSON.stringify(entry), { headers: { "Cache-Control": "max-age=86400", "Content-Type": "application/json" } }));
    return { raw, at: entry.at, cached: false };
  } catch (e) {
    // out of requests or Škoda busy: the last answer is better than nothing
    if (hit && e instanceof HttpError && [429, 503].includes(e.status)) { pub.quota = hit.quota; return { raw: hit.raw, at: hit.at, cached: true, note: e.message }; }
    throw e;
  }
}
async function pubForget(pub, vin) {
  // keep the answer (and the quota it carries) but make it stale, so the next refresh asks Škoda again
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (!cache) return;
  const ck = await pubCacheKey(pub.key, vin);
  const r = await cache.match(ck).catch(() => null);
  if (!r) return;
  const e = await r.json();
  e.at = 0; e.quota = pub.quota || e.quota;
  await cache.put(ck, new Response(JSON.stringify(e), { headers: { "Cache-Control": "max-age=86400", "Content-Type": "application/json" } }));
}

const PUB_ERR_PART = [["CHARGING_PROFILES", "profiles"], ["VEHICLE_STATUS", "status"], ["FUEL_STATUS", "range"], ["ODOMETER", "odometer"],
  ["PARKING_POSITION", "position"], ["AIR_CONDITIONING", "climate"], ["AUXILIARY_HEATING", "climate"], ["ACTIVE_VENTILATION", "climate"],
  ["CHARGING", "charging"], ["OPERATIONS", "operations"], ["RENDER", "render"]];
const OP_CAPS = { startCharging: "CHARGING", stopCharging: "CHARGING", setChargingLimit: "CHARGING", setChargingCurrent: "CHARGING",
  startAirConditioning: "AIR_CONDITIONING", startAuxiliaryHeating: "AUXILIARY_HEATING", startActiveVentilation: "ACTIVE_VENTILATION",
  updateChargingProfile: "CHARGING_PROFILES" };
const celsius = (t) => (t && typeof t.value === "number" ? (t.unit === "FAHRENHEIT" ? Math.round(((t.value - 32) * 5) / 9 * 2) / 2 : t.value) : null);

/** The public API's answer in the shapes the app already knows. */
export function normPublic(raw, fetchedAt = Date.now()) {
  const v = raw.vehicle || {};
  const errors = {};
  for (const e of raw.errors || []) {
    const part = (PUB_ERR_PART.find(([k]) => String(e.type).startsWith(k)) || [])[1] || "other";
    errors[part] = e.description || nice(e.type);
  }
  const ops = (v.operations || []).map((o) => ({ name: o.name, spin: !!o.requiresSpin, params: (o.vehicleDependentParameters || []).map((p) => p.name) }));
  const caps = new Set(["PUBLIC_API", ...ops.map((o) => OP_CAPS[o.name]).filter(Boolean)]);
  if (v.charging) caps.add("CHARGING");
  if (v.airConditioning) caps.add("AIR_CONDITIONING");
  if (v.parkingPosition) caps.add("PARKING_POSITION");
  if (v.chargingProfiles) caps.add("CHARGING_PROFILES");
  if (v.auxiliaryHeating && !["UNSUPPORTED"].includes(v.auxiliaryHeating.state)) caps.add("AUXILIARY_HEATING");
  if (v.activeVentilation && !["UNSUPPORTED"].includes(v.activeVentilation.state)) caps.add("ACTIVE_VENTILATION");

  const ch = v.charging;
  const charging = ch ? { ...normCharging(ch), plug: g(ch, "status.plugConnectionState"), plugLock: g(ch, "status.plugLockState"),
    fullAt: g(ch, "status.fullyChargedAt"), careTargetPct: g(ch, "settings.batteryCareModeTargetValueInPercent"),
    maxAmpere: g(ch, "settings.maxChargeCurrentAcAmpere"), modes: g(ch, "settings.availableChargeModes"),
    errorReason: g(ch, "status.chargingErrorReason") } : null;
  const a = v.airConditioning;
  const climate = a ? { updated: ts(a), state: a.state ?? null, targetC: celsius(a.targetTemperature), outsideC: null,
    windowHeatingFront: g(a, "windowHeating.front"), windowHeatingRear: g(a, "windowHeating.rear"),
    seatLeft: null, seatRight: null, acAtUnlock: a.airConditioningAtUnlock ?? null, withoutExternalPower: a.airConditioningWithoutExternalPower ?? null,
    readyAt: a.estimatedReachOfTargetTemperatureAt ?? null, plug: charging?.plug ?? null, camping: null, campingEndsAt: null, timers: [],
    windowHeatingOn: g(a, "windowHeating.enabled"),
    auxState: g(v, "auxiliaryHeating.state"), ventilationState: g(v, "activeVentilation.state") } : null;
  const ax = v.auxiliaryHeating, vt = v.activeVentilation;
  const aux = ax && ax.state !== "UNSUPPORTED" ? { state: ax.state ?? null, startMode: ax.startMode ?? null, durationMin: ax.durationInSeconds != null ? Math.round(ax.durationInSeconds / 60) : null,
    targetC: celsius(ax.targetTemperature), readyAt: ax.estimatedReachOfTargetTemperatureAt ?? null, updated: ts(ax) } : null;
  const vent = vt && vt.state !== "UNSUPPORTED" ? { state: vt.state ?? null, durationMin: vt.durationInSeconds != null ? Math.round(vt.durationInSeconds / 60) : null, updated: ts(vt) } : null;
  const pp = v.parkingPosition;
  const position = pp && g(pp, "gpsCoordinates.latitude") != null ? { updated: ts(v.status) || null, state: pp.state ?? null,
    lat: g(pp, "gpsCoordinates.latitude"), lon: g(pp, "gpsCoordinates.longitude"), address: pp.formattedAddress ?? null } : null;
  return {
    source: "public",
    vehicle: { vin: v.vin, name: v.name ?? null, plate: v.licensePlate ?? null, render: v.renderUrl ?? null, capabilities: [...caps], operations: ops },
    status: v.status ? normStatus(v.status) : null,
    range: v.fuelStatus ? normRange(v.fuelStatus) : null,
    charging, climate, position,
    odometer: v.odometer ? { km: v.odometer.mileageInKm ?? null, updated: ts(v.odometer) } : null,
    profiles: v.chargingProfiles ? normProfiles(v.chargingProfiles) : null,
    aux, vent,
    connection: pp ? { inMotion: pp.state === "IN_MOTION" } : null,
    // when the car last reported each part
    freshness: Object.fromEntries([["Status", v.status], ["Range", v.fuelStatus], ["Odometer", v.odometer], ["Climate", v.airConditioning],
      ["Auxiliary heating", ax], ["Ventilation", vt], ["Charging", ch], ["Charging locations", v.chargingProfiles]].map(([k, o]) => [k, o ? ts(o) : null]).filter(([, t]) => t)),
    errors,
    fetched: new Date(fetchedAt).toISOString(),
  };
}
function nice(s) { return String(s || "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()); }

/** Public API values win; the old API fills what it doesn't have. */
function fill(pub, old) {
  if (!pub) return old ?? null;
  if (!old) return pub;
  const out = { ...old };
  for (const [k, val] of Object.entries(pub)) if (val != null && !(Array.isArray(val) && !val.length && Array.isArray(old[k]) && old[k].length)) out[k] = val;
  return out;
}

async function overviewPublic(pub, oldApi, vin, mode) {
  const got = await pubVehicle(pub, vin, mode);
  const data = normPublic(got.raw, got.at);
  data.extras = false;
  if (oldApi) {
    try {
      const old = await overview(oldApi, vin, mode !== "normal");
      data.extras = true;
      const caps = new Set([...(data.vehicle.capabilities || []), ...(old.vehicle.capabilities || [])]);
      data.vehicle = { ...old.vehicle, ...Object.fromEntries(Object.entries(data.vehicle).filter(([, x]) => x != null)), capabilities: [...caps] };
      for (const part of ["status", "range", "charging", "climate", "position", "connection"]) data[part] = fill(data[part], old[part]);
      for (const part of ["maintenance", "health"]) data[part] = old[part];
      for (const [k, msg] of Object.entries(old.errors || {})) if (!data[k]) data.errors[k] = msg;
      for (const k of Object.keys(data.errors)) if (data[k]) delete data.errors[k];
    } catch (e) {
      if (e.extra?.signIn) data.extrasSignedOut = true;
      data.errors.extras = String(e.message || e).slice(0, 200);
    }
  }
  if (!data.odometer && data.health?.mileageKm != null) data.odometer = { km: data.health.mileageKm, updated: data.health.updated };
  data.quota = pub.quota;
  data.keyExpiresAt = pub.keyExpiresAt;
  if (got.note) data.notice = got.note;
  return data;
}

async function plansPublic(pub, oldApi, vin) {
  const out = { departure: null, profiles: null, errors: {} };
  try {
    const got = await pubVehicle(pub, vin, "normal");
    const v = got.raw.vehicle || {};
    if (v.chargingProfiles) out.profiles = normProfiles(v.chargingProfiles);
  } catch (e) { out.errors.profiles = e.message; }
  if (oldApi) {
    try {
      const p = await plans(oldApi, vin);
      out.departure = p.departure;
      if (!out.profiles && p.profiles) out.profiles = p.profiles;
      Object.assign(out.errors, p.errors);
      if (out.profiles) delete out.errors.profiles;
    } catch (e) { out.errors.departure = e.message; if (e.extra?.signIn) out.extrasSignedOut = true; }
  }
  return out;
}

const PUB_ACTIONS = new Set(["charge_start", "charge_stop", "charge_limit", "reduced_current", "charge_current", "charge_mode", "ac_start", "ac_stop",
  "aux_heating_start", "aux_heating_stop", "ventilation_start", "ventilation_stop", "charging_profile"]);

async function actionPublic(pub, vin, name, b) {
  const base = `/api/v1/vehicles/${vin}`;
  const temp = (t) => ({ value: parseTemp(t), unit: "CELSIUS" });
  const op = async (n) => ((await pubVehicle(pub, vin, "normal")).raw.vehicle?.operations || []).find((o) => o.name === n);
  const run = {
    charge_start: () => pub.req("POST", `${base}/charging/start`),
    charge_stop: () => pub.req("POST", `${base}/charging/stop`),
    charge_limit: () => pub.req("PUT", `${base}/charging/limit`, { targetStateOfChargeInPercent: parsePct(b.limit, 50, 100) }),
    reduced_current: () => pub.req("PUT", `${base}/charging/current`, { chargingCurrent: b.enabled ? "REDUCED" : "MAXIMUM" }),
    charge_current: () => {
      const a = Number(b.ampere);
      if (![5, 10, 13, 32].includes(a)) throw bad("AC current must be 5, 10, 13 or 32 A");
      return pub.req("PUT", `${base}/charging/current`, { maxChargingCurrentAmpere: a });
    },
    charge_mode: () => {
      const modes = ["MANUAL", "TIMER", "TIMER_CHARGING_WITH_CLIMATISATION", "PREFERRED_CHARGING_TIMES", "ONLY_OWN_CURRENT", "IMMEDIATE_DISCHARGING", "HOME_STORAGE_CHARGING"];
      if (!modes.includes(b.mode)) throw bad("unknown charge mode");
      return pub.req("PUT", `${base}/charging/mode`, { chargeMode: b.mode });
    },
    ac_start: () => pub.req("POST", `${base}/air-conditioning/start`, dropNulls({ targetTemperature: temp(b.temperature),
      airConditioningWithoutExternalPower: b.withoutExternalPower == null ? null : !!b.withoutExternalPower })),
    ac_stop: () => pub.req("POST", `${base}/air-conditioning/stop`),
    aux_heating_start: async () => {
      const o = await op("startAuxiliaryHeating").catch(() => null);
      const params = o?.vehicleDependentParameters?.map((p) => p.name) || [];
      return pub.req("POST", `${base}/auxiliary-heating/start`, dropNulls({ spin: parseSpin(b.spin),
        targetTemperature: params.includes("targetTemperature") && b.temperature != null ? temp(b.temperature) : null,
        startMode: params.includes("startMode") ? (b.startMode === "VENTILATION" ? "VENTILATION" : "HEATING") : null,
        durationInSeconds: b.minutes != null ? Math.max(10, Math.min(60, Math.round(Number(b.minutes) || 0))) * 60 : null }));
    },
    aux_heating_stop: () => pub.req("POST", `${base}/auxiliary-heating/stop`),
    ventilation_start: () => pub.req("POST", `${base}/active-ventilation/start`),
    ventilation_stop: () => pub.req("POST", `${base}/active-ventilation/stop`),
    charging_profile: async () => {
      const got = await pubVehicle(pub, vin, "force");
      const profile = (g(got.raw, "vehicle.chargingProfiles.profiles", []) || []).find((p) => p.id === b.id);
      if (!profile) throw bad("unknown charging location");
      const p = applyProfileEdits(profile, b);
      return pub.req("PUT", `${base}/charging-profiles/${p.id}`, p);
    },
  };
  await run[name]();
  await pubForget(pub, vin);
}

// --------------------------------------------------------------------------- HTTP

const DEFAULT_ORIGINS = ["https://dtheofilopoulos.github.io"];

function corsHeaders(req, env) {
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  const allowed = (env.ALLOWED_ORIGINS ? String(env.ALLOWED_ORIGINS).split(",") : DEFAULT_ORIGINS).map((s) => s.trim().replace(/\/+$/, ""));
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!origin || !(allowed.includes(origin) || allowed.includes("*") || local)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Refresh-Token, X-Api-Key",
    "Access-Control-Expose-Headers": "X-Access-Token, X-Refresh-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const VIN = /^[A-Z0-9]{11,17}$/i;

export { Notifier };

// Failed Škoda ID sign-ins from one address: 8 in 15 minutes, then it waits
async function loginGate(env, req) {
  const ip = req.headers.get("CF-Connecting-IP");
  if (!ip || !pushReady(env)) return { failed: async () => {}, passed: async () => {} };
  const k = "login:" + (await sha(ip)), was = JSON.parse((await env.NOTIFY.get(k)) || "null");
  const cur = was && Date.now() - was.since < 15 * 60e3 ? was : { n: 0, since: Date.now() };
  if (cur.n >= 8) throw new HttpError(429, "Too many failed sign-ins. Try again in 15 minutes.");
  return { failed: () => env.NOTIFY.put(k, JSON.stringify({ n: cur.n + 1, since: cur.since })), passed: () => env.NOTIFY.delete(k) };
}

export default {
  // every 15 minutes when notifications are set up: at most 4 of Škoda's 20 hourly requests per car, fewer when the app has just looked
  async scheduled(event, env, ctx) {
    env = withStore(env);
    const at = event?.scheduledTime || Date.now();
    // every 5 minutes for reminders and scheduled limits; the car itself every 15 (at most 4 of 20 hourly requests)
    const car = new Date(at).getUTCMinutes() % 15 < 5;
    ctx.waitUntil(runChecks(env, async (rec) => snapshot(await overviewPublic(new PublicApi(rec.apiKey), null, rec.vin, "normal")),
      { at, car, act: (rec, name, body) => actionPublic(new PublicApi(rec.apiKey), rec.vin, name, body) }));
  },
  async fetch(req, env = {}) {
    env = withStore(env);
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    let api = null, pub = null;
    try {
      if (path === "/" || path === "/api/ping") return json({ ok: true, version: VERSION, service: "mySkoda bridge" }, 200, cors);

      if (path === "/api/login" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const email = String(b.email || "").trim(), password = String(b.password || "");
        if (!email || !password) throw bad("Enter your Škoda ID email and password.");
        const gate = await loginGate(env, req);
        const tokens = await login(email, password).catch(async (e) => { if (e.status === 401) await gate.failed(); throw e; });
        await gate.passed();
        api = new Skoda(tokens);
        const list = await vehicles(api);
        return json({ accessToken: api.tokens.accessToken, refreshToken: api.tokens.refreshToken, vehicles: list }, 200, cors);
      }
      if (path === "/api/logout") return json({ ok: true }, 200, cors);

      // petrol and diesel prices in EU countries (European Commission, Weekly Oil Bulletin), for the "versus a petrol car" figures
      if (path === "/api/fuel" && req.method === "GET") {
        const j = await fuelPrices(typeof caches !== "undefined" ? caches.default : null).catch(() => null);
        if (!j) throw new HttpError(502, "Fuel prices aren't available right now.");
        return json(j, 200, { ...cors, "Cache-Control": "max-age=3600" });
      }

      // Greece's national charger registry (ΜΥΦΑΗ, open OCPI 2.2 data): passed through as is, cached, so the phone can read it
      if ((path === "/api/gr/static" || path === "/api/gr/dynamic") && req.method === "GET") {
        const kind = path.endsWith("static") ? "static" : "dynamic";
        const src = `https://electrokinisi.yme.gov.gr/public/static_files/GR.IDRO.${kind}.data.latest.json.zip`;
        const cache = typeof caches !== "undefined" ? caches.default : null, ck = new Request("https://myskoda-cache.invalid/gr/" + kind);
        let r = cache ? await cache.match(ck) : null;
        if (!r) {
          const up = await fetch(src, { headers: { "User-Agent": "mySkoda/" + VERSION } }).catch(() => null);
          if (!up || !up.ok) throw new HttpError(502, "Greece's charger registry isn't answering right now.");
          const buf = await up.arrayBuffer();
          r = new Response(buf, { headers: { "Content-Type": "application/zip", "Cache-Control": `max-age=${kind === "static" ? 21600 : 300}`, "X-Fetched": new Date().toISOString() } });
          if (cache) await cache.put(ck, r.clone());
        }
        return new Response(r.body, { status: 200, headers: { ...cors, "Content-Type": "application/zip", "Cache-Control": `public, max-age=${kind === "static" ? 3600 : 120}`,
          "X-Fetched": r.headers.get("X-Fetched") || "", "Access-Control-Expose-Headers": "X-Fetched" } });
      }

      // read-only links (family, Home Assistant) and the calendar feed: the store keeps them under a random token
      let sm2;
      if ((sm2 = path.match(/^\/api\/share\/([A-Za-z0-9_-]{20,64})$/)) && req.method === "GET") {
        if (!pushReady(env)) throw new HttpError(404, "Not found");
        const sh = JSON.parse((await env.NOTIFY.get("share:" + sm2[1])) || "null");
        if (!sh || (sh.expires && Date.parse(sh.expires) < Date.now())) throw new HttpError(404, "This link has been switched off.");
        const d = await overviewPublic(new PublicApi(sh.apiKey), null, sh.vin, "normal");
        const sn = snapshot(d), c = d.charging || {};
        return json({ name: sh.name || d.vehicle?.name || "Car", socPct: sn.socPct, rangeKm: sn.rangeKm, locked: sn.locked, charging: sn.charging, pluggedIn: sn.pluggedIn,
          powerKw: sn.charging ? sn.powerKw : null, fullAt: sn.charging ? c.fullAt ?? null : null, targetPct: sn.targetPct, climateOn: sn.climateOn, open: sn.open, inMotion: sn.inMotion,
          ...(sh.location !== false ? { address: sn.address, lat: sn.lat, lon: sn.lon } : {}), updated: sn.updated, odometerKm: sn.odo,
          // the trip the car is on (or about to be): shown from 12 hours before leaving until 6 hours after arriving
          ...(sh.trip && Date.parse(sh.trip.leave) - 12 * 36e5 < Date.now() && Date.parse(sh.trip.arrive) + 6 * 36e5 > Date.now() ? { trip: sh.location !== false ? sh.trip : { ...sh.trip, stops: sh.trip.stops.map((x) => ({ name: x.name, km: x.km })), dest: null } } : {}) }, 200, { ...cors, "Access-Control-Allow-Origin": "*" });
      }
      // the owner puts a trip on their read-only links (family sees where you're going, your charging stops and when you'll arrive)
      if ((sm2 = path.match(/^\/api\/share\/([A-Za-z0-9_-]{20,64})\/trip$/)) && req.method === "POST") {
        if (!pushReady(env)) throw new HttpError(404, "Not found");
        const sh = JSON.parse((await env.NOTIFY.get("share:" + sm2[1])) || "null");
        if (!sh || (req.headers.get("X-Api-Key") || "").trim() !== sh.apiKey) throw new HttpError(404, "Not found");
        const b = await req.json().catch(() => ({})), num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
        const pt = (p) => (p && num(p.lat) != null && num(p.lon) != null ? { lat: num(p.lat), lon: num(p.lon) } : null);
        sh.trip = b.remove || isNaN(Date.parse(b.leave)) || isNaN(Date.parse(b.arrive)) ? null : {
          name: String(b.name || "A trip").slice(0, 60), dest: pt(b.dest), km: num(b.km), leave: new Date(b.leave).toISOString(), arrive: new Date(b.arrive).toISOString(),
          stops: (Array.isArray(b.stops) ? b.stops : []).slice(0, 12).map((x) => ({ name: String(x?.name || "Charger").slice(0, 60), km: Math.round(num(x?.km) || 0), ...(pt(x) || {}) })) };
        await env.NOTIFY.put("share:" + sm2[1], JSON.stringify(sh));
        return json({ ok: true }, 200, cors);
      }
      if (path === "/api/share" && req.method === "POST") {
        if (!pushReady(env)) throw new HttpError(404, "Not found");
        const key = (req.headers.get("X-Api-Key") || "").trim(); if (!key) throw bad("Add your API key in Settings first.");
        const b = await req.json().catch(() => ({})), vin = check(String(b.vin || ""));
        await pubVehicle(new PublicApi(key), vin, "normal");
        const token = b64u.encode(crypto.getRandomValues(new Uint8Array(24)));
        await env.NOTIFY.put("share:" + token, JSON.stringify({ apiKey: key, vin, name: String(b.name || "").slice(0, 40), location: b.location !== false,
          expires: Number(b.days) > 0 ? new Date(Date.now() + Math.min(365, Number(b.days)) * 864e5).toISOString() : null, created: new Date().toISOString() }));
        return json({ token }, 200, cors);
      }
      if ((sm2 = path.match(/^\/api\/share\/([A-Za-z0-9_-]{20,64})\/revoke$/)) && req.method === "POST") {
        if (pushReady(env)) {
          // seeing a link is not enough to switch it off: the key it was made with, or another that works for that car
          const sh = JSON.parse((await env.NOTIFY.get("share:" + sm2[1])) || "null"), key = (req.headers.get("X-Api-Key") || "").trim();
          if (sh && key !== sh.apiKey) {
            if (!key) throw new HttpError(403, "Only the car's owner can switch this link off.");
            await pubVehicle(new PublicApi(key), sh.vin, "normal");
          }
          await env.NOTIFY.delete("share:" + sm2[1]);
        }
        return json({ ok: true }, 200, cors);
      }
      // device sync: an encrypted blob the bridge can't read (the passphrase never leaves the phones)
      if ((sm2 = path.match(/^\/api\/sync\/([A-Za-z0-9_-]{40,64})$/))) {
        if (!pushReady(env)) throw new HttpError(404, "Not found");
        if (req.method === "POST") {
          if (!cors["Access-Control-Allow-Origin"]) throw new HttpError(403, "Not allowed");
          const b = await req.json().catch(() => ({}));
          if (b.remove) { await env.NOTIFY.delete("sync:" + sm2[1]); return json({ ok: true }, 200, cors); }
          const blob = String(b.blob || "");
          if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(blob) || blob.length > 125_000) throw bad("That doesn't look like mySkoda's sync data, or it is too big.");
          await env.NOTIFY.put("sync:" + sm2[1], JSON.stringify({ blob, at: Date.now() }));
          return json({ ok: true, at: Date.now() }, 200, cors);
        }
        const v = JSON.parse((await env.NOTIFY.get("sync:" + sm2[1])) || "null");
        return json(v || { blob: null, at: null }, 200, cors);
      }
      if ((sm2 = path.match(/^\/api\/cal\/([A-Za-z0-9_-]{20,64})(\.ics)?$/))) {
        if (!pushReady(env)) throw new HttpError(404, "Not found");
        if (req.method === "POST") {
          if (!cors["Access-Control-Allow-Origin"]) throw new HttpError(403, "Not allowed");
          const b = await req.json().catch(() => ({}));
          if (b.remove) { await env.NOTIFY.delete("cal:" + sm2[1]); return json({ ok: true }, 200, cors); }
          const events = (Array.isArray(b.events) ? b.events : []).slice(0, 200).map((e) => ({ id: String(e.id || "").slice(0, 60), title: String(e.title || "").slice(0, 120),
            start: e.start, end: e.end && !isNaN(Date.parse(e.end)) ? e.end : null, allDay: !!e.allDay, note: String(e.note || "").slice(0, 400),
            location: e.location ? String(e.location).slice(0, 120) : null, alarm: Number.isFinite(Number(e.alarm)) && e.alarm !== null ? Math.max(0, Math.min(43200, Math.round(Number(e.alarm)))) : null })).filter((e) => e.id && !isNaN(Date.parse(e.start)));
          await env.NOTIFY.put("cal:" + sm2[1], JSON.stringify({ name: String(b.name || "Car").slice(0, 40), events }));
          return json({ ok: true, count: events.length }, 200, cors);
        }
        const c = JSON.parse((await env.NOTIFY.get("cal:" + sm2[1])) || "null");
        if (!c) throw new HttpError(404, "Not found");
        return new Response(icsFeed(c), { status: 200, headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" } });
      }

      // opt-in notifications (storage: the Notifier Durable Object, see wrangler.toml)
      if (path === "/api/notify" && req.method === "GET") return json(pushReady(env) ? { available: true, publicKey: await vapidPublic(env), events: EVENTS } : { available: false }, 200, cors);
      if (path.startsWith("/api/notify/") && req.method === "POST") {
        if (!pushReady(env)) throw new HttpError(404, "Notifications aren't set up on this bridge.");
        const b = await req.json().catch(() => ({}));
        const endpoint = String(b.endpoint || b.subscription?.endpoint || "");
        if (!/^https:\/\//.test(endpoint)) throw bad("missing subscription");
        if (path === "/api/notify/subscribe") {
          const key = (req.headers.get("X-Api-Key") || "").trim();
          if (!key) throw bad("Notifications use Škoda's official API: add your API key in Settings first.");
          if (!validSub(b.subscription)) throw bad("invalid subscription");
          const vin = check(String(b.vin || ""));
          await pubVehicle(new PublicApi(key), vin, "normal"); // the key works for this car (uses the cache when it can)
          const rec = await subscribe(env, { subscription: b.subscription, vin, apiKey: key, events: b.events, name: b.name, prefs: b.prefs, facts: b.facts, limits: b.limits, parking: b.parking, trips: b.trips });
          return json({ ok: true, events: rec.events, limits: rec.limits, parking: rec.parking }, 200, cors);
        }
        if (path === "/api/notify/unsubscribe") { await unsubscribe(env, endpoint); return json({ ok: true }, 200, cors); }
        const rec = await getSub(env, endpoint);
        if (path === "/api/notify/status") return json(rec ? { subscribed: true, events: rec.events, prefs: rec.prefs || {}, limits: rec.limits || [], parking: rec.parking || null,
          checked: rec.checked || null, error: rec.error || null, charges: rec.charges || [] } : { subscribed: false }, 200, cors);
        if (path === "/api/notify/test") {
          if (!rec) throw new HttpError(404, "This phone isn't subscribed.");
          const st = await sendPush(env, rec.sub, { title: "Test notification", body: "It works. You'll hear from your car here.", tag: "test" });
          if (st === 404 || st === 410) { await unsubscribe(env, endpoint); throw new HttpError(410, "This phone's subscription has expired. Turn notifications on again."); }
          if (st >= 300) throw new HttpError(502, `The push service answered ${st}.`);
          return json({ ok: true }, 200, cors);
        }
        throw new HttpError(404, "Not found");
      }
      if (path === "/api/refresh" && req.method === "POST") {
        const t = await refreshTokens((req.headers.get("X-Refresh-Token") || "").trim());
        return json({ accessToken: t.accessToken, refreshToken: t.refreshToken }, 200, cors);
      }

      const access = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
      const refresh = (req.headers.get("X-Refresh-Token") || "").trim();
      const key = (req.headers.get("X-Api-Key") || "").trim();
      if (!access && !refresh && !key) throw signIn("Please sign in.");
      if (access || refresh) api = new Skoda({ accessToken: access, refreshToken: refresh });
      pub = key ? new PublicApi(key) : null;
      const needOld = () => { if (!api) throw new HttpError(403, "This needs the Škoda ID sign-in (extras) in Settings."); return api; };

      let m;
      let result;
      if (path === "/api/vehicles" && req.method === "GET") result = api ? await vehicles(api) : [];
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)$/)) && req.method === "GET") {
        const force = url.searchParams.get("refresh") === "1";
        result = pub ? await overviewPublic(pub, api, check(m[1]), force ? "force" : "normal") : await overview(needOld(), check(m[1]), force);
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/driving-score$/))) {
        result = normDrivingScore(await needOld().get(`/v2/vehicle-status/${check(m[1])}/driving-score`));
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/equipment$/))) {
        const eq = await needOld().get(`/v1/vehicle-information/${check(m[1])}/equipment`);
        result = (eq?.equipment || []).map((e) => ({ name: e.name ?? "", description: e.description ?? "", video: /^https:\/\//.test(e.videoUrl || "") ? e.videoUrl : null }));
      } else if (path === "/api/loyalty" || (path === "/api/loyalty/check-in" && req.method === "POST")) {
        const user = await needOld().get("/v1/users");
        const id = encodeURIComponent(user?.id || "");
        // the day's check-in (beta: what MyŠkoda sends is unpublished; an empty request is the likeliest)
        let checkedIn = null;
        if (path.endsWith("/check-in")) {
          const r = await api.raw("POST", `/v2/loyalty-program/members/${id}/daily-check-in`, {});
          if (r.status === 401) throw signIn("Your sign-in has expired. Please sign in again.");
          checkedIn = r.status >= 200 && r.status < 300 ? true : r.status === 409 ? "already" : false;
        }
        const [mem, badges, chal, rew] = await Promise.all([api.get(`/v2/loyalty-program/members/${id}`), api.get(`/v2/loyalty-program/members/${id}/badges`).catch(() => null),
          api.get(`/v2/loyalty-program/members/${id}/challenges`).catch(() => null), api.get(`/v2/loyalty-program/members/${id}/rewards`).catch(() => null)]);
        const all = (badges?.categoryBadges || []).flatMap((c) => (c.badges || []).map((x) => ({ name: x.name, description: x.description, collected: !!x.collected, image: /^https:\/\//.test(x.image || "") ? x.image : null, category: c.name })));
        // challenges and rewards: their shape isn't published, so only what reads as a name, a line and points
        const items = (j) => (Array.isArray(j) ? j : Object.values(j || {}).find(Array.isArray) || []).filter((x) => x && typeof x === "object").slice(0, 30)
          .map((x) => ({ name: String(x.name || x.title || "").slice(0, 80), text: String(x.description || x.subtitle || "").slice(0, 200), points: Number(x.points ?? x.rewardPoints ?? x.price ?? NaN) || null,
            done: !!(x.completed || x.isCompleted || x.state === "COMPLETED"), enrolled: !!(x.enrolled || x.isEnrolled) })).filter((x) => x.name);
        const d = mem?.dailyCheckInChallenge || {};
        result = { name: [user?.firstName, user?.lastName].filter(Boolean).join(" ").slice(0, 60) || null, points: mem?.pointBalance ?? null, streak: d.streakLength ?? null, checkedToday: d.checkedInToday ?? d.isCheckedInToday ?? d.checkedIn ?? null, checkedIn,
          badges: all, challenges: items(chal), rewards: items(rew) };
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/software$/))) {
        const sw = await needOld().get(`/v1/vehicle-information/${check(m[1])}/software-version/update-status`);
        result = { status: sw?.status ?? null, version: sw?.currentSoftwareVersion ?? null, notes: /^https:\/\//.test(sw?.releaseNotesUrl || "") ? sw.releaseNotesUrl : null, updated: sw?.carCapturedTimestamp ?? null };
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/trips$/))) {
        const period = url.searchParams.get("period") === "month" ? "month" : "week";
        const offset = Math.max(0, Math.min(52, parseInt(url.searchParams.get("offset") || "0", 10) || 0));
        result = await trips(needOld(), check(m[1]), period, offset);
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/charging-history$/))) {
        const months = Math.max(1, Math.min(24, parseInt(url.searchParams.get("months") || "6", 10) || 6));
        result = await history(needOld(), check(m[1]), months);
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/plans$/))) result = pub ? await plansPublic(pub, api, check(m[1])) : await plans(needOld(), check(m[1]));
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/access$/)) && req.method === "GET") result = await carAccess(needOld(), check(m[1]));
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/access\/remove$/)) && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        await needOld().req("DELETE", `/v2/garage/vehicles/${check(m[1])}/users/guests/${guestId(b.id)}`); result = { ok: true };
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/manual$/)) && req.method === "GET") result = await manualUrl(needOld(), check(m[1]));
      else if (path === "/api/favourites" && req.method === "GET") result = await favourites(needOld());
      else if (path === "/api/favourites" && req.method === "POST") result = await addFavourites(needOld(), await req.json().catch(() => ({})));
      else if (path === "/api/favourites/remove" && req.method === "POST") {
        const b = await req.json().catch(() => ({})); if (!/^[A-Za-z0-9-]{6,64}$/.test(String(b.id || "")) || !["v1", "v3"].includes(b.v)) throw bad("unknown place");
        await needOld().req("DELETE", `/${b.v}/maps/places/favourites/${b.id}`); result = { ok: true };
      }       else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/route$/)) && req.method === "POST") {
        result = await sendRoute(needOld(), check(m[1]), await req.json().catch(() => ({})));
      }       else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/actions\/([a-z_]+)$/)) && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const vin = check(m[1]), name = m[2];
        if (pub && PUB_ACTIONS.has(name)) await actionPublic(pub, vin, name, b || {});
        else await action(needOld(), vin, name, b || {});
        result = { ok: true, via: pub && PUB_ACTIONS.has(name) ? "public" : "extras" };
      } else throw new HttpError(404, "Not found");

      const extra = api?.changed ? { "X-Access-Token": api.tokens.accessToken, "X-Refresh-Token": api.tokens.refreshToken } : {};
      return json(result, 200, { ...cors, ...extra });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 502;
      const body = { error: e instanceof HttpError ? e.message : `Something went wrong talking to Škoda (${e.message || e})`, ...(e.extra || {}) };
      // with an API key, an expired Škoda ID sign-in only switches the extras off
      if (pub && body.signIn) { delete body.signIn; body.extrasSignedOut = true; body.error = "Your Škoda ID sign-in for the extras has expired. Sign in again in Settings."; }
      return json(body, status, cors);
    }
  },
};

/** Saved trips, when to plug in, service, documents and upkeep as a calendar to subscribe to (Apple, Outlook, Google). */
export function icsFeed(c) {
  const esc = (t) => String(t || "").replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => "\\" + m).replace(/\r\n?|\n/g, "\\n").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
  const dt = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const d8 = (iso) => String(iso).slice(0, 10).replace(/-/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//mySkoda//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(c.name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  for (const e of c.events) {
    lines.push("BEGIN:VEVENT", `UID:${esc(e.id)}@myskoda`, `DTSTAMP:${dt(new Date().toISOString())}`);
    if (e.allDay) { const n = new Date(Date.parse(e.start) + 864e5).toISOString(); lines.push(`DTSTART;VALUE=DATE:${d8(e.start)}`, `DTEND;VALUE=DATE:${d8(n)}`); }
    else lines.push(`DTSTART:${dt(e.start)}`, `DTEND:${dt(e.end || new Date(Date.parse(e.start) + 36e5).toISOString())}`);
    lines.push(`SUMMARY:${esc(e.title)}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    // a reminder, minutes before (Outlook, Apple and Google calendars all show it)
    if (e.alarm != null) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${e.alarm}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  // lines longer than 75 bytes are folded (RFC 5545): Outlook and Google are strict about it
  const enc = new TextEncoder(), fold = (l) => {
    if (enc.encode(l).length <= 75) return l;
    const out = []; let cur = "", n = 0;
    for (const ch of l) { const b = enc.encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; } cur += ch; n += b; }
    out.push(cur); return out.join("\r\n ");
  };
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** What the notification check looks at. */
export function snapshot(d) {
  const s = summarize(d), st = d?.status || {}, c = d?.charging || {}, cl = d?.climate || {}, p = d?.position || {};
  const open = [["doors", "doors"], ["windows", "windows"], ["trunk", "boot"], ["bonnet", "bonnet"], ["sunroof", "sunroof"]].filter(([k]) => st[k] === "OPEN").map(([, n]) => n);
  return { ...s, open, lat: p.lat ?? null, lon: p.lon ?? null, address: p.address ?? null, inMotion: p.state === "IN_MOTION" || !!d?.connection?.inMotion,
    powerKw: c.powerKw ?? null, chargeType: c.type ?? null, readyAt: cl.readyAt ?? null, targetC: cl.targetC ?? null, outsideC: cl.outsideC ?? null, odo: d?.odometer?.km ?? null, keyExpiresAt: d?.keyExpiresAt ?? null };
}
/** Škoda's driving score: 0–100 with what it's made of. */
export function normDrivingScore(j) {
  const r = (x) => x && { main: x.main ?? null, braking: x.braking ?? null, flow: x.inFlow ?? null, acceleration: x.acceleration ?? null, energy: x.energyLevel ?? null,
    conditions: x.favorableConditions ?? null, longTrips: x.excessiveTrip ?? null, consumption: x.averageConsumption ?? null };
  return { date: j?.lastCalculationDate ?? null, day: r(j?.dailyScore), week: r(j?.weeklyScore), month: r(j?.monthlyScore), quarter: r(j?.quarterlyScore), max: j?.maxScore ?? 100 };
}

/** The car in one line, for notifications: "Elroq · 67 % · 310 km · locked · charging 11 kW (full at 13:15)". */
export function summarize(d, tz = "UTC") {
  const c = d?.charging || {}, st = d?.status || {}, cl = d?.climate || {};
  const soc = c.socPct ?? d?.range?.primary?.socPct ?? null, km = d?.range?.totalKm ?? c.rangeKm ?? null;
  const charging = c.state === "CHARGING", climate = !!(cl.state && !["OFF", "INVALID"].includes(cl.state));
  const hhmm = (iso) => { try { return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }); } catch { return ""; } };
  const parts = [d?.vehicle?.name || d?.vehicle?.title || "Car", soc != null ? `${soc} %` : null, km != null ? `${km} km` : null,
    st.locked === true ? "locked" : st.locked === false ? "unlocked" : null,
    charging ? `charging${c.powerKw ? ` ${c.powerKw} kW` : ""}${c.fullAt ? ` (full at ${hhmm(c.fullAt)})` : ""}` : (c.plug === "CONNECTED" ? "plugged in" : null),
    climate ? "climate on" : null];
  return { text: parts.filter(Boolean).join(" · "), socPct: soc, rangeKm: km, locked: st.locked ?? null, charging, pluggedIn: c.plug === "CONNECTED",
    climateOn: climate, targetPct: c.targetPct ?? null, position: d?.position?.address || null, updated: st.updated || c.updated || null };
}

function check(vin) {
  if (!VIN.test(vin)) throw bad("invalid VIN");
  return vin.toUpperCase();
}
