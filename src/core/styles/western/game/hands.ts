/**
 * What a seat's tiles make: the questions the reducer, the view and the bots
 * ask about a hand without changing anything.
 *
 * Which patterns are allowed, whether a hand is complete or wins on a
 * discard, what it waits on, what a fishing declaration is worth, and which
 * claims a discard opens.
 */

import { createHand, type Hand, type Meld } from "../../../kernel/hand.ts";
import { isExcluded, matchesAny, NO_CHOWS, tierExclusion } from "../match.ts";
import { DEFAULT_LIMIT, scoreHand, type ScoreResult } from "../score.ts";
import { TIER_FISHING, TIER_POINTS, type Tier } from "../patterns/types.ts";
import { isSuited, parseTile, PLAY_TILE_KEYS, suitTileKey, type PlayTile } from "../../../kernel/tiles.ts";
import {
  effectiveCount,
  nextSeat,
  playerOf,
  seatWindOf,
  tilesLeft,
  type ClaimRecord,
  type GameState,
  type PlayerState,
  type Seat,
} from "../../../kernel/game/state.ts";
import { countOf, removeKeys, sortKeys } from "../../../kernel/game/draft.ts";

function toPlayTiles(keys: readonly string[]): PlayTile[] {
  return keys.map((key) => parseTile(key) as PlayTile);
}

function meldsOf(player: PlayerState): Meld[] {
  return player.melds.map((meld) => ({
    kind: meld.kind,
    tiles: toPlayTiles(meld.tiles),
    exposed: meld.exposed,
  }));
}

/** Build the matcher's Hand for a seat, optionally adding one tile. */
export function buildHand(
  state: GameState,
  seat: Seat,
  options: {
    readonly extra?: string;
    readonly winningTile?: string | null;
    readonly selfDrawn?: boolean;
    readonly concealedOverride?: readonly string[];
    readonly meldOverride?: readonly Meld[];
  } = {},
): Hand | null {
  const player = playerOf(state, seat);
  const concealed = options.concealedOverride ?? player.hand;
  try {
    return createHand({
      concealed: toPlayTiles(options.extra ? [...concealed, options.extra] : concealed),
      melds: options.meldOverride ?? meldsOf(player),
      flowers: player.flowers.map((key) => parseTile(key)),
      seasons: player.seasons.map((key) => parseTile(key)),
      winningTile: options.winningTile ?? null,
      selfDrawn: options.selfDrawn ?? false,
      seatWind: seatWindOf(state, seat),
      prevailingWind: state.prevailingWind,
    });
  } catch {
    return null;
  }
}

/**
 * House rules ride in `excludedHands` beside the hands a table leaves out, so
 * a deal, a save and a replay carry them with no field of their own. Each is
 * a token the engine reads here, never a pattern id.
 *
 * `GOULASH_NO_HALF_LIMIT`: "No half-limit hands are permitted during a
 * Goulash" (C p. 55, interesting idea 5; RULES.md Part III §3.3). In a Goulash
 * hand, whatever would score at half limit is left out, so it cannot win and
 * is no fishing hand; a hand that is also another pattern scores as that.
 */
export const GOULASH_NO_HALF_LIMIT = "rule:goulash-no-half-limit";

/**
 * "No Goulash after a hand in which no player wins" (C p. 62, C1): a drawn
 * hand is followed by an ordinary hand, and East keeps the deal as after any
 * drawn hand (I p. 22).
 */
export const NO_GOULASH_AFTER_DRAW = "rule:no-goulash-after-draw";

/**
 * "Players may not win with the same hand in consecutive games" (C p. 62,
 * C2), read as the special hands only: the player who won the last hand with
 * special hand X may not win the next one with X (`state.lastSpecialWin`).
 * Ordinary hands are never barred and another seat may still win with X.
 */
export const NO_SAME_SPECIAL_TWICE = "rule:no-same-special-twice";

/**
 * "East Wind is played only once by each player" (C p. 55, C5): the deal
 * passes after a win and after a drawn hand, so a round is four hands. A
 * Goulash that follows a draw is still played by the same East (R-101) and
 * then the deal passes.
 */
export const EAST_ONCE_PER_PLAYER = "rule:east-once-per-player";

