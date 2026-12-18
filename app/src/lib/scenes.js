import { snowOutline, thermometerOutline, navigateOutline, moonOutline } from "ionicons/icons";
// One-tap scenes: a few commands in a row, each with its own toast. Every command uses one of Škoda's hourly requests.
import { S, act, has, X, settings, dec, toast } from "./store.js";
import { startTripMode, nextDeparture } from "./extra.js";
import { nextTripCharge } from "./plans.js";

const nightHome = () => {
  const p = (S.data?.profiles?.profiles || S.plans?.profiles?.profiles || []).find((x) => /home|σπίτι/i.test(x.name || "")) || null;
  const slot = p?.times?.[0];
  return dec(settings.nightPrice) > 0 && settings.nightStart && settings.nightEnd && p && slot ? { p, slot } : null;
};

export function scenes() {
  const cl = S.data?.climate, t = Number(cl?.targetC) || 21;
  const list = [];
  if (has("AIR_CONDITIONING")) {
    list.push({ id: "winter", icon: snowOutline, label: "Winter start", sub: `Cabin ${Math.max(t, 22)} °C${X() && has("WINDOW_HEATING") ? ", windows clear" : ""}${X() && has("SEAT_HEATING") ? ", seats warm" : ""}`,
      steps: [["ac_start", { temperature: Math.max(t, 22) }, "Climate"], ...(X() && has("SEAT_HEATING") ? [["seat_heating", { left: true, right: true }, "Seat heating"]] : []),
        ...(X() && has("WINDOW_HEATING") ? [["window_heating_start", {}, "Window heating"]] : [])] });
    list.push({ id: "cool", icon: thermometerOutline, label: "Cool down", sub: `Cabin ${Math.min(t, 20)} °C`, steps: [["ac_start", { temperature: Math.min(t, 20) }, "Climate"]] });
  }
  if (has("CHARGING")) {
    const nt = nextTripCharge(nextDeparture().at);
    if (nt) list.push({ id: "road", icon: navigateOutline, label: "Road trip", sub: `${nt.limit} % for ${nt.name}`, run: () => startTripMode(nt.until, nt.limit, nt.name) });
    const n = nightHome();
    const nightStep = n ? [["charging_profile", { id: n.p.id, times: [{ id: n.slot.id, enabled: true, start: settings.nightStart, end: settings.nightEnd }] }, "Night hours at home"]] : [];
    const hours = n ? `, at home ${settings.nightStart}–${settings.nightEnd}` : "";
    // a saved trip leaving by tomorrow evening that needs more than 80 %: tonight's charge is for it (and back to 80 % after)
    const trip = nt && nt.name !== "the next trip" && nt.limit > 80 && +nt.until - Date.now() < 36 * 3600e3 ? nt : null;
    if (trip) list.push({ id: "night", icon: moonOutline, label: "Overnight", sub: `Charge to ${trip.limit} % for ${trip.name}${hours}`,
      run: async () => { await startTripMode(trip.until, trip.limit, trip.name); for (const [name, body, label] of nightStep) await act(name, body, label); } });
    else list.push({ id: "night", icon: moonOutline, label: "Overnight", sub: `Charge to 80 %${hours}`, steps: [["charge_limit", { limit: 80 }, "Charge limit 80 %"], ...nightStep] });
  }
  return list;
}
export const running = { id: null };
export async function runScene(sc) {
  if (running.id) return;
  running.id = sc.id;
  try {
    if (sc.run) { await sc.run(); return; }
    let ok = 0;
    for (const [name, body, label] of sc.steps) { if (await act(name, body, label)) ok++; else break; }
    if (ok === sc.steps.length && sc.steps.length > 1) toast(`${sc.label}: all set`, "ok");
  } finally { running.id = null; }
}
