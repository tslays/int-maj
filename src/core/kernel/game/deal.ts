/**
 * Dealing: the first hand of a game, the next hand after a finished one, and
 * when a round and the game end.
 *
 *   - the style's tile set is shuffled and dealt; East starts at 14 and
 *     discards first; bonus tiles dealt are replaced at once
 *   - the Wind of the Round advances when the deal returns to the seat that
 *     opened the round; who deals next is the style's (`result.nextDealer`)
 */

import { DEFAULT_STYLE, getStyle, isStyleId, styleFor, type StyleId } from "../style.ts";
import { isBonus, parseTile, WINDS, tileKey, type Wind } from "../tiles.ts";
import { createRng } from "../rng.ts";
import type { Event } from "./events.ts";
import { SEATS, type SettlementLevel, type GameState, type Seat } from "./state.ts";
import { type ApplyOk, type Draft, type Emit, draftOf, draftPlayer, sortKeys } from "./draft.ts";
import { drawFrom, refillLoose, replaceBonus } from "./draws.ts";
import { stackWall, type StackedDeal } from "./stack.ts";
import { scoresNow } from "./pot.ts";

/**
 * Deal one hand into `draft`. Shared by `newGame` and `nextHand` so the
 * deal, the flower replacements and the RNG bookkeeping cannot drift apart.
 */
export function dealHand(
  draft: Draft,
  seed: string | number,
  rngSteps: number,
  dealer: Seat,
  handNumber: number,
  events: Event[],
  emit: Emit,
  stack?: StackedDeal,
): void {
  const style = styleFor(draft);
  const rng = createRng(seed);
  for (let step = 0; step < rngSteps; step++) rng.next();
  const set = style.tileSet(draft);
  const shuffled = rng.shuffle(set).map(tileKey);
  // A stacked deal (hand 1 only) puts its tiles where the deal and draws take them; the RNG is spent as ever.
  const tiles = stack === undefined ? shuffled : stackWall(shuffled, stack, dealer);
  const stepsAfter = rngSteps + (tiles.length - 1);

  draft.seed = seed;
  draft.rngSteps = stepsAfter;
  draft.handNumber = handNumber;
  draft.dealer = dealer;
  draft.players = SEATS.map((seat) => ({
    seat,
    hand: [],
    melds: [],
    flowers: [],
    seasons: [],
    discards: [],
  }));
  draft.wall = { tiles, front: 0, back: tiles.length - 1, loose: [] };
  refillLoose(draft);
  draft.turn = dealer;
  draft.phase = "discard";
  draft.lastDiscard = null;
  draft.claimWindow = null;
  style.resetHand(draft);
  draft.ledger = [];
  // The pot stays on the table; only the record of this hand's deposits clears.
  delete draft.deposits;
  draft.lastDraw = null;
  delete draft.claimedTurn;
  draft.result = null;

  // Four tiles at a time for three rounds (12 each), then one each, then
  // East's extra tile: East starts at 14 and discards first (I p. 18).
  for (let round = 0; round < 3; round++) {
    for (const seat of SEATS) {
      const player = draftPlayer(draft, seat);
      for (let index = 0; index < 4; index++) {
        player.hand.push(drawFrom(draft, "front")!);
      }
    }
  }
  for (const seat of SEATS) {
    draftPlayer(draft, seat).hand.push(drawFrom(draft, "front")!);
  }
  draftPlayer(draft, dealer).hand.push(drawFrom(draft, "front")!);
  for (const seat of SEATS) {
    const player = draftPlayer(draft, seat);
    player.hand.splice(0, player.hand.length, ...sortKeys(player.hand));
    emit({ type: "Dealt", seat, count: player.hand.length });
  }

  // Flowers and seasons dealt in the opening hand are replaced immediately.
  for (const seat of SEATS) {
    const player = draftPlayer(draft, seat);
    let index = 0;
    while (index < player.hand.length) {
      const key = player.hand[index]!;
      if (!isBonus(parseTile(key))) {
        index += 1;
        continue;
      }
      player.hand.splice(index, 1);
      const replacement = replaceBonus(draft, seat, key, events, emit, true);
      if (replacement === null) return;
      player.hand.push(replacement);
      player.hand.splice(0, player.hand.length, ...sortKeys(player.hand));
      // Do not advance: the replacement itself may be another bonus.
    }
  }

  style.afterDeal(draft, events, emit);
}

export interface NewGameOptions {
  /** The style to play; absent means Western, the only style so far. */
  readonly style?: StyleId;
  /** Table options of a style other than Western; stored on the state as given. */
  readonly styleOptions?: Readonly<Record<string, unknown>>;
  readonly dealer?: Seat;
  readonly limit?: number;
  readonly settlement?: SettlementLevel;
  readonly tournament?: boolean;
  readonly specialHands?: readonly string[];
  /** House rule: hands this table plays without. */
  readonly excludedHands?: readonly string[];
  readonly goulash?: boolean;
  readonly goulashJokers?: "blank" | "two-bamboo";
  readonly goulashPool?: number;
  /**
   * Hand 1 dealt from a wall stacked in advance (`stack.ts`): a lesson's or a
   * test's chosen tiles. Needs a fixed `dealer`; checked by the style.
   */
  readonly stack?: StackedDeal;
}

/**
 * Roll two dice per seat; the unique highest total becomes East (I p. 18).
 * The book is silent on a tie, so all four throw again until one total is
 * highest. Every throw is kept so the table can show the dice.
 */
