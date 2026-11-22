/**
 * Putting the game on the home screen, and getting a phone to turn.
 *
 * On a phone or tablet the game is meant to be played full screen, from the
 * Home Screen. So in their browsers the start screen carries a "Play full
 * screen" card, marked as a passing step, that stays until the game is opened
 * from its icon: it cannot be dismissed. Show me how opens the install sheet
 * with the steps for this browser. The first time the start screen shows on
 * such a device, the same sheet opens by itself, once, with I'll do that
 * later to put it away: most players tap straight into a game and would
 * otherwise meet the table small, between the browser's bars. After their
 * first finished hand against the bots it opens once more, before the next
 * deal, when they have just seen the table that size. The sheet says how much
 * room full screen adds on this screen, points an iPhone or iPad at Safari's
 * bar, and inside another app's browser offers to open the page in Safari or
 * Chrome, or to copy its link. A computer has
 * the browser's own full screen and room enough, so it gets no card; an
 * installed copy sees none.
 *
 * The turn-your-phone screen only asks to turn: an iPhone cannot be locked to
 * landscape by a web page, not even once installed, so it stays; after a
 * moment it adds how to switch off the orientation lock, for a phone that will
 * not turn.
 */

import { storedString } from "./prefs.ts";

/** "ios", "android" or null: which phone this is, installed or not. */
/** What the page can tell about the device. */
export interface DeviceInfo {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}

export type InstallGuide = "ios" | "ios-webview" | "android" | "android-webview";

export function phoneKind({ userAgent = "", platform = "", maxTouchPoints = 0 }: DeviceInfo): "ios" | "android" | null {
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
export function installGuide({ userAgent = "", platform = "", maxTouchPoints = 0, standalone = false }: DeviceInfo): InstallGuide | null {
  if (standalone) return null;
  const kind = phoneKind({ userAgent, platform, maxTouchPoints });
  if (kind === "ios") return /Safari\//.test(userAgent) ? "ios" : "ios-webview";
  if (kind === "android") return /; wv\)/.test(userAgent) ? "android-webview" : "android";
  return null;
}

const GUIDES: readonly InstallGuide[] = ["ios", "ios-webview", "android", "android-webview"];
const isGuide = (value: string | null): value is InstallGuide => (GUIDES as readonly (string | null)[]).includes(value);

/**
 * Whether the start screen shows the Play full screen card: wherever there is
 * a guide to follow, that is, a phone or tablet not yet installed (never a
 * computer). It cannot be put off; opening the game from its icon makes it go.
 */
export function offerInstall(guide: InstallGuide | null): boolean {
  return guide !== null;
}

/** Set once the install sheet has opened by itself on this device. */
export const INSTALL_ASKED_KEY = "int-maj.install-asked";

/**
 * Whether the install sheet opens by itself: on a device offered the card that
 * has not been shown the sheet this way before. Storage that cannot be read
 * counts as not asked, so it may come again on the next visit.
 */
export function askInstallFirst(
  guide: InstallGuide | null,
  asked: { read(): string | null } = storedString(INSTALL_ASKED_KEY),
): boolean {
  return offerInstall(guide) && asked.read() === null;
}

/** Set once the install sheet has opened again after a first hand. */
export const INSTALL_ASKED_AGAIN_KEY = "int-maj.install-asked-again";

/**
 * How much more of the screen full screen gives the table, in percent rounded
 * to fives, or null below ten (not worth saying). `screen` is the whole
 * display, the same area either way round; `inner` is what the page has now.
 */
export function fullScreenGain({
  innerWidth,
  innerHeight,
  screenWidth,
  screenHeight,
}: {
  innerWidth: number;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
}): number | null {
  const now = innerWidth * innerHeight;
  if (!(now > 0)) return null;
  const gain = Math.round(((screenWidth * screenHeight) / now - 1) * 20) * 5;
  return gain >= 10 ? gain : null;
}

/**
 * Where to send a page inside another app: Android opens Chrome with an
 * intent link; iOS 17 and later open Safari with its x-safari- scheme.
 */
