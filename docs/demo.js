/* Demo data source: behaves like the bridge so the app can be tried without a car. */
(function () {
  const VIN = "TMBDEMO0000000001";
  const now = () => new Date().toISOString();
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const state = {
    locked: true, ac: "OFF", target: 21, front: "OFF", rear: "OFF",
    charging: "CHARGING", soc: 64, limit: 80, care: "ACTIVATED", reduced: false, plugUnlock: "PERMANENT", camping: false, seatL: false, seatR: false, unlockAc: false, battAc: true, minSoc: 20,
    timers: [
      { id: 1, enabled: true, time: "07:30", type: "RECURRING", days: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"], oneOffDay: null, charging: true, climatisation: true, targetSoc: 80, chargingTimes: [] },
      { id: 2, enabled: false, time: "09:00", type: "ONE_OFF", days: [], oneOffDay: "SATURDAY", charging: false, climatisation: true, targetSoc: null, chargingTimes: [] },
      { id: 3, enabled: false, time: "06:15", type: "RECURRING", days: ["SUNDAY"], oneOffDay: null, charging: true, climatisation: false, targetSoc: 100, chargingTimes: [] },
    ],
    profiles: [
      { id: 1, name: "Home", lat: 37.9445, lon: 23.6475, targetSoc: 80, minSoc: 20, maxCurrent: "MAXIMUM", autoUnlock: "OFF",
        times: [{ id: 1, enabled: true, start: "23:00", end: "07:00" }, { id: 2, enabled: false, start: "13:00", end: "15:00" }] },
      { id: 2, name: "Office", lat: 38.05, lon: 23.80, targetSoc: 70, minSoc: 0, maxCurrent: "REDUCED", autoUnlock: "PERMANENT", times: [] },
    ],
  };
  const caps = ["ACCESS", "AIR_CONDITIONING", "CHARGING", "CHARGING_MEB", "PARKING_POSITION", "TRIP_STATISTICS",
    "ROUTE_IMPORT", "DEPARTURE_TIMERS", "CHARGING_PROFILES", "CAMPING_MODE", "HONK_AND_FLASH", "STATE", "VEHICLE_HEALTH_INSPECTION", "OUTSIDE_TEMPERATURE", "BATTERY_CHARGING_CARE"];
  const vehicle = { vin: VIN, name: "Demo Elroq", title: "Škoda Elroq 85", model: "Elroq", modelYear: "2025",
    engine: "BEV", plate: "DEMO 2026", software: "3.7", render: null, capabilities: caps, workshopMode: false };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function overview() {
    const soc = Math.round(state.soc);
    const rangeKm = Math.round(soc * 5.1);
    return {
      vehicle,
      fetched: now(),
      errors: {},
      status: { updated: ago(3), locked: state.locked, lockDetail: state.locked ? "YES" : "NO", doors: "CLOSED",
        windows: "CLOSED", lights: "OFF", trunk: "CLOSED", bonnet: "CLOSED", sunroof: "UNSUPPORTED" },
      range: { updated: ago(3), carType: "electric", totalKm: rangeKm,
        primary: { type: "electric", fuelPct: null, socPct: soc, km: rangeKm }, secondary: null, adBlueKm: null },
      charging: { updated: ago(2), state: state.charging, socPct: soc, rangeKm, powerKw: state.charging === "CHARGING" ? 11 : 0,
        rateKmh: state.charging === "CHARGING" ? 62 : null, type: "AC",
        minutesToFull: state.charging === "CHARGING" ? Math.max(0, Math.round((state.limit - soc) * 4.6)) : null,
        targetPct: state.limit, maxCurrent: state.reduced ? "REDUCED" : "MAXIMUM", batteryCare: state.care,
        autoUnlockPlug: state.plugUnlock, mode: "MANUAL", atSavedLocation: true },
      climate: { updated: ago(4), state: state.ac, targetC: state.target, outsideC: 9.5,
        windowHeatingFront: state.front, windowHeatingRear: state.rear, seatLeft: state.seatL, seatRight: state.seatR,
        acAtUnlock: state.unlockAc, withoutExternalPower: state.battAc, camping: state.camping, campingEndsAt: state.camping ? new Date(Date.now() + 8 * 3600000).toISOString() : null, readyAt: state.ac !== "OFF" ? new Date(Date.now() + 9 * 60000).toISOString() : null,
        plug: "CONNECTED", timers: [{ id: 1, enabled: true, time: "07:20", type: "RECURRING", days: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] }] },
      position: { updated: ago(25), lat: 37.9445, lon: 23.6475, address: "Akti Miaouli 47, 185 36 Piraeus" },
      maintenance: { updated: ago(60 * 20), mileageKm: 18342, inspectionDays: 214, inspectionKm: 11658, oilDays: null, oilKm: null,
        partner: { name: "Demo Service Partner", street: "Leof. Kifisias", house: "100", zip: "151 25", city: "Marousi",
          phone: "+30 210 000 0000", email: null, url: null, lat: 38.05, lon: 23.80 } },
      health: { updated: ago(60), mileageKm: 18342, warnings: [] },
    };
  }

  function trips(period, offset) {
    const n = period === "month" ? 30 : 7;
    const end = new Date(); end.setDate(end.getDate() - offset * n);
    const days = [];
    let seed = 7 + offset * 13 + (period === "month" ? 5 : 0);
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(end); d.setDate(end.getDate() - i);
      const km = rnd() < 0.18 ? 0 : Math.round(8 + rnd() * 70);
      days.push({ date: d.toISOString().slice(0, 10), km, minutes: Math.round(km * 1.6), speed: km ? Math.round(32 + rnd() * 30) : null,
        fuel: null, electric: km ? +(14 + rnd() * 5).toFixed(1) : null, trips: km ? 1 + Math.floor(rnd() * 4) : 0 });
    }
    const totalKm = days.reduce((a, d) => a + d.km, 0);
    const driven = days.filter((d) => d.km);
    return { updated: now(), vehicleType: "ELECTRIC", totalKm, totalMinutes: days.reduce((a, d) => a + d.minutes, 0),
      avgSpeed: driven.length ? Math.round(driven.reduce((a, d) => a + d.speed, 0) / driven.length) : null, avgFuel: null,
      avgElectric: driven.length ? +(driven.reduce((a, d) => a + d.electric, 0) / driven.length).toFixed(1) : null,
      cost: +(totalKm * 0.042).toFixed(2), currency: "EUR", days };
  }

  function history(months) {
    const sessions = [];
    let seed = 42;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const start = Date.now() - months * 30.4 * 86400000;
    for (let t = Date.now() - 86400000 * 1.3; t > start; t -= 86400000 * (1.2 + rnd() * 3)) {
      const dc = rnd() < 0.18;
      const kwh = +(dc ? 25 + rnd() * 40 : 8 + rnd() * 30).toFixed(1);
      const d = new Date(t); d.setHours(dc ? 10 + Math.floor(rnd() * 8) : 22 + Math.floor(rnd() * 2), Math.floor(rnd() * 60));
      sessions.push({ start: d.toISOString(), kwh, minutes: Math.round(dc ? kwh * 1.1 : kwh * 6.5), type: dc ? "DC" : "AC" });
    }
    const months_ = {};
    for (const x of sessions) {
      const k = x.start.slice(0, 7);
      const m = (months_[k] ||= { month: k, kwh: 0, sessions: 0, ac: 0, dc: 0 });
      m.kwh += x.kwh; m.sessions++; m[x.type === "DC" ? "dc" : "ac"] += x.kwh;
    }
    const ms = Object.values(months_).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ ...m, kwh: +m.kwh.toFixed(1), ac: +m.ac.toFixed(1), dc: +m.dc.toFixed(1) }));
    return { sessions, months: ms };
  }

  function plans() {
    const first = state.timers.find((t) => t.enabled);
    return {
      errors: {},
      departure: { updated: ago(10), firstTimerId: first ? first.id : null, minSoc: state.minSoc, targetC: state.target, timers: JSON.parse(JSON.stringify(state.timers)) },
      profiles: { updated: ago(10), currentId: 1, nextChargingTime: "23:00", profiles: JSON.parse(JSON.stringify(state.profiles)) },
    };
  }

  const handlers = {
    lock: () => (state.locked = true), unlock: () => (state.locked = false),
    ac_start: (b) => { state.ac = b.temperature > 15 ? "HEATING" : "COOLING"; state.target = b.temperature; },
    ac_stop: () => (state.ac = "OFF"), target_temperature: (b) => (state.target = b.temperature),
    window_heating_start: () => { state.front = "ON"; state.rear = "ON"; },
    window_heating_stop: () => { state.front = "OFF"; state.rear = "OFF"; },
    charge_start: () => (state.charging = "CHARGING"), charge_stop: () => (state.charging = "READY_FOR_CHARGING"),
    charge_limit: (b) => (state.limit = b.limit), battery_care: (b) => (state.care = b.enabled ? "ACTIVATED" : "DEACTIVATED"),
    reduced_current: (b) => (state.reduced = !!b.enabled),
    auto_unlock_plug: (b) => (state.plugUnlock = b.enabled ? "PERMANENT" : "OFF"),
    seat_heating: (b) => { state.seatL = !!b.left; state.seatR = !!b.right; },
    ac_at_unlock: (b) => (state.unlockAc = !!b.enabled), ac_without_external_power: (b) => (state.battAc = !!b.enabled),
    departure_min_soc: (b) => (state.minSoc = b.minSoc),
    camping_start: () => (state.camping = true), camping_stop: () => (state.camping = false),
    departure_timer: (b) => {
      const t = state.timers.find((x) => x.id === b.id); if (!t) throw new Error("unknown departure timer");
      ["enabled", "time", "type", "charging", "climatisation", "targetSoc", "oneOffDay"].forEach((k) => { if (k in b) t[k] = b[k]; });
      if (b.days) t.days = b.days;
    },
    charging_profile: (b) => {
      const p = state.profiles.find((x) => x.id === b.id); if (!p) throw new Error("unknown charging location");
      ["targetSoc", "minSoc", "maxCurrent", "autoUnlock"].forEach((k) => { if (k in b) p[k] = b[k]; });
      if (b.times) p.times = b.times;
    },
    honk_flash: () => {}, flash: () => {}, wakeup: () => {}, ventilation_start: () => {}, ventilation_stop: () => {},
  };

  setInterval(() => { if (state.charging === "CHARGING" && state.soc < state.limit) state.soc += 0.05; }, 1000);

  window.DemoApi = {
    async ping() { return { ok: true, version: "demo", connected: true }; },
    async vehicles() { await wait(250); return [vehicle]; },
    async overview() { await wait(350); return overview(); },
    async history(_vin, months) { await wait(400); return history(months); },
    async plans() { await wait(300); return plans(); },
    async trips(_vin, period, offset) { await wait(300); return trips(period, offset); },
    async action(_vin, name, body) {
      await wait(700);
      if ((name === "lock" || name === "unlock") && !/^\d{4}$/.test(body.spin || "")) throw new Error("A 4-digit S-PIN is required");
      if (!handlers[name]) throw new Error("Not supported in demo");
      handlers[name](body || {});
      return { ok: true };
    },
  };
})();
