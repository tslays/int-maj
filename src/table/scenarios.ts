/**
 * Deterministic review states for the web table.
 *
 * `?state=<name>` must show one fixed board per table state, and it must be
 * the board play actually produces — never a doctored payload or a fake DOM.
 * So a scenario is a seed plus the condition the replay stops at: every seat,
 * including yours, is driven by the same bot policy the table uses (`Style.bot`),
 * through the same `apply`, and the frozen state is simply where the replay
 * halted. The seed and the policy are the whole recipe, so rebuilding a
 * scenario always gives the same board.
 *
 * `scenarioSession` keeps a built scenario in the store so the browser can
 * play it like any other game. A cached scenario is reused only while its
 * board still satisfies its own condition; once a visitor has moved it, the
 * next request rebuilds from the seed.
 */

// Registers the styles: this module runs the turn engine directly.
import "../core/styles/index.ts";
import { decisionOf, type Action } from "../core/kernel/game/actions.ts";
import { fishingDiscards, GOULASH_NO_HALF_LIMIT } from "../core/styles/western/game/hands.ts";
import type { Event } from "../core/kernel/game/events.ts";
import { isApplyError } from "../core/kernel/game/draft.ts";
import { newGame } from "../core/kernel/game/deal.ts";
import { apply } from "../core/kernel/game/reduce.ts";
import type { ReplayStep } from "../core/kernel/game/replay.ts";
import type { GameState, Seat } from "../core/kernel/game/state.ts";
import { viewFor, type GameView } from "../core/kernel/game/view.ts";
import { GameStore, handCheck, ZERO_SCORES, type WebSession } from "./session.ts";
import { styleFor, type StyleId } from "../core/kernel/style.ts";
import { board as riichiBoard } from "../core/styles/riichi/board.ts";

/** Review boards are dealt to you at East, so each one opens on your move. */
const SEAT: Seat = "E";

/** A hand from deal to result is well under this; it bounds a broken replay. */
const MAX_STEPS = 600;

export interface Scenario {
  /** One line for the tab title and the state tag on the rail. */
  readonly title: string;
  /** The deal this board is replayed from. */
  readonly seed: string;
  /** The hand is dealt as a Goulash, as after a drawn hand (I p. 21). */
  readonly goulash?: boolean;
  /** House-rule tokens the hand is dealt with (`excludedHandsFor`), e.g. the Goulash half-limit bar. */
  readonly excludedHands?: readonly string[];
  /** The style the board is played in; Western when absent. */
  readonly style?: StyleId;
  /** True at the board the page freezes. */
  readonly at: (view: GameView, state: GameState) => boolean;
  /** A board set by hand, not replayed from the seed (a fixed review board, as Riichi's calls). */
  readonly fixed?: () => GameState;
}

