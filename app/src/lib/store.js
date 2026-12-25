// mySkoda app state: settings, the bridge client, car data, commands and the app's own logs.
import { reactive } from "vue";
import { toastController, alertController } from "@ionic/vue";
import { alertCircle, checkmarkCircle, informationCircle } from "ionicons/icons";
import { nice, rel, weekKm } from "./format.js";
import { verifyCommand } from "./verify.js";
import { spinByFaceId } from "./spinVault.js";

export const VERSION = "2.3.0";
export const REPO = "https://github.com/dtheofilopoulos/mySkoda";
const KEY = "myskoda.settings";
const onPages = /github\.io$/.test(location.hostname);

export function safeJson(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }

// ------------------------------------------------------------------ settings (kept on this device only)
export const settings = reactive(Object.assign(
  { url: "", access: "", refresh: "", email: "", vin: "", apiKey: "", plate: "", carName: "", batteryKwh: "", priceAc: "", priceDc: "", currency: "EUR", theme: "", hideInstall: false, notifyEvents: [],
    nightPrice: "", nightStart: "", nightEnd: "", petrolPrice: "1.85", petrolL100: "6.5", reservePct: 15, stopMinPct: 20, stopChargePct: 80, tripPeople: 1, tripLuggage: 0, tripRoof: false, tripNoTolls: false, heatPump: false, tripClimate: true, verifyCmds: true, cmdKey: "", spinVault: null,
    nightFrom: "23:00", nightTo: "06:00", plugPct: 40, plugAt: "20:00", away: false, limitRules: [], networks: [], shares: [], calToken: "", cars: [], syncId: "", syncKey: "", mapsApp: "", appIcon: "car", goals: [], monthBudget: "", officialKm: "", privacy: false, badge: true, faceLock: false, faceId: "" },
  safeJson(localStorage.getItem(KEY))
));
delete settings.token; delete settings.session; delete settings.demo; delete settings.tab;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} }

const DEFAULT_BRIDGE = (window.MYSKODA_BRIDGE || "").replace(/\/+$/, "") || (onPages ? "" : location.origin);
// the bridge address comes from config.js; a stored address only counts for local testing
export const bridgeUrl = () => ((settings.url && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(settings.url) ? settings.url : DEFAULT_BRIDGE || settings.url) || "").replace(/\/+$/, "");
export const hasBridge = () => !!bridgeUrl();

// ------------------------------------------------------------------ state
export const S = reactive({
  data: null, vehicles: [], loading: false, offline: false, stale: false,
  week: null, weekAt: 0, weekLoading: false, plans: null, plansLoading: false, history: null, trips: null,
  pending: {}, rev: 0, themeNow: "", temp: null, update: null, modal: null, modalArg: null, welcomeMsg: "", tick: 0,
});
setInterval(() => { S.tick++; }, 60000); // keeps "3 min ago" honest

let router = null;
export function setRouter(r) { router = r; }

// ------------------------------------------------------------------ feedback
// A small pill near the bottom (above the tabs), in the app's own colours with a coloured icon: quick to read,
// out of the way, and swipe it down to dismiss. One at a time.
let current = null;
export async function toast(message, kind = "") {
  const icon = kind === "bad" ? alertCircle : kind === "ok" ? checkmarkCircle : informationCircle;
  current?.dismiss().catch(() => {});
  const bar = [...document.querySelectorAll("ion-tab-bar")].find((b) => b.getBoundingClientRect().height > 0 && !S.modal);
  const t = await toastController.create({ message, icon, duration: kind === "bad" ? 6000 : 2200, position: "bottom", positionAnchor: bar || undefined,
    cssClass: ["app-toast", kind ? "t-" + kind : "t-info"], swipeGesture: "vertical", buttons: kind === "bad" ? [{ text: "OK", role: "cancel" }] : [] });
  current = t; await t.present();
}

/** "Deleted" with an Undo button for a few seconds: undo() puts it back; done() runs if you don't (like removing photos for good). */
export async function undoToast(message, undo, done = null) {
  current?.dismiss().catch(() => {});
  const bar = [...document.querySelectorAll("ion-tab-bar")].find((b) => b.getBoundingClientRect().height > 0 && !S.modal);
  const t = await toastController.create({ message, icon: checkmarkCircle, duration: 5000, position: "bottom", positionAnchor: bar || undefined,
    cssClass: ["app-toast", "t-ok"], swipeGesture: "vertical", buttons: [{ text: "Undo", role: "undo" }] });
  current = t; await t.present();
  const r = await t.onDidDismiss();
  if (r.role === "undo") undo(); else done?.();
}

