// Typical traffic in Greece, without live data (live traffic needs a paid key): the rush hours of the big cities and
// the holiday exodus out of Athens and back. Good enough to say "leave at 6:30 and miss the morning rush".
// Pure, so it can be tested on its own. Times are Greek local time (Europe/Athens).

const CITIES = [
  { name: "Athens", lat: 37.98, lon: 23.73, r: 28, slow: 0.65 },
  { name: "Thessaloniki", lat: 40.64, lon: 22.94, r: 14, slow: 0.5 },
  { name: "Patras", lat: 38.25, lon: 21.74, r: 8, slow: 0.35 },
  { name: "Heraklion", lat: 35.34, lon: 25.13, r: 8, slow: 0.35 },
];
const km = (a, b) => { const x = ((b.lon - a.lon) * Math.PI / 180) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), y = (b.lat - a.lat) * Math.PI / 180; return 6371 * Math.hypot(x, y); };
/** Local Greek clock for a moment: { day: 0 Mon … 6 Sun, h: hours as a decimal, ymd: "2026-12-13" }. */
export function athens(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday), h: Number(p.hour) + Number(p.minute) / 60, ymd: `${p.year}-${p.month}-${p.day}` };
}
/** Orthodox Easter Sunday (Meeus' Julian algorithm, then to the Gregorian calendar), as "YYYY-MM-DD". */
export function orthodoxEaster(y) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  const dt = new Date(Date.UTC(y, month - 1, day + 13)); // Julian to Gregorian (1900–2099)
  return dt.toISOString().slice(0, 10);
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** Greek public holidays and long weekends when Athens empties out and fills back up: [{ out: day before, back: last day }]. */
export function exoduses(y) {
  const e = orthodoxEaster(y), list = [];
  const add = (first, last) => list.push({ out: addDays(first, -1), back: last });
  add(addDays(e, -2), addDays(e, 1)); // Easter: Good Friday to Easter Monday
  add(addDays(e, 49), addDays(e, 50)); // Whit Sunday and Monday (Agiou Pnevmatos)
  add(addDays(e, -48), addDays(e, -48)); // Clean Monday
  for (const [a, b] of [["08-15", "08-15"], ["10-28", "10-28"], ["03-25", "03-25"], ["05-01", "05-01"], ["12-24", "12-26"], ["12-31", "12-31"], ["01-01", "01-01"], ["01-06", "01-06"]]) add(`${y}-${a}`, `${y}-${b}`);
  return list;
}
/** How much slower the city traffic is (0 = free, 0.65 = heavy) when you're in a city at that moment, going out or in. */
function slowness(city, ms, dir) {
  const { day, h, ymd } = athens(ms), weekday = day < 5, y = Number(ymd.slice(0, 4));
  let f = 0;
  if (weekday && h >= 7 && h < 10) f = h < 7.5 || h >= 9.5 ? 0.5 : 1;
  if (weekday && h >= 14 && h < 18.5) f = Math.max(f, h < 14.5 || h >= 18 ? 0.5 : 0.85);
  if (city.name === "Athens") {
    if (day === 4 && dir === "out" && h >= 14 && h < 21) f = Math.max(f, 1); // Friday afternoon, out of town
    if (day === 6 && dir === "in" && h >= 17 && h < 23) f = Math.max(f, 1); // Sunday evening, back in
    for (const x of exoduses(y)) {
      if (ymd === x.out && dir === "out" && h >= 12 && h < 22) f = Math.max(f, 1.4);
      if (ymd === x.back && dir === "in" && h >= 15 && h < 24) f = Math.max(f, 1.4);
    }
  }
  return f * city.slow;
}
/**
 * Minutes lost to traffic for a road (line: { pts: [{lat, lon, km}], km, minutes }) leaving at a moment.
 * Returns { mins, where: ["Athens"…] }.
 */
export function trafficDelay(line, departMs) {
  const pts = line?.pts || []; if (pts.length < 2) return { mins: 0, where: [] };
  const start = pts[0], end = pts[pts.length - 1], pace = line.minutes / Math.max(1, line.km); // minutes per km
  let lost = 0; const where = new Set();
  for (const c of CITIES) {
    const dir = km(start, c) < c.r ? "out" : km(end, c) < c.r ? "in" : "through";
    let clock = 0;
    for (let i = 1; i < pts.length; i++) {
      const seg = pts[i].km - pts[i - 1].km, dt = seg * pace;
      if (km(pts[i], c) < c.r) {
        const s = slowness(c, departMs + (clock + lost) * 60e3, dir);
        if (s > 0) { lost += dt * s; where.add(c.name); }
      }
      clock += dt;
    }
  }
  return { mins: Math.round(lost), where: [...where] };
}
