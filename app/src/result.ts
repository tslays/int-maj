/**
 * The result card after a hand and the final standings after the last one.
 */

import { familiar } from "./familiar.ts";
import { handNames, winReason } from "./hand-names.ts";
import { houseRules } from "./options.ts";
import { bookPages } from "./pages.ts";
import { askInstallAgain } from "./install.ts";
import { playExchange } from "./exchange.ts";
import { openingPref } from "./opening.ts";
import { pace } from "./pace.ts";
import { explainSettlement } from "./settlement.ts";
import { singaporeFace } from "./result-singapore.ts";
import { riichiFace, riichiTitle } from "./result-riichi.ts";
import { westernFace, type FaceInput, type FaceSheet, type ResultFace } from "./result-face.ts";
import { byStyle, styleUi } from "./style-ui.ts";
import { sound } from "./sound.ts";
import { barredIcon, heldBarredLine, heldBarredWin, openBarredNote } from "./barred-mark.ts";
import { statsHand } from "./stats.ts";
import { counterLabel, counterSet, countersFor, isChips, isTenbou, lookOf, payable, stickColor } from "./sticks.ts";
import { drawTenbou } from "./tenbou-dom.ts";
import { tenbouLook } from "./tenbou-look.ts";
import { showTip } from "./tips.ts";
import { courseProgress } from "./course-progress.ts";
import { discardFrom, rankSeats, winnerLine } from "./standings.ts";
import { tileOrder } from "./tiles.ts";
import { askNextHand, isOnline } from "./online.ts";
import type { MeldState, OutcomePayload, Seat, StyleId, Wind } from "engine";
import { columnsOf } from "./meld-shape.ts";
import { columnNodes } from "./meld-dom.ts";
import type { ScoreRow } from "./exchange.ts";
import { $, type ApplyAnswer, board, faceChip, onTable, request, scores, seatName, state, storage, toast, WIND_NAME } from "./shared.ts";

/** What the result card asks of the table (`main.ts`). */
export interface ResultHooks {
  callOut(seat: Seat, word: string, hold?: number): Promise<void>;
  apply: ApplyAnswer;
  run(): Promise<void>;
  hideChoices(): void;
  newGame(): Promise<void>;
}

let callOut: ResultHooks["callOut"] = async () => {};
let apply: ApplyAnswer = async () => {};
let run: ResultHooks["run"] = async () => {};
let hideChoices: ResultHooks["hideChoices"] = () => {};
let newGame: ResultHooks["newGame"] = async () => {};

/** The turn loop's pieces this screen needs (owned by main.js). */
export function installResult(hooks: ResultHooks): void {
  ({ callOut, apply, run, hideChoices, newGame } = hooks);
}

export async function showOutcome(): Promise<void> {
  const outcome = onTable().outcome;
  if (outcome === null) return;
  if ($("#result").dataset.hand === board.handId) return;
  $("#result").dataset.hand = String(board.handId);
  hideChoices();
  // Reloaded on the final standings: go straight back to them.
  if (outcome.gameOver && standingsOpen() === board.handId) {
    renderStandings();
    return;
  }
  // A lesson's hand is the coach's, not a game: it is not counted.
  if (onTable().course === undefined) statsHand({
    mode: state.online ? "online" : "bots",
    style: onTable().style,
    result: outcome.kind !== "win" || outcome.winner === null ? "drawn" : outcome.winner === onTable().seat ? "you" : "other",
    gameOver: outcome.gameOver === true,
    hands: onTable().view.handNumber,
  });
  if (outcome.kind === "win" && outcome.winner !== null) {
    sound.cue(outcome.winner === onTable().seat ? (onTable().style === "riichi" ? "riichiWin" : "win") : "lose");
    // Riichi calls the win by how it was made: Tsumo from the wall, Ron on a discard.
    await callOut(outcome.winner, onTable().style === "riichi" ? (outcome.selfDrawn ? "Tsumo" : "Ron") : "Mah Jong", 1100);
  } else {
    sound.cue("drawn");
    await callOut(onTable().view.dealer, "Drawn", 900);
  }
  // A hand of a real game played to a result: after a few, Learn & practice suggests the advanced course.
  if (onTable().course === undefined) courseProgress.countHand(onTable().style);
  renderOutcome(outcome);
  byStyle(RESULT_STYLES, onTable().style).tip(outcome);
}

