// Small formatting helpers shared by every screen.

export const num = (v, d = 0) => (v == null || isNaN(v) ? "–" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
export const nice = (s) => (s == null ? "–" : String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));

export function rel(iso) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + " h ago";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export const hhmmOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "today at 9:41 AM", "yesterday at 10:25 PM", or a date — like the official app */
export function when(iso) {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const t = hhmmOf(iso);
  const day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(now) - day0(d)) / 864e5);
  if (Date.now() - d < 90 * 60000) return rel(iso);
  return diff === 0 ? `today at ${t}` : diff === 1 ? `yesterday at ${t}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} at ${t}`;
}

export const minutes = (m) => (m == null ? "–" : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`);
export const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
export const dayShort = (d) => new Date(2024, 0, 1 + DAYS.indexOf(d)).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
export const daysText = (t) => (t.type === "ONE_OFF" ? `Once, ${t.oneOffDay ? dayShort(t.oneOffDay) : ""}`
  : (t.days || []).length === 7 ? "Every day"
  : (t.days || []).length === 5 && !t.days.includes("SATURDAY") && !t.days.includes("SUNDAY") ? "Weekdays"
  : (t.days || []).map(dayShort).join(" "));

export const MODE_LABEL = { MANUAL: "Now", TIMER: "Departure timer", TIMER_CHARGING_WITH_CLIMATISATION: "Timer + climate",
  PREFERRED_CHARGING_TIMES: "Cheaper hours", ONLY_OWN_CURRENT: "Own power only", IMMEDIATE_DISCHARGING: "Discharge", HOME_STORAGE_CHARGING: "Home storage" };

export const weekKm = (t) => {
  if (!t) return null;
  const sum = (t.days || []).reduce((a, d) => a + (Number(d.km) || 0), 0);
  return Math.max(Number(t.totalKm) || 0, sum);
};

/** Škoda sends trip times in several shapes; Safari is strict, so try them all. */
export function parseWhen(start, date) {
  const ok = (d) => d instanceof Date && !isNaN(d);
  const dayStr = date ? String(date).slice(0, 10) : null;
  if (start) {
    const t = String(start).trim();
    for (const c of [t, t.replace(" ", "T"), t.replace(" ", "T") + "Z"]) { const d = new Date(c); if (ok(d) && /\d{4}-\d{2}-\d{2}/.test(c)) return { d, hasTime: true }; }
    const hm = t.match(/^(\d{1,2}):(\d{2})/);
    if (hm && dayStr) { const d = new Date(`${dayStr}T${hm[1].padStart(2, "0")}:${hm[2]}:00`); if (ok(d)) return { d, hasTime: true }; }
  }
  if (dayStr) { const d = new Date(dayStr + "T12:00:00"); if (ok(d)) return { d, hasTime: false }; }
  return null;
}

export function distanceM(a, b) {
  const R = 6371e3, rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// One rule for battery % colours everywhere: green from 50 %, amber from 20 %, red below
// (20 % is also when the "Battery low" notification comes).
export const socTone = (p) => (p == null ? "" : p >= 50 ? "ok" : p >= 20 ? "warn" : "bad");
export const socLevel = (p) => (p == null ? "" : "lv-" + { ok: "ok", warn: "mid", bad: "low" }[socTone(p)]);

/** Temperatures: "21 °C", or "21.5 °C" when there's a half (never "21.0"). */
export const deg = (v) => (v == null || isNaN(v) ? "–" : `${num(Number(v), Number(v) % 1 ? 1 : 0)} °C`);
export const degNum = (v) => (v == null || isNaN(v) ? "–" : num(Number(v), Number(v) % 1 ? 1 : 0));
