/**
 * Replay a hand from its public event log.
 *
 * The event log is self-sufficient: it names the seat and the tile keys for
 * every deliberate act, so the action list can be reconstructed without the
 * hidden hands. Claims that lost a precedence race produce no `Claimed`
 * event; the replayer auto-passes those seats, which yields the same winner
 * and the same final state.
 *
 * `stepsFromEvents` is the inverse of `apply` for the events that carry an
 * action; automatic events (deal, replacement, promotion, scoring, payments)
 * are skipped because the reducer regenerates them.
 *
 * A robbed kong never stands, so it has no `KongDeclared`: its `KongRobbed`
 * declares it again and claims it for every seat that robbed it (the wins
 * that follow, marked `robbedKong`, are the same claims). The seats that let
 * a robbed kong go leave no event; `stepsFromEventLog` adds their passes.
 */

import type { StyleId } from "../style.ts";
import type { Action } from "./actions.ts";
import type { Event } from "./events.ts";
import { isApplyError, type ApplyOk } from "./draft.ts";
import { newGame, nextHand } from "./deal.ts";
import { apply } from "./reduce.ts";
import type { GameState, Seat } from "./state.ts";
import type { StackedDeal } from "./stack.ts";

export type ReplayStep =
  | Action
  /** `excludedHands` is present when a house rule changed with this deal. */
  | { readonly type: "NextHand"; readonly excludedHands?: readonly string[] };

export function stepsFromEvents(events: readonly Event[]): ReplayStep[] {
  const steps: ReplayStep[] = [];
  // A riichi is declared with a discard: the Discarded event after it is the same act.
  let declared: { seat: Seat; tile: string } | null = null;
  for (const event of events) {
    if (event.type === "Discarded" && declared !== null && declared.seat === event.seat && declared.tile === event.tile) {
      declared = null;
      continue;
    }
    declared = null;
    switch (event.type) {
      case "Drew":
        if (event.end === "front" && !event.replacement) {
          steps.push({ type: "Draw", seat: event.seat });
        }
        break;
      case "Discarded":
        steps.push({ type: "Discard", seat: event.seat, tile: event.tile });
        break;
      case "Claimed":
        steps.push({
          type: "Claim",
          seat: event.seat,
          kind: event.kind,
          tiles: event.tiles,
        });
        break;
      case "KongDeclared":
        steps.push(
          event.kind === "concealed"
            ? { type: "ConcealedKong", seat: event.seat, tile: event.tile }
            : { type: "AddedKong", seat: event.seat, tile: event.tile },
        );
        break;
      case "KongRobbed":
        steps.push(
          event.kind === "concealed"
            ? { type: "ConcealedKong", seat: event.seat, tile: event.tile }
            : { type: "AddedKong", seat: event.seat, tile: event.tile },
          ...event.by.map((seat): ReplayStep => ({ type: "Claim", seat, kind: "mahjong", tiles: [event.tile] })),
        );
        break;
      case "FishingDeclared":
        steps.push({ type: "DeclareFishing", seat: event.seat, wait: event.wait });
        break;
      case "BouquetDecided":
        steps.push({ type: "BouquetChoice", seat: event.seat, bouquet: event.bouquet, choice: event.choice });
        break;
      case "WinDeclared":
        // A win robbing a kong is a claim its `KongRobbed` already made.
        if (event.robbedKong === true) break;
        steps.push(
          event.selfDrawn
            ? { type: "Win", seat: event.seat, kind: "self-drawn" }
            : { type: "Claim", seat: event.seat, kind: "mahjong", tiles: [event.tile] },
        );
        break;
      case "GoulashExchanged":
        steps.push(
          { type: "GoulashExchange", seat: event.a.seat, tiles: event.a.tiles },
          { type: "GoulashExchange", seat: event.b.seat, tiles: event.b.tiles },
        );
        break;
      case "Reshuffled":
        steps.push({ type: "RequestReshuffle", seat: event.seat });
        break;
      case "RiichiDeclared":
        steps.push({ type: "Riichi", seat: event.seat, tile: event.tile });
        declared = { seat: event.seat, tile: event.tile };
        break;
      case "TenpaiShown":
        if (event.asked === true) steps.push({ type: "ShowTenpai", seat: event.seat, show: event.tenpai });
        break;
      case "DrawnHand":
        if (event.declaredBy !== undefined) steps.push({ type: "NineTerminals", seat: event.declaredBy });
        break;
      case "NextDeal":
        steps.push(
          event.excludedHands === undefined
            ? { type: "NextHand" }
            : { type: "NextHand", excludedHands: event.excludedHands },
        );
        break;
      default:
        break;
    }
  }
  return steps;
}

