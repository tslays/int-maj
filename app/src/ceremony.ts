/**
 * The opening of a hand, shown: East is thrown for (first hand of a game),
 * East throws for the wall to break, the break is lifted and the tiles are
 * dealt (I p. 18-19, rules 1, 5, 6 and 8). It is a picture of what the engine
 * has already decided, so it changes nothing: the hand it ends on is the
 * payload it was given, however it is cut short.
 *
 * It is meant to be quick (about two seconds a hand at Faster, three at Normal and four at
 * Slower, a little more for the first throw), and a tap, Escape or Enter skips whatever is left. Players who
 * never want it turn it off in Settings (`openingPref`, `opening.ts`).
 */

import { PIPS, dealStages, openingMs } from "./opening.ts";
import { pace } from "./pace.ts";
import { board, WIND_NAME } from "./shared.ts";
import { sound } from "./sound.ts";
import { sleep } from "./stage.ts";
import type { Seat, StatePayload } from "engine";

/** The opening's clock: waits that a tap or a key cuts short. */
interface Run {
  readonly skipped: boolean;
  wait(ms: number): Promise<void>;
  dispose(): void;
}

/** A duration as the opening plays it at the current pace (Faster is the base timing). */
const stretch = (ms: number) => openingMs(ms, pace.id);

const WHO: readonly string[] = ["You", "Right", "Across", "Left"];
const EAST_AT: readonly string[] = ["You are East.", "East is on your right.", "East is across the table.", "East is on your left."];

/** Waiting that a tap, Escape or Enter cuts short. */
function skipper(layer: HTMLElement): Run {
  let skipped = false;
  let wake = () => {};
  const gate = new Promise<void>((resolve) => (wake = resolve));
  const skip = () => {
    skipped = true;
    wake();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Enter" || event.key === " ") skip();
  };
  layer.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", onKey);
  return {
    get skipped() {
      return skipped;
    },
    wait: (ms: number) => (skipped ? Promise.resolve() : Promise.race([sleep(stretch(ms)), gate])),
    dispose: () => window.removeEventListener("keydown", onKey),
  };
}

/* ------------------------------------------------------------ dice */

function makeDie(): HTMLSpanElement {
  const die = document.createElement("span");
  die.className = "die";
  for (let index = 0; index < 9; index++) die.append(document.createElement("i"));
  return die;
}

function showFace(die: HTMLElement, face: number): void {
  die.classList.toggle("one", face === 1); // the single pip of a one is red
  for (const [index, pip] of [...die.children].entries()) pip.classList.toggle("on", PIPS[face]?.includes(index) ?? false);
}

/** Tumble a pair of dice for `ms`, then settle them on `faces`. */
async function tumble(dice: readonly HTMLElement[], faces: readonly number[], ms: number, run: Run): Promise<void> {
  for (const die of dice) {
    die.classList.remove("settled");
    die.classList.add("tumbling");
  }
  const end = performance.now() + stretch(ms);
  // The recording is fitted to the tumble: the dice are heard for as long as they roll and land with the picture.
  sound.cue("dice", { span: stretch(ms) / 1000 });
  while (!run.skipped && performance.now() < end) {
    for (const die of dice) showFace(die, 1 + Math.floor(Math.random() * 6));
    await run.wait(65);
  }
  dice.forEach((die, index) => showFace(die, faces[index] ?? 1));
  for (const die of dice) {
    die.classList.remove("tumbling");
    die.classList.add("settled");
  }
}

/** One row of the card: who throws, their dice (two, or Singapore's three for the break) and the total. */
function makeRow(label: string, count = 2): { row: HTMLDivElement; dice: HTMLSpanElement[]; total: HTMLElement } {
  const row = document.createElement("div");
  row.className = "opening-row";
  const who = document.createElement("span");
  who.className = "opening-who";
  who.textContent = label;
  const dice = Array.from({ length: count }, makeDie);
  for (const die of dice) showFace(die, 1);
  const pair = document.createElement("span");
  pair.className = "opening-dice";
  pair.append(...dice);
  const total = document.createElement("b");
  total.className = "opening-total";
  total.textContent = " ";
  row.append(who, pair, total);
  return { row, dice, total };
}

function makeCard(layer: HTMLElement, title: string) {
  const card = document.createElement("div");
  card.className = "opening-card";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const rows = document.createElement("div");
  rows.className = "opening-rows";
  const note = document.createElement("p");
  note.className = "opening-note";
  const hint = document.createElement("p");
  hint.className = "opening-hint";
  hint.textContent = "Tap to skip";
  card.append(heading, rows, note, hint);
  layer.replaceChildren(card);
  return { card, heading, rows, note };
}

