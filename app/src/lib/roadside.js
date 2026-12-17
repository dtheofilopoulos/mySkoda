// Where a place is relative to a road: how far from it, how far along, and on which side for the way you drive.
// Pure (no app state), so it can be tested on its own.

/** { d: metres from the road, km: how far along it, right: on the right-hand side going this way } */
export function offRoute(line, c) {
  const kx = 111320 * Math.cos((c.lat * Math.PI) / 180), ky = 110540;
  let best = { d: Infinity, km: 0, right: true };
  for (let i = 1; i < line.pts.length; i++) {
    const a = line.pts[i - 1], b = line.pts[i];
    const ax = (a.lon - c.lon) * kx, ay = (a.lat - c.lat) * ky, bx = (b.lon - c.lon) * kx, by = (b.lat - c.lat) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py);
    // the place seen from the nearest point of the road is (-px, -py); its cross product with the way
    // you drive is negative when it's on your right
    if (d < best.d) best = { d, km: a.km + t * (b.km - a.km), right: dx * -py - dy * -px <= 0 };
  }
  return best;
}
// A pit stop: on your side of the road (driving on the right, so no crossing a motorway to reach it)
// and right at it, like a motorway service area, not down a slip road or in a town off the route.
export const PIT_M = 250;
// closer than this the side doesn't matter: the charger is on the road itself (a lay-by, a fuel station forecourt)
export const ON_ROAD_M = 20;
export const isPit = (o) => o.d < PIT_M && (o.right || o.d < ON_ROAD_M);

/** A motorway service area (ΣΕΑ, Σταθμός Εξυπηρέτησης Αυτοκινητιστών): you exit, charge and rejoin the same road. */
export const isServiceArea = (c) => /(^|[^Α-Ωα-ω])Σ\.?\s?Ε\.?\s?Α\.?([^Α-Ωα-ω]|$)|σταθμ\S* εξυπηρ|service area|rest area|services\b|raststätte|aire de/i.test(`${c.name || ""} ${c.address || ""}`);

/**
 * The charging stops for a whole trip, leg after leg: from where you are (or the last stop) drive as far as the battery
 * safely allows, stop at the best charger there, charge to 80 % and go on, until the destination is in reach.
 * Your networks (from Settings) whenever one is in reach on a stretch. Furthest along wins (fewer stops); a service area, your network or a fast charger counts as a few km more, one with
 * nothing free now, usually busy when you'd get there, across the road or off it as less. picks[i] swaps leg i's stop for one of its options; later legs follow from it.
 * cands: chargers along the road ({ id, routeKm, maxKw, sea, mine, avail }), firstReach / legReach in km down to the spare.
 * Returns { legs: [{ stop, options, fromKm, km }], gap: null | { fromKm, toKm } } (a gap: no charger in reach).
 */
export function planChain(cands, lineKm, firstReach, legReach, picks = [], finish = null) {
  // reach: how far to a stop, keeping the minimum you want at each stop; finish: how far to the destination,
  // keeping your spare there (the two can differ: arrive at stops with more, at home with the spare)
  const fin = finish || { first: firstReach, leg: legReach };
  // where a charger is for the battery: its place on the road in km of plain driving (ek), when the plan has worked
  // out the hills and speeds; otherwise simply its km along the road
  const K = (c) => c.ek ?? c.routeKm;
  const legs = []; let pos = 0, reach = firstReach, end = fin.first;
  for (let i = 0; i < 40 && pos + end < lineKm; i++) {
    const lo = pos + Math.min(reach * 0.3, 60), hi = pos + reach;
    const all = cands.filter((c) => K(c) > lo && K(c) <= hi);
    if (!all.length) return { legs, gap: { fromKm: pos, toKm: Math.min(lineKm, hi) } };
    // your networks (Settings) whenever one is in reach on this stretch; the others only when none is
    // (only ones in the second half of the stretch: stopping early for your network would just mean more stops)
    const yours = all.filter((c) => c.mine && K(c) >= pos + reach * 0.5), win = yours.length ? yours : all;
    // a charger across the road or off it costs the detour (about 10 km of the score for each km off it)
    const score = (c) => K(c) - pos + (c.sea ? 25 : 0) + (c.mine ? 20 : 0) + ((c.maxKw || 0) >= 100 ? 15 : 0) - (c.avail?.known && !c.avail.free ? 60 : 0) - (c.usuallyBusy ? 45 : 0)
      - (c.across ? 40 : 0) - (c.pit === false ? (c.offM || 0) / 100 : 0);
    const ranked = [...win].sort((a, b) => score(b) - score(a));
    const stop = ranked.find((c) => c.id === picks[i]) || ranked[0];
    const options = ranked.slice(0, 5); if (!options.includes(stop)) options.push(stop);
    legs.push({ stop, options: options.sort((a, b) => a.routeKm - b.routeKm), fromKm: pos, km: K(stop) - pos, notYours: !yours.length });
    if (K(stop) <= pos) break;
    pos = K(stop); reach = legReach; end = fin.leg;
  }
  // never a plan that runs out before the end: past 40 stops (or a stop that gets nowhere) the rest counts as a gap
  if (pos + end < lineKm) return { legs, gap: { fromKm: pos, toKm: lineKm } };
  return { legs, gap: null };
}