/**
 * "No double is awarded for all one suit when fishing" (C p. 55, C6): a
 * fishing hand's score leaves out the (j) three doubles for one suit with no
 * Winds or Dragons. A winning hand keeps it.
 */
export const FISHING_NO_ONE_SUIT_DOUBLE = "rule:fishing-no-one-suit-double";

/** True when the table plays with the house rule `rule`. */
export function hasRule(state: GameState, rule: string): boolean {
  return state.excludedHands?.includes(rule) === true;
}

/** True for an `excludedHands` entry that is a house rule rather than a hand. */
export function isRuleToken(entry: string): boolean {
  return entry.startsWith("rule:");
}

/**
 * What the engine leaves out of this hand: the hands the table plays without
 * by id, and by tier what a house rule bars from it. Pass this, never
 * `state.excludedHands` itself, to the matcher and the scorer. Give the seat
 * whose hand is asked about: a rule can bar a hand for one player only (C2).
 */
export function exclusionsOf(state: GameState, seat?: Seat): readonly string[] {
  const listed = state.excludedHands ?? [];
  const goulash = state.goulash === true;
  if (!goulash && !listed.some(isRuleToken)) return listed;
  const hands = listed.filter((entry) => !isRuleToken(entry));
  // C2: the special hand this seat won the last hand with is barred for it.
  const last = state.lastSpecialWin;
  if (seat !== undefined && last !== undefined && last.seat === seat && listed.includes(NO_SAME_SPECIAL_TWICE)) {
    hands.push(last.patternId);
  }
  // A Goulash allows no chow outside a specialty hand (I p. 21, no. 27).
  if (goulash) hands.push(NO_CHOWS);
  if (goulash && listed.includes(GOULASH_NO_HALF_LIMIT)) hands.push(tierExclusion("half"));
  return hands;
}

/** Tournament/agreed special-hand filter (R105(7)-(8), R106). */
export const ORDINARY_PATTERNS = new Set(["ordinary-mahjong"]);

export function allowedPattern(state: GameState, patternId: string, tier: Tier, seat?: Seat): boolean {
  if (isExcluded(exclusionsOf(state, seat), patternId, tier)) return false;
  if (
    state.specialHands !== undefined &&
    !ORDINARY_PATTERNS.has(patternId) &&
    !state.specialHands.includes(patternId)
  ) {
    return false;
  }
  if (
    state.tournament === true &&
    !ORDINARY_PATTERNS.has(patternId) &&
    state.specialHands?.includes(patternId) !== false
  ) {
    const recent = state.recentSpecialHands ?? [];
    if (
      recent.length >= 2 &&
      recent[recent.length - 1] === patternId &&
      recent[recent.length - 2] === patternId
    ) {
      return false;
    }
  }
  return true;
}

/** True when the seat's current hand plus `tile`, taken from a discard, matches a catalogue hand. */
function completesFromDiscard(state: GameState, seat: Seat, tile: string): boolean {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return false;
  if (countOf(player.hand, tile) >= 4) return false;
  const hand = buildHand(state, seat, { extra: tile, winningTile: tile, selfDrawn: false });
  return (
    hand !== null &&
    matchesAny(hand, (pattern, tier) => allowedPattern(state, pattern.id, tier, seat), undefined, exclusionsOf(state, seat))
  );
}

/** True when the seat's current hand plus `tile` matches a catalogue hand. */
export function winsOnDiscard(state: GameState, seat: Seat, tile: string): boolean {
  return completesFromDiscard(state, seat, tile);
}

/**
 * The tiles of a wait that win only when the seat draws them itself: they
 * complete a self-drawn-only hand (Buried Treasure), so the same tile thrown
 * by another player is no win. Said on the Fishing button so a player does not
 * wait for a discard that cannot win.
 */
export function drawOnlyWaits(state: GameState, seat: Seat, wait: readonly string[]): string[] {
  return wait.filter((tile) => !completesFromDiscard(state, seat, tile));
}

