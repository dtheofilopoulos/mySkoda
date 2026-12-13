// Swipe left or right anywhere on a tab to go to the next one (Car ⇄ Climate ⇄ Charging ⇄ Location ⇄ Trips).
// Things that move sideways themselves (maps, segments, sliders, switches, rows that scroll sideways, rows you
// swipe to delete) keep their own swipes; so do the very edges of the screen and anything open on top.
import { S } from "./store.js";
import { R } from "./report.js";

const SKIP = "ion-segment, ion-range, ion-toggle, input[type=range], textarea, ion-textarea, ion-datetime, " +
  ".leaflet-container, .no-swipe, ion-item-sliding, ion-modal, .report, ion-picker, ion-action-sheet, ion-alert, ion-popover, ion-refresher";
const EDGE = 14, LOCK = 8, GO = 70, FAST = 0.45;

const sideways = (el) => { // an element that scrolls sideways by itself
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const o = getComputedStyle(e).overflowX;
    if ((o === "auto" || o === "scroll") && e.scrollWidth > e.clientWidth + 2) return true;
  }
  return false;
};
const tabs = () => [...document.querySelectorAll("ion-tab-bar ion-tab-button")];

export function enableSwipe() {
  // Like flipping between pages on iPhone: as you drag, this tab's content moves with your finger and the next
  // tab's content comes in beside it; let go past a third of the way (or flick) and it settles on the next tab,
  // otherwise it springs back. The header and the tab bar stay where they are.
  let s = null;
  const W = () => window.innerWidth;
  const lastShown = {};
  const shown = () => document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden)");
  const remember = () => { const p = shown(); if (p?.dataset.tab) lastShown[p.dataset.tab] = p; };
  let watched = null;
  const watch = () => { // follow which page each tab shows (only the tab pages, so it stays cheap)
    const o = document.querySelector("ion-tabs ion-router-outlet");
    if (!o || o === watched) return; watched = o; remember();
    new MutationObserver((ms) => { if (ms.some((m) => m.type === "childList" || m.target.parentElement === o)) remember(); })
      .observe(o, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
  };
  const iv = setInterval(() => { watch(); if (watched) clearInterval(iv); }, 500);
  const pageOf = (tab) => (lastShown[tab]?.isConnected ? lastShown[tab] : null) || document.querySelector(`ion-tabs ion-router-outlet > .ion-page[data-tab="${tab}"]`);
  const contentOf = (pg) => pg?.querySelector(":scope > ion-content");
  const move = (el, x, ms = 0) => {
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.25, .9, .3, 1)` : "none";
    el.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
  };
  // show the neighbour tab under the finger without Ionic switching to it yet
  const saved = new Map();
  const keep = (el, k) => { const m = saved.get(el) || {}; if (!(k in m)) m[k] = [el.style.getPropertyValue(k), el.style.getPropertyPriority(k)]; saved.set(el, m); };
  const set = (el, k, v, imp = "") => { if (!el) return; keep(el, k); el.style.setProperty(k, v, imp); };
  const restore = (el) => { const m = el && saved.get(el); if (!m) return; for (const [k, [v, p]] of Object.entries(m)) v ? el.style.setProperty(k, v, p) : el.style.removeProperty(k); saved.delete(el); };
  const reveal = (pg) => {
    if (!pg) return;
    set(pg, "display", "flex", "important"); set(pg, "z-index", "0"); set(pg, "pointer-events", "none");
    set(pg.querySelector(":scope > ion-header"), "visibility", "hidden");
  };
  const unreveal = (pg) => { if (!pg) return; restore(pg); restore(pg.querySelector(":scope > ion-header")); };
  const clear = (st) => {
    for (const c of [st.cur, st.prevC, st.nextC]) if (c) { move(c, 0); c.style.transition = ""; }
    unreveal(st.prev); unreveal(st.next); restore(st.curPage);
  };

  // put a drag back where it started (a second finger, a cancelled touch)
  const springBack = (st) => {
    st.busy = true; st.busyAt = performance.now();
    move(st.cur, 0, 200); move(st.prevC, -W(), 200); move(st.nextC, W(), 200);
    setTimeout(() => { clear(st); if (s === st) s = null; }, 220);
  };
  document.addEventListener("touchstart", (e) => {
    if (s?.busy && performance.now() - s.busyAt < 1200) return;
    if (s?.busy) { clear(s); s = null; }
    if (s && s.dir === "x") { springBack(s); return; } // another finger came down mid-swipe
    watch();
    s = null;
    if (e.touches.length !== 1 || S.modal || R.html || document.getElementById("splash")) return;
    const t = e.touches[0];
    if (t.clientX < EDGE || t.clientX > W() - EDGE || !e.target.closest?.("ion-tabs") || e.target.closest("ion-tab-bar, ion-header") || e.target.closest(SKIP) || sideways(e.target)) return;
    s = { x: t.clientX, y: t.clientY, at: performance.now(), lastX: t.clientX, lastAt: performance.now(), v: 0, dir: null };
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!s || s.busy) return;
    if (e.touches.length !== 1) { if (s.dir === "x") springBack(s); else s = null; return; }
    const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, now = performance.now();
    if (!s.dir) {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
      s.dir = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (s.dir === "x") {
        const bs = tabs(), i = bs.findIndex((b) => b.classList.contains("tab-selected"));
        s.tabs = bs.map((b) => b.tab); s.i = i;
        s.curPage = document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden)");
        s.cur = contentOf(s.curPage);
        s.prev = i > 0 ? pageOf(s.tabs[i - 1]) : null; s.next = i < bs.length - 1 ? pageOf(s.tabs[i + 1]) : null;
        s.prevC = contentOf(s.prev); s.nextC = contentOf(s.next);
        set(s.curPage, "z-index", "1");
      }
    }
    if (s.dir !== "x" || !s.cur) return;
    s.v = (t.clientX - s.lastX) / Math.max(1, now - s.lastAt); s.lastX = t.clientX; s.lastAt = now;
    const side = dx < 0 ? "next" : "prev", has = !!s[side + "C"] || (side === "next" ? s.i < s.tabs.length - 1 : s.i > 0);
    const x = has ? dx : dx * 0.25; // past the first or last tab: it stretches a little
    move(s.cur, x);
    if (side === "next" && s.nextC) { reveal(s.next); unreveal(s.prev); move(s.nextC, x + W()); }
    if (side === "prev" && s.prevC) { reveal(s.prev); unreveal(s.next); move(s.prevC, x - W()); }
  }, { passive: true });

  const finish = (e) => {
    if (!s || s.busy) return;
    const st = s;
    if (st.dir !== "x" || !st.cur) { s = null; return; }
    const t = e.changedTouches?.[0], dx = (t ? t.clientX : st.lastX) - st.x, w = W();
    const j = st.i + (dx < 0 ? 1 : -1), ok = j >= 0 && j < st.tabs.length;
    const go = ok && (Math.abs(dx) > w * 0.3 || (Math.abs(st.v) > 0.35 && Math.sign(st.v) === Math.sign(dx) && Math.abs(dx) > 24));
    st.busy = true; st.busyAt = performance.now();
    // the time to settle follows how fast you flicked
    const left = go ? w - Math.abs(dx) : Math.abs(dx), ms = Math.round(Math.max(180, Math.min(380, left / Math.max(0.8, Math.abs(st.v)))));
    const incoming = dx < 0 ? st.nextC : st.prevC;
    if (!go) {
      move(st.cur, 0, ms); move(incoming, dx < 0 ? w : -w, ms);
      setTimeout(() => { clear(st); if (s === st) s = null; }, ms + 20);
      return;
    }
    move(st.cur, dx < 0 ? -w : w, ms); move(incoming, 0, ms);
    setTimeout(() => {
      const bs = tabs();
      bs[j]?.click();
      if (!incoming) {
        // that tab wasn't built yet: it slides in on its own
        clear(st); if (s === st) s = null;
        let n = 0; const late = () => { const c = contentOf(document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden)"));
          if ((!c || c === st.cur) && n++ < 30) return requestAnimationFrame(late);
          if (c && c !== st.cur) { move(c, dx < 0 ? w * 0.5 : -w * 0.5); void c.offsetWidth; requestAnimationFrame(() => move(c, 0, 260)); } };
        requestAnimationFrame(late);
        return;
      }
      // once Ionic shows the new tab (already in place), tidy up
      let n = 0;
      const done = () => {
        const now = document.querySelector("ion-tabs ion-router-outlet > .ion-page:not(.ion-page-hidden)");
        if (now === st.curPage && n++ < 40) return requestAnimationFrame(done);
        clear(st); if (s === st) s = null;
      };
      requestAnimationFrame(done);
    }, ms);
  };
  document.addEventListener("touchend", finish, { passive: true });
  // the phone took the touch away (a call, a notification pulled down): everything goes back where it was
  document.addEventListener("touchcancel", () => {
    if (!s || s.busy) return;
    const st = s;
    if (st.dir !== "x" || !st.cur) { s = null; return; }
    springBack(st);
  }, { passive: true });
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
