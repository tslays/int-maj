/**
 * The developers' game log: a whole game replayed decision by decision and
 * told in plain lines, for bug hunting (`npm run replay`, the /issue skill).
 *
 * It reads more than the event log alone can say, because it holds the state
 * before and after every decision:
 *
 * - a header at each deal: the hand, the round, the dealer and the style's own
 *   table (Riichi: East 2, honba, the deposits on the table, the points);
 * - every event, numbered with the decision that made it (`#412`), the
 *   tester's own decisions marked `(you)`;
 * - what a decision did that left no event (an added kong that may be robbed),
 *   a robbed kong and its robbers, and a win passed up (a seat that could
 *   have won and did not);
 * - the style's notes: for Riichi, each seat's waits and furiten as they
 *   change, and who could or could not ron a discard, and why;
 * - at each hand's end, how it was scored (yaku, han and fu, dora, ura, red
 *   fives; tai elements; Western ground and doubles), what went to or came
 *   off the table, each seat's change, and who deals next.
 *
 * It is a developer's tool: it sees every tile, names internal rule ids, and
 * is never shown to a player. Pure: it only replays.
 */

// Registers the styles: this module runs the turn engine directly.
import "../core/styles/index.ts";
import { newGame, nextHand } from "../core/kernel/game/deal.ts";
import { describeEvent, formatAction } from "../core/kernel/game/describe.ts";
import type { Event } from "../core/kernel/game/events.ts";
import { legalActions } from "../core/kernel/game/legal.ts";
import { handTotals, scoresNow } from "../core/kernel/game/pot.ts";
import { replayFrom, type ReplayOptions, type ReplayStep } from "../core/kernel/game/replay.ts";
import { SEATS, playerOf, seatWindOf, type GameState, type Seat } from "../core/kernel/game/state.ts";
import { styleFor, styleOf, type StyleId } from "../core/kernel/style.ts";
import { riichiLog } from "./game-log-riichi.ts";

const WIND_NAMES = { E: "East", S: "South", W: "West", N: "North" } as const;

export interface GameLogInput {
  readonly seed: string | number;
  readonly steps: readonly ReplayStep[];
  /** Indices in `steps` the tester chose; their lines say `(you)`. */
  readonly humanSteps?: readonly number[];
  readonly options?: ReplayOptions;
}

/** One style's part of the log; every hook is optional. */
export interface StyleLog {
  /** What the hand header adds after the round and the dealer. */
  header?(state: GameState): string[];
  /** The style's own words for an event; null keeps the shared words. */
  describe?(event: Event, before: GameState, after: GameState): string | null;
  /** Lines after a decision: the style's notes on what changed. */
  notes?(before: GameState, after: GameState, events: readonly Event[], memory: Map<string, string>): string[];
  /** Whether `notes` already says who may win on a discard (the shared note is then left out; a kong's rob window keeps it). */
  readonly ownsWinNotes?: boolean;
  /** How the finished hand was scored and settled, beyond the shared lines. */
  handEnd?(state: GameState): string[];
}