// ---------------------------------------------------------------- charging stops: how far to charge at each
// The Elroq 85's fast-charging curve (kW by charge level), from published measurements (10–80 % ≈ 34 min, 10–100 % ≈ 59 min);
// other batteries are scaled by size. A charger slower than the curve caps it.
const CURVE = [[0, 110], [10, 150], [20, 160], [30, 150], [40, 128], [50, 108], [60, 86], [70, 70], [80, 58], [90, 42], [95, 34], [100, 26]];
const kwAt = (p) => { for (let i = 1; i < CURVE.length; i++) if (p <= CURVE[i][0]) { const [a, ka] = CURVE[i - 1], [b, kb] = CURVE[i]; return ka + ((kb - ka) * (p - a)) / (b - a); } return 26; };
/** Minutes to fast-charge from one % to another (5 % lost on the way in, as chargers measure it). */
export function chargeMins(fromPct, toPct, capKwh = 77, maxKw = null) {
  let m = 0;
  for (let p = Math.max(0, fromPct); p < Math.min(100, toPct); p += 0.5) {
    const kw = Math.min(kwAt(p + 0.25) * (capKwh / 77), maxKw ? maxKw * 0.95 : Infinity);
    m += ((capKwh * 0.005) / (kw * 0.95)) * 60;
  }
  return m * 1.04;
}
/**
 * How far to charge at each stop: only what gets you to the next stop with your minimum (or to the destination with
 * your spare), plus a little margin, so stops are short. Then, stop by stop, charging past 80 % instead of making the
 * next stop is tried: kept only when it's faster overall (the last 20 % is slow, a stop costs time to get in and out).
 * legs: from planChain ([{ stop }]); o: { lineKm, startPct, cap, cons (kWh/100 km), stopMin, reserve, overhead (min), chargeTo (% at least, at every stop) }.
 * Returns the legs kept, each with arrive, target, mins, and dropped: how many stops charging higher saved.
 */
export function planCharges(legs, o) {
  const pct = (km) => (km * o.cons) / o.cap; // % of the battery a stretch takes
  const margin = 3, overhead = o.overhead ?? 8, K = (c) => c.ek ?? c.routeKm; // ek: the km of plain driving that use as much
  let stops = legs.map((l) => ({ ...l }));
  const build = (list) => {
    let at = o.startPct, pos = 0;
    return list.map((l, i) => {
      const arrive = at - pct(K(l.stop) - pos);
      const nextKm = (list[i + 1] ? K(list[i + 1].stop) : o.lineKm) - K(l.stop), floor = list[i + 1] ? o.stopMin : o.reserve;
      // at least what the next stretch needs, and never less than the charge you want from every stop (chargeTo)
      const target = Math.min(100, Math.ceil(Math.max(arrive + 5, floor + pct(nextKm) + margin, o.chargeTo ?? 0)));
      const mins = chargeMins(arrive, target, o.cap, l.stop.maxKw);
      at = target; pos = K(l.stop);
      return { ...l, arrive: Math.round(arrive), target, mins, km: l.stop.routeKm - (i ? list[i - 1].stop.routeKm : 0) /* on the road, for showing */ };
    });
  };
  const total = (list) => list.reduce((a, l) => a + l.mins + overhead, 0);
  const ok = (list) => { let at = o.startPct, pos = 0; for (let i = 0; i < list.length; i++) { const arr = at - pct(K(list[i].stop) - pos); if (arr < o.stopMin - 0.5) return false; at = list[i].target; pos = K(list[i].stop); } return at - pct(o.lineKm - pos) >= o.reserve - 0.5; };
  let best = build(stops), dropped = 0;
  // try leaving out a stop (charging more at the one before): keep it when it's both possible and faster
  for (let changed = o.merge !== false; changed && best.length > 0;) {
    changed = false;
    for (let i = 0; i < best.length; i++) {
      const trial = build(best.filter((_, j) => j !== i).map((l) => ({ stop: l.stop, options: l.options, fromKm: l.fromKm, notYours: l.notYours })));
      if (trial.every((l) => l.target <= 100) && ok(trial) && total(trial) < total(best) - 1) { best = trial; dropped++; changed = true; break; }
    }
  }
  return { legs: best, dropped, totalMins: total(best) };
}
