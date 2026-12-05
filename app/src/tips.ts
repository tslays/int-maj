/**
 * First-game tips: a short note at the top of the table the first time
 * something new happens (your first throw, the first call offered, the first
 * result...). Each shows once on this device; "No more tips" stops them and
 * the guide's "Show tips again" brings them back. Review boards show none.
 */

import { openGuide } from "./guide.ts";
import { halfLimitBarred } from "./goulash-bar.ts";
import type { Action, StyleId } from "engine";
import { byStyle } from "./style-ui.ts";
import { $, $maybe, state, storage } from "./shared.ts";

const KEY = "int-maj.tips";
const PARAMS = new URLSearchParams(window.location.search);
const REVIEW = PARAMS.has("state");

function load(): { off: boolean; seen: string[] } {
  try {
    const saved = JSON.parse(storage()?.getItem(KEY) ?? "{}");
    return { off: saved?.off === true, seen: Array.isArray(saved?.seen) ? saved.seen : [] };
  } catch {
    return { off: false, seen: [] };
  }
}

const memory = load();

function save(): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Not stored: the tips may show again next time.
  }
}

/** Whether tips are on: false after "No more tips" until the guide shows them again. */
export function tipsOn(): boolean {
  return !memory.off;
}

/** A lesson's coach is speaking: no tip talks over it (`course.ts`). */
let held = false;
export function setTipsHeld(on: boolean): void {
  held = on;
  if (on) hideTip();
}

/** Whether the tip `id` would still show. */
export function tipPending(id: string): boolean {
  return !REVIEW && !held && !memory.off && !memory.seen.includes(id);
}

/** Whether the tip `id` has shown on this device (or been marked seen by a lesson). */
export function tipSeen(id: string): boolean {
  return memory.seen.includes(id);
}

/** A lesson just taught these: their first-game tips need not explain it again. */
export function markTipsSeen(ids: readonly string[]): void {
  const fresh = ids.filter((id) => !memory.seen.includes(id));
  if (fresh.length === 0) return;
  memory.seen.push(...fresh);
  save();
}

let bubble: HTMLElement | null = null;

export function hideTip(): void {
  if (bubble === null) return;
  const old = bubble;
  bubble = null;
  old.classList.add("tip-out");
  setTimeout(() => old.remove(), 220);
}

/**
 * Show the tip `id` (text, with an optional bold `title`) unless it has
 * shown before; it counts as seen at once. Returns whether it showed.
 */
/**
 * `guide`: a Guide button, to the guide's start or (a string) to that card.
 * `lesson`: a "Learn this (90 s)" link to that advanced lesson of the game's
 * style (`course.ts`), the first time the table meets its topic.
 */
export interface TipExtra {
  guide?: boolean | string;
  lesson?: string;
}

/** Opens an advanced lesson from a tip (`course.ts`); null until the course is installed. */
type OpenLesson = (style: string, lesson: string) => void;
let openLesson: OpenLesson | null = null;

export function setTipLessons(open: OpenLesson): void {
  openLesson = open;
}

export function showTip(id: string, text: string, title = "Tip", { guide = false, lesson }: TipExtra = {}): boolean {
  if (!tipPending(id)) return false;
  memory.seen.push(id);
  save();
  hideTip();
  const box = document.createElement("div");
  box.className = "tip";
  box.setAttribute("role", "status");
  const head = document.createElement("b");
  head.textContent = title;
  const body = document.createElement("p");
  body.textContent = text;
  const buttons = document.createElement("div");
  buttons.className = "tip-buttons";
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "tip-ok";
  ok.textContent = "Got it";
  ok.addEventListener("click", hideTip);
  const stop = document.createElement("button");
  stop.type = "button";
  stop.className = "tip-stop";
  stop.textContent = "No more tips";
  stop.addEventListener("click", () => {
    memory.off = true;
    save();
    hideTip();
  });
  buttons.append(stop);
  if (guide) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "tip-ok";
    open.textContent = "Guide";
    open.addEventListener("click", () => {
      hideTip();
      openGuide(typeof guide === "string" ? guide : undefined);
    });
    buttons.append(open);
  }
  const style = state.payload?.style;
  if (lesson !== undefined && openLesson !== null && style !== undefined && state.payload?.course === undefined) {
    const learn = document.createElement("button");
    learn.type = "button";
    learn.className = "tip-ok tip-learn";
    learn.textContent = "Learn this (90 s)";
    learn.addEventListener("click", () => {
      hideTip();
      openLesson?.(style, lesson);
    });
    buttons.append(learn);
  }
  buttons.append(ok);
  box.append(head, body, buttons);
  // The table must not take a tap meant for the tip.
  for (const type of ["pointerdown", "pointerup", "click", "touchstart"]) {
    box.addEventListener(type, (event) => event.stopPropagation());
  }
  document.body.append(box);
  bubble = box;
  return true;
}

