// Face ID in place of typing the S-PIN (opt-in). Web apps can't reach Face ID directly, only through a passkey, so:
// a passkey on this phone is asked for a secret with its PRF extension, which it gives only after Face ID. That
// secret becomes an AES key, and the S-PIN is kept on this phone encrypted with it. The key itself is never kept:
// each unlock asks Face ID for it again. Without Face ID the stored S-PIN is unreadable. It never leaves the phone
// (not in backups, not in device sync) and the bridge still only sees it for the one command.
import { alertController } from "@ionic/vue";
import { settings, save, toast } from "./store.js";

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
export const vaultOn = () => !!settings.spinVault?.ct;
export async function vaultSupported() {
  try { return !!(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())); } catch { return false; }
}
// the passkey's secret for this salt, after Face ID; null if the passkey can't give one (no PRF)
async function secret(credId, salt) {
  const a = await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: "public-key", id: unb64u(credId) }],
    userVerification: "required", timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
  const out = a?.getClientExtensionResults?.()?.prf?.results?.first;
  return out ? new Uint8Array(out) : null;
}
const aesKey = async (raw, use) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", raw), "AES-GCM", false, [use]);

const NO_PRF = "This phone's passkeys can't keep a secret for web apps yet (it needs iOS 18 or later).";
async function store(spin, credId, salt, sec) {
  const iv = rnd(12), ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(sec, "encrypt"), new TextEncoder().encode(spin));
  settings.spinVault = { id: credId, salt: b64u(salt), iv: b64u(iv), ct: b64u(ct) }; save();
}
/** Set up, from Settings: the S-PIN, then Face ID (each passkey step starts from a tap on the alert, as the phone
 *  requires). Resolves true when it's set up, false if cancelled; throws with a reason it can't be. */
export async function enrollSpin() {
  const salt = rnd(32);
  let made = null;
  const a = await alertController.create({
    header: "Face ID for the S-PIN", message: "Your 4-digit S-PIN, once. It's kept on this phone, encrypted with a key only Face ID can give.", cssClass: "pin-alert",
    inputs: [{ name: "pin", type: "password", placeholder: "••••", attributes: { inputmode: "numeric", maxlength: 4, autocomplete: "off", pattern: "[0-9]*" } }],
    buttons: [{ text: "Cancel", role: "cancel" }, { text: "Set up Face ID", role: "confirm", handler: (d) => {
      if (!/^\d{4}$/.test(String(d?.pin || ""))) { toast("The S-PIN has 4 digits.", "bad"); return false; }
      made = { pin: String(d.pin), p: navigator.credentials.create({ publicKey: {
        challenge: rnd(32), rp: { name: "mySkoda" }, user: { id: rnd(16), name: "mySkoda S-PIN", displayName: "mySkoda S-PIN" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
        timeout: 60000, extensions: { prf: { eval: { first: salt } } } } }) };
      made.p.catch(() => {});
    } }],
  });
  await a.present();
  if ((await a.onDidDismiss()).role !== "confirm" || !made) return false;
  let cred;
  try { cred = await made.p; } catch (e) { if (e?.name === "NotAllowedError") return false; throw e; }
  if (!cred) return false;
  const x = cred.getClientExtensionResults?.()?.prf;
  if (x?.enabled === false) throw new Error(NO_PRF);
  const credId = b64u(cred.rawId);
  // some phones give the secret when the passkey is made; the others on its first use, one more Face ID
  let sec = x?.results?.first ? new Uint8Array(x.results.first) : null;
  if (!sec) {
    let got = null;
    const b = await alertController.create({ header: "One more Face ID", message: "To finish, Face ID once more.",
      buttons: [{ text: "Cancel", role: "cancel" }, { text: "Confirm with Face ID", role: "confirm", handler: () => { got = secret(credId, salt); got.catch(() => {}); } }] });
    await b.present();
    if ((await b.onDidDismiss()).role !== "confirm" || !got) return false;
    try { sec = await got; } catch (e) { if (e?.name === "NotAllowedError") return false; throw e; }
    if (!sec) throw new Error(NO_PRF);
  }
  await store(made.pin, credId, salt, sec);
  return true;
}
export function forgetSpin() { settings.spinVault = null; save(); }

/** The S-PIN after Face ID, from a tap on the alert; "type" if you'd rather type it; null if cancelled. */
export async function spinByFaceId(label, why = "") {
  const v = settings.spinVault; if (!v?.ct) return "type";
  let pending = null;
  const a = await alertController.create({
    header: label, message: `${why ? why + " " : ""}Face ID gives your S-PIN to this one command.`,
    buttons: [{ text: "Cancel", role: "cancel" }, { text: "Type the S-PIN", role: "type" },
      { text: "Confirm with Face ID", role: "confirm", handler: () => { pending = secret(v.id, unb64u(v.salt)); pending.catch(() => {}); } }],
  });
  await a.present();
  const r = await a.onDidDismiss();
  if (r.role === "type") return "type";
  if (r.role !== "confirm" || !pending) return null;
  try {
    const s = await pending; if (!s) throw new Error("no secret");
    const pin = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(v.iv) }, await aesKey(s, "decrypt"), unb64u(v.ct)));
    return /^\d{4}$/.test(pin) ? pin : "type";
  } catch (e) {
    if (e?.name === "NotAllowedError") return null; // Face ID cancelled or not recognised
    toast("Face ID couldn't open the S-PIN: type it this time. If it keeps happening, set it up again in Settings.", "bad");
    return "type";
  }
}
