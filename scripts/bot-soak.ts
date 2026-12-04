/**
 * Bot-only self-play: how the real table bots play against each other.
 *
 *   node scripts/bot-soak.ts [hands] [workers] [--exclude=id,id,...] [--style=singapore] [--level=easy|medium|hard]
 *     [--options='{"minTai":2}']
 *
 * Every seat is played by its style's bot (`Style.bot`) over its own
 * `viewFor` projection, exactly as on the web table, at one level (default
 * hard). Each hand is the first hand of a fresh game
 * seeded "bots-<n>", so a run is reproducible and two runs with the same
 * count compare like for like. It prints the drawn rate, the special-hand
 * share of the wins, the hands won, how many calls and fishing declarations
 * the bots made, and the time per decision. `--exclude` deals every hand
 * with those hand ids left out, as the hand-set house rules do
 * (docs/BALANCE.md uses it). For Singapore it also prints the tai of the
 * wins, how many a seat paid for all, and the kongs; `--options` sets its
 * house rules (`styleOptions`). For Riichi it prints the rates per seat and
 * hand that player statistics use (win, deal-in, riichi, call), what a win
 * pays and the han of the wins (docs/BALANCE.md, "Riichi bots").
 *
 * This is a measurement, not a test: `npm test` keeps to the fast coverage
 * soak (test/core/kernel/soak.test.ts). Defaults: 200 hands on every core.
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
import { PATTERNS } from "../src/core/styles/western/patterns/table.ts";

interface Tally {
  hands: number;
  drawn: number;
  selfDrawn: number;
  specialWins: number;
  patterns: Record<string, number>;
  claims: number;
  fishing: number;
  decisions: number;
  ms: number;
  wallLeftAtWin: number;
  /** Singapore: wins by tai, wins paid for all, kongs. */
  tai: Record<string, number>;
  paidForAll: number;
  kongs: number;
  /** Riichi: declarations, wins off a discard, seat-hands with a call, and what the wins paid. */
  riichi: number;
  rons: number;
  seatsCalled: number;
  winPoints: number;
  han: Record<string, number>;
}

interface Setup {
  readonly style: StyleId;
  readonly level: BotLevel;
  readonly excluded: readonly string[];
  readonly options?: Readonly<Record<string, unknown>>;
}

const TIER_OF = new Map(PATTERNS.map((pattern) => [pattern.id, pattern.tier]));

function playHand(seed: string, tally: Tally, setup: Setup): void {
  let { state } = newGame(seed, {
    ...(setup.excluded.length > 0 ? { excludedHands: setup.excluded } : {}),
    ...(setup.style === DEFAULT_STYLE ? {} : { style: setup.style }),
    ...(setup.options === undefined ? {} : { styleOptions: setup.options }),
  });
  const called = new Set<string>();
  for (let step = 0; step < 3000 && state.phase !== "finished"; step++) {
    const actor = state.turn;
    const started = performance.now();
    const action = styleFor(state).bot(viewFor(state, actor), actor, setup.level);
    tally.ms += performance.now() - started;
    tally.decisions += 1;
    if (action === null) throw new Error(`${seed}: ${actor} has no action in ${state.phase}`);
    const result = apply(state, action);
    if (isApplyError(result)) throw new Error(`${seed}: illegal bot action: ${result.error}`);
    state = result.state;
    for (const event of result.events) {
      if (event.type === "Claimed") {
        tally.claims += 1;
        called.add(event.seat);
      }
      if (event.type === "RiichiDeclared") tally.riichi += 1;
      if (event.type === "FishingDeclared") tally.fishing += 1;
      if (event.type === "WinDeclared") {
        tally.patterns[event.patternId] = (tally.patterns[event.patternId] ?? 0) + 1;
        if (event.selfDrawn) tally.selfDrawn += 1;
        else tally.rons += 1;
        if (setup.style === DEFAULT_STYLE && TIER_OF.get(event.patternId) !== "calculate") tally.specialWins += 1;
        tally.wallLeftAtWin += state.wall.back - state.wall.front + 1;
      }
      if (event.type === "Payments") {
        for (const entry of event.entries) {
          if (entry.kind === "win" && /pays for all/.test(entry.reason)) tally.paidForAll += 1;
        }
        if (event.entries.some((entry) => entry.kind === "singapore:kong")) tally.kongs += 1;
      }
    }
  }
  if (state.phase !== "finished") throw new Error(`${seed}: hand did not finish`);
  const tai = (state.result?.details as { tai?: number } | undefined)?.tai;
  if (state.result?.kind === "win" && tai !== undefined) tally.tai[String(tai)] = (tally.tai[String(tai)] ?? 0) + 1;
  if (setup.style === "riichi" && state.result?.kind === "win") {
    const details = state.result.details as { dealer: string; wins: { seat: string; han: number; yakuman: number; ron: number; tsumo: { dealer: number; other: number } }[] };
    for (const win of details.wins) {
      const points = state.result.from !== null ? win.ron : win.seat === details.dealer ? win.tsumo.other * 3 : win.tsumo.dealer + win.tsumo.other * 2;
      tally.winPoints += points;
      const key = win.yakuman > 0 ? "yakuman" : String(Math.min(win.han, 13));
      tally.han[key] = (tally.han[key] ?? 0) + 1;
    }
  }
  tally.seatsCalled += called.size;
  tally.hands += 1;
  if (state.result?.kind === "drawn") tally.drawn += 1;
}

