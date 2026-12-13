// Works out achievements in the background (at most twice a day), so the dashboard tile and the celebration
// don't wait for a year of trips to load. Uses the same cached data as Insights.
import { reactive } from "vue";
import { S, settings, safeJson, save } from "./store.js";
import { loadAll, flatten, pastTemps, compute } from "./insights.js";
import { updateHabits } from "./habits.js";
import { syncNotify } from "./notify.js";
import { M } from "./extra.js";
import { savedTrips } from "./plans.js";
import { medals, newSince, markSeen, bests, settleLastWeek, summary, raiseGoals } from "./achieve.js";

export const A = reactive({ m: null, o: null, celebrate: null, summary: summary(), busy: false });

// catchUp: data that was there all along just became visible (like charging history after signing in to Škoda ID),
// so what it unlocks is shown as "already earned", not as something new.
export async function runAchievements(force = false, catchUp = false) {
  if (A.busy || !S.data || !settings.vin) return;
  const key = "myskoda.achat." + settings.vin;
  if (!force && Date.now() - Number(localStorage.getItem(key) || 0) < 12 * 36e5 && A.m) return;
  A.busy = true;
  try {
    const all = await loadAll();
    const { days, trips } = flatten(all.months);
    // when you usually leave, for the heads-up notification
    if (trips.length && updateHabits(trips)) syncNotify();
    const temps = days.length ? await pastTemps(S.data?.position?.lat, S.data?.position?.lon, days[0].date) : {};
    const o = { ...compute({ months: all.months, history: all.history, temps }), temps, extras: all.extras };
    const score = safeJson(localStorage.getItem("myskoda.score." + settings.vin)).v || null;
    const won = settleLastWeek(o);
    // goals reached move up to the next one
    const goalsUp = raiseGoals(o); if (goalsUp.length) save();
    const m = medals(o, { temps, history: all.history, score });
    const fresh = newSince(m), beaten = catchUp ? [] : bests(o);
    if (!fresh.first && fresh.medals.length) {
      const k = "myskoda.medallog." + settings.vin, log = safeJson(localStorage.getItem(k)).list || [];
      for (const f of fresh.medals) log.push({ id: f.id, title: f.title, icon: f.icon, tier: f.tier, at: Date.now() });
      localStorage.setItem(k, JSON.stringify({ list: log.slice(-300) }));
    }
    A.o = o; A.m = m; M.o = o;
    // trip plans now use your driving model: tell the bridge (nothing is sent while notifications are off)
    if (savedTrips().upcoming.length) syncNotify();
    if (catchUp && !fresh.first) A.celebrate = fresh.medals.length ? { first: true, medals: fresh.medals, level: m.level, title: m.title } : null;
    else if (fresh.first) A.celebrate = m.count ? { first: true, medals: m.fam.filter((f) => f.reached).map((f) => ({ ...f, tier: f.tier })), level: m.level, title: m.title } : null;
    else if (fresh.medals.length || fresh.levelUp || beaten.length || won || goalsUp.length) A.celebrate = { medals: fresh.medals, levelUp: fresh.levelUp, title: m.title, bests: beaten, won, goals: goalsUp };
    markSeen(m); A.summary = summary();
    localStorage.setItem(key, String(Date.now()));
  } catch { /* try again next time */ }
  finally { A.busy = false; }
}