/** What the result screen does in each style's own way. */
interface ResultStyle {
  /** The style's face of the result: its big figure, where it came from, the full sheet. */
  face(input: FaceInput): ResultFace;
  /** The first-results tip for the style. */
  tip(outcome: OutcomePayload): void;
  /** The card's title for a win, when the hand has no name of its own (Riichi: its limit, or han and fu). */
  title?(outcome: OutcomePayload): string | null;
}

const RESULT_STYLES: Readonly<Record<StyleId, ResultStyle>> = {
  western: {
    face: westernFace,
    tip(outcome) {
      // The first special-hand win at a Western table: what that is, with its lesson.
      if (outcome.kind === "win" && outcome.tier !== null && outcome.tier !== "calculate" && outcome.patternName !== null) {
        const shown = showTip("special",
          `${outcome.patternName} is a special hand: a set pattern that scores by its tier, not by sets and doubles. Tap a seat to see who paid what.`,
          "A special hand",
          { lesson: "special" },
        );
        if (shown) return;
      }
      showTip("result", "Tap a seat to see who paid what, and why.", "The result");
    },
  },
  riichi: {
    face: riichiFace,
    title: riichiTitle,
    tip(outcome) {
      // A hand that ends with no winner: the ready players' payment and the dealer's repeat, with their lesson.
      if (outcome.kind !== "win") {
        const shown = showTip("ri-draw",
          "No winner this hand. When the wall runs out, the players one tile from winning share 3,000 points from the others, and a ready dealer deals again.",
          "A drawn hand",
          { lesson: "draws" },
        );
        if (shown) return;
      }
      showTip("ri-result", "Tap a seat to see who paid what, and why. The score sheet shows each yaku, the dora and the payments.", "The result", { lesson: "han-fu" });
    },
  },
  singapore: {
    face: (input) => singaporeFace(input),
    tip() {
      showTip("sg-result", "Tap a seat to see who paid what, and why. The bites, sets and kongs paid during the hand stand, whether it was won or drawn.", "The result", {
        lesson: "tai",
      });
    },
  },
};