/** True when the seat's current 14-effective hand is already a win. */
export function handIsComplete(state: GameState, seat: Seat, winningTile: string): ScoreResult | null {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 14) return null;
  const hand = buildHand(state, seat, { winningTile, selfDrawn: true });
  if (hand === null) return null;
  const score = scoreHand(hand, {
    limit: state.limit ?? DEFAULT_LIMIT,
    goulash: state.goulash === true,
    excluded: exclusionsOf(state, seat),
  });
  if (score.winning === null || !allowedPattern(state, score.winning.pattern.id, score.winning.tier, seat)) return null;
  return score;
}

/**
 * A complete hand that only a Goulash's half-limit bar keeps from winning
 * (C p. 55, `GOULASH_NO_HALF_LIMIT`), so the table can say why there is no
 * Mah Jong (#393): your own 14 tiles on your turn, or the discard you are
 * asked about. The bar itself is unchanged; this only names what it leaves out.
 */
export interface BarredWin {
  readonly pattern: string;
  readonly name: string;
  readonly tier: Tier;
  readonly points: number | null;
  readonly scoringWhen: string | null;
  /** "self-drawn": your tiles on your turn; "discard": the discard you are asked about. */
  readonly on: "self-drawn" | "discard";
}

export function barredWinOf(state: GameState, seat: Seat): BarredWin | null {
  if (state.goulash !== true || !(state.excludedHands ?? []).includes(GOULASH_NO_HALF_LIMIT)) return null;
  const open: GameState = { ...state, excludedHands: (state.excludedHands ?? []).filter((entry) => entry !== GOULASH_NO_HALF_LIMIT) };
  const player = playerOf(state, seat);
  if (state.phase === "discard" && state.turn === seat && state.lastDraw !== null && state.lastDraw.seat === seat) {
    if (effectiveCount(player) !== 14 || handIsComplete(state, seat, state.lastDraw.tile) !== null) return null;
    const score = handIsComplete(open, seat, state.lastDraw.tile);
    return score?.winning == null ? null : barred(score, "self-drawn");
  }
  const window = state.claimWindow;
  if (state.phase === "claim" && window !== null && window.discarder !== seat && window.pending.includes(seat)) {
    if (completesFromDiscard(state, seat, window.tile)) return null;
    if (!completesFromDiscard(open, seat, window.tile)) return null;
    const hand = buildHand(open, seat, { extra: window.tile, winningTile: window.tile, selfDrawn: false });
    if (hand === null) return null;
    const score = scoreHand(hand, { limit: state.limit ?? DEFAULT_LIMIT, goulash: true, excluded: exclusionsOf(open, seat) });
    return score.winning === null ? null : barred(score, "discard");
  }
  return null;
}

function barred(score: ScoreResult, on: BarredWin["on"]): BarredWin | null {
  const winning = score.winning;
  if (winning === null || winning.tier !== "half") return null;
  return {
    pattern: winning.pattern.id,
    name: winning.pattern.name,
    tier: winning.tier,
    points: score.points,
    scoringWhen: winning.pattern.scoringWhen ?? null,
    on,
  };
}

/**
 * Every tile that completes the seat's 13-effective hand. The wait is the
 * full set, canonical order; this is what a fishing announcement fixes.
 */
export function waitsOf(state: GameState, seat: Seat): string[] {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return [];
  const held = [
    ...player.hand,
    ...player.melds.flatMap((meld) => meld.tiles),
  ];
  const waits: string[] = [];
  for (const key of PLAY_TILE_KEYS) {
    if (countOf(held, key) >= 4) continue;
    // A wait is a tile that would win when drawn, so self-drawn-only patterns
    // count here even though they can never be claimed off a discard.
    const hand = buildHand(state, seat, { extra: key, selfDrawn: true });
    if (
      hand !== null &&
      matchesAny(hand, (pattern, tier) => allowedPattern(state, pattern.id, tier, seat), undefined, exclusionsOf(state, seat))
    ) {
      waits.push(key);
    }
  }
  return waits;
}

function tierRank(tier: Tier): number {
  const points = TIER_POINTS[tier];
  return points === null ? -1 : points;
}

function fishingFigure(tier: Tier): number | null {
  return tier === "calculate" ? null : TIER_FISHING[tier];
}

/**
 * The announced tier and printed fishing figure: the highest among the hands
 * that would complete the wait. An ordinary/Purity/All Honour completion uses
 * its ground score without the 20 for Mah Jong (I p. 32).
 */
