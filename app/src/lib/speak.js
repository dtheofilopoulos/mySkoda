// Spoken tips: the app's recommendations read out by the phone, which plays them through the car's speakers when
// the phone is connected (CarPlay or Bluetooth). Only while mySkoda is open on screen: a web app can't speak in the
// background (for that, iPhone can read the app's notifications aloud in CarPlay: Announce Notifications).
import { settings, save, safeJson } from "./store.js";

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;
export const speaking = () => settings.speak !== false && canSpeak();
export function setSpeak(on) { settings.speak = !!on; save(); if (!on && canSpeak()) speechSynthesis.cancel(); }

// iPhone only lets a page speak after a tap: the first tap anywhere unlocks it, quietly
if (canSpeak()) {
  const unlock = () => { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch { /* fine */ } document.removeEventListener("touchend", unlock, true); document.removeEventListener("click", unlock, true); };
  document.addEventListener("touchend", unlock, true); document.addEventListener("click", unlock, true);
}

const KEY = "myskoda.said";
/** Says it once (per key, within hours): the same tip isn't repeated each time the car's data comes in. */
export function say(text, key = text, hours = 3) {
  if (!speaking() || !text) return false;
  const said = safeJson(localStorage.getItem(KEY)), now = Date.now();
  if (said[key] && now - said[key] < hours * 36e5) return false;
  for (const k of Object.keys(said)) if (now - said[k] > 24 * 36e5) delete said[k];
  said[key] = now; try { localStorage.setItem(KEY, JSON.stringify(said)); } catch { /* full */ }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = navigator.language || "en-GB"; u.rate = 1;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
  return true;
}