function renderOutcome(outcome: OutcomePayload): void {
  const panel = $("#result");
  const card = document.createElement("div");
  card.className = "result-card";
  const main = document.createElement("div");
  main.className = "result-main";
  const side = document.createElement("div");
  side.className = "result-side";
  const win = outcome.kind === "win" && outcome.winner !== null;
  // A hand the player built is a hand they know: the panel leans away from it.
  if (win && outcome.winner === onTable().seat && styleUi(onTable().style).catalogue) familiar.recordBuilt(outcome.patternId);

  // Who won and how, in one quiet line over the hand's name.
  const head = document.createElement("p");
  head.className = "result-kicker";
  head.textContent = win
    ? `Hand ${onTable().view.handNumber} · ${seatName(outcome.winner!)} ${outcome.winner === onTable().seat ? "win" : "wins"} · ${
        outcome.selfDrawn ? "self-drawn" : `on ${discardFrom(outcome.from!, onTable().seat, seatName)}`
      }`
    : `Hand ${onTable().view.handNumber} · drawn`;
  const title = document.createElement("h2");
  // A style with hand names (Singapore): the hand by the name the player chose (Settings, Hand names).
  const handTitle = byStyle(RESULT_STYLES, onTable().style).title?.(outcome) ?? outcome.patternName ?? "Mah Jong";
  title.textContent = win ? (styleUi(onTable().style).handNames ? handNames.label(outcome.patternId, handTitle) : handTitle) : "Drawn hand";
  main.append(head, title);
  if (!win) {
    const reason = document.createElement("p");
    reason.className = "result-reason";
    reason.textContent = outcome.reason.charAt(0).toUpperCase() + outcome.reason.slice(1);
    main.append(reason);
  }
  if (win) main.append(winningTiles(outcome));
  main.append(...otherHands(outcome));
  // You held a complete hand the Goulash bar left out: say so here, the question "why no Mah Jong?" answered (#393).
  const heldBarred = win && outcome.winner === onTable().seat ? null : heldBarredWin(`${state.payload?.game ?? ""}:${onTable().view.handNumber}`);
  if (heldBarred !== null) {
    const line = document.createElement("p");
    line.className = "result-barred";
    line.innerHTML = barredIcon();
    const why = document.createElement("button");
    why.type = "button";
    why.className = "result-barred-why";
    why.textContent = "Why?";
    why.addEventListener("click", () => openBarredNote({ hand: heldBarred.name, scoringWhen: heldBarred.scoringWhen }));
    line.append(heldBarredLine(heldBarred), why);
    main.append(line);
  }

  // The style's own face: its big figure, where it came from, and the full sheet behind one button.
  const face = faceOf(outcome);
  if (face.callout !== null) {
    const callout = document.createElement("p");
    callout.className = "result-callout";
    callout.textContent = face.callout;
    main.append(callout);
  }
  const glance = document.createElement("div");
  glance.className = "result-glance";
  if (face.figure !== null || face.chips.length > 0) glance.append(faceRow(face));
  if (face.about !== null) {
    const about = document.createElement("p");
    about.className = "result-about";
    about.textContent = face.about;
    glance.append(about);
  }
  main.append(glance);
  if (face.sheet !== null) {
    const sheet = sheetOf(face.sheet);
    sheet.hidden = true;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "result-sheet-open";
    open.setAttribute("aria-expanded", "false");
    const label = () => {
      open.replaceChildren(
        Object.assign(document.createElement("span"), { textContent: sheet.hidden ? face.sheet!.title : "Back to summary" }),
        Object.assign(document.createElement("span"), { className: "result-chevron", textContent: sheet.hidden ? "›" : "‹" }),
      );
    };
    label();
    // The sheet takes the summary's place, so the card keeps its size.
    open.addEventListener("click", () => {
      sheet.hidden = !sheet.hidden;
      glance.hidden = !sheet.hidden;
      open.setAttribute("aria-expanded", String(!sheet.hidden));
      label();
    });
    main.append(open, sheet);
  }
  // Singapore's payments name the hand in English ("Sequence Hand, 4 tai"); show the chosen name instead.
  const settled =
    styleUi(onTable().style).handNames
      ? {
          ...outcome,
          ledger: outcome.ledger.map((entry) => ({ ...entry, reason: winReason(entry.reason, outcome.patternId, outcome.patternName, handNames.id) })),
        }
      : outcome;
  const account = explainSettlement({
    outcome: settled,
    you: onTable().seat,
    dealer: onTable().view.dealer,
    name: seatName,
    fishing: onTable().view.fishing.map((entry) => entry.seat),
    cite: true,
    style: onTable().style,
  });
  if (face.payLine !== null) {
    const pay = document.createElement("p");
    pay.className = "result-payline";
    pay.textContent = face.payLine;
    side.append(pay);
  }
  const table = document.createElement("div");
  table.className = "result-scores";
  const totals = scores();
  const rows: Partial<Record<Seat, ScoreRow & { row: HTMLButtonElement }>> = {};
  for (const entry of onTable().table) {
    const seatBox = document.createElement("div");
    seatBox.className = "result-seat";
    // By default only the result: the change in green or red, and the total.
    // Tapping a seat opens its payments, each with the reason for it.
    const row = document.createElement("button");
    row.type = "button";
    row.className = "result-row";
    row.setAttribute("aria-expanded", "false");
    const delta = outcome.totals[entry.seat] ?? 0;
    const name = document.createElement("span");
    name.textContent = `${WIND_NAME[entry.wind] ?? entry.wind}${entry.seat === onTable().seat ? " (you)" : ""}`;
    const change = document.createElement("span");
    change.className = delta > 0 ? "gain" : delta < 0 ? "loss" : "";
    change.textContent = delta === 0 ? "±0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString("en")}`;
    const total = document.createElement("span");
    total.className = "total";
    total.textContent = totals[entry.seat].toLocaleString("en");
    row.append(name, change, total);
    rows[entry.seat] = { row, change, total };
    if (outcome.winner === entry.seat) row.classList.add("is-winner");

    const why = document.createElement("ul");
    why.className = "result-why";
    why.hidden = true;
    for (const line of account[entry.seat]) {
      const item = document.createElement("li");
      item.className = `why-${line.dir}`;
      const text = document.createElement("span");
      text.className = "why-text";
      text.textContent = line.text;
      item.append(text);
      if (line.points > 0) item.append(stickChips(line.points));
      if (line.why) {
        const reason = document.createElement("span");
        reason.className = "why-reason";
        reason.textContent = line.why;
        item.append(reason);
      }
      why.append(item);
    }
    row.addEventListener("click", () => {
      const open = why.hidden;
      for (const other of table.querySelectorAll<HTMLElement>(".result-row")) other.setAttribute("aria-expanded", "false");
      for (const other of table.querySelectorAll<HTMLElement>(".result-why")) other.hidden = true;
      why.hidden = !open;
      row.setAttribute("aria-expanded", String(open));
    });
    seatBox.append(row, why);
    table.append(seatBox);
  }
  side.append(table);
  // Short facts about the table (who deals next, payments during the hand): a footnote to the seats.
  if (face.badges.length > 0) {
    const badges = document.createElement("p");
    badges.className = "result-badges";
    for (const text of face.badges) badges.append(Object.assign(document.createElement("span"), { textContent: text }));
    side.append(badges);
  }

  let exchange: ReturnType<typeof playExchange> | null = null;

  const next = document.createElement("button");
  next.type = "button";
  next.className = "act act-win result-next";
  next.textContent = outcome.gameOver ? "Final standings" : "Next hand";
  next.addEventListener("click", async () => {
    exchange?.finish();
    if (outcome.gameOver) {
      standingsOpen(board.handId);
      renderStandings();
      return;
    }
    panel.hidden = true;
    panel.replaceChildren();
    // At a room the next hand comes when everyone has asked.
    if (isOnline()) {
      askNextHand();
      return;
    }
    // After a first hand in a phone's browser, the install steps come once more, before the deal.
    await askInstallAgain();
    state.busy = true;
    try {
      await apply(await request("/api/next", { game: onTable().game, houseRules: houseRules() }), { animated: false, opening: true });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      state.busy = false;
    }
    void run();
  });
  // The two ways on share one row at the foot of the card: the quiet link, then the button.
  const actions = document.createElement("div");
  actions.className = "result-actions";
  // Playing a hand again would take back the other players' turns. A lesson's
  // hand is played once and its coach leads on, so it has neither button.
  const lesson = onTable().course !== undefined;
  if (!isOnline() && !lesson) actions.append(againLink(panel));
  if (!lesson) actions.append(next);
  side.append(actions);
  card.append(main, side);
  panel.replaceChildren(card);
  panel.hidden = false;

  // The counters are thrown across the table, over the card, from each payer
  // to the receiver; a tap anywhere skips to the end, and Settings › Table
  // animations › Skip leaves them out.
  const before = Object.fromEntries(
    onTable().table.map((entry) => [entry.seat, totals[entry.seat] - (outcome.totals[entry.seat] ?? 0)]),
  ) as Record<Seat, number>;
  // Singapore: the instant payments already flew as chips during the hand, so
  // the rows start with them and only the settlement is thrown.
  const set = counterSet(onTable().style, tenbouLook.id);
  const already: Partial<Record<Seat, number>> = {};
  if (isChips(set)) {
    for (const entry of outcome.ledger) {
      if (entry.during !== true || entry.points === null) continue;
      already[entry.to] = (already[entry.to] ?? 0) + entry.points;
      already[entry.from] = (already[entry.from] ?? 0) - entry.points;
    }
  }
  exchange = playExchange({
    host: panel,
    rows,
    ledger: isChips(set) ? outcome.ledger.filter((entry) => entry.during !== true) : outcome.ledger,
    before,
    deltas: outcome.totals,
    side: (seat) => board.rel(seat),
    set,
    already,
    animate: openingPref.enabled,
    scale: (ms) => pace.scale(ms),
    onLand: (value, pan) => sound.cue(isChips(set) ? "chip" : "stick", { value, pan }),
    onKnock: () => sound.cue("stickKnock"),
  });
}

