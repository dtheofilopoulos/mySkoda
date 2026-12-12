// v-longpress: hold a row for half a second (or right-click on a computer) for its menu. The tap that
// would follow is swallowed, so the row doesn't also open.
export const longpress = {
  mounted(el, b) {
    let t = null, x = 0, y = 0, fired = false;
    const go = (e) => { fired = true; navigator.vibrate?.(10); b.value?.(e); };
    el.addEventListener("touchstart", (e) => { fired = false; x = e.touches[0].clientX; y = e.touches[0].clientY; clearTimeout(t); t = setTimeout(() => go(e), 500); }, { passive: true });
    el.addEventListener("touchmove", (e) => { if (Math.hypot(e.touches[0].clientX - x, e.touches[0].clientY - y) > 10) clearTimeout(t); }, { passive: true });
    el.addEventListener("touchend", () => clearTimeout(t), { passive: true });
    el.addEventListener("touchcancel", () => clearTimeout(t), { passive: true });
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!fired) go(e); });
    el.addEventListener("click", (e) => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
    el.style.webkitTouchCallout = "none"; el.style.userSelect = "none";
  },
};