/** The S-PIN, asked for each time and never kept (unless you set up Face ID for it: then only encrypted, lib/spinVault.js). */
async function askPin(label) {
  const a = await alertController.create({
    header: label, message: "Your 4-digit S-PIN. Never stored.", cssClass: "pin-alert",
    inputs: [{ name: "pin", type: "password", placeholder: "••••", attributes: { inputmode: "numeric", maxlength: 4, autocomplete: "off", pattern: "[0-9]*" } }],
    buttons: [{ text: "Cancel", role: "cancel" }, { text: "Confirm", role: "confirm" }],
  });
  await a.present();
  const r = await a.onDidDismiss();
  const pin = r.role === "confirm" ? String(r.data?.values?.pin || "").trim() : "";
  if (r.role === "confirm" && !/^\d{4}$/.test(pin)) { toast("The S-PIN has 4 digits.", "bad"); return null; }
  return pin || null;
}

// ------------------------------------------------------------------ bridge client
const jwtExp = (t) => { try { const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).exp || 0; } catch { return 0; } };
let renewing = null;

class BridgeApi {
  constructor(url) { this.url = url; }
  /** Renew the Škoda ID sign-in once, before parallel requests would each try to. */
  async fresh() {
    if (!settings.refresh || jwtExp(settings.access) * 1000 > Date.now() + 10 * 60000) return;
    renewing ||= (async () => {
      try {
        const r = await fetch(this.url + "/api/refresh", { method: "POST", headers: { "X-Refresh-Token": settings.refresh } });
        const b = await r.json().catch(() => ({}));
        if (r.ok && b.accessToken) { settings.access = b.accessToken; settings.refresh = b.refreshToken || settings.refresh; save(); }
        else if (r.status === 401 && b.signIn) signedOut(b.error);
      } catch { /* offline: the request itself will say so */ }
    })().finally(() => { renewing = null; });
    await renewing;
  }
  async req(path, opts = {}) {
    if (path !== "/api/login") await this.fresh();
    let res;
    try {
      res = await fetch(this.url + path, {
        signal: AbortSignal.timeout(opts.method === "POST" ? 120000 : 60000),
        ...opts,
        headers: { ...(settings.access ? { Authorization: "Bearer " + settings.access } : {}), ...(settings.refresh ? { "X-Refresh-Token": settings.refresh } : {}),
          ...(settings.apiKey ? { "X-Api-Key": settings.apiKey } : {}), "Content-Type": "application/json", ...(opts.headers || {}) },
      });
    } catch (e) {
      if (e?.name === "TimeoutError") throw new Error("The bridge took too long to answer. Try again in a moment.");
      throw Object.assign(new Error("Can't connect right now. Check your internet connection."), { offline: true });
    }
    const at = res.headers.get("X-Access-Token"), rt = res.headers.get("X-Refresh-Token");
    if (at) settings.access = at;
    if (rt) settings.refresh = rt;
    if (at || rt) save();
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && body.signIn) { signedOut(body.error); throw Object.assign(new Error(body.error), { status: 401, handled: true }); }
    if (body.extrasSignedOut) extrasOff(body.error);
    if (body.apiKey && [401, 403, 404].includes(res.status)) { keyProblem(body.error); throw Object.assign(new Error(body.error), { status: res.status, handled: true }); }
    if (!res.ok) throw Object.assign(new Error(body.error || "HTTP " + res.status), { status: res.status });
    return body;
  }
  async login(email, password) {
    const r = await this.req("/api/login", { method: "POST", body: JSON.stringify({ email, password }) });
    settings.access = r.accessToken || ""; settings.refresh = r.refreshToken || ""; settings.email = email; save();
    return r;
  }
  logout() { return this.req("/api/logout", { method: "POST" }).catch(() => {}); }
  vehicles() { return this.req("/api/vehicles"); }
  overview(vin, force) { return this.req(`/api/vehicles/${vin}${force ? "?refresh=1" : ""}`); }
  trips(vin, period, offset) { return this.req(`/api/vehicles/${vin}/trips?period=${period}&offset=${offset}`); }
  history(vin, months) { return this.req(`/api/vehicles/${vin}/charging-history?months=${months}`); }
  plans(vin) { return this.req(`/api/vehicles/${vin}/plans`); }
  /** BETA: the trip to the car's own navigation (the bridge tries the likely forms of Škoda's unpublished request). */
  sendRoute(vin, body) { return this.req(`/api/vehicles/${vin}/route`, { method: "POST", body: JSON.stringify(body) }); }
  action(vin, name, body) { return this.req(`/api/vehicles/${vin}/actions/${name}`, { method: "POST", body: JSON.stringify(body || {}) }); }
}
export let api = null;
export function makeApi() { api = bridgeUrl() && (settings.refresh || (settings.apiKey && settings.vin)) ? new BridgeApi(bridgeUrl()) : null; return api; }
export const newApi = () => new BridgeApi(bridgeUrl());

