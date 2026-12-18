// A fake Škoda (identity.vwgroup.io sign-in + MyŠkoda API) for tests. Replaces global fetch.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const VIN = "TMBJB9NY0RF000001";
export const b64u = (s) => Buffer.from(s).toString("base64url");
export const jwt = (exp) => `${b64u('{"alg":"none"}')}.${b64u(JSON.stringify({ exp, sub: "user-1" }))}.sig`;
export const now = () => Math.floor(Date.now() / 1000);
const STATS = {"applicableFilterOptions": [{"filterType": "VEHICLE", "id": "TMBTEST000000001", "label": "TMBTEST000000001"}], "monthSections": [{"title": "June 2026", "entries": [{"id": "ruqGssoVwARYaaNHPawhrhAPMOKzzbO-YDHBL6ObgKo", "title": "Wed 10/06/2026, 05:14", "primaryValue": "~ 17 kWh", "secondaryValue": "8h 16min", "details": {"sessionId": "a354fad4-d52d-44a6-badd-76ac76c9926a", "chargingPowerType": "AC", "formattedTotalEnergy": "~ 17 kWh", "formattedChargingStartTime": "10/06/2026, 05:14", "formattedChargingEndTime": "10/06/2026, 13:31", "formattedTotalChargingTime": "8h 16min", "formattedActiveChargingTime": "1h 48min", "formattedStartSoc": "56%", "formattedEndSoc": "80%", "isActiveSession": false, "isCurveAvailable": true}}, {"id": "owGdHzSxhxwfPerQIAaDCawlrZwYmktzZ3ndGa3j8h8", "title": "Fri 29/05/2026, 04:57", "primaryValue": "~ 22 kWh", "secondaryValue": "5h 44min", "details": {"sessionId": "e3d6b8a4-a2f7-409d-a972-f1a9457a0b0f", "chargingPowerType": "AC", "formattedTotalEnergy": "~ 22 kWh", "formattedChargingStartTime": "29/05/2026, 04:57", "formattedChargingEndTime": "29/05/2026, 10:42", "formattedTotalChargingTime": "5h 44min", "formattedActiveChargingTime": "2h 2min", "formattedStartSoc": "72%", "formattedEndSoc": "100%", "isActiveSession": false, "isCurveAvailable": true}}]}], "missingElliConsent": false, "csvFile": "IlNlc3Npb24gSUQiLCJTdGFydGVkIG9uIiwiRW5kZWQgb24iDQoiYTM1NGZhZDQtZDUyZC00NGE2LWJhZGQtNzZhYzc2Yzk5MjZhIiwiMjAyNi0wNi0xMFQwNToxNDo1NVoiLCIyMDI2LTA2LTEwVDEzOjMxOjUxWiINCiJlM2Q2YjhhNC1hMmY3LTQwOWQtYTk3Mi1mMWE5NDU3YTBiMGYiLCIyMDI2LTA1LTI5VDA0OjU3OjM1WiIsIjIwMjYtMDUtMjlUMTA6NDI6MDVaIg0K"};
export const state = { refreshCount: 0, lastBody: {}, calls: [] };
let challenge = null;