function autoPass(
  state: GameState,
  step: ReplayStep,
  log: Event[],
): GameState {
  let current = state;
  while (current.phase === "announce") {
    if (
      (step.type === "DeclareFishing" || step.type === "Pass" || step.type === "ShowTenpai") &&
      step.seat === current.turn
    ) {
      break;
    }
    const result = apply(current, { type: "Pass", seat: current.turn });
    if (isApplyError(result)) throw new Error(`replay pass failed: ${result.error}`);
    current = result.state;
    log.push(...result.events);
  }
  while (current.phase === "claim" && current.claimWindow !== null) {
    const pending = current.claimWindow.pending[0];
    if (pending === undefined) break;
    const isClaim = step.type === "Claim" || step.type === "Win";
    if (isClaim && step.seat === pending) break;
    if (step.type === "Pass" && step.seat === pending) break;
    const result = apply(current, { type: "Pass", seat: pending });
    if (isApplyError(result)) throw new Error(`replay pass failed: ${result.error}`);
    current = result.state;
    log.push(...result.events);
  }
  return current;
}

export interface ReplayOptions {
  /** The game's style; absent means Western. */
  readonly style?: StyleId;
  /** The hand's first dealer, when the caller fixed it rather than the seed. */
  readonly dealer?: Seat;
  /** House rule the game was dealt with: hands the table plays without. */
  readonly excludedHands?: readonly string[];
  /** The style's house rules the game was dealt with (`GameState.styleOptions`); absent means its defaults. */
  readonly styleOptions?: Readonly<Record<string, unknown>>;
  /** The stacked deal hand 1 was dealt from (a lesson); absent for every ordinary game. */
  readonly stack?: StackedDeal;
}

function dealFor(seed: string | number, options: ReplayOptions): ApplyOk {
  return newGame(seed, {
    ...(options.style === undefined ? {} : { style: options.style }),
    ...(options.dealer === undefined ? {} : { dealer: options.dealer }),
    ...(options.excludedHands === undefined ? {} : { excludedHands: options.excludedHands }),
    ...(options.styleOptions === undefined ? {} : { styleOptions: options.styleOptions }),
    ...(options.stack === undefined ? {} : { stack: options.stack }),
  });
}

export function replaySteps(
  seed: string | number,
  steps: readonly ReplayStep[],
  options: ReplayOptions = {},
): ApplyOk {
  const start = dealFor(seed, options);
  const rest = replayFrom(start.state, steps);
  return { state: rest.state, events: [...start.events, ...rest.events] };
}

/**
 * Continue from any state, typically one saved at the start of a hand, so a
 * resume or an undo replays one hand instead of the whole game from its seed.
 * The returned events are only those the steps produced.
 */
export function replayFrom(start: GameState, steps: readonly ReplayStep[]): ApplyOk {
  let state = start;
  const events: Event[] = [];

  for (const step of steps) {
    if (step.type === "NextHand") {
      if (state.phase !== "finished") {
        throw new Error("NextHand step before the hand finished");
      }
      const next = nextHand(
        state,
        step.excludedHands === undefined ? {} : { excludedHands: step.excludedHands },
      );
      state = next.state;
      events.push(...next.events);
      continue;
    }
    state = autoPass(state, step, events);
    const result = apply(state, step);
    if (isApplyError(result)) {
      throw new Error(`replay ${step.type} by ${step.seat} failed: ${result.error}`);
    }
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/**
 * Every decision of a game from its seed and public event log: the steps of
 * `stepsFromEvents`, and the passes that settle a robbed kong. A rob window
 * waits for every seat it asked, and a seat that lets the kong go leaves no
 * event, so once the robbers' claims are in, the seats still asked pass (at
 * the next deal, or at the end of the log). Throws where `replaySteps` would:
 * a log from before `KongRobbed` existed stops at its robbed kong.
 */
export function stepsFromEventLog(
  seed: string | number,
  log: readonly Event[],
  options: ReplayOptions = {},
): ReplayStep[] {
  return stepsFromEventLogAt(dealFor(seed, options).state, log);
}

/** `stepsFromEventLog` for a log that starts at `start` rather than at the deal (a saved hand, a test table). */
export function stepsFromEventLogAt(start: GameState, log: readonly Event[]): ReplayStep[] {
  const steps: ReplayStep[] = [];
  let state = start;
  const settle = (): void => {
    while (state.phase === "claim" && state.claimWindow?.kind === "kong" && state.claimWindow.claims.length > 0) {
      const seat = state.claimWindow.pending[0];
      if (seat === undefined) break;
      const pass: ReplayStep = { type: "Pass", seat };
      state = replayFrom(state, [pass]).state;
      steps.push(pass);
    }
  };
  for (const step of stepsFromEvents(log)) {
    if (step.type === "NextHand") settle();
    state = replayFrom(state, [step]).state;
    steps.push(step);
  }
  settle();
  return steps;
}

/** Convenience: seed + event log -> the same state and a byte-identical log. */
export function replayEventLog(
  seed: string | number,
  log: readonly Event[],
  options: ReplayOptions = {},
): ApplyOk {
  return replaySteps(seed, stepsFromEventLog(seed, log, options), options);
}