/* ------------------------------------------------------- the stages */

/** Who is East: each seat throws two dice in turn; a tie is thrown again. */
async function seatStage(layer: HTMLElement, run: Run, payload: StatePayload): Promise<void> {
  if (payload.seatSelection === null) return;
  const { throws } = payload.seatSelection;
  const { heading, rows, note } = makeCard(layer, "Who is East?");
  const seats = (["E", "S", "W", "N"] as Seat[]).sort((a, b) => board.rel(a) - board.rel(b));
  const made = new Map(seats.map((seat) => [seat, makeRow(WHO[board.rel(seat)] ?? "")]));
  const row = (seat: Seat) => made.get(seat)!;
  rows.replaceChildren(...[...made.values()].map((entry) => entry.row));
  for (const [round, dice] of throws.entries()) {
    if (round > 0) {
      heading.textContent = "Tie – throw again";
      for (const entry of made.values()) {
        entry.row.classList.remove("tied");
        entry.total.textContent = " ";
        for (const die of entry.dice) showFace(die, 1);
      }
      note.textContent = "";
    }
    await Promise.all(
      seats.map(async (seat, turn) => {
        await run.wait(turn * 190);
        const entry = row(seat);
        await tumble(entry.dice, dice[seat], 300, run);
        entry.total.textContent = String(dice[seat][0] + dice[seat][1]);
      }),
    );
    const totals = seats.map((seat) => dice[seat][0] + dice[seat][1]);
    const best = Math.max(...totals);
    const top = seats.filter((_, index) => totals[index] === best);
    if (top.length > 1) {
      for (const seat of top) row(seat).row.classList.add("tied");
      await run.wait(650);
      continue;
    }
    const east = top[0]!;
    row(east).row.classList.add("east");
    const mine = payload.table.find((entry) => entry.isYou);
    note.textContent = `${EAST_AT[board.rel(east)] ?? ""}${east === payload.seat ? "" : ` You sit as ${WIND_NAME[mine?.wind ?? ""] ?? ""} Wind.`}`;
    await run.wait(950);
  }
}

/**
 * East throws for the wall to break: two dice (the printed table, p. 19), or
 * three in Singapore (S-014), counted the same way round.
 */
async function breakStage(layer: HTMLElement, run: Run, payload: StatePayload): Promise<void> {
  if (board.wall === null) return;
  const { dice, builder } = board.wall;
  const total = dice.reduce((sum, value) => sum + value, 0);
  const east = payload.view.dealer;
  const wallOf = payload.table.find((entry) => entry.seat === builder);
  const { heading, rows, note } = makeCard(layer, east === payload.seat ? "You throw for the wall" : "East throws for the wall");
  const entry = makeRow(WHO[board.rel(east)] ?? "", dice.length);
  rows.replaceChildren(entry.row);
  note.textContent = `${WIND_NAME[payload.view.prevailingWind]} round · hand ${payload.view.handNumber}`;
  heading.classList.add("small");
  await tumble(entry.dice, dice, 420, run);
  entry.total.textContent = String(total);
  note.textContent = `${total}: break ${WIND_NAME[wallOf?.wind ?? ""] ?? ""} Wind's wall`;
  await run.wait(520);
}

/**
 * Play the opening of the hand `payload` deals, on the board. Resolves with no
 * calls to announce. `onSeated` runs once East is known (at the start of a
 * hand that needs no throw), so the winds on the console do not give it away.
 */
export async function playOpening(payload: StatePayload, { onSeated }: { onSeated: () => void }): Promise<never[]> {
  const layer = document.createElement("div");
  layer.className = "opening";
  layer.setAttribute("role", "status");
  document.body.append(layer);
  const run = skipper(layer);
  board.startHand(payload, { closed: true });
  try {
    if (payload.seatSelection !== null) await seatStage(layer, run, payload);
    onSeated();
    if (!run.skipped) await breakStage(layer, run, payload);
    layer.replaceChildren();
    layer.classList.add("clear");
    if (!run.skipped) {
      const stages = dealStages(payload);
      await Promise.all(board.breakWall(true));
      await board.reconcile(stages[0]!, { animated: true });
      sound.cue("deal");
      const pending: Promise<unknown>[] = [];
      for (const stage of stages.slice(1)) {
        if (run.skipped) break;
        pending.push(board.reconcile(stage, { animated: true }));
        await run.wait(130);
      }
      await Promise.all(pending);
    }
  } finally {
    run.dispose();
    layer.remove();
    // However it ended (or was cut short), the table is the payload's.
    onSeated();
    await Promise.all(board.breakWall(false));
    await board.reconcile(payload, { animated: false });
  }
  return [];
}
