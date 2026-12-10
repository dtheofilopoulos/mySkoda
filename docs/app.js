/* mySkoda web app */
(() => {
  "use strict";
  const VERSION = "2.7.1";
  const $ = (s, el = document) => el.querySelector(s);
  const view = $("#view");
  const sheet = $("#sheet");
  const KEY = "myskoda.settings";
  const onPages = /github\.io$/.test(location.hostname);

  // ------------------------------------------------------------------ settings
  const DEFAULT_BRIDGE = (window.MYSKODA_BRIDGE || "").replace(/\/+$/, "") || (onPages ? "" : location.origin);
  const settings = Object.assign(
    { url: "", access: "", refresh: "", email: "", vin: "", apiKey: "", plate: "", carName: "", batteryKwh: "", priceAc: "", priceDc: "", currency: "EUR" },
    safeJson(localStorage.getItem(KEY))
  );
  delete settings.token; delete settings.session; delete settings.demo;
  try { localStorage.removeItem("myskoda.last.demo"); } catch {}
  // the bridge address comes from config.js; a stored address only counts for local testing
  const bridgeUrl = () => ((settings.url && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(settings.url) ? settings.url : DEFAULT_BRIDGE || settings.url) || "").replace(/\/+$/, "");
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} }
  function safeJson(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }

  // ------------------------------------------------------------------ api
  const jwtExp = (t) => { try { const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).exp || 0; } catch { return 0; } };
  let renewing = null;

  class BridgeApi {
    constructor(url) { this.url = url; }
    /** Renew Škoda's sign-in key once, before parallel requests would each try to. */
    async fresh() {
      if (!settings.refresh || jwtExp(settings.access) * 1000 > Date.now() + 10 * 60000) return;
      renewing ||= (async () => {
        try {
          const r = await fetch(this.url + "/api/refresh", { method: "POST", headers: { "X-Refresh-Token": settings.refresh } });
          const b = await r.json().catch(() => ({}));
          if (r.ok && b.accessToken) { settings.access = b.accessToken; settings.refresh = b.refreshToken || settings.refresh; save(); }
          else if (r.status === 401 && b.signIn) signedOut(b.error);
        } catch { /* offline: the request itself will report it */ }
      })().finally(() => { renewing = null; });
      await renewing;
    }
    async req(path, opts = {}) {
      if (path !== "/api/login") await this.fresh();
      let res;
      const slow = setTimeout(() => toast("Connecting…"), 4000);
      try {
        res = await fetch(this.url + path, {
          ...opts,
          headers: { ...(settings.access ? { Authorization: "Bearer " + settings.access } : {}), ...(settings.refresh ? { "X-Refresh-Token": settings.refresh } : {}),
            ...(settings.apiKey ? { "X-Api-Key": settings.apiKey } : {}), "Content-Type": "application/json", ...(opts.headers || {}) },
        });
      } catch (e) {
        throw Object.assign(new Error("Can't connect right now. Check your internet connection."), { offline: true });
      } finally { clearTimeout(slow); }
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
    ping() { return this.req("/api/ping"); }
    vehicles() { return this.req("/api/vehicles"); }
    overview(vin, force) { return this.req(`/api/vehicles/${vin}${force ? "?refresh=1" : ""}`); }
    trips(vin, period, offset) { return this.req(`/api/vehicles/${vin}/trips?period=${period}&offset=${offset}`); }
    history(vin, months) { return this.req(`/api/vehicles/${vin}/charging-history?months=${months}`); }
    plans(vin) { return this.req(`/api/vehicles/${vin}/plans`); }
    action(vin, name, body) { return this.req(`/api/vehicles/${vin}/actions/${name}`, { method: "POST", body: JSON.stringify(body || {}) }); }
  }
  let api = null;
  function makeApi() { api = bridgeUrl() && (settings.refresh || (settings.apiKey && settings.vin)) ? new BridgeApi(bridgeUrl()) : null; }
  /** The Škoda ID (extras) sign-in ended; with an API key the app carries on without the extras. */
  function extrasOff(msg) {
    if (!settings.refresh && !settings.access) return;
    settings.access = ""; settings.refresh = ""; save();
    S.trips = null; S.week = null; S.history = null; S.plans = null;
    toast(msg || "Signed out of the Škoda ID extras", "bad");
  }
  function keyProblem(msg) {
    api = null;
    if (sheet.open) sheet.close();
    welcome(msg);
  }
  function signedOut(msg) {
    if (settings.apiKey && settings.vin) { extrasOff(msg); return; }
    signOutAll(msg);
  }
  function signOutAll(msg) {
    settings.apiKey = "";
    settings.access = ""; settings.refresh = ""; save();
    S.vehicles = []; S.data = null; S.plans = null; S.history = null; S.trips = null; S.week = null;
    api = null;
    if (sheet.open) sheet.close();
    welcome(msg);
  }

  // ------------------------------------------------------------------ state
  const S = { tab: ["car", "climate", "charge", "map", "trips"].includes(settings.tab) ? settings.tab : "car", vehicles: [], data: null, loading: false, trips: null, period: "week", offset: 0, temp: null, map: null, chargeView: "now", plans: null, history: null, months: 6, showAll: false };
  const caps = () => (S.data && S.data.vehicle && S.data.vehicle.capabilities) || [];
  const has = (...c) => !caps().length || c.some((x) => caps().includes(x));
  /** Features only the Škoda ID sign-in (old API) has: lock, trips, history, service… */
  const X = () => !S.data || S.data.source !== "public" || !!S.data.extras;
  const op = (n) => (S.data?.vehicle?.operations || []).find((o) => o.name === n);
  /** "today at 9:41 AM", "yesterday at 10:25 PM", or a date */
  const when = (iso) => {
    const d = new Date(iso), now = new Date(), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day0(now) - day0(d)) / 864e5);
    if (Date.now() - d < 90 * 60000) return rel(iso);
    return diff === 0 ? `today at ${t}` : diff === 1 ? `yesterday at ${t}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} at ${t}`;
  };
  const hhmmOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const MODE_LABEL = { MANUAL: "Now", TIMER: "Departure timer", TIMER_CHARGING_WITH_CLIMATISATION: "Timer + climate", PREFERRED_CHARGING_TIMES: "Cheaper hours",
    ONLY_OWN_CURRENT: "Own power only", IMMEDIATE_DISCHARGING: "Discharge", HOME_STORAGE_CHARGING: "Home storage" };
  const PUBLIC_CMDS = ["charge_current", "charge_mode", "charge_start", "charge_stop", "charge_limit", "reduced_current", "ac_start", "ac_stop", "aux_heating_start", "aux_heating_stop", "ventilation_start", "ventilation_stop", "charging_profile"];

  // ------------------------------------------------------------------ format
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d = 0) => (v == null || isNaN(v) ? "–" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
  const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
  const nice = (s) => (s == null ? "–" : String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));
  function rel(iso) {
    if (!iso) return "";
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }
  const weekKm = (t) => {
    if (!t) return null;
    const sum = (t.days || []).reduce((a, d) => a + (Number(d.km) || 0), 0);
    return Math.max(Number(t.totalKm) || 0, sum);
  };

  // Odometer log kept on this phone: the fallback when Škoda reports time but no distance.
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
  // ---- charging: this app's own session log (Škoda only gives a snapshot), battery size and prices
  const chgKey = () => `myskoda.chg.${settings.vin}`;
  function logCharge(d) {
    const c = d?.charging; if (!c || !settings.vin) return;
    const store = safeJson(localStorage.getItem(chgKey()));
    const list = store.sessions || [];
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
  const lastCharge = () => (safeJson(localStorage.getItem(chgKey())).sessions || []).slice(-1)[0] || null;
  /** usable battery kWh: yours from Settings, else the Elroq model's (an estimate) */
  function batteryKwh() {
    const own = Number(String(settings.batteryKwh).replace(",", "."));
    if (own > 0) return { kwh: own, est: false };
    const t = `${S.data?.vehicle?.title || ""} ${S.data?.vehicle?.model || ""} ${S.data?.vehicle?.name || ""}`;
    const m = /\b(85x?|60|50)\b/.exec(t);
    const map = { 85: 77, "85x": 77, 60: 59, 50: 52 };
    return m ? { kwh: map[m[1]], est: true } : null;
  }
  const price = (type) => { const v = Number(String((type === "DC" ? settings.priceDc : settings.priceAc) ?? "").replace(",", ".")); return v > 0 ? v : null; };
  const money = (v) => v == null ? "" : new Intl.NumberFormat(undefined, { style: "currency", currency: settings.currency || "EUR", maximumFractionDigits: 2 }).format(v);
  function mondayStart(now = new Date()) {
    const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
  }
  /** km driven this week according to the odometer log, and since when we know it */
  function odoWeek() {
    const log = safeJson(localStorage.getItem(odoKey())).log || [];
    if (log.length < 1) return null;
    const start = mondayStart();
    const before = [...log].reverse().find((e) => e.t <= start);
    const base = before || log.find((e) => e.t >= start);
    const now = log[log.length - 1];
    if (!base || !now) return null;
    return { km: Math.max(0, now.km - base.km), since: before ? null : base.t };
  }
  /** what to show for the week: Škoda's figure, the odometer's, or "not reported" */
  function weekDistance(t) {
    const skoda = weekKm(t) || 0, odo = odoWeek();
    if (skoda > 0 || (odo && odo.km > skoda)) {
      return odo && odo.km > skoda ? { km: odo.km, note: odo.since ? `since ${new Date(odo.since).toLocaleDateString(undefined, { weekday: "short" })} · from odometer` : "from odometer" } : { km: skoda, note: "" };
    }
    if (t && (t.totalMinutes || 0) > 0) return { km: null, note: odo ? `Škoda reports no distance · tracking odometer${odo.since ? " since " + new Date(odo.since).toLocaleDateString(undefined, { weekday: "short" }) : ""}` : "Škoda reports no distance" };
    return { km: 0, note: "" };
  }
  /** Škoda sends trip times in several shapes; Safari is strict, so try them all. */
  function parseWhen(start, date) {
    const ok = (d) => d instanceof Date && !isNaN(d);
    const day = date ? String(date).slice(0, 10) : null;
    if (start) {
      const t = String(start).trim();
      for (const c of [t, t.replace(" ", "T"), t.replace(" ", "T") + "Z"]) { const d = new Date(c); if (ok(d) && /\d{4}-\d{2}-\d{2}/.test(c)) return { d, hasTime: true }; }
      const hm = t.match(/^(\d{1,2}):(\d{2})/);
      if (hm && day) { const d = new Date(`${day}T${hm[1].padStart(2, "0")}:${hm[2]}:00`); if (ok(d)) return { d, hasTime: true }; }
    }
    if (day) { const d = new Date(day + "T12:00:00"); if (ok(d)) return { d, hasTime: false }; }
    return null;
  }
  const minutes = (m) => (m == null ? "–" : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`);

  // ------------------------------------------------------------------ toast
  function toast(msg, kind = "") {
    const el = document.createElement("div");
    el.className = "toast " + kind;
    el.innerHTML = (kind === "bad" ? icon("warn") : "") + `<span>${esc(msg)}</span>`;
    const box = $("#toasts");
    while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => el.remove(), kind === "bad" ? 6000 : 3500);
  }

  // ------------------------------------------------------------------ loading
  async function loadVehicles() {
    S.vehicles = await api.vehicles();
    if (!S.vehicles.length && settings.vin) return;
    if (!S.vehicles.length) throw new Error("No vehicles on this MyŠkoda account");
    if (!S.vehicles.some((v) => v.vin === settings.vin)) { settings.vin = S.vehicles[0].vin; save(); }
  }
  const cacheKey = () => "myskoda.last." + settings.vin;
  function loadLast() {
    if (!settings.vin) return null;
    const c = safeJson(localStorage.getItem(cacheKey()));
    return c && c.data ? c : null;
  }
  function saveLast() {
    try {
      const prev = loadLast();
      const week = S.week && !S.week.failed ? S.week : prev?.week || null; // never overwrite a good week with nothing
      localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), data: S.data, week }));
    } catch {}
  }

  async function refresh(force = false) {
    if (!api) return welcome();
    S.loading = true; spin(true);
    try {
      if (!S.vehicles.length && !settings.vin) await loadVehicles();
      S.data = await api.overview(settings.vin, force);
      if (S.data.extrasSignedOut) extrasOff();
      if (S.data.notice && force) toast(S.data.notice, "bad");
      S.offline = false;
      logOdometer(S.data); logCharge(S.data);
      saveLast();
      header();
      render();
      const errs = Object.keys(S.data.errors || {}).filter((k) => !["render", "other"].includes(k) && !S.data[k]);
      if (force && errs.length) toast("Some data unavailable: " + errs.join(", "), "");
    } catch (e) {
      if (e.handled) return;
      if (S.data && (e.offline || /connect right now/.test(e.message))) { S.offline = true; render(); toast("Offline: showing the last known status", "bad"); return; }
      toast(e.message, "bad");
      if (!S.data) view.innerHTML = `<div class="card full empty">${icon("warn")}<div>${esc(e.message)}</div><br><button class="btn" data-act="settings">Open settings</button></div>`;
    } finally { S.loading = false; spin(false); }
  }
  // The refresh icon turns slowly and always finishes a whole turn, so quick refreshes don't flicker.
  let spinStart = 0;
  function spin(on) {
    const b = $("#refreshBtn");
    if (on) { spinStart = performance.now(); b.classList.add("spin"); return; }
    const turn = 2400, elapsed = performance.now() - spinStart;
    const wait = Math.max(turn - elapsed, 0) + ((turn - (elapsed % turn)) % turn) * (elapsed > turn ? 1 : 0);
    setTimeout(() => b.classList.remove("spin"), wait);
  }

  function header() {
    const v = S.data?.vehicle || {};
    const car = settings.carName || v.name || v.title || "mySkoda";
    const plate = settings.plate || v.plate || "";
    const title = { climate: "Climate", charge: "Charging", map: "Location", trips: "Trips" }[S.tab];
    // Home shows the car; every other section names itself, with the car underneath
    $("#carName .name").textContent = title || car;
    $("#carPlate").textContent = title ? [car, plate].filter(Boolean).join(" · ") : plate;
    $("#carName").classList.toggle("section", !!title);
    const chargeTab = $('[data-tab="charge"]');
    chargeTab.hidden = !(S.data?.charging || has("CHARGING", "CHARGING_MEB", "CHARGING_MQB"));
    $('[data-tab="trips"]').hidden = !X();
    if (S.tab === "trips" && !X()) S.tab = "car";
  }

  // ------------------------------------------------------------------ actions
  // Which on-screen controls belong to which command (for the "sending / waiting" state)
  const CONTROLS = {
    lock: '[data-act="lock"],[data-act="unlock"],[data-toggle="lock_state"]', unlock: '[data-act="lock"],[data-act="unlock"],[data-toggle="lock_state"]',
    ac_start: '[data-act="ac_start"],[data-act="ac_stop"],[data-toggle="climate"]', ac_stop: '[data-act="ac_start"],[data-act="ac_stop"],[data-toggle="climate"]',
    target_temperature: '[data-act="target_temperature"]',
    charge_start: '[data-act="charge_start"],[data-act="charge_stop"],[data-toggle="charging"]', charge_stop: '[data-act="charge_start"],[data-act="charge_stop"],[data-toggle="charging"]',
    charge_limit: "[data-limit]", departure_min_soc: "[data-minsoc]",
    window_heating_start: '[data-toggle="window_heating"]', window_heating_stop: '[data-toggle="window_heating"]',
    seat_heating: '[data-toggle="seat_left"],[data-toggle="seat_right"]',
    camping_start: '[data-toggle="camping"]', camping_stop: '[data-toggle="camping"]',
    departure_timer: "[data-timer-toggle]",
  };
  const controlsFor = (name) => CONTROLS[name] || `[data-act="${name}"],[data-toggle="${name}"]`;
  S.pending = {};
  function markPending() {
    for (const [name, phase] of Object.entries(S.pending)) {
      document.querySelectorAll(controlsFor(name)).forEach((el) => {
        const host = el.matches("input") ? el.closest(".switch") || el : el;
        host.classList.add("pending");
        host.setAttribute("aria-busy", "true");
        el.disabled = true;
        const sub = host.matches(".act, .lock-btn") && host.querySelector("span");
        if (sub) sub.textContent = phase === "sending" ? "Sending…" : "Waiting for car…";
      });
    }
  }

  async function act(name, body = {}, label = "Command") {
    if (!api || S.pending[name]) return;
    if (["lock", "unlock", "aux_heating_start"].includes(name) && !body.spin) {
      const spin = await askPin(label);
      if (!spin) { render(); return; }
      body.spin = spin;
    }
    S.pending[name] = "sending"; markPending();
    try {
      await api.action(settings.vin, name, body);
      toast(label + ": accepted by the car", "ok");
      S.pending[name] = "waiting"; markPending();
      if (["departure_timer", "charging_profile", "departure_min_soc"].includes(name)) { S.plans = null; delete S.pending[name]; if (S.tab === "charge") viewCharge(); }
      const pub = S.data?.source === "public" && PUBLIC_CMDS.includes(name);
      (pub ? [25000, 120000] : [8000, 20000, 45000]).forEach((ms, i, all) => setTimeout(async () => {
        if (i === all.length - 2) delete S.pending[name];
        if (!S.loading) await refresh(true); else render();
      }, ms));
    } catch (e) {
      delete S.pending[name];
      toast(label + " failed: " + e.message, "bad");
      render(); // puts switches back to what the car really reports
    }
  }

  // ------------------------------------------------------------------ views
  function render() {
    if (!S.data) { view.innerHTML = `<div class="skeleton full"></div><div class="skeleton"></div><div class="skeleton"></div>`; return; }
    document.querySelectorAll(".tabs button").forEach((b) => {
      const on = b.dataset.tab === S.tab;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (S.data) header();
    ({ car: viewCar, climate: viewClimate, charge: viewCharge, map: viewMap, trips: viewTrips }[S.tab] || viewCar)();
    if (S.offline || S.stale) {
      const n = document.createElement("p");
      n.className = "notice full";
      n.textContent = S.offline ? `Offline. Showing the status from ${rel(S.data?.fetched)}.` : `Updating… showing the status from ${rel(S.data?.fetched)}.`;
      view.prepend(n);
    }
    installHint();
    markPending();
  }

  const silhouette = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220" class="car-art" aria-hidden="true">
<defs>
<linearGradient id="sv-paint" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#5d7fc4"/>
<stop offset=".18" stop-color="#3a5aa3"/>
<stop offset=".42" stop-color="#22397a"/>
<stop offset=".5" stop-color="#4f71b8"/>
<stop offset=".56" stop-color="#2a4386"/>
<stop offset="1" stop-color="#121f47"/>
</linearGradient>
<linearGradient id="sv-sheen" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#fff" stop-opacity="0"/>
<stop offset=".35" stop-color="#fff" stop-opacity=".16"/>
<stop offset=".6" stop-color="#fff" stop-opacity=".04"/>
<stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="sv-glass" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#0b1430"/>
<stop offset=".55" stop-color="#1b2c5a"/>
<stop offset="1" stop-color="#0a1226"/>
</linearGradient>
<linearGradient id="sv-refl" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#bcd4ff" stop-opacity=".0"/>
<stop offset=".5" stop-color="#bcd4ff" stop-opacity=".28"/>
<stop offset="1" stop-color="#bcd4ff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="sv-trim" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#1a2440"/><stop offset="1" stop-color="#0a1020"/>
</linearGradient>
<radialGradient id="sv-tyre" cx=".5" cy=".5" r=".5">
<stop offset=".7" stop-color="#151b2b"/><stop offset=".92" stop-color="#232b40"/><stop offset="1" stop-color="#0c111d"/>
</radialGradient>
<radialGradient id="sv-rim" cx=".38" cy=".32" r=".75">
<stop offset="0" stop-color="#eef3fc"/><stop offset=".45" stop-color="#a9b6d1"/><stop offset="1" stop-color="#4a5878"/>
</radialGradient>
<radialGradient id="sv-shadow" cx=".5" cy=".5" r=".5">
<stop offset="0" stop-color="#000" stop-opacity=".7"/><stop offset=".6" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
</radialGradient>
<linearGradient id="sv-drl" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#cfe2ff" stop-opacity=".2"/><stop offset="1" stop-color="#ffffff"/>
</linearGradient>
<linearGradient id="sv-low" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/>
</linearGradient>
<linearGradient id="sv-band" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".13"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<clipPath id="sv-bodyclip">
<path id="sv-shape" d="M58 170 C50 168 47 160 46 150 L44 118 C43 100 45 86 50 74 C53 66 57 60 62 56 L72 50 C88 40 104 33 124 30 L236 25 C276 24 310 25 336 30 C352 33 364 39 376 47 L424 80 C432 85 442 88 454 90 L520 98 C540 101 552 108 558 120 C562 128 563 140 562 152 C561 162 556 170 548 172 L514 172 A52 52 0 0 0 410 172 L198 172 A52 52 0 0 0 94 172 Z"/>
</clipPath>
<g id="sv-wheel">
<circle r="46" fill="url(#sv-tyre)"/>
<circle r="44" fill="none" stroke="#2a3350" stroke-width="1"/>
<circle r="33" fill="#0d1324"/>
<circle r="24" fill="#3a3f4d"/>
<circle r="24" fill="none" stroke="#5a6070" stroke-width="2" stroke-dasharray="2 3"/>
<circle r="12" fill="#b3402e" opacity=".9"/>
<g fill="url(#sv-rim)">
<path id="sv-spoke" d="M-3.2 -9 L-6 -31 C-6 -32 -5 -32.6 -4 -32.6 L4 -32.6 C5 -32.6 6 -32 6 -31 L3.2 -9 Z"/>
<use href="#sv-spoke" transform="rotate(72)"/>
<use href="#sv-spoke" transform="rotate(144)"/>
<use href="#sv-spoke" transform="rotate(216)"/>
<use href="#sv-spoke" transform="rotate(288)"/>
</g>
<circle r="33" fill="none" stroke="url(#sv-rim)" stroke-width="3"/>
<circle r="10" fill="url(#sv-rim)"/>
<circle r="4" fill="#2a3350"/>
</g>
</defs>
<ellipse cx="304" cy="198" rx="276" ry="13" fill="url(#sv-shadow)"/>
<use href="#sv-shape" fill="url(#sv-paint)"/>
<g clip-path="url(#sv-bodyclip)">
<rect x="40" y="94" width="530" height="30" fill="url(#sv-band)"/>
<path d="M90 40 C150 28 260 22 340 30 L340 36 C260 30 150 34 92 46 Z" fill="#fff" opacity=".12"/>
<path d="M430 84 C470 90 520 96 548 104 L546 108 C516 101 470 95 432 90 Z" fill="#fff" opacity=".16"/>
<rect x="40" y="128" width="530" height="46" fill="url(#sv-low)"/>
</g>
<path d="M96 84 L114 50 C120 42 130 38 142 37 L240 33 C280 32 310 33 330 38 C342 41 352 46 362 53 L410 88 Z" fill="#0a1124"/>
<path d="M104 80 L118 52 C123 46 131 43 142 42 L176 40 L176 80 Z" fill="url(#sv-glass)"/>
<path d="M182 80 L182 40 L266 37 L266 84 Z" fill="url(#sv-glass)"/>
<path d="M272 84 L272 37 C296 37 316 38 330 42 C341 45 350 50 358 56 L398 86 Z" fill="url(#sv-glass)"/>
<path d="M110 76 L130 46 L150 44 L128 78 Z M210 80 L236 38 L254 38 L226 80 Z M300 84 L326 42 L340 46 L314 85 Z" fill="url(#sv-refl)"/>
<path d="M96 84 L410 88" stroke="#c6d2ea" stroke-opacity=".55" stroke-width="1.6"/>
<path d="M114 50 C120 42 130 38 142 37 L240 33 C280 32 310 33 330 38 C342 41 352 46 362 53" fill="none" stroke="#c6d2ea" stroke-opacity=".35" stroke-width="1.2"/>
<path d="M60 56 C66 50 76 45 90 42 L96 46 C82 50 72 54 66 60 Z" fill="#0a1124"/>
<path d="M268 88 L268 160 C268 166 266 170 262 172" fill="none" stroke="#0b1530" stroke-opacity=".75" stroke-width="1.4"/>
<path d="M180 84 L180 112 C182 124 190 132 200 136" fill="none" stroke="#0b1530" stroke-opacity=".75" stroke-width="1.4"/>
<path d="M404 90 C398 104 398 120 404 136" fill="none" stroke="#0b1530" stroke-opacity=".75" stroke-width="1.4"/>
<path d="M420 82 C452 86 486 92 520 100" fill="none" stroke="#0b1530" stroke-opacity=".5" stroke-width="1.2"/>
<path d="M60 104 C160 100 300 98 420 100 C470 101 520 106 556 116" fill="none" stroke="#a8bdea" stroke-opacity=".35" stroke-width="1.4"/>
<rect x="226" y="96" width="26" height="4" rx="2" fill="#0e1a3a" opacity=".85"/>
<rect x="352" y="98" width="26" height="4" rx="2" fill="#0e1a3a" opacity=".85"/>
<path d="M394 80 C402 74 418 74 424 80 C426 84 422 88 414 88 L398 88 C392 88 390 84 394 80 Z" fill="#1a2a55"/>
<path d="M398 81 C404 77 414 77 420 81" stroke="#7f98cf" stroke-opacity=".5" stroke-width="1.2" fill="none"/>
<path d="M48 158 L560 158 L560 160 C559 166 555 170 548 172 L514 172 A52 52 0 0 0 410 172 L198 172 A52 52 0 0 0 94 172 L58 172 C52 170 49 165 48 158 Z" fill="url(#sv-trim)"/>
<path d="M90 172 A56 56 0 0 1 202 172 L194 172 A48 48 0 0 0 98 172 Z" fill="url(#sv-trim)"/>
<path d="M406 172 A56 56 0 0 1 518 172 L510 172 A48 48 0 0 0 414 172 Z" fill="url(#sv-trim)"/>
<path d="M524 106 C540 108 552 113 559 121" stroke="#9cc3ff" stroke-opacity=".35" stroke-width="9" stroke-linecap="round" fill="none"/>
<path d="M524 106 C540 108 552 113 559 121" stroke="url(#sv-drl)" stroke-width="3" stroke-linecap="round" fill="none"/>
<path d="M536 140 L560 142" stroke="#0a1124" stroke-width="7" stroke-linecap="round"/>
<path d="M47 92 C52 90 60 90 66 92 L62 104 C56 103 50 103 46 104 Z" fill="#ff3d5e"/>
<path d="M47 92 C52 90 60 90 66 92" stroke="#ffb3c1" stroke-width="1.5" fill="none"/>
<path d="M46 98 L64 98" stroke="#ff3d5e" stroke-width="10" stroke-linecap="round" opacity=".18"/>
<g class="port">
<ellipse class="port-glow" cx="88" cy="118" rx="16" ry="12" fill="#34d6a0" opacity="0"/>
<rect x="78" y="111" width="20" height="14" rx="3" fill="none" stroke="#0b1530" stroke-opacity=".8" stroke-width="1.3"/>
<rect x="84" y="116" width="8" height="4" rx="1" fill="#34d6a0" opacity=".85"/>
</g>
<use href="#sv-wheel" x="146" y="150"/>
<use href="#sv-wheel" x="462" y="150"/>
</svg>`;

  /** One word for what the car is doing right now, with a colour and an explanation. */
  function carStatus(d) {
    const c = d.connection || {}, ch = d.charging || {}, cl = d.climate || {};
    const climateOn = cl.state && !["OFF", "INVALID"].includes(cl.state);
    if (c.unreachable) return { k: "off", t: "Offline", why: "The car can't be reached right now (no mobile signal, or it's in deep sleep). Data shown is the last it sent." };
    if (c.inMotion) return { k: "drive", t: "Driving", why: "The car is moving. Its parked position updates when it stops." };
    if (ch.state === "CHARGING") return { k: "ok", t: "Charging", why: "The car is charging." };
    if (c.ignitionOn) return { k: "drive", t: "Ready", why: "The car is switched on." };
    if (climateOn) return { k: "info", t: nice(cl.state), why: "Climate is running." };
    if (c.batteryProtection) return { k: "warn", t: "Battery protection", why: "The 12 V battery is low, so the car limits remote functions to protect it. Driving or charging restores them." };
    if (ch.state === "CONSERVING") return { k: "info", t: "Plugged in · holding charge", why: "Charging is done; the car keeps the battery at the limit." };
    if (["READY_FOR_CHARGING"].includes(ch.state) || cl.plug === "CONNECTED") return { k: "idle", t: "Plugged in · standby", why: "The car is parked, plugged in and asleep." };
    return { k: "idle", t: "Parked · standby", why: "The car is parked and asleep. Commands wake it; this can take a minute." };
  }

  function viewCar() {
    const d = S.data, st = d.status || {}, r = d.range || {}, m = d.maintenance || {}, h = d.health || {};
    const ch = d.charging || {}, cl = d.climate || null, pos = d.position || null;
    const ev = r.primary?.socPct != null || ch.socPct != null;
    const pct = ev ? (ch.socPct ?? r.primary?.socPct) : r.primary?.fuelPct;
    const range = r.totalKm ?? ch.rangeKm ?? r.primary?.km;
    const mileage = d.odometer?.km ?? h.mileageKm ?? m.mileageKm;
    const locked = st.locked;
    const charging = ch.state === "CHARGING";
    const plugged = cl?.plug === "CONNECTED" || charging || ["READY_FOR_CHARGING", "CONSERVING", "CHARGING"].includes(ch.state);
    const climateOn = cl && cl.state && !["OFF", "INVALID"].includes(cl.state);
    if (S.temp == null) S.temp = cl?.targetC ?? 21;
    const clock = (min) => new Date(Date.now() + min * 60000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

    // one line that says what the battery is doing
    let chargeLine = "";
    if (charging) chargeLine = `Charging${ch.powerKw ? ` · ${num(ch.powerKw, 1)} kW` : ""}${ch.fullAt ? ` · ${num(ch.targetPct)}% at ${hhmmOf(ch.fullAt)}` : ch.minutesToFull != null ? ` · ${num(ch.targetPct)}% at ${clock(ch.minutesToFull)}` : ""}`;
    else if (ev && plugged) chargeLine = `Plugged in${ch.targetPct != null ? ` · limit ${ch.targetPct}%` : ""}`;
    else if (ev && ch.targetPct != null) chargeLine = `Charge limit ${ch.targetPct}%`;

    // doors & windows summary
    const parts = [["doors", "doors"], ["windows", "windows"], ["trunk", "boot"], ["bonnet", "bonnet"], ["sunroof", "sunroof"]];
    const open = parts.filter(([k]) => st[k] === "OPEN").map(([, l]) => l);
    const bodyText = open.length ? `${open.join(", ")} open`.replace(/^\w/, (c) => c.toUpperCase()) : (st.doors ? "All closed" : "Unknown");
    const lightsOn = st.lights === "ON";

    // next departure (loaded in the background)
    const dep = S.plans?.departure;
    const next = dep?.timers?.find((t) => t.id === dep.firstTimerId && t.enabled) || dep?.timers?.find((t) => t.enabled);
    const warnings = (h.warnings || []).filter((w) => w.defects);
    const svcDue = m.inspectionDays != null ? `${num(m.inspectionDays)} days` : m.inspectionKm != null ? `${num(m.inspectionKm)} km` : null;
    const C = 2 * Math.PI * 42;

    // 5S: one check line that only speaks up when something needs attention
    const checks = [];
    if (locked != null) checks.push({ k: locked ? "ok" : "warn", t: locked ? "Locked" : "Unlocked" });
    if (st.doors || open.length) checks.push({ k: open.length ? "warn" : "ok", t: open.length ? bodyText : "All closed" });
    if (lightsOn) checks.push({ k: "warn", t: "Lights on" });
    if (ev && d.charging) checks.push({ k: "ok", t: plugged ? "Plugged in" : "Unplugged", quiet: !plugged });
    if (warnings.length) checks.push({ k: "bad", t: `${warnings.length} warning light${warnings.length > 1 ? "s" : ""}` });
    if ((m.inspectionDays != null && m.inspectionDays <= 30) || (m.inspectionKm != null && m.inspectionKm <= 1000)) checks.push({ k: "warn", t: "Service due " + svcDue });
    if (d.connection?.softwareUpdate && /AVAILABLE|DOWNLOAD|INSTALL|READY/i.test(d.connection.softwareUpdate)) checks.push({ k: "warn", t: "Software update" });
    if (cl?.outsideC != null) checks.push({ k: "info", t: `${num(cl.outsideC, 0)} °C outside` });
    const attention = checks.filter((c) => c.k === "warn" || c.k === "bad").length;

    // widgets: four equal tiles, each opens its section
    const prof = d.profiles || S.plans?.profiles;
    const curProf = prof?.profiles?.find((x) => x.id === prof.currentId) || null;
    const win = curProf?.times?.find((t) => t.enabled);
    const wk = X() && S.week && !S.week.failed ? weekDistance(S.week) : null;
    const odoW = !X() ? odoWeek() : null;
    const widget = (attrs, ic, tone, label, value, sub) => `<button class="widget" ${attrs}>
        <span class="w-ic ${tone}">${icon(ic)}</span><span class="w-l">${label}</span><b class="w-v">${value}</b><span class="w-s">${sub || "&nbsp;"}</span></button>`;
    const planW = ev && d.charging ? widget('data-tab="charge" data-cview="locations"', "bolt", "", "Charging plan",
        prof?.nextChargingTime && !charging ? `From ${esc(prof.nextChargingTime)}` : `Limit ${num(curProf?.targetSoc ?? ch.targetPct)}%`,
        curProf ? `${esc(curProf.name)} · ${win ? `${esc(win.start)}–${esc(win.end)}` : "any time"}` : ch.mode ? esc(MODE_LABEL[ch.mode] || nice(ch.mode)) : "") : "";
    const depW = next ? widget('data-tab="charge" data-cview="timers"', "wake", "", "Next departure", esc(next.time), esc(daysText(next)) + (next.targetSoc ? ` · ${next.targetSoc}%` : "")) : "";
    const distW = X() ? widget('data-tab="trips"', "route", "", "This week", wk ? (wk.km == null ? "–" : `${num(wk.km)} km`) : S.week?.failed ? "–" : "…",
          S.week && !S.week.failed ? [S.week.totalMinutes ? minutes(S.week.totalMinutes) : null, S.week.avgElectric != null ? `${num(S.week.avgElectric, 1)} kWh/100 km` : null].filter(Boolean).join(" · ") : "")
        : widget('data-details="1"', "route", "", "Odometer", mileage != null ? `${num(mileage)} km` : "–", odoW && odoW.km ? `${num(odoW.km)} km this week` : "Total distance");
    const parkW = widget('data-tab="map"', "pin", "", d.connection?.inMotion ? "Driving" : "Parked",
        pos?.address ? esc(pos.address.split(",")[0]) : pos?.lat != null ? "On the map" : "–",
        pos?.address && pos.address.includes(",") ? esc(pos.address.split(",").slice(1).join(",").trim()) : pos ? "" : "No position while driving");
    // even count: pairs side by side; an odd one out (always "Parked") spans the row
    const tiles = [depW, planW, distW].filter(Boolean);
    const widgets = tiles.join("") + parkW.replace('class="widget"', `class="widget${tiles.length % 2 === 0 ? " wide" : ""}"`);

    // controls as switches, the way the official app does it: on = locked / running / charging
    const ctlRow = (name, ic, label, sub, on, tone = "", disabled = false) => `<div class="row ctl-row ${tone}"><span class="lbl"><span class="c-badge">${icon(ic)}</span><div><div class="c-t">${label}</div><div class="muted small">${sub}</div></div></span>
        <label class="switch"><input type="checkbox" data-toggle="${name}" ${on ? "checked" : ""} ${disabled ? "disabled" : ""} aria-label="${label}"><span></span></label></div>`;
    const ctrlRows = [
      has("ACCESS") && locked != null ? ctlRow("lock_state", locked ? "lock" : "unlock", locked ? "Locked" : "Unlocked", locked ? "Doors and boot locked" : "Tap the switch to lock", !!locked, locked ? "safe" : "warn") : "",
      cl ? ctlRow("climate", "fan", climateOn ? esc(nice(cl.state)) : "Climate", climateOn ? (cl.readyAt ? `Ready ${hhmmOf(cl.readyAt)}` : "Running") : `Target ${S.temp.toFixed(1)} °C${cl.outsideC != null ? ` · ${num(cl.outsideC, 0)} °C outside` : ""}`, climateOn, climateOn ? "on" : "") : "",
      d.charging ? ctlRow("charging", "bolt", charging ? "Charging" : "Charging off", plugged ? (charging ? `${num(ch.powerKw, 1)} kW` : "Plugged in") : "Not plugged in", charging, charging ? "on" : "", !plugged && !charging) : "",
    ].filter(Boolean);
    const extraBtns = [has("HONK_AND_FLASH") ? `<button class="btn small-btn" data-act="honk_flash">${icon("horn")}Honk</button><button class="btn small-btn" data-act="flash">${icon("light")}Flash</button>` : "",
      X() ? `<button class="btn small-btn" data-act="wakeup">${icon("wake")}Wake</button>` : ""].join("");
    const target = ch.targetPct ?? null;
    // battery health colours: green from 50%, amber from 20%, red below
    const lvl = pct == null ? "" : pct >= 50 ? "lv-ok" : pct >= 20 ? "lv-mid" : "lv-low";

    view.innerHTML = `
      <section class="hero2 full ${charging ? "charging" : ""} ${lvl}">
        <div class="hero-img">${d.vehicle.render ? `<img src="${esc(d.vehicle.render)}" alt="" onerror="this.replaceWith(document.createRange().createContextualFragment(window.__sil))">` : silhouette}</div>
        <div class="hero-top">
          ${(() => { const cs = carStatus(d); return `<button class="status-pill ${cs.k}" data-why="${esc(cs.why)}">${esc(cs.t)}</button>`; })()}
          <span class="muted small">${(st.updated || r.updated || ch.updated) ? `Updated ${when(st.updated || r.updated || ch.updated)}` : ""}</span>
        </div>
        <div class="hero-nums">
          <div class="pct">${num(pct)}<small>%</small></div>
          <div class="rng"><b>${num(range)}</b><span>km ${ev ? "range" : ""}</span></div>
        </div>
        <div class="batt" role="img" aria-label="Battery ${num(pct)} percent${target ? `, limit ${target} percent` : ""}">
          <i style="width:${Math.max(2, Math.min(100, pct || 0))}%"></i>
          ${target && target < 100 ? `<em style="left:${target}%" title="Charge limit"></em>` : ""}
        </div>
        <div class="hero-sub">${esc((charging ? [ch.powerKw ? `${num(ch.powerKw, 1)} kW` : null, ch.fullAt ? `${num(target)}% at ${hhmmOf(ch.fullAt)}` : ch.minutesToFull != null ? `${num(target)}% in ${minutes(ch.minutesToFull)}` : null, ch.rateKmh ? `+${num(ch.rateKmh)} km/h` : null]
          : [target ? `Limit ${target}%` : null, ev && !plugged ? "Not plugged in" : null]).filter(Boolean).join(" · "))}</div>
      </section>

      ${keyNotice()}

      <button class="checks full ${attention ? "attn" : ""}" data-details="1" aria-label="Car details">
        <span class="checks-h">${attention ? `${icon("warn")}${attention} thing${attention > 1 ? "s" : ""} to check` : `${icon("check")}All good`}</span>
        <span class="chips">${checks.filter((c) => !c.quiet || attention).map((c) => `<span class="chip ${c.k === "ok" ? "" : c.k === "info" ? "off" : c.k}">${esc(c.t)}</span>`).join("")}</span>
        <span class="checks-more">Details ›</span>
      </button>

      ${ctrlRows.length ? `<div class="card full ctl-card">${ctrlRows.join("")}${extraBtns ? `<div class="ctl-extra">${extraBtns}</div>` : ""}</div>` : ""}

      <div class="widgets full">${widgets}</div>
    `;

    // fetch this week's trips quietly for the "This week" tile
    // keep showing the last known week; refresh it quietly every 10 minutes
    if (X() && (!S.week || Date.now() - (S.weekAt || 0) > 10 * 60000) && !S.weekLoading && api?.trips) {
      S.weekLoading = true;
      const timeout = new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 45000));
      Promise.race([api.trips(settings.vin, "week", 0), timeout])
        .then((t) => { S.week = t; S.weekAt = Date.now(); saveLast(); if (S.tab === "car") render(); })
        .catch(() => { if (!S.week) { S.week = { failed: true }; if (S.tab === "car") render(); } S.weekAt = Date.now() - 8 * 60000; })
        .finally(() => { S.weekLoading = false; });
    }
    // fetch the departure timers quietly for the "Next departure" tile
    if (has("DEPARTURE_TIMERS") && !S.plans && !S.plansLoading && api?.plans) {
      S.plansLoading = true;
      api.plans(settings.vin).then((p) => { S.plans = p; if (S.tab === "car") render(); }).catch(() => {}).finally(() => { S.plansLoading = false; });
    }
  }
  window.__sil = silhouette;

  /** Everything that used to crowd the dashboard: body, service, vehicle. */
  function openDetails() {
    const d = S.data; if (!d) return;
    const st = d.status || {}, m = d.maintenance || {}, h = d.health || {}, ch = d.charging || {};
    const parts = [["doors", "Doors"], ["windows", "Windows"], ["trunk", "Boot"], ["bonnet", "Bonnet"], ["sunroof", "Sunroof"]];
    const warnings = (h.warnings || []).filter((w) => w.defects);
    const mileage = d.odometer?.km ?? h.mileageKm ?? m.mileageKm;
    const row = (l, v) => `<div class="row"><span class="lbl">${l}</span>${v}</div>`;
    const chip = (v, warnIf) => `<span class="chip ${v === warnIf ? "warn" : v === "UNSUPPORTED" || v == null ? "off" : ""}">${esc(nice(v || "Unknown"))}</span>`;
    openSheet(`
      <h2>Car details<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <h3 class="about-h">Body</h3>
      ${st.locked != null ? row("Lock", `<span class="chip ${st.locked ? "" : "warn"}">${st.locked ? "Locked" : "Unlocked"}</span>`) : ""}
      ${parts.filter(([k]) => st[k] && st[k] !== "UNSUPPORTED").map(([k, l]) => row(l, chip(st[k], "OPEN"))).join("")}
      ${st.lights ? row("Lights", chip(st.lights, "ON")) : ""}
      ${d.climate?.windowHeatingFront && d.climate.windowHeatingFront !== "UNSUPPORTED" ? row("Window heating", [d.climate.windowHeatingFront, d.climate.windowHeatingRear].some((v) => v === "ON") ? `<span class="chip warn">On</span>` : `<span class="chip off">Off</span>`) : ""}
      ${ch.plug ? row("Cable", `<span class="val">${ch.plug === "CONNECTED" ? "Plugged in" : "Unplugged"}${ch.plugLock ? ` · ${ch.plugLock === "LOCKED" ? "locked" : "released"}` : ""}</span>`) : ""}
      ${d.maintenance || d.health ? `<h3 class="about-h">Service</h3>
        ${m.inspectionDays != null || m.inspectionKm != null ? row(`${icon("wrench")}Inspection due`, `<span class="val">${[m.inspectionDays != null ? num(m.inspectionDays) + " days" : null, m.inspectionKm != null ? num(m.inspectionKm) + " km" : null].filter(Boolean).join(" / ")}</span>`) : ""}
        ${m.oilDays != null || m.oilKm != null ? row(`${icon("flame")}Oil service`, `<span class="val">${[m.oilDays != null ? num(m.oilDays) + " days" : null, m.oilKm != null ? num(m.oilKm) + " km" : null].filter(Boolean).join(" / ")}</span>`) : ""}
        ${warnings.length ? warnings.map((w) => row(`<span style="color:var(--warn)">${icon("warn")}${esc(nice(w.category))}</span>`, `<span class="val">${w.defects} warning${w.defects > 1 ? "s" : ""}</span>`)).join("") : row(`${icon("car")}Warning lights`, `<span class="chip">None</span>`)}
        ${m.partner ? row(`<div><div>${esc(m.partner.name)}</div><div class="muted small">${esc([m.partner.street, m.partner.house].filter(Boolean).join(" "))}${m.partner.city ? ", " + esc(m.partner.city) : ""}</div></div>`,
          `<span class="top-actions">${m.partner.phone ? `<a class="icon-btn" href="tel:${esc(m.partner.phone)}" title="Call">${icon("phone")}</a>` : ""}${m.partner.lat ? `<a class="icon-btn" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${m.partner.lat},${m.partner.lon}" title="Directions">${icon("nav")}</a>` : ""}</span>`) : ""}` : ""}
      <h3 class="about-h">Vehicle</h3>
      ${d.vehicle.title || d.vehicle.model ? row("Model", `<span class="val">${esc(d.vehicle.title || d.vehicle.model)} ${esc(d.vehicle.modelYear || "")}</span>`) : ""}
      ${mileage != null ? row("Odometer", `<span class="val">${num(mileage)} km</span>`) : ""}
      ${d.climate?.outsideC != null ? row("Outside", `<span class="val">${num(d.climate.outsideC, 0)} °C</span>`) : ""}
      ${row("VIN", `<span class="val small">${esc(d.vehicle.vin || settings.vin)}</span>`)}
      ${d.vehicle.software ? row("Software", `<span class="val">${esc(d.vehicle.software)}${d.connection?.softwareUpdate ? ` · ${esc(nice(d.connection.softwareUpdate))}` : ""}</span>`) : ""}
      ${d.range?.secondary ? row("Second engine", `<span class="val">${num(d.range.secondary.km)} km</span>`) : ""}
      ${d.range?.adBlueKm != null ? row("AdBlue range", `<span class="val">${num(d.range.adBlueKm)} km</span>`) : ""}
      ${(d.vehicle.operations || []).length ? `<h3 class="about-h">Remote commands</h3>
        <div class="chips">${d.vehicle.operations.map((o) => `<span class="chip off">${esc(nice(o.name.replace(/([A-Z])/g, " $1")))}${o.spin ? " · S-PIN" : ""}</span>`).join("")}</div>` : ""}
      ${(() => {
        // one line when everything arrived together; otherwise only the parts that lag behind
        const f = Object.entries(d.freshness || {}); if (!f.length) return "";
        const newest = Math.max(...f.map(([, t]) => Date.parse(t)));
        const late = f.filter(([, t]) => newest - Date.parse(t) > 30 * 60000);
        return `<h3 class="about-h">Last reported by the car</h3>${row("Latest", `<span class="val">${esc(rel(new Date(newest).toISOString()))}</span>`)}${late.map(([k, t]) => row(esc(k), `<span class="val">${esc(rel(t))}</span>`)).join("")}`;
      })()}
      ${Object.entries(d.errors || {}).filter(([k]) => k !== "extras" && !d[k]).length ? `<h3 class="about-h">Not available</h3>
        ${Object.entries(d.errors).filter(([k]) => k !== "extras" && !d[k]).map(([k, m]) => row(esc(nice(k)), `<span class="val small">${esc(m)}</span>`)).join("")}` : ""}`);
  }

  function viewClimate() {
    const c = S.data.climate;
    if (!c) { view.innerHTML = emptyCard("fan", "Climate data isn't available for this car.", S.data.errors?.climate); return; }
    if (S.temp == null) S.temp = c.targetC ?? 21;
    const on = c.state && !["OFF", "INVALID"].includes(c.state);
    const winOn = c.windowHeatingFront === "ON" || c.windowHeatingRear === "ON";
    view.innerHTML = `
      <div class="card full center">
        <h3>Cabin <small>${c.updated ? rel(c.updated) : ""}</small></h3>
        <span class="state-pill ${on ? "on" : ""}">${icon("fan")}${on ? nice(c.state) : "Off"}${on && c.readyAt ? " · ready " + new Date(c.readyAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}</span>
        <div class="dial">
          <button class="round" data-temp="-0.5" title="Cooler">${icon("minus")}</button>
          <div class="temp" id="temp">${S.temp.toFixed(1)}<sup>°C</sup></div>
          <button class="round" data-temp="0.5" title="Warmer">${icon("plus")}</button>
        </div>
        <div class="muted small">${c.outsideC != null ? `Outside ${num(c.outsideC, 1)} °C` : ""}</div>
        <br>
        <div class="actions">
          ${on ? `<button class="btn danger" data-act="ac_stop">Stop climate</button>
                  ${X() ? `<button class="btn" data-act="target_temperature">Set ${S.temp.toFixed(1)} °C</button>` : ""}`
               : `<button class="btn primary block" data-act="ac_start">Start climate at ${S.temp.toFixed(1)} °C</button>`}
        </div>
      </div>
      <div class="card">
        <h3>Options</h3>
        ${X() ? `<div class="row"><span class="lbl">${icon("window")}Window heating</span>${toggle("window_heating", winOn)}</div>`
          : c.windowHeatingFront && c.windowHeatingFront !== "UNSUPPORTED" ? `<div class="row"><span class="lbl">${icon("window")}Window heating</span><span class="chip ${winOn ? "" : "off"}">${winOn ? "On" : "Off"}</span></div>` : ""}
        ${has("ACTIVE_VENTILATION") && caps().length ? `<div class="row"><span class="lbl">${icon("fan")}<div><div>Ventilation</div><div class="muted small">${[S.data.vent?.state ? nice(S.data.vent.state) : null, S.data.vent?.durationMin ? `runs ${S.data.vent.durationMin} min` : null].filter(Boolean).join(" · ")}</div></div></span>
          ${S.data.vent?.state && !["OFF", "UNKNOWN"].includes(S.data.vent.state) ? `<button class="btn small-btn" data-act="ventilation_stop">Stop</button>` : `<button class="btn small-btn" data-act="ventilation_start">Start</button>`}</div>` : ""}
        ${has("AUXILIARY_HEATING") && caps().length ? `<div class="row"><span class="lbl">${icon("flame")}<div><div>Auxiliary heating</div><div class="muted small">${[S.data.aux?.state ? nice(S.data.aux.state) : null, S.data.aux?.startMode ? nice(S.data.aux.startMode) : null, S.data.aux?.durationMin ? `${S.data.aux.durationMin} min` : null, S.data.aux?.targetC != null ? `${num(S.data.aux.targetC, 1)} °C` : null, S.data.aux?.readyAt ? `ready ${hhmmOf(S.data.aux.readyAt)}` : null].filter(Boolean).join(" · ")}</div></div></span>
          ${S.data.aux?.state && !["OFF", "UNKNOWN"].includes(S.data.aux.state) ? `<button class="btn small-btn" data-act="aux_heating_stop">Stop</button>` : `<button class="btn small-btn" data-act="aux_heating_start">Start</button>`}</div>` : ""}
        ${X() && (c.seatLeft != null || c.seatRight != null) ? `
        <div class="row"><span class="lbl">${icon("flame")}Driver's seat heating</span>${toggle("seat_left", !!c.seatLeft)}</div>
        <div class="row"><span class="lbl">${icon("flame")}Passenger seat heating</span>${toggle("seat_right", !!c.seatRight)}</div>` : ""}
        ${c.acAtUnlock != null ? `<div class="row"><span class="lbl">${icon("unlock")}Start climate when unlocked</span>${X() ? toggle("ac_at_unlock", !!c.acAtUnlock) : `<span class="chip ${c.acAtUnlock ? "" : "off"}">${c.acAtUnlock ? "On" : "Off"}</span>`}</div>` : ""}
        ${c.withoutExternalPower != null ? `<div class="row"><span class="lbl">${icon("bolt")}Run on battery</span>${X() ? toggle("ac_without_external_power", !!c.withoutExternalPower) : `<span class="chip ${c.withoutExternalPower ? "" : "off"}">${c.withoutExternalPower ? "On" : "Off"}</span>`}</div>` : ""}
      </div>
      ${X() && (c.camping != null || has("CAMPING_MODE") && caps().length) ? `<div class="card">
        <h3>Camping mode</h3>
        <div class="row"><span class="lbl">${icon("leaf")}<div><div>Keep the cabin at ${S.temp.toFixed(1)} °C while parked</div>
          <div class="muted small">${c.camping ? (c.campingEndsAt ? "On until " + new Date(c.campingEndsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "On") : "Uses the high-voltage battery"}</div></div></span>
          ${toggle("camping", !!c.camping)}</div>
      </div>` : ""}
      ${X() ? `<div class="card">
        <h3>Timers</h3>
        ${(c.timers || []).length ? c.timers.map((t) => `<div class="row"><span class="lbl"><div><b>${esc(String(t.time || "").slice(0, 5))}</b><div class="muted small">${t.type === "ONE_OFF" ? "Once" : (t.days || []).map((d) => d.slice(0, 2)).join(" ")}</div></div></span><span class="chip ${t.enabled ? "" : "off"}">${t.enabled ? "On" : "Off"}</span></div>`).join("")
          : `<div class="chips"><span class="chip off">None set</span><span class="chip off">Set in the car</span></div>`}
      </div>` : ""}`;
  }

  function viewCharge() {
    const views = [["now", "Now"], X() && has("DEPARTURE_TIMERS") ? ["timers", "Timers"] : null, ["locations", "Locations"], X() ? ["history", "History"] : null].filter(Boolean);
    if (!views.some(([k]) => k === S.chargeView)) S.chargeView = "now";
    const seg = `<div class="seg full subnav">${views.map(([k, l]) => `<button class="${S.chargeView === k ? "on" : ""}" data-cview="${k}">${l}</button>`).join("")}</div>`;
    view.innerHTML = seg + `<div id="cbody" class="cbody"></div>`;
    const body = $("#cbody");
    ({ now: chargeNow, timers: chargeTimers, locations: chargeLocations, history: chargeHistory }[S.chargeView] || chargeNow)(body);
  }

  /** Everything we can work out about the current or last charge */
  function chargeInsights(c) {
    const soc = c.socPct, target = c.targetPct, charging = c.state === "CHARGING";
    const cap = batteryKwh(), pr = price(c.type === "DC" ? "DC" : "AC");
    const kmPerPct = soc ? (c.rangeKm ?? S.data.range?.totalKm) / soc : null;
    const toLimitPct = target != null && soc != null ? Math.max(0, target - soc) : null;
    const toLimitKwh = cap && toLimitPct != null ? (cap.kwh * toLimitPct) / 100 : null;
    const sess = lastCharge();
    const recent = sess && (charging || (sess.end && Date.now() - sess.end < 12 * 3600e3));
    const sAdded = recent && sess.soc0 != null ? ((charging ? soc : sess.socEnd ?? soc) - sess.soc0) : null;
    const kws = recent ? sess.samples.map((x) => x.kw).filter((x) => x > 0) : [];
    const avgKw = kws.length ? kws.reduce((a, b) => a + b, 0) / kws.length : null;
    const peakKw = kws.length ? Math.max(...kws) : null;
    const rows = [];
    const r = (ic, l, v) => rows.push(`<div class="row"><span class="lbl">${icon(ic)}${l}</span><span class="val">${v}</span></div>`);
    if (recent && sAdded > 0) r("bolt", charging ? "This session" : "Last session", `+${num(sAdded)}%${cap ? ` · ≈${num((cap.kwh * sAdded) / 100, 1)} kWh` : ""}${pr && cap ? ` · ≈${money((cap.kwh * sAdded / 100) * pr)}` : ""}`);
    if (recent && (sAdded > 0 || !charging)) r("wake", charging ? "Tracked since" : "Charged", `${when(new Date(sess.start).toISOString())}${!charging && sess.end ? ` – ${hhmmOf(new Date(sess.end).toISOString())}` : ""}`);
    if (avgKw) r("bolt", "Average power", `${num(avgKw, 1)} kW${peakKw && peakKw > avgKw + 0.5 ? ` · peak ${num(peakKw, 1)} kW` : ""}`);
    if (toLimitPct) r("leaf", `To ${target}%`, [`${num(toLimitPct)}%`, toLimitKwh ? `≈${num(toLimitKwh, 1)} kWh` : null, c.minutesToFull != null && charging ? minutes(c.minutesToFull) : null, pr && toLimitKwh ? `≈${money(toLimitKwh * pr)}` : null].filter(Boolean).join(" · "));
    if (kmPerPct && target) r("route", `Range at ${target}%`, `≈${num(kmPerPct * target)} km`);
    if (kmPerPct) r("route", "Range per 1%", `${num(kmPerPct, 1)} km`);
    if (cap) r("bolt", "Usable battery", `${cap.est ? "≈" : ""}${num(cap.kwh)} kWh`);
    if (!rows.length) return "";
    return `<div class="card"><h3>Charging insights</h3>${rows.join("")}
      ${!pr ? `<div class="chips" style="margin-top:var(--s2)"><button class="chip off linkish-chip" data-act="settings">Add your price per kWh</button></div>` : ""}</div>`;
  }

  function chargeNow(view) {
    const c = S.data.charging;
    if (!c) { view.innerHTML = emptyCard("bolt", "Charging data isn't available for this car.", S.data.errors?.charging); return; }
    const soc = c.socPct ?? 0;
    const charging = c.state === "CHARGING";
    const C = 2 * Math.PI * 88;
    const limits = [50, 60, 70, 80, 90, 100];
    view.innerHTML = `
      <div class="card full center ${charging ? "charging" : ""}">
        <h3>Battery <small>${c.updated ? rel(c.updated) : ""}</small></h3>
        <div class="ring-wrap">
          <svg viewBox="0 0 200 200"><circle class="track" cx="100" cy="100" r="88"/>
            <circle class="bar" cx="100" cy="100" r="88" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - soc / 100)}"/></svg>
          <div class="inner"><b>${num(soc)}%</b><span>${num(c.rangeKm)} km</span></div>
        </div>
        <span class="state-pill ${charging ? "on" : ""}">${icon("bolt")}${nice(c.state || "Unknown")}${charging && c.powerKw ? ` · ${num(c.powerKw, 1)} kW` : ""}</span>
        ${charging ? `<div class="chips center-chips">${[c.fullAt ? `${num(c.targetPct)}% at ${hhmmOf(c.fullAt)}` : null,
            c.minutesToFull != null ? `${minutes(c.minutesToFull)} left` : null, c.rateKmh ? `+${num(c.rateKmh)} km/h` : null].filter(Boolean).map((t) => `<span class="chip off">${esc(t)}</span>`).join("")}</div>` : ""}
        ${c.errorReason && c.errorReason !== "OFF" ? `<p class="notice">${esc(nice(c.errorReason))}</p>` : ""}
        <div class="actions" style="margin-top:6px">
          ${charging ? `<button class="btn danger block" data-act="charge_stop">Stop charging</button>` : `<button class="btn ok block" data-act="charge_start">Start charging</button>`}
        </div>
      </div>
      ${chargeInsights(c)}
      <div class="card">
        <h3>Charge limit</h3>
        <div class="seg">${limits.map((l) => `<button class="${c.targetPct === l ? "on" : ""}" data-limit="${l}">${l}</button>`).join("")}</div>
        <div class="chips" style="margin-top:var(--s3)"><span class="chip">80% for daily driving</span></div>
      </div>
      ${(c.modes || []).length > 1 && op("setChargeMode") ? `<div class="card">
        <h3>When to charge</h3>
        <div class="seg">${c.modes.map((m) => `<button class="${c.mode === m ? "on" : ""}" data-mode="${esc(m)}">${esc(MODE_LABEL[m] || nice(m))}</button>`).join("")}</div>

      </div>` : ""}
      <div class="card">
        <h3>Settings</h3>
        ${c.batteryCare != null ? `<div class="row"><span class="lbl">${icon("leaf")}<div><div>Battery care</div>${c.careTargetPct ? `<div class="muted small">Holds at ${c.careTargetPct}%</div>` : ""}</div></span>${X() ? toggle("battery_care", c.batteryCare === "ACTIVATED") : `<span class="chip ${c.batteryCare === "ACTIVATED" ? "" : "off"}">${c.batteryCare === "ACTIVATED" ? "On" : "Off"}</span>`}</div>` : ""}
        ${op("setChargingCurrent")?.params?.includes("maxChargingCurrentAmpere") ? `<div class="row col"><span class="lbl">${icon("bolt")}AC current</span>
          <div class="seg">${[5, 10, 13, 32].map((a) => `<button class="${c.maxAmpere === a ? "on" : ""}" data-amp="${a}">${a} A</button>`).join("")}</div></div>`
          : c.maxCurrent != null ? `<div class="row"><span class="lbl">${icon("bolt")}Reduced AC current</span>${toggle("reduced_current", c.maxCurrent === "REDUCED")}</div>` : ""}
        ${c.autoUnlockPlug != null ? `<div class="row"><span class="lbl">${icon("plug")}Release cable when charged</span>${X() ? toggle("auto_unlock_plug", c.autoUnlockPlug !== "OFF") : `<span class="chip ${c.autoUnlockPlug !== "OFF" ? "" : "off"}">${c.autoUnlockPlug !== "OFF" ? "On" : "Off"}</span>`}</div>` : ""}
        ${c.plug ? `<div class="row"><span class="lbl">${icon("plug")}Cable</span><span class="val">${c.plug === "CONNECTED" ? "Plugged in" : "Unplugged"}${c.plugLock ? ` · ${c.plugLock === "LOCKED" ? "locked" : "released"}` : ""}</span></div>` : ""}
        <div class="row"><span class="lbl">${icon("bolt")}Charger type</span><span class="val">${esc(c.type && c.type !== "OFF" ? c.type : "–")}</span></div>
        ${c.atSavedLocation != null ? `<div class="row"><span class="lbl">${icon("pin")}At a saved charging location</span><span class="val">${c.atSavedLocation ? esc(S.data.profiles?.currentName || "Yes") : "No"}</span></div>` : ""}
      </div>`;
  }

  function viewMap() {
    const p = S.data.position;
    if (!p || p.lat == null) {
      view.innerHTML = emptyCard("pin", S.data.connection?.inMotion ? "The car is being driven. Its position shows once it's parked." : "No parked position yet.", S.data.errors?.position);
      return;
    }
    const ll = `${p.lat},${p.lon}`;
    const v = S.data.vehicle || {};
    const gUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll)}&travelmode=walking`;
    const aUrl = `https://maps.apple.com/?daddr=${encodeURIComponent(ll)}&dirflg=w`;
    // map first, the car's card under it, like the official app
    view.innerHTML = `
      <div class="map-wrap full">
        <iframe class="gmap" title="Where the car is parked" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
          src="https://maps.google.com/maps?q=${encodeURIComponent(ll)}&z=17&hl=en&output=embed"></iframe>
        <div class="map-card">
          <div class="map-title">${esc(settings.carName || v.name || "Your car")}</div>
          <div class="map-addr">${esc(p.address || ll)}</div>
          <div class="chips"><span class="chip">Parked${p.updated ? " · " + esc(rel(p.updated)) : ""}</span><span class="chip off" id="dist" hidden></span></div>
          <div class="map-actions">
            ${has("HONK_AND_FLASH") ? `<button class="btn small-btn" data-act="honk_flash">${icon("horn")}Honk</button><button class="btn small-btn" data-act="flash">${icon("light")}Flash</button>` : ""}
            <span class="grow"></span>
            <a class="icon-btn" href="${gUrl}" target="_blank" rel="noopener" title="Directions in Google Maps" aria-label="Directions in Google Maps">${icon("nav")}</a>
            <a class="icon-btn" href="${aUrl}" target="_blank" rel="noopener" title="Directions in Apple Maps" aria-label="Directions in Apple Maps">${icon("pin")}</a>
            <button class="icon-btn" id="shareCar" title="Share location" aria-label="Share location">${icon("share")}</button>
          </div>
        </div>
      </div>`;
    $("#shareCar").onclick = async () => {
      const url = `https://maps.google.com/?q=${encodeURIComponent(ll)}`;
      try { if (navigator.share) await navigator.share({ title: settings.carName || "My car", text: p.address || "", url }); else { await navigator.clipboard.writeText(url); toast("Link copied", "ok"); } } catch {}
    };
    navigator.geolocation?.getCurrentPosition?.((me) => {
      const R = 6371e3, rad = (x) => (x * Math.PI) / 180;
      const a = Math.sin(rad(p.lat - me.coords.latitude) / 2) ** 2 + Math.cos(rad(me.coords.latitude)) * Math.cos(rad(p.lat)) * Math.sin(rad(p.lon - me.coords.longitude) / 2) ** 2;
      const m = 2 * R * Math.asin(Math.sqrt(a));
      const el = $("#dist");
      if (el) { el.hidden = false; el.textContent = `${m < 1000 ? Math.round(m / 10) * 10 + " m" : num(m / 1000, 1) + " km"} away`; }
    }, () => {}, { timeout: 8000, maximumAge: 60000 });
  }

  async function viewTrips() {
    view.innerHTML = `
      <div class="card full">
        <div class="pager">
          <button class="icon-btn" data-offset="1" title="Earlier">${icon("chev-l")}</button>
          <div class="seg"><button class="${S.period === "week" ? "on" : ""}" data-period="week">Week</button><button class="${S.period === "month" ? "on" : ""}" data-period="month">Month</button></div>
          <button class="icon-btn" data-offset="-1" title="Later" ${S.offset === 0 ? "disabled style='opacity:.35'" : ""}>${icon("chev-r")}</button>
        </div>
        <div id="tripBody"><div class="skeleton" style="margin-top:14px"></div></div>
      </div>`;
    try {
      const key = `${settings.vin}|${S.period}|${S.offset}`;
      if (!S.trips || S.trips.key !== key) S.trips = { key, data: await api.trips(settings.vin, S.period, S.offset) };
      if (S.tab !== "trips") return;
      const t = S.trips.data;
      const max = Math.max(1, ...t.days.map((d) => d.km || 0));
      const fmtDay = (iso) => {
        const d = new Date(iso + "T12:00:00");
        return S.period === "week" ? d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2) : d.getDate();
      };
      const range = t.days.length ? `${new Date(t.days[0].date).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${new Date(t.days[t.days.length - 1].date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
      const cons = t.avgElectric != null ? `${num(t.avgElectric, 1)}<small>kWh</small>` : t.avgFuel != null ? `${num(t.avgFuel, 1)}<small>l</small>` : "–";
      $("#tripBody").innerHTML = `
        <p class="muted small center" style="margin:12px 0 4px">${range}</p>
        <div class="stats">
          ${(() => { const w = S.offset === 0 && S.period === "week" ? weekDistance(t) : { km: weekKm(t) || (t.totalMinutes ? null : 0), note: "" }; return `<div class="stat"><b>${w.km == null ? "–" : num(w.km)}</b><span>km</span></div>`; })()}
          <div class="stat"><b>${minutes(t.totalMinutes)}</b><span>driving</span></div>
          <div class="stat"><b>${cons}</b><span>per 100 km</span></div>
        </div>
        ${!(weekKm(t) > 0) && t.totalMinutes ? `<p class="notice" style="margin:10px 0 0">Škoda recorded ${minutes(t.totalMinutes)} with the car in use but no distance. This can happen when the car's data-sharing or privacy settings limit trip data. ${S.offset === 0 && S.period === "week" ? "The app now keeps its own odometer log, so this week's distance fills in as you drive." : ""}</p>` : ""}
        <div class="bars">${t.days.map((d) => `<div class="b" title="${esc(d.date)}: ${num(d.km)} km${d.trips ? `, ${d.trips} trips` : ""}"><i style="height:${(100 * (d.km || 0)) / max}%"></i>${S.period === "week" || t.days.length <= 10 || new Date(d.date).getDate() % 5 === 1 ? `<span>${fmtDay(d.date)}</span>` : "<span>&nbsp;</span>"}</div>`).join("")}</div>
        ${t.avgSpeed != null ? `<div class="row" style="margin-top:8px"><span class="lbl">Average speed</span><span class="val">${num(t.avgSpeed)} km/h</span></div>` : ""}
        ${t.cost != null ? `<div class="row"><span class="lbl">Estimated cost</span><span class="val">${num(t.cost, 2)} ${esc(t.currency || "")}</span></div>` : ""}
        ${(t.tripList || []).length ? `<h3 class="about-h" style="margin-top:14px">Trips</h3>${t.tripList.map((x) => {
          const when = parseWhen(x.start, x.date);
          const whenTxt = when ? when.d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + (when.hasTime ? " · " + when.d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") : "Trip";
          const route = x.from && x.to ? `${esc(x.from)} → ${esc(x.to)}` : x.to ? `To ${esc(x.to)}` : x.from ? `From ${esc(x.from)}` : "";
          const extra = [x.minutes != null ? minutes(x.minutes) : null, x.electric != null ? `${num(x.electric, 1)} kWh/100` : x.fuel != null ? `${num(x.fuel, 1)} l/100` : null,
            x.socStart != null && x.socEnd != null ? `${x.socStart}→${x.socEnd}%` : null].filter(Boolean).join(" · ");
          return `<div class="row trip"><span class="lbl"><div><div>${whenTxt}</div><div class="muted small">${route}${route && extra ? "<br>" : ""}${extra}</div></div></span><span class="val"><b style="color:var(--text)">${x.km ? num(x.km) + " km" : "–"}</b></span></div>`;
        }).join("")}` : ""}`;
    } catch (e) {
      const b = $("#tripBody");
      if (b) b.innerHTML = `<div class="empty">${icon("route")}<div>${esc(e.message)}</div></div>`;
    }
  }

  // ------------------------------------------------------------------ EV: plans (timers + locations)
  const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
  const dayShort = (d) => new Date(2024, 0, 1 + DAYS.indexOf(d)).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
  const daysText = (t) => t.type === "ONE_OFF" ? `Once, ${t.oneOffDay ? dayShort(t.oneOffDay) : ""}` :
    (t.days || []).length === 7 ? "Every day" : (t.days || []).length === 5 && !t.days.includes("SATURDAY") && !t.days.includes("SUNDAY") ? "Weekdays" : (t.days || []).map(dayShort).join(" ");

  async function loadPlans(el) {
    if (S.plans) return S.plans;
    if (S.data?.source === "public" && !X()) { S.plans = { departure: null, profiles: S.data.profiles, errors: { profiles: S.data.errors?.profiles } }; return S.plans; }
    el.innerHTML = `<div class="skeleton"></div>`;
    S.plans = await api.plans(settings.vin);
    return S.plans;
  }

  async function chargeTimers(el) {
    try {
      const p = await loadPlans(el);
      if (S.tab !== "charge" || S.chargeView !== "timers") return;
      const d = p.departure;
      if (!d) { el.innerHTML = emptyCard("wake", "Departure timers aren't available for this car.", p.errors?.departure); return; }
      el.innerHTML = `
        <div class="card full">
          <h3>Departure timers <small>${d.updated ? rel(d.updated) : ""}</small></h3>
          ${(d.timers || []).map((t) => `
            <div class="row timer">
              <button class="timer-main" data-edit-timer="${t.id}">
                <b>${esc(t.time || "--:--")}</b>
                <span class="muted small">${esc(daysText(t))}${t.id === d.firstTimerId && t.enabled ? " · next" : ""}</span>
                <span class="chips">${t.charging ? `<span class="chip">Charge${t.targetSoc != null ? " to " + t.targetSoc + "%" : ""}</span>` : ""}${t.climatisation ? `<span class="chip">Climate</span>` : ""}</span>
              </button>
              <label class="switch"><input type="checkbox" data-timer-toggle="${t.id}" ${t.enabled ? "checked" : ""}><span></span></label>
            </div>`).join("") || `<div class="muted small">No timers.</div>`}
        </div>
        <div class="card">
          <h3>Shared settings</h3>
          <div class="row"><span class="lbl">${icon("fan")}Cabin temperature</span><span class="val">${d.targetC != null ? num(d.targetC, 1) + " °C" : "–"}</span></div>
          <div class="row"><span class="lbl">${icon("bolt")}Always charge to at least</span></div>
          <div class="seg">${[0, 10, 20, 30, 40, 50].map((v) => `<button class="${d.minSoc === v ? "on" : ""}" data-minsoc="${v}">${v}%</button>`).join("")}</div>
        </div>`;
    } catch (e) { el.innerHTML = emptyCard("warn", e.message); }
  }

  function editTimer(id) {
    const t = S.plans?.departure?.timers?.find((x) => x.id === id);
    if (!t) return;
    let type = t.type === "ONE_OFF" ? "ONE_OFF" : "RECURRING";
    let days = new Set(t.days?.length ? t.days : ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]);
    let once = t.oneOffDay || DAYS[(new Date().getDay() + 6) % 7];
    let soc = t.targetSoc ?? 80;
    openSheet(`
      <h2>Departure timer<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <div class="field"><label>Leave at</label><input type="time" id="tTime" value="${esc(t.time || "07:30")}" required></div>
      <div class="seg" id="tType"><button type="button" data-v="RECURRING">Repeat</button><button type="button" data-v="ONE_OFF">Once</button></div>
      <div class="daypick" id="tDays">${DAYS.map((d) => `<button type="button" data-d="${d}">${dayShort(d)}</button>`).join("")}</div>
      <div class="row"><span class="lbl">${icon("bolt")}Charge by then</span><label class="switch"><input type="checkbox" id="tCharge" ${t.charging ? "checked" : ""}><span></span></label></div>
      <div class="seg" id="tSoc">${[50, 60, 70, 80, 90, 100].map((v) => `<button type="button" data-v="${v}">${v}%</button>`).join("")}</div>
      <div class="row"><span class="lbl">${icon("fan")}Warm or cool the cabin</span><label class="switch"><input type="checkbox" id="tClimate" ${t.climatisation ? "checked" : ""}><span></span></label></div>
      <div class="actions"><button class="btn" value="cancel">Cancel</button><button class="btn primary" value="save">Save</button></div>`);
    const paint = () => {
      sheet.querySelectorAll("#tType button").forEach((b) => b.classList.toggle("on", b.dataset.v === type));
      sheet.querySelectorAll("#tDays button").forEach((b) => b.classList.toggle("on", type === "ONE_OFF" ? b.dataset.d === once : days.has(b.dataset.d)));
      sheet.querySelectorAll("#tSoc button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === soc));
      $("#tSoc", sheet).style.display = $("#tCharge", sheet).checked ? "" : "none";
    };
    sheet.querySelectorAll("#tType button").forEach((b) => b.onclick = () => { type = b.dataset.v; paint(); });
    sheet.querySelectorAll("#tDays button").forEach((b) => b.onclick = () => {
      const d = b.dataset.d;
      if (type === "ONE_OFF") once = d; else if (days.has(d) && days.size > 1) days.delete(d); else days.add(d);
      paint();
    });
    sheet.querySelectorAll("#tSoc button").forEach((b) => b.onclick = () => { soc = Number(b.dataset.v); paint(); });
    $("#tCharge", sheet).onchange = paint;
    paint();
    sheet.addEventListener("close", function done() {
      sheet.removeEventListener("close", done);
      if (sheet.returnValue !== "save") return;
      const body = { id, enabled: true, time: $("#tTime", sheet).value, type, charging: $("#tCharge", sheet).checked,
        climatisation: $("#tClimate", sheet).checked };
      if (type === "ONE_OFF") body.oneOffDay = once; else body.days = [...days];
      if (body.charging) body.targetSoc = soc;
      act("departure_timer", body, `Timer ${body.time}`);
    });
  }

  async function chargeLocations(el) {
    try {
      const p = await loadPlans(el);
      if (S.tab !== "charge" || S.chargeView !== "locations") return;
      const pr = p.profiles;
      if (!pr || !pr.profiles?.length) { el.innerHTML = emptyCard("pin", "No charging locations yet. Save one in the car when it's parked at a charger.", p.errors?.profiles); return; }
      el.innerHTML = pr.profiles.map((x) => `
        <div class="card">
          <h3>${esc(x.name)} ${x.id === pr.currentId ? `<span class="chip">Car is here</span>` : ""}</h3>
          <div class="row"><span class="lbl">${icon("bolt")}Charge to</span><span class="val">${num(x.targetSoc)}%</span></div>
          <div class="row"><span class="lbl">${icon("leaf")}Charge right away up to</span><span class="val">${x.minSocOn === false ? "Off" : num(x.minSoc) + "%"}</span></div>
          <div class="row"><span class="lbl">${icon("plug")}Current</span><span class="val">${x.maxCurrent === "REDUCED" ? "Reduced" : "Maximum"}${x.autoUnlock && x.autoUnlock !== "OFF" ? " · cable released when done" : ""}</span></div>
          <div class="row"><span class="lbl">${icon("wake")}Cheaper-rate hours</span><span class="val">${(x.times || []).filter((t) => t.enabled).map((t) => `${t.start}–${t.end}`).join(", ") || "Any time"}</span></div>
          ${(x.timers || []).length ? `<h3 style="margin-top:12px">Timers</h3>${x.timers.map((t) => `<div class="row"><span class="lbl">${icon("wake")}<div><div>${esc(t.time || "–")}</div><div class="muted small">${t.type === "ONE_OFF" ? esc(nice(t.oneOffDay || "Once")) : esc(daysText({ days: t.days, type: "RECURRING" }))}</div></div></span>
            <label class="switch"><input type="checkbox" data-ptimer="${x.id}:${t.id}" ${t.enabled ? "checked" : ""}><span></span></label></div>`).join("")}` : ""}
          ${x.id === pr.currentId && pr.nextChargingTime ? `<p class="muted small" style="margin:6px 0 0">Next charging starts at ${esc(pr.nextChargingTime)}</p>` : ""}
          <button class="btn block" style="margin-top:10px" data-edit-profile="${x.id}">Edit</button>
        </div>`).join("");
    } catch (e) { el.innerHTML = emptyCard("warn", e.message); }
  }

  function editProfile(id) {
    const x = S.plans?.profiles?.profiles?.find((p) => p.id === id);
    if (!x) return;
    let target = x.targetSoc ?? 80, min = x.minSoc ?? 0;
    openSheet(`
      <h2>${esc(x.name)}<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <div class="field"><label>Charge to</label><div class="seg" id="pT">${[50, 60, 70, 80, 90, 100].map((v) => `<button type="button" data-v="${v}">${v}%</button>`).join("")}</div></div>
      <div class="field"><label>Charge right away (ignoring the hours below) up to</label><div class="seg" id="pM">${[0, 10, 20, 30, 40, 50].map((v) => `<button type="button" data-v="${v}">${v}%</button>`).join("")}</div></div>
      <div class="row"><span class="lbl">Reduced current</span><label class="switch"><input type="checkbox" id="pCur" ${x.maxCurrent === "REDUCED" ? "checked" : ""}><span></span></label></div>
      <div class="row"><span class="lbl">Release cable when charged</span><label class="switch"><input type="checkbox" id="pUnl" ${x.autoUnlock && x.autoUnlock !== "OFF" ? "checked" : ""}><span></span></label></div>
      ${(x.times || []).length ? `<div class="field"><label>Cheaper-rate hours</label>${x.times.map((t) => `
        <div class="slot" data-slot="${t.id}"><label class="switch"><input type="checkbox" ${t.enabled ? "checked" : ""}><span></span></label>
        <input type="time" class="s" value="${esc(t.start)}"><span class="muted">–</span><input type="time" class="e" value="${esc(t.end)}"></div>`).join("")}</div>` : ""}
      <div class="actions"><button class="btn" value="cancel">Cancel</button><button class="btn primary" value="save">Save</button></div>`);
    const paint = () => {
      sheet.querySelectorAll("#pT button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === target));
      sheet.querySelectorAll("#pM button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === min));
    };
    sheet.querySelectorAll("#pT button").forEach((b) => b.onclick = () => { target = Number(b.dataset.v); paint(); });
    sheet.querySelectorAll("#pM button").forEach((b) => b.onclick = () => { min = Number(b.dataset.v); paint(); });
    paint();
    sheet.addEventListener("close", function done() {
      sheet.removeEventListener("close", done);
      if (sheet.returnValue !== "save") return;
      const times = [...sheet.querySelectorAll("[data-slot]")].map((r) => ({ id: Number(r.dataset.slot),
        enabled: r.querySelector("input[type=checkbox]").checked, start: r.querySelector(".s").value, end: r.querySelector(".e").value }));
      const body = { id, targetSoc: target, minSoc: min, maxCurrent: $("#pCur", sheet).checked ? "REDUCED" : "MAXIMUM",
        autoUnlock: $("#pUnl", sheet).checked ? (x.autoUnlock && x.autoUnlock !== "OFF" ? x.autoUnlock : "PERMANENT") : "OFF" };
      if (times.length) body.times = times;
      act("charging_profile", body, `${x.name} settings`);
    });
  }

  // ------------------------------------------------------------------ EV: charging history
  async function chargeHistory(el) {
    el.innerHTML = `<div class="card full"><div class="pager"><span class="muted small">Last</span>
      <div class="seg">${[3, 6, 12].map((m) => `<button class="${S.months === m ? "on" : ""}" data-months="${m}">${m} mo</button>`).join("")}</div></div>
      <div id="hbody"><div class="skeleton" style="margin-top:14px"></div></div></div>`;
    try {
      const key = `${settings.vin}|${S.months}`;
      if (!S.history || S.history.key !== key) S.history = { key, data: await api.history(settings.vin, S.months) };
      if (S.tab !== "charge" || S.chargeView !== "history") return;
      const h = S.history.data, ss = h.sessions || [];
      if (!ss.length) { $("#hbody").innerHTML = `<div class="empty">${icon("bolt")}<div>No charging sessions in this period.</div></div>`; return; }
      const tot = ss.reduce((a, x) => a + (x.kwh || 0), 0), dc = ss.filter((x) => x.type === "DC").reduce((a, x) => a + (x.kwh || 0), 0);
      const kwOf = (x) => (x.kwh && x.minutes ? x.kwh / (x.minutes / 60) : null);
      const avgKw = (t) => { const xs = ss.filter((x) => (t ? x.type === t : true) && kwOf(x)); const k = xs.reduce((a, x) => a + x.kwh, 0), h = xs.reduce((a, x) => a + x.minutes / 60, 0); return h ? k / h : null; };
      const costOf = (x) => { const p = price(x.type); return p && x.kwh ? x.kwh * p : null; };
      const cost = ss.reduce((a, x) => a + (costOf(x) || 0), 0);
      const biggest = ss.reduce((a, x) => ((x.kwh || 0) > (a?.kwh || 0) ? x : a), null);
      const cap = batteryKwh();
      const max = Math.max(1, ...h.months.map((m) => m.kwh));
      const list = S.showAll ? ss : ss.slice(0, 8);
      $("#hbody").innerHTML = `
        <div class="stats" style="margin-top:14px">
          <div class="stat"><b>${num(tot)}<small>kWh</small></b><span>charged</span></div>
          <div class="stat"><b>${ss.length}</b><span>sessions</span></div>
          <div class="stat"><b>${num(tot ? (100 * dc) / tot : 0)}<small>%</small></b><span>fast (DC)</span></div>
        </div>
        <div class="chips" style="margin-top:var(--s3)">
          <span class="chip off">${num(tot / ss.length, 1)} kWh per session</span>
          ${avgKw("AC") ? `<span class="chip off">AC avg ${num(avgKw("AC"), 1)} kW</span>` : ""}
          ${avgKw("DC") ? `<span class="chip warn">DC avg ${num(avgKw("DC"))} kW</span>` : ""}
          ${biggest ? `<span class="chip off">Biggest ${num(biggest.kwh, 1)} kWh</span>` : ""}
          ${cap ? `<span class="chip off">≈${num((100 * tot) / cap.kwh)}% of a full battery</span>` : ""}
          ${cost ? `<span class="chip">≈${money(cost)} total</span>` : ""}
        </div>
        <div class="bars">${h.months.map((m) => `<div class="b" title="${esc(m.month)}: ${num(m.kwh, 1)} kWh in ${m.sessions} sessions">
          <i class="stack" style="height:${(100 * m.kwh) / max}%"><i class="dc" style="height:${m.kwh ? (100 * m.dc) / m.kwh : 0}%"></i></i>
          <span>${new Date(m.month + "-15").toLocaleDateString(undefined, { month: "short" })}</span></div>`).join("")}</div>
        <div class="legend small muted"><span><i class="sw ac"></i>AC</span><span><i class="sw dc"></i>DC</span></div>
        ${list.map((x) => `<div class="row"><span class="lbl"><div><div>${new Date(x.start).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${new Date(x.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div><div class="muted small">${[minutes(x.minutes), kwOf(x) ? `avg ${num(kwOf(x), 1)} kW` : null, costOf(x) ? `≈${money(costOf(x))}` : null].filter(Boolean).join(" · ")}</div></div></span>
          <span class="val"><span class="chip ${x.type === "DC" ? "warn" : ""}">${esc(x.type || "?")}</span> <b style="color:var(--text)">${num(x.kwh, 1)} kWh</b></span></div>`).join("")}
        <div class="actions" style="margin-top:10px">
          ${ss.length > 8 ? `<button class="btn" data-act="history_more">${S.showAll ? "Show fewer" : `Show all ${ss.length}`}</button>` : ""}
          <button class="btn" data-act="history_csv">Export CSV</button>
        </div>`;
    } catch (e) {
      const b = $("#hbody"); if (b) b.innerHTML = `<div class="empty">${icon("warn")}<div>${esc(e.message)}</div></div>`;
    }
  }

  function exportCsv() {
    const ss = S.history?.data?.sessions || [];
    const rows = [["start", "kwh", "minutes", "type"], ...ss.map((x) => [x.start, x.kwh, x.minutes, x.type])];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `charging-sessions-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const toggle = (name, on) => `<label class="switch"><input type="checkbox" data-toggle="${name}" ${on ? "checked" : ""}><span></span></label>`;
  const emptyCard = (ic, msg, err) => `<div class="card full empty">${icon(ic)}<div>${esc(msg)}</div>${err ? `<div class="small" style="margin-top:6px">${esc(err)}</div>` : ""}</div>`;

  // ------------------------------------------------------------------ sheets
  function openSheet(html) {
    sheet.innerHTML = `<div class="grab" aria-hidden="true"></div><form method="dialog" class="sheet">${html}</form>`;
    sheet.style.transform = "";
    if (!sheet.open) sheet.showModal();
    // don't land on the close button (iOS draws a focus ring around it)
    sheet.tabIndex = -1; sheet.focus({ preventScroll: true });
    return sheet;
  }
  // tap outside a sheet closes it; drag its top edge down to dismiss
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close("cancel"); });
  (() => {
    let y0 = null, dy = 0;
    sheet.addEventListener("touchstart", (e) => {
      const onHandle = e.target.closest(".grab, .sheet h2");
      y0 = onHandle || sheet.scrollTop <= 0 && e.target.closest(".grab") ? e.touches[0].clientY : null; dy = 0;
    }, { passive: true });
    sheet.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    sheet.addEventListener("touchend", () => {
      if (y0 == null) return;
      y0 = null;
      if (dy > 90) sheet.close("cancel");
      sheet.style.transform = "";
    });
  })();

  function askPin(label) {
    return new Promise((resolve) => {
      openSheet(`
        <h2>${esc(label)}<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
        <p>Your 4-digit S-PIN. Never stored.</p>
        <div class="pin">${[0, 1, 2, 3].map(() => `<input inputmode="numeric" maxlength="1" pattern="[0-9]" autocomplete="off">`).join("")}</div>
        <div class="actions"><button class="btn" value="cancel">Cancel</button><button class="btn primary" value="ok" id="pinOk">Confirm</button></div>`);
      const inputs = [...sheet.querySelectorAll(".pin input")];
      inputs[0].focus();
      inputs.forEach((inp, i) => {
        inp.addEventListener("input", () => {
          inp.value = inp.value.replace(/\D/g, "").slice(-1);
          if (inp.value && inputs[i + 1]) inputs[i + 1].focus();
          if (inputs.every((x) => x.value)) $("#pinOk").click();
        });
        inp.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !inp.value && inputs[i - 1]) inputs[i - 1].focus(); });
      });
      sheet.addEventListener("close", function done() {
        sheet.removeEventListener("close", done);
        const pin = inputs.map((x) => x.value).join("");
        resolve(sheet.returnValue === "ok" && /^\d{4}$/.test(pin) ? pin : null);
        inputs.forEach((x) => (x.value = ""));
      });
    });
  }

  // "0,52" and "0.52" both work, whatever the phone's keyboard offers
  const dec = (v) => (v == null ? v : String(v).trim().replace(/\s/g, "").replace(",", "."));
  const keyHint = (k) => (k ? "••••" + esc(k.slice(-4)) : "");
  const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  function quotaText() {
    const q = S.data?.quota;
    if (!q || q.remaining == null) return "";
    return `${q.remaining} of ${q.limit ?? "?"} requests left this hour${q.resetAt ? ` · resets ${new Date(q.resetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}`;
  }
  /** A line on the dashboard when the API key is about to expire or the hourly limit is nearly used up. */
  function keyNotice() {
    const d = S.data;
    if (d && d.source !== "public" && !settings.apiKey) return `<p class="notice full">Škoda is switching off the interface this sign-in uses for unofficial apps. Create an API key in the MyŠkoda app and add it in <button class="linkish" data-act="settings">Settings</button> to keep the app working.</p>`;
    if (!d || d.source !== "public") return "";
    const days = d.keyExpiresAt ? Math.floor((Date.parse(d.keyExpiresAt) - Date.now()) / 86400000) : null;
    if (days != null && days <= 14) return `<p class="notice full">Your MyŠkoda API key expires ${days <= 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}. Create a new one in the MyŠkoda app, then paste it in Settings.</p>`;
    if (d.quota?.remaining != null && d.quota.remaining <= 3) return `<p class="notice full">Almost out of Škoda's hourly requests for this car (${d.quota.remaining} left). The app shows the last data until it resets.</p>`;
    return "";
  }

  function openSettings() {
    const cars = S.vehicles.length > 1
      ? `<div class="field"><label>Vehicle</label><select id="sVin">${S.vehicles.map((v) => `<option value="${esc(v.vin)}" ${v.vin === settings.vin ? "selected" : ""}>${esc(v.name || v.title || v.vin)}</option>`).join("")}</select></div>` : "";
    const extrasOn = !!settings.refresh;
    openSheet(`
      <h2>Settings<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <h3 class="about-h">Your car</h3>
      <div class="pair2">
        <div class="field"><label for="sName">Name</label><input id="sName" type="text" maxlength="40" value="${esc(settings.carName)}" placeholder="${esc(S.data?.vehicle?.name || "From Škoda")}"></div>
        <div class="field"><label for="sPlate">Number plate</label><input id="sPlate" type="text" maxlength="15" autocapitalize="characters" spellcheck="false" value="${esc(settings.plate)}" placeholder="${esc(S.data?.vehicle?.plate || "IKX-1234")}"></div>
      </div>
      ${cars}
      <h3 class="about-h">Škoda's official API</h3>
      <div class="row"><span class="lbl">${icon("lock")}${settings.apiKey ? `API key ${keyHint(settings.apiKey)}` : "No API key yet"}</span>
        <button class="btn small-btn" type="button" id="sKeyEdit">${settings.apiKey ? "Change" : "Add"}</button></div>
      <div class="chips">${[S.data?.keyExpiresAt ? `<span class="chip ${Date.parse(S.data.keyExpiresAt) - Date.now() < 14 * 864e5 ? "warn" : ""}">Until ${day(S.data.keyExpiresAt)}</span>` : "",
        S.data?.quota?.remaining != null ? `<span class="chip ${S.data.quota.remaining <= 5 ? "warn" : "off"}">${S.data.quota.remaining}/${S.data.quota.limit ?? "?"} requests left</span>` : "",
        settings.vin ? `<span class="chip off">${esc(settings.vin)}</span>` : ""].join("")}</div>
      <div id="sKeyBox" ${settings.apiKey ? "hidden" : ""}>
        <div class="field"><label for="sKey">New API key</label><input id="sKey" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the key from the MyŠkoda app"></div>
        ${cars ? "" : `<div class="field"><label for="sVinTxt">VIN</label><input id="sVinTxt" type="text" autocapitalize="characters" spellcheck="false" maxlength="17" value="${esc(settings.vin)}"></div>`}
        <p class="small" style="margin:0"><a href="https://go.skoda.eu/api-keys" target="_blank" rel="noopener">Create a key in the MyŠkoda app</a></p>
      </div>
      <h3 class="about-h">Charging</h3>
      <div class="pair2">
        <div class="field"><label for="sPriceAc">Price per kWh, AC</label><input id="sPriceAc" type="text" inputmode="decimal" autocomplete="off" value="${esc(settings.priceAc)}" placeholder="0.20"></div>
        <div class="field"><label for="sPriceDc">Price per kWh, DC</label><input id="sPriceDc" type="text" inputmode="decimal" autocomplete="off" value="${esc(settings.priceDc)}" placeholder="0.55"></div>
      </div>
      <div class="field"><label for="sBatt">Usable battery (kWh)</label><input id="sBatt" type="text" inputmode="decimal" autocomplete="off" value="${esc(settings.batteryKwh)}" placeholder="${(() => { const b = batteryKwh(); return b?.est ? `${b.kwh} (estimate for your model)` : "77"; })()}"></div>
      <h3 class="about-h">Extras</h3>
      <div class="row"><span class="lbl">${icon("car")}<div class="one-line"><div>Škoda ID</div>${extrasOn ? `<div class="muted small ellip">${esc(settings.email || "")}</div>` : ""}</div></span>
        <label class="switch"><input type="checkbox" id="sExtras" ${extrasOn ? "checked" : ""}><span></span></label></div>
      <div class="chips">${["Lock", "Honk", "Trips", "History", "Timers", "Service"].map((t) => `<span class="chip ${extrasOn ? "" : "off"}">${t}</span>`).join("")}</div>
      ${extrasOn ? `<button class="btn" value="extras_off" id="sExtrasOff" hidden></button>` : `<div id="sExtrasBox" hidden>
        <div class="field"><label for="sEmail">Email</label><input id="sEmail" type="email" autocomplete="username" value="${esc(settings.email)}"></div>
        <div class="field"><label for="sPw">Password</label><input id="sPw" type="password" autocomplete="current-password"></div>
        <div class="actions"><button class="btn" value="extras_on">Sign in</button></div>
        <p class="muted small" style="margin-top:var(--s2)">Password goes only to Škoda, never saved.</p>
      </div>`}
      <div class="actions"><button class="btn primary" value="save">Save</button></div>
      <button class="btn quiet-danger" value="logout">Sign out completely</button>
      <p class="small center muted">mySkoda ${esc(VERSION)}</p>`);
    const vals = () => ({ key: $("#sKey", sheet)?.value.trim(), vin: ($("#sVin", sheet)?.value || $("#sVinTxt", sheet)?.value || "").trim().toUpperCase(),
      url: $("#sUrl", sheet)?.value.trim(), plate: $("#sPlate", sheet)?.value.trim().toUpperCase(), priceAc: dec($("#sPriceAc", sheet)?.value), priceDc: dec($("#sPriceDc", sheet)?.value), batt: dec($("#sBatt", sheet)?.value), name: $("#sName", sheet)?.value.trim(), email: $("#sEmail", sheet)?.value.trim(), pw: $("#sPw", sheet)?.value });
    let v0 = null;
    $("#sExtras", sheet)?.addEventListener("change", (e) => {
      if (extrasOn && !e.target.checked) { $("#sExtrasOff", sheet).click(); return; }
      const box = $("#sExtrasBox", sheet); if (box) { box.hidden = !e.target.checked; if (!box.hidden) $("#sEmail", sheet).focus(); }
    });
    $("#sKeyEdit", sheet)?.addEventListener("click", () => { const b = $("#sKeyBox", sheet); b.hidden = !b.hidden; if (!b.hidden) $("#sKey", sheet).focus(); });
    sheet.querySelectorAll("button[value]").forEach((b) => b.addEventListener("click", () => { v0 = vals(); }));
    sheet.addEventListener("close", async function done() {
      sheet.removeEventListener("close", done);
      const v = sheet.returnValue, f = v0 || {};
      if (v === "logout") { if (api && api.logout) await api.logout(); return signOutAll(); }
      if (v === "extras_off") { settings.access = ""; settings.refresh = ""; save(); S.data = null; S.trips = null; S.week = null; S.history = null; S.plans = null; makeApi(); return start(); }
      if (v === "extras_on") {
        if (!f.email || !f.pw) return toast("Enter your Škoda ID email and password.", "bad");
        toast("Signing in for extras…");
        try {
          const r = await new BridgeApi(bridgeUrl()).login(f.email, f.pw);
          S.vehicles = r.vehicles || [];
          if (!settings.vin) settings.vin = S.vehicles[0]?.vin || "";
          save(); S.data = null; S.plans = null; makeApi(); start();
          toast("Extras switched on", "ok");
        } catch (e) { if (!e.handled) toast(e.message, "bad"); }
        return;
      }
      if (v !== "save") return;
      if (f.plate != null) settings.plate = f.plate;
      if (f.priceAc != null) settings.priceAc = f.priceAc;
      if (f.priceDc != null) settings.priceDc = f.priceDc;
      if (f.batt != null) settings.batteryKwh = f.batt;
      if (f.name != null) settings.carName = f.name;
      if (f.key) settings.apiKey = f.key;
      if (f.vin && /^[A-Z0-9]{17}$/.test(f.vin)) settings.vin = f.vin; else if (f.vin) return toast("A VIN has 17 letters and numbers.", "bad");
      if (f.url != null && f.url !== settings.url) { settings.url = f.url; S.vehicles = []; }
      save();
      S.data = null; S.trips = null; S.plans = null; S.history = null;
      makeApi();
      start();
    });
  }

  // ------------------------------------------------------------------ install hint
  function installHint() {
    const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    if (standalone || settings.hideInstall || !/iPhone|iPad|iPod/.test(navigator.userAgent) || $(".install", view)) return;
    const n = document.createElement("div");
    n.className = "install full";
    n.innerHTML = `<span>Install mySkoda: tap <b>Share</b> then <b>Add to Home Screen</b>. It opens full screen with its own icon.</span><button class="icon-btn" aria-label="Dismiss">${icon("x")}</button>`;
    n.querySelector("button").onclick = () => { settings.hideInstall = true; save(); n.remove(); };
    view.prepend(n);
  }

  // ------------------------------------------------------------------ updates
  // version.json is published with every release of the app on GitHub Pages.
  const newer = (a, b) => {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  };
  S.update = null;
  let lastUpdateCheck = 0;
  async function checkForUpdate(force = false) {
    if (!force && Date.now() - lastUpdateCheck < 30 * 60000) return S.update;
    lastUpdateCheck = Date.now();
    try {
      const v = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
      S.update = v.version && newer(v.version, VERSION) ? v : null;
    } catch { /* offline: try again later */ }
    $("#aboutBtn").classList.toggle("has-update", !!S.update);
    $("#aboutBtn").setAttribute("aria-label", S.update ? `About mySkoda, update ${S.update.version} available` : "About mySkoda");
    return S.update;
  }
  async function applyUpdate() {
    // 1. download every app file again, skipping the phone's HTTP cache
    const files = ["./", "index.html", "app.js", "app.css", "config.js", "manifest.webmanifest", "sw.js"];
    await Promise.all(files.map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
    // 2. drop the offline copies and pick up the new service worker
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("myskoda-")).map((k) => caches.delete(k)));
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    } catch {}
    // 3. reload into the new version
    location.reload();
  }

  // ------------------------------------------------------------------ about
  const REPO = "https://github.com/dtheofilopoulos/mySkoda";
  function openAbout() {
    const car = S.data?.vehicle;
    openSheet(`
      <h2>About<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <div class="about-head">
        <img src="icon.svg" alt="" width="64" height="64">
        <div><b>mySkoda</b><span class="muted small">Your Škoda, in the browser</span><span class="works">Works with Škoda Connect</span></div>
      </div>
      <div class="about-rows">
        <div class="row"><span class="lbl">App</span><span class="val" id="abApp">${esc(VERSION)}</span></div>
        <div id="abUpdate"></div>
        ${car ? `<div class="row"><span class="lbl">Car</span><span class="val">${esc(settings.carName || car.name || car.title || "")}</span></div>` : ""}
        ${settings.apiKey ? `<div class="row"><span class="lbl">API key</span><span class="val">${keyHint(settings.apiKey)}</span></div>` : ""}
        ${settings.refresh ? `<div class="row"><span class="lbl">Extras</span><span class="val">${esc(settings.email || "Škoda ID")}</span></div>` : ""}
      </div>
      <h3 class="about-h">How it works</h3>
      <div class="chips"><span class="chip">Official MyŠkoda API</span><span class="chip">Your own API key</span><span class="chip off">${S.data?.quota?.limit ? S.data.quota.limit + " requests per hour" : "Limited requests per hour"}</span><span class="chip off">Recent data reused</span></div>
      <h3 class="about-h">Your data</h3>
      <div class="chips"><span class="chip">Key stays on this device</span><span class="chip">Password never saved</span><span class="chip">S-PIN never saved</span><span class="chip">No personal data kept</span></div>
      <h3 class="about-h">Credits</h3>
      <div class="chips"><a class="chip off" href="https://public.api.connect.skoda-auto.cz/docs" target="_blank" rel="noopener">MyŠkoda Public API</a><a class="chip off" href="https://github.com/skodaconnect/myskoda" target="_blank" rel="noopener">myskoda library</a><span class="chip off">Google Maps</span><span class="chip off">Geist font</span></div>
      <div class="actions">
        <a class="btn" href="${REPO}" target="_blank" rel="noopener">GitHub</a>
        <a class="btn" href="${REPO}/blob/main/CHANGELOG.md" target="_blank" rel="noopener">What's new</a>
        <a class="btn" href="${REPO}/issues/new" target="_blank" rel="noopener">Report issue</a>
      </div>
      <p class="small muted center">Unofficial project, not affiliated with or endorsed by Škoda Auto a.s. Use at your own risk. MIT licence.</p>`);
    const showUpdate = (u) => {
      const box = $("#abUpdate", sheet);
      if (!box) return;
      box.innerHTML = u ? `<div class="update-card">
          <div><b>Update available: ${esc(u.version)}</b>${u.notes?.length ? `<ul>${u.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</div>
          <button type="button" class="btn primary block" id="doUpdate">Update now</button></div>`
        : `<div class="row"><span class="lbl">Updates</span><span class="val">Up to date</span></div>`;
      const b = $("#doUpdate", sheet);
      if (b) b.onclick = () => { b.disabled = true; b.textContent = "Updating…"; applyUpdate(); };
    };
    showUpdate(S.update);
    checkForUpdate(true).then(showUpdate);
  }

  function welcome(msg) {
    document.body.classList.add("welcoming");
    document.querySelectorAll(".tabs button").forEach((b) => (b.hidden = true));
    $("#refreshBtn").hidden = true; $("#settingsBtn").hidden = true;
    $("#carName .name").textContent = "mySkoda";
    $("#carPlate").textContent = "";
    view.innerHTML = `
      <form class="welcome full" id="loginForm" autocomplete="on">
        <img class="logo" src="icon.svg" alt="">
        <h1>Connect your car</h1>
        <p class="muted">mySkoda uses Škoda's official API. In the MyŠkoda app (version 8.16 or later), create an API key for your car, then paste it here with the car's VIN.</p>
        <a class="btn block" href="https://go.skoda.eu/api-keys" target="_blank" rel="noopener">Create an API key in MyŠkoda</a>
        ${msg ? `<p class="notice">${esc(msg)}</p>` : ""}
        <div class="field"><label for="lKey">API key</label><input id="lKey" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(settings.apiKey)}" placeholder="From the MyŠkoda app"></div>
        <div class="field"><label for="lVin">VIN</label><input id="lVin" type="text" autocapitalize="characters" spellcheck="false" maxlength="17" value="${esc(settings.vin)}" placeholder="17 letters and numbers"></div>
        <details class="adv" id="lExtras" ${settings.email && !settings.apiKey ? "open" : ""}><summary>Extras: also sign in with your Škoda ID</summary>
          <p class="small muted">For lock and unlock, honk & flash, trips, charging history, departure timers and service, which the official API doesn't have yet. These use the older app interface, which Škoda is switching off for unofficial apps. Your password goes only to Škoda and is never saved. If you sign in here, the VIN can stay empty.</p>
          <div class="field"><label for="lEmail">Email</label><input id="lEmail" type="email" autocomplete="username" value="${esc(settings.email)}"></div>
          <div class="field"><label for="lPw">Password</label><input id="lPw" type="password" autocomplete="current-password"></div>
        </details>
        <button class="btn primary block" type="submit" id="lGo">Connect</button>
        <div class="chips center-chips"><span class="chip">Key stays on this device</span><span class="chip off">Limited requests per hour</span></div>
        <p class="works center">Works with Škoda Connect</p>
      </form>`;
    installHint();
    if (!DEFAULT_BRIDGE && !settings.url && !msg) {
      const n = document.createElement("p");
      n.className = "notice";
      n.textContent = "Connecting isn't available right now: this copy of mySkoda isn't set up yet.";
      $("#lKey", view).closest(".field").before(n);
    }
    $("#loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const key = $("#lKey").value.trim(), vin = $("#lVin").value.trim().toUpperCase().replace(/\s+/g, "");
      const email = $("#lEmail").value.trim(), pw = $("#lPw").value;
      const url = bridgeUrl();
      if (!url) { toast("This copy of mySkoda isn't set up yet.", "bad"); return; }
      if (!key && !(email && pw)) { toast("Paste your API key, or sign in with your Škoda ID under Extras.", "bad"); return; }
      if (key && vin && !/^[A-Z0-9]{17}$/.test(vin)) { toast("A VIN has 17 letters and numbers.", "bad"); return; }
      if (key && !vin && !(email && pw)) { toast("Enter the car's VIN too.", "bad"); return; }
      const btn = $("#lGo"); btn.disabled = true; btn.textContent = "Connecting…";
      try {
        settings.apiKey = ""; settings.access = ""; settings.refresh = "";
        const a = new BridgeApi(url);
        if (email && pw) {
          settings.email = email;
          const r = await a.login(email, pw);
          S.vehicles = r.vehicles || [];
        }
        settings.apiKey = key;
        settings.vin = vin || (S.vehicles.some((v) => v.vin === settings.vin) ? settings.vin : S.vehicles[0]?.vin || "");
        save();
        S.data = null;
        api = a;
        if (key) {
          const d = await a.overview(settings.vin, true);   // checks the key and the VIN
          S.data = d; saveLast();
        }
        start();
      } catch (err) {
        if (!err.handled) toast(err.message, "bad");
        else { const n = $(".notice", view); if (!n) toast(err.message, "bad"); }
        const b = $("#lGo"); if (b) { b.disabled = false; b.textContent = "Connect"; }
        // a failed sign-in redraws the form: keep what was typed
        if ($("#lKey") && !$("#lKey").value) $("#lKey").value = key;
        if ($("#lVin") && !$("#lVin").value) $("#lVin").value = vin;
        if ($("#lEmail") && email) { $("#lEmail").value = email; $("#lExtras").open = true; }
      }
    });
  }

  // ------------------------------------------------------------------ navigation
  // Each section has its own address (#/charging/locations…), so the back gesture and back button work,
  // and each section remembers how far down you had scrolled.
  const ROUTES = { car: "home", climate: "climate", charge: "charging", map: "location", trips: "trips" };
  const FROM_ROUTE = Object.fromEntries(Object.entries(ROUTES).map(([k, v]) => [v, k]));
  S.scroll = {};
  const routeOf = () => "#/" + ROUTES[S.tab] + (S.tab === "charge" && S.chargeView !== "now" ? "/" + S.chargeView : "");
  function readRoute() {
    const [, sec, sub] = (location.hash.match(/^#\/([a-z]+)(?:\/([a-z]+))?/) || []);
    return FROM_ROUTE[sec] ? { tab: FROM_ROUTE[sec], sub: sub || null } : null;
  }
  function go(tab, sub = null, { push = true, keepScroll = false } = {}) {
    if (tab === "trips" && S.data && !X()) tab = "car";
    const changed = S.tab !== tab || (sub && sub !== S.chargeView);
    S.scroll[S.tab + (S.tab === "charge" ? ":" + S.chargeView : "")] = window.scrollY;
    S.tab = tab; if (tab === "charge" && sub) S.chargeView = sub;
    settings.tab = tab; save();
    if (push && changed) history.pushState({ tab, sub: S.chargeView }, "", routeOf());
    else history.replaceState({ tab, sub: S.chargeView }, "", routeOf());
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const paint = () => render();
    paint(); // instant: no snapshot cross-fade, so the header and tab bar never blur or shift
    const y = keepScroll ? window.scrollY : S.scroll[tab + (tab === "charge" ? ":" + S.chargeView : "")] || 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }
  // hairline under the fixed header once the page is scrolled
  const onScroll = () => document.body.classList.toggle("scrolled", window.scrollY > 4);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("popstate", (e) => {
    const r = e.state || readRoute() || { tab: "car" };
    if (sheet.open) sheet.close();
    go(r.tab, r.sub, { push: false });
  });
  { const r = readRoute(); if (r) { S.tab = r.tab; if (r.sub) S.chargeView = r.sub; } }
  history.replaceState({ tab: S.tab, sub: S.chargeView }, "", routeOf());

  // ------------------------------------------------------------------ events
  document.addEventListener("change", (e) => {
    const sw = e.target.closest("[data-ptimer]");
    if (!sw) return;
    const [pid, tid] = sw.dataset.ptimer.split(":").map(Number);
    S.plans = null;
    act("charging_profile", { id: pid, timers: [{ id: tid, enabled: sw.checked }] }, `Charging timer ${sw.checked ? "on" : "off"}`);
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-details]")) return openDetails();
    const t = e.target.closest("[data-tab],[data-act],[data-temp],[data-mode],[data-amp],[data-limit],[data-period],[data-offset],[data-cview],[data-months],[data-edit-timer],[data-edit-profile],[data-minsoc]");
    if (!t) { const w = e.target.closest("[data-why]"); if (w) toast(w.dataset.why); return; }
    if (t.dataset.minsoc) { S.plans = null; return act("departure_min_soc", { minSoc: Number(t.dataset.minsoc) }, `Minimum charge ${t.dataset.minsoc}%`); }
    if (t.dataset.cview && !t.dataset.tab) { go("charge", t.dataset.cview, { keepScroll: true }); return; }
    if (t.dataset.months) { S.months = Number(t.dataset.months); S.showAll = false; chargeHistory($("#cbody")); return; }
    if (t.dataset.editTimer) return editTimer(Number(t.dataset.editTimer));
    if (t.dataset.editProfile) return editProfile(Number(t.dataset.editProfile));
    if (t.dataset.tab) {
      // tapping the section you're in scrolls it back to the top
      if (t.dataset.tab === S.tab && !t.dataset.cview && t.closest(".tabs")) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      go(t.dataset.tab, t.dataset.cview || null);
      return;
    }
    if (t.dataset.temp) {
      S.temp = Math.min(30, Math.max(16, (S.temp ?? 21) + Number(t.dataset.temp)));
      $("#temp").innerHTML = `${S.temp.toFixed(1)}<sup>°C</sup>`;
      document.querySelectorAll('[data-act="ac_start"],[data-act="target_temperature"]').forEach((b) => {
        b.textContent = b.dataset.act === "ac_start" ? `Start climate at ${S.temp.toFixed(1)} °C` : `Set ${S.temp.toFixed(1)} °C`;
      });
      return;
    }
    if (t.dataset.mode) { act("charge_mode", { mode: t.dataset.mode }, `Charge: ${MODE_LABEL[t.dataset.mode] || nice(t.dataset.mode)}`); return; }
    if (t.dataset.amp) { act("charge_current", { ampere: Number(t.dataset.amp) }, `AC current ${t.dataset.amp} A`); return; }
    if (t.dataset.limit) { act("charge_limit", { limit: Number(t.dataset.limit) }, `Charge limit ${t.dataset.limit}%`); return; }
    if (t.dataset.period) { S.period = t.dataset.period; S.offset = 0; viewTrips(); return; }
    if (t.dataset.offset) { S.offset = Math.max(0, S.offset + Number(t.dataset.offset)); viewTrips(); return; }
    const a = t.dataset.act;
    const labels = { lock: "Lock", unlock: "Unlock", honk_flash: "Honk & flash", flash: "Flash", wakeup: "Wake car",
      ac_stop: "Stop climate", charge_start: "Start charging", charge_stop: "Stop charging",
      ventilation_start: "Start ventilation", ventilation_stop: "Stop ventilation",
      aux_heating_start: "Start auxiliary heating", aux_heating_stop: "Stop auxiliary heating" };
    if (a === "settings") return openSettings();
    if (a === "history_more") { S.showAll = !S.showAll; return chargeHistory($("#cbody")); }
    if (a === "history_csv") return exportCsv();
    if (a === "about") return openAbout();
    if (a === "ac_start") return act("ac_start", { temperature: S.temp }, `Climate ${S.temp.toFixed(1)} °C`);
    if (a === "target_temperature") return act("target_temperature", { temperature: S.temp }, `Temperature ${S.temp.toFixed(1)} °C`);
    if (labels[a]) return act(a, {}, labels[a]);
  });
  document.addEventListener("change", (e) => {
    const tt = e.target.closest("[data-timer-toggle]");
    if (tt) return act("departure_timer", { id: Number(tt.dataset.timerToggle), enabled: tt.checked }, tt.checked ? "Timer on" : "Timer off");
    const t = e.target.closest("[data-toggle]");
    if (!t) return;
    const n = t.dataset.toggle, on = t.checked;
    if (n === "lock_state") return act(on ? "lock" : "unlock", {}, on ? "Lock" : "Unlock");
    if (n === "climate") return act(on ? "ac_start" : "ac_stop", on ? { temperature: S.temp } : {}, on ? `Climate at ${S.temp.toFixed(1)} °C` : "Stop climate");
    if (n === "charging") return act(on ? "charge_start" : "charge_stop", {}, on ? "Start charging" : "Stop charging");
    if (n === "camping") return act(on ? "camping_start" : "camping_stop", on ? { temperature: S.temp } : {}, on ? "Camping mode on" : "Camping mode off");
    if (n === "window_heating") return act(on ? "window_heating_start" : "window_heating_stop", {}, on ? "Window heating on" : "Window heating off");
    if (n === "seat_left" || n === "seat_right") {
      const c = S.data?.climate || {};
      const body = { left: n === "seat_left" ? on : !!c.seatLeft, right: n === "seat_right" ? on : !!c.seatRight };
      return act("seat_heating", body, `${n === "seat_left" ? "Driver" : "Passenger"} seat heating ${on ? "on" : "off"}`);
    }
    if (n === "ac_at_unlock") return act("ac_at_unlock", { enabled: on }, `Climate on unlock ${on ? "on" : "off"}`);
    if (n === "ac_without_external_power") return act("ac_without_external_power", { enabled: on }, `Run on battery ${on ? "on" : "off"}`);
    act(n, { enabled: on }, `${{ battery_care: "Battery care", reduced_current: "Reduced current", auto_unlock_plug: "Cable release" }[n]} ${on ? "on" : "off"}`);
  });
  $("#refreshBtn").addEventListener("click", () => refresh(true));
  $("#settingsBtn").addEventListener("click", openSettings);
  $("#aboutBtn").addEventListener("click", openAbout);
  // light / dark: follows the phone until you choose, then sticks
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === "light" ? "#f2f6fc" : "#08101f";
    $("#themeBtn").setAttribute("aria-label", t === "light" ? "Switch to dark mode" : "Switch to light mode");
  }
  applyTheme(settings.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", (e) => { if (!settings.theme) applyTheme(e.matches ? "light" : "dark"); });
  $("#themeBtn").addEventListener("click", () => {
    settings.theme = document.documentElement.dataset.theme === "light" ? "dark" : "light"; save();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    applyTheme(settings.theme);
  });
  $("#carName").addEventListener("click", () => S.vehicles.length > 1 && openSettings());
  document.addEventListener("visibilitychange", () => { if (!document.hidden && api && Date.now() - lastAuto > 120000) auto(); });

  // keep "updated 3 min ago" honest while the app stays open (not on the map, which would reload)
  setInterval(() => { if (!document.hidden && S.data && !sheet.open && S.tab !== "map" && !S.loading) render(); }, 60000);

  let lastAuto = 0;
  function auto() { lastAuto = Date.now(); if (!S.loading && !sheet.open) refresh(false); }
  setInterval(() => { if (!document.hidden && api) auto(); }, 5 * 60000);

  function start() {
    document.body.classList.remove("welcoming");
    document.querySelectorAll(".tabs button").forEach((b) => (b.hidden = false));
    $("#refreshBtn").hidden = false; $("#settingsBtn").hidden = false;
    if (!api) return welcome();
    const last = !S.data && loadLast();
    if (last) { S.data = last.data; S.week = last.week; S.weekAt = 0; S.stale = true; header(); }
    render();
    refresh(false).finally(() => { if (S.stale) { S.stale = false; render(); } });
  }

  // ------------------------------------------------------------------ pull to refresh
  (() => {
    const ptr = $("#ptr");
    let y0 = null, pull = 0;
    document.addEventListener("touchstart", (e) => {
      if (window.scrollY > 0 || sheet.open || !api || e.target.closest(".gmap, input, .seg")) { y0 = null; return; }
      y0 = e.touches[0].clientY; pull = 0;
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      pull = Math.max(0, e.touches[0].clientY - y0) * 0.5;
      if (window.scrollY > 0) { pull = 0; }
      ptr.style.opacity = Math.min(1, pull / 60);
      ptr.style.transform = `translateY(${Math.min(pull, 80) - 70}px) rotate(${Math.min(pull, 80) * 2}deg)`;
    }, { passive: true });
    document.addEventListener("touchend", () => {
      if (y0 == null) return;
      y0 = null;
      if (pull > 60 && !S.loading) {
        ptr.classList.add("go"); ptr.style.transform = "translateY(10px)";
        S.plans = null; S.history = null; S.trips = null; S.weekAt = 0;
        refresh(true).finally(() => { ptr.classList.remove("go"); ptr.style.opacity = 0; ptr.style.transform = ""; });
      } else { ptr.style.opacity = 0; ptr.style.transform = ""; }
      pull = 0;
    });
  })();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
  makeApi();
  start();
  checkForUpdate(true);
  setInterval(() => { if (!document.hidden) checkForUpdate(); }, 30 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkForUpdate(); });
})();