// ------------------------------------------------------------------ sign-in state
function clearCarCaches() { S.trips = null; S.week = null; S.history = null; S.plans = null; }
/** The Škoda ID (extras) sign-in ended; with an API key the app carries on without the extras. */
function extrasOff(msg) {
  if (!settings.refresh && !settings.access) return;
  settings.access = ""; settings.refresh = ""; save();
  clearCarCaches();
  toast(msg || "Signed out of the Škoda ID extras", "bad");
}
function keyProblem(msg) {
  api = null; S.modal = null;
  S.welcomeMsg = msg || "";
  router?.replace("/welcome");
}
function signedOut(msg) {
  if (settings.apiKey && settings.vin) { extrasOff(msg); return; }
  signOutAll(msg);
}
/** Signing out also asks the bridge to forget this phone's notifications (and with them the key). */
function forgetPush() {
  const url = bridgeUrl();
  if (!url || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.getRegistration().then((r) => r?.pushManager?.getSubscription()).then((sub) => {
    if (!sub) return;
    fetch(url + "/api/notify/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    sub.unsubscribe().catch(() => {});
  }).catch(() => {});
}
export function signOutAll(msg = "") {
  forgetPush();
  settings.apiKey = ""; settings.access = ""; settings.refresh = ""; save();
  S.vehicles = []; S.data = null; clearCarCaches();
  api = null; S.modal = null; S.welcomeMsg = msg;
  router?.replace("/welcome");
}

// ------------------------------------------------------------------ capabilities
export const caps = () => S.data?.vehicle?.capabilities || [];
export const has = (...c) => !caps().length || c.some((x) => caps().includes(x));
/** Features only the Škoda ID sign-in (older API) has: lock, trips, history, service… */
export const X = () => !S.data || S.data.source !== "public" || !!S.data.extras;
export const op = (n) => (S.data?.vehicle?.operations || []).find((o) => o.name === n);
export const carName = () => settings.carName || S.data?.vehicle?.name || S.data?.vehicle?.title || "mySkoda";
export const carPlate = () => settings.plate || S.data?.vehicle?.plate || "";

/** One word for what the car is doing right now, with a tone and an explanation. */
export function carStatus(d = S.data) {
  const c = d?.connection || {}, ch = d?.charging || {}, cl = d?.climate || {};
  const climateOn = cl.state && !["OFF", "INVALID"].includes(cl.state);
  // not answering: usually just deep sleep (normal when parked); only worth a warning after a day of silence
  if (c.unreachable) {
    const last = Date.parse(d?.status?.updated || ch.updated || d?.range?.updated || "") || 0;
    return Date.now() - last < 24 * 36e5
      ? { k: "idle", t: "Asleep", why: "The car is in deep sleep (or has no signal), so it isn't answering right now. What you see is from when it last reported. Commands wake it, which can take a minute." }
      : { k: "warn", t: "Not reachable", why: "The car hasn't answered for over a day: it may have no mobile signal where it's parked. What you see is from when it last reported." };
  }
  if (c.inMotion) return { k: "drive", t: "Driving", why: "The car is moving. Its parked position updates when it stops." };
  if (ch.state === "CHARGING") return { k: "ok", t: "Charging", why: "The car is charging." };
  if (c.ignitionOn) return { k: "drive", t: "Ready", why: "The car is switched on." };
  if (climateOn) return { k: "info", t: nice(cl.state), why: "Climate is running." };
  if (c.batteryProtection) return { k: "warn", t: "Battery protection", why: "The 12 V battery is low, so the car limits remote functions to protect it. Driving or charging restores them." };
  if (ch.state === "CONSERVING") return { k: "info", t: "Plugged in · holding charge", why: "Charging is done; the car keeps the battery at the limit." };
  if (ch.state === "READY_FOR_CHARGING" || cl.plug === "CONNECTED" || ch.plug === "CONNECTED") return { k: "idle", t: "Plugged in · standby", why: "The car is parked, plugged in and asleep." };
  return { k: "idle", t: "Parked · standby", why: "The car is parked and asleep. Commands wake it; this can take a minute." };
}

// ------------------------------------------------------------------ this app's own logs (Škoda only reports the moment)
const odoKey = () => "myskoda.odo." + settings.vin;
function logOdometer(d) {
  const km = d?.odometer?.km ?? d?.health?.mileageKm ?? d?.maintenance?.mileageKm;
  if (km == null || !settings.vin) return;
  const log = safeJson(localStorage.getItem(odoKey())).log || [];
  const last = log[log.length - 1];
  if (last && last.km === km) return;
  log.push({ t: Date.now(), km });
  try { localStorage.setItem(odoKey(), JSON.stringify({ log: log.slice(-400) })); } catch {}
}
function mondayStart(now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
}
/** km driven this week according to the odometer log */
export function odoWeek() {
  const log = safeJson(localStorage.getItem(odoKey())).log || [];
  if (!log.length) return null;
  const start = mondayStart();
  const before = [...log].reverse().find((e) => e.t <= start);
  const base = before || log.find((e) => e.t >= start);
  const now = log[log.length - 1];
  if (!base || !now) return null;
  return { km: Math.max(0, now.km - base.km), since: before ? null : base.t };
}
/** what to show for the week: Škoda's figure, the odometer's, or "not reported" */
export function weekDistance(t) {
  const skoda = weekKm(t) || 0, odo = odoWeek();
  if (skoda > 0 || (odo && odo.km > skoda)) return odo && odo.km > skoda ? { km: odo.km, note: "from odometer" } : { km: skoda, note: "" };
  if (t && (t.totalMinutes || 0) > 0) return { km: null, note: "Škoda reports no distance" };
  return { km: 0, note: "" };
}

const chgKey = () => `myskoda.chg.${settings.vin}`;
function logCharge(d) {
  const c = d?.charging; if (!c || !settings.vin) return;
  const list = safeJson(localStorage.getItem(chgKey())).sessions || [];
  let cur = list[list.length - 1];
  const now = Date.now(), soc = c.socPct, kw = c.powerKw ?? null;
  if (c.state === "CHARGING") {
    if (!cur || cur.end || now - cur.last > 3 * 3600e3) { cur = { start: now, soc0: soc, last: now, samples: [] }; list.push(cur); }
    const prev = cur.samples[cur.samples.length - 1];
    if (!prev || prev.soc !== soc || prev.kw !== kw) cur.samples.push({ t: now, soc, kw, range: c.rangeKm ?? null });
    cur.last = now; cur.type = c.type || cur.type;
  } else if (cur && !cur.end) { cur.end = now; cur.socEnd = soc; }
  try { localStorage.setItem(chgKey(), JSON.stringify({ sessions: list.slice(-30) })); } catch {}
}
// battery % while parked and not charging, to measure the standby drain (Insights)
function logPark(d) {
  const c = d?.charging, km = d?.odometer?.km ?? d?.health?.mileageKm;
  if (!settings.vin || c?.socPct == null || km == null || c.state === "CHARGING") return;
  const k = "myskoda.park." + settings.vin + ".soc", list = safeJson(localStorage.getItem(k)).s || [];
  const last = list[list.length - 1], t = Date.parse(d.status?.updated || c.updated || "") || Date.now();
  if (last && last.soc === c.socPct && last.km === km) return;
  if (last && t <= last.t) return;
  list.push({ t, soc: c.socPct, km });
  try { localStorage.setItem(k, JSON.stringify({ s: list.slice(-300) })); } catch {}
}
export const parkSamples = () => safeJson(localStorage.getItem("myskoda.park." + settings.vin + ".soc")).s || [];
export const chargeSessions = () => safeJson(localStorage.getItem(chgKey())).sessions || [];

/** usable battery kWh: yours from Settings, else the Elroq model's (an estimate) */
/** "0,52" and "0.52" both mean 0.52, whatever keyboard the phone shows */
export const dec = (v) => Number(String(v ?? "").trim().replace(/\s/g, "").replace(",", "."));
export function batteryKwh() {
  if (dec(settings.batteryKwh) > 0) return { kwh: dec(settings.batteryKwh), est: false };
  const v = S.data?.vehicle || {};
  const m = /\b(85x?|60|50)\b/i.exec(`${v.title || ""} ${v.model || ""} ${v.name || ""}`);
  const map = { 85: 77, "85x": 77, 60: 59, 50: 52 };
  return m ? { kwh: map[m[1].toLowerCase()], est: true } : null;
}
export const price = (type) => { const v = dec(type === "DC" ? settings.priceDc : settings.priceAc); return v > 0 ? v : null; };
export const money = (v) => (v == null ? "" : new Intl.NumberFormat(undefined, { style: "currency", currency: settings.currency || "EUR", maximumFractionDigits: 2 }).format(v));

// ------------------------------------------------------------------ loading
const cacheKey = () => "myskoda.last." + settings.vin;
function loadLast() { if (!settings.vin) return null; const c = safeJson(localStorage.getItem(cacheKey())); return c && c.data ? c : null; }
export function saveLast() {
  try {
    const prev = loadLast();
    const week = S.week && !S.week.failed ? S.week : prev?.week || null;
    localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), data: S.data, week }));
  } catch {}
}