function idk(hmac, relay, csrf) {
  return `<html><script>\nwindow._IDK = {\n  templateModel: {"hmac":"${hmac}","relayState":"${relay}","emailPasswordForm":{}},\n  csrf_token: '${csrf}',\n  currentLocale: 'en'\n}\n</script></html>`;
}
const redirect = (loc, cookie) => new Response(null, { status: 302, headers: { location: loc, ...(cookie ? { "set-cookie": cookie } : {}) } });
const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers || {});
  const body = init.body ? String(init.body) : "";
  state.calls.push(`${method} ${url.host}${url.pathname}`);
  const cookie = headers.get("cookie") || "";
  // Škoda's charging service: its real sample answer (from skodaconnect/myskoda's tests)
  if (url.host === "prod.emea.mobile.charging.cariad.digital") {
    state.lastStats = JSON.parse(body || "{}");
    if (state.statsFail) return new Response("nope", { status: state.statsFail });
    return ok(state.statsConsent ? { monthSections: [], missingElliConsent: true } : STATS);
  }
  if (url.host === "identity.vwgroup.io") {
    const p = url.pathname;
    if (p === "/oidc/v1/authorize") {
      challenge = url.searchParams.get("code_challenge");
      assert.equal(url.searchParams.get("code_challenge_method"), "s256");
      return redirect("/signin-service/v1/CID/login/identifier?relayState=R0", "SESSION=s1; Path=/; Secure; HttpOnly");
    }
    if (p.endsWith("/login/identifier") && method === "GET") { assert.match(cookie, /SESSION=s1/); return new Response(idk("H1", "R1", "C1")); }
    if (p.endsWith("/login/identifier") && method === "POST") {
      const f = new URLSearchParams(body);
      assert.equal(f.get("_csrf"), "C1"); assert.equal(f.get("hmac"), "H1"); assert.equal(f.get("relayState"), "R1");
      assert.match(cookie, /SESSION=s1/);
      return redirect("https://identity.vwgroup.io/signin-service/v1/CID/login/authenticate?relayState=R1&email=x", "STEP=2; Path=/");
    }
    if (p.endsWith("/login/authenticate") && method === "GET") { assert.match(cookie, /STEP=2/); return new Response(idk("H2", "R2", "C2")); }
    if (p.endsWith("/login/authenticate") && method === "POST") {
      const f = new URLSearchParams(body);
      assert.equal(f.get("_csrf"), "C2"); assert.equal(f.get("hmac"), "H2");
      if (f.get("password") === "terms") return redirect("https://identity.vwgroup.io/signin-service/v1/CID/terms-and-conditions?x=1");
      if (f.get("password") !== "pw") return redirect("https://identity.vwgroup.io/signin-service/v1/CID/login/authenticate?relayState=R2&error=login.errors.password_invalid");
      return redirect("https://identity.vwgroup.io/oidc/v1/oauth/sso?clientId=CID", "SSO=1; Domain=.vwgroup.io; Path=/");
    }
    if (p === "/oidc/v1/oauth/sso") { assert.match(cookie, /SSO=1/); return redirect("/oidc/v1/oauth/client/callback?x=1"); }
    if (p === "/oidc/v1/oauth/client/callback") return redirect("myskoda://redirect/login/?code=CODE123&state=s");
  }

  if (url.host === "public.api.connect.skoda-auto.cz") {
    state.pubCalls = (state.pubCalls || 0) + 1;
    const key = headers.get("x-api-key");
    const prob = (status, type, extra = {}) => new Response(JSON.stringify({ type: "https://public.api.connect.skoda-auto.cz/problems/" + type, title: type, status }),
      { status, headers: { "content-type": "application/problem+json", ...extra } });
    if (key === "EXPIRED") return prob(401, "api-key-expired");
    if (key !== "KEY1") return prob(403, "api-key-not-authorized");
    if (state.pubLimited) return prob(429, "rate-limit-exceeded", { "Retry-After": "600" });
    const rl = { "RateLimit-Limit": "20", "RateLimit-Remaining": String(20 - state.pubCalls), "RateLimit-Reset": "1800", "X-API-Key-Expires-At": "2027-03-01T00:00:00Z" };
    const m = url.pathname.match(/^\/api\/v1\/vehicles\/([^/]+)(\/.*)?$/);
    if (!m || m[1] !== VIN) return prob(404, "not-found");
    if (method !== "GET") { state.pubLast = { path: (m[2] || ""), method, body: body ? JSON.parse(body) : null }; return new Response(null, { status: 202, headers: rl }); }
    assert.match(url.searchParams.get("include") || "", /charging/);
    const t = "2026-12-10T09:58:00Z";
    return new Response(JSON.stringify({
      vehicle: {
        vin: VIN, name: "My Elroq", licensePlate: "IKX-1234", renderUrl: "https://x/pub.png",
        status: { overall: { doorsLocked: "YES", locked: "YES", doors: "CLOSED", windows: "CLOSED", lights: "OFF", reliableLockStatus: "LOCKED" },
          detail: { sunroof: "UNSUPPORTED", trunk: "CLOSED", bonnet: "CLOSED" }, carCapturedTimestamp: t },
        fuelStatus: { carType: "ELECTRIC", totalRangeInKm: 310, primaryEngineRange: { engineType: "ELECTRIC", currentSoCInPercent: 67, remainingRangeInKm: 310 }, carCapturedTimestamp: t },
        odometer: { mileageInKm: 1512, carCapturedTimestamp: t },
        parkingPosition: { state: "PARKED", gpsCoordinates: { latitude: 37.975, longitude: 23.735 }, formattedAddress: "Syntagma, Athens" },
        airConditioning: { state: "OFF", targetTemperature: { value: 70, unit: "FAHRENHEIT" }, airConditioningWithoutExternalPower: true, airConditioningAtUnlock: false,
          windowHeating: { enabled: false, front: "OFF", rear: "OFF" }, carCapturedTimestamp: t },
        auxiliaryHeating: { state: "UNSUPPORTED" },
        activeVentilation: { state: "OFF", durationInSeconds: 600, carCapturedTimestamp: t },
        charging: { isVehicleInSavedLocation: true, carCapturedTimestamp: t,
          status: { chargePowerInKw: 11, chargingRateInKilometersPerHour: 58, fullyChargedAt: "2026-12-10T11:15:00Z", remainingTimeToFullyChargedInMinutes: 75, state: "CHARGING", chargeType: "AC", plugConnectionState: "CONNECTED", plugLockState: "LOCKED",
            battery: { remainingCruisingRangeInMeters: 310000, stateOfChargeInPercent: 67 } },
          settings: { targetStateOfChargeInPercent: 80, chargingCareMode: "ACTIVATED", autoUnlockPlugWhenCharged: "OFF", maxChargeCurrentAc: "MAXIMUM", maxChargeCurrentAcAmpere: 32,
            batteryCareModeTargetValueInPercent: 80, preferredChargeMode: "MANUAL", availableChargeModes: ["MANUAL", "PREFERRED_CHARGING_TIMES"] } },
        chargingProfiles: { carCapturedTimestamp: t, currentVehiclePositionProfile: { id: 1, name: "Home", nextChargingTime: "22:00" },
          profiles: [{ id: 1, name: "Home", settings: { maxChargingCurrent: "MAXIMUM", targetStateOfChargeInPercent: 80, autoUnlockPlugWhenCharged: "OFF",
            minBatteryStateOfCharge: { enabled: true, minimumBatteryStateOfChargeInPercent: 20 } },
            preferredChargingTimes: [{ id: 1, enabled: true, startTime: "22:00", endTime: "06:00" }],
            timers: [{ id: 1, enabled: true, time: "07:30", type: "RECURRING", recurringOn: ["MONDAY", "FRIDAY"] }] }] },
        operations: [{ name: "startCharging", requiresSpin: false, vehicleDependentParameters: [] }, { name: "startAirConditioning", requiresSpin: false, vehicleDependentParameters: [{ name: "targetTemperature" }] },
          { name: "updateChargingProfile", requiresSpin: false, vehicleDependentParameters: [] },
          { name: "setChargingCurrent", requiresSpin: false, vehicleDependentParameters: [{ name: "maxChargingCurrentAmpere" }] }, { name: "setChargeMode", requiresSpin: false, vehicleDependentParameters: [] }],
      },
      errors: [{ type: "AUXILIARY_HEATING_UNSUPPORTED", description: "Not supported" }],
    }), { status: 200, headers: { "content-type": "application/json", ...rl } });
  }
  if (url.host === "mysmob.api.connect.skoda-auto.cz") {
    const p = url.pathname.replace(/^\/api/, "");
    if (p === "/v1/authentication/exchange-authorization-code") {
      const b = JSON.parse(body);
      assert.equal(b.code, "CODE123"); assert.equal(b.redirectUri, "myskoda://redirect/login/");
      assert.equal(createHash("sha256").update(b.verifier).digest("base64url"), challenge, "PKCE verifier matches challenge");
      return ok({ accessToken: jwt(now() + 3600), refreshToken: jwt(now() + 86400 * 30) + "R1", idToken: "x" });
    }
    if (p === "/v1/authentication/refresh-token") {
      state.refreshCount++;
      return ok({ accessToken: jwt(now() + 3600) + "new", refreshToken: jwt(now() + 86400 * 30) + "R2", idToken: "x" });
    }
    const auth = headers.get("authorization") || "";
    if (auth.includes("REVOKED")) return new Response("", { status: 401 });
    assert.match(auth, /^Bearer ey/);
    // favourite places: reading is as Škoda documents it; adding accepts one form only (state.fav.form)
    const fm = p.match(/^\/(v\d)\/maps\/places\/favourites$/);
    if (fm && state.fav) {
      const F = state.fav;
      if (!F.versions.includes(fm[1])) return new Response("", { status: 404 });
      if (method === "GET") return ok({ places: F.places, errors: [] });
      if (method === "POST") { const b = JSON.parse(body); (F.calls ||= []).push(b);
        if (F.status) return new Response("", { status: F.status });
        const d = F.form === "wrapped" ? b.placeDetail : F.form === "place" ? b.place?.placeDetail : F.form === "flat" ? b.gpsCoordinates && b : null;
        if (!d) return new Response(JSON.stringify({ message: "Validation failed" }), { status: 400 });
        F.places.push({ type: "LOCATION", id: "id" + F.places.length + "abcdef", placeDetail: d }); return new Response("", { status: 201 }); }
    }
    // the route to the car: a stand-in that accepts one form only (state.route.accept), to test the guessing
    const rm = p.match(/^\/(v\d)\/maps\/[^/]+\/route$/);
    if (rm && method === "PUT" && state.route) {
      const b = JSON.parse(body), R = state.route; (R.calls ||= []).push({ v: rm[1], body: b });
      if (R.status) return new Response(JSON.stringify({ message: R.message || "no" }), { status: R.status });
      if (!R.versions.includes(rm[1])) return new Response("", { status: 404 });
      const list = b[R.key];
      if (!Array.isArray(list)) return new Response(JSON.stringify({ message: `Validation failed: ${R.key} must not be null` }), { status: 400 });
      const okShape = R.form === "dto" ? list[0].id && list[0].type && list[0].coordinates : R.form === "wrapped" ? list[0].placeDetail : list[0].gpsCoordinates;
      if (!okShape) return R.form === "dto" ? new Response("", { status: 500 }) : new Response(JSON.stringify({ errors: [{ field: `${R.key}[0].${R.form === "wrapped" ? "placeDetail" : "gpsCoordinates"}`, message: "must not be null" }] }), { status: 400 });
      R.got = b; return new Response("", { status: 202 });
    }
    // one destination, as the app sends it: state.dest.form says which body it takes
    if (p === "/v3/maps/navigation/destination" && method === "POST" && state.dest) {
      const b = JSON.parse(body), D = state.dest; (D.calls ||= []).push(b);
      if (D.status) return new Response(JSON.stringify({ message: "no" }), { status: D.status });
      const okShape = D.form === "dto" ? b.id && b.type === "LOCATION" && b.vin && b.coordinates?.latitude != null : D.form === "flat" && b.latitude != null && !b.coordinates;
      if (!okShape) return new Response(JSON.stringify({ message: "Validation failed" }), { status: 400 });
      D.got = b; return new Response("", { status: 202 });
    }
    // the Škoda Club
    if (p === "/v1/users") return ok({ id: "u1aaaa", firstName: "Dionysios", lastName: "Theofilopoulos" });
    if (p === "/v2/loyalty-program/members/u1aaaa") return ok({ pointBalance: 92, dailyCheckInChallenge: { streakLength: state.checkins ?? 1, checkedInToday: !!state.checkedToday } });
    if (p === "/v2/loyalty-program/members/u1aaaa/badges") return ok({ categoryBadges: [{ name: "Driving", badges: [{ name: "Check-in Champion", collected: false }, { name: "Double Pack", collected: false }, { name: "Connect and explore", collected: true }] }] });
    if (p === "/v2/loyalty-program/members/u1aaaa/challenges") return ok({ challenges: [{ name: "Daily check-in", description: "Check in every day for 10 extra points a week", points: 10 }] });
    if (p === "/v2/loyalty-program/members/u1aaaa/rewards") return ok({ rewards: [{ title: "Service voucher", description: "€20 off your next service", price: 500 }] });
    if (p === "/v2/loyalty-program/members/u1aaaa/daily-check-in" && method === "POST") { if (state.checkedToday) return new Response("", { status: 409 }); state.checkedToday = true; state.checkins = (state.checkins ?? 1) + 1; return new Response(null, { status: 204 }); }
    if (method !== "GET" && state.gone?.includes(p)) return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 }); // a route Škoda has retired
    if (method !== "GET") { state.lastBody[p] = body ? JSON.parse(body) : null; return new Response("", { status: 202 }); }
    const ts = "2026-12-10T10:00:00Z";
    const routes = {
      "/v2/garage": { vehicles: [{ vin: VIN, name: "Elroq", title: "Škoda Elroq" }] },
      [`/v2/garage/vehicles/${VIN}`]: { vin: VIN, name: "My Elroq", licensePlate: "ΙΚΧ-1234", softwareVersion: "4.1",
        specification: { title: "Škoda Elroq 85", model: "Elroq", modelYear: "2025", engine: { type: "iV" } },
        renders: [{ url: "https://x/front.png", viewPoint: "EXTERIOR_FRONT" }, { url: "https://x/side.png", viewPoint: "EXTERIOR_SIDE" }],
        capabilities: { capabilities: ["CHARGING", "CHARGING_MEB", "AIR_CONDITIONING", "PARKING_POSITION", "DEPARTURE_TIMERS", "CHARGING_PROFILES", "ACCESS"].map((id) => ({ id })) } },
      [`/v2/vehicle-status/${VIN}`]: { carCapturedTimestamp: ts, overall: { doors: "CLOSED", doorsLocked: "YES", locked: "YES", windows: "CLOSED", lights: "OFF", reliableLockStatus: "LOCKED" }, detail: { bonnet: "CLOSED", trunk: "CLOSED", sunroof: "UNSUPPORTED" } },
      [`/v2/vehicle-status/${VIN}/driving-range`]: { carCapturedTimestamp: ts, carType: "electric", totalRangeInKm: 300, primaryEngineRange: { engineType: "electric", currentSoCInPercent: 66, remainingRangeInKm: 300 } },
      [`/v1/vehicle-health-report/warning-lights/${VIN}`]: { mileageInKm: 1500, warningLights: [{ category: "ENGINE", defects: [] }] },
      [`/v3/vehicle-maintenance/vehicles/${VIN}`]: { maintenanceReport: { mileageInKm: 1500, inspectionDueInDays: 700, inspectionDueInKm: 28500 } },
      [`/v1/charging/${VIN}`]: { carCapturedTimestamp: ts, isVehicleInSavedLocation: true, errors: [], status: { state: "CHARGING", chargePowerInKw: 10.5, chargeType: "AC", remainingTimeToFullyChargedInMinutes: 90, battery: { stateOfChargeInPercent: 66, remainingCruisingRangeInMeters: 300400 } }, settings: { targetStateOfChargeInPercent: 80, maxChargeCurrentAc: "MAXIMUM", chargingCareMode: "ACTIVATED", autoUnlockPlugWhenCharged: "OFF" } },
      [`/v2/air-conditioning/${VIN}`]: { carCapturedTimestamp: ts, state: "OFF", targetTemperature: { temperatureValue: 21, unitInCar: "CELSIUS" }, outsideTemperature: { temperatureValue: 9 }, windowHeatingState: { front: "OFF", rear: "OFF" }, chargerConnectionState: "CONNECTED", campingMode: { enabled: false }, timers: [{ id: 1, enabled: false, time: "07:00", type: "RECURRING", selectedDays: ["MONDAY"] }], errors: [] },
      [`/v2/vehicle-status/${VIN}/driving-score`]: { lastCalculationDate: "2026-12-10", weeklyScore: { main: 82, braking: 90, inFlow: 75, acceleration: 70, energyLevel: 88 }, monthlyScore: { main: 79 }, maxScore: 100 },
      [`/v1/vehicle-information/${VIN}/software-version/update-status`]: { status: "UPDATE_AVAILABLE", currentSoftwareVersion: "5.4.4", releaseNotesUrl: "https://content.vw.io/notes" },
      [`/v3/maps/positions/vehicles/${VIN}/parking`]: { carCapturedTimestamp: ts, parkingPosition: { gpsCoordinates: { latitude: 37.98, longitude: 23.72 }, formattedAddress: "Syntagma, Athens" } },
      [`/v2/connection-status/${VIN}/readiness`]: { unreachable: false, inMotion: false, batteryProtectionLimitOn: false, ignitionOn: false },
      [`/v1/maps/positions`]: { positions: [{ type: "VEHICLE", gpsCoordinates: { latitude: 37.98, longitude: 23.72 } }], errors: [] },
      [`/v1/trip-statistics/${VIN}`]: { vehicleType: "ELECTRIC", overallMileageInKm: 0, overallTravelTimeInMin: 103, overallAverageElectricConsumption: 15.1, detailedStatistics: [{ date: "2026-12-09", mileageInKm: 40, travelTimeInMin: 50, tripIds: [1, 2] }] },
      [`/v1/trip-statistics/${VIN}/single-trips`]: { dailyTrips: [
        { date: "2026-12-08", overallMileage: null, trips: [{ startTimeUTC: "2026-12-08T07:10:00Z", startMileageInKm: 60, endMileageInKm: 95, mileageInKm: 0, travelTimeInMin: 48, startLocationName: "Galatsi", endLocationName: "Marousi", averageElectricConsumption: 16.2, startBatteryStateOfChargeInPercent: 100, endBatteryStateOfChargeInPercent: 92 }] },
        { date: "2026-12-09", overallMileage: 0, trips: [{ startTimeUTC: "2026-12-09T17:00:00Z", startMileageInKm: 95, endMileageInKm: 120, mileageInKm: null, travelTimeInMin: 55 }] }] },
      [`/v1/charging/${VIN}/history`]: { periods: [{ totalChargedInKWh: 50, sessions: [{ startAt: "2026-11-20T20:00:00Z", chargedInKWh: 30.5, durationInMinutes: 200, currentType: "AC" }, { startAt: "2026-12-02T12:00:00Z", chargedInKWh: 40, durationInMinutes: 30, currentType: "DC" }] }] },
      [`/v1/vehicle-automatization/${VIN}/departure/timers`]: { firstOccurringTimerId: 1, minimumBatteryStateOfChargeInPercent: 20, targetTemperature: { celsius: 21 },
        timers: [{ id: 1, enabled: true, time: "07:30", type: "RECURRING", recurringOn: ["MONDAY"], charging: true, climatisation: true, targetBatteryStateOfChargeInPercent: 80, preferredChargingTimes: [] }, { id: 2, enabled: false, time: "09:00", type: "ONE_OFF", oneOffDay: "SATURDAY" }] },
      [`/v1/charging/${VIN}/profiles`]: { currentVehiclePositionProfile: { id: 1, name: "Home", nextChargingTime: "23:00:00" },
        chargingProfiles: [{ id: 1, name: "Home", location: { latitude: 1, longitude: 2 }, timers: [], settings: { maxChargingCurrent: "MAXIMUM", targetStateOfChargeInPercent: 80, autoUnlockPlugWhenCharged: "OFF", minBatteryStateOfCharge: { minimumBatteryStateOfChargeInPercent: 20 } },
          preferredChargingTimes: [{ id: 1, enabled: true, startTime: "23:00", endTime: "07:00" }, { id: 2, enabled: false, startTime: "13:00", endTime: "15:00" }] }] },
    };
    // Škoda having a bad night: "range" fails only with a date range, "all" fails every time
    if (state.historyFail && p === `/v1/charging/${VIN}/history` && (state.historyFail === "all" || String(url).includes("from=")))
      return new Response("upstream error", { status: 500 });
    if (p === `/v2/garage/vehicles/${VIN}/users/guests`) return ok({ users: [{ id: "g1aaaaaa-64c0-43d8-9dbd-f82c11ac8df8", firstName: "Joe", lastName: "Guest", nickname: "JG", email: "joe@example.com", profilePictureUrl: "https://x/y", knownToVehicle: true, hasConsent: true }] });
    if (p === `/v2/garage/vehicles/${VIN}/users/primary`) return ok({ id: "p1aaaaaa-64c0-43d8-9dbd-f82c11ac8df8", firstName: "Dio", lastName: "T", email: "d@example.com", knownToVehicle: true, hasConsent: true });
    if (p === "/v2/manuals/url") return url.searchParams.get("vin") === VIN ? ok({ url: "https://manual.skoda-auto.com/elroq" }) : new Response("", { status: 400 });
    if (routes[p]) return ok(routes[p]);
    return new Response("not found " + p, { status: 404 });
  }
  throw new Error("unexpected fetch " + url);
};