/** The style's face of this result (`result-face.ts`, `result-singapore.ts`). */
function faceOf(outcome: OutcomePayload): ResultFace {
  const input = {
    outcome,
    dealer: onTable().view.dealer,
    name: seatName,
    cite: true,
    pages: bookPages(outcome.patternPages),
  };
  return byStyle(RESULT_STYLES, onTable().style).face(input);
}

/** A Riichi set in its own shape: the called tile sideways on the side it came from, a closed kan's ends face down. `apart` leaves a little room before it, after the closed tiles. */
function calledGroup(meld: MeldState, owner: Seat, apart: boolean): HTMLElement {
  const span = document.createElement("span");
  span.className = `result-group meld${apart ? " meld-first" : ""}`;
  span.append(...columnNodes(columnsOf(meld, owner)));
  return span;
}

/**
 * A row holding Riichi sets keeps every tile one size, however the sets lie: the
 * tile width is what the row's width leaves after the gaps, shared out over the
 * row's tile-widths (a sideways tile is wider, an added kan's pair is one tile long).
 */
function sizeShapedRow(row: HTMLElement): void {
  const chips = row.querySelectorAll(".chip").length;
  const turned = row.querySelectorAll(".meld-turn").length;
  const stacks = row.querySelectorAll(".meld-stack").length;
  const groups = row.querySelectorAll(".result-group").length;
  const units = chips + 0.3636 * turned - 1.3636 * stacks;
  row.classList.add("shaped");
  row.style.setProperty("--units", units.toFixed(3));
  row.style.setProperty("--fixed", `${chips * 2 + groups * 8 + 16}px`);
}

