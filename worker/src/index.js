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

export const VERSION = "1.8.0";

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
      throw new HttpError(r.status === 404 ? 404 : 502, msg);
    }
    return text ? JSON.parse(text) : null;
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
    lights: g(s, "overall.lights"), trunk: g(s, "detail.trunk"), bonnet: g(s, "detail.bonnet"), sunroof: g(s, "detail.sunroof") };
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
  const out = sessions.map((x) => ({ start: x.startAt, kwh: x.chargedInKWh ?? null, minutes: x.durationInMinutes ?? null, type: x.currentType ?? null }))
    .sort((a, b) => String(b.start).localeCompare(String(a.start)));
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
    profiles: (p.chargingProfiles || []).map((x) => ({ id: x.id, name: x.name, lat: g(x, "location.latitude"), lon: g(x, "location.longitude"),
      targetSoc: g(x, "settings.targetStateOfChargeInPercent"), minSoc: g(x, "settings.minBatteryStateOfCharge.minimumBatteryStateOfChargeInPercent"),
      maxCurrent: g(x, "settings.maxChargingCurrent"), autoUnlock: g(x, "settings.autoUnlockPlugWhenCharged"), times: times(x.preferredChargingTimes) })) };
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
  list.sort((a, b) => String(b.start || b.date).localeCompare(String(a.start || a.date)));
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

async function history(api, vin, months) {
  const end = new Date(), start = new Date(Date.now() - months * 31 * 86400_000);
  let url = `/v1/charging/${vin}/history?userTimezone=UTC&limit=50&from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`;
  const sessions = [];
  for (let page = 0; page < 10; page++) {
    const h = await api.get(url);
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

async function updateChargingProfile(api, vin, body) {
  const all = await api.get(`/v1/charging/${vin}/profiles`);
  const profile = (all.chargingProfiles || []).find((p) => p.id === body.id);
  if (!profile) throw bad("unknown charging location");
  const p = JSON.parse(JSON.stringify(profile));
  p.settings = p.settings || {};
  let changed = false;
  if (body.targetSoc != null) { p.settings.targetStateOfChargeInPercent = parsePct(body.targetSoc, 50, 100); changed = true; }
  if (body.minSoc != null) { p.settings.minBatteryStateOfCharge = { ...(p.settings.minBatteryStateOfCharge || {}), minimumBatteryStateOfChargeInPercent: parsePct(body.minSoc, 0, 50) }; changed = true; }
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
  if (!changed) throw bad("nothing to change");
  for (const x of p.preferredChargingTimes || []) { x.startTime = hhmm(x.startTime); x.endTime = hhmm(x.endTime); }
  for (const x of p.timers || []) if (typeof x.time === "string") x.time = x.time.slice(0, 5);
  await api.put(`/v1/charging/${vin}/profiles/${p.id}`, p);
}

async function vehiclePosition(api, vin) {
  const p = await api.get(`/v1/maps/positions?vin=${vin}`);
  const pos = (p.positions || []).find((x) => x.type === "VEHICLE");
  if (!pos) throw bad("The car's position is unknown right now, so it can't honk or flash.");
  return { latitude: pos.gpsCoordinates.latitude, longitude: pos.gpsCoordinates.longitude };
}

async function action(api, vin, name, b) {
  const ac = `/v2/air-conditioning/${vin}`;
  const ch = `/v1/charging/${vin}`;
  const actions = {
    lock: () => api.post(`/v1/vehicle-access/${vin}/lock`, { currentSpin: parseSpin(b.spin) }),
    unlock: () => api.post(`/v1/vehicle-access/${vin}/unlock`, { currentSpin: parseSpin(b.spin) }),
    honk_flash: async () => api.post(`/v1/vehicle-access/${vin}/honk-and-flash`, { mode: "HONK_AND_FLASH", vehiclePosition: await vehiclePosition(api, vin) }),
    flash: async () => api.post(`/v1/vehicle-access/${vin}/honk-and-flash`, { mode: "FLASH", vehiclePosition: await vehiclePosition(api, vin) }),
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
    charging_profile: () => updateChargingProfile(api, vin, b),
  };
  if (!actions[name]) throw new HttpError(404, `unknown action ${name}`);
  await actions[name]();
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
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Refresh-Token",
    "Access-Control-Expose-Headers": "X-Access-Token, X-Refresh-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const VIN = /^[A-Z0-9]{11,17}$/i;

export default {
  async fetch(req, env = {}) {
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    let api = null;
    try {
      if (path === "/" || path === "/api/ping") return json({ ok: true, version: VERSION, service: "mySkoda bridge" }, 200, cors);

      if (path === "/api/login" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const email = String(b.email || "").trim(), password = String(b.password || "");
        if (!email || !password) throw bad("Enter your Škoda ID email and password.");
        const tokens = await login(email, password);
        api = new Skoda(tokens);
        const list = await vehicles(api);
        return json({ accessToken: api.tokens.accessToken, refreshToken: api.tokens.refreshToken, vehicles: list }, 200, cors);
      }
      if (path === "/api/logout") return json({ ok: true }, 200, cors);
      if (path === "/api/refresh" && req.method === "POST") {
        const t = await refreshTokens((req.headers.get("X-Refresh-Token") || "").trim());
        return json({ accessToken: t.accessToken, refreshToken: t.refreshToken }, 200, cors);
      }

      const access = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
      const refresh = (req.headers.get("X-Refresh-Token") || "").trim();
      if (!access && !refresh) throw signIn("Please sign in.");
      api = new Skoda({ accessToken: access, refreshToken: refresh });

      let m;
      let result;
      if (path === "/api/vehicles" && req.method === "GET") result = await vehicles(api);
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)$/)) && req.method === "GET") result = await overview(api, check(m[1]), url.searchParams.get("refresh") === "1");
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/trips$/))) {
        const period = url.searchParams.get("period") === "month" ? "month" : "week";
        const offset = Math.max(0, Math.min(52, parseInt(url.searchParams.get("offset") || "0", 10) || 0));
        result = await trips(api, check(m[1]), period, offset);
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/charging-history$/))) {
        const months = Math.max(1, Math.min(24, parseInt(url.searchParams.get("months") || "6", 10) || 6));
        result = await history(api, check(m[1]), months);
      } else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/plans$/))) result = await plans(api, check(m[1]));
      else if ((m = path.match(/^\/api\/vehicles\/([^/]+)\/actions\/([a-z_]+)$/)) && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        await action(api, check(m[1]), m[2], b || {});
        result = { ok: true };
      } else throw new HttpError(404, "Not found");

      const extra = api.changed ? { "X-Access-Token": api.tokens.accessToken, "X-Refresh-Token": api.tokens.refreshToken } : {};
      return json(result, 200, { ...cors, ...extra });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 502;
      const body = { error: e instanceof HttpError ? e.message : `Something went wrong talking to Škoda (${e.message || e})`, ...(e.extra || {}) };
      return json(body, status, cors);
    }
  },
};

function check(vin) {
  if (!VIN.test(vin)) throw bad("invalid VIN");
  return vin.toUpperCase();
}
