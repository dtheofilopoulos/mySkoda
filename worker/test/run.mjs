// Runs the Worker against a fake Škoda (identity + API) to check the sign-in flow, token
// refresh, data shapes and commands. `node test/run.mjs`
import worker from "../src/index.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSheet, pricesFrom, fuelPrices } from "../src/fuel.js";
import { classify, tollBooths, norm, inGreece, boothsOnRoute, priceOn, adoptNeighbours } from "../../app/src/lib/tollPrices.js";
import { routeEnergy, hillEnergy, speedShape, elevationPoints } from "../../app/src/lib/routeEnergy.js";
import { offRoute, isPit, planChain, isServiceArea, chargeMins, planCharges } from "../../app/src/lib/roadside.js";
import { bestDeparture, climateKw } from "../../app/src/lib/routeWeather.js";
import { weatherFactor as wfApp } from "../../app/src/lib/routeWeather.js";
import { trafficDelay, orthodoxEaster } from "../../app/src/lib/traffic.js";
import { raiseGoalList, nextGoal } from "../../app/src/lib/goals.js";
import { VIN, jwt, now, state } from "./fake-skoda.mjs";
import crypto from "node:crypto";
import { detect, dueJobs, encryptPayload, runChecks, stormAhead, Notifier, _resetVapid, routeWeatherNow, weatherFactor, tripNeed, limitFor } from "../src/push.js";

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
    ["unlock", { spin: "1234" }, `/v2/vehicle-access/${VIN}/unlock`, { spin: "1234" }],
    ["ac_start", { temperature: 22.3 }, `/v2/air-conditioning/${VIN}/start`, { heaterSource: "ELECTRIC", targetTemperature: { temperatureValue: 22.5, unitInCar: "CELSIUS" } }],
    ["charge_limit", { limit: 90 }, `/v1/charging/${VIN}/set-charge-limit`, { targetSOCInPercent: 90 }],
    ["camping_start", { temperature: 20 }, `/v2/air-conditioning/${VIN}/camping/start`, { temperatureValue: 20, unitInCar: "CELSIUS" }],
    ["honk_flash", {}, `/v2/vehicle-access/${VIN}/honk-and-flash`, { mode: "HONK_AND_FLASH", vehiclePosition: { latitude: 37.98, longitude: 23.72 } }],
    ["battery_care", { enabled: false }, `/v1/charging/${VIN}/set-care-mode`, { chargingCareMode: "DEACTIVATED" }],
  ];
  for (const [name, body, path, expected] of cases) {
    const r = await call("POST", `/api/vehicles/${VIN}/actions/${name}`, { ...A(), body });
    assert.equal(r.status, 200, name + " " + JSON.stringify(r.data));
    assert.deepEqual(state.lastBody[path], expected, name);
  }
});
await t("a read-only link can't be switched off by whoever merely has it; failed sign-ins are limited", async () => {
  const kv = new Map(); const NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } };
  const token = "t".repeat(32); kv.set("share:" + token, JSON.stringify({ apiKey: "KEY1", vin: VIN }));
  assert.equal((await call("POST", `/api/share/${token}/revoke`, { env: { NOTIFY } })).status, 403);
  assert.ok(kv.has("share:" + token));
  assert.equal((await call("POST", `/api/share/${token}/revoke`, { env: { NOTIFY }, key: "KEY1" })).status, 200);
  assert.ok(!kv.has("share:" + token));
});
await t("after 8 failed sign-ins from one address, the next must wait", async () => {
  const kv = new Map(); const NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } };
  const go = async (password) => (await worker.fetch(new Request("https://b.example/api/login", { method: "POST", headers: { "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ email: "a@b.c", password }) }), { NOTIFY })).status;
  for (let i = 0; i < 8; i++) assert.equal(await go("wrong"), 401);
  assert.equal(await go("pw"), 429);
  for (const k of kv.keys()) kv.set(k, JSON.stringify({ n: 8, since: Date.now() - 16 * 60e3 }));
  assert.equal(await go("pw"), 200);
  assert.equal(kv.size, 0, "a good sign-in clears the count");
});
await t("locking falls back to Škoda's older route only where the newer one isn't there", async () => {
  state.gone = [`/v2/vehicle-access/${VIN}/lock`]; delete state.lastBody[`/v1/vehicle-access/${VIN}/lock`];
  let r = await call("POST", `/api/vehicles/${VIN}/actions/lock`, { ...A(), body: { spin: "1234" } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual(state.lastBody[`/v1/vehicle-access/${VIN}/lock`], { currentSpin: "1234" }, "v1 shape on v1");
  state.gone = []; delete state.lastBody[`/v1/vehicle-access/${VIN}/lock`];
  r = await call("POST", `/api/vehicles/${VIN}/actions/lock`, { ...A(), body: { spin: "1234" } });
  assert.equal(r.status, 200); assert.equal(state.lastBody[`/v1/vehicle-access/${VIN}/lock`], undefined, "v2 worked: v1 not touched");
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
await t("trips newest first, even when Škoda gives only the time of day", async () => {
  const { normTrips, mergeSingleTrips } = await import("../src/index.js");
  const m = mergeSingleTrips(normTrips({}), { dailyTrips: [
    { date: "2026-12-09", trips: [{ startTime: "09:11", mileageInKm: 5 }] },
    { date: "2026-12-11", trips: [{ startTime: "14:11", mileageInKm: 285 }] },
    { date: "2026-12-12", trips: [{ startTime: "9:42", mileageInKm: 9 }] }] });
  assert.deepEqual(m.tripList.map((x) => x.date), ["2026-12-12", "2026-12-11", "2026-12-09"]);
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
await t("driving score, software update, climate timers (extras)", async () => {
  const tk = A();
  let r = await call("GET", `/api/vehicles/${VIN}/driving-score`, tk);
  assert.equal(r.data.week.main, 82); assert.equal(r.data.week.flow, 75); assert.equal(r.data.month.main, 79);
  r = await call("GET", `/api/vehicles/${VIN}/software`, tk);
  assert.deepEqual(r.data, { status: "UPDATE_AVAILABLE", version: "5.4.4", notes: "https://content.vw.io/notes", updated: null });
  r = await call("POST", `/api/vehicles/${VIN}/actions/climate_timer`, { ...tk, body: { id: 1, enabled: true, time: "06:45", days: ["MONDAY", "FRIDAY"] } });
  assert.equal(r.status, 200);
  assert.deepEqual(state.lastBody[`/api/v2/air-conditioning/${VIN}/timers`] ?? state.lastBody[`/v2/air-conditioning/${VIN}/timers`], { timers: [{ id: 1, enabled: true, time: "06:45", type: "RECURRING", selectedDays: ["MONDAY", "FRIDAY"] }] });
});
await t("more notifications: night, open, moved, cabin, slow charging, plug-in reminder, service, key, weekly", async () => {
  const ATH = { tz: "Europe/Athens", nightFrom: "23:00", nightTo: "06:00", plugPct: 40, plugAt: "20:00" };
  const all = ["unlockedNight", "open", "moved", "cabinReady", "chargeSlow", "chargeStarted", "plugTonight", "service", "key", "weekly"];
  const at = (iso) => Date.parse(iso);
  const run = (prev, now, when, extra = {}) => detect(prev, now, all, "Rocky", { at: at(when), prefs: { ...ATH, ...extra }, facts: { serviceDue: "2027-01-05" } });
  // unlocked at 23:30 Athens (21:30 UTC): once a night
  let r = run(null, { locked: false, lat: 38, lon: 23.7 }, "2026-12-12T21:30:00Z");
  assert.ok(r.out.some((m) => m.title === "Unlocked tonight · Rocky"));
  assert.ok(!run(r.state, { locked: false, lat: 38, lon: 23.7 }, "2026-12-12T21:45:00Z").out.some((m) => /tonight/.test(m.title)));
  // the boot open on two checks
  r = run(null, { locked: true, open: ["boot"] }, "2026-12-12T10:00:00Z");
  assert.ok(!r.out.some((m) => m.tag === "open"));
  assert.equal(run(r.state, { locked: true, open: ["boot"] }, "2026-12-12T10:15:00Z").out.find((m) => m.tag === "open").title, "Open · boot");
  // moved 2 km at 03:00 Athens: theft alert; at noon only in Away mode
  r = run({ lat: 38, lon: 23.7 }, { lat: 38.018, lon: 23.7, address: "Marousi" }, "2026-12-13T01:00:00Z");
  assert.match(r.out.find((m) => m.tag === "moved").body, /moved 2 km and is near Marousi/);
  assert.ok(!run({ lat: 38, lon: 23.7 }, { lat: 38.018, lon: 23.7 }, "2026-12-13T10:00:00Z").out.some((m) => m.tag === "moved"));
  assert.ok(run({ lat: 38, lon: 23.7 }, { lat: 38.018, lon: 23.7 }, "2026-12-13T10:00:00Z", { away: true }).out.some((m) => m.tag === "moved"));
  // cabin ready once climate passes its ready time
  r = run(null, { climateOn: true, readyAt: "2026-12-12T07:10:00Z", targetC: 22 }, "2026-12-12T07:12:00Z");
  assert.deepEqual(["title", "body"].map((k) => r.out.find((m) => m.tag === "climate")[k]), ["Cabin ready · 22 °C", "Rocky is ready to drive."]);
  // charging slower than usual (AC 11 kW, then 3.7)
  let st = null;
  for (const kw of [11, 11, 11, 11]) st = run(st, { charging: true, powerKw: kw, socPct: 50 }, "2026-12-12T12:00:00Z").state;
  r = run(st, { charging: true, powerKw: 3.7, socPct: 55 }, "2026-12-12T12:15:00Z");
  assert.equal(r.out.find((m) => m.tag === "charge").title, "Slow charging · 3.7 kW");
  assert.match(r.out.find((m) => m.tag === "charge").body, /usually charges at about 11 kW/);
  // plug in tonight at 20:00 Athens, below 40 %, once a day
  r = run(null, { socPct: 31, pluggedIn: false, rangeKm: 110 }, "2026-12-12T18:05:00Z");
  assert.deepEqual(["title", "body"].map((k) => r.out.find((m) => m.tag === "plug")[k]), ["Plug in tonight? · 31 %", "Rocky has 110 km left."]);
  assert.ok(!run(r.state, { socPct: 30, pluggedIn: false }, "2026-12-12T18:20:00Z").out.some((m) => m.tag === "plug"));
  // service in 24 days, key in 10 days
  r = run(null, { keyExpiresAt: "2026-12-22T00:00:00Z" }, "2026-12-12T09:00:00Z");
  assert.ok(r.out.some((m) => m.tag === "service")); assert.ok(r.out.some((m) => m.tag === "key"));
  // Sunday 19:00: the week's km from the odometer
  st = run(null, { odo: 1500 }, "2026-12-07T08:00:00Z").state;  // Monday
  r = run(st, { odo: 1682, socPct: 64, rangeKm: 250 }, "2026-12-13T17:30:00Z"); // Sunday 19:30 Athens
  assert.equal(r.out.find((m) => m.tag === "weekly").body, "182 km this week. Rocky is at 64 %, 250 km range.");
});
await t("a heads-up before your usual departure, once a day", async () => {
  // Friday (4) usually around 08:10 Athens = 06:10 UTC: due from 07:50 to 08:00 local
  const rec = { events: ["leaveSoon"], prefs: { tz: "Europe/Athens", habits: { 4: "08:10" } } };
  assert.equal(dueJobs(rec, Date.parse("2026-12-11T05:45:00Z")).length, 0, "too early");
  const j = dueJobs(rec, Date.parse("2026-12-11T05:52:00Z"));
  assert.deepEqual(j.map((x) => [x.kind, x.time, x.day]), [["leave", "08:10", "2026-12-11"]]);
  rec.leaveDay = "2026-12-11";
  assert.equal(dueJobs(rec, Date.parse("2026-12-11T05:57:00Z")).length, 0, "not twice");
  assert.equal(dueJobs({ ...rec, leaveDay: null }, Date.parse("2026-12-12T05:52:00Z")).length, 0, "not on Saturday");
  assert.equal(dueJobs({ ...rec, events: [] }, Date.parse("2026-12-11T05:52:00Z")).length, 0, "only when switched on");
});
await t("watch-friendly alerts: the fact first, a level you pick, and one alert for unlocked and open", async () => {
  const at = Date.parse("2026-12-12T10:00:00Z"), ctx = { at, prefs: { tz: "Europe/Athens", alertPct: 80 } };
  const was = { charging: true, socPct: 76, targetPct: 100, flags: {} };
  const r = detect(was, { charging: true, socPct: 81, targetPct: 100, rangeKm: 300, pluggedIn: true }, ["chargedTo"], "Rocky", ctx);
  assert.deepEqual(r.out.map((m) => [m.title, m.body]), [["80 % reached · 300 km", "Rocky is still charging to 100 %."]]);
  assert.equal(detect({ ...was, socPct: 82 }, { charging: true, socPct: 85, targetPct: 100 }, ["chargedTo"], "Rocky", ctx).out.length, 0, "only when it crosses the level");
  assert.equal(detect(was, { charging: true, socPct: 81, targetPct: 80 }, ["chargedTo"], "Rocky", ctx).out.length, 0, "not when that's the limit anyway");
  const done = detect({ charging: true, socPct: 99, targetPct: 100 }, { charging: false, socPct: 100, targetPct: 100, rangeKm: 367 }, ["charged"], "Rocky", ctx);
  assert.equal(done.out[0].title, "Charged · 100 % · 367 km");
  // left unlocked with the boot open, both for a while: one alert
  const st = { locked: false, open: ["boot"], flags: {} };
  const both = detect(st, { locked: false, open: ["boot"] }, ["unlocked", "open"], "Rocky", { at: Date.parse("2026-12-12T08:00:00Z"), prefs: { tz: "Europe/Athens" } });
  assert.deepEqual(both.out.map((m) => m.title), ["Unlocked and open · boot"]);
});
await t("weather along a trip: snow and wind where you'll pass, and extra energy in the cold", async () => {
  const leave = Date.parse("2026-12-13T07:00:00Z");
  const pts = [{ lat: 37.98, lon: 23.73, min: 0, km: 0, dir: 330, name: "Athens" }, { lat: 38.9, lon: 22.43, min: 120, km: 210, dir: 330, name: "Lamia" }];
  const hrs = ["2026-12-13T07:00", "2026-12-13T08:00", "2026-12-13T09:00"];
  const at = (vals) => ({ hourly: { time: hrs, temperature_2m: vals.t, rain: [0, 0, 0], snowfall: vals.s, weather_code: vals.c, wind_speed_10m: [10, 10, 40], wind_direction_10m: [330, 330, 330], wind_gusts_10m: vals.g, visibility: [20000, 20000, 20000] } });
  const fetcher = async (url) => {
    assert.match(String(url), /latitude=37.98%2C38.9/);
    return { ok: true, json: async () => [at({ t: [9, 9, 9], s: [0, 0, 0], c: [1, 1, 1], g: [20, 20, 20] }), at({ t: [3, 2, -1], s: [0, 0, 1.2], c: [3, 3, 73], g: [30, 30, 85] })] };
  };
  const w = await routeWeatherNow(pts, leave, fetcher);
  // Lamia is passed two hours in, at 09:00: snow and a strong wind there, nothing at Athens
  assert.deepEqual(w.hazards.map((z) => [z.k, z.from.name, !!z.bad]), [["snow", "Lamia", true], ["wind", "Lamia", true]]);
  assert.ok(w.factor > 1.1 && w.factor < 1.45, "cold and a headwind take more energy: " + w.factor);
  assert.equal(weatherFactor([{ temp: 20, rain: 0, wind: 0, wdir: 0, dir: 0 }]), 1, "a mild, dry, still day adds nothing");
});
await t("fuel prices from the EU Weekly Oil Bulletin: by country, per litre, kept when the site is down", async () => {
  const b = readFileSync(new URL("./fixtures/wob-sample.xlsx", import.meta.url)), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const r = pricesFrom(await readSheet(ab));
  assert.deepEqual(r.prices.GR, { petrol: 1.789, diesel: 1.616 });
  assert.equal(r.date, "2026-12-08");
  assert.ok(!("EU" in r.prices), "averages aren't countries");
  const store = new Map(), cache = { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => store.set(k.url, v) };
  let calls = 0; const ok = async () => { calls++; return new Response(ab); };
  await fuelPrices(cache, ok); await fuelPrices(cache, ok);
  assert.equal(calls, 1, "fetched once, then from the cache");
  const j = await (await store.values().next().value.clone()).json(); store.clear(); store.set("https://myskoda.cache/fuel-v1", new Response(JSON.stringify({ ...j, fetched: 0 })));
  const kept = await fuelPrices(cache, async () => new Response("", { status: 503 }));
  assert.equal(kept.stale, true); assert.equal(kept.prices.GR.petrol, 1.789);
});
await t("toll stations: names from OpenStreetMap get the right 2026 price", async () => {
  assert.equal(norm("Σταθμός Διοδίων Αφιδνών"), "σταθμοσ διοδιων αφιδνων");
  assert.equal(classify({ name: "Σταθμός Διοδίων Αφιδνών" }, 38.2, 23.8).price, 3.90);
  const th = classify({ name: "Μετωπικός Σταθμός Διοδίων Θήβας" }, 38.3, 23.3); assert.equal(th.price, 4.55); assert.equal(th.drivEV, true);
  assert.equal(classify({ name: "Πλευρικός Σταθμός Διοδίων Θήβας" }, 38.3, 23.3).price, 1.80, "side station");
  assert.equal(classify({ name: "Toll Moschochori" }, 39.4, 22.6).price, 4.70);
  assert.equal(classify({ name: "Διόδια Μοσχοχωρίου", operator: "Αυτοκινητόδρομος Αιγαίου" }, 39.4, 22.6).drivEV, false, "no DrivEV off Nea/Kentriki");
  assert.equal(classify({ name: "Διόδια", operator: "Αττική Οδός" }, 38.0, 23.8).kind, "attiki");
  assert.equal(classify({ name: "Γέφυρα Ρίου-Αντιρρίου" }, 38.32, 21.77).kind, "bridge");
  assert.equal(classify({ name: "Διόδια Ρίου" }, 38.29, 21.79).price, 2.70, "Rio on Olympia Odos is not the bridge");
  assert.equal(classify({ name: "Διόδια Πατρών" }, 38.2, 21.7).price, 3.60);
  assert.notEqual(classify({ name: "Διόδια Μενιδίου" }, 38.1, 23.7).price, 3.55, "the Menidi near Athens is not the Ionia Odos one");
  assert.equal(classify({}, 38.03, 23.8).kind, "attiki", "an unnamed booth on an Athens ramp");
  assert.equal(classify({ name: "Somewhere" }, 40, 22).kind, "unknown");
  assert.equal(classify({ name: "Πλευρικά Ξάνθης 0,70€" }, 41.1, 24.9).price, 0.70, "a price in the OpenStreetMap name");
  assert.equal(classify({ name: "Πλευρικά Μέστης 1€" }, 40.9, 25.6).price, 1.25, "the 2026 list beats the old figure in the name");
  assert.equal(classify({ name: "Μετωπικά Τύρια" }, 39.5, 20.5).price, 3.35);
  assert.equal(inGreece(38.0, 27.1, { name: "Soma" }), false, "western Turkey");
  assert.equal(inGreece(41.2, 26.3, { name: "Köşk" }), false);
  assert.equal(inGreece(38.2, 23.8, { name: "Fast Pass Nea Odos" }), false, "a shop, not a booth");
  assert.equal(inGreece(41.1, 22.55, { name: "Εύζωνοι" }), true);
  assert.equal(classify({ name: "Μετωπικά Διόδια Μαλακασίου" }, 39.78, 21.3).price, 2.35, "Malakasi on Egnatia");
  assert.equal(classify({ name: "Πλευρικά Διόδια Μαλακάσας" }, 38.23, 23.79).price, 1.65, "Malakasa on Nea Odos");
  assert.equal(classify({ name: "Πλευρικά Διόδια Πυργετού" }, 39.9, 22.6).price, 2.00, "Pyrgetos is not Pyrgos");
  assert.equal(classify({ name: "Πλευρικά Διόδια Κιλελέρ" }, 39.5, 22.6).price, 2.80);
  assert.equal(classify({ name: "Πλευρικά Διόδια Θουρίας" }, 37.1, 22.0).price, 0.55);
  assert.equal(classify({ name: "Πλευρικά Διόδια Κάτω Αχαΐας" }, 38.1, 21.6).price, 2.20);
  assert.equal(classify({ name: "Πλευρικά Διόδια Στυλίδας" }, 38.9, 22.6).price, 0.75);
  let calls = 0;
  const op = async (url, o) => { calls++; if (calls === 1) return new Response("busy", { status: 429 }); assert.match(url, /private\.coffee/); assert.match(decodeURIComponent(o.body), /toll_booth/); return new Response(JSON.stringify({ elements: [{ type: "node", lat: 38.21, lon: 23.81, tags: { barrier: "toll_booth", name: "Διόδια Αφιδνών" } }, { type: "way", center: { lat: 39.4, lon: 22.6 }, tags: { name: "Διόδια Μοσχοχωρίου" } }, { type: "node", lat: 40.9, lon: 26.9, tags: { name: "Keşan Gişeleri" } }, { type: "node", lat: 41.2, lon: 22.5, tags: { name: "Наплатна станица Гевгелија" } }] })); };
  const a = await tollBooths(op);
  assert.equal(calls, 2, "the next server when the first is busy"); assert.equal(a.booths.length, 2); assert.equal(a.booths[1].price, 4.70);
  await assert.rejects(tollBooths(async () => new Response("", { status: 504 })), /overpass-api\.de: HTTP 504[\s\S]*kumi/);
  await assert.rejects(tollBooths(async () => new Response('<?xml version="1.0"?><osm><remark>rate limited</remark></osm>')), /not JSON: <\?xml.*rate limited/);
});
await t("pit stops: on your side of the road and right at it, not across a motorway or down a side road", async () => {
  const east = { pts: Array.from({ length: 11 }, (_, i) => ({ lat: 38, lon: 23 + i * 0.01, km: i * 0.877 })) };
  const west = { pts: [...east.pts].reverse().map((p, i) => ({ ...p, km: i * 0.877 })) };
  const m = (dy) => ({ lat: 38 + dy / 110540, lon: 23.05 }); // dy metres north of the road
  assert.equal(isPit(offRoute(east, m(-100))), true, "service area on the right going east");
  assert.equal(isPit(offRoute(east, m(100))), false, "the one across the motorway");
  assert.equal(isPit(offRoute(west, m(100))), true, "going west, north is your side");
  assert.equal(isPit(offRoute(west, m(-100))), false);
  assert.equal(isPit(offRoute(east, m(-400))), false, "too far from the road: off the route");
  assert.equal(isPit(offRoute(east, m(10))), true, "on the road itself, either side");
  const o = offRoute(east, m(-100)); assert.ok(Math.abs(o.d - 100) < 2); assert.ok(Math.abs(o.km - 4.385) < 0.05, "how far along");
});
await t("charging stops leg after leg: as far as is safe, service areas and free chargers first, until the destination", async () => {
  const c = (id, km, x = {}) => ({ id, routeKm: km, maxKw: 150, ...x });
  const cands = [c("a", 120), c("b", 190), c("c", 205, { avail: { known: 1, free: 0 } }), c("d", 230), c("e", 380), c("f", 410, { sea: true }), c("g", 560)];
  // 650 km, 240 km from the start, 220 km from each stop at 80 %
  const r = planChain(cands, 650, 240, 220);
  assert.equal(r.gap, null);
  assert.deepEqual(r.legs.map((l) => l.stop.id), ["d", "f", "g"], "furthest each time; the service area beats a slightly further charger");
  assert.ok(r.legs[0].options.some((o) => o.id === "b"), "other stops to pick from");
  const swapped = planChain(cands, 650, 240, 220, ["b"]);
  assert.deepEqual(swapped.legs.map((l) => l.stop.id), ["b", "f", "g"], "pick another first stop; the rest follows");
  assert.deepEqual(planChain(cands, 200, 240, 220).legs, [], "no stop when the destination is in reach");
  const gap = planChain([c("a", 100)], 700, 240, 220);
  assert.equal(gap.legs.length, 1); assert.deepEqual(gap.gap, { fromKm: 100, toKm: 320 }, "no charger in reach after the first stop");
  assert.equal(planChain([c("x", 190), c("y", 200, { avail: { known: 2, free: 0 } })], 400, 240, 220).legs[0].stop.id, "x", "not one with nothing free");
  assert.equal(planChain([c("near", 200, { pit: true }), c("across", 215, { pit: false, across: true, offM: 120 }), c("detour", 225, { pit: false, offM: 3000 })], 400, 240, 220).legs[0].stop.id, "near", "on your side beats across the road or a detour");
  const nets = planChain([c("theirs", 230, { sea: true }), c("mine", 160, { mine: true }), c("far", 380), c("mine2", 400, { mine: true })], 600, 240, 260);
  assert.deepEqual(nets.legs.map((l) => l.stop.id), ["mine", "mine2"], "your networks whenever one is in reach");
  assert.ok(nets.legs.every((l) => l.options.every((o) => o.mine)), "and only yours to pick from then");
  assert.equal(planChain([c("theirs", 230)], 400, 240, 220).legs[0].notYours, true, "says so when none of yours is in reach");
  // your network only 64 km out: not worth an early stop, the others further on are used instead
  const early = planChain([c("mineEarly", 64, { mine: true }), c("far1", 230), c("far2", 420)], 600, 240, 220);
  assert.equal(early.legs[0].stop.id, "far1", "no early stop just for your network");
  // stops need 30 % left (reach 180 / 160 km), the destination only the spare (reach 240 / 220 km)
  const fl = planChain([c("s1", 150), c("s2", 175), c("s3", 300), c("s4", 330)], 500, 180, 160, [], { first: 240, leg: 220 });
  assert.deepEqual(fl.legs.map((l) => l.stop.id), ["s2", "s4"], "every stop within the minimum, then on to the destination on the spare");
  assert.equal(isServiceArea({ name: "ΣΕΑ Αλμυρού (προς Λάρισα)" }), true);
  assert.equal(isServiceArea({ name: "Σ.Ε.Α. Μαλιακός" }), true);
  assert.equal(isServiceArea({ name: "Σεαρς parking" }), false);
});
await t("a better time to leave: around a storm on the way, never in the past", async () => {
  const start = Date.UTC(2030, 0, 1, 0), hours = Array.from({ length: 168 }, (_, i) => new Date(start + i * 36e5).toISOString().slice(0, 16));
  const stormy = (i) => i >= 8 && i <= 10; // 08:00–10:00 UTC
  const H = { time: hours, temperature_2m: hours.map(() => 12), rain: hours.map((_, i) => (stormy(i) ? 6 : 0)), snowfall: hours.map(() => 0), weather_code: hours.map((_, i) => (stormy(i) ? 95 : 1)),
    wind_speed_10m: hours.map(() => 5), wind_direction_10m: hours.map(() => 0), wind_gusts_10m: hours.map(() => 10), visibility: hours.map(() => 20000) };
  const real = globalThis.fetch, now = Date.now;
  globalThis.fetch = async () => new Response(JSON.stringify([{ hourly: H }, { hourly: H }]));
  Date.now = () => start + 6 * 36e5; // it's 06:00
  try {
    const pts = [{ lat: 38, lon: 23.7, min: 0, km: 0, dir: 0 }, { lat: 39, lon: 22.5, min: 90, km: 150, dir: 0 }];
    const b = await bestDeparture(pts, start + 8 * 36e5); // leaving at 08:00, into the storm
    assert.ok(b, "suggests another time");
    assert.ok(b.at >= start + 6.25 * 36e5, "not in the past");
    assert.ok(b.gain.hazards.length > 0, "says what it avoids");
    assert.equal(await bestDeparture(pts, start + 14 * 36e5), null, "nothing to suggest on a calm day");
  } finally { globalThis.fetch = real; Date.now = now; }
});
await t("how far to charge at each stop: what the next stretch needs, past 80 % only when it saves time", async () => {
  assert.ok(Math.abs(chargeMins(10, 80) - 34.5) < 2.5, "10–80 % about 34 min (published)");
  assert.ok(Math.abs(chargeMins(10, 100) - 58.5) < 3, "10–100 % about 59 min");
  assert.ok(chargeMins(80, 100) > chargeMins(10, 30) * 3, "the last 20 % is the slow part");
  assert.ok(chargeMins(10, 80, 77, 50) > 60, "a 50 kW charger caps it");
  const st = (id, km) => ({ stop: { id, routeKm: km, maxKw: 150 } });
  const o = { lineKm: 800, startPct: 100, cap: 77, cons: 18, stopMin: 20, reserve: 15 };
  const r = planCharges([st("a", 300), st("b", 450), st("c", 560)], o);
  const pctOf = (km) => (km * 18) / 77;
  let at = 100, pos = 0;
  for (const [i, l] of r.legs.entries()) {
    assert.ok(at - pctOf(l.stop.routeKm - pos) >= 19.5, `stop ${i + 1}: arrive with the minimum`);
    assert.ok(l.target <= 100 && l.target > l.arrive); at = l.target; pos = l.stop.routeKm;
  }
  assert.ok(at - pctOf(800 - pos) >= 14.5, "reach the destination with the spare");
  assert.ok(r.legs.some((l) => l.target < 80), "only what's needed, often under 80 %");
  // two stops close together: charging a little more at the first beats stopping again soon after
  const m = planCharges([st("a", 300), st("b", 320)], { ...o, lineKm: 560 });
  assert.equal(m.legs.length, 1, "the second stop is dropped"); assert.equal(m.dropped, 1);
  assert.equal(planCharges([st("a", 300), st("b", 320)], { ...o, lineKm: 560, merge: false }).legs.length, 2, "not when you picked the stops yourself");
  // a first stop the battery doesn't need (arriving with 78 %) is dropped: the next one is reached from home
  const first = planCharges([st("early", 64), st("b", 300)], { ...o, lineKm: 540 });
  assert.deepEqual(first.legs.map((l) => l.stop.id), ["b"], "no stop at 78 %");
  // but not when it means a long, slow charge past 80 %: two quick stops are faster
  assert.deepEqual(planCharges([st("a", 280), st("b", 330)], { ...o, lineKm: 620 }).legs.map((l) => l.stop.id), ["b"], "two stops 50 km apart: the first one goes");
});
await t("typical traffic: rush hours, the Friday and holiday exodus, quiet early mornings", async () => {
  assert.deepEqual([2025, 2026, 2027].map(orthodoxEaster), ["2025-04-20", "2026-04-12", "2027-05-02"]);
  const pts = Array.from({ length: 501 }, (_, i) => ({ lat: 37.98 + i * 0.0053, lon: 23.73 - i * 0.0016, km: i })); // Athens to the north
  const line = { pts, km: 500, minutes: 330 }, at = (iso) => trafficDelay(line, Date.parse(iso));
  assert.ok(at("2026-12-14T07:45:00+02:00").mins >= 10, "Monday morning rush out of Athens");
  assert.equal(at("2026-12-14T05:30:00+02:00").mins, 0, "before the rush");
  assert.ok(at("2026-12-18T16:00:00+02:00").where.includes("Athens"), "Friday afternoon out of town");
  assert.ok(at("2027-04-29T15:00:00+03:00").mins > at("2027-04-27T15:00:00+03:00").mins, "the day before Easter is worse");
  assert.equal(at("2026-12-13T07:45:00+02:00").mins < 5, true, "a Sunday morning is quiet");
});
await t("the climate's draw on a trip: heating in the cold, cooling in the heat, already in a winter average", async () => {
  assert.ok(climateKw(0, 21) > 2 && climateKw(0, 21) <= 3.5, "about 2.5 kW to heat at 0 °C");
  assert.ok(climateKw(18, 21) < 0.5, "next to nothing in mild weather");
  assert.ok(climateKw(38, 22) > 1, "air conditioning in the heat");
  const h = (temp) => [{ temp, rain: 0, wind: 0, wdir: 0, dir: 0 }];
  const o = { cabin: 21, kmh: 100, cons: 17 };
  assert.ok(wfApp(h(0), 15, o) > 1.1, "a freezing day takes noticeably more");
  assert.ok(wfApp(h(0), 0, o) < 1.02, "unless your usual consumption was measured in the same cold");
  assert.ok(wfApp(h(0), 15, { ...o, kmh: 50 }) > wfApp(h(0), 15, o), "slower driving: the heating counts more per km");
  // climate off for the trip: nothing drawn, so less than usual (whose measure had it in), the same in the bridge's copy
  assert.ok(wfApp(h(0), 15, { ...o, off: true }) < wfApp(h(0), 15, o) - 0.1, "off takes far less on a freezing day");
  assert.ok(wfApp(h(15), 15, { ...o, off: true }) < 1, "and a little less than usual on a mild one");
  assert.equal(weatherFactor(h(0), 15, { ...o, off: true }), wfApp(h(0), 15, { ...o, off: true }), "the bridge counts it the same way");
  assert.ok(wfApp(h(0), 15, { ...o, cabin: 18 }) < wfApp(h(0), 15, o), "a cooler cabin saves energy");
});
await t("a saved trip: whether the charging stop is needed, 15 minutes before", async () => {
  const trip = { id: "t1", name: "Thessaloniki", when: "2026-12-13T07:30:00Z", needPct: 92, stop: { name: "EKO Μαλιακός", km: 210 } };
  const rec = { events: ["tripStop"], prefs: { tz: "Europe/Athens" }, trips: [trip] };
  assert.equal(dueJobs(rec, Date.parse("2026-12-13T07:00:00Z")).length, 0, "too early");
  assert.deepEqual(dueJobs(rec, Date.parse("2026-12-13T07:17:00Z")).map((j) => j.kind), ["tripStop"]);
  assert.equal(dueJobs({ ...rec, tripSent: ["t1" + trip.when] }, Date.parse("2026-12-13T07:22:00Z")).length, 0, "not twice");
  assert.equal(dueJobs(rec, Date.parse("2026-12-13T08:00:00Z")).length, 0, "not after it left");
});
await t("scheduled charge limits and the parking reminder", async () => {
  const rec = { prefs: { tz: "Europe/Athens" }, limits: [{ id: "fri", days: [4], time: "18:00", limit: 100, label: "Weekend" }, { id: "trip", at: "2026-12-12T18:00:00Z", limit: 90 }],
    parking: { endsAt: "2026-12-11T16:00:00Z" } };
  // Friday 18:00 Athens = 16:00 UTC: the weekly rule and the parking reminder are due
  let jobs = dueJobs(rec, Date.parse("2026-12-11T16:02:00Z"), Date.parse("2026-12-11T15:57:00Z"));
  assert.deepEqual(jobs.map((j) => j.kind + (j.rule ? ":" + j.rule.id : "")).sort(), ["limit:fri", "parking"]);
  assert.equal(dueJobs(rec, Date.parse("2026-12-11T16:07:00Z"), Date.parse("2026-12-11T16:02:00Z")).filter((j) => j.kind === "limit").length, 0, "not twice");
  // through the cron: the limit is set on the car, a push says so, the one-off rule goes away
  const kv = new Map(); const NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  _resetVapid();
  const env = { NOTIFY, VAPID_JWK: JSON.stringify(crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" })) };
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const subscription = { endpoint: "https://push.example/s", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } };
  const s = await call("POST", "/api/notify/subscribe", { env, key: "KEY1", body: { subscription, vin: VIN, events: [], prefs: { tz: "Europe/Athens" }, limits: [{ id: "trip", at: "2026-12-12T18:00:00Z", limit: 92, label: "Nafplio tomorrow" }] } });
  assert.equal(s.data.limits[0].limit, 90, "rounded to the car's 10 % steps");
  const acts = [], pushed = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).startsWith("https://push.example") ? (pushed.push(o), new Response(null, { status: 201 })) : real(u, o));
  try {
    await runChecks(env, null, { at: Date.parse("2026-12-12T17:58:00Z"), car: false, act: async (r, n, b) => acts.push([n, b]) });
    assert.equal(acts.length, 0);
    await runChecks(env, null, { at: Date.parse("2026-12-12T18:03:00Z"), car: false, act: async (r, n, b) => acts.push([n, b]) });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(acts, [["charge_limit", { limit: 90 }]]); assert.equal(pushed.length, 1);
  assert.equal(JSON.parse([...kv.values()].find((v) => v.includes("push.example/s"))).limits.length, 0);
});
await t("a saved trip keeps up with your driving and the weather", async () => {
  // the app planned 180 km at 40 % of the battery, plus 15 % spare = 55 %
  const t = { id: "n1", name: "Nafplio", when: "2026-12-13T07:00:00Z", needPct: 55, drivePct: 40, reservePct: 15, km: 180, auto: true, baseTemp: 8 };
  assert.equal(tripNeed(t, null, null), 55, "nothing new: the app's plan");
  assert.equal(tripNeed(t, { socPct: 60, rangeKm: 240 }, null), 60, "the car's range (4 km per %) says it needs 45 %, so 60 % with the spare");
  assert.equal(tripNeed(t, { socPct: 60, rangeKm: 400 }, null), 55, "a better range estimate never lowers it below the plan");
  assert.equal(tripNeed(t, null, { factor: 1.25 }), 65, "a colder, wetter forecast than planned: more");
  assert.equal(limitFor(61), 70); assert.equal(limitFor(30), 50); assert.equal(limitFor(140), 100);
  // the cold counts only for what's colder than the consumption was measured at
  const h = (temp) => [{ temp, rain: 0, wind: 0 }];
  assert.equal(weatherFactor(h(5), 5), 1, "as cold as your recent driving: nothing extra");
  assert.ok(weatherFactor(h(-5), 5) > 1.12, "10 °C colder: about 13 % more");
  assert.ok(weatherFactor(h(15), 5) < 1, "milder than lately: a little less");
  // 4 hours before an automatic trip: checked again, once
  const rec = { prefs: { tz: "Europe/Athens" }, trips: [t] };
  assert.deepEqual(dueJobs(rec, Date.parse("2026-12-13T03:05:00Z")).map((j) => j.kind), ["tripTopUp"]);
  assert.equal(dueJobs({ ...rec, topSent: ["n1" + t.when] }, Date.parse("2026-12-13T03:10:00Z")).length, 0, "not twice");
  assert.equal(dueJobs({ ...rec, trips: [{ ...t, auto: false }] }, Date.parse("2026-12-13T03:05:00Z")).length, 0, "only for trips set to charge automatically");
  // through the cron: the car's range says more is needed, so the limit goes up from 60 % to 70 %
  const kv = new Map(); const NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  _resetVapid();
  const env = { NOTIFY, VAPID_JWK: JSON.stringify(crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" })) };
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const subscription = { endpoint: "https://push.example/t", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") } };
  await call("POST", "/api/notify/subscribe", { env, key: "KEY1", body: { subscription, vin: VIN, events: ["tripStop"], prefs: { tz: "Europe/Athens" }, trips: [t],
    limits: [{ id: "trip-n1", trip: "n1", at: "2026-12-12T18:00:00Z", limit: 60, label: "For Nafplio" }] } });
  const k = [...kv.keys()].find((x) => x.startsWith("sub:")), rec2 = JSON.parse(kv.get(k));
  assert.equal(rec2.trips[0].km, 180); assert.equal(rec2.trips[0].auto, true); assert.equal(rec2.limits[0].trip, "n1");
  rec2.state = { socPct: 50, rangeKm: 160, targetPct: 60 }; kv.set(k, JSON.stringify(rec2));
  const acts = [], pushed = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).startsWith("https://push.example") ? (pushed.push(o), new Response(null, { status: 201 })) : real(u, o));
  try {
    // the evening rule: worked out again (3.2 km per % → 56 % + 15 = 72 %), so 80 % instead of 60 %
    await runChecks(env, null, { at: Date.parse("2026-12-12T18:03:00Z"), car: false, act: async (r, n, b) => acts.push([n, b]) });
    // 4 hours before: the car now reports less range (2.4 km per % → 75 % + 15), so 90 %
    const r3 = JSON.parse(kv.get(k)); r3.state = { socPct: 50, rangeKm: 120, targetPct: 80 }; kv.set(k, JSON.stringify(r3));
    await runChecks(env, null, { at: Date.parse("2026-12-13T03:03:00Z"), car: false, act: async (r, n, b) => acts.push([n, b]) });
    await runChecks(env, null, { at: Date.parse("2026-12-13T03:08:00Z"), car: false, act: async (r, n, b) => acts.push([n, b]) });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(acts, [["charge_limit", { limit: 80 }], ["charge_limit", { limit: 90 }]]);
  assert.equal(pushed.length, 2);
});
await t("the calendar feed carries places and reminders (Outlook, Apple, Google)", async () => {
  const { icsFeed } = await import("../src/index.js");
  const ics = icsFeed({ name: "Rocky · mySkoda", events: [
    { id: "trip-1", title: "Rocky: Nafplio", start: "2026-12-20T07:00:00Z", end: "2026-12-20T09:30:00Z", location: "Nafplio", alarm: 30, note: "140 km.\nCharge to 80 %." },
    { id: "doc-1", title: "Rocky: insurance expires", start: "2027-03-01", allDay: true, alarm: 43200 }] });
  assert.match(ics, /LOCATION:Nafplio/); assert.match(ics, /TRIGGER:-PT30M/); assert.match(ics, /TRIGGER:-PT43200M/);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2); assert.match(ics, /DTSTART;VALUE=DATE:20270301/);
});
await t("what a road takes: hills, the speed of each stretch, load and a roof box", async () => {
  // 200 km: the first half climbs 1,000 m at 60 km/h, the second comes back down at 120 km/h
  const pts = []; for (let k = 0; k <= 200; k += 2) pts.push({ lat: 38 + k / 111, lon: 23, km: k, v: k <= 100 ? 60 : 120 });
  const line = { pts, km: 200, minutes: 100 + 50 }, profile = pts.map((p) => ({ km: p.km, ele: p.km <= 100 ? p.km * 10 : (200 - p.km) * 10 }));
  const flat = routeEnergy(line, { cons: 18 });
  assert.ok(Math.abs(flat.total - 36) < 0.01, "speeds alone don't change the trip's total"); assert.ok(Math.abs(flat.eff(200) - 200) < 0.01);
  assert.ok(flat.at(100) < 15, "the slow half takes less than half: " + flat.at(100).toFixed(1));
  const h = hillEnergy(profile, 2200); assert.equal(h.up, 1000); assert.equal(h.down, 1000);
  assert.ok(h.kwh > 1.5 && h.kwh < 3.5, "up and down the same height still costs a little: " + h.kwh.toFixed(2));
  const hills = routeEnergy(line, { cons: 18, profile });
  assert.ok(hills.at(100) - flat.at(100) > 6 && hills.at(100) - flat.at(100) < 7.5, "1,000 m up for 2.2 t is about 6.8 kWh");
  assert.ok(hills.eff(100) > 100 * (hills.at(100) / hills.total) - 0.01 && hills.eff(100) > flat.eff(100) + 25, "the top of the climb is further away for the battery");
  // the other way: down first
  const back = routeEnergy(line, { cons: 18, profile: profile.map((p) => ({ km: p.km, ele: 1000 - p.ele })) });
  assert.ok(back.at(100) < flat.at(100), "a descent first leaves more in the battery at half way");
  const rev = routeEnergy(line, { cons: 18, profile: pts.map((p) => ({ km: p.km, ele: p.km * 5 })), back: true });
  assert.ok(rev.hills < 0 && rev.down === 1000, "the same road driven back goes down");
  const loaded = routeEnergy(line, { cons: 18, profile, extraKg: 300, roof: true });
  assert.ok(Math.abs(loaded.load - 200 * 300 * 2.7e-5) < 0.01 && loaded.roofKwh > 2.5 && loaded.roofKwh < 5 && loaded.total > hills.total + 4);
  assert.ok(speedShape(130) / speedShape(90) > 1.5 && speedShape(130) / speedShape(90) < 1.7, "130 km/h takes about 60 % more than 90");
  assert.equal(elevationPoints(line).length, 100); assert.equal(elevationPoints(line)[99].km, 200);
  // a steep descent never counts as free energy
  const drop = routeEnergy(line, { cons: 18, profile: pts.map((p) => ({ km: p.km, ele: 3000 - p.km * 15 })) });
  assert.ok(drop.total >= 12 - 0.01, "never less than a third of flat driving");
  // the stops follow the battery, not the map: with a mountain first, the far charger is out of reach
  const even = routeEnergy({ pts: pts.map(({ v, ...p }) => p), km: 200, minutes: 150 }, { cons: 18, profile });
  assert.ok(even.eff(90) > 110 && even.eff(70) < 95, `the climb makes 90 km count as ${even.eff(90).toFixed(0)}`);
  const cands = [{ id: "a", routeKm: 70, ek: even.eff(70), maxKw: 150 }, { id: "b", routeKm: 90, ek: even.eff(90), maxKw: 150 }, { id: "c", routeKm: 190, ek: even.eff(190), maxKw: 150 }];
  assert.equal(planChain(cands.map(({ ek, ...c }) => c), 200, 100, 250).legs[0].stop.id, "b", "on the map alone it would be the one at 90 km");
  assert.equal(planChain(cands, 200, 100, 250).legs[0].stop.id, "a", "with the climb counted, only the one before it is in reach");
  const pc = planCharges([{ stop: cands[0] }], { lineKm: 200, startPct: 60, cap: 77, cons: 18, stopMin: 10, reserve: 10, merge: false });
  const pc80 = planCharges([{ stop: cands[0] }], { lineKm: 200, startPct: 60, cap: 77, cons: 18, stopMin: 10, reserve: 10, merge: false, chargeTo: 80 });
  assert.ok(pc.legs[0].target < 80 && pc80.legs[0].target === 80, `never below the charge-to at a stop: ${pc.legs[0].target} → ${pc80.legs[0].target}`);
  assert.equal(pc.legs[0].km, 70, "shown in km on the road"); assert.ok(pc.legs[0].arrive < 60 - (70 * 18) / 77, "arrives lower than flat driving would say");
});
await t("tolls: next year's prices from 1 January, lanes of one plaza, which stations a road passes", async () => {
  const jan = Date.parse("2027-01-02T10:00:00+02:00"), dec = Date.parse("2026-12-20T10:00:00+02:00");
  const af = classify({ name: "Διόδια Αφιδνών" }, 38.2, 23.85);
  assert.equal(priceOn(af, dec), af.price); assert.equal(priceOn(af, jan), 4.10); assert.ok(af.next > af.price);
  const eg = classify({ name: "Διόδια Μαλγάρων" }, 40.6, 22.7); assert.equal(eg.next, eg.price, "Egnatia stays the same in 2027");
  assert.equal(priceOn({ price: 15.9, next: null }, jan), 15.9, "not announced yet: this year's price");
  const booths = [{ ...af, lat: 38.2, lon: 23.85, name: "Αφίδνες" }, { lat: 38.2003, lon: 23.8502, name: "", kind: "unknown", key: "u1", price: null }, { lat: 38.3, lon: 23.9, name: "", kind: "unknown", key: "u2", price: null }];
  adoptNeighbours(booths);
  assert.equal(booths[1].price, af.price, "an unnamed lane 40 m away is the same station"); assert.equal(booths[1].key, af.key); assert.equal(booths[2].price, null, "one 11 km away is not");
  const line = { pts: [{ lat: 38.1, lon: 23.85, km: 0 }, { lat: 38.25, lon: 23.8502, km: 16.7 }] };
  const on = boothsOnRoute(line, booths); assert.equal(on.length, 1, "one charge for the plaza, both lanes matched"); assert.ok(Math.abs(on[0].km - 11.1) < 0.3);
  assert.equal(inGreece(40.3, 26.6, {}), false, "the Dardanelles bridge isn't in Greece");
  // side stations: paid getting on or off, not when the road only passes their slip road
  const mk = (km, kind, name) => ({ lat: 38 + km / 111, lon: 23, name, kind, key: name, op: "olympia", price: 1 });
  const road = { pts: [{ lat: 38, lon: 23, km: 0 }, { lat: 38 + 100 / 111, lon: 23, km: 100 }] };
  assert.deepEqual(boothsOnRoute(road, [mk(10, "main", "A"), mk(30, "side", "B"), mk(50, "main", "C"), mk(70, "side", "D")]).map((b) => b.name), ["A", "C", "D"], "the last one is where you get off");
  assert.deepEqual(boothsOnRoute(road, [mk(5, "side", "S"), mk(40, "main", "M")]).map((b) => b.name), ["S", "M"], "the first one is where you get on");
});
await t("BETA: a trip to the car's navigation, by careful guesses", async () => {
  const { routeGuesses, routeBody, routeHints, destBody } = await import("../src/index.js");
  const body = { dest: { lat: 40.6401, lon: 22.9444, name: "Thessaloniki", address: "Thessaloniki, Greece" }, stops: [{ lat: 38.8, lon: 22.6, name: "EKO Μαλιακός" }] };
  const one = { dest: body.dest };
  const w = routeBody(routeGuesses()[0], [{ lat: 1, lon: 2, name: "A", address: null, charger: false }]);
  assert.match(w.waypoints[0].id, /^[0-9a-f-]{36}$/); assert.deepEqual({ ...w.waypoints[0], id: 0 }, { id: 0, type: "LOCATION", name: "A", coordinates: { latitude: 1, longitude: 2 } }, "the app's own place shape first");
  const d = destBody("dto", VIN, { lat: 1, lon: 2, name: "A" }); assert.deepEqual({ ...d, id: 0 }, { id: 0, type: "LOCATION", vin: VIN, name: "A", coordinates: { latitude: 1, longitude: 2 } });
  assert.deepEqual(routeHints("waypoints[0].placeDetail must not be null"), { keys: ["waypoints"], wrapped: true, location: false, dto: false });
  // just a destination: the app's own request, once
  state.dest = { form: "dto" }; state.route = { versions: ["v3"], key: "waypoints", form: "dto" };
  let r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: one });
  assert.equal(r.data.sent, true); assert.equal(r.data.via, "dest:dto"); assert.equal(r.data.tried, 1); assert.equal(state.route.calls, undefined, "no route guessing without stops");
  assert.deepEqual(state.dest.got.coordinates, { latitude: 40.6401, longitude: 22.9444 });
  // with a stop, and the route takes the app's place shape: one request, stop then destination
  state.route = { versions: ["v3"], key: "waypoints", form: "dto" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body });
  assert.equal(r.data.sent, true); assert.equal(r.data.via, "v3:waypoints.dto"); assert.equal(r.data.tried, 1); assert.equal(r.data.stops, 1); assert.ok(!r.data.destOnly);
  assert.equal(state.route.got.waypoints.length, 2); assert.deepEqual(state.route.got.waypoints[1].coordinates, { latitude: 40.6401, longitude: 22.9444 });
  // the route wants flat waypoints: a 500 on the right name doesn't stop the guessing
  state.route = { versions: ["v2"], key: "waypoints", form: "flat" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body });
  assert.equal(r.data.sent, true); assert.equal(r.data.via, "v2:waypoints.flat");
  assert.deepEqual(state.route.calls.map((c) => c.v + ":" + Object.keys(c.body)[0]), ["v3:waypoints", "v2:waypoints", "v2:waypoints"]);
  // what worked is tried first the next time: one request
  state.route = { versions: ["v2"], key: "waypoints", form: "flat" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: { ...body, prefer: "v2:waypoints.flat" } });
  assert.equal(r.data.tried, 1);
  // what happened on the Elroq: no route form fits (Škoda answers 400s and a 500), so the destination goes on its own
  state.route = { versions: ["v3", "v2", "v1"], key: "somethingElse", form: "flat" }; state.dest = { form: "dto" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body });
  assert.equal(r.data.sent, true); assert.equal(r.data.via, "dest:dto"); assert.equal(r.data.destOnly, true); assert.equal(r.data.stops, 0);
  assert.ok(r.data.tried <= 8, "never more than 8 requests: " + r.data.tried);
  // and the next time, one look at the route before the destination, not the whole list again
  state.route = { versions: ["v3", "v2", "v1"], key: "somethingElse", form: "flat" }; state.dest = { form: "dto" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: { ...body, prefer: "dest:dto" } });
  assert.equal(r.data.via, "dest:dto"); assert.equal(r.data.tried, 2);
  // the flat destination when the app's shape isn't taken; remembered as such
  state.route = { versions: ["v3"], key: "somethingElse", form: "flat" }; state.dest = { form: "flat" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: one });
  assert.equal(r.data.via, "dest:flat"); assert.equal(r.data.tried, 2);
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: { ...one, prefer: "dest:flat" } }); assert.equal(r.data.tried, 1);
  // nothing fits anywhere: it says what Škoda said, without the VIN or ids
  state.route = { versions: ["v3", "v2", "v1"], key: "somethingElse", form: "flat" }; state.dest = { form: "neither" };
  r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body });
  assert.equal(r.data.sent, false); assert.ok(r.data.tried.length <= 8, "never more than 8 requests"); assert.ok(!JSON.stringify(r.data).includes(VIN));
  // not allowed, rate-limited, their servers down: one request and no more
  for (const st of [403, 429, 503]) { state.route = { status: st }; state.dest = { form: "dto" }; r = await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body }); assert.equal(r.data.sent, false); assert.equal(state.route.calls.length + (state.dest.calls?.length || 0), 1, `stops at once on ${st}`); }
  // needs the Škoda ID sign-in; junk is refused before anything is sent
  state.route = { versions: ["v3"], key: "waypoints", form: "dto" }; state.dest = { form: "dto" };
  assert.equal((await call("POST", `/api/vehicles/${VIN}/route`, { key: "KEY1", body })).status, 403);
  assert.equal((await call("POST", `/api/vehicles/${VIN}/route`, { ...A(), body: { dest: { lat: 999, lon: 0 } } })).status, 400);
  assert.equal(state.route.calls, undefined, "nothing reached Škoda"); delete state.route; delete state.dest;
});
await t("who can use the car, the manual, favourite places (adding is a beta)", async () => {
  let r = await call("GET", `/api/vehicles/${VIN}/access`, A());
  assert.equal(r.data.primary.name, "Dio T"); assert.deepEqual(r.data.guests.map((g) => [g.name, g.nickname, g.known]), [["Joe Guest", "JG", true]]);
  assert.ok(!JSON.stringify(r.data).includes("profilePicture"), "no picture links");
  assert.equal((await call("POST", `/api/vehicles/${VIN}/access/remove`, { ...A(), body: { id: "../../x" } })).status, 400, "only a real id");
  assert.equal((await call("POST", `/api/vehicles/${VIN}/access/remove`, { ...A(), body: { id: r.data.guests[0].id } })).status, 200);
  assert.ok(`/v2/garage/vehicles/${VIN}/users/guests/${r.data.guests[0].id}` in state.lastBody);
  assert.equal((await call("GET", `/api/vehicles/${VIN}/access`, { key: "KEY1" })).status, 403, "needs the Škoda ID sign-in");
  assert.equal((await call("GET", `/api/vehicles/${VIN}/manual`, A())).data.url, "https://manual.skoda-auto.com/elroq");
  // favourites: read
  const efteling = { type: "LOCATION", id: "67a13f8ca5798575d11cb638", placeDetail: { placeId: "ChIJ", gpsCoordinates: { latitude: 51.6503, longitude: 5.0469 }, formattedAddress: "Europalaan 1", name: "Efteling" } };
  state.fav = { versions: ["v3"], form: "wrapped", places: [efteling] };
  r = await call("GET", "/api/favourites", A()); assert.deepEqual(r.data.places.map((p) => [p.name, p.lat]), [["Efteling", 51.6503]]); assert.equal(r.data.v, "v3");
  // add: one already there (same spot), two new; the first form is right
  const places = [{ lat: 51.65031, lon: 5.04691, name: "Efteling again" }, { lat: 38.8, lon: 22.6, name: "EKO Μαλιακός" }, { lat: 40.64, lon: 22.94, name: "Thessaloniki" }];
  r = await call("POST", "/api/favourites", { ...A(), body: { places } });
  assert.deepEqual(r.data.saved, ["EKO Μαλιακός", "Thessaloniki"]); assert.deepEqual(r.data.already, ["Efteling again"]); assert.equal(r.data.via, "v3:wrapped"); assert.equal(state.fav.calls.length, 2);
  // only v1, and a plainer form: found on the first place, then used for the rest without more guessing
  state.fav = { versions: ["v1"], form: "flat", places: [] };
  r = await call("POST", "/api/favourites", { ...A(), body: { places } });
  assert.equal(r.data.saved.length, 3); assert.equal(r.data.via, "v1:flat"); assert.equal(state.fav.calls.length, 4, "one wrong guess, then three saved");
  // nothing fits: stops within the cap; not allowed: one request
  state.fav = { versions: ["v3"], form: "none", places: [] };
  r = await call("POST", "/api/favourites", { ...A(), body: { places } }); assert.equal(r.data.saved.length, 0); assert.equal(state.fav.calls.length, 3); assert.match(r.data.said, /Validation failed/);
  state.fav = { versions: ["v3"], form: "wrapped", status: 403, places: [] };
  r = await call("POST", "/api/favourites", { ...A(), body: { places } }); assert.equal(state.fav.calls.length, 1); assert.match(r.data.why, /isn't allowed/);
  assert.equal((await call("POST", "/api/favourites/remove", { ...A(), body: { id: efteling.id, v: "v3" } })).status, 200);
  assert.ok(`/v3/maps/places/favourites/${efteling.id}` in state.lastBody);
  assert.equal((await call("POST", "/api/favourites/remove", { ...A(), body: { id: "x/../y", v: "v3" } })).status, 400);
  delete state.fav;
});
await t("goals move up once reached", async () => {
  const now = new Date("2026-12-13T12:00:00"), day = (date, km, electric = 16) => ({ date, km, electric });
  const days = [day("2026-11-03", 300, 15.5), day("2026-11-20", 400, 15.5), day("2026-12-02", 500), day("2026-12-10", 420)];
  assert.equal(nextGoal({ type: "km", target: 800 }), 950); assert.equal(nextGoal({ type: "km", target: 100 }), 150, "at least 50 km more");
  assert.equal(nextGoal({ type: "cons", target: 16.2 }), 15.7); assert.equal(nextGoal({ type: "cons", target: 11.2 }), 11);
  // 920 km so far: 800 is reached, then it sits at 950, just ahead
  let r = raiseGoalList([{ type: "km", target: 800 }], days, now);
  assert.deepEqual(r.goals[0], { type: "km", target: 950, wins: 1, last: "2026-12" }); assert.match(r.reached[0].text, /800 km this month ✓ · next: 950 km/);
  // far past it: up step by step until it's ahead again
  r = raiseGoalList([{ type: "km", target: 400 }], days, now); assert.equal(r.goals[0].target, 1000); assert.equal(r.goals[0].wins, 5); assert.ok(r.goals[0].target > 920);
  // not reached: nothing changes, nothing to celebrate
  r = raiseGoalList([{ type: "km", target: 1000 }], days, now); assert.deepEqual(r.goals[0], { type: "km", target: 1000 }); assert.equal(r.reached.length, 0);
  // efficiency: judged on last month as a whole, once (November: 15.5 under 16)
  r = raiseGoalList([{ type: "cons", target: 16, since: "2026-11" }], days, now);
  assert.equal(r.goals[0].target, 15.5); assert.equal(r.goals[0].judged, "2026-11"); assert.match(r.reached[0].text, /Under 16 kWh\/100 km in November \(15\.5\)/);
  assert.equal(raiseGoalList(r.goals, days, now).reached.length, 0, "not twice for the same month");
  // a goal set this month isn't judged on last month
  assert.equal(raiseGoalList([{ type: "cons", target: 16, since: "2026-12" }], days, now).reached.length, 0);
  // missed: judged, stays the same
  r = raiseGoalList([{ type: "cons", target: 15 }], days, now); assert.equal(r.goals[0].target, 15); assert.equal(r.goals[0].judged, "2026-11"); assert.equal(r.reached.length, 0);
});
await t("the Škoda Club: points, badges, challenges, rewards, the daily check-in (beta)", async () => {
  state.checkins = 1; state.checkedToday = false;
  let r = await call("GET", "/api/loyalty", A());
  assert.equal(r.data.points, 92); assert.equal(r.data.streak, 1); assert.equal(r.data.badges.length, 3);
  assert.deepEqual(r.data.challenges[0], { name: "Daily check-in", text: "Check in every day for 10 extra points a week", points: 10, done: false, enrolled: false });
  assert.equal(r.data.rewards[0].name, "Service voucher"); assert.equal(r.data.rewards[0].points, 500);
  r = await call("POST", "/api/loyalty/check-in", A()); assert.equal(r.data.checkedIn, true, JSON.stringify(r)); assert.equal(r.data.streak, 2); assert.equal(r.data.checkedToday, true);
  r = await call("POST", "/api/loyalty/check-in", A()); assert.equal(r.data.checkedIn, "already");
});
await t("storm, far from home, documents", async () => {
  const pr = { tz: "Europe/Athens", home: { lat: 38.0, lon: 23.75 } };
  const run = (prev, now, extra = {}) => detect(prev, now, ["storm", "farHome", "docs"], "Rocky", { at: Date.parse("2026-12-12T10:00:00Z"), prefs: pr, ...extra });
  assert.match(run(null, { storm: { hail: true, when: "Around 16:00", gust: 80 } }).out[0].body, /Around 16:00, gusts up to 80 km\/h/);
  // Nafplio (≈110 km away by air) with 120 km left: warn once
  let r = run(null, { lat: 37.567, lon: 22.806, rangeKm: 120 });
  assert.match(r.out[0].title, /^Charge before home · \d+ km left$/);
  assert.equal(run(r.state, { lat: 37.567, lon: 22.806, rangeKm: 118 }).out.length, 0);
  assert.equal(run(null, { lat: 37.567, lon: 22.806, rangeKm: 260 }).out.length, 0);
  r = run(null, {}, { facts: { docs: [{ name: "Insurance", expires: "2026-12-20" }, { name: "Road tax", expires: "2027-06-01" }] } });
  assert.deepEqual(r.out.map((m) => m.title), ["Insurance expires soon"]);
  // the forecast check
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ hourly: { time: ["2026-12-12T13:00", "2026-12-12T14:00"], weather_code: [3, 96], wind_gusts_10m: [20, 50] } }));
  try { assert.deepEqual(await stormAhead(38, 23.7, "Europe/Athens"), { hail: true, gust: null, when: "Around 14:00" }); } finally { globalThis.fetch = real; }
});
await t("read-only link and calendar feed", async () => {
  const storage = new Map();
  const st = { get: async (k) => storage.get(k), put: async (k, v) => { storage.set(k, v); }, delete: async (k) => { storage.delete(k); },
    list: async ({ prefix }) => new Map([...storage].filter(([k]) => k.startsWith(prefix))) };
  const obj = new Notifier({ storage: st });
  const env = { NOTIFY_DO: { idFromName: (n) => n, get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }) } };
  _resetVapid();
  const mk = await call("POST", "/api/share", { env, key: "KEY1", body: { vin: VIN, name: "Rocky", location: false } });
  const token = mk.data.token; assert.ok(token.length >= 30);
  let r = await call("GET", `/api/share/${token}`, { env });
  assert.equal(r.status, 200); assert.equal(r.data.name, "Rocky"); assert.equal(typeof r.data.socPct, "number");
  assert.ok(!("lat" in r.data) && !JSON.stringify(r.data).includes("KEY1"), "no location when not shared, never the key");
  const leave = new Date(Date.now() - 36e5).toISOString(), arrive = new Date(Date.now() + 2 * 36e5).toISOString();
  assert.equal((await call("POST", `/api/share/${token}/trip`, { env, key: "WRONG", body: { name: "Thessaloniki", leave, arrive } })).status, 404, "only the owner's key");
  assert.equal((await call("POST", `/api/share/${token}/trip`, { env, key: "KEY1", body: { name: "Thessaloniki", leave, arrive, km: 500, dest: { lat: 40.6, lon: 22.9 }, stops: [{ name: "EKO Μαλιακός", lat: 38.9, lon: 22.6, km: 210 }] } })).status, 200);
  r = await call("GET", `/api/share/${token}`, { env });
  assert.equal(r.data.trip.name, "Thessaloniki"); assert.equal(r.data.trip.stops[0].name, "EKO Μαλιακός");
  assert.equal(r.data.trip.dest, null, "no places on a link without the location"); assert.ok(!("lat" in r.data.trip.stops[0]));
  await call("POST", `/api/share/${token}/trip`, { env, key: "KEY1", body: { remove: true } });
  assert.ok(!("trip" in (await call("GET", `/api/share/${token}`, { env })).data));
  await call("POST", `/api/share/${token}/revoke`, { env, key: "KEY1" });
  assert.equal((await call("GET", `/api/share/${token}`, { env })).status, 404);
  const sid = "s".repeat(43);
  assert.deepEqual((await call("GET", `/api/sync/${sid}`, { env })).data, { blob: null, at: null });
  assert.equal((await call("POST", `/api/sync/${sid}`, { env, body: { blob: "iv_x.cipher-1" } })).status, 200);
  assert.equal((await call("GET", `/api/sync/${sid}`, { env })).data.blob, "iv_x.cipher-1");
  assert.equal((await call("POST", `/api/sync/${sid}`, { env, body: { blob: "<script>" } })).status, 400);
  const ct = "c".repeat(32);
  r = await call("POST", `/api/cal/${ct}`, { env, body: { name: "Rocky", events: [{ id: "t1", title: "Nafplio", start: "2026-12-13T07:00:00Z" }, { id: "bad", start: "nope" }] } });
  assert.equal(r.data.count, 1);
  const ics = await (await worker.fetch(new Request(`https://b.example/api/cal/${ct}.ics`), env)).text();
  // only the app's own pages can write; a long line is folded for Outlook and Google
  const anyone = await worker.fetch(new Request(`https://b.example/api/cal/${ct}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: [] }) }), env);
  assert.equal(anyone.status, 403, "a write from elsewhere is refused");
  const { icsFeed } = await import("../src/index.js");
  const long = icsFeed({ name: "R", events: [{ id: "x", title: "Rocky: " + "Ναύπλιο ".repeat(20), start: "2026-12-13T07:00:00Z", note: "a\r\nb" }] });
  assert.ok(long.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75), "every line 75 bytes or less");
  assert.match(long, /DESCRIPTION:a\\nb/, "no raw line breaks from a note");
  assert.match(ics, /BEGIN:VCALENDAR[\s\S]*SUMMARY:Nafplio[\s\S]*END:VCALENDAR/);
});
console.log(`\n${pass} checks passed`);
