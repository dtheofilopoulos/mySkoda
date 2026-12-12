// A medal as a picture to share (1080×1350), drawn on the phone from the medal on screen.
import { TIER_LABEL } from "./achieve.js";
import { A } from "./achieveRun.js";

export async function shareMedal(f, car) {
  const node = document.querySelector(".detail svg.medal");
  if (!node) throw new Error("Open the badge first.");
  const svg = node.cloneNode(true);
  svg.setAttribute("width", "620"); svg.setAttribute("height", "620"); svg.removeAttribute("style");
  const src = new XMLSerializer().serializeToString(svg).replace(/var\(--muted\)/g, "#8a96a8").replace(/var\(--surface2\)/g, "#1c2740")
    .replace(/class="track"/, 'fill="none" stroke="transparent"').replace(/class="prog"/g, 'fill="none" stroke-width="3" stroke-linecap="round"');
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("Couldn't draw the badge.")); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src); });
  const c = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 }), g = c.getContext("2d");
  const bg = g.createLinearGradient(0, 0, 1080, 1350); bg.addColorStop(0, "#0b1424"); bg.addColorStop(1, "#16284a"); g.fillStyle = bg; g.fillRect(0, 0, 1080, 1350);
  const glow = g.createRadialGradient(540, 560, 60, 540, 560, 520); glow.addColorStop(0, "rgba(120,170,255,.28)"); glow.addColorStop(1, "rgba(120,170,255,0)"); g.fillStyle = glow; g.fillRect(0, 0, 1080, 1350);
  g.drawImage(img, 230, 250, 620, 620);
  g.textAlign = "center"; g.fillStyle = "#fff"; g.font = "700 76px -apple-system, system-ui, sans-serif"; g.fillText(f.title, 540, 980);
  const metal = { bronze: "#e2a26b", silver: "#d6dde8", gold: "#ffd760", platinum: "#b9dcff" }[f.tier] || "#fff";
  g.fillStyle = metal; g.font = "600 52px -apple-system, system-ui, sans-serif"; g.fillText(`${TIER_LABEL[f.tier]} badge`, 540, 1060);
  g.fillStyle = "#9fb0c8"; g.font = "400 40px -apple-system, system-ui, sans-serif"; g.fillText(f.how(f.tiers[f.reached - 1]), 540, 1130);
  g.fillStyle = "#6f7f99"; g.font = "500 36px -apple-system, system-ui, sans-serif"; g.fillText(`${car}${A.m ? ` · level ${A.m.level}` : ""} · mySkoda`, 540, 1270);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  const file = new File([blob], `${f.title.replace(/[^\w]+/g, "-")}-${f.tier}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], text: `${TIER_LABEL[f.tier]} ${f.title} 🏅` });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name }); a.click();
}
