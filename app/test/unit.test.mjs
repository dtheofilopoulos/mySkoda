// The app's own arithmetic, checked on every push: charging stops, charging times, tolls, hills and speed, goals,
// holidays. Pure functions only (no browser): run with `npm test` in app/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planChain, planCharges, chargeMins } from "../src/lib/roadside.js";
import { priceOn, boothsOnRoute, adoptNeighbours, NEXT_FROM } from "../src/lib/tollPrices.js";
import { routeEnergy, hillEnergy, speedShape } from "../src/lib/routeEnergy.js";
import { raiseGoalList, nextGoal } from "../src/lib/goals.js";
import { orthodoxEaster } from "../src/lib/traffic.js";

// a repeatable random series, so a failure can be replayed
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const kmOn = (from, to, cap, cons) => Math.max(0, ((from - to) / 100) * cap * 100 / cons);

test("charging stops: never below your minimum at a stop or your spare at the end", () => {
  const r = rng(11), R = (a, b) => a + r() * (b - a);
  let planned = 0;
  for (let t = 0; t < 4000; t++) {
    const lineKm = Math.round(R(30, 2500)), cap = [52, 59, 77][t % 3], cons = R(13, 26), start = Math.round(R(25, 100));
    const stopMin = Math.round(R(10, 30)), reserve = Math.round(R(5, 25)), chargeTo = [80, 90, 100][t % 3];
    const cands = []; for (let k = R(5, 50); k < lineKm; k += R(10, 70)) cands.push({ id: "c" + cands.length, routeKm: k, maxKw: [50, 150, 300][Math.floor(R(0, 3))], sea: r() < 0.3, mine: r() < 0.3 });
    if ((lineKm * cons) / cap <= start - reserve) continue;
    const ch = planChain(cands, lineKm, kmOn(start, stopMin, cap, cons), kmOn(chargeTo, stopMin, cap, cons), [], { first: kmOn(start, reserve, cap, cons), leg: kmOn(chargeTo, reserve, cap, cons) });
    if (ch.gap) continue; // no charger in reach: the app says so instead of planning
    planned++;
    const p = planCharges(ch.legs, { lineKm, startPct: start, cap, cons, stopMin, reserve, chargeTo });
    let at = start, pos = 0;
    for (const [i, l] of p.legs.entries()) {
      const arrive = at - ((l.stop.routeKm - pos) * cons) / cap;
      assert.ok(arrive >= stopMin - 0.6, `trip ${t}: stop ${i} arrives with ${arrive.toFixed(1)} %, under ${stopMin} %`);
      assert.ok(l.target >= chargeTo && l.target <= 100, `trip ${t}: charges to ${l.target} %`);
      if (i) assert.ok(l.stop.routeKm > p.legs[i - 1].stop.routeKm, `trip ${t}: stops out of order`);
      at = l.target; pos = l.stop.routeKm;
    }
    const end = at - ((lineKm - pos) * cons) / cap;
    assert.ok(end >= reserve - 0.6, `trip ${t}: arrives with ${end.toFixed(1)} %, under the ${reserve} % spare`);
  }
  assert.ok(planned > 2000, "enough trips needed stops to mean something: " + planned);
});

test("charging stops: no charger in reach is a gap, not a plan", () => {
  const ch = planChain([{ id: "a", routeKm: 400, maxKw: 150 }], 600, 150, 300, [], { first: 150, leg: 300 });
  assert.ok(ch.gap, "a gap from the start");
  assert.equal(ch.legs.length, 0);
});

test("charging times: realistic and growing with the target", () => {
  const m = chargeMins(10, 80, 77, 150);
  assert.ok(m > 25 && m < 45, "10→80 % at a 150 kW charger: " + m.toFixed(1) + " min");
  assert.ok(chargeMins(10, 100, 77, 150) > m + 10, "the last 20 % is slow");
  assert.ok(chargeMins(10, 80, 77, 50) > m, "a 50 kW charger is slower");
  assert.equal(chargeMins(50, 50), 0); assert.equal(chargeMins(60, 50), 0);
  for (let a = 0; a < 100; a += 5) for (let b = a; b < 100; b += 5) assert.ok(chargeMins(a, b) <= chargeMins(a, b + 5) + 1e-9);
});

test("tolls: next year's price from the day it starts", () => {
  const b = { price: 2.5, next: 2.6 };
  const day = Date.parse(NEXT_FROM + "T00:00:00+02:00");
  assert.equal(priceOn(b, day - 60_000), 2.5);
  assert.equal(priceOn(b, day), 2.6);
  assert.equal(priceOn({ price: 3 }, day + 1), 3, "no announced price: this year's");
  assert.equal(priceOn({ price: null }), null);
});

