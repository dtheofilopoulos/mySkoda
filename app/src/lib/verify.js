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
async function canBiometric() {
  try { return !!(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())); } catch { return false; }
}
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

/** Whether a command may go to the car: true after the check (or when none is needed), false if it was cancelled. */
export async function verifyCommand(name, label) {
  if (!guarded(name)) return true;
  const parked = !S.data?.connection?.inMotion, locked = S.data?.status?.locked !== false; // unknown counts as locked
  if (name !== "unlock" && !(parked && locked)) return true;
  if (name !== "unlock" && settings.verifyCmds === false) return true;
  if (name !== "unlock" && Date.now() < okUntil) return true; // unlocking asks every time
  const bio = await canBiometric();
  let pending = null;
  const a = await alertController.create({
    header: label,
    message: `${name === "unlock" ? "" : "The car is parked and locked. "}${WHY[name]}${bio ? "" : " Only go on if you meant to."}`,
    buttons: [{ text: "Cancel", role: "cancel" },
      // the passkey sheet has to start from the tap itself, or the phone won't show it
      { text: bio ? "Confirm with Face ID" : "Confirm", role: "confirm", handler: () => { if (bio) { pending = biometric(); pending.catch(() => {}); } } }],
  });
  await a.present();
  const r = await a.onDidDismiss();
  if (r.role !== "confirm") return false;
  if (pending) {
    try { if (!(await pending)) return false; }
    catch (e) { if (e?.name !== "NotAllowedError") toast(e?.message || "Couldn't check it's you.", "bad"); return false; }
  }
  okUntil = Date.now() + WINDOW;
  return true;
}
