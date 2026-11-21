/**
 * Putting the game on the home screen, and getting a phone to turn.
 *
 * On a phone the game is meant to be played full screen, from the Home
 * Screen. So in a phone's browser the start screen carries a "Play full
 * screen" card, marked as a passing step, that stays until the game is opened
 * from its icon: it cannot be dismissed. Show me how opens the install sheet
 * with the steps for this browser. A tablet and a computer play well in the
 * browser, so they get no card, only Install app in Settings. An installed
 * copy sees none of it.
 *
 * The turn-your-phone screen only asks to turn: an iPhone cannot be locked to
 * landscape by a web page, not even once installed, so it stays; after a
 * moment it adds how to switch off the orientation lock, for a phone that will
 * not turn.
 */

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

/** A phone, not a tablet: an iPhone, or an Android that says Mobile (its tablets do not). */
export function isPhone({ userAgent = "" }) {
  return /iPhone|iPod/.test(userAgent) || (/Android/.test(userAgent) && /Mobile/.test(userAgent));
}

/**
 * Whether the start screen shows the Play full screen card: on a phone that
 * has a guide to follow, that is, not yet installed. It cannot be put off;
 * opening the game from its icon is what makes it go.
 */
export function offerInstall(guide, phone) {
  return guide !== null && phone;
}

let offered = false;

/** The start screen's card, shown or hidden as `offerInstall` said. */
export function showInstallOffer() {
  const offer = document.querySelector("#start-app");
  if (offer !== null) offer.hidden = !offered;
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
  // A forced guide is a review: it shows the card on any screen.
  offered = GUIDES.includes(forced) || offerInstall(guide, isPhone(device()));

  const steps = card.querySelector(`[data-guide="${guide}"]`);
  const button = $("#install-now");
  steps.hidden = false;
  card.hidden = false;
  $("#install-open").hidden = false;

  $("#install-open").addEventListener("click", openSheet);
  $("#start-app-how").addEventListener("click", openSheet);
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
    offered = false;
    $("#install-open").hidden = true;
    $("#start-app").hidden = true;
  });
}

if (typeof document !== "undefined") mount();
