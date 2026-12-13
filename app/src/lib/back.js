// Going back to where you were. A jump to another section from inside one (the battery to Charging, a card to Trips,
// a sheet's link) shows a back button on the page you land on, which returns to the section you came from, and to the
// sheet you had open there. Tapping a tab or swiping between sections is moving around, not a jump: no back button.
import { reactive, watch } from "vue";
import { S, openModal } from "./store.js";

export const B = reactive({ from: null }); // { path, to (the section landed on), label, modal, arg }
const sect = (p) => String(p || "").split("?")[0].split("/")[1] || "";
// a sheet you jumped from is named on the button (going back reopens it)
const SHEETS = { find: "Find", plan: "Trip", details: "Car", settings: "Settings", reports: "Reports", insights: "Insights", medals: "Badges", whatsnew: "New", account: "Account" };
export const LABELS = { home: "Car", climate: "Climate", charging: "Charging", location: "Location", planner: "Planner" };
let tabTap = false, backing = false, lastSheet = null;
// tab buttons, tapped or clicked by a swipe
document.addEventListener("click", (e) => { if (e.target?.closest?.("ion-tab-button")) tabTap = true; }, true);
// the sheet that was open just before a jump (sheets close themselves before they move you to a page)
watch(() => S.modal, (m, old) => { if (!m && old) lastSheet = { modal: old, arg: S.modalArg, at: Date.now() }; });

export function trackBack(router) {
  router.afterEach((to, from) => {
    const tap = tabTap; tabTap = false;
    if (backing) { backing = false; return; }
    if (S.premount || !from.matched.length || !LABELS[sect(to.path)] || sect(to.path) === sect(from.path)) return;
    if (tap || !LABELS[sect(from.path)]) { B.from = null; return; }
    const sheet = S.modal ? { modal: S.modal, arg: S.modalArg } : lastSheet && Date.now() - lastSheet.at < 1500 ? lastSheet : null;
    B.from = { path: from.fullPath, to: sect(to.path), label: SHEETS[sheet?.modal] || LABELS[sect(from.path)], modal: sheet?.modal || null, arg: sheet?.arg ?? null };
  });
}
export function goBack(router) {
  const f = B.from; B.from = null; if (!f) return;
  backing = true;
  router.push(f.path).catch(() => {}).finally(() => { if (f.modal) setTimeout(() => openModal(f.modal, f.arg), 350); });
}
