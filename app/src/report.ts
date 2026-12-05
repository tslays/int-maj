/**
 * Report a problem: asks for a note and posts the text built in the table
 * layer to the site's `/api/report`, which files it for the developers. With
 * no connection it offers the share sheet, or the clipboard, instead.
 */

import { BUILD } from "./build-info.ts";
import { closestHandsOn, pinnedHands } from "./hints.ts";
import { targetHintsShown } from "./hints-targets.ts";
import { handNames } from "./hand-names.ts";
import { hintStyle } from "./hint-style.ts";
import { discardLayout } from "./discard-layout.ts";
import { wallReserve } from "./wall-reserve.ts";
import { phoneDiscards } from "./phone-discards.ts";
import { tileNumbers } from "./tile-numbers.ts";
import { level } from "./level.ts";
import { houseRules } from "./options.ts";
import { openingPref } from "./opening.ts";
import { pace } from "./pace.ts";
import { MAX_PHOTOS, preparePhoto } from "./photo.ts";
import { $, state, toast } from "./shared.ts";
import { sound } from "./sound.ts";
import { sortPref } from "./sort-pref.ts";
import { tipsOn } from "./tips.ts";
import { appearance } from "./appearance.ts";
import { errorLog } from "./diagnostics.ts";
import { roomWhere } from "./online.ts";
import { practiceWhere } from "./practice.ts";
import { sgRules } from "./sg-rules.ts";
import { riichiRules } from "./riichi-rules.ts";
import { showWaits } from "./show-waits.ts";
import { tenbouLook } from "./tenbou-look.ts";
import { gameStyle } from "./game-style.ts";
import type { ReportDevice, ReportScreen, ReportSettings } from "engine";

const SEND_TIMEOUT_MS = 15000;
/** Below this much visible height (a landscape phone with its keyboard up) the sheet drops its small print. */
const TIGHT_HEIGHT = 240;

const sheet = $("#report-sheet");
const note = $<HTMLTextAreaElement>("#report-note");
const sendButton = $<HTMLButtonElement>("#report-send");
const shareButton = $<HTMLButtonElement>("#report-share");
const status = $("#report-status");
const photoInput = $<HTMLInputElement>("#report-photo-input");
const photoAdd = $("#report-photo-add");
const photoList = $("#report-photo-list");

let sending = false;
let closing: ReturnType<typeof setTimeout> | undefined;
/** The pictures to send with the report, in order: each its base64 JPEG and a preview address. */
let photos: { base64: string; url: string }[] = [];

/* The keyboard does not resize the page on an iPhone, it covers it: only the
   visual viewport says what is still in sight. The sheet is kept on exactly
   that part, so the note and Send stay above the keyboard in any orientation. */
function fitSheet(): void {
  const viewport = window.visualViewport;
  if (sheet.hidden || !viewport) return;
  sheet.style.setProperty("--report-top", `${viewport.offsetTop}px`);
  sheet.style.setProperty("--report-height", `${viewport.height}px`);
  sheet.classList.toggle("tight", viewport.height < TIGHT_HEIGHT);
}
window.visualViewport?.addEventListener("resize", fitSheet);
window.visualViewport?.addEventListener("scroll", fitSheet);

function say(text: string, bad = false): void {
  status.textContent = text;
  status.hidden = text === "";
  status.classList.toggle("bad", bad);
}

function openReport(): void {
  clearTimeout(closing);
  say("");
  shareButton.hidden = true;
  sendButton.disabled = false;
  sheet.hidden = false;
  fitSheet();
  note.focus();
}

function closeReport(): void {
  clearTimeout(closing);
  note.blur();
  sheet.hidden = true;
}

/* The look: a theme by name, or the six choices of a mix of one's own. */
function lookNow(): string {
  const theme = appearance.matchingBundle();
  if (theme !== null) return theme;
  return `felt ${appearance.felt.id}, backs ${appearance.back.id}, fronts ${appearance.front.id}, room ${appearance.room.id}, buttons ${appearance.accent.id}, faces ${appearance.faces.id}`;
}

/* Every choice the player has stored on this device, so a report shows the
   settings a bug happened under. The table prints them; it cannot see them. */
