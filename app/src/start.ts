/**
 * The start screen: which mahjong, then what you can do in it.
 *
 * It has two steps (`start-styles.ts`): the styles, shown until the player
 * has picked one and again from Change style, and the picked style's home,
 * laid out at once as below.
 *
 * It opens over the table on every visit (a review board or a pinned seed go
 * straight to the table; a room link opens the room sheet over it) and again
 * from Main menu in Settings. A game in progress is dealt underneath and offered first as
 * Continue; otherwise the first card plays against the bots, with their level
 * beside it. Play with friends opens the room sheet, Learn & practice the
 * style's course and its drills (`practice.ts`, `course.ts`; the bots wait
 * meanwhile); the first Play vs bots of a style with a course offers the
 * course once (`offerCourse`). The row below opens
 * the guide, the index of all hands and the settings, as the table does.
 * On the first visit to a device How to play is marked as the place to begin.
 * While it is open the bots wait: the turn loop stops at its next step.
 */

import { openGuide } from "./guide.ts";
import { showInstallOffer } from "./install.ts";
import { openLegal } from "./legal.ts";
import { $, scores, state } from "./shared.ts";
import { openIndex } from "./handbook.ts";
import { gameStyle } from "./game-style.ts";
import { continueNote } from "./start-note.ts";
import { installStyleCards, newGameAsk, playLabel, showPickedStyle, stopBrowsing } from "./start-styles.ts";

/** What the start screen's choices do (`main.ts` fills them in). */
export interface StartHooks {
  onContinue(): void;
  onNewGame(): void;
  onFriends(): void;
  onPractice(): void;
  /** The one-time course offer before a first game of the style; true when it is shown (`course.ts`). */
  offerCourse?(style: string): boolean;
}

let hooks: StartHooks = { onContinue() {}, onNewGame() {}, onFriends() {}, onPractice() {} };

export function startOpen(): boolean {
  return !$("#start").hidden;
}

/**
 * Focus for keyboard play only: on a touch screen a focused button would
 * open with its ring drawn round it.
 */
export function focusForKeys(element: HTMLElement | null): void {
  if (element === null || window.matchMedia("(pointer: coarse)").matches) return;
  element.focus();
}

/**
 * Show the screen. `game` is true when a game of your own is on the table:
 * Continue then leads and the bots card starts a new one instead.
 */
export function showStart({ game, first = false }: { game: boolean; first?: boolean }): void {
  const resumable = game && state.payload !== null && !state.online;
  // A game saved before styles were picked shows which style its player plays.
  if (resumable && !gameStyle.chosen && state.payload !== null) gameStyle.set(state.payload.style ?? "western");
  stopBrowsing();
  showPickedStyle();
  $("#start-continue").hidden = !resumable;
  $("#start-new-confirm").hidden = true;
  $("#start-course-offer").hidden = true;
  if (resumable && state.payload !== null) $("#start-continue-note").textContent = continueNote(state.payload, scores());
  showPlay(resumable);
  showInstallOffer();
  // A first visit marks where to begin.
  $("#start-guide").classList.toggle("start-first", first);
  $("#start").hidden = false;
  document.body.classList.add("starting");
  focusStep(resumable);
}

/** The bots card names the picked style; over a game in progress it starts a new one. */
function showPlay(resumable: boolean): void {
  $("#start-play-label").textContent = playLabel(resumable);
  $("#start-play-note").textContent = resumable ? "Ends the game in progress" : "Three bots, on this device";
  const ask = newGameAsk(state.payload?.style);
  $("#start-new-q").textContent = ask.question;
  $("#start-new-ends").textContent = ask.ends;
}

function focusStep(resumable: boolean): void {
  if ($("#start").dataset.step === "styles") {
    focusForKeys(document.querySelector<HTMLElement>("#start-style-list [data-style] .style-head"));
    return;
  }
  focusForKeys(resumable ? $("#start-continue") : $("#start-play"));
}

export function hideStart(): void {
  $("#start").hidden = true;
  document.body.classList.remove("starting");
}

/** `next.onContinue`, `onNewGame`, `onFriends` and `onPractice` act on the choice. */
export function installStart(next: StartHooks): void {
  hooks = next;
  // The focus `showStart` gives is for keyboard play: its ring stays hidden until a key is pressed,
  // so a mouse or touch user never sees a button chosen for them.
  window.addEventListener("keydown", () => document.body.classList.add("keys-on"), true);
  window.addEventListener("pointerdown", () => document.body.classList.remove("keys-on"), true);
  $("#start-continue").addEventListener("click", () => {
    hideStart();
    hooks.onContinue();
  });
  // With a game to continue, a new one ends it, so it asks first.
  const askNew = (asking: boolean) => {
    $("#start-new-confirm").hidden = !asking;
  };
  $("#start-play").addEventListener("click", () => {
    if (!$("#start-continue").hidden) {
      askNew(true);
      $("#start-new-keep").focus();
      return;
    }
    // New to the style: the course is offered once, before the first game.
    if (hooks.offerCourse?.(gameStyle.id) === true) return;
    hideStart();
    hooks.onNewGame();
  });
  $("#start-new-keep").addEventListener("click", () => {
    askNew(false);
    $("#start-play").focus();
  });
  $("#start-new-go").addEventListener("click", () => {
    askNew(false);
    hideStart();
    hooks.onNewGame();
  });
  $("#start-friends").addEventListener("click", () => hooks.onFriends());
  $("#start-practice").addEventListener("click", () => {
    hideStart();
    hooks.onPractice();
  });
  // A style picked (or picked again): its home, with the play button naming it.
  installStyleCards(() => {
    const resumable = !$("#start-continue").hidden;
    $("#start-new-confirm").hidden = true;
    $("#start-course-offer").hidden = true;
    showPlay(resumable);
    focusStep(resumable);
  });
  $("#start-guide").addEventListener("click", openGuide);
  // The plain catalogue of every hand, never the state of a game waiting behind the start screen (#393).
  $("#start-hands").addEventListener("click", () => void openIndex({ fromGame: false }));
  $("#start-settings").addEventListener("click", () => $("#options").click());
  $("#start-notice").addEventListener("click", openLegal);
}