const TABLE = {
  turn: {
    title: "Your turn to discard",
    seed: "turn-new-0",
    at: (view) =>
      view.phase === "discard" &&
      view.turn === view.seat &&
      view.player.hand.length === 14 &&
      view.legalActions.some((action) => action.type === "Discard"),
  },

  claim: {
    title: "Claim window with a chow variant",
    seed: "claim-new-1",
    at: (view) =>
      view.phase === "claim" &&
      view.turn === view.seat &&
      view.claimWindow !== null &&
      view.legalActions.filter(
        (action) => action.type === "Claim" && action.kind === "chow",
      ).length >= 2,
  },

  wait: {
    title: "Thirteen tiles with a live wait",
    seed: "wait-v15-271",
    at: (view) => {
      if (view.phase !== "discard" || view.turn === view.seat) return false;
      // Your own plain wait: you have not shown the fish. Another seat's fish
      // reveals no tiles, so it may be on the table.
      if (view.fishing.some((entry) => entry.seat === view.seat)) return false;
      const check = handCheck(view.player);
      return check.size === 13 && check.waits.length > 0;
    },
  },

  fishing: {
    title: "Fishing announced",
    seed: "fishing-scene-3",
    at: (view) =>
      view.phase === "discard" &&
      view.turn !== view.seat &&
      view.player.hand.length === 13 &&
      view.fishing.some((entry) => entry.seat === view.seat),
  },

  botfishing: {
    title: "A bot with a meld has shown its fish",
    seed: "botfish-27",
    at: (view) =>
      view.phase === "discard" &&
      view.turn === view.seat &&
      view.legalActions.some((action) => action.type === "Discard") &&
      view.fishing.some(
        (entry) => entry.seat !== view.seat && (view.opponents.find((other) => other.seat === entry.seat)?.melds.length ?? 0) >= 1,
      ),
  },

  fishthrow: {
    title: "Throws that would leave you fishing",
    // The turn before the "announce" board: the fish sits on the tiles to throw.
    seed: "offer-announce-v14-4",
    at: (view, state) => view.phase === "discard" && view.turn === view.seat && fishingDiscards(state, view.seat).length > 0,
  },

  announce: {
    title: "Your turn to declare fishing",
    seed: "offer-announce-v14-4",
    at: (view) =>
      view.phase === "announce" &&
      view.turn === view.seat &&
      view.legalActions.some((action) => action.type === "DeclareFishing"),
  },

  selfdraw: {
    title: "A fishing offer that wins only self-drawn",
    // Four waits, every one of them Buried Treasure from the wall: the widest self-draw offer.
    seed: "draw-probe-291",
    at: (view) =>
      view.phase === "announce" &&
      view.turn === view.seat &&
      view.legalActions.some((action) => action.type === "DeclareFishing") &&
      view.fishingDrawOnly.length > 0,
  },

  bouquet: {
    title: "A Bouquet to collect or keep",
    // East is dealt all four Seasons: the choice comes before the first discard (Companion p. 63).
    seed: "dealt-1920",
    at: (view) =>
      view.bouquetDecision?.seat === view.seat &&
      view.legalActions.some((action) => action.type === "BouquetChoice"),
  },

  ron: {
    title: "A winning tile in the claim window",
    seed: "ron-v12-20",
    at: (view) =>
      view.phase === "claim" &&
      view.turn === view.seat &&
      view.legalActions.some((action) => action.type === "Win"),
  },

  win: {
    title: "A winning hand and its pattern",
    seed: "win-v13-9",
    at: (view) =>
      view.result !== null &&
      view.result.kind === "win" &&
      view.result.winner === view.seat &&
      view.result.points !== null,
  },

  drawn: {
    title: "A drawn hand",
    seed: "drawn-v5-2",
    at: (view) => view.result !== null && view.result.kind === "drawn",
  },

  result: {
    title: "The result panel with payments and fishing",
    seed: "result-v13-2",
    at: (_view, state) =>
      state.result !== null &&
      state.result.kind === "win" &&
      state.result.selfDrawn &&
      state.fishing.length >= 1,
  },

  special: {
    title: "A Western special hand won: a half-limit hand",
    // You win on a discard with Triple Knitting, a printed half-limit hand.
    seed: "special-5",
    at: (_view, state) => state.result !== null && state.result.kind === "win" && state.result.winner === "E",
  },

  limit: {
    title: "A Western limit hand won",
    // You win on a discard with Three Philosophers, a printed limit hand.
    seed: "special-8",
    at: (_view, state) => state.result !== null && state.result.kind === "win" && state.result.winner === "E",
  },

  claims: {
    title: "Melds, a kong and bonus tiles on the table",
    seed: "claims-v13-150",
    at: (view) => {
      if (view.phase !== "discard" || view.turn !== view.seat) return false;
      if (!view.legalActions.some((action) => action.type === "Discard")) return false;
      const seats = [view.player, ...view.opponents];
      return (
        seats.filter((seat) => seat.melds.some((meld) => meld.exposed)).length >= 2 &&
        seats.reduce((sum, seat) => sum + seat.melds.length, 0) >= 3 &&
        seats.some((seat) => seat.melds.some((meld) => meld.kind === "kong"))
      );
    },
  },

  sgresult: {
    title: "A Singapore win: its tai and who paid",
    // East draws its own win: a Lesser Sequence Hand, two animals and its own flower, 4 tai.
    seed: "sg-board-0",
    style: "singapore",
    at: (_view, state) => state.result !== null && state.result.kind === "win" && state.result.winner === "E",
  },

  sgkong: {
    title: "A Singapore concealed kong to declare, paid at once",
    // Your kong of West winds: each of the others pays you at once (S-040), called out over your seat.
    seed: "sg-kong-142",
    style: "singapore",
    at: (view) => view.turn === view.seat && view.legalActions.some((action) => action.type === "ConcealedKong"),
  },

  sgbite: {
    title: "A Singapore bite: your next draw completes one",
    // Your draw is the only move, so the table makes it at once: the bonus
    // tile it brings completes a bite, which the others pay at once (S-031),
    // celebrated with the banner and the chips flying to you.
    seed: "sg-bite-32",
    style: "singapore",
    at: (view, state) => {
      if (!(view.legalActions.length === 1 && view.legalActions[0]!.type === "Draw")) return false;
      const drawn = apply(state, view.legalActions[0]!);
      return (
        !isApplyError(drawn) &&
        drawn.state.ledger.slice(state.ledger.length).some((entry) => entry.during === true && entry.to === view.seat && entry.kind === "singapore:bite")
      );
    },
  },

  sgthrow: {
    title: "A Singapore turn where two throws leave you waiting",
    // Lift a marked tile to see the waits that throw would leave.
    seed: "sg-ready-1",
    style: "singapore",
    at: (view, state) =>
      view.phase === "discard" &&
      view.turn === view.seat &&
      [...new Set(view.player.hand)].filter((tile) => styleFor(state).readyOf(state, view.seat, tile) !== null).length >= 2,
  },

  ritable: {
    title: "A Riichi turn: the dora indicator, a red five in your hand",
    seed: "ri-table-3",
    style: "riichi",
    at: (view) =>
      view.phase === "discard" &&
      view.turn === view.seat &&
      view.player.hand.some((tile) => /^[bco]0$/.test(tile)) &&
      view.legalActions.some((action) => action.type === "Discard"),
  },

  riichi: {
    title: "A Riichi turn where you may declare riichi",
    seed: "ri-riichi-2",
    style: "riichi",
    at: (view) => view.phase === "discard" && view.turn === view.seat && view.legalActions.filter((action) => action.type === "Riichi").length >= 2,
  },

  rilocked: {
    title: "You are in riichi: a concealed kong to declare, or the drawn tile to throw",
    // The table throws a drawn tile that cannot win for you; only a kong (or a win) asks.
    seed: "ri-locked-221",
    style: "riichi",
    at: (view) =>
      view.phase === "discard" &&
      view.turn === view.seat &&
      view.styleTable?.riichi !== undefined &&
      Object.hasOwn(view.styleTable.riichi as object, view.seat) &&
      view.legalActions.some((action) => action.type === "ConcealedKong"),
  },

  riclaim: {
    title: "A Riichi claim window: Pung, Chow or let it go",
    seed: "ri-claim-12",
    style: "riichi",
    at: (view) =>
      view.phase === "claim" &&
      view.turn === view.seat &&
      view.legalActions.some((action) => action.type === "Claim" && action.kind === "pung") &&
      view.legalActions.some((action) => action.type === "Claim" && action.kind === "chow"),
  },

  riron: {
    title: "A Riichi discard you may win on: Ron",
    seed: "ri-ron-15",
    style: "riichi",
    at: (view) => view.phase === "claim" && view.legalActions.some((action) => action.type === "Claim" && action.kind === "mahjong"),
  },

  ritsumo: {
    title: "A Riichi hand complete on your draw: Tsumo",
    seed: "ri-tsumo-0",
    style: "riichi",
    at: (view) => view.phase === "discard" && view.legalActions.some((action) => action.type === "Win"),
  },

  rifuriten: {
    title: "Furiten: you wait on a tile you have thrown",
    seed: "ri-furiten-169",
    style: "riichi",
    // Not in riichi: the table would throw every drawn tile for you, and the board never waits for you.
    at: (view) =>
      view.phase === "claim" &&
      view.turn !== view.seat &&
      view.styleTable?.furiten === true &&
      !Object.hasOwn((view.styleTable.riichi ?? {}) as object, view.seat),
  },

  riresult: {
    title: "A Riichi win: yaku, dora, ura dora and who paid",
    seed: "ri-result-33",
    style: "riichi",
    at: (_view, state) => {
      const win = (state.result?.details as { wins?: { yaku: { id: string }[]; ura: number }[] } | undefined)?.wins?.[0];
      return state.result !== null && state.result.kind === "win" && state.result.winner === "E" && win !== undefined && win.ura > 0;
    },
  },

  ridouble: {
    title: "Two players win on one discard",
    seed: "ri-double-219",
    style: "riichi",
    at: (_view, state) => state.result !== null && state.result.kind === "win" && (state.result.winners?.length ?? 0) > 1,
  },

  ricalls: {
    title: "Riichi calls: every set in its own shape (chi, pon, kan, added kan, closed kan)",
    seed: "ri-calls-fixed",
    style: "riichi",
    // The board is set by hand: every call, from every side, on all four seats.
    fixed: () =>
      riichiBoard({
        dealer: "E",
        turn: "E",
        drawn: "o9",
        seats: {
          E: {
            hand: "wE o9",
            melds: [
              { kind: "pung", tiles: "c3 c3 c3", from: "W", called: "c3" },
              { kind: "chow", tiles: "o4 o5 o6", from: "N", called: "o4" },
              { kind: "kong", tiles: "b7 b7 b7 b7", from: "S", called: "b7", added: "b7" },
              { kind: "kong", tiles: "dR dR dR dR", exposed: false },
            ],
          },
          S: {
            hand: "c1 c2 c3 c7 c8 c9 b5",
            melds: [
              { kind: "kong", tiles: "o2 o2 o2 o2", from: "E", called: "o2" },
              { kind: "pung", tiles: "dG dG dG", from: "W", called: "dG" },
            ],
            pond: "wN b1 o8",
          },
          W: {
            hand: "b1 b1 c5 c6",
            melds: [
              { kind: "chow", tiles: "b2 b3 b4", from: "S", called: "b3" },
              { kind: "pung", tiles: "wS wS wS", from: "E", called: "wS" },
              { kind: "kong", tiles: "c9 c9 c9 c9", from: "N", called: "c9", added: "c9" },
            ],
            pond: "dW wW o1",
          },
          N: {
            hand: "b6 b7 b8 o3 o3 o7 c4",
            melds: [
              { kind: "kong", tiles: "wW wW wW wW", exposed: false },
              { kind: "kong", tiles: "o5 o5 o5 o0", from: "E", called: "o0" },
            ],
            pond: "c2 b9",
          },
        },
      }),
    at: (view) => view.phase === "discard" && view.turn === view.seat,
  },

  ridraw: {
    title: "The wall runs out: ready hands are shown",
    seed: "ri-draw-6",
    style: "riichi",
    at: (_view, state) =>
      state.result !== null && (state.result.details as { draw?: string; tenpai?: string[] } | undefined)?.draw === "exhaustive" && ((state.result.details as { tenpai?: string[] }).tenpai?.length ?? 0) > 0,
  },

  goulash: {
    title: "The first Goulash exchange",
    seed: "goulash-0",
    goulash: true,
    // Dealt as a new game is, with the half-limit bar on by default (C p. 55): the board shows its mark (#393).
    excludedHands: [GOULASH_NO_HALF_LIMIT],
    at: (view) =>
      view.phase === "exchange" &&
      view.goulash?.stage === 0 &&
      view.legalActions.some((action) => action.type === "GoulashExchange"),
  },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof TABLE;

export const SCENARIOS: Readonly<Record<ScenarioName, Scenario>> = TABLE;

export const SCENARIO_NAMES = Object.keys(TABLE) as ScenarioName[];

export function isScenarioName(value: string): value is ScenarioName {
  return Object.hasOwn(TABLE, value);
}

/**
 * Replay one scenario from its seed and stop at its board. The returned
 * session has no id yet: the store numbers it on admission.
 */
export function buildScenario(name: ScenarioName): Omit<WebSession, "id"> {
  const scenario: Scenario = SCENARIOS[name];
  if (scenario.fixed !== undefined) {
    const state = scenario.fixed();
    const dealt = newGame(scenario.seed, { dealer: "E", ...(scenario.style === undefined ? {} : { style: scenario.style }) });
    return {
      seed: scenario.seed,
      seat: SEAT,
      state,
      steps: [],
      humanSteps: [],
      events: [...dealt.events],
      handStart: { step: 0, eventIndex: dealt.events.length, state: dealt.state, scoresBefore: ZERO_SCORES },
    };
  }
  const started = newGame(scenario.seed, {
    dealer: "E",
    goulash: scenario.goulash === true,
    ...(scenario.excludedHands === undefined ? {} : { excludedHands: scenario.excludedHands }),
    ...(scenario.style === undefined ? {} : { style: scenario.style }),
  });
  let state = started.state;
  const steps: ReplayStep[] = [];
  const humanSteps: number[] = [];
  const events: Event[] = [...started.events];

  for (let step = 0; step <= MAX_STEPS; step++) {
    const view = viewFor(state, SEAT);
    if (scenario.at(view, state)) {
      return {
        seed: scenario.seed,
        seat: SEAT,
        state,
        steps,
        humanSteps,
        events,
        handStart: {
          step: 0,
          eventIndex: started.events.length,
          state: started.state,
          scoresBefore: ZERO_SCORES,
        },
      };
    }
    if (state.phase === "finished") break;

    const actor = state.turn;
    const action: Action | null = styleFor(state).bot(viewFor(state, actor), actor);
    if (action === null) {
      throw new Error(`${name}: the replay stalled with no legal action`);
    }
    const applied = apply(state, action);
    if (isApplyError(applied)) {
      throw new Error(`${name}: ${applied.error}`);
    }
    if (action.seat === SEAT) humanSteps.push(steps.length);
    steps.push(decisionOf(action));
    events.push(...applied.events);
    state = applied.state;
  }

  throw new Error(`${name}: the hand ended without reaching the state`);
}

/**
 * The live session for one scenario. A cached board is reused while it still
 * satisfies its condition, so reloading the page never changes it, and a
 * visitor who plays on gets the fixed board back on the next load.
 */
export function scenarioSession(
  store: GameStore,
  cache: Map<ScenarioName, string>,
  name: ScenarioName,
): WebSession {
  const cachedId = cache.get(name);
  if (cachedId !== undefined) {
    const session = store.get(cachedId);
    if (session !== undefined) {
      const view = viewFor(session.state, session.seat);
      if (SCENARIOS[name].at(view, session.state)) return session;
    }
  }
  const session = store.adopt(buildScenario(name));
  cache.set(name, session.id);
  return session;
}