export async function refresh(force = false) {
  if (!api) { router?.replace("/welcome"); return; }
  if (S.loading) return;
  S.loading = true;
  try {
    if (!S.vehicles.length && !settings.vin) {
      S.vehicles = await api.vehicles();
      if (!S.vehicles.length) throw new Error("No cars on this MyŠkoda account");
      if (!S.vehicles.some((v) => v.vin === settings.vin)) { settings.vin = S.vehicles[0].vin; save(); }
    }
    const d = await api.overview(settings.vin, force);
    S.data = d;
    if (d.extrasSignedOut) extrasOff();
    if (d.notice && force) toast(d.notice, "bad");
    S.offline = false; S.stale = false;
    if (S.temp == null) S.temp = d.climate?.targetC ?? 21;
    logOdometer(d); logCharge(d); logPark(d);
    if (X() && S.software === undefined) { S.software = null; api.req(`/api/vehicles/${settings.vin}/software`).then((r) => { S.software = r; }).catch(() => {}); }
    if (d.source === "public" && !X() && S.plans) S.plans = { ...S.plans, profiles: d.profiles }; // profiles come with the car's status
    saveLast();
    loadBackground();
    const errs = Object.keys(d.errors || {}).filter((k) => !["render", "other", "extras"].includes(k) && !d[k]);
    if (force && errs.length) toast("Not available right now: " + errs.join(", "));
  } catch (e) {
    if (e.handled) return;
    if (S.data && e.offline) { S.offline = true; toast("Offline: showing the last known status", "bad"); return; }
    toast(e.message, "bad");
  } finally { S.loading = false; S.rev++; }
}

