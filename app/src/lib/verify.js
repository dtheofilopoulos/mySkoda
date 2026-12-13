// A check that it's really you, before a command that opens the car or draws on its battery while it's parked and
// locked. With Face ID or Touch ID on this phone (a passkey that never leaves it), it asks for that; without, a plain
// confirmation. Unlocking always asks, and still needs the S-PIN on top (Škoda checks that one itself).
// A Shortcuts or Siri link goes through the same check: the app opens and asks before anything reaches the car.
import { alertController } from "@ionic/vue";
import { S, settings, save, toast } from "./store.js";

// what each command does to a parked, locked car, in a line
const WHY = {
  unlock: "Opens the car.",
  ac_start: "Runs the heating or air conditioning from the battery, about 1 to 3 kW while it's on.",
  camping_start: "Keeps the climate running from the battery for hours.",
  window_heating_start: "Heats the windows from the battery, about 1 to 2 kW.",
  aux_heating_start: "Runs the auxiliary heater.",
  ventilation_start: "Runs the fan from the battery.",
  honk_flash: "Sounds the horn and flashes the lights wherever the car is.",
  flash: "Flashes the lights wherever the car is.",
  wakeup: "Wakes the car's systems, which uses its small battery.",
};
export const guarded = (name) => name in WHY;
const WINDOW = 60e3; // one check covers the commands of the next minute (a scene, say)
let okUntil = 0;

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
// whether this phone has Face ID or Touch ID for web apps: known before the first tap, so the tap can go straight to it
let bio = false;
try { window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then((x) => { bio = !!x; }).catch(() => {}); } catch { /* none */ }
export const hasFaceId = () => bio;
// Face ID or Touch ID, with the passkey this phone keeps for mySkoda (the Face ID lock's, or one made for this)
function biometric() {
  const id = settings.faceId || settings.cmdKey;
  if (id) return navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)),
    allowCredentials: [{ type: "public-key", id: unb64u(id) }], userVerification: "required", timeout: 60000 } });
  return navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "mySkoda" },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "mySkoda car commands", displayName: "mySkoda" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000 } })
    .then((c) => { if (c) { settings.cmdKey = b64u(c.rawId); save(); } return c; });
}

/** Face ID, run straight from the tap. If it doesn't go through (cancelled, not recognised, or the phone wanted a
 *  fresh tap), one more chance from a button. Resolves true when it's you. */
export async function runFaceId(start, header = "Face ID didn't go through") {
  try { if (await start()) return true; } catch (e) { if (e?.name !== "NotAllowedError") { toast(e?.message || "Face ID isn't available.", "bad"); return false; } }
  let again = null;
  const a = await alertController.create({ header, buttons: [{ text: "Cancel", role: "cancel" },
    { text: "Try again", role: "confirm", handler: () => { again = start(); again.catch(() => {}); } }] });
  await a.present();
  if ((await a.onDidDismiss()).role !== "confirm" || !again) return false;
  try { return !!(await again); } catch { return false; }
}

/** Whether a command may go to the car: true after the check (or when none is needed), false if it was cancelled.
 *  Call it first thing after the tap, with nothing awaited before: the phone only lets Face ID start from a tap. */
export async function verifyCommand(name, label) {
  if (!guarded(name)) return true;
  const parked = !S.data?.connection?.inMotion, locked = S.data?.status?.locked !== false; // unknown counts as locked
  if (name !== "unlock" && !(parked && locked)) return true;
  if (name !== "unlock" && settings.verifyCmds === false) return true;
  if (name !== "unlock" && Date.now() < okUntil) return true; // unlocking asks every time
  let ok;
  if (bio) ok = await runFaceId(biometric);
  else {
    // no Face ID on this device: say what it will do, and ask
    const a = await alertController.create({ header: label, message: `${name === "unlock" ? "" : "The car is parked and locked. "}${WHY[name]} Only go on if you meant to.`,
      buttons: [{ text: "Cancel", role: "cancel" }, { text: "Go ahead", role: "confirm" }] });
    await a.present();
    ok = (await a.onDidDismiss()).role === "confirm";
  }
  if (ok) okUntil = Date.now() + WINDOW;
  return ok;
}