function rollForSeats(seed: string | number): {
  rolls: Record<Seat, number>;
  dealer: Seat;
  throws: Record<Seat, [number, number]>[];
} {
  const rng = createRng(`${seed}:seats`);
  const throws: Record<Seat, [number, number]>[] = [];
  for (;;) {
    const dice = Object.fromEntries(
      SEATS.map((seat) => [seat, [rng.int(6) + 1, rng.int(6) + 1] as [number, number]]),
    ) as Record<Seat, [number, number]>;
    throws.push(dice);
    const rolls = Object.fromEntries(SEATS.map((seat) => [seat, dice[seat][0] + dice[seat][1]])) as Record<Seat, number>;
    const best = Math.max(...SEATS.map((seat) => rolls[seat]));
    const winners = SEATS.filter((seat) => rolls[seat] === best);
    if (winners.length === 1) return { rolls, dealer: winners[0]!, throws };
  }
}

/** Start hand 1 from a seed. East starts at 14 and discards first. */
export function newGame(seed: string | number, options: NewGameOptions = {}): ApplyOk {
  if (options.style !== undefined && !isStyleId(options.style)) {
    throw new Error(`unknown style: ${String(options.style)}`);
  }
  const style = getStyle(options.style ?? DEFAULT_STYLE);
  style.checkOptions(options);
  const selected = options.dealer === undefined ? rollForSeats(seed) : null;
  const dealer = options.dealer ?? selected!.dealer;
  const events: Event[] = [];
  let seq = 0;
  const emit: Emit = (event) => {
    events.push({ ...event, seq } as Event);
    seq += 1;
  };
  const draft = {
    version: 1,
    seed,
    rngSteps: 0,
    handNumber: 1,
    dealer,
    prevailingWind: "E" as Wind,
    roundDealer: dealer,
    gameOver: false,
    ...style.initialState(options),
    players: [],
    wall: { tiles: [], front: 0, back: -1 },
    turn: dealer,
    phase: "draw" as const,
    lastDiscard: null,
    claimWindow: null,
    fishing: [],
    ledger: [],
    eventSeq: 0,
    lastDraw: null,
    result: null,
  } as unknown as Draft;
  if (selected !== null) draft.seatSelection = selected;
  if (options.style !== undefined) draft.style = options.style;
  if (options.styleOptions !== undefined) draft.styleOptions = { ...options.styleOptions };
  style.configureGame(draft, options);
  dealHand(draft, seed, 0, dealer, 1, events, emit, options.stack);
  draft.eventSeq = seq;
  return { state: draft as GameState, events };
}

export interface NextHandOptions {
  /**
   * A house rule changed between hands: the hands the table plays without
   * from this deal on. Omitted, the previous hand's list stays.
   */
  readonly excludedHands?: readonly string[];
}

/**
 * Deal the next hand after a finished one. The dealer repeats only when the
 * dealer won or the hand was drawn (R-030, R-032), as the style decides it
 * (Western: never after a Goulash, R-101). Not an Action: the
 * engine exposes it separately so `apply` never invents a deal.
 */
export function nextHand(state: GameState, options: NextHandOptions = {}): ApplyOk {
  if (state.phase !== "finished" || state.result === null) {
    throw new Error("nextHand requires a finished hand");
  }
  if (endsGame(state)) throw new Error("the game is over");
  const dealer = state.result.nextDealer;
  const draft = draftOf(state);
  if (endsRound(state)) {
    draft.prevailingWind = WINDS[WINDS.indexOf(state.prevailingWind) + 1]!;
    draft.roundDealer = dealer;
  }
  // A running score carries the finished hand's ledger and deposits forward.
  const scores = scoresNow(state);
  if (scores !== null) draft.scores = scores;
  styleFor(state).beforeNextDeal(draft, state);
  const events: Event[] = [];
  let seq = state.eventSeq;
  const emit: Emit = (event) => {
    events.push({ ...event, seq } as Event);
    seq += 1;
  };
  if (options.excludedHands !== undefined) {
    if (options.excludedHands.length > 0) draft.excludedHands = [...options.excludedHands];
    else delete draft.excludedHands;
  }
  emit({
    type: "NextDeal",
    dealer,
    hand: state.handNumber + 1,
    ...(options.excludedHands === undefined ? {} : { excludedHands: [...options.excludedHands] }),
  });
  dealHand(draft, state.seed, state.rngSteps, dealer, state.handNumber + 1, events, emit);
  draft.eventSeq = seq;
  return { state: draft as GameState, events };
}

/**
 * R-032: a round ends once every seat has dealt as East Wind. The deal passes one seat at a time (R-030), so the round ends with the
 * finished hand whose next dealer is the seat that opened the round.
 */
export function endsRound(state: GameState): boolean {
  if (state.phase !== "finished" || state.result === null) return false;
  const next = state.result.nextDealer;
  return next !== state.dealer && next === (state.roundDealer ?? "E");
}

/**
 * True when no further hand is dealt after this one. A style with its own
 * game length (`Style.endsGame`) decides for a finished hand; otherwise R-032:
 * the game is over once each of the four winds has had its round as Wind of
 * the Round - the hand that finishes the North round finishes the game.
 */
export function endsGame(state: GameState): boolean {
  if (state.gameOver === true) return true;
  const own = styleFor(state).endsGame;
  if (own !== undefined) return state.phase === "finished" && state.result !== null && own(state);
  return endsRound(state) && state.prevailingWind === WINDS[WINDS.length - 1];
}