function settingsNow(): ReportSettings {
  return {
    botLevel: level.id,
    pace: pace.id,
    hintStyle: hintStyle.id,
    handNames: handNames.id,
    animations: openingPref.enabled,
    sound: !sound.muted,
    phoneDiscards: phoneDiscards.id,
    tileNumbers: tileNumbers.mode,
    discards: discardLayout.id,
    wallReserve: wallReserve.id,
    hints: closestHandsOn(),
    waits: showWaits.on,
    pointSticks: tenbouLook.id,
    nextStyle: gameStyle.id,
    tips: tipsOn(),
    sort: sortPref.on,
    calls: !state.callsOff,
    look: lookNow(),
    pinned: pinnedHands(),
    hintTargets: targetHintsShown(),
    rules: houseRules(),
    ...styleRulesNow(),
  };
}

/* The Rules tab of the style in play (or, with no game, the one chosen for
   the next): Singapore's or Riichi's choices; Western's are `rules`. */
function styleRulesNow(): Pick<ReportSettings, "styleRules" | "styleRulesFor"> {
  const style = state.payload?.style ?? gameStyle.id;
  if (style === "riichi") return { styleRules: riichiRules.styleOptions(), styleRulesFor: "riichi" };
  return { styleRules: sgRules.rules, styleRulesFor: "singapore" };
}

/* Where the tester is: the report's replay is this device's own game, so a
   room, Practice or a review board must say that it is somewhere else. */
function screenNow(): ReportScreen {
  const room = roomWhere();
  if (room !== null) {
    const view = state.payload?.view;
    return {
      kind: "room",
      code: room.code,
      ...(room.seat === null ? {} : { seat: room.seat }),
      ...(view === undefined
        ? {}
        : { hand: view.handNumber, phase: view.phase, round: view.prevailingWind, dealer: view.dealer }),
    };
  }
  const drill = practiceWhere();
  if (drill !== null) return { kind: "practice", style: drill.style, drill: drill.drill };
  const review = new URLSearchParams(window.location.search).get("state");
  if (review !== null) return { kind: "review", scenario: review };
  return { kind: "game" };
}

/* The panels open over the table, by the names a tester would use; Settings
   is left out, as Report is always sent from it. */
const PANELS: readonly (readonly [string, string])[] = [
  ["#result", "result"],
  ["#start", "start screen"],
  ["#hand-index", "hand index"],
  ["#hand-detail", "hand detail"],
  ["#closest", "hints"],
  ["#help-sheet", "help"],
  ["#room-sheet", "room sheet"],
];

function panelsNow(): string[] {
  return PANELS.filter(([selector]) => {
    const element = document.querySelector<HTMLElement>(selector);
    return element !== null && !element.hidden;
  }).map(([, name]) => name);
}

function deviceNow(): ReportDevice {
  const viewport = window.visualViewport;
  const width = Math.round(viewport?.width ?? window.innerWidth);
  const height = Math.round(viewport?.height ?? window.innerHeight);
  const installed =
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    viewport: `${width}x${height}`,
    pixelRatio: Math.round((window.devicePixelRatio || 1) * 100) / 100,
    orientation: width > height ? "landscape" : "portrait",
    installed,
    language: navigator.language || "unknown",
  };
}

/* The report text is built in the table layer (`api.report`). */
function reportText(): string | null {
  if (state.api === null) return null;
  return state.api.report({
    version: BUILD.version,
    build: BUILD.id,
    userAgent: navigator.userAgent,
    note: note.value,
    settings: settingsNow(),
    screen: screenNow(),
    panels: panelsNow(),
    device: deviceNow(),
    errors: errorLog.entries(),
  });
}

/** The photos on the sheet: a thumbnail of each, with its own Remove, and Add until the report is full. */
function showPhotos(): void {
  photoList.replaceChildren(
    ...photos.map((item, index) => {
      const figure = document.createElement("div");
      figure.className = "report-photo-item";
      const picture = document.createElement("img");
      picture.src = item.url;
      picture.alt = `Photo ${index + 1} to send`;
      const remove = document.createElement("button");
      remove.className = "ghost";
      remove.type = "button";
      remove.innerHTML = "<span>Remove</span>";
      remove.setAttribute("aria-label", `Remove photo ${index + 1}`);
      remove.addEventListener("click", () => removePhoto(index));
      figure.append(picture, remove);
      return figure;
    }),
  );
  photoAdd.hidden = photos.length >= MAX_PHOTOS;
  photoAdd.querySelector("span")!.textContent =
    photos.length === 0 ? "Add a photo (optional)" : `Add a photo (${photos.length} of ${MAX_PHOTOS})`;
}

function clearPhotos(): void {
  for (const item of photos) URL.revokeObjectURL(item.url);
  photos = [];
  showPhotos();
}