const STYLE_LOGS: Readonly<Record<StyleId, StyleLog>> = {
  western: { header: westernHeader, handEnd: westernHandEnd },
  singapore: { handEnd: singaporeHandEnd },
  riichi: riichiLog,
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function perSeat(values: Readonly<Record<Seat, number>>, sign = false): string {
  return SEATS.map((seat) => `${seat} ${sign ? signed(values[seat]) : values[seat]}`).join(", ");
}

/** The line that opens a hand: number, round, dealer and the style's own table. */
function handHeader(state: GameState): string {
  const parts = [
    `Hand ${state.handNumber}`,
    `${WIND_NAMES[state.prevailingWind]} round`,
    `dealer ${state.dealer}`,
    ...(STYLE_LOGS[styleOf(state)].header?.(state) ?? []),
  ];
  return `== ${parts.join(" · ")} ==`;
}

function westernHeader(state: GameState): string[] {
  return state.goulash === true ? ["a Goulash hand"] : [];
}

/** Western: the ground points and doubles of a calculated hand, and the limit. */
function westernHandEnd(state: GameState): string[] {
  const result = state.result;
  if (result === null || result.kind !== "win") return [];
  const items = result.items ?? [];
  if (items.length === 0) return [];
  const ground = items.filter((item) => item.kind === "ground").map((item) => `${item.what} ${item.amount}`);
  const doubles = items.filter((item) => item.kind === "double").map((item) => `${item.what} x${item.amount}`);
  return [
    `   scoring: ground ${ground.join(", ") || "none"} = ${result.ground ?? "?"}; doubles ${doubles.join(", ") || "none"} = ${result.doubles ?? "?"}; raw ${result.raw ?? "?"}, limit ${result.limit}`,
  ];
}

/** Singapore: the tai elements and the cap, and who pays for all. */
function singaporeHandEnd(state: GameState): string[] {
  const result = state.result;
  if (result === null || result.kind !== "win") return [];
  const details = (result.details ?? {}) as {
    elements?: readonly { name: string; tai: number; rule?: string }[];
    tai?: number;
    raw?: number;
    cap?: number;
    unit?: number;
    paidForAllBy?: Seat;
  };
  const elements = (details.elements ?? []).map((element) => `${element.name} ${element.tai}${element.rule === undefined ? "" : ` [${element.rule}]`}`);
  return [
    `   tai: ${elements.join(", ") || "none"} = ${details.raw ?? "?"} raw, ${details.tai ?? "?"} scored (cap ${details.cap ?? "?"}); unit ${details.unit ?? "?"}` +
      (details.paidForAllBy === undefined ? "" : `; ${details.paidForAllBy} pays for all`),
  ];
}

/** The lines every style ends a hand with: the result, each seat's change, who deals next. */
function handEnd(state: GameState, robbedKong: boolean): string[] {
  const result = state.result;
  if (result === null) return [];
  const lines: string[] = [];
  if (result.kind === "win") {
    const winners = result.winners ?? [result.winner!];
    const how = result.selfDrawn ? "self-drawn" : robbedKong ? `by robbing ${result.from}'s kong` : `on ${result.from}'s tile`;
    lines.push(`-- end of hand ${state.handNumber}: ${winners.join(" and ")} won ${how}`);
  } else {
    lines.push(`-- end of hand ${state.handNumber}: drawn (${result.reason})`);
  }
  lines.push(...(STYLE_LOGS[styleOf(state)].handEnd?.(state) ?? []));
  lines.push(`   this hand: ${perSeat(handTotals(state), true)}`);
  const now = scoresNow(state);
  if (now !== null) lines.push(`   points now: ${perSeat(now)}`);
  const keeps = result.nextDealer === state.dealer;
  lines.push(`   next dealer: ${result.nextDealer}${keeps ? " (the dealer keeps the deal)" : ""}${state.gameOver === true ? "; the game is over" : ""}`);
  return lines;
}

/**
 * Whether `seat` was offered a win at this point. In a claim window the seat
 * may not be first to answer yet (the replay passes the seats before it), so
 * its own options are asked for directly.
 */
function mayWin(state: GameState, seat: Seat): boolean {
  const window = state.claimWindow;
  if (state.phase === "claim" && window !== null) {
    if (seat === window.discarder) return false;
    return styleFor(state).claimOptions(state, seat, window.tile, window.discarder, window.kind).some((option) => option.kind === "mahjong");
  }
  return legalActions(state, seat).some((action) => action.type === "Win" || (action.type === "Claim" && action.kind === "mahjong"));
}

/** The same claim window: the same tile from the same seat, answered further. */
function sameWindow(a: GameState["claimWindow"], b: GameState["claimWindow"]): boolean {
  return a !== null && b !== null && a.discarder === b.discarder && a.tile === b.tile && a.kind === b.kind;
}

/** The shared note on an open claim window: who may win on the tile (and rob a kong). */
function windowNotes(before: GameState, after: GameState, discardsOwned: boolean): string[] {
  const window = after.claimWindow;
  if (after.phase !== "claim" || window === null || (before.phase === "claim" && sameWindow(before.claimWindow, window))) return [];
  const style = styleFor(after);
  const winners = SEATS.filter(
    (seat) => seat !== window.discarder && style.claimOptions(after, seat, window.tile, window.discarder, window.kind).some((option) => option.kind === "mahjong"),
  );
  if (window.kind === "kong") {
    return [`   ${window.discarder}'s kong of ${window.tile} may be robbed${winners.length === 0 ? " by nobody" : ` by ${winners.join(", ")}`}`];
  }
  return winners.length === 0 || discardsOwned ? [] : [`   ${winners.join(", ")} may win on ${window.tile}`];
}

/** A decision that made no event of its own: say what it was. */
function silentStep(step: ReplayStep, events: readonly Event[], after: GameState): string | null {
  if (step.type === "NextHand" || step.type === "Pass" || step.type === "Draw") return null;
  if (events.some((event) => "seat" in event && event.seat === step.seat)) return null;
  const robbed = after.claimWindow?.kind === "kong" ? " (a rob window opens)" : "";
  return `${formatAction(step)}${robbed}`;
}

/**
 * The whole game, as lines. A decision that no longer replays ends the log
 * with the reason, so a report from an older build still shows how far it
 * went.
 */
export function gameLog(input: GameLogInput): string[] {
  const options = input.options ?? {};
  const human = new Set(input.humanSteps ?? []);
  const start = newGame(input.seed, {
    ...(options.style === undefined ? {} : { style: options.style }),
    ...(options.dealer === undefined ? {} : { dealer: options.dealer }),
    ...(options.excludedHands === undefined ? {} : { excludedHands: options.excludedHands }),
    ...(options.styleOptions === undefined ? {} : { styleOptions: options.styleOptions }),
    ...(options.stack === undefined ? {} : { stack: options.stack }),
  });
  let state = start.state;
  const log = STYLE_LOGS[styleOf(state)];
  const memory = new Map<string, string>();
  const lines: string[] = [`Seed ${JSON.stringify(input.seed)} · style ${styleOf(state)} · you sit at seat E`, handHeader(state)];
  for (const event of start.events) lines.push(`#- ${log.describe?.(event, state, state) ?? describeEvent(event)}`);

  input.steps.forEach((step, index) => {
    if (lines.at(-1)?.startsWith("!! ") === true) return;
    const before = state;
    let result;
    try {
      if (step.type === "NextHand") {
        result = nextHand(before, step.excludedHands === undefined ? {} : { excludedHands: step.excludedHands });
      } else {
        result = replayFrom(before, [step]);
      }
    } catch (error) {
      lines.push(`!! decision #${index} (${step.type}${"seat" in step ? ` by ${step.seat}` : ""}) no longer replays: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    state = result.state;
    const after = state;
    if (step.type === "NextHand") {
      memory.clear();
      lines.push("", handHeader(after));
    }
    const mark = human.has(index) ? " (you)" : "";
    if (step.type !== "NextHand" && "seat" in step) {
      // The win passed up: offered, and the seat chose otherwise.
      if (step.type !== "Win" && !(step.type === "Claim" && step.kind === "mahjong") && mayWin(before, step.seat)) {
        lines.push(`#${index} ${step.seat} could win here but chose ${formatAction(step)}${mark}`);
      }
      const silent = silentStep(step, result.events, after);
      if (silent !== null) lines.push(`#${index} ${silent}${mark}`);
    }
    for (const event of result.events) {
      if (event.type === "NextDeal") continue;
      const text = log.describe?.(event, before, after) ?? describeEvent(event);
      const own = mark !== "" && "seat" in event && "seat" in step && event.seat === step.seat;
      for (const line of text.split("\n")) lines.push(`#${index} ${line}${own ? mark : ""}`);
    }
    lines.push(...windowNotes(before, after, log.ownsWinNotes === true));
    lines.push(...(log.notes?.(before, after, result.events, memory) ?? []));
    if (before.phase !== "finished" && after.phase === "finished") {
      lines.push(...handEnd(after, result.events.some((event) => event.type === "WinDeclared" && event.robbedKong === true)));
    }
  });
  if (state.phase !== "finished" && lines.at(-1)?.startsWith("!! ") !== true) {
    const seat = state.turn;
    lines.push("", `Unfinished: phase ${state.phase}, ${seat}'s turn (${WIND_NAMES[seatWindOf(state, seat)]} wind), ${playerOf(state, seat).hand.length} tiles in hand`);
  }
  return lines;
}
