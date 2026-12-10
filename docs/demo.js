/* Demo data source: behaves like the bridge so the app can be tried without a car. */
(function () {
  const VIN = "TMBDEMO0000000001";
  const now = () => new Date().toISOString();
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const state = {
    locked: true, ac: "OFF", target: 21, front: "OFF", rear: "OFF",
    charging: "CHARGING", soc: 64, limit: 80, care: "ACTIVATED", reduced: false, plugUnlock: "PERMANENT",
  };
  const caps = ["ACCESS", "AIR_CONDITIONING", "CHARGING", "CHARGING_MEB", "PARKING_POSITION", "TRIP_STATISTICS",
    "ROUTE_IMPORT", "HONK_AND_FLASH", "STATE", "VEHICLE_HEALTH_INSPECTION", "OUTSIDE_TEMPERATURE", "BATTERY_CHARGING_CARE"];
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
        windowHeatingFront: state.front, windowHeatingRear: state.rear, seatLeft: false, seatRight: false,
        acAtUnlock: false, withoutExternalPower: true, readyAt: state.ac !== "OFF" ? new Date(Date.now() + 9 * 60000).toISOString() : null,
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
    honk_flash: () => {}, flash: () => {}, wakeup: () => {}, ventilation_start: () => {}, ventilation_stop: () => {},
  };

  setInterval(() => { if (state.charging === "CHARGING" && state.soc < state.limit) state.soc += 0.05; }, 1000);

  window.DemoApi = {
    async ping() { return { ok: true, version: "demo", connected: true }; },
    async vehicles() { await wait(250); return [vehicle]; },
    async overview() { await wait(350); return overview(); },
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