test("tolls: stations on the road, once each, side ramps only at the ends", () => {
  const line = { pts: [{ lat: 38.0, lon: 23.0, km: 0 }, { lat: 38.0, lon: 23.5, km: 44 }, { lat: 38.0, lon: 24.0, km: 88 }] };
  const booths = [
    { lat: 38.0, lon: 23.2, key: "A", kind: "main", price: 2 }, { lat: 38.0001, lon: 23.2001, key: "A", kind: "main", price: 2 }, // two lanes
    { lat: 38.0, lon: 23.6, key: "S", kind: "side", price: 1 }, // a ramp in the middle: not paid going straight on
    { lat: 38.3, lon: 23.4, key: "F", kind: "main", price: 5 }, // far off the road
    { lat: 38.0, lon: 23.9, key: "B", kind: "main", price: 3 },
  ];
  assert.deepEqual(boothsOnRoute(line, booths).map((b) => b.key), ["A", "B"]);
});

test("tolls: an unnamed booth next to a priced one takes its price", () => {
  const out = adoptNeighbours([{ lat: 38, lon: 23, price: 2.1, kind: "main", key: "K", name: "Isthmos" }, { lat: 38.0005, lon: 23.0005, price: null }]);
  assert.equal(out[1].price, 2.1); assert.equal(out[1].key, "K");
});

test("energy: flat road matches the plain figure; hills and speed cost more", () => {
  const pts = [{ km: 0 }, { km: 50 }, { km: 100 }], line = { pts, km: 100, minutes: 66 };
  const flat = routeEnergy(line, { cons: 18 });
  assert.ok(Math.abs(flat.total - 18) < 0.01, "flat 100 km at 18 kWh/100 km: " + flat.total);
  assert.ok(Math.abs(flat.eff(100) - 100) < 1e-6, "eff(whole road) is the road");
  const up = routeEnergy(line, { cons: 18, profile: [{ km: 0, ele: 0 }, { km: 100, ele: 1000 }] });
  const down = routeEnergy(line, { cons: 18, profile: [{ km: 0, ele: 1000 }, { km: 100, ele: 0 }] });
  assert.ok(up.total > flat.total + 5, "1,000 m up costs several kWh: " + up.total.toFixed(1));
  assert.ok(down.total < flat.total && down.total >= 6, "down saves some, never more than two thirds");
  const h = hillEnergy([{ km: 0, ele: 0 }, { km: 10, ele: 100 }, { km: 20, ele: 0 }]);
  assert.ok(h.kwh > 0, "up and down again still costs: regen isn't free"); assert.equal(h.up, 100); assert.equal(h.down, 100);
  assert.ok(speedShape(130) > speedShape(90) && speedShape(90) > speedShape(50), "faster costs more per km");
});

test("goals: raised when reached, consumption judged when the month is over", () => {
  const days = [{ date: "2026-12-01", km: 900, electric: 15 }, { date: "2026-12-10", km: 400, electric: 15 }];
  const { goals: [km], reached } = raiseGoalList([{ type: "km", target: 1000 }], days, new Date("2026-12-17T12:00"));
  assert.ok(km.target > 1000 && km.target % 50 === 0, "km goal moved up: " + km.target); assert.ok(reached.length >= 1);
  const { goals: [c] } = raiseGoalList([{ type: "cons", target: 15 }], [{ date: "2025-12-03", km: 300, electric: 14.2 }], new Date("2026-01-02T09:00"));
  assert.equal(c.target, 14.5, "December's 14.2 beats 15, so January aims at 14.5");
  const { goals: [same] } = raiseGoalList([{ type: "cons", target: 15, since: "2026-12" }], [{ date: "2026-11-03", km: 300, electric: 14.2 }], new Date("2026-12-01T09:00"));
  assert.equal(same.target, 15, "a month before the goal was set doesn't count");
  assert.equal(nextGoal({ type: "cons", target: 11.2 }), 11, "never under the floor"); assert.equal(nextGoal({ type: "km", target: 1000 }), 1150);
});

test("holidays: Orthodox Easter", () => {
  const iso = (d) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
  assert.deepEqual([2025, 2026, 2027, 2028, 2030].map((y) => iso(orthodoxEaster(y))), ["2025-04-20", "2026-04-12", "2027-05-02", "2028-04-16", "2030-04-28"]);
});

test("weather: your own temperature curve, when there is one, decides how much colder costs", async () => {
  const { weatherFactor } = await import("../src/lib/routeWeather.js");
  const hours = [{ temp: -2 }], curve = [20, -0.25, 0.004]; // 20 kWh at 0 °C, about 16.5 at 15 °C
  const own = weatherFactor(hours, 15, { model: curve, kmh: 90, cons: 17 });
  const expect = (20 + 0.5 + 0.016) / (20 - 3.75 + 0.9);
  assert.ok(Math.abs(own - expect) < 0.01, `own curve: ${own.toFixed(3)} vs ${expect.toFixed(3)}`);
  assert.ok(weatherFactor(hours, 15, { model: curve, off: true, kmh: 90, cons: 17 }) < own, "climate off for the trip costs less");
  assert.equal(weatherFactor([], 15, { model: curve }), 1, "no forecast, no change");
});