export function openInBrowserUrl(guide: InstallGuide | null, href: string): string | null {
  const url = new URL(href);
  if (guide === "android-webview") {
    // The intent's own `#Intent` must be the only fragment: the page's is left off.
    return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;end`;
  }
  if (guide === "ios-webview") return `x-safari-${url.href}`;
  return null;
}

let offered = false;
let firstAsk = false;
let guideShown: InstallGuide | null = null;
let whenClosed: (() => void) | null = null;

/** The install sheet's elements; `mount` runs only on a page that has them. */
const $ = <E extends HTMLElement = HTMLElement>(selector: string): E => document.querySelector<E>(selector)!;

/** Chrome's offer to install the app, held until the player asks for it. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

/**
 * The start screen's card, shown or hidden as `offerInstall` said; the first
 * time on a device that is offered it, the install sheet opens over it.
 */
export function showInstallOffer(): void {
  const offer = document.querySelector<HTMLElement>("#start-app");
  if (offer !== null) offer.hidden = !offered;
  if (!firstAsk) return;
  firstAsk = false;
  storedString(INSTALL_ASKED_KEY).write("yes");
  openSheet({ later: true });
}

/**
 * After the first finished hand on a device that is offered the card, the
 * sheet opens once more; resolves when it is closed (at once if it does not
 * open), so the next deal does not play under it.
 */
export function askInstallAgain(): Promise<void> {
  if (!offered || guideShown === null) return Promise.resolve();
  const asked = storedString(INSTALL_ASKED_AGAIN_KEY);
  if (asked.read() !== null) return Promise.resolve();
  asked.write("yes");
  return new Promise<void>((resolve) => {
    whenClosed = resolve;
    openSheet({ later: true, again: true });
  });
}

function device(): DeviceInfo {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

/**
 * `later` adds I'll do that later, for the sheet that opened by itself;
 * `again` leads with the line for after a first hand.
 */
function openSheet({ later = false, again = false }: { later?: boolean; again?: boolean } = {}): void {
  $("#install-later").hidden = !later;
  $("#install-again").hidden = !again;
  // Measured as it opens: the browser's bars differ upright and sideways.
  const gain = fullScreenGain({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: screen.width,
    screenHeight: screen.height,
  });
  $("#install-gain").hidden = gain === null || guideShown?.endsWith("-webview") === true;
  if (gain !== null) $("#install-gain").textContent = `About ${gain}% more table on this screen.`;
  $("#install-sheet").hidden = false;
  // The card opens at its top, also when focus goes to a button lower down.
  $("#install-body").scrollTop = 0;
  $(later ? "#install-later" : "#install-close").focus({ preventScroll: true });
}

function closeSheet(): void {
  $("#install-sheet").hidden = true;
  const resolve = whenClosed;
  whenClosed = null;
  resolve?.();
}

/** The page's link to the clipboard, or selected in a box where that is refused. */
async function copyLink(): Promise<void> {
  const done = $("#install-copy span");
  try {
    await navigator.clipboard.writeText(location.href);
    done.textContent = "Link copied";
  } catch {
    const box = $<HTMLInputElement>("#install-link");
    box.value = location.href;
    box.hidden = false;
    box.select();
    done.textContent = "Copy the link below";
  }
}

function mount(): void {
  const card = document.querySelector<HTMLElement>("#install");
  if (card === null) return;

  const kind = phoneKind(device());
  if (kind !== null) $(`#rotate-lock [data-lock="${kind}"]`).hidden = false;
  else $('#rotate-lock [data-lock="other"]').hidden = false;

  // `?install=ios|android|...` shows one guide on any phone, for review.
  const forced = new URLSearchParams(location.search).get("install");
  const guide = isGuide(forced) ? forced : installGuide(device());
  if (guide === null) return;
  offered = offerInstall(guide);
  // A review link (`?install=`) shows the guide without spending the first ask.
  firstAsk = forced === null && askInstallFirst(guide);
  guideShown = guide;
  $("#install-sheet").dataset.guide = guide;

  const steps = card.querySelector<HTMLElement>(`[data-guide="${guide}"]`)!;
  const button = $("#install-now");
  steps.hidden = false;
  card.hidden = false;
  $("#install-open").hidden = false;

  $("#install-open").addEventListener("click", () => openSheet());
  $("#start-app-how").addEventListener("click", () => openSheet());
  // A page inside another app cannot install: the card says where to go instead.
  if (guide === "ios-webview" || guide === "android-webview") {
    const browser = guide === "ios-webview" ? "Safari" : "Chrome";
    $("#start-app-note").textContent = `Open in ${browser} to add it to your Home Screen.`;
    const open = $<HTMLAnchorElement>("#install-browser");
    open.href = openInBrowserUrl(guide, location.href) ?? "";
    open.querySelector("span")!.textContent = `Open in ${browser}`;
    $("#install-webview").hidden = false;
    $("#install-copy").addEventListener("click", () => void copyLink());
  }
  $("#install-close").addEventListener("click", closeSheet);
  $("#install-later").addEventListener("click", closeSheet);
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
  let offer: InstallPromptEvent | null = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    if (guide !== "android") return;
    event.preventDefault();
    offer = event as InstallPromptEvent;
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