/**
 * The winning hand in one row, in the winning combination's own groups when
 * it has them (a mixed chow stays together), its melds after; the winning
 * tile is marked.
 */
function winningTiles(outcome: OutcomePayload): HTMLElement {
  const tiles = document.createElement("div");
  tiles.className = "result-tiles";
  let marked = false;
  const group = (keys: readonly string[]) => {
    const span = document.createElement("span");
    span.className = "result-group";
    for (const key of keys) {
      const chip = faceChip(key);
      if (!marked && key === outcome.winningTile) {
        chip.classList.add("is-winning-tile");
        marked = true;
      }
      span.append(chip);
    }
    tiles.append(span);
  };
  if (outcome.hand !== null) {
    for (const keys of outcome.arrangement ?? [[...outcome.hand].sort((a, b) => tileOrder(a) - tileOrder(b))]) group(keys);
  }
  const called = styleUi(onTable().style).calledMelds;
  for (const meld of outcome.melds ?? []) {
    if (called && outcome.winner !== null) tiles.append(calledGroup(meld, outcome.winner, outcome.hand !== null));
    else group(meld.tiles);
  }
  if (outcome.hand === null && outcome.winningTile) {
    marked = false;
    group([outcome.winningTile]);
  }
  if (called) sizeShapedRow(tiles);
  return tiles;
}

/**
 * The hands the result shows besides the winner's: the other winners of a
 * discard won on by several, or the ready hands shown at a drawn hand
 * (Riichi). Each is labelled with its seat.
 */
function otherHands(outcome: OutcomePayload): HTMLElement[] {
  const shown = (outcome.hands ?? []).filter((hand) => outcome.kind !== "win" || hand.seat !== outcome.winner);
  return shown.map((hand) => {
    const box = document.createElement("div");
    box.className = "result-other";
    box.append(Object.assign(document.createElement("small"), { textContent: outcome.kind === "win" ? `${seatName(hand.seat)} also ${hand.seat === onTable().seat ? "win" : "wins"}` : `${seatName(hand.seat)} ${hand.seat === onTable().seat ? "show" : "shows"} a ready hand` }));
    const tiles = document.createElement("div");
    tiles.className = "result-tiles";
    const group = (keys: readonly string[], winning: string | null) => {
      const span = document.createElement("span");
      span.className = "result-group";
      let marked = false;
      for (const key of keys) {
        const chip = faceChip(key);
        if (!marked && key === winning) {
          chip.classList.add("is-winning-tile");
          marked = true;
        }
        span.append(chip);
      }
      tiles.append(span);
    };
    group([...hand.tiles].sort((a, b) => tileOrder(a) - tileOrder(b)), hand.winningTile);
    const called = styleUi(onTable().style).calledMelds;
    for (const meld of hand.melds) {
      if (called) tiles.append(calledGroup(meld, hand.seat, hand.tiles.length > 0));
      else group(meld.tiles, null);
    }
    if (called) sizeShapedRow(tiles);
    box.append(tiles);
    return box;
  });
}