/** Week and plans load quietly for the dashboard tiles. */
function loadBackground() {
  if (X() && (!S.week || Date.now() - (S.weekAt || 0) > 10 * 60000) && !S.weekLoading) {
    S.weekLoading = true;
    const timeout = new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 45000));
    Promise.race([api.trips(settings.vin, "week", 0), timeout])
      .then((t) => { S.week = t; S.weekAt = Date.now(); saveLast(); })
      .catch(() => { if (!S.week) S.week = { failed: true }; S.weekAt = Date.now() - 8 * 60000; })
      .finally(() => { S.weekLoading = false; });
  }
  if (!S.plans && !S.plansLoading) loadPlans().catch(() => {});
}
export async function loadPlans(force = false) {
  if (S.plans && !force) return S.plans;
  if (S.data?.source === "public" && !X()) { S.plans = { departure: null, profiles: S.data.profiles, errors: { profiles: S.data.errors?.profiles } }; return S.plans; }
  S.plansLoading = true;
  try { S.plans = await api.plans(settings.vin); return S.plans; } finally { S.plansLoading = false; }
}

/** Opens the app: the last known status straight away, then fresh data. */
export function start() {
  if (!makeApi()) { router?.replace("/welcome"); return false; }
  if (!S.data) {
    const last = loadLast();
    if (last) { S.data = last.data; S.week = last.week; S.weekAt = 0; S.stale = true; S.temp = last.data?.climate?.targetC ?? 21; }
  }
  refresh(false);
  return true;
}

