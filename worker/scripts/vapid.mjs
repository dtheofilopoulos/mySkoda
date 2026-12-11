// Makes the VAPID key for notifications. `node scripts/vapid.mjs`, then paste the line it prints into
// `npx wrangler secret put VAPID_JWK` (or Cloudflare dashboard › Worker › Settings › Variables and secrets, type Secret).
import crypto from "node:crypto";
const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
console.log(JSON.stringify(privateKey.export({ format: "jwk" })));