/** The big figure and its chips, side by side. */
function faceRow(face: ResultFace): HTMLElement {
  const row = document.createElement("div");
  row.className = "result-face";
  if (face.figure !== null) {
    const figure = document.createElement("div");
    figure.className = "result-figure";
    // The number and its unit stay together on one line; the note goes under them.
    const amount = document.createElement("span");
    amount.className = "result-amount";
    const value = document.createElement("strong");
    value.textContent = face.figure.value;
    const unit = document.createElement("span");
    unit.className = "result-unit";
    unit.textContent = face.figure.unit;
    amount.append(value, unit);
    figure.append(amount);
    if (face.figure.note) {
      const note = document.createElement("span");
      note.className = "result-figure-note";
      note.textContent = face.figure.note;
      figure.append(note);
    }
    row.append(figure);
  }
  if (face.chips.length > 0) {
    const chips = document.createElement("ul");
    chips.className = "result-facts";
    // A long list takes two columns, so the block stays short.
    if (face.chips.length >= 7) chips.dataset.many = "";
    // Tile slots only where some row shows a tile (Western doubles show none).
    if (face.chips.some((entry) => entry.tile !== null)) chips.dataset.tiles = "";
    for (const entry of face.chips) {
      const item = document.createElement("li");
      if (entry.quiet) item.className = "is-quiet";
      // Every row keeps a tile's slot, so the words line up whether or not it shows one.
      const slot = document.createElement("span");
      slot.className = "result-fact-tile";
      if (entry.tile !== null) slot.append(faceChip(entry.tile));
      item.append(slot);
      item.append(Object.assign(document.createElement("span"), { textContent: entry.text }));
      item.append(Object.assign(document.createElement("b"), { textContent: entry.value }));
      chips.append(item);
    }
    row.append(chips);
  }
  return row;
}

/** The full sheet: the hand in the book's words, each section's rows, then the notes. */
function sheetOf(sheet: FaceSheet): HTMLElement {
  const box = document.createElement("div");
  box.className = "result-sheet";
  if (sheet.intro !== null) {
    const intro = document.createElement("p");
    intro.className = "result-sheet-intro";
    intro.textContent = sheet.intro;
    box.append(intro);
  }
  for (const section of sheet.sections) {
    const head = document.createElement("h4");
    head.textContent = section.heading;
    const list = document.createElement("ul");
    for (const entry of section.rows) {
      const item = document.createElement("li");
      if (entry.quiet) item.className = "is-quiet";
      const what = document.createElement("span");
      if (entry.tile !== null) what.append(faceChip(entry.tile));
      what.append(entry.what);
      item.append(what);
      if (entry.counters > 0) item.append(stickChips(entry.counters));
      item.append(Object.assign(document.createElement("b"), { textContent: entry.value }));
      if (entry.cite) item.append(Object.assign(document.createElement("i"), { textContent: entry.cite }));
      list.append(item);
    }
    box.append(head, list);
  }
  if (sheet.notes.length > 0) {
    const notes = document.createElement("div");
    notes.className = "result-notes";
    for (const text of sheet.notes) notes.append(Object.assign(document.createElement("p"), { textContent: text }));
    box.append(notes);
  }
  return box;
}
/** A tenbou under a payment: a small stick, big enough for its dots to be read. */
const TENBOU_MINI = { length: 52, width: 11 };

/** A payment as the counters that make it, largest first: small dyed sticks, or Singapore's poker chips. */
function stickChips(points: number): HTMLElement {
  const set = counterSet(onTable().style, tenbouLook.id);
  const round = isChips(set);
  const chips = document.createElement("span");
  chips.className = round ? "stick-chips pchip-row" : "stick-chips";
  chips.setAttribute("aria-hidden", "true");
  const counters = countersFor(payable(points, set), set);
  // A long run of chips is cut short: the number beside it says the rest.
  for (const value of round ? counters.slice(0, 12) : counters) {
    const chip = document.createElement("span");
    if (isTenbou(set)) {
      // Riichi's tenbou: the marks of the real sticks, small, and no number.
      chip.className = "stick-chip";
      chip.style.width = `${TENBOU_MINI.length}px`;
      chip.style.height = `${TENBOU_MINI.width}px`;
      drawTenbou(chip, value, lookOf(set), TENBOU_MINI.length, TENBOU_MINI.width);
      chips.append(chip);
      continue;
    }
    chip.className = round ? `pchip-mini pchip-${stickColor(value, set)}` : `stick-chip stick-${stickColor(value, set)}`;
    // A mini stick is too thin for a number; the payment's total stands beside it.
    if (round) chip.dataset.value = counterLabel(value, set);
    chips.append(chip);
  }
  return chips;
}

/**
 * A quiet text link under the main button: play this hand again from its
 * deal, to try other hands or another line of play. The same wall and tiles,
 * the scores from before the hand kept; the result just shown is dropped.
 */