/** Bring every tip back (the guide's "Show tips again"). */
export function tipsReset(): void {
  memory.off = false;
  memory.seen = [];
  save();
}

/**
 * The tip for a decision of yours: the first of those that apply which has
 * not shown yet, so a new tip comes with each of your first turns.
 */
export function tipForChoices(legal: readonly Action[], { callsOff }: { callsOff: boolean }): void {
  hideTip();
  const has = (test: (action: Action) => boolean) => legal.some(test);
  const candidates: [string, string, string, TipExtra?][] = [];
  if (has((a) => a.type === "Win" || (a.type === "Claim" && a.kind === "mahjong"))) {
    const word = state.payload?.style === "riichi" ? "Tsumo or Ron" : "Mah Jong";
    candidates.push(["win", `Your hand is complete. Tap ${word} to win it!`, "You can win"]);
  }
  if (has((a) => a.type === "BouquetChoice")) {
    candidates.push([
      "bouquet",
      "You have all four Seasons (or Flowers): a Bouquet. Decide now, it can't be changed. Collect takes 1,000 from each other player at once, and the four tiles then score nothing more. Keep holds them for three doubles if you win.",
      "A Bouquet",
    ]);
  }
  if (has((a) => a.type === "DeclareFishing")) {
    candidates.push([
      "fishing",
      "You are one tile from winning. Fishing announces it; the button names the hand you are fishing for, and the tiles shown are the ones you wait on. Don't announce keeps it to yourself. A faded tile wins only when you draw it yourself, not from a discard.",
      "Fishing",
      { lesson: "fishing" },
    ]);
  }
  if (has((a) => a.type === "GoulashExchange")) {
    candidates.push([
      "goulash",
      "The last hand was drawn, so before play everyone passes three tiles to a neighbour, three times. Tap three tiles, then Pass 3 tiles. The tiles you receive are marked in teal. No chows this hand, except in a special hand." +
        (halfLimitBarred(state.payload?.view?.excludedHands) ? " Half-limit hands, such as Crazy Chows, are barred this hand." : ""),
      "Goulash",
      { guide: "goulash", lesson: "goulash" },
    ]);
  }
  if (has((a) => a.type === "RequestReshuffle")) {
    candidates.push(["reshuffle", "If the deal gives you nothing to build on, Reshuffle asks for a new one.", "A poor deal?"]);
  }
  if (!callsOff && has((a) => a.type === "Claim" && a.kind !== "mahjong")) {
    candidates.push([
      "claim",
      "You can use the tile just thrown: each button shows the set it would make. Take it, or Pass to let it go.",
      "A call",
    ]);
  }
  if (!callsOff && has((a) => a.type === "ConcealedKong" || a.type === "AddedKong")) {
    const riichiTable = state.payload?.style === "riichi";
    candidates.push(["kong", `You have four alike: ${riichiTable ? "Kan" : "Kong"} declares them. Or throw a tile as usual.`, riichiTable ? "A kan" : "A kong"]);
  }
  // A style's own first-game tips (Singapore: `singaporeTips`) come before the general ones that apply.
  if (state.payload !== null) candidates.push(...byStyle(STYLE_TIPS, state.payload.style)(legal));
  if (has((a) => a.type === "Discard")) {
    candidates.push([
      "throw",
      "Tap a tile to lift it, tap it again to throw it.",
      "Your turn",
      { guide: "throw" },
    ]);
    // With a mouse there is likely a keyboard: say once that it plays too, after the first throw.
    if (!tipPending("throw") && window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches) {
      candidates.push([
        "keys",
        "Keys work too: ← → lift a tile, Enter throws it. ↑ reaches the buttons, Esc passes.",
        "Keyboard",
        { guide: "keyboard" },
      ]);
    }
    if ($maybe("#closest") !== null && !$("#closest").hidden) {
      candidates.push(["closest", "Top right: the hands your tiles are nearest to. Tap one to see it.", "Closest hands"]);
    }
    candidates.push(["discards", "Tap the middle of the table to see every discard large. Tap again to go back.", "Study the discards"]);
    candidates.push(["arrange", "Drag a tile sideways to arrange your hand your own way. Sort puts it back in order.", "Your hand"]);
  }
  for (const [id, text, title, extra] of candidates) {
    if (tipPending(id)) {
      showTip(id, text, title, extra);
      return;
    }
  }
}