export function fishingValueFor(
  state: GameState,
  seat: Seat,
  wait: readonly string[],
): { readonly tier: Tier; readonly value: number | null; readonly hand: string } | null {
  let bestTier: Tier | null = null;
  let bestHand: string | null = null;
  let bestValue: number | null = null;
  let bestRank = -1;
  for (const tile of wait) {
    const hand = buildHand(state, seat, {
      extra: tile,
      winningTile: tile,
      selfDrawn: true,
    });
    if (hand === null) continue;
    const score = scoreHand(hand, {
      withoutMahJongBonus: true,
      firstDiscardByEast: state.firstDiscardClaimedBy === seat,
      goulash: state.goulash === true,
      excluded: exclusionsOf(state, seat),
      noOneSuitDouble: hasRule(state, FISHING_NO_ONE_SUIT_DOUBLE),
    });
    const winning = score.winning;
    if (winning === null) continue;
    const value =
      winning.tier === "calculate"
        ? score.points
        : fishingFigure(winning.tier);
    if (value === null) continue;
    const rank = tierRank(winning.tier);
    if (bestTier === null || rank > bestRank) {
      bestTier = winning.tier;
      bestHand = winning.pattern.name;
      bestValue = value;
      bestRank = rank;
    }
  }
  return bestTier === null || bestHand === null
    ? null
    : { tier: bestTier, value: bestValue, hand: bestHand };
}

/** The announcement available to a player who is one tile from mah jong. */
export function fishingDeclarationFor(
  state: GameState,
  seat: Seat,
): {
  readonly wait: string[];
  readonly tier: Tier;
  readonly value: number | null;
  /** Name of the hand being fished for. */
  readonly hand: string;
} | null {
  if (state.fishing.some((declaration) => declaration.seat === seat)) return null;
  const wait = waitsOf(state, seat);
  if (wait.length === 0) return null;
  const scored = fishingValueFor(state, seat, wait);
  if (scored === null) return null;
  return { wait, tier: scored.tier, value: scored.value, hand: scored.hand };
}

/**
 * A shown fish when the hand ends: what the seat is fishing for now, or null
 * when it showed no fish or has given its wait up since (a claim, a kong or a
 * discard that broke it). A fishing hand is a losing hand that is scored when
 * the hands are exposed (I p. 21 #24, p. 24, p. 32), so the figure is that of
 * the hand held at the end, not of the one first announced.
 */
export function fishingAtEnd(
  state: GameState,
  seat: Seat,
): { readonly tier: Tier; readonly value: number | null; readonly hand: string } | null {
  if (!state.fishing.some((declaration) => declaration.seat === seat)) return null;
  const wait = waitsOf(state, seat);
  return wait.length === 0 ? null : fishingValueFor(state, seat, wait);
}

/** One discard that would leave the seat fishing, and what for. */
export interface FishingDiscard {
  readonly tile: string;
  /** Name of the hand the seat would be fishing for. */
  readonly hand: string;
  readonly tier: Tier;
}

/**
 * The discards that would leave the turn seat fishing: each distinct tile in
 * hand whose discard is followed by the Fishing offer (`fishingDeclarationFor`
 * on the hand without it), in hand order. Empty outside the seat's discard
 * turn and once the seat has shown the fish. A table-side hint only: the
 * offer itself still comes after the discard, as the reducer makes it.
 */
export function fishingDiscards(state: GameState, seat: Seat): FishingDiscard[] {
  if (state.phase !== "discard" || state.turn !== seat) return [];
  if (state.fishing.some((declaration) => declaration.seat === seat)) return [];
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 14) return [];
  const found: FishingDiscard[] = [];
  for (const tile of new Set(player.hand)) {
    const hand = player.hand.slice();
    hand.splice(hand.indexOf(tile), 1);
    const after: GameState = {
      ...state,
      players: state.players.map((entry) => (entry.seat === seat ? { ...entry, hand } : entry)),
    };
    const declaration = fishingDeclarationFor(after, seat);
    if (declaration !== null) found.push({ tile, hand: declaration.hand, tier: declaration.tier });
  }
  return found;
}

function chowKeys(suit: PlayTile, start: number): string[] {
  if (suit.kind !== "suited") return [];
  return [start, start + 1, start + 2].map((rank) => suitTileKey(suit.suit, rank));
}

