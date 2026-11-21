/**
 * Putting the game on the home screen, and getting a phone to turn.
 *
 * In a phone's browser the start screen asks once, calmly: a small "Play full
 * screen" card with Show me how and Not now. Not now is remembered; Install
 * app stays in the start screen's links and in Settings for later. Show me how
 * opens the install sheet with the steps for this browser. An installed copy
 * (and a computer) never sees any of it.
 *
 * The turn-your-phone screen only asks to turn: an iPhone cannot be locked to
 * landscape by a web page, not even once installed, so it stays; after a
 * moment it adds how to switch off the orientation lock, for a phone that will
 * not turn.
 */

import { storedString } from "./prefs.js";

/** Set once "Not now" is tapped on the start screen's install card. */
export const INSTALL_LATER_KEY = "int-maj.install-later";

/** "ios", "android" or null: which phone this is, installed or not. */
export function phoneKind({ userAgent = "", platform = "", maxTouchPoints = 0 }) {
  // An iPad says it is a Mac; only its touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return null;
}

/**
 * Which guide fits this browser, or null for none:
 * "ios" and "android" can install; the "-webview" kinds are a page opened
 * inside another app (a chat or a social feed), which cannot.
 */
export function installGuide({ userAgent = "", platform = "", maxTouchPoints = 0, standalone = false }) {
  if (standalone) return null;
  const kind = phoneKind({ userAgent, platform, maxTouchPoints });
  if (kind === "ios") return /Safari\//.test(userAgent) ? "ios" : "ios-webview";
  if (kind === "android") return /; wv\)/.test(userAgent) ? "android-webview" : "android";
  return null;
}

const GUIDES = ["ios", "ios-webview", "android", "android-webview"];

/**
 * Whether the start screen offers the install card: only where there is a
 * guide to give, and only until Not now has been tapped. `later` is the
 * stored answer (any value means Not now).
 */
export function offerInstall(guide, later) {
  return guide !== null && later === null;
}

const later = storedString(INSTALL_LATER_KEY);
let guideShown = null;

/** The start screen's card, shown or hidden as `offerInstall` says. */
export function showInstallOffer() {
  const offer = document.querySelector("#start-app");
  if (offer !== null) offer.hidden = !offerInstall(guideShown, later.read());
}

const $ = (selector) => document.querySelector(selector);

function device() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
  };
}

function openSheet() {
  $("#install-sheet").hidden = false;
  $("#install-close").focus();
}

function closeSheet() {
  $("#install-sheet").hidden = true;
}

function mount() {
  const card = $("#install");
  if (card === null) return;

  const kind = phoneKind(device());
  if (kind !== null) $(`#rotate-lock [data-lock="${kind}"]`).hidden = false;
  else $('#rotate-lock [data-lock="other"]').hidden = false;

  // `?install=ios|android|...` shows one guide on any phone, for review.
  const forced = new URLSearchParams(location.search).get("install");
  const guide = GUIDES.includes(forced) ? forced : installGuide(device());
  if (guide === null) return;
  guideShown = guide;

  const steps = card.querySelector(`[data-guide="${guide}"]`);
  const button = $("#install-now");
  steps.hidden = false;
  card.hidden = false;
  $("#install-open").hidden = false;

  $("#install-open").addEventListener("click", openSheet);
  $("#start-app-how").addEventListener("click", openSheet);
  $("#start-app-later").addEventListener("click", () => {
    later.write("1");
    $("#start-app").hidden = true;
    $("#start-install").focus();
  });
  // A page inside another app cannot install: the card says where to go instead.
  if (guide === "ios-webview" || guide === "android-webview") {
    const browser = guide === "ios-webview" ? "Safari" : "Chrome";
    $("#start-app-note").textContent = `Open this page in ${browser} to put the game on your Home Screen, where it plays full screen.`;
  }
  $("#install-close").addEventListener("click", closeSheet);
  $("#install-sheet").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) closeSheet();
  });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || $("#install-sheet").hidden) return;
      event.stopImmediatePropagation(); // the Settings sheet under it stays open
      closeSheet();
    },
    true,
  );

  // Android's browser can install in one tap once it offers to; until it
  // does (or where it never does), the written steps stay.
  let offer = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    if (guide !== "android") return;
    event.preventDefault();
    offer = event;
    button.hidden = false;
    steps.hidden = true;
  });
  button.addEventListener("click", async () => {
    if (offer === null) return;
    const asked = offer;
    offer = null; // an offer can be used once
    button.hidden = true;
    steps.hidden = false;
    await asked.prompt();
  });
  window.addEventListener("appinstalled", () => {
    closeSheet();
    card.hidden = true;
    guideShown = null;
    $("#install-open").hidden = true;
    $("#start-install").hidden = true;
    $("#start-app").hidden = true;
  });
}

if (typeof document !== "undefined") mount();