function emptyTally(): Tally {
  return {
    hands: 0,
    drawn: 0,
    selfDrawn: 0,
    specialWins: 0,
    patterns: {},
    claims: 0,
    fishing: 0,
    decisions: 0,
    ms: 0,
    wallLeftAtWin: 0,
    tai: {},
    paidForAll: 0,
    kongs: 0,
    riichi: 0,
    rons: 0,
    seatsCalled: 0,
    winPoints: 0,
    han: {},
  };
}

if (!isMainThread) {
  const { from, count, setup } = workerData as { from: number; count: number; setup: Setup };
  const tally = emptyTally();
  for (let index = from; index < from + count; index++) playHand(`bots-${index}`, tally, setup);
  parentPort!.postMessage(tally);
} else {
  const flag = process.argv.find((arg) => arg.startsWith("--exclude="));
  const excluded = (flag?.slice("--exclude=".length) ?? "").split(",").filter((id) => id !== "");
  const unknown = excluded.filter((id) => !TIER_OF.has(id));
  if (unknown.length > 0) throw new Error(`unknown hand id: ${unknown.join(", ")}`);
  const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const style = option("style") ?? DEFAULT_STYLE;
  if (!isStyleId(style)) throw new Error(`unknown style: ${style}`);
  const level = option("level") ?? "hard";
  if (!isBotLevel(level)) throw new Error(`unknown level: ${level}`);
  const raw = option("options");
  const setup: Setup = { style, level, excluded, ...(raw === undefined ? {} : { options: JSON.parse(raw) as Record<string, unknown> }) };
  const positional = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const hands = Number(positional[0] ?? 200);
  const workers = Math.min(hands, Number(positional[1] ?? availableParallelism()));
  const started = performance.now();
  const parts = await Promise.all(
    Array.from({ length: workers }, (_, index) => {
      const from = Math.floor((hands * index) / workers);
      const to = Math.floor((hands * (index + 1)) / workers);
      return new Promise<Tally>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { from, count: to - from, setup } });
        worker.once("message", resolve);
        worker.once("error", reject);
      });
    }),
  );
  const total = emptyTally();
  for (const part of parts) {
    for (const key of Object.keys(total) as (keyof Tally)[]) {
      if (key === "patterns" || key === "tai" || key === "han") {
        for (const [id, n] of Object.entries(part[key])) total[key][id] = (total[key][id] ?? 0) + n;
      } else {
        total[key] += part[key];
      }
    }
  }
  const wins = total.hands - total.drawn;
  const percent = (n: number, of: number) => (of === 0 ? "-" : `${((100 * n) / of).toFixed(0)} %`);
  if (excluded.length > 0) console.log(`left out: ${excluded.join(", ")}`);
  console.log(`${total.hands} bot-only hands (${style}, ${level}) in ${((performance.now() - started) / 1000).toFixed(0)} s`);
  console.log(`  drawn         ${total.drawn} (${percent(total.drawn, total.hands)})`);
  console.log(`  wins          ${wins}: ${total.selfDrawn} self-drawn, ${total.specialWins} special (${percent(total.specialWins, wins)} of wins)`);
  console.log(`  wall at win   ${wins === 0 ? "-" : (total.wallLeftAtWin / wins).toFixed(0)} tiles left on average`);
  console.log(`  per hand      ${(total.claims / total.hands).toFixed(1)} calls, ${(total.fishing / total.hands).toFixed(2)} fishing declarations`);
  console.log(`  per decision  ${(total.ms / total.decisions).toFixed(1)} ms`);
  if (style === "singapore") {
    const taiWins = Object.entries(total.tai).sort((a, b) => Number(a[0]) - Number(b[0]));
    const sum = taiWins.reduce((n, [tai, count]) => n + Number(tai) * count, 0);
    console.log(`  tai           ${wins === 0 ? "-" : (sum / wins).toFixed(2)} a win on average; ${taiWins.map(([tai, n]) => `${tai}: ${n}`).join(", ")}`);
    console.log(`  paid for all  ${total.paidForAll} wins; ${(total.kongs / total.hands).toFixed(2)} kongs a hand`);
  }
  if (style === "riichi") {
    // Rates per seat and hand, the way player statistics are kept (four seats a hand).
    const seatHands = 4 * total.hands;
    const winsPaid = Object.values(total.han).reduce((n, count) => n + count, 0);
    console.log(`  per seat      win ${percent(wins, seatHands)}, deal-in ${percent(total.rons, seatHands)}, riichi ${percent(total.riichi, seatHands)}, call ${percent(total.seatsCalled, seatHands)}`);
    console.log(`  a win pays    ${winsPaid === 0 ? "-" : Math.round(total.winPoints / winsPaid)} points on average`);
    const order = (key: string): number => (key === "yakuman" ? 99 : Number(key));
    console.log(`  han           ${Object.entries(total.han).sort((a, b) => order(a[0]) - order(b[0])).map(([han, n]) => `${han}: ${n}`).join(", ")}`);
  }
  for (const [id, n] of Object.entries(total.patterns).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(n).padStart(4)}  ${id}`);
  }
}
