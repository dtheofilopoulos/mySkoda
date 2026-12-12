// Swipe left or right anywhere on a tab to go to the next one (Car ⇄ Climate ⇄ Charging ⇄ Location ⇄ Trips).
// The page follows your finger a little, so it feels like it will move. Things that scroll or drag sideways
// themselves (maps, segments, sliders, toggles, charts, rows of chips that scroll) keep their own swipes; so do the screen edges,
// where iPhone has its own gestures, and anything open on top (sheets, reports).
import { S } from "./store.js";
import { R } from "./report.js";

const SKIP = "ion-segment, ion-range, ion-toggle, input, textarea, select, ion-input, ion-textarea, ion-select, ion-datetime, " +
  ".leaflet-container, canvas, .no-swipe, ion-item-sliding, ion-modal, .report, ion-picker, ion-action-sheet, ion-alert, ion-popover, ion-refresher";
const EDGE = 24, LOCK = 10, GO = 70, FAST = 0.45;

const sideways = (el) => { // an element that scrolls sideways by itself
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const o = getComputedStyle(e).overflowX;
    if ((o === "auto" || o === "scroll") && e.scrollWidth > e.clientWidth + 2) return true;
  }
  return false;
};
const tabs = () => [...document.querySelectorAll("ion-tab-bar ion-tab-button")];
// what moves: the page's content (its cards), not the header, the background or the tab bar
const page = () => { const c = document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden) > ion-content"); return c?.querySelector(":scope > .wrap") || null; };

export function enableSwipe() {
  let s = null;
  document.addEventListener("touchstart", (e) => {
    s = null;
    if (e.touches.length !== 1 || S.modal || R.html || document.getElementById("splash")) return;
    const t = e.touches[0], w = window.innerWidth;
    if (t.clientX < EDGE || t.clientX > w - EDGE || !e.target.closest?.("ion-router-outlet") || e.target.closest(SKIP) || sideways(e.target)) return;
    s = { x: t.clientX, y: t.clientY, at: performance.now(), dir: null, el: page() };
  }, { passive: true });
  // the content follows your finger one to one (with a little resistance past the first and last tab)
  const z = (el) => parseFloat(getComputedStyle(el).zoom) || 1;
  const put = (el, x, ms = 0, ease = "cubic-bezier(.2, .8, .2, 1)") => {
    el.style.transition = ms ? `transform ${ms}ms ${ease}, opacity ${ms}ms ${ease}` : "none";
    el.style.transform = x ? `translate3d(${x / z(el)}px, 0, 0)` : "";
    el.style.opacity = x ? String(Math.max(0.35, 1 - Math.abs(x) / (window.innerWidth * 1.4))) : "";
  };
  document.addEventListener("touchmove", (e) => {
    if (!s) return;
    const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.dir) { if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return; s.dir = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y"; }
    if (s.dir !== "x" || !s.el) return;
    const i = tabs().findIndex((b) => b.classList.contains("tab-selected")), n = tabs().length;
    const edge = (dx > 0 && i <= 0) || (dx < 0 && i >= n - 1);
    put(s.el, edge ? dx * 0.25 : dx);
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!s) return;
    const st = s; s = null;
    if (st.dir !== "x" || !st.el) { if (st.el) put(st.el, 0, 200); return; }
    const t = e.changedTouches[0], dx = t.clientX - st.x, v = Math.abs(dx) / Math.max(1, performance.now() - st.at);
    const bs = tabs(), i = bs.findIndex((b) => b.classList.contains("tab-selected")), j = i + (dx < 0 ? 1 : -1);
    if ((Math.abs(dx) < GO && !(Math.abs(dx) > 40 && v > FAST)) || i < 0 || j < 0 || j >= bs.length) { put(st.el, 0, 260); return; }
    // carry on the way you swiped: the content leaves, the next tab's content comes in from the other side
    const w = window.innerWidth, out = dx < 0 ? -w : w, old = st.el;
    put(old, out, 170, "cubic-bezier(.4, 0, 1, 1)");
    setTimeout(() => {
      bs[j].click();
      // wait for the next tab's page to show (a frame or two), then bring its content in
      let tries = 0;
      const enter = () => {
        const el = page();
        if ((!el || el === old) && tries++ < 30) return requestAnimationFrame(enter);
        put(old, 0);
        if (!el || el === old) return;
        put(el, -out * 0.6); void el.offsetWidth;
        requestAnimationFrame(() => put(el, 0, 280));
        setTimeout(() => { el.style.transition = ""; }, 340);
      };
      requestAnimationFrame(enter);
    }, 150);
  }, { passive: true });
  document.addEventListener("touchcancel", () => { if (s?.el) put(s.el, 0, 200); s = null; }, { passive: true });
}

/** A sideways swipe on one element (like the month in Reports): cb(-1) for left, cb(1) for right. */
export function swipeOn(el, cb) {
  let s = null;
  el.addEventListener("touchstart", (e) => { const t = e.touches[0]; s = e.touches.length === 1 && !e.target.closest(SKIP.replace(", ion-modal", "")) && !sideways(e.target) ? { x: t.clientX, y: t.clientY, at: performance.now() } : null; }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!s) return; const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, v = Math.abs(dx) / Math.max(1, performance.now() - s.at); s = null;
    if (Math.abs(dx) > Math.abs(dy) * 1.4 && (Math.abs(dx) > GO || (Math.abs(dx) > 40 && v > FAST))) cb(dx < 0 ? -1 : 1);
  }, { passive: true });
}
