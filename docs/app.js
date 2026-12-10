/* mySkoda web app */
(() => {
  "use strict";
  const VERSION = "1.4.0";
  const $ = (s, el = document) => el.querySelector(s);
  const view = $("#view");
  const sheet = $("#sheet");
  const KEY = "myskoda.settings";
  const onPages = /github\.io$/.test(location.hostname);

  // ------------------------------------------------------------------ settings
  const DEFAULT_BRIDGE = (window.MYSKODA_BRIDGE || "").replace(/\/+$/, "") || (onPages ? "" : location.origin);
  const settings = Object.assign(
    { url: "", access: "", refresh: "", email: "", demo: false, vin: "" },
    safeJson(localStorage.getItem(KEY))
  );
  delete settings.token; delete settings.session;
  const bridgeUrl = () => (settings.url || DEFAULT_BRIDGE).replace(/\/+$/, "");
  function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} }
  function safeJson(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }

  // ------------------------------------------------------------------ api
  class BridgeApi {
    constructor(url) { this.url = url; }
    async req(path, opts = {}) {
      let res;
      const slow = setTimeout(() => toast("Waking up the bridge…"), 4000);
      try {
        res = await fetch(this.url + path, {
          ...opts,
          headers: { Authorization: "Bearer " + settings.access, "X-Refresh-Token": settings.refresh,
            "Content-Type": "application/json", ...(opts.headers || {}) },
        });
      } catch (e) {
        throw new Error("Can't reach the bridge at " + this.url);
      } finally { clearTimeout(slow); }
      const at = res.headers.get("X-Access-Token"), rt = res.headers.get("X-Refresh-Token");
      if (at) settings.access = at;
      if (rt) settings.refresh = rt;
      if (at || rt) save();
      const body = await res.json().catch(() => ({}));
      if (res.status === 401 && body.signIn) { signedOut(body.error); throw Object.assign(new Error(body.error), { status: 401, handled: true }); }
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
  function makeApi() { api = settings.demo ? window.DemoApi : (bridgeUrl() && settings.refresh ? new BridgeApi(bridgeUrl()) : null); }
  function signedOut(msg) {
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

  // ------------------------------------------------------------------ format
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d = 0) => (v == null || isNaN(v) ? "–" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
  const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
  const nice = (s) => (s == null ? "–" : String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));
  function rel(iso) {
    if (!iso) return "unknown";
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }
  const minutes = (m) => (m == null ? "–" : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`);

  // ------------------------------------------------------------------ toast
  function toast(msg, kind = "") {
    const el = document.createElement("div");
    el.className = "toast " + kind;
    el.innerHTML = (kind === "bad" ? icon("warn") : "") + `<span>${esc(msg)}</span>`;
    $("#toasts").appendChild(el);
    setTimeout(() => el.remove(), kind === "bad" ? 6000 : 3500);
  }

  // ------------------------------------------------------------------ loading
  async function loadVehicles() {
    S.vehicles = await api.vehicles();
    if (!S.vehicles.length) throw new Error("No vehicles on this MyŠkoda account");
    if (!S.vehicles.some((v) => v.vin === settings.vin)) { settings.vin = S.vehicles[0].vin; save(); }
  }
  async function refresh(force = false) {
    if (!api) return welcome();
    S.loading = true; spin(true);
    try {
      if (!S.vehicles.length) await loadVehicles();
      S.data = await api.overview(settings.vin, force);
      header();
      render();
      const errs = Object.keys(S.data.errors || {});
      if (force && errs.length) toast("Some data unavailable: " + errs.join(", "), "");
    } catch (e) {
      if (e.handled) return;
      toast(e.message, "bad");
      if (!S.data) view.innerHTML = `<div class="card full empty">${icon("warn")}<div>${esc(e.message)}</div><br><button class="btn" data-act="settings">Open settings</button></div>`;
    } finally { S.loading = false; spin(false); }
  }
  function spin(on) { $("#refreshBtn").classList.toggle("spin", on); }

  function header() {
    const v = S.data?.vehicle || {};
    $("#carName .name").textContent = v.name || v.title || "mySkoda";
    $("#carPlate").textContent = [v.plate, settings.demo ? "Demo mode" : null].filter(Boolean).join(" · ");
    const chargeTab = $('[data-tab="charge"]');
    chargeTab.hidden = !(S.data?.charging || has("CHARGING", "CHARGING_MEB", "CHARGING_MQB"));
  }

  // ------------------------------------------------------------------ actions
  async function act(name, body = {}, label = "Command") {
    if (!api) return;
    if (["lock", "unlock", "aux_heating_start"].includes(name) && !body.spin) {
      const spin = await askPin(label);
      if (!spin) return;
      body.spin = spin;
    }
    toast(label + " sent…");
    try {
      await api.action(settings.vin, name, body);
      toast(label + ": accepted by the car", "ok");
      if (["departure_timer", "charging_profile"].includes(name)) { S.plans = null; if (S.tab === "charge") viewCharge(); }
      setTimeout(() => refresh(true), settings.demo ? 100 : 15000);
    } catch (e) {
      toast(label + " failed: " + e.message, "bad");
    }
  }

  // ------------------------------------------------------------------ views
  function render() {
    if (!S.data) { view.innerHTML = `<div class="skeleton full"></div><div class="skeleton"></div><div class="skeleton"></div>`; return; }
    document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === S.tab));
    if (S.tab !== "map" && S.map) { S.map.remove(); S.map = null; }
    ({ car: viewCar, climate: viewClimate, charge: viewCharge, map: viewMap, trips: viewTrips }[S.tab] || viewCar)();
  }

  const silhouette = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 160" class="car-art" aria-hidden="true">
<defs>
<linearGradient id="cbody" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#4a6cb3"/><stop offset=".45" stop-color="#2a4489"/><stop offset="1" stop-color="#172b5e"/>
</linearGradient>
<linearGradient id="cglass" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#a9ccff" stop-opacity=".7"/><stop offset=".45" stop-color="#3e62a6" stop-opacity=".75"/><stop offset="1" stop-color="#0b1733" stop-opacity=".95"/>
</linearGradient>
<linearGradient id="cshine" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<radialGradient id="crim" cx=".42" cy=".38" r=".62">
<stop offset="0" stop-color="#e3ebfb"/><stop offset=".5" stop-color="#8da0c9"/><stop offset="1" stop-color="#34446b"/>
</radialGradient>
<radialGradient id="cshadow" cx=".5" cy=".5" r=".5">
<stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
</radialGradient>
<linearGradient id="clight" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#9cc3ff" stop-opacity="0"/><stop offset="1" stop-color="#f2f7ff"/>
</linearGradient>
</defs>
<ellipse cx="200" cy="146" rx="182" ry="10" fill="url(#cshadow)"/>
<path d="M30 112 C25 100 24 84 27 70 C30 56 38 42 52 31 C58 26 66 23 76 22 L224 21 C236 21 246 25 255 32 L290 56 C296 60 304 62 314 63 L350 66 C364 67 374 74 377 86 L379 100 C380 108 376 114 368 114 L338 114 A38 38 0 0 0 262 114 L134 114 A38 38 0 0 0 58 114 L38 114 C34 114 31 114 30 112 Z" fill="url(#cbody)"/>
<path d="M78 18 L222 17" stroke="#c3d4f5" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>
<path d="M92 18 L92 22 M208 17 L208 21" stroke="#c3d4f5" stroke-opacity=".7" stroke-width="2.5"/>
<path d="M46 60 C49 48 56 37 66 31 C70 29 75 28 82 28 L116 28 L116 60 Z" fill="url(#cglass)"/>
<path d="M122 28 L180 28 L180 60 L122 60 Z" fill="url(#cglass)"/>
<path d="M186 28 L222 28 C232 28 240 31 248 37 L278 60 L186 60 Z" fill="url(#cglass)"/>
<path d="M116 28 L122 28 L122 60 L116 60 Z M180 28 L186 28 L186 60 L180 60 Z" fill="#0d1834"/>
<path d="M200 52 L228 31" stroke="url(#cshine)" stroke-width="6" stroke-linecap="round" opacity=".55"/>
<path d="M60 54 L76 32" stroke="url(#cshine)" stroke-width="4" stroke-linecap="round" opacity=".4"/>
<path d="M32 74 C120 70 250 68 372 74" stroke="#9db5ea" stroke-opacity=".45" stroke-width="1.6" fill="none"/>
<path d="M183 62 L183 110 M118 62 C116 80 116 96 119 108" stroke="#0b1530" stroke-opacity=".7" stroke-width="1.5" fill="none"/>
<rect x="156" y="78" width="16" height="3.6" rx="1.8" fill="#c3d4f5" opacity=".65"/>
<rect x="226" y="78" width="16" height="3.6" rx="1.8" fill="#c3d4f5" opacity=".65"/>
<path d="M262 52 C268 50 276 52 278 58 L266 60 Z" fill="#172b5e"/>
<path d="M30 104 L379 104 L379 106 C379 110 376 114 368 114 L338 114 A38 38 0 0 0 262 114 L134 114 A38 38 0 0 0 58 114 L38 114 C34 114 31 110 30 104 Z" fill="#0c162f"/>
<path d="M55 114 A41 41 0 0 1 137 114" stroke="#0c162f" stroke-width="7" fill="none"/>
<path d="M259 114 A41 41 0 0 1 341 114" stroke="#0c162f" stroke-width="7" fill="none"/>
<path d="M346 70 L374 76" stroke="url(#clight)" stroke-width="4" stroke-linecap="round"/>
<path d="M348 71 L374 76" stroke="#bcd6ff" stroke-width="10" stroke-linecap="round" opacity=".18"/>
<path d="M27 68 L44 66" stroke="#ff5c7a" stroke-width="4" stroke-linecap="round"/>
<path d="M27 68 L44 66" stroke="#ff5c7a" stroke-width="10" stroke-linecap="round" opacity=".2"/>
<g class="port"><circle class="port-glow" cx="70" cy="86" r="9" fill="#34d6a0" opacity="0"/>
<rect x="63" y="81" width="14" height="10" rx="2.5" fill="#0c162f" stroke="#34d6a0" stroke-width="1.5"/></g>
<g id="cwheel">
<circle cx="96" cy="118" r="30" fill="#070e20"/>
<circle cx="96" cy="118" r="20" fill="url(#crim)"/>
<g stroke="#26355b" stroke-width="3.2" stroke-linecap="round">
<path d="M96 101 L96 110 M96 126 L96 135 M79 118 L88 118 M104 118 L113 118 M84 106 L90.3 112.3 M101.7 123.7 L108 130 M108 106 L101.7 112.3 M90.3 123.7 L84 130"/>
</g>
<circle cx="96" cy="118" r="5" fill="#1a2648"/>
</g>
<use href="#cwheel" x="204"/>
</svg>`;

  function viewCar() {
    const d = S.data, st = d.status || {}, r = d.range || {}, m = d.maintenance || {}, h = d.health || {};
    const ch = d.charging || {}, cl = d.climate || null, pos = d.position || null;
    const ev = r.primary?.socPct != null || ch.socPct != null;
    const pct = ev ? (ch.socPct ?? r.primary?.socPct) : r.primary?.fuelPct;
    const range = r.totalKm ?? ch.rangeKm ?? r.primary?.km;
    const mileage = h.mileageKm ?? m.mileageKm;
    const locked = st.locked;
    const charging = ch.state === "CHARGING";
    const plugged = cl?.plug === "CONNECTED" || charging || ["READY_FOR_CHARGING", "CONSERVING", "CHARGING"].includes(ch.state);
    const climateOn = cl && cl.state && !["OFF", "INVALID"].includes(cl.state);
    if (S.temp == null) S.temp = cl?.targetC ?? 21;
    const clock = (min) => new Date(Date.now() + min * 60000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    // one line that says what the battery is doing
    let chargeLine = "";
    if (charging) chargeLine = `Charging${ch.powerKw ? ` · ${num(ch.powerKw, 1)} kW` : ""}${ch.minutesToFull != null ? ` · ${num(ch.targetPct)}% at ${clock(ch.minutesToFull)}` : ""}`;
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

    view.innerHTML = `
      <section class="dash-hero full">
        <div class="hero-img ${charging ? "charging" : ""}">${d.vehicle.render ? `<img src="${esc(d.vehicle.render)}" alt="" onerror="this.replaceWith(document.createRange().createContextualFragment(window.__sil))">` : silhouette}</div>
        <div class="hero-main">
          <div class="soc ${charging ? "charging" : ""}">
            <svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="42"/><circle class="bar" cx="50" cy="50" r="42" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (pct || 0) / 100)}"/></svg>
            <div><b>${num(pct)}<small>%</small></b></div>
          </div>
          <div class="hero-text">
            <div class="big">${num(range)} <small>km</small></div>
            <div class="muted">${chargeLine ? esc(chargeLine) : ev ? "Battery" : "Fuel"}</div>
            <div class="muted small">${num(mileage)} km total · updated ${rel(st.updated || r.updated || ch.updated)}</div>
          </div>
        </div>
      </section>

      <div class="actions3 full">
        ${has("ACCESS") ? `<button class="act ${locked === false ? "warn" : "ok"}" data-act="${locked === false ? "lock" : "unlock"}">
          ${icon(locked === false ? "unlock" : "lock")}<b>${locked == null ? "Lock" : locked ? "Locked" : "Unlocked"}</b><span>${locked === false ? "Tap to lock" : "Tap to unlock"}</span></button>` : ""}
        ${cl ? `<button class="act ${climateOn ? "on" : ""}" data-act="${climateOn ? "ac_stop" : "ac_start"}">
          ${icon("fan")}<b>${climateOn ? nice(cl.state) : "Climate"}</b><span>${climateOn ? "Tap to stop" : `${S.temp.toFixed(1)} °C`}</span></button>` : ""}
        ${d.charging ? `<button class="act ${charging ? "on" : ""}" data-act="${charging ? "charge_stop" : "charge_start"}" ${!plugged && !charging ? "disabled" : ""}>
          ${icon("bolt")}<b>${charging ? "Charging" : "Charge"}</b><span>${charging ? "Tap to stop" : plugged ? "Tap to start" : "Not plugged in"}</span></button>` : ""}
      </div>

      <div class="tiles full">
        ${cl ? `<button class="tile" data-tab="climate">
          <span class="t-h">${icon("fan")}Cabin</span>
          <b>${cl.targetC != null ? num(cl.targetC, 1) + " °C" : "–"}</b>
          <span class="t-s">${climateOn ? nice(cl.state) + (cl.readyAt ? " · ready " + new Date(cl.readyAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "") : cl.camping ? "Camping mode on" : "Off"}${cl.outsideC != null ? ` · outside ${num(cl.outsideC, 0)}°` : ""}</span>
        </button>` : ""}
        <button class="tile" data-tab="map">
          <span class="t-h">${icon("pin")}Parked</span>
          <b class="clip2">${pos?.address ? esc(pos.address.split(",")[0]) : pos?.lat != null ? "On the map" : "Unknown"}</b>
          <span class="t-s">${pos?.address && pos.address.includes(",") ? esc(pos.address.split(",").slice(1).join(",").trim()) + " · " : ""}${pos ? rel(pos.updated) : "No position while driving"}</span>
        </button>
        <button class="tile ${open.length || lightsOn ? "alert" : ""}" data-tab="car" data-scroll="status">
          <span class="t-h">${icon("car")}Doors & windows</span>
          <b>${esc(bodyText)}</b>
          <span class="t-s">${lightsOn ? "Lights on" : "Lights off"}</span>
        </button>
        ${has("DEPARTURE_TIMERS") ? `<button class="tile" data-tab="charge" data-cview="timers">
          <span class="t-h">${icon("wake")}Next departure</span>
          <b>${next ? esc(next.time) : dep ? "None set" : "…"}</b>
          <span class="t-s">${next ? esc(daysText(next)) + (next.charging && next.targetSoc ? ` · ${next.targetSoc}%` : "") : dep ? "Tap to set a timer" : "Loading"}</span>
        </button>` : ""}
        <button class="tile ${warnings.length ? "alert" : ""}" data-tab="car" data-scroll="service">
          <span class="t-h">${icon("wrench")}Service</span>
          <b>${warnings.length ? `${warnings.length} warning${warnings.length > 1 ? "s" : ""}` : svcDue ? "In " + svcDue : "All good"}</b>
          <span class="t-s">${warnings.length ? "Check the details" : svcDue ? "Inspection due" : "No warnings"}</span>
        </button>
        <button class="tile" data-tab="trips">
          <span class="t-h">${icon("route")}This week</span>
          <b>${S.week ? num(S.week.totalKm) + " km" : "…"}</b>
          <span class="t-s">${S.week ? (S.week.avgElectric != null ? `${num(S.week.avgElectric, 1)} kWh/100 km` : S.week.avgFuel != null ? `${num(S.week.avgFuel, 1)} l/100 km` : minutes(S.week.totalMinutes) + " driving") : "Loading"}</span>
        </button>
      </div>

      <div class="quick full">
        ${has("HONK_AND_FLASH") ? `<button class="btn" data-act="honk_flash">${icon("horn")}Honk & flash</button>
        <button class="btn" data-act="flash">${icon("light")}Flash</button>` : ""}
        <button class="btn" data-act="wakeup" title="Ask the car to send fresh data (uses a little battery)">${icon("wake")}Wake car</button>
      </div>

      <div class="card" id="status">
        <h3>Doors, windows & lights</h3>
        ${parts.filter(([k]) => st[k] && st[k] !== "UNSUPPORTED").map(([k, l]) => `<div class="row"><span class="lbl">${l.replace(/^\w/, (c) => c.toUpperCase())}</span><span class="chip ${st[k] === "OPEN" ? "warn" : st[k] === "CLOSED" ? "" : "off"}">${nice(st[k])}</span></div>`).join("")}
        ${st.lights ? `<div class="row"><span class="lbl">Lights</span><span class="chip ${lightsOn ? "warn" : "off"}">${nice(st.lights)}</span></div>` : ""}
      </div>

      <div class="card" id="service">
        <h3>Service <small>${m.updated ? rel(m.updated) : ""}</small></h3>
        ${m.inspectionDays != null || m.inspectionKm != null ? `<div class="row"><span class="lbl">${icon("wrench")}Inspection due</span><span class="val">${[m.inspectionDays != null ? num(m.inspectionDays) + " days" : null, m.inspectionKm != null ? num(m.inspectionKm) + " km" : null].filter(Boolean).join(" / ")}</span></div>` : ""}
        ${m.oilDays != null || m.oilKm != null ? `<div class="row"><span class="lbl">${icon("flame")}Oil service</span><span class="val">${[m.oilDays != null ? num(m.oilDays) + " days" : null, m.oilKm != null ? num(m.oilKm) + " km" : null].filter(Boolean).join(" / ")}</span></div>` : ""}
        ${warnings.length ? warnings.map((w) => `<div class="row"><span class="lbl" style="color:var(--warn)">${icon("warn")}${nice(w.category)}</span><span class="val">${w.defects} warning${w.defects > 1 ? "s" : ""}</span></div>`).join("") : `<div class="row"><span class="lbl">${icon("car")}Warning lights</span><span class="chip">None</span></div>`}
        ${m.partner ? `<div class="row"><span class="lbl"><div><div>${esc(m.partner.name)}</div><div class="muted small">${esc([m.partner.street, m.partner.house].filter(Boolean).join(" "))}${m.partner.city ? ", " + esc(m.partner.city) : ""}</div></div></span>
          <span class="top-actions">${m.partner.phone ? `<a class="icon-btn" href="tel:${esc(m.partner.phone)}" title="Call">${icon("phone")}</a>` : ""}${m.partner.lat ? `<a class="icon-btn" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${m.partner.lat},${m.partner.lon}" title="Directions">${icon("nav")}</a>` : ""}</span></div>` : ""}
      </div>

      ${d.vehicle.title || d.vehicle.software ? `<div class="card full"><h3>Vehicle</h3>
        <div class="row"><span class="lbl">Model</span><span class="val">${esc(d.vehicle.title || d.vehicle.model)} ${esc(d.vehicle.modelYear || "")}</span></div>
        <div class="row"><span class="lbl">VIN</span><span class="val small">${esc(d.vehicle.vin)}</span></div>
        ${d.vehicle.software ? `<div class="row"><span class="lbl">Software</span><span class="val">${esc(d.vehicle.software)}</span></div>` : ""}
      </div>` : ""}
    `;

    // fetch this week's trips quietly for the "This week" tile
    if (!S.week && !S.weekLoading && api?.trips) {
      S.weekLoading = true;
      api.trips(settings.vin, "week", 0).then((t) => { S.week = t; if (S.tab === "car") viewCar(); }).catch(() => { S.week = { totalKm: null }; }).finally(() => { S.weekLoading = false; });
    }
    // fetch the departure timers quietly for the "Next departure" tile
    if (has("DEPARTURE_TIMERS") && !S.plans && !S.plansLoading && api?.plans) {
      S.plansLoading = true;
      api.plans(settings.vin).then((p) => { S.plans = p; if (S.tab === "car") viewCar(); }).catch(() => {}).finally(() => { S.plansLoading = false; });
    }
  }
  window.__sil = silhouette;

  function viewClimate() {
    const c = S.data.climate;
    if (!c) { view.innerHTML = emptyCard("fan", "Climate data isn't available for this car.", S.data.errors?.climate); return; }
    if (S.temp == null) S.temp = c.targetC ?? 21;
    const on = c.state && !["OFF", "INVALID"].includes(c.state);
    const winOn = c.windowHeatingFront === "ON" || c.windowHeatingRear === "ON";
    view.innerHTML = `
      <div class="card full center">
        <h3>Cabin <small>${rel(c.updated)}</small></h3>
        <span class="state-pill ${on ? "on" : ""}">${icon("fan")}${on ? nice(c.state) : "Off"}${on && c.readyAt ? " · ready " + new Date(c.readyAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
        <div class="dial">
          <button class="round" data-temp="-0.5" title="Cooler">${icon("minus")}</button>
          <div class="temp" id="temp">${S.temp.toFixed(1)}<sup>°C</sup></div>
          <button class="round" data-temp="0.5" title="Warmer">${icon("plus")}</button>
        </div>
        <div class="muted small">${c.outsideC != null ? `Outside ${num(c.outsideC, 1)} °C` : ""}</div>
        <br>
        <div class="actions">
          ${on ? `<button class="btn danger" data-act="ac_stop">Stop climate</button>
                  <button class="btn" data-act="target_temperature">Set ${S.temp.toFixed(1)} °C</button>`
               : `<button class="btn primary block" data-act="ac_start">Start climate at ${S.temp.toFixed(1)} °C</button>`}
        </div>
      </div>
      <div class="card">
        <h3>Extras</h3>
        <div class="row"><span class="lbl">${icon("window")}Window heating</span>${toggle("window_heating", winOn)}</div>
        ${has("ACTIVE_VENTILATION") && caps().length ? `<div class="row"><span class="lbl">${icon("fan")}Ventilation</span>
          <span class="top-actions"><button class="btn" data-act="ventilation_start">Start</button><button class="btn" data-act="ventilation_stop">Stop</button></span></div>` : ""}
        ${has("AUXILIARY_HEATING") && caps().length ? `<div class="row"><span class="lbl">${icon("flame")}Auxiliary heating</span>
          <span class="top-actions"><button class="btn" data-act="aux_heating_start">Start</button><button class="btn" data-act="aux_heating_stop">Stop</button></span></div>` : ""}
        ${c.plug ? `<div class="row"><span class="lbl">${icon("plug")}Charging cable</span><span class="chip ${c.plug === "CONNECTED" ? "" : "off"}">${nice(c.plug)}</span></div>` : ""}
        <div class="row"><span class="lbl">Runs on battery</span><span class="val">${c.withoutExternalPower == null ? "–" : c.withoutExternalPower ? "Allowed" : "Plugged-in only"}</span></div>
      </div>
      ${c.camping != null || has("CAMPING_MODE") && caps().length ? `<div class="card">
        <h3>Camping mode</h3>
        <div class="row"><span class="lbl">${icon("leaf")}<div><div>Keep the cabin at ${S.temp.toFixed(1)} °C while parked</div>
          <div class="muted small">${c.camping ? (c.campingEndsAt ? "On until " + new Date(c.campingEndsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "On") : "Uses the high-voltage battery"}</div></div></span>
          ${toggle("camping", !!c.camping)}</div>
      </div>` : ""}
      <div class="card">
        <h3>Timers</h3>
        ${(c.timers || []).length ? c.timers.map((t) => `<div class="row"><span class="lbl"><div><b>${esc(String(t.time || "").slice(0, 5))}</b><div class="muted small">${t.type === "ONE_OFF" ? "Once" : (t.days || []).map((d) => d.slice(0, 2)).join(" ")}</div></div></span><span class="chip ${t.enabled ? "" : "off"}">${t.enabled ? "On" : "Off"}</span></div>`).join("")
          : `<div class="muted small">No climate timers set. Timers are set in the car or the official app.</div>`}
      </div>`;
  }

  function viewCharge() {
    const views = [["now", "Now"], ["timers", "Timers"], ["locations", "Locations"], ["history", "History"]];
    const seg = `<div class="seg full subnav">${views.map(([k, l]) => `<button class="${S.chargeView === k ? "on" : ""}" data-cview="${k}">${l}</button>`).join("")}</div>`;
    view.innerHTML = seg + `<div id="cbody" class="cbody"></div>`;
    const body = $("#cbody");
    ({ now: chargeNow, timers: chargeTimers, locations: chargeLocations, history: chargeHistory }[S.chargeView] || chargeNow)(body);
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
        <h3>Battery <small>${rel(c.updated)}</small></h3>
        <div class="ring-wrap">
          <svg viewBox="0 0 200 200"><circle class="track" cx="100" cy="100" r="88"/>
            <circle class="bar" cx="100" cy="100" r="88" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - soc / 100)}"/></svg>
          <div class="inner"><b>${num(soc)}%</b><span>${num(c.rangeKm)} km</span></div>
        </div>
        <span class="state-pill ${charging ? "on" : ""}">${icon("bolt")}${nice(c.state || "Unknown")}${charging && c.powerKw ? ` · ${num(c.powerKw, 1)} kW` : ""}</span>
        ${charging ? `<p class="muted small">${c.minutesToFull != null ? `Full (to ${num(c.targetPct)}%) in ${minutes(c.minutesToFull)}` : ""}${c.rateKmh ? ` · +${num(c.rateKmh)} km/h` : ""}</p>` : "<br>"}
        <div class="actions" style="margin-top:6px">
          ${charging ? `<button class="btn danger block" data-act="charge_stop">Stop charging</button>` : `<button class="btn ok block" data-act="charge_start">Start charging</button>`}
        </div>
      </div>
      <div class="card">
        <h3>Charge limit</h3>
        <div class="seg">${limits.map((l) => `<button class="${c.targetPct === l ? "on" : ""}" data-limit="${l}">${l}</button>`).join("")}</div>
        <p class="muted small" style="margin:10px 0 0">80% is kinder to the battery for daily driving.</p>
      </div>
      <div class="card">
        <h3>Settings</h3>
        ${c.batteryCare != null ? `<div class="row"><span class="lbl">${icon("leaf")}Battery care</span>${toggle("battery_care", c.batteryCare === "ACTIVATED")}</div>` : ""}
        ${c.maxCurrent != null ? `<div class="row"><span class="lbl">${icon("bolt")}Reduced AC current</span>${toggle("reduced_current", c.maxCurrent === "REDUCED")}</div>` : ""}
        ${c.autoUnlockPlug != null ? `<div class="row"><span class="lbl">${icon("plug")}Release cable when charged</span>${toggle("auto_unlock_plug", c.autoUnlockPlug !== "OFF")}</div>` : ""}
        <div class="row"><span class="lbl">Charger type</span><span class="val">${esc(c.type || "–")}</span></div>
      </div>`;
  }

  function viewMap() {
    const p = S.data.position;
    if (!p || p.lat == null) {
      view.innerHTML = emptyCard("pin", "No parked position. The car doesn't report one while it's being driven.", S.data.errors?.position);
      return;
    }
    view.innerHTML = `
      <div id="map" class="full"></div>
      <div class="card full">
        <div class="row"><span class="lbl">${icon("pin")}<div><div>${esc(p.address || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`)}</div><div class="muted small">Parked · ${rel(p.updated)}</div></div></span>
          <span class="top-actions">
            <a class="btn primary" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=w">${icon("nav")}Walk there</a>
          </span></div>
      </div>`;
    const go = () => {
      if (!window.L) return setTimeout(go, 150);
      S.map = L.map("map", { zoomControl: false, attributionControl: true }).setView([p.lat, p.lon], 16);
      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      }).addTo(S.map);
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "", html: `<div class="car-marker">${icon("car")}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] }) }).addTo(S.map);
      navigator.geolocation?.getCurrentPosition?.((pos) => {
        if (!S.map) return;
        const me = [pos.coords.latitude, pos.coords.longitude];
        L.circleMarker(me, { radius: 7, color: "#fff", weight: 2, fillColor: "#34d6a0", fillOpacity: 1 }).addTo(S.map);
        S.map.fitBounds(L.latLngBounds([me, [p.lat, p.lon]]).pad(0.3), { maxZoom: 17 });
      }, () => {}, { timeout: 8000, maximumAge: 60000 });
    };
    go();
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
          <div class="stat"><b>${num(t.totalKm)}</b><span>km</span></div>
          <div class="stat"><b>${minutes(t.totalMinutes)}</b><span>driving</span></div>
          <div class="stat"><b>${cons}</b><span>per 100 km</span></div>
        </div>
        <div class="bars">${t.days.map((d) => `<div class="b" title="${esc(d.date)}: ${num(d.km)} km${d.trips ? `, ${d.trips} trips` : ""}"><i style="height:${(100 * (d.km || 0)) / max}%"></i>${S.period === "week" || t.days.length <= 10 || new Date(d.date).getDate() % 5 === 1 ? `<span>${fmtDay(d.date)}</span>` : "<span>&nbsp;</span>"}</div>`).join("")}</div>
        ${t.avgSpeed != null ? `<div class="row" style="margin-top:8px"><span class="lbl">Average speed</span><span class="val">${num(t.avgSpeed)} km/h</span></div>` : ""}
        ${t.cost != null ? `<div class="row"><span class="lbl">Estimated cost</span><span class="val">${num(t.cost, 2)} ${esc(t.currency || "")}</span></div>` : ""}`;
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
          <h3>Departure timers <small>${rel(d.updated)}</small></h3>
          <p class="muted small" style="margin:0 0 6px">The car charges and warms the cabin so it's ready when you leave.</p>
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
          <div class="row"><span class="lbl">${icon("bolt")}Always charge to at least</span><span class="val">${d.minSoc != null ? d.minSoc + " %" : "–"}</span></div>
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
          <div class="row"><span class="lbl">${icon("bolt")}Charge to</span><span class="val">${num(x.targetSoc)} %</span></div>
          <div class="row"><span class="lbl">${icon("leaf")}Charge right away up to</span><span class="val">${num(x.minSoc)} %</span></div>
          <div class="row"><span class="lbl">${icon("plug")}Current</span><span class="val">${x.maxCurrent === "REDUCED" ? "Reduced" : "Maximum"}${x.autoUnlock && x.autoUnlock !== "OFF" ? " · cable released when done" : ""}</span></div>
          <div class="row"><span class="lbl">${icon("wake")}Cheaper-rate hours</span><span class="val">${(x.times || []).filter((t) => t.enabled).map((t) => `${t.start}–${t.end}`).join(", ") || "Any time"}</span></div>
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
      const max = Math.max(1, ...h.months.map((m) => m.kwh));
      const list = S.showAll ? ss : ss.slice(0, 8);
      $("#hbody").innerHTML = `
        <div class="stats" style="margin-top:14px">
          <div class="stat"><b>${num(tot)}<small>kWh</small></b><span>charged</span></div>
          <div class="stat"><b>${ss.length}</b><span>sessions</span></div>
          <div class="stat"><b>${num(tot ? (100 * dc) / tot : 0)}<small>%</small></b><span>fast (DC)</span></div>
        </div>
        <div class="bars">${h.months.map((m) => `<div class="b" title="${esc(m.month)}: ${num(m.kwh, 1)} kWh in ${m.sessions} sessions">
          <i class="stack" style="height:${(100 * m.kwh) / max}%"><i class="dc" style="height:${m.kwh ? (100 * m.dc) / m.kwh : 0}%"></i></i>
          <span>${new Date(m.month + "-15").toLocaleDateString(undefined, { month: "short" })}</span></div>`).join("")}</div>
        <div class="legend small muted"><span><i class="sw ac"></i>AC</span><span><i class="sw dc"></i>DC</span></div>
        ${list.map((x) => `<div class="row"><span class="lbl"><div><div>${new Date(x.start).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${new Date(x.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div><div class="muted small">${minutes(x.minutes)}</div></div></span>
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
    sheet.innerHTML = `<form method="dialog" class="sheet">${html}</form>`;
    if (!sheet.open) sheet.showModal();
    return sheet;
  }

  function askPin(label) {
    return new Promise((resolve) => {
      openSheet(`
        <h2>${esc(label)}<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
        <p>Enter your 4-digit S-PIN. It is sent once to Škoda and never stored.</p>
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

  function openSettings() {
    const cars = S.vehicles.length > 1
      ? `<div class="field"><label>Vehicle</label><select id="sVin">${S.vehicles.map((v) => `<option value="${esc(v.vin)}" ${v.vin === settings.vin ? "selected" : ""}>${esc(v.name || v.title || v.vin)}</option>`).join("")}</select></div>` : "";
    openSheet(`
      <h2>Settings<button class="icon-btn" value="cancel" title="Close">${icon("x")}</button></h2>
      <p>${settings.demo ? "You're looking at the demo car." : `Signed in as <b>${esc(settings.email || "your Škoda ID")}</b>`}</p>
      ${cars}
      <div class="actions">
        ${settings.demo ? `<button class="btn primary" value="leave-demo">Sign in with Škoda ID</button>` : `<button class="btn danger" value="logout">Sign out</button>`}
      </div>
      ${cars ? `<div class="actions"><button class="btn primary" value="save">Save</button></div>` : ""}
      <details class="adv"><summary>Advanced</summary>
        <div class="field"><label for="sUrl">Bridge address</label><input id="sUrl" type="url" placeholder="${esc(DEFAULT_BRIDGE || "https://…")}" value="${esc(settings.url)}"></div>
        <button class="btn block" value="save">Save address</button>
      </details>
      <p class="works center">Works with Škoda Connect</p>
      <p class="small center">mySkoda ${esc(VERSION)} · unofficial, not affiliated with Škoda Auto.</p>`);
    sheet.addEventListener("close", async function done() {
      sheet.removeEventListener("close", done);
      const v = sheet.returnValue;
      if (v === "logout") { if (api && api.logout) await api.logout(); return signedOut(); }
      if (v === "leave-demo") { settings.demo = false; save(); return signedOut(); }
      if (v !== "save") return;
      const vinSel = $("#sVin", sheet);
      if (vinSel) settings.vin = vinSel.value;
      const url = $("#sUrl", sheet).value.trim();
      if (url !== settings.url) { settings.url = url; S.vehicles = []; }
      save();
      S.data = null; S.trips = null; S.plans = null; S.history = null;
      makeApi();
      start();
    });
  }

  function welcome(msg) {
    document.querySelectorAll(".tabs button").forEach((b) => (b.hidden = true));
    $(".top-actions").hidden = true;
    $("#carName .name").textContent = "mySkoda";
    $("#carPlate").textContent = "";
    view.innerHTML = `
      <form class="welcome full" id="loginForm" autocomplete="on">
        <img class="logo" src="icon.svg" alt="">
        <h1>Sign in</h1>
        <p class="muted">Use your Škoda ID, the same email and password as the MyŠkoda app.</p>
        ${msg ? `<p class="notice">${esc(msg)}</p>` : ""}
        <div class="field"><label for="lEmail">Email</label><input id="lEmail" type="email" autocomplete="username" required value="${esc(settings.email)}"></div>
        <div class="field"><label for="lPw">Password</label><input id="lPw" type="password" autocomplete="current-password" required></div>
        <button class="btn primary block" type="submit" id="lGo">Sign in</button>
        <button class="btn block" type="button" data-act="demo">Try the demo car</button>
        <p class="small muted center">Your password goes only to Škoda and is never saved. This iPhone keeps a sign-in key, like the official app.</p>
        <p class="works center">Works with Škoda Connect</p>
        <details class="adv"><summary class="small muted">Advanced</summary>
          <div class="field"><label for="lUrl">Bridge address</label><input id="lUrl" type="url" placeholder="${esc(DEFAULT_BRIDGE || "https://…")}" value="${esc(settings.url)}"></div>
        </details>
      </form>`;
    if (!DEFAULT_BRIDGE && !settings.url && !msg) {
      const n = document.createElement("p");
      n.className = "notice";
      n.textContent = "Sign-in isn't switched on yet: the mySkoda bridge is still being set up. Try the demo car meanwhile.";
      $("#lEmail", view).closest(".field").before(n);
    }
    $("#loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      settings.url = $("#lUrl").value.trim();
      settings.demo = false;
      settings.email = $("#lEmail").value.trim(); save();
      const url = bridgeUrl();
      if (!url) { toast("Sign-in isn't switched on yet. The bridge is still being set up.", "bad"); return; }
      const btn = $("#lGo"); btn.disabled = true; btn.textContent = "Signing in…";
      try {
        const a = new BridgeApi(url);
        const r = await a.login($("#lEmail").value.trim(), $("#lPw").value);
        S.vehicles = r.vehicles || [];
        if (!S.vehicles.some((v) => v.vin === settings.vin)) settings.vin = S.vehicles[0]?.vin || "";
        save();
        api = a;
        start();
      } catch (err) {
        if (!err.handled) toast(err.message, "bad");
        else { const n = $(".notice", view); if (!n) toast(err.message, "bad"); }
        const b = $("#lGo"); if (b) { b.disabled = false; b.textContent = "Sign in"; }
      }
    });
  }

  // ------------------------------------------------------------------ events
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab],[data-act],[data-temp],[data-limit],[data-period],[data-offset],[data-cview],[data-months],[data-edit-timer],[data-edit-profile]");
    if (!t) return;
    if (t.dataset.cview && !t.dataset.tab) { S.chargeView = t.dataset.cview; viewCharge(); return; }
    if (t.dataset.months) { S.months = Number(t.dataset.months); S.showAll = false; chargeHistory($("#cbody")); return; }
    if (t.dataset.editTimer) return editTimer(Number(t.dataset.editTimer));
    if (t.dataset.editProfile) return editProfile(Number(t.dataset.editProfile));
    if (t.dataset.tab) {
      if (t.dataset.cview) S.chargeView = t.dataset.cview;
      S.tab = t.dataset.tab; settings.tab = S.tab; save();
      render();
      const target = t.dataset.scroll && document.getElementById(t.dataset.scroll);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" }); else window.scrollTo(0, 0);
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
    if (a === "demo") { settings.demo = true; save(); makeApi(); return start(); }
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
    if (n === "camping") return act(on ? "camping_start" : "camping_stop", on ? { temperature: S.temp } : {}, on ? "Camping mode on" : "Camping mode off");
    if (n === "window_heating") return act(on ? "window_heating_start" : "window_heating_stop", {}, on ? "Window heating on" : "Window heating off");
    act(n, { enabled: on }, `${{ battery_care: "Battery care", reduced_current: "Reduced current", auto_unlock_plug: "Cable release" }[n]} ${on ? "on" : "off"}`);
  });
  $("#refreshBtn").addEventListener("click", () => refresh(true));
  $("#settingsBtn").addEventListener("click", openSettings);
  $("#carName").addEventListener("click", () => S.vehicles.length > 1 && openSettings());
  document.addEventListener("visibilitychange", () => { if (!document.hidden && api && Date.now() - lastAuto > 120000) auto(); });

  let lastAuto = 0;
  function auto() { lastAuto = Date.now(); if (!S.loading && !sheet.open) refresh(false); }
  setInterval(() => { if (!document.hidden && api) auto(); }, 5 * 60000);

  function start() {
    document.querySelectorAll(".tabs button").forEach((b) => (b.hidden = false));
    $(".top-actions").hidden = false;
    if (!api) return welcome();
    render();
    refresh(false);
  }

  // ------------------------------------------------------------------ pull to refresh
  (() => {
    const ptr = $("#ptr");
    let y0 = null, pull = 0;
    document.addEventListener("touchstart", (e) => {
      if (window.scrollY > 0 || sheet.open || !api || e.target.closest("#map, .leaflet-container, input, .seg")) { y0 = null; return; }
      y0 = e.touches[0].clientY; pull = 0;
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      pull = Math.max(0, e.touches[0].clientY - y0) * 0.5;
      if (window.scrollY > 0) { pull = 0; }
      ptr.style.opacity = Math.min(1, pull / 60);
      ptr.style.transform = `translateY(${Math.min(pull, 80) - 70}px) rotate(${pull * 4}deg)`;
    }, { passive: true });
    document.addEventListener("touchend", () => {
      if (y0 == null) return;
      y0 = null;
      if (pull > 60 && !S.loading) {
        ptr.classList.add("go"); ptr.style.transform = "translateY(10px)";
        S.plans = null; S.history = null; S.trips = null; S.week = null;
        refresh(true).finally(() => { ptr.classList.remove("go"); ptr.style.opacity = 0; ptr.style.transform = ""; });
      } else { ptr.style.opacity = 0; ptr.style.transform = ""; }
      pull = 0;
    });
  })();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  makeApi();
  start();
})();
