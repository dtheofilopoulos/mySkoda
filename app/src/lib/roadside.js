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
  const legs = []; let pos = 0, reach = firstReach, end = fin.first;
  for (let i = 0; i < 12 && pos + end < lineKm; i++) {
    const lo = pos + Math.min(reach * 0.3, 60), hi = pos + reach;
    const all = cands.filter((c) => c.routeKm > lo && c.routeKm <= hi);
    if (!all.length) return { legs, gap: { fromKm: pos, toKm: Math.min(lineKm, hi) } };
    // your networks (Settings) whenever one is in reach on this stretch; the others only when none is
    const yours = all.filter((c) => c.mine), win = yours.length ? yours : all;
    // a charger across the road or off it costs the detour (about 10 km of the score for each km off it)
    const score = (c) => c.routeKm - pos + (c.sea ? 25 : 0) + (c.mine ? 20 : 0) + ((c.maxKw || 0) >= 100 ? 15 : 0) - (c.avail?.known && !c.avail.free ? 60 : 0) - (c.usuallyBusy ? 45 : 0)
      - (c.across ? 40 : 0) - (c.pit === false ? (c.offM || 0) / 100 : 0);
    const ranked = [...win].sort((a, b) => score(b) - score(a));
    const stop = ranked.find((c) => c.id === picks[i]) || ranked[0];
    const options = ranked.slice(0, 5); if (!options.includes(stop)) options.push(stop);
    legs.push({ stop, options: options.sort((a, b) => a.routeKm - b.routeKm), fromKm: pos, km: stop.routeKm - pos, notYours: !yours.length });
    if (stop.routeKm <= pos) break;
    pos = stop.routeKm; reach = legReach; end = fin.leg;
  }
  return { legs, gap: null };
}
