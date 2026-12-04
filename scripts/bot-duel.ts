/**
 * One bot level against three of another: is a level actually stronger?
 *
 *   node scripts/bot-duel.ts [hands] [challenger] [field] [seed-prefix] [--style=singapore] [--duplicate]
 *
 * South plays at the challenger level, the other three seats at the field
 * level; every seat decides from its own `viewFor` projection, as on the web
 * table. Each hand is the first of a fresh game seeded "<prefix>-<n>", so a
 * run is reproducible. It prints South's wins, the share of all wins, how
 * often South fed a winner, and South's net points. Use a fresh prefix to
 * confirm a tuning on deals that were not used to choose it (#120).
 * Defaults: 400 hands, hard against hard, prefix "duel", Western, on every core.
 * Each seat plays the style's own bot (`Style.bot`). With `--duplicate` each
 * deal is played four times, the challenger in each seat in turn (and the
 * count of hands is the number of deals), so the luck of the deal largely
 * cancels: a Riichi duel needs it, as a hand's points vary widely. A game
 * with a running score (Riichi) counts the seat's points, deposits included.
 */

// Registers the styles: this module runs the turn engine directly.
import "../src/core/styles/index.ts";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { isBotLevel, type BotLevel } from "../src/core/kernel/game/bot-level.ts";
import { DEFAULT_STYLE, isStyleId, styleFor, type StyleId } from "../src/core/kernel/style.ts";
import { isApplyError } from "../src/core/kernel/game/draft.ts";
import { newGame } from "../src/core/kernel/game/deal.ts";
import { apply } from "../src/core/kernel/game/reduce.ts";
import { viewFor } from "../src/core/kernel/game/view.ts";
import { scoresNow } from "../src/core/kernel/game/pot.ts";
import { SEATS, type Seat } from "../src/core/kernel/game/state.ts";

interface Tally {
  hands: number;
  drawn: number;
  wins: number;
  fed: number;
  net: number;
}

const SOUTH: Seat = "S";

function playHand(seed: string, challenger: BotLevel, field: BotLevel, style: StyleId, tally: Tally, seat: Seat = SOUTH): void {
  let { state } = newGame(seed, style === DEFAULT_STYLE ? {} : { style });
  for (let step = 0; step < 3000 && state.phase !== "finished"; step++) {
    const actor = state.turn;
    const action = styleFor(state).bot(viewFor(state, actor), actor, actor === seat ? challenger : field);
    if (action === null) throw new Error(`${seed}: ${actor} has no action in ${state.phase}`);
    const result = apply(state, action);
    if (isApplyError(result)) throw new Error(`${seed}: illegal bot action: ${result.error}`);
    state = result.state;
    for (const event of result.events) {
      if (event.type !== "WinDeclared") continue;
      if (event.seat === seat) tally.wins += 1;
      else if (event.from === seat) tally.fed += 1;
    }
  }
  if (state.phase !== "finished") throw new Error(`${seed}: hand did not finish`);
  tally.hands += 1;
  if (state.result?.kind === "drawn") tally.drawn += 1;
  // A game with a running score (Riichi) also pays into and out of the deposits: count the seat's points.
  const after = scoresNow(state);
  if (after !== null && state.scores !== undefined) {
    tally.net += after[seat] - state.scores[seat];
    return;
  }
  for (const entry of state.ledger) {
    if (entry.to === seat) tally.net += entry.points ?? 0;
    if (entry.from === seat) tally.net -= entry.points ?? 0;
  }
}

if (!isMainThread) {
  const { from, count, challenger, field, prefix, style, duplicate } = workerData as {
    from: number;
    count: number;
    challenger: BotLevel;
    field: BotLevel;
    prefix: string;
    style: StyleId;
    duplicate: boolean;
  };
  const tally: Tally = { hands: 0, drawn: 0, wins: 0, fed: 0, net: 0 };
  for (let index = from; index < from + count; index++) {
    // Duplicate: the same deal four times, the challenger in each seat in turn, so the luck of the deal cancels out.
    for (const seat of duplicate ? SEATS : [SOUTH]) playHand(`${prefix}-${index}`, challenger, field, style, tally, seat);
  }
  parentPort!.postMessage(tally);
} else {
  const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const hands = Number(args[0] ?? 400);
  const challenger = args[1] ?? "hard";
  const field = args[2] ?? "hard";
  const prefix = args[3] ?? "duel";
  const style = process.argv.find((arg) => arg.startsWith("--style="))?.slice("--style=".length) ?? DEFAULT_STYLE;
  const duplicate = process.argv.includes("--duplicate");
  if (!isBotLevel(challenger) || !isBotLevel(field)) throw new Error("levels are easy, medium or hard");
  if (!isStyleId(style)) throw new Error(`unknown style: ${style}`);
  const workers = Math.min(hands, availableParallelism());
  const parts = await Promise.all(
    Array.from({ length: workers }, (_, index) => {
      const from = Math.floor((hands * index) / workers);
      const to = Math.floor((hands * (index + 1)) / workers);
      return new Promise<Tally>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { from, count: to - from, challenger, field, prefix, style, duplicate },
        });
        worker.once("message", resolve);
        worker.once("error", reject);
      });
    }),
  );
  const total: Tally = { hands: 0, drawn: 0, wins: 0, fed: 0, net: 0 };
  for (const part of parts) for (const key of Object.keys(total) as (keyof Tally)[]) total[key] += part[key];
  const won = total.hands - total.drawn;
  const styleNote = style === DEFAULT_STYLE ? "" : `, ${style}`;
  const seatNote = duplicate ? ", each deal played four times with the challenger in every seat" : "";
  console.log(`${duplicate ? "One seat" : "South"} ${challenger} against three ${field}, ${total.hands} hands ("${prefix}-n")${styleNote}${seatNote}`);
  console.log(`  drawn   ${total.drawn}`);
  console.log(`  ${duplicate ? "Seat " : "South"}   ${total.wins} wins (${won === 0 ? "-" : ((100 * total.wins) / won).toFixed(0)} % of wins), fed ${total.fed}, net ${total.net}`);
}