let lastAuto = 0;
function auto() { lastAuto = Date.now(); if (!S.loading && !S.modal && api) refresh(false); }
setInterval(() => { if (!document.hidden && api) auto(); }, 5 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && api && Date.now() - lastAuto > 120000) auto(); });

// ------------------------------------------------------------------ commands
const PUBLIC_CMDS = ["charge_current", "charge_mode", "charge_start", "charge_stop", "charge_limit", "reduced_current", "ac_start", "ac_stop",
  "aux_heating_start", "aux_heating_stop", "ventilation_start", "ventilation_stop", "charging_profile"];
/** Commands that share a control: a switch is busy while either of its commands runs. */
const GROUPS = { lock: "lock", unlock: "lock", ac_start: "climate", ac_stop: "climate", charge_start: "charging", charge_stop: "charging",
  window_heating_start: "window_heating", window_heating_stop: "window_heating", camping_start: "camping", camping_stop: "camping",
  ventilation_start: "ventilation", ventilation_stop: "ventilation", aux_heating_start: "aux", aux_heating_stop: "aux" };
export const busy = (key) => S.pending[key];

export async function act(name, body = {}, label = "Command") {
  const key = GROUPS[name] || name;
  if (!api) { S.rev++; return false; }
  // one change at a time per setting: a second tap while the car hasn't confirmed the first is put back, and said so
  if (S.pending[key]) { S.rev++; toast("Still waiting for the car to confirm the last change. Try again in a moment."); return false; }
  const needsPin = ["lock", "unlock", "aux_heating_start"].includes(name) && !body.spin;
  // Face ID runs straight from the tap: nothing may be awaited before it, or the phone won't start it
  // Face ID in place of the S-PIN, when it's set up (lib/spinVault.js): that Face ID is the check that it's you too
  let viaFace = false;
  if (needsPin && settings.spinVault?.ct) {
    const r = await spinByFaceId();
    if (r === null) { S.rev++; return false; }
    if (r !== "type") { body.spin = r; viaFace = true; }
  }
  // opening the car, or drawing on its battery while it's parked and locked: check it's you first (lib/verify.js)
  if (!viaFace && !(await verifyCommand(name, label))) { S.rev++; return false; }
  if (needsPin && !body.spin) {
    const spin = await askPin(label);
    if (!spin) { S.rev++; return false; }
    body.spin = spin;
  }
  S.pending[key] = "sending";
  try {
    await api.action(settings.vin, name, body);
    toast(label + ": accepted by the car", "ok");
    S.pending[key] = "waiting";
    if (["departure_timer", "charging_profile", "departure_min_soc"].includes(name)) { delete S.pending[key]; loadPlans(true).catch(() => {}); }
    const pub = S.data?.source === "public" && PUBLIC_CMDS.includes(name);
    (pub ? [25000, 120000] : [8000, 20000, 45000]).forEach((ms, i, all) => setTimeout(async () => {
      if (i === all.length - 2) delete S.pending[key];
      if (!S.loading) await refresh(true);
    }, ms));
    return true;
  } catch (e) {
    delete S.pending[key];
    if (!e.handled) toast(label + " failed: " + e.message, "bad");
    return false;
  } finally { S.rev++; } // switches redraw from what the car really reports
}

// ------------------------------------------------------------------ API key notices
/** Škoda's hourly requests, as they stand now: the count is back to the full limit once the reset time has passed. */
export function quotaNow() {
  const q = S.data?.quota; if (!q || q.remaining == null) return null;
  S.tick; // re-checks every minute
  const reset = q.resetAt ? Date.parse(q.resetAt) : null;
  if (reset && Date.now() >= reset) return { limit: q.limit, remaining: q.limit ?? null, resetAt: null, fresh: true };
  return { limit: q.limit, remaining: Math.max(0, q.remaining), resetAt: q.resetAt, minutes: reset ? Math.max(1, Math.ceil((reset - Date.now()) / 60000)) : null };
}
export function keyNotice() {
  const d = S.data;
  if (d && d.source !== "public" && !settings.apiKey) return { text: "Škoda is switching off the interface this sign-in uses for unofficial apps. To keep the app working, add an API key from the MyŠkoda app in", settings: true };
  if (!d || d.source !== "public") return null;
  const days = d.keyExpiresAt ? Math.floor((Date.parse(d.keyExpiresAt) - Date.now()) / 86400000) : null;
  if (days != null && days <= 14) return { text: `Your MyŠkoda API key expires ${days <= 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}. Create a new one in the MyŠkoda app, then paste it in`, settings: true };
  const q = quotaNow();
  if (q && q.remaining != null && q.remaining <= 3) return { text: `Almost out of Škoda's hourly requests for this car (${q.remaining} left). The app shows the last data until they reset${q.minutes ? ` in ${q.minutes} min` : ""}.` };
  return null;
}
export const keyHint = (k) => (k ? "••••" + k.slice(-4) : "");