export function completesAsChow(
  state: GameState,
  seat: Seat,
  handKeys: readonly string[],
  chow: readonly string[],
  needed: readonly string[],
): boolean {
  const player = playerOf(state, seat);
  const concealed = handKeys.slice();
  if (!removeKeys(concealed, needed)) return false;
  const melds: Meld[] = [
    ...meldsOf(player),
    { kind: "chow", tiles: toPlayTiles(chow), exposed: true },
  ];
  const hand = buildHand(state, seat, { concealedOverride: concealed, meldOverride: melds });
  // A chow claimed to win is a win like any other: the table's hand set
  // applies to it too.
  return (
    hand !== null &&
    matchesAny(hand, (pattern, tier) => allowedPattern(state, pattern.id, tier, seat), undefined, exclusionsOf(state, seat))
  );
}

/**
 * Every claim the seat may make on `tile`, in one deterministic order:
 * mahjong, pung, kong, then each chow variant. Fishing does not narrow the
 * claim list: a fishing player may still pung, kong or chow (R67-R68).
 */
export function claimOptions(
  state: GameState,
  seat: Seat,
  tile: string,
  discarder: Seat,
  source: "discard" | "kong" = "discard",
): ClaimRecord[] {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return [];
  const options: ClaimRecord[] = [];

  if (winsOnDiscard(state, seat, tile)) {
    options.push({ seat, kind: "mahjong", tiles: [tile] });
  }
  if (source === "kong") return options;

  const copies = countOf(player.hand, tile);
  if (copies >= 2) options.push({ seat, kind: "pung", tiles: [tile, tile, tile] });
  if (copies >= 3 && tilesLeft(state) > 0) {
    options.push({ seat, kind: "kong", tiles: [tile, tile, tile, tile] });
  }

  // A chow may be claimed by the player on the discarder's right (the next
  // seat in turn order), or by any player when it completes the hand (R-060,
  // R-061; I pp. 15, 21). Nothing else limits the claim: how many chows a
  // hand may hold is a rule of the finished hand, which the matcher checks
  // (one in an Ordinary or Purity hand, R-019; one in Imperial Jade and Three
  // Great Scholars; a whole run in Dragon's Tail, Dragon's Gates, Dragon's
  // Teeth or Red Lantern; none outside a specialty hand in a Goulash, R-102).
  // The claim cannot know which hand the player is building, so it does not
  // guess (report #285; owner ruling 2026-11-22).
  const parsed = parseTile(tile);
  if (isSuited(parsed)) {
    const right = seat === nextSeat(discarder);
    for (const start of [parsed.rank - 2, parsed.rank - 1, parsed.rank]) {
      if (start < 1 || start > 7) continue;
      const chow = chowKeys(parsed, start);
      const needed = chow.filter((key) => key !== tile);
      if (needed.length !== 2) continue;
      if (!needed.every((key) => countOf(player.hand, key) > 0)) continue;
      if (!right && !completesAsChow(state, seat, player.hand, chow, needed)) continue;
      options.push({ seat, kind: "chow", tiles: sortKeys(chow) });
    }
  }
  return options;
}

/** R82: no Wind, Dragon, pair, Pung/Chow, terminal, Season or Flower. */
export function isFeaturelessHand(state: GameState, seat: Seat): boolean {
  const player = playerOf(state, seat);
  if (player.flowers.length > 0 || player.seasons.length > 0) return false;
  const counts = new Map<string, number>();
  for (const key of player.hand) counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const [key, count] of counts) {
    const tile = parseTile(key);
    if (tile.kind === "wind" || tile.kind === "dragon") return false;
    if (tile.kind === "suited" && (tile.rank === 1 || tile.rank === 9)) return false;
    if (count >= 2) return false;
  }
  for (const [key] of counts) {
    const tile = parseTile(key);
    if (tile.kind !== "suited") continue;
    for (const start of [tile.rank - 2, tile.rank - 1, tile.rank]) {
      if (start < 1 || start > 7) continue;
      const run = [start, start + 1, start + 2].map((rank) =>
        suitTileKey(tile.suit, rank),
      );
      if (run.every((runKey) => counts.has(runKey))) return false;
    }
  }
  return true;
}
