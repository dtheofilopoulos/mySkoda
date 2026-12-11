// Serves the Worker on http://localhost:8787 against the fake Škoda, for trying the app locally.
import http from "node:http";
import "./fake-skoda.mjs";
import worker from "../src/index.js";
import crypto from "node:crypto";
// NOTIFY=1 also offers notifications (in-memory KV, throwaway VAPID key)
const env = {};
if (process.env.NOTIFY) {
  const kv = new Map();
  env.NOTIFY = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  env.VAPID_JWK = JSON.stringify(crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }));
}
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request("http://localhost:8787" + req.url, { method: req.method, headers: req.headers, body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8787, () => console.log("fake bridge on :8787"));