/** Each style's own first-game tips for a decision at its table (Western has only the general ones). */
const STYLE_TIPS: Readonly<Record<StyleId, (legal: readonly Action[]) => [string, string, string, TipExtra][]>> = {
  western: () => [],
  singapore: singaporeTips,
  riichi: riichiTips,
};

/**
 * The Riichi tips: what a hand needs, on your first turn; riichi once you may
 * declare it; furiten once it holds; another player's riichi. Each opens its
 * card in the guide, and the last two their lesson of the advanced course.
 */
function riichiTips(legal: readonly Action[]): [string, string, string, TipExtra][] {
  const payload = state.payload;
  if (payload === null) return [];
  const tips: [string, string, string, TipExtra][] = [];
  if (legal.some((action) => action.type === "Discard")) {
    tips.push([
      "ri-aim",
      "Four sets and a pair, any suits, chiis welcome. A complete hand still needs a yaku to win: a closed hand ready to win can call Riichi for one.",
      "Riichi rules",
      { guide: "aim" },
    ]);
  }
  if (legal.some((action) => action.type === "Riichi")) {
    tips.push([
      "ri-riichi",
      "You are one tile from winning with a closed hand: Riichi costs 1,000 and locks your hand, but it is a yaku and doubles the dora below.",
      "Riichi",
      { guide: "riichi" },
    ]);
  }
  if (payload.view.styleTable?.furiten === true) {
    tips.push([
      "ri-furiten",
      "Furiten: a tile you wait on is in your own discards, or you let one go by. You can win only by drawing it yourself.",
      "Furiten",
      { guide: "furiten", lesson: "furiten" },
    ]);
  }
  // Another player in riichi: what is safe to throw now.
  const riichi = (payload.view.styleTable?.riichi ?? {}) as Record<string, unknown>;
  if (legal.some((action) => action.type === "Discard") && Object.keys(riichi).some((seat) => seat !== payload.seat)) {
    tips.push([
      "ri-opponent",
      "Another player has declared riichi and waits to win. A tile in their own discards can never win for them: it is the safest throw.",
      "A riichi against you",
      { guide: "reading", lesson: "reading" },
    ]);
  }
  return tips;
}

/**
 * The Singapore tips, for a decision at a Singapore table: what a hand needs
 * on your first turn, the instant payments once one has been made, and the
 * end of the wall once it is near. Each opens its card in the guide, and the
 * last two their lesson of the advanced course ("Learn this (90 s)").
 */
function singaporeTips(legal: readonly Action[]): [string, string, string, TipExtra][] {
  const payload = state.payload;
  if (payload === null) return [];
  const tips: [string, string, string, TipExtra][] = [];
  if (legal.some((action) => action.type === "Discard")) {
    const minTai = payload.view.styleOptions?.minTai === 2 || payload.view.styleOptions?.minTai === 3 ? payload.view.styleOptions.minTai : 1;
    tips.push([
      "sg-aim",
      `Four sets and a pair, any suits, chows welcome. To win, the hand needs at least ${minTai} tai: a dragon pung, your own wind, each animal and each flower of your number is 1.`,
      "Singapore rules",
      { guide: "singapore" },
    ]);
  }
  const instant = payload.view.ledger.find((entry) => entry.during === true);
  if (instant !== undefined) {
    // Its card and lesson follow what was paid first: a kong, or a bite or set of bonus tiles.
    const kong = instant.kind === "singapore:kong";
    tips.push([
      "sg-instant",
      "Bites, flower sets and kongs are paid the moment they happen, by each of the other three, whoever wins the hand.",
      "Instant payments",
      { guide: kong ? "instant" : "bites", lesson: kong ? "kongs" : "bites" },
    ]);
  }
  if (payload.wall.draws <= 10) {
    tips.push([
      "sg-wall",
      "The last 15 tiles are never drawn, and the counter leaves them out. This late, a tile nobody has seen yet can make you pay for a whole win.",
      "The end of the wall",
      { guide: "pay-all", lesson: "dead-wall" },
    ]);
  }
  return tips;
}

/* --------------------------------------------------------- first visit */

/**
 * The first visit on this device: the start screen marks How to play as the
 * place to begin. Counted once, when it is asked.
 */
export function firstVisit(): boolean {
  if (memory.seen.includes("welcome")) return false;
  memory.seen.push("welcome");
  save();
  return true;
}
