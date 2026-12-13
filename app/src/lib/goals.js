// Your own monthly goals, and how they move up once reached. Pure, so it can be tested on its own.
const kmw = (ds) => { const km = ds.reduce((a, d) => a + (d.km || 0), 0), e = ds.reduce((a, d) => a + (d.electric > 3 ? d.electric * (d.km || 0) : 0), 0); return { km, cons: km && e ? e / km : null }; };
export const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthName = (k) => new Date(k + "-15").toLocaleDateString("en-GB", { month: "long" });
/** The next, harder goal: about 15 % more distance (at least 50 km more), or 0.5 kWh/100 km less (never below 11). */
export const nextGoal = (g) => (g.type === "km" ? Math.max(g.target + 50, Math.ceil((g.target * 1.15) / 50) * 50) : Math.max(11, Math.round((g.target - 0.5) * 10) / 10));
/**
 * Goals that are reached move up to the next one by themselves.
 * Distance: as soon as this month's km reach it (again and again, so it always sits just ahead of you).
 * Efficiency: an average swings while the month goes on, so it's judged on the whole month, once the month is over.
 * Returns { goals (the new list), reached: [{ text }] }. Each goal keeps how often it was reached (wins).
 */
export function raiseGoalList(list, days, now = new Date()) {
  const o = { days }, out = [], k = monthKey(now), prev = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 15));
  const goals = list.map((g) => {
    g = { ...g };
    if (g.type === "km") {
      const km = kmw((o.days || []).filter((d) => d.date.startsWith(k))).km;
      for (let i = 0; i < 20 && km >= g.target; i++) {
        out.push({ text: `${g.target} km this month ✓ · next: ${nextGoal(g)} km` });
        g.wins = (g.wins || 0) + 1; g.last = k; g.target = nextGoal(g);
      }
    } else if (g.type === "cons" && g.judged !== prev && (!g.since || g.since <= prev)) {
      const w = kmw((o.days || []).filter((d) => d.date.startsWith(prev)));
      g.judged = prev;
      if (w.km >= 100 && w.cons != null && w.cons <= g.target) {
        out.push({ text: `Under ${g.target} kWh/100 km in ${monthName(prev)} (${w.cons.toFixed(1)}) ✓ · next: under ${nextGoal(g)}` });
        g.wins = (g.wins || 0) + 1; g.last = prev; g.target = nextGoal(g);
      }
    }
    return g;
  });
  return { goals, reached: out };
}
