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