function againLink(panel: HTMLElement): HTMLButtonElement {
  const link = document.createElement("button");
  link.type = "button";
  link.className = "result-again";
  link.textContent = "Play this hand again";
  link.addEventListener("click", async () => {
    panel.hidden = true;
    panel.replaceChildren();
    state.busy = true;
    try {
      // The board rebuilds from the deal; the result card may show again at the end.
      board.handId = null;
      panel.dataset.hand = "";
      standingsOpen(null);
      hideChoices();
      await apply(await request("/api/retry", { game: onTable().game }), { animated: false });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      state.busy = false;
    }
    void run();
  });
  return link;
}

/**
 * The final standings after the last hand: the seats ranked by total score.
 * Which hand's standings are open is kept in storage, so a reload resumes them.
 */
const STANDINGS_KEY = "int-maj.standings";

/** With no argument, the hand whose standings are open; with one, opens them for it (null: closes them). */
function standingsOpen(handId?: string | null): string | null {
  try {
    if (handId === undefined) return storage()?.getItem(STANDINGS_KEY) ?? null;
    if (handId === null) storage()?.removeItem(STANDINGS_KEY);
    else storage()?.setItem(STANDINGS_KEY, handId);
  } catch {
    // Storage can be blocked; the standings simply do not survive a reload.
  }
  return null;
}

/** Riichi's final standings with the uma and oka, from the result's details; null for any other game. */
function finalOf(outcome: OutcomePayload | null): { seat: Seat; rank: number; points: number; final: number }[] | null {
  const final = (outcome?.details as { final?: unknown } | undefined)?.final;
  return Array.isArray(final) ? (final as { seat: Seat; rank: number; points: number; final: number }[]) : null;
}

function renderStandings(): void {
  const panel = $("#result");
  const totals = scores();
  // Riichi ends with the uma and oka: the engine's own standings (`details.final`) rank the seats and give each its final score.
  const final = finalOf(onTable().outcome);
  const ranking = final !== null ? final.map((entry) => ({ seat: entry.seat, total: entry.points, rank: entry.rank, tied: final.filter((other) => other.rank === entry.rank).length > 1, winner: entry.rank === 1 })) : rankSeats(totals);
  const windOf = Object.fromEntries(onTable().table.map((entry) => [entry.seat, entry.wind])) as Partial<Record<Seat, Wind>>;
  const windName = (seat: Seat) => WIND_NAME[windOf[seat] ?? ""] ?? seat;
  const name = (seat: Seat) => (seat === onTable().seat ? "You" : windName(seat));

  const card = document.createElement("div");
  card.className = "result-card standings-card";
  const kicker = document.createElement("p");
  kicker.className = "result-kicker";
  kicker.textContent = "Final standings";
  const title = document.createElement("h2");
  const line = winnerLine(ranking, name);
  title.textContent = line.replace(/^You wins/, "You win");
  const list = document.createElement("ol");
  list.className = "standings-list";
  for (const entry of ranking) {
    const row = document.createElement("li");
    row.className = `standings-row${entry.winner ? " is-winner" : ""}`;
    const rank = document.createElement("span");
    rank.className = "standings-rank";
    rank.textContent = `${entry.tied ? "=" : ""}${entry.rank}`;
    const who = document.createElement("span");
    who.textContent = `${windName(entry.seat)}${entry.seat === onTable().seat ? " (you)" : ""}`;
    const total = document.createElement("span");
    total.className = "total";
    total.textContent = entry.total.toLocaleString("en");
    row.append(rank, who, total);
    const score = final?.find((item) => item.seat === entry.seat)?.final;
    if (score !== undefined) {
      row.append(Object.assign(document.createElement("span"), { className: "standings-final", textContent: `${score > 0 ? "+" : score < 0 ? "−" : ""}${Math.abs(score).toFixed(1)}` }));
      row.dataset.final = "";
    }
    list.append(row);
  }
  const again = document.createElement("button");
  again.type = "button";
  again.className = "act act-win result-next";
  again.textContent = "New game";
  again.addEventListener("click", async () => {
    standingsOpen(null);
    panel.hidden = true;
    panel.replaceChildren();
    await newGame();
  });
  card.append(kicker, title, list, again);
  panel.replaceChildren(card);
  panel.hidden = false;
}
