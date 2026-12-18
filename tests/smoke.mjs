/* global axe */
// End-to-end smoke test of the built app against the fake Škoda, in Chromium and WebKit (Safari's engine), on three
// phone sizes. It opens every tab and every sheet and checks: no script errors, nothing wider than the screen, the
// top bar's buttons clear of the car's name, and the climate dial whole (labels shown, − and + clear of the number).
// Run: `npm run build` in app/, then `npm test` here. BROWSERS=chromium,webkit (default) picks the engines.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
import "../worker/test/serve.mjs"; // the bridge, on :8787, talking to the fake Škoda

const DIST = fileURLToPath(new URL(process.env.DIST || "../app/dist/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
await new Promise((ok) => http.createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  try { const body = await readFile(join(DIST, path.endsWith("/") ? path + "index.html" : path)); res.writeHead(200, { "Content-Type": TYPES[extname(path)] || (path.endsWith("/") ? "text/html" : "application/octet-stream") }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(8800, ok));

const APP = "http://localhost:8800/";
const SETTINGS = { hideInstall: true, url: "http://localhost:8787", apiKey: "KEY1", vin: "TMBJB9NY0RF000001", carName: "Elroq", plate: "XTH9737", batteryKwh: "77", theme: "dark" };
let themeTurn = 0; // the light theme in one browser, the dark one in the other
const SHEETS = ["settings", "about", "details", "plan", "reports", "insights", "notify", "limits", "docs", "maint", "share", "cars", "sync", "medals", "whatsnew", "shortcuts", "account", "find", "club"];
const TABS = ["home", "climate", "charging", "charging/timers", "charging/locations", "charging/history", "location", "planner", "planner?view=driven"];
const SIZES = [[320, 568], [390, 844], [430, 932]];
const json = (b) => ({ status: 200, body: JSON.stringify(b), headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
const fails = [];
const fail = (where, what) => { fails.push(`${where}: ${what}`); console.log("  ✗ " + what); };

for (const name of (process.env.BROWSERS || "chromium,webkit").split(",")) {
  const browser = await pw[name].launch();
  for (const [w, h] of SIZES) {
    const tag = `${name} ${w}×${h}`; console.log(tag);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: name === "chromium" });
    // nothing leaves the machine: the outside services answer from here
    await ctx.route(/^https:\/\/(?!localhost)/, (r) => {
      const u = r.request().url();
      if (u.includes("open-meteo")) return r.fulfill(json({ hourly: { time: [], temperature_2m: [], precipitation_probability: [], weather_code: [] } }));
      if (u.includes("nominatim")) return r.fulfill(json([]));
      if (u.includes("overpass")) return r.fulfill(json({ elements: [] }));
      if (u.includes("osrm") || u.includes("routing.openstreetmap")) return r.fulfill(json({ routes: [] }));
      return r.fulfill({ status: 200, body: "", headers: { "content-type": "text/plain" } });
    });
    const theme = w === 390 ? (themeTurn++ % 2 ? "light" : "dark") : "dark";
    await ctx.addInitScript((s) => { if (!sessionStorage.getItem("seeded")) { localStorage.clear(); localStorage.setItem("myskoda.settings", JSON.stringify(s)); sessionStorage.setItem("seeded", "1"); } }, { ...SETTINGS, theme });
    // a badge celebration covers the screen until tapped: kept out of the way here
    await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = ".celebrate{display:none!important}"; document.head.appendChild(st); }));
    const page = await ctx.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    const settle = (ms = 1200) => page.waitForTimeout(ms);
    const check = async (where) => {
      if (errors.length) { fail(`${tag} ${where}`, "script error: " + errors.splice(0).join(" · ").slice(0, 200)); }
      const wide = await page.evaluate(() => { const W = innerWidth; return [...document.querySelectorAll(".ion-page:not(.ion-page-hidden) ion-content *, ion-modal.show-modal ion-content *")]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 2 && !e.closest(".hero-img, .lmap, .leaflet-container, .hscroll, .chips, .lmap-top, ion-segment, .rail, iframe") && getComputedStyle(e).position !== "fixed"; })
        .slice(0, 3).map((e) => String(e.className?.baseVal ?? e.className ?? e.tagName).slice(0, 40)); });
      if (wide.length) fail(`${tag} ${where}`, "wider than the screen: " + wide.join(", "));
      // accessibility (axe): once per screen, on the middle size, in both themes over the run
      if (w === 390) {
        await page.addScriptTag({ content: AXE });
        const v = await page.evaluate(async () => { const root = document.querySelector("ion-modal.show-modal") || document.querySelector(".ion-page:not(.ion-page-hidden)");
          const r = await axe.run(root, { resultTypes: ["violations"], rules: { region: { enabled: false } } });
          return r.violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => `${x.id} (${x.nodes[0]?.target.join(" ")})`); });
        if (v.length) fail(`${tag} ${where}`, "accessibility: " + v.join("; "));
      }
    };
    await page.goto(APP + "#/home"); await settle(2500);
    for (const t of TABS) {
      await page.goto(APP + "#/" + t); await settle();
      await check(t);
      // the top bar: the left and right buttons clear of the car's name
      const clash = await page.evaluate(() => { const hd = [...document.querySelectorAll("ion-header")].find((x) => x.getBoundingClientRect().height && !x.closest(".ion-page-hidden"));
        const ti = hd?.querySelector(".app-title, ion-title"); if (!ti) return null; const T = ti.querySelector(".title-name")?.getBoundingClientRect() || ti.getBoundingClientRect();
        return [...hd.querySelectorAll("ion-buttons ion-button")].map((b) => b.getBoundingClientRect()).some((b) => b.width && b.right > T.left + 1 && b.left < T.right - 1 && b.bottom > T.top && b.top < T.bottom); });
      if (clash) fail(`${tag} ${t}`, "a top-bar button runs into the title");
    }
    // the climate dial
    await page.goto(APP + "#/climate"); await settle(1500);
    const dial = await page.evaluate(() => {
      const d = [...document.querySelectorAll(".cd")].find((x) => x.getBoundingClientRect().width); if (!d) return { missing: true };
      const box = (s) => d.querySelector(s)?.getBoundingClientRect();
      const shown = (s) => { const b = box(s); return !!b && b.width > 4 && b.height > 4; };
      const over = (a, b) => a && b && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
      return { labels: [".lbl", ".t", ".win small", ".pm.minus", ".pm.plus"].filter((s) => !shown(s)), clash: over(box(".t"), box(".pm.plus")) || over(box(".t"), box(".pm.minus")) || over(box(".win"), box(".row")), u: getComputedStyle(d).getPropertyValue("--u") };
    });
    if (dial.missing) fail(`${tag} climate`, "no climate dial");
    else { if (dial.labels.length) fail(`${tag} climate`, "dial parts not shown: " + dial.labels.join(" ")); if (dial.clash) fail(`${tag} climate`, "dial parts overlap"); }
    // and after a half-degree step
    const plus = page.locator(".cd .pm.plus").first(); if (await plus.count()) { await plus.click(); await settle(500);
      const c2 = await page.evaluate(() => { const d = [...document.querySelectorAll(".cd")].find((x) => x.getBoundingClientRect().width); const a = d.querySelector(".t").getBoundingClientRect(), p = d.querySelector(".pm.plus").getBoundingClientRect(), m = d.querySelector(".pm.minus").getBoundingClientRect(); return a.right > p.left + 1 || a.left < m.right - 1; });
      if (c2) fail(`${tag} climate`, "the temperature runs under − or + after a half-degree step"); }
    for (const s of SHEETS) {
      await page.goto(APP + "#/charging"); await settle(400);
      await page.goto(APP + "#/home?open=" + s); await settle(1500);
      const title = await page.evaluate(() => { const t = document.querySelector("ion-modal.show-modal ion-title"); return t ? t.textContent.trim() : null; });
      if (!title) fail(`${tag} sheet ${s}`, "didn't open");
      await check("sheet " + s);
      await page.evaluate(() => document.querySelectorAll("ion-modal.show-modal").forEach((m) => m.dismiss())); await settle(500);
    }
    await ctx.close();
  }
  await browser.close();
}
console.log(fails.length ? `\n${fails.length} problem(s):\n` + fails.join("\n") : "\nAll clear.");
process.exit(fails.length ? 1 : 0);
