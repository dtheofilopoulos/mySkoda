// Runs the Worker against a fake Škoda (identity + API) to check the sign-in flow, token
// refresh, data shapes and commands. `node test/run.mjs`
import worker from "../src/index.js";
import assert from "node:assert/strict";
import { VIN, jwt, now, state } from "./fake-skoda.mjs";
import crypto from "node:crypto";
import { detect, encryptPayload, runChecks, Notifier, _resetVapid } from "../src/push.js";

const ORIGIN = "https://dtheofilopoulos.github.io";
async function call(method, path, { body, access, refresh, key, env = {} } = {}) {
  const headers = { Origin: ORIGIN, "Content-Type": "application/json" };
  if (key) headers["X-Api-Key"] = key;
  if (access) headers.Authorization = "Bearer " + access;
  if (refresh) headers["X-Refresh-Token"] = refresh;
  const res = await worker.fetch(new Request("https://myskoda.example.workers.dev" + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}

let pass = 0;
async function t(name, fn) { await fn(); pass++; console.log("✓", name); }

await t("ping + CORS", async () => {
  const r = await call("GET", "/api/ping");
  assert.equal(r.data.ok, true);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
});
await t("wrong password", async () => {
  const r = await call("POST", "/api/login", { body: { email: "me@x.gr", password: "nope" } });
  assert.equal(r.status, 401); assert.equal(r.data.signIn, true); assert.equal(r.data.error, "Wrong email or password.");
});
await t("terms not accepted", async () => {
  const r = await call("POST", "/api/login", { body: { email: "me@x.gr", password: "terms" } });
  assert.equal(r.status, 401); assert.match(r.data.error, /accept new terms/);
});
let tokens;
await t("sign in (cookies, redirects, PKCE, code exchange) + vehicles", async () => {
  const r = await call("POST", "/api/login", { body: { email: "me@x.gr", password: "pw" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.accessToken && r.data.refreshToken);
  assert.equal(r.data.vehicles[0].vin, VIN); assert.equal(r.data.vehicles[0].render, "https://x/side.png");
  tokens = r.data;
});
await t("overview with valid token: all parts, no refresh", async () => {
  state.refreshCount = 0;
  const r = await call("GET", `/api/vehicles/${VIN}`, { access: tokens.accessToken, refresh: tokens.refreshToken });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = r.data;
  assert.deepEqual(d.errors, {});
  assert.equal(d.status.locked, true); assert.equal(d.range.totalKm, 300); assert.equal(d.charging.rangeKm, 300);
  assert.equal(d.charging.state, "CHARGING"); assert.equal(d.climate.targetC, 21); assert.equal(d.position.address, "Syntagma, Athens");
  assert.equal(d.maintenance.inspectionDays, 700); assert.equal(d.health.mileageKm, 1500);
  assert.deepEqual([d.connection.unreachable, d.connection.inMotion, d.connection.ignitionOn, d.connection.batteryProtection], [false, false, false, false]);
  assert.equal(state.refreshCount, 0); assert.equal(r.headers.get("x-access-token"), null);
});
await t("expired access token is refreshed and returned", async () => {
  const r = await call("GET", `/api/vehicles/${VIN}`, { access: jwt(now() - 10), refresh: tokens.refreshToken });
  assert.equal(r.status, 200); assert.equal(state.refreshCount, 1);
  assert.match(r.headers.get("x-access-token"), /new$/); assert.match(r.headers.get("x-refresh-token"), /R2$/);
  assert.match(r.headers.get("access-control-expose-headers"), /X-Refresh-Token/);
});
await t("bridge restart needs no state: refresh token alone works", async () => {
  const r = await call("GET", "/api/vehicles", { refresh: tokens.refreshToken });
  assert.equal(r.status, 200); assert.equal(r.data[0].name, "My Elroq");
});
await t("revoked access -> sign in again", async () => {
  const r = await call("GET", `/api/vehicles/${VIN}`, { access: jwt(now() + 3600) + "REVOKED", refresh: tokens.refreshToken });
  assert.equal(r.status, 401); assert.equal(r.data.signIn, true);
});
await t("expired refresh token -> sign in again", async () => {
  const r = await call("GET", "/api/vehicles", { refresh: jwt(now() - 100) });
  assert.equal(r.status, 401); assert.equal(r.data.signIn, true);
});
await t("no tokens -> sign in", async () => {
  const r = await call("GET", "/api/vehicles");
  assert.equal(r.status, 401);
});
const A = () => ({ access: tokens.accessToken, refresh: tokens.refreshToken });
await t("trips + charging history + plans", async () => {
  let r = await call("GET", `/api/vehicles/${VIN}/trips?period=month`, A());
  assert.equal(r.data.days.find((d) => d.date === "2026-12-09").trips, 2);
  assert.equal(r.data.tripList.length, 2);
  assert.equal(r.data.tripList[1].km, 35, "km from the odometer when Škoda's trip distance says 0");
  assert.equal(r.data.totalKm, 35 + 40, "Dec 8 from single trips (35) + Dec 9 from the summary (40, more than 25)");
  // the charging service the MyŠkoda app uses: sessions with exact times and the battery % at each end
  r = await call("GET", `/api/vehicles/${VIN}/charging-history?months=6`, A());
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.sessions[0], { start: "2026-06-10T05:14:55Z", end: "2026-06-10T13:31:51Z", kwh: 17, minutes: 496, activeMinutes: 108, type: "AC", socStart: 56, socEnd: 80 });
  assert.equal(r.data.sessions[1].socEnd, 100); assert.deepEqual(r.data.months.map((m) => [m.month, m.kwh]), [["2026-05", 22], ["2026-06", 17]]);
  assert.equal(state.lastStats.selectedFilterOptions[0].vin, VIN); assert.match(state.lastStats.startedAfter, /^\d{4}-\d{2}-\d{2}$/);
  // no consent in the MyŠkoda app yet: say what to do
  state.statsConsent = true;
  r = await call("GET", `/api/vehicles/${VIN}/charging-history?months=6`, A());
  assert.equal(r.status, 409); assert.match(r.data.error, /accept the terms/); state.statsConsent = false;
  // the charging service fails: the older address still answers
  state.statsFail = 503;
  r = await call("GET", `/api/vehicles/${VIN}/charging-history?months=6`, A());
  assert.equal(r.data.sessions.length, 2); assert.equal(r.data.sessions[0].type, "DC");
  assert.deepEqual(r.data.months.map((m) => [m.month, m.kwh, m.dc]), [["2026-11", 30.5, 0], ["2026-12", 40, 40]]);
  // Škoda fails on the date range: the bridge asks again without one
  state.historyFail = "range"; state.calls.length = 0;
  r = await call("GET", `/api/vehicles/${VIN}/charging-history?months=12`, A());
  assert.equal(r.status, 200); assert.equal(r.data.sessions.length, 2);
  // Škoda fails altogether: a plain message, not "HTTP 500"
  state.historyFail = "all";
  r = await call("GET", `/api/vehicles/${VIN}/charging-history?months=6`, A());
  assert.equal(r.status, 502); assert.match(r.data.error, /Škoda's servers aren't answering right now \(error 503\)/, "the charging service's error is the one shown");
  state.historyFail = null; state.statsFail = 0;
  r = await call("GET", `/api/vehicles/${VIN}/plans`, A());
  assert.equal(r.data.departure.timers.length, 2); assert.equal(r.data.profiles.nextChargingTime, "23:00");
  assert.equal(r.data.profiles.profiles[0].minSoc, 20);
});
await t("commands send the right requests", async () => {
  const cases = [
    ["unlock", { spin: "1234" }, `/v1/vehicle-access/${VIN}/unlock`, { currentSpin: "1234" }],
    ["ac_start", { temperature: 22.3 }, `/v2/air-conditioning/${VIN}/start`, { heaterSource: "ELECTRIC", targetTemperature: { temperatureValue: 22.5, unitInCar: "CELSIUS" } }],
    ["charge_limit", { limit: 90 }, `/v1/charging/${VIN}/set-charge-limit`, { targetSOCInPercent: 90 }],
    ["camping_start", { temperature: 20 }, `/v2/air-conditioning/${VIN}/camping/start`, { temperatureValue: 20, unitInCar: "CELSIUS" }],
    ["honk_flash", {}, `/v1/vehicle-access/${VIN}/honk-and-flash`, { mode: "HONK_AND_FLASH", vehiclePosition: { latitude: 37.98, longitude: 23.72 } }],
    ["battery_care", { enabled: false }, `/v1/charging/${VIN}/set-care-mode`, { chargingCareMode: "DEACTIVATED" }],
  ];
  for (const [name, body, path, expected] of cases) {
    const r = await call("POST", `/api/vehicles/${VIN}/actions/${name}`, { ...A(), body });
    assert.equal(r.status, 200, name + " " + JSON.stringify(r.data));
    assert.deepEqual(state.lastBody[path], expected, name);
  }
});
await t("new climate & departure settings send the right requests", async () => {
  const cases = [
    ["seat_heating", { left: true }, `/v2/air-conditioning/${VIN}/settings/seats-heating`, { frontLeft: true }],
    ["ac_at_unlock", { enabled: true }, `/v2/air-conditioning/${VIN}/settings/ac-at-unlock`, { airConditioningAtUnlockEnabled: true }],
    ["ac_without_external_power", { enabled: false }, `/v2/air-conditioning/${VIN}/settings/ac-without-external-power`, { airConditioningWithoutExternalPowerEnabled: false }],
    ["departure_min_soc", { minSoc: 30 }, `/v1/vehicle-automatization/${VIN}/departure/timers/settings`, { minimumBatteryStateOfChargeInPercent: 30 }],
  ];
  for (const [name, body, path, expected] of cases) {
    const r = await call("POST", `/api/vehicles/${VIN}/actions/${name}`, { ...A(), body });
    assert.equal(r.status, 200, name + " " + JSON.stringify(r.data));
    assert.deepEqual(state.lastBody[path], expected, name);
  }
});
await t("explicit refresh returns a new token pair", async () => {
  const r = await call("POST", "/api/refresh", { refresh: tokens.refreshToken });
  assert.equal(r.status, 200); assert.match(r.data.accessToken, /new$/); assert.match(r.data.refreshToken, /R2$/);
  const bad = await call("POST", "/api/refresh", { refresh: "junk" });
  assert.equal(bad.status, 401); assert.equal(bad.data.signIn, true);
});
await t("car details are cached between refreshes", async () => {
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); } } };
  const count = () => state.calls.filter((c) => c.endsWith(`/v2/garage/vehicles/${VIN}`)).length;
  const before = count();
  await call("GET", `/api/vehicles/${VIN}`, A());
  await call("GET", `/api/vehicles/${VIN}`, A());
  await call("GET", `/api/vehicles/${VIN}/plans`, A());
  assert.equal(count() - before, 1, "garage info fetched once");
  await call("GET", `/api/vehicles/${VIN}?refresh=1`, A());
  assert.equal(count() - before, 2, "pull-to-refresh fetches it again");
  delete globalThis.caches;
});
await t("week distance uses the day-by-day figures when Škoda's total says 0", async () => {
  const { normTrips } = await import("../src/index.js");
  const r = normTrips({ overallMileageInKm: 0, overallTravelTimeInMin: 103, detailedStatistics: [{ date: "2026-12-08", mileageInKm: 23 }, { date: "2026-12-09", mileageInKm: 41 }] });
  assert.equal(r.totalKm, 64);
  assert.equal(normTrips({}).totalKm, null);
});
await t("your car's case: summary says 0 km, trip odometers say otherwise", async () => {
  const { normTrips, mergeSingleTrips } = await import("../src/index.js");
  const stats = normTrips({ overallMileageInKm: 0, overallTravelTimeInMin: 103, detailedStatistics: [{ date: "2026-12-08", mileageInKm: 0, travelTimeInMin: 103 }] });
  const merged = mergeSingleTrips(stats, { dailyTrips: [{ date: "2026-12-08", trips: [
    { startMileageInKm: 78, endMileageInKm: 101, mileageInKm: 0 }, { startMileageInKm: 101, endMileageInKm: 120 }] }] });
  assert.equal(merged.totalKm, 42); assert.equal(merged.days[0].km, 42); assert.equal(merged.tripList.length, 2);
  assert.equal(mergeSingleTrips(stats, null).totalKm, 0, "without single trips nothing breaks");
});
await t("bad input is rejected before reaching Škoda", async () => {
  for (const [name, body, msg] of [["unlock", {}, /S-PIN/], ["charge_limit", { limit: 85 }, /steps of 10/], ["ac_start", { temperature: 40 }, /16–30/], ["nope", {}, /unknown action/], ["departure_min_soc", { minSoc: 70 }, /steps of 10/]]) {
    const r = await call("POST", `/api/vehicles/${VIN}/actions/${name}`, { ...A(), body });
    assert.ok(r.status === 400 || r.status === 404); assert.match(r.data.error, msg);
  }
});
await t("edit departure timer", async () => {
  const r = await call("POST", `/api/vehicles/${VIN}/actions/departure_timer`, { ...A(), body: { id: 2, enabled: true, time: "6:45", type: "RECURRING", days: ["tuesday", "MONDAY"], targetSoc: 90, charging: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const sent = state.lastBody[`/v1/vehicle-automatization/${VIN}/departure/timers`];
  assert.ok(sent.deviceDateTime);
  assert.deepEqual(sent.timers[0], { id: 2, enabled: true, time: "06:45", type: "RECURRING", recurringOn: ["MONDAY", "TUESDAY"], targetBatteryStateOfChargeInPercent: 90, charging: true });
});
await t("edit charging location", async () => {
  const r = await call("POST", `/api/vehicles/${VIN}/actions/charging_profile`, { ...A(), body: { id: 1, targetSoc: 90, minSoc: 30, maxCurrent: "REDUCED", times: [{ id: 2, enabled: true, start: "01:00", end: "05:30" }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const sent = state.lastBody[`/v1/charging/${VIN}/profiles/1`];
  assert.equal(sent.settings.targetStateOfChargeInPercent, 90);
  assert.equal(sent.settings.minBatteryStateOfCharge.minimumBatteryStateOfChargeInPercent, 30);
  assert.equal(sent.settings.maxChargingCurrent, "REDUCED");
  assert.deepEqual(sent.preferredChargingTimes, [{ id: 1, enabled: true, startTime: "23:00", endTime: "07:00" }, { id: 2, enabled: true, startTime: "01:00", endTime: "05:30" }]);
  assert.deepEqual(sent.location, { latitude: 1, longitude: 2 });
});
await t("car picture falls back to Škoda's composite renders", async () => {
  const { pickRender } = await import("../src/index.js");
  assert.equal(pickRender({ renders: [], compositeRenders: [
    { viewType: "UNMODIFIED_INTERIOR_FRONT", layers: [{ url: "https://x/interior.png", order: 0 }] },
    { viewType: "UNMODIFIED_EXTERIOR_SIDE", layers: [{ url: "https://x/side-layer.png", order: 0 }] }] }), "https://x/side-layer.png");
  assert.equal(pickRender({}), null);
});
await t("other websites can't use it (no CORS for foreign origins)", async () => {
  const res = await worker.fetch(new Request("https://w/api/ping", { headers: { Origin: "https://evil.example" } }), {});
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});
await t("app version and published version.json match", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../../app/src/lib/store.js", import.meta.url), "utf8");
  const v = app.match(/const VERSION = "([^"]+)"/)[1];
  for (const f of ["app/public/version.json", "docs/version.json"]) assert.equal(JSON.parse(await readFile(new URL("../../" + f, import.meta.url), "utf8")).version, v, f);
  for (const f of ["app/public/sw.js", "docs/sw.js"]) assert.ok((await readFile(new URL("../../" + f, import.meta.url), "utf8")).includes(`"myskoda-${v}"`), f);
});

// ---------------------------------------------------------------- Škoda's official public API (API key)
await t("public API: overview from the API key alone", async () => {
  state.pubCalls = 0;
  const r = await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = r.data;
  assert.equal(d.source, "public"); assert.equal(d.extras, false);
  assert.equal(d.vehicle.plate, "IKX-1234"); assert.equal(d.vehicle.render, "https://x/pub.png");
  assert.ok(d.vehicle.capabilities.includes("CHARGING") && d.vehicle.capabilities.includes("PUBLIC_API") && !d.vehicle.capabilities.includes("ACCESS"));
  assert.equal(d.status.locked, true); assert.equal(d.range.totalKm, 310); assert.equal(d.charging.socPct, 67);
  assert.equal(d.charging.plug, "CONNECTED"); assert.equal(d.climate.targetC, 21); assert.equal(d.climate.plug, "CONNECTED");
  assert.equal(d.position.address, "Syntagma, Athens"); assert.equal(d.odometer.km, 1512);
  assert.equal(d.profiles.profiles[0].minSoc, 20); assert.equal(d.errors.climate, "Not supported");
  assert.equal(d.charging.rateKmh, 58); assert.equal(d.charging.maxAmpere, 32); assert.deepEqual(d.charging.modes, ["MANUAL", "PREFERRED_CHARGING_TIMES"]);
  assert.equal(d.vent.durationMin, 10); assert.equal(d.aux, null); assert.equal(d.status.doorsLocked, "YES");
  assert.deepEqual(d.profiles.profiles[0].timers[0].days, ["MONDAY", "FRIDAY"]); assert.ok(d.freshness.Charging);
  assert.equal(d.quota.limit, 20); assert.equal(d.quota.remaining, 19); assert.equal(d.keyExpiresAt, "2027-03-01T00:00:00Z");
  assert.equal(r.headers.get("access-control-allow-headers").includes("X-Api-Key"), true);
});
await t("public API: answers are cached so the hourly limit lasts", async () => {
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); }, delete: async (k) => store.delete(k.url) } };
  try {
    state.pubCalls = 0;
    await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1" });
    await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1" });
    await call("GET", `/api/vehicles/${VIN}?refresh=1`, { key: "KEY1" });
    assert.equal(state.pubCalls, 1, "one request to Škoda for three app refreshes");
    const c = await call("POST", `/api/vehicles/${VIN}/actions/charge_stop`, { key: "KEY1", body: {} });
    assert.equal(c.data.via, "public");
    await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1" });
    assert.equal(state.pubCalls, 3, "a command makes the cached answer stale");
    state.pubLimited = true;
    for (const [k, v] of store) { const e = await v.clone().json(); e.at -= 3600e3; store.set(k, new Response(JSON.stringify(e))); }
    const r = await call("GET", `/api/vehicles/${VIN}?refresh=1`, { key: "KEY1" });
    assert.equal(r.status, 200); assert.match(r.data.notice, /limit/);
  } finally { state.pubLimited = false; delete globalThis.caches; }
});
await t("public API: commands", async () => {
  let r = await call("POST", `/api/vehicles/${VIN}/actions/charge_limit`, { key: "KEY1", body: { limit: 90 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(state.pubLast, { path: "/charging/limit", method: "PUT", body: { targetStateOfChargeInPercent: 90 } });
  await call("POST", `/api/vehicles/${VIN}/actions/ac_start`, { key: "KEY1", body: { temperature: 22.5 } });
  assert.deepEqual(state.pubLast.body, { targetTemperature: { value: 22.5, unit: "CELSIUS" } });
  await call("POST", `/api/vehicles/${VIN}/actions/reduced_current`, { key: "KEY1", body: { enabled: true } });
  assert.deepEqual(state.pubLast.body, { chargingCurrent: "REDUCED" });
  r = await call("POST", `/api/vehicles/${VIN}/actions/charging_profile`, { key: "KEY1", body: { id: 1, targetSoc: 70, times: [{ id: 1, enabled: false, start: "23:00", end: "05:00" }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(state.pubLast.path, "/charging-profiles/1"); assert.equal(state.pubLast.body.settings.targetStateOfChargeInPercent, 70);
  assert.deepEqual(state.pubLast.body.preferredChargingTimes, [{ id: 1, enabled: false, startTime: "23:00", endTime: "05:00" }]);
  assert.equal("tings" in state.pubLast.body, false);
  await call("POST", `/api/vehicles/${VIN}/actions/charge_current`, { key: "KEY1", body: { ampere: 13 } });
  assert.deepEqual(state.pubLast, { path: "/charging/current", method: "PUT", body: { maxChargingCurrentAmpere: 13 } });
  await call("POST", `/api/vehicles/${VIN}/actions/charge_mode`, { key: "KEY1", body: { mode: "PREFERRED_CHARGING_TIMES" } });
  assert.deepEqual(state.pubLast.body, { chargeMode: "PREFERRED_CHARGING_TIMES" });
  r = await call("POST", `/api/vehicles/${VIN}/actions/charging_profile`, { key: "KEY1", body: { id: 1, timers: [{ id: 1, enabled: false, time: "08:00", days: ["MONDAY"] }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(state.pubLast.body.timers[0], { id: 1, enabled: false, time: "08:00", type: "RECURRING", recurringOn: ["MONDAY"] });
});
await t("public API: extras need the Škoda ID", async () => {
  const r = await call("POST", `/api/vehicles/${VIN}/actions/lock`, { key: "KEY1", body: { spin: "1234" } });
  assert.equal(r.status, 403); assert.match(r.data.error, /Škoda ID/);
  const tr = await call("GET", `/api/vehicles/${VIN}/trips`, { key: "KEY1" });
  assert.equal(tr.status, 403);
});
await t("public API + Škoda ID: extras merged in, public values win", async () => {
  const r = await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1", ...A() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = r.data;
  assert.equal(d.extras, true); assert.equal(d.range.totalKm, 310);
  assert.ok(d.vehicle.capabilities.includes("ACCESS")); assert.equal(d.maintenance.inspectionDays, 700);
  assert.equal(d.climate.outsideC != null, true); assert.equal(d.vehicle.render, "https://x/pub.png");
  const lock = await call("POST", `/api/vehicles/${VIN}/actions/lock`, { key: "KEY1", ...A(), body: { spin: "1234" } });
  assert.equal(lock.data.via, "extras");
});
await t("public API + expired Škoda ID: extras switch off, no sign-out", async () => {
  const r = await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1", access: "REVOKED", refresh: "REVOKED" });
  assert.equal(r.status, 200); assert.equal(r.data.extras, false); assert.equal(r.data.extrasSignedOut, true);
  const tr = await call("GET", `/api/vehicles/${VIN}/trips`, { key: "KEY1", access: "REVOKED", refresh: "REVOKED" });
  assert.equal(tr.status, 401); assert.equal(tr.data.signIn, undefined); assert.equal(tr.data.extrasSignedOut, true);
});
await t("public API: expired or wrong key", async () => {
  let r = await call("GET", `/api/vehicles/${VIN}`, { key: "EXPIRED" });
  assert.equal(r.status, 401); assert.equal(r.data.apiKey, true); assert.match(r.data.error, /expired/);
  r = await call("GET", `/api/vehicles/${VIN}`, { key: "OTHER" });
  assert.equal(r.status, 403); assert.equal(r.data.apiKey, true);
});

await t("public API: last requests of the hour are kept for commands", async () => {
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); }, delete: async (k) => store.delete(k.url) } };
  try {
    state.pubCalls = 16;                       // fake answers with remaining = 20 - calls = 3
    await call("GET", `/api/vehicles/${VIN}`, { key: "KEY1" });
    for (const [k, v] of store) { const e = await v.clone().json(); e.at -= 3600e3; store.set(k, new Response(JSON.stringify(e))); }
    const before = state.pubCalls;
    const r = await call("GET", `/api/vehicles/${VIN}?refresh=1`, { key: "KEY1" });
    assert.equal(state.pubCalls, before, "no request spent on a refresh");
    assert.match(r.data.notice, /Saving/);
    const c = await call("POST", `/api/vehicles/${VIN}/actions/charge_stop`, { key: "KEY1", body: {} });
    assert.equal(c.status, 200, "commands still go through");
    const n = state.pubCalls;
    await call("GET", `/api/vehicles/${VIN}?refresh=1`, { key: "KEY1" });
    assert.equal(state.pubCalls, n + 1, "the check after a command may use the reserve");
  } finally { delete globalThis.caches; state.pubCalls = 0; }
});
await t("one-line summary (notifications)", async () => {
  const { summarize } = await import("../src/index.js");
  const s = summarize({ vehicle: { name: "Elroq" }, charging: { socPct: 67, state: "CHARGING", powerKw: 11, fullAt: "2026-12-11T11:15:00Z" }, range: { totalKm: 310 }, status: { locked: true } }, "Europe/Athens");
  assert.equal(s.text, "Elroq · 67 % · 310 km · locked · charging 11 kW (full at 13:15)");
  assert.equal(s.locked, true); assert.equal(s.charging, true);
});
await t("notifications stay off without storage", async () => {
  assert.deepEqual((await call("GET", "/api/notify")).data, { available: false });
  assert.equal((await call("POST", "/api/notify/subscribe", { key: "KEY1", body: {} })).status, 404);
});
await t("notification events", async () => {
  let st = null; const seen = [];
  for (const now of [{ charging: true, locked: true, socPct: 60, targetPct: 80, pluggedIn: true }, { charging: false, locked: true, socPct: 80, targetPct: 80, pluggedIn: true },
    { locked: false, socPct: 80 }, { locked: false, socPct: 80 }, { locked: false, socPct: 80 }, { locked: true, socPct: 18 }, { locked: true, socPct: 17 },
    { charging: true, socPct: 30, targetPct: 80, pluggedIn: true }, { charging: false, socPct: 45, targetPct: 80, pluggedIn: true }]) {
    const r = detect(st, now, ["charged", "stopped", "unlocked", "low"], "Rocky"); st = r.state; seen.push(r.out.map((x) => x.tag).join());
  }
  assert.deepEqual(seen, ["", "charge", "", "lock", "", "low", "", "", "charge"]);
  assert.equal(detect({ charging: true, targetPct: 80 }, { charging: false, socPct: 80 }, ["low"]).out.length, 0, "only the events asked for");
});
await t("push message encryption (RFC 8291)", async () => {
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const sub = { endpoint: "https://push.example/1", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } };
  const body = Buffer.from(await encryptPayload(sub, "hello car"));
  // decrypt the way a browser does
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const secret = ua.computeSecret(asPub), uaPub = ua.getPublicKey();
  const hk = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, n));
  const ikm = hk(auth, secret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]), 32);
  const d = crypto.createDecipheriv("aes-128-gcm", hk(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hk(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12));
  d.setAuthTag(ct.subarray(-16));
  const plain = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]);
  assert.equal(plain.subarray(0, -1).toString(), "hello car"); assert.equal(plain.at(-1), 2);
});
await t("subscribe, status, cron check, unsubscribe", async () => {
  const kv = new Map();
  const NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  _resetVapid();
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const env = { NOTIFY, VAPID_JWK: JSON.stringify(privateKey.export({ format: "jwk" })) };
  const info = (await call("GET", "/api/notify", { env })).data;
  assert.equal(info.available, true); assert.equal(Buffer.from(info.publicKey, "base64url").length, 65);
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const subscription = { endpoint: "https://push.example/abc", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } };
  assert.equal((await call("POST", "/api/notify/subscribe", { env, body: { subscription, vin: VIN, events: ["charged"] } })).status, 400, "needs the API key");
  const s = await call("POST", "/api/notify/subscribe", { env, key: "KEY1", body: { subscription, vin: VIN, events: ["charged", "nonsense"], name: "Rocky" } });
  assert.equal(s.status, 200); assert.deepEqual(s.data.events, ["charged"]);
  assert.equal((await call("POST", "/api/notify/status", { env, body: { endpoint: subscription.endpoint } })).data.subscribed, true);
  // the cron: charging, then done → one push to the push service, nothing else
  const pushed = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).startsWith("https://push.example") ? (pushed.push(o), new Response(null, { status: 201 })) : real(u, o));
  try {
    await runChecks(env, async () => ({ charging: true, socPct: 70, targetPct: 80, pluggedIn: true, locked: true }));
    await runChecks(env, async () => ({ charging: false, socPct: 80, targetPct: 80, pluggedIn: true, locked: true }));
    assert.equal(pushed.length, 1); assert.equal(pushed[0].headers["Content-Encoding"], "aes128gcm"); assert.match(pushed[0].headers.Authorization, /^vapid t=.+, k=/);
    // an expired subscription is dropped
    globalThis.fetch = async (u, o) => (String(u).startsWith("https://push.example") ? new Response(null, { status: 410 }) : real(u, o));
    await runChecks(env, async () => ({ charging: true, socPct: 70, targetPct: 80, pluggedIn: true }));
    await runChecks(env, async () => ({ charging: false, socPct: 80, targetPct: 80, pluggedIn: true }));
    assert.equal(kv.size, 0);
  } finally { globalThis.fetch = real; }
  await call("POST", "/api/notify/subscribe", { env, key: "KEY1", body: { subscription, vin: VIN, events: ["low"] } });
  await call("POST", "/api/notify/unsubscribe", { env, body: { endpoint: subscription.endpoint } });
  assert.equal(kv.size, 0);
});
await t("notifications with no setup: Durable Object storage, push key made on first use", async () => {
  _resetVapid();
  // a stand-in for Cloudflare's Durable Object namespace, running the real Notifier
  const storage = new Map();
  const st = { get: async (k) => storage.get(k), put: async (k, v) => { storage.set(k, v); }, delete: async (k) => { storage.delete(k); },
    list: async ({ prefix }) => new Map([...storage].filter(([k]) => k.startsWith(prefix)).sort()) };
  const obj = new Notifier({ storage: st });
  const NOTIFY_DO = { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) };
  const env = { NOTIFY_DO };
  const a = (await call("GET", "/api/notify", { env })).data;
  assert.equal(a.available, true); assert.equal(Buffer.from(a.publicKey, "base64url").length, 65);
  assert.ok(storage.has("vapid"), "the key is kept");
  _resetVapid();
  assert.equal((await call("GET", "/api/notify", { env })).data.publicKey, a.publicKey, "and the same key is used after a restart");
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const subscription = { endpoint: "https://push.example/do", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } };
  assert.equal((await call("POST", "/api/notify/subscribe", { env, key: "KEY1", body: { subscription, vin: VIN, events: ["charged"] } })).status, 200);
  assert.equal([...storage.keys()].filter((k) => k.startsWith("sub:")).length, 1);
  // the cron, through the same storage: a push signed with the stored key
  const { withStore } = await import("../src/push.js");
  const pushed = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).startsWith("https://push.example") ? (pushed.push(o), new Response(null, { status: 201 })) : real(u, o));
  try {
    const e2 = withStore(env);
    await runChecks(e2, async () => ({ charging: true, socPct: 70, targetPct: 80, pluggedIn: true }));
    await runChecks(e2, async () => ({ charging: false, socPct: 80, targetPct: 80, pluggedIn: true }));
  } finally { globalThis.fetch = real; }
  assert.equal(pushed.length, 1); assert.ok(pushed[0].headers.Authorization.endsWith("k=" + a.publicKey));
  await call("POST", "/api/notify/unsubscribe", { env, body: { endpoint: subscription.endpoint } });
  assert.equal([...storage.keys()].filter((k) => k.startsWith("sub:")).length, 0);
});
console.log(`\n${pass} checks passed`);
