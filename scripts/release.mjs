// Copies the built app (app/dist) into docs/, which GitHub Pages serves, keeping the app files of the builds of the
// last 14 days. GitHub Pages lets browsers and its own servers keep a page for up to 10 minutes, so for a while after
// a release some phones still get the previous page; the files it names have to still be there, or the app can't
// start. docs/assets.json remembers which build needed which files, and when.
import { readdirSync, readFileSync, writeFileSync, rmSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname, dist = join(root, "app/dist"), docs = join(root, "docs");
const KEEP_DAYS = 14, now = Date.now();
const listAssets = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

let history = [];
try { history = JSON.parse(readFileSync(join(docs, "assets.json"), "utf8")).builds || []; } catch { /* first time */ }
// the build already in docs/ counts too, when it isn't in the history yet (the first release with this script)
const before = listAssets(join(docs, "assets"));
if (before.length && !history.length) history.push({ at: now, files: before });
const build = JSON.parse(readFileSync(join(dist, "build.json"), "utf8")).build;
history = history.filter((b) => now - b.at < KEEP_DAYS * 864e5 && b.build !== build);
history.push({ build, at: now, files: listAssets(join(dist, "assets")) });
const keep = new Set(history.flatMap((b) => b.files));

// everything but the app files is replaced by the new build
for (const f of readdirSync(docs, { withFileTypes: true })) if (f.name !== "assets") rmSync(join(docs, f.name), { recursive: true, force: true });
mkdirSync(join(docs, "assets"), { recursive: true });
for (const f of before) if (!keep.has(f)) rmSync(join(docs, "assets", f), { force: true });
cpSync(dist, docs, { recursive: true });
writeFileSync(join(docs, "assets.json"), JSON.stringify({ builds: history }));
console.log(`docs/: build ${build}, ${keep.size} app files kept from ${history.length} build${history.length > 1 ? "s" : ""} of the last ${KEEP_DAYS} days`);