function removePhoto(index: number): void {
  URL.revokeObjectURL(photos[index]!.url);
  photos.splice(index, 1);
  showPhotos();
  say("");
}

/** The pictures the tester chose, made small enough to send; a refusal says why. */
async function choosePhotos(): Promise<void> {
  const files = Array.from(photoInput.files ?? []);
  photoInput.value = "";
  if (files.length === 0) return;
  say("Preparing the photo...");
  let refused = 0;
  let full = false;
  for (const file of files) {
    // The room is checked again after each picture is made: Add stays up while the last ones are prepared.
    if (photos.length >= MAX_PHOTOS) {
      full = true;
      break;
    }
    const prepared = await preparePhoto(file);
    if (prepared === null) {
      refused += 1;
      continue;
    }
    if (photos.length >= MAX_PHOTOS) {
      full = true;
      break;
    }
    photos.push({ base64: prepared.base64, url: URL.createObjectURL(prepared.blob) });
    showPhotos();
  }
  if (refused > 0) {
    say(
      refused === 1
        ? "That is not a picture the report can take, even made smaller."
        : `${refused} of those are not pictures the report can take, even made smaller.`,
      true,
    );
  } else if (full) {
    say(`A report takes at most ${MAX_PHOTOS} photos, so the rest were not added.`, true);
  } else {
    say("");
  }
}

/**
 * Post the report, with the picture when there is one. Resolves to the answer:
 * the server's own refusal (with its `error`), or null when it did not arrive.
 */
/** The site's answer to a report: sent (with its issue number), or refused and why; null when it could not be reached. */
interface ReportAnswer {
  ok: boolean;
  number?: number;
  error?: string;
}

async function post(text: string): Promise<ReportAnswer | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SEND_TIMEOUT_MS);
  try {
    const body = photos.length === 0 ? { report: text } : { report: text, photos: photos.map((item) => item.base64) };
    const response = await fetch("api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    if (!response.ok) {
      const refusal = (await response.json().catch(() => ({}))) as { error?: unknown };
      return { ok: false, error: typeof refusal.error === "string" ? refusal.error : "" };
    }
    return (await response.json()) as ReportAnswer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function send(): Promise<void> {
  if (sending) return;
  const text = reportText();
  if (text === null) {
    say("There is no game to report yet.", true);
    return;
  }
  sending = true;
  sendButton.disabled = true;
  shareButton.hidden = true;
  say("Sending...");
  const answer = await post(text);
  sending = false;
  sendButton.disabled = false;
  if (sheet.hidden) {
    // Closed while it was on its way: say how it ended where it can be seen.
    toast(answer?.ok ? "Report sent. Thank you." : "The report could not be sent.");
    if (answer?.ok) {
      note.value = "";
      clearPhotos();
    }
    return;
  }
  if (answer?.ok) {
    note.value = "";
    clearPhotos();
    note.blur();
    say(typeof answer.number === "number" ? `Sent as report #${answer.number}. Thank you.` : "Sent. Thank you.");
    closing = setTimeout(closeReport, 2200);
    return;
  }
  // A refusal from the site says what to fix (a photo too large, say); a lost connection does not.
  if (answer?.error) {
    say(`It could not be sent: ${answer.error}.`, true);
  } else {
    say("It could not be sent. Check your connection and tap Send again, or share it as a message.", true);
  }
  shareButton.hidden = false;
}

/* The way out when the site cannot be reached: the share sheet, which needs
   this tap's activation, or else the clipboard. */
async function share(): Promise<void> {
  const text = reportText();
  if (text === null) return;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: `int-maj report ${BUILD.id}`, text });
      closeReport();
      return;
    } catch (error) {
      if ((error as { name?: string } | null)?.name === "AbortError") return; // the tester closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    closeReport();
    toast("Report copied. Paste it into your message.");
  } catch {
    say("Could not share or copy the report.", true);
  }
}

$("#report").addEventListener("click", openReport);
$("#report-close").addEventListener("click", closeReport);
sheet.addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeReport();
});
sendButton.addEventListener("click", send);
shareButton.addEventListener("click", share);
photoAdd.addEventListener("click", () => photoInput.click());
photoInput.addEventListener("change", () => void choosePhotos());
showPhotos();
note.addEventListener("keydown", (event) => {
  // The note is one line, so the keyboard's return key sends it.
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    void send();
  }
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeReport();
});
