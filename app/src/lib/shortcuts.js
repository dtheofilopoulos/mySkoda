// Siri and Shortcuts: links that do one thing, like "warm up the car". Put one in an iPhone Shortcut
// ("Open URLs"), then say its name to Siri, or run it from the Home Screen or the Action Button.
// Each link carries this phone's own secret, so a link found anywhere else does nothing.
import { S, settings, save, act, api, toast } from "./store.js";
import { deg } from "./format.js";

export const SHORTCUTS = [
  { id: "climate-start", name: "Warm up the car", run: () => { const t = S.temp ?? S.data?.climate?.targetC ?? 21; return act("ac_start", { temperature: t }, `Climate ${deg(t)}`); } },
  { id: "climate-stop", name: "Stop the climate", run: () => act("ac_stop", {}, "Climate off") },
  { id: "charge-start", name: "Start charging", run: () => act("charge_start", {}, "Start charging") },
  { id: "charge-stop", name: "Stop charging", run: () => act("charge_stop", {}, "Stop charging") },
  { id: "limit-80", name: "Charge to 80 %", run: () => act("charge_limit", { limit: 80 }, "Charge limit 80 %") },
  { id: "limit-100", name: "Charge to 100 %", run: () => act("charge_limit", { limit: 100 }, "Charge limit 100 %") },
];
const key = () => {
  if (!settings.shortcutKey) { settings.shortcutKey = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/[+/=]/g, ""); save(); }
  return settings.shortcutKey;
};
export const shortcutUrl = (id) => `${location.origin}${location.pathname}#/do/${id}?k=${key()}`;

/** Called for #/do/… links: runs the action once the app is connected, then shows the dashboard. */
export async function runShortcut(id, k) {
  const sc = SHORTCUTS.find((x) => x.id === id);
  if (!sc || !settings.shortcutKey || k !== settings.shortcutKey) { toast("That shortcut link isn't from this phone.", "bad"); return; }
  for (let i = 0; i < 40 && (!api || !S.data); i++) await new Promise((r) => setTimeout(r, 250));
  if (!api) { toast("Not connected yet: open mySkoda once and try again.", "bad"); return; }
  await sc.run();
}