// ------------------------------------------------------------------ updates (version.json ships with every release)
let lastUpdateCheck = 0;
export async function checkForUpdate(force = false) {
  if (!force && Date.now() - lastUpdateCheck < 30 * 60000) return S.update;
  lastUpdateCheck = Date.now();
  try {
    const v = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
    S.update = v.version && v.version !== VERSION ? v : null;
  } catch { /* offline: try later */ }
  if (!S.update && (fresh() || pendingBuild)) newerBuild();
  return S.update;
}
// A newer build of the same version (fixes and small changes go out without a new number): move to it quietly,
// once per build, when nothing is open, rather than only on the second time the app is opened.
const openedAt = Date.now();
let backAt = 0, hiddenAt = 0, pendingBuild = false;
document.addEventListener("visibilitychange", () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 5 * 60e3) backAt = Date.now(); });
const fresh = () => Date.now() - openedAt < 20e3 || Date.now() - backAt < 20e3;
async function newerBuild() {
  try {
    const b = (await (await fetch("build.json?t=" + Date.now(), { cache: "no-store" })).json())?.build;
    const mine = typeof __BUILD__ !== "undefined" ? __BUILD__ : null;
    if (!b || !mine || b <= mine || sessionStorage.getItem("myskoda.build") === b) return;
    // never while you're using the app: only as it opens, or as you come back to it after 5 minutes or more away
    if (!fresh()) { pendingBuild = true; return; }
    if (S.modal || document.hidden || S.premount) { if (S.premount) setTimeout(newerBuild, 3000); else pendingBuild = true; return; }
    sessionStorage.setItem("myskoda.build", b);
    applyUpdate();
  } catch { /* offline, or a build from before build.json: next time */ }
}
export async function applyUpdate() {
  try {
    await fetch("./", { cache: "reload" }).catch(() => {});
    const keys = await caches.keys();
    // only the app's own files ("myskoda-2.0.0"), never your photos, preferences or the car's picture
    await Promise.all(keys.filter((k) => /^myskoda-\d/.test(k)).map((k) => caches.delete(k)));
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.update().catch(() => {})));
  } catch {}
  // back on the dashboard, where the app starts (a reload otherwise keeps whatever page it was on)
  location.replace(location.href.split("#")[0] + "#/home");
  location.reload();
}
setInterval(() => { if (!document.hidden) checkForUpdate(); }, 30 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkForUpdate(Date.now() - backAt < 2000); }); // back after a while: look now

// ------------------------------------------------------------------ theme: follows the phone until you choose, then sticks
export function applyTheme() {
  const t = settings.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.documentElement.classList.toggle("ion-palette-dark", t === "dark");
  document.documentElement.dataset.theme = t;
  S.themeNow = t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = t === "light" ? "#f2f6fc" : "#08101f";
  return t;
}
matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => { if (!settings.theme) applyTheme(); });
export function setTheme(t) { settings.theme = t; save(); applyTheme(); }

export function openModal(name, arg = null) { S.modalArg = arg; S.modal = name; }
export const ago = (iso) => (S.tick, rel(iso));

// The app icon picked in Settings ("car", the default, or "bolt"): file names for that set, and the page's icon links switched
// to match, so Add to Home Screen uses it. (A Home Screen icon that's already there doesn't change on iPhone.)
export const iconFile = (name) => (settings.appIcon === "bolt" ? "bolt-" + name : name);
export function applyAppIcon() {
  caches.open("myskoda-prefs").then((c) => c.put("icon", new Response(settings.appIcon === "bolt" ? "bolt" : "car"))).catch(() => {});
  document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="manifest"]').forEach((l) => {
    const base = l.getAttribute("href").replace(/^bolt-/, "").replace(/^manifest-bolt/, "manifest");
    l.setAttribute("href", settings.appIcon === "bolt" ? (base.startsWith("manifest") ? "manifest-bolt.webmanifest" : "bolt-" + base) : base);
  });
}
