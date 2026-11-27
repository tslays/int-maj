/**
 * Singapore claims, wins and settlement (rules/singapore/RULES.md, Parts I-II):
 *   - chow only from the player on one's left; pong and kong from anyone
 *     (S-022-S-024)
 *   - a missed or sacred discard may not be claimed to win or pong until the
 *     player's own next turn (S-027, S-028)
 *   - Thirteen Wonders takes a discard ahead of a nearer winner (S-026)
 *   - a win needs 1 tai (S-051); payment doubles with each tai, the shooter
 *     pays double, a self-draw is paid double by all (S-101-S-103)
 *   - a drawn hand passes the deal only when a kong was declared (S-130)
 */

import { PLAY_TILE_KEYS } from "../../kernel/tiles.ts";
import type { Action } from "../../kernel/game/actions.ts";
import {
  SEATS,
  effectiveCount,
  nextSeat,
  playerOf,
  tilesLeft,
  type ClaimRecord,
  type GameState,
  type LedgerEntry,
  type Seat,
} from "../../kernel/game/state.ts";
import { type ApplyError, type Draft, type Emit, countOf, sortKeys } from "../../kernel/game/draft.ts";
import type { Event } from "../../kernel/game/events.ts";
import { capOf, optionsOf } from "./options.ts";
import { handOf, updateHand } from "./hand-state.ts";
import { isHeavenly, isThirteenWonders, scoreWin, unitFor, type TaiElement, type TaiScore } from "./tai.ts";
import { completesDisplay, liableOnDiscard, reachesCapOn } from "./liability.ts";

function barredFor(state: GameState, seat: Seat): readonly string[] {
  return handOf(state).barred[seat] ?? [];
}

/** The score `seat` would have winning on another player's `tile`, or null. */
function discardWin(state: GameState, seat: Seat, tile: string, robbedKong = false): TaiScore | null {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return null;
  return scoreWin(state, seat, {
    concealed: [...player.hand, tile],
    winningTile: tile,
    selfDrawn: false,
    robbedKong,
  });
}

export function winsOnDiscard(state: GameState, seat: Seat, tile: string): boolean {
  if (barredFor(state, seat).includes(tile)) return false;
  return discardWin(state, seat, tile) !== null;
}

/**
 * S-042: a concealed kong can be robbed only by a player completing Thirteen
 * Wonders. The seat must hold the other 13 tiles (no sets out) and the tile must
 * complete them; a tile it passed up or threw (S-027, S-028) is barred, as for any win.
 */
export function robsConcealedKong(state: GameState, seat: Seat, tile: string): boolean {
  if (barredFor(state, seat).includes(tile)) return false;
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return false;
  return isThirteenWonders([...player.hand, tile], player.melds);
}

export function isWinningHand(state: GameState, seat: Seat, winningTile: string): boolean {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 14) return false;
  return scoreWin(state, seat, { concealed: player.hand, winningTile, selfDrawn: true }) !== null;
}

/**
 * The dealer's dealt tiles (S-090): the turn engine offers a self-drawn win only
 * for a tile drawn this turn (`lastDraw`), and the dealer has drawn nothing. So
 * the win on the deal is this style's own action, in the same shape as any
 * self-drawn win, which keeps the bots and the table's button as they are. It
 * is open only before any discard, while the dealer holds all 14 tiles; the
 * "winning tile" is the last of them, which only has to be in the hand.
 */
function dealtWinTile(state: GameState, seat: Seat): string | null {
  if (state.phase !== "discard" || state.turn !== seat || state.lastDraw !== null) return null;
  if (!isHeavenly(state, seat)) return null;
  const hand = playerOf(state, seat).hand;
  const tile = hand[hand.length - 1];
  return tile !== undefined && isWinningHand(state, seat, tile) ? tile : null;
}

export function extraActions(state: GameState, seat: Seat): Action[] {
  return dealtWinTile(state, seat) === null ? [] : [{ type: "Win", seat, kind: "self-drawn" }];
}

export function applyExtra(draft: Draft, action: Action, _events: Event[], emit: Emit): ApplyError | null | undefined {
  if (action.type !== "Win" || action.kind !== "self-drawn") return undefined;
  const tile = dealtWinTile(draft as GameState, action.seat);
  return tile === null ? undefined : finishWin(draft, action.seat, null, true, tile, emit);
}

export function waitsOf(state: GameState, seat: Seat): string[] {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return [];
  const held = [...player.hand, ...player.melds.flatMap((meld) => meld.tiles)];
  return PLAY_TILE_KEYS.filter(
    (key) =>
      countOf(held, key) < 4 &&
      scoreWin(state, seat, { concealed: [...player.hand, key], winningTile: key, selfDrawn: true }) !== null,
  );
}

function chowsWith(hand: readonly string[], tile: string): string[][] {
  if (!/^[bco][1-9]$/.test(tile)) return [];
  const suit = tile[0]!;
  const rank = Number(tile[1]);
  const out: string[][] = [];
  for (const start of [rank - 2, rank - 1, rank]) {
    if (start < 1 || start > 7) continue;
    const chow = [start, start + 1, start + 2].map((r) => `${suit}${r}`);
    const needed = chow.filter((key) => key !== tile);
    if (needed.length === 2 && needed.every((key) => hand.includes(key))) out.push(sortKeys(chow));
  }
  return out;
}

export function claimOptions(
  state: GameState,
  seat: Seat,
  tile: string,
  discarder: Seat,
  source: "discard" | "kong" = "discard",
): ClaimRecord[] {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return [];
  const barred = barredFor(state, seat).includes(tile);
  const options: ClaimRecord[] = [];
  if (!barred && discardWin(state, seat, tile, source === "kong") !== null) {
    options.push({ seat, kind: "mahjong", tiles: [tile] });
  }
  if (source === "kong") return options;
  const copies = countOf(player.hand, tile);
  if (!barred && copies >= 2) options.push({ seat, kind: "pung", tiles: [tile, tile, tile] });
  if (copies >= 3 && tilesLeft(state) > 0) options.push({ seat, kind: "kong", tiles: [tile, tile, tile, tile] });
  if (seat === nextSeat(discarder)) {
    for (const chow of chowsWith(player.hand, tile)) options.push({ seat, kind: "chow", tiles: chow });
  }
  return options;
}

/**
 * H-8 "kong" (S-131): the player who has just drawn the last available tile may
 * kong with it (a concealed kong of four, or an added kong to a pung). Nothing
 * is left to replace it, so the kernel pays it (`onKong`) and ends the hand
 * drawn, unless a player robs an added kong. With the default "win-only" the
 * last tile can only win.
 */
export function kongWithoutReplacement(state: GameState, seat: Seat, tile: string): boolean {
  return optionsOf(state).lastTile === "kong" && state.lastDraw?.seat === seat && state.lastDraw.tile === tile;
}

/** A chow claim is never itself the win: a win on the discard is claimed as Mahjong. */
export function completesAsChow(): boolean {
  return false;
}

/** S-026: Thirteen Wonders takes the discard ahead of any other winner. */
export function claimRank(state: GameState, claim: ClaimRecord, _discarder: Seat, tile: string): number | undefined {
  if (claim.kind !== "mahjong") return undefined;
  const player = playerOf(state, claim.seat);
  return isThirteenWonders([...player.hand, tile], player.melds) ? 4 : undefined;
}

/** S-111: a discard claimed to complete a high-risk display, or to take the exposed tai to the cap, makes its discarder liable for a self-drawn win. */
export function onClaimed(draft: Draft, seat: Seat, claim: ClaimRecord, from: Seat, tile: string): void {
  const before = playerOf(draft as GameState, seat).melds.slice(0, -1);
  if (claim.kind === "mahjong") return;
  if (!completesDisplay(draft as GameState, before, tile) && !reachesCapOn(draft as GameState, seat, before, tile)) return;
  updateHand(draft, (hand) => ({ liable: { ...hand.liable, [seat]: from } }));
}

/** S-027: passing up a discard one could win on or pong bars that tile until one's own next turn. */
export function onPass(draft: Draft, seat: Seat, tile: string, _emit?: Emit): void {
  const window = draft.claimWindow;
  if (window === null) return;
  const could = claimOptions(draft as GameState, seat, tile, window.discarder, window.kind ?? "discard");
  if (!could.some((option) => option.kind === "mahjong" || option.kind === "pung")) return;
  updateHand(draft, (hand) => ({ barred: { ...hand.barred, [seat]: [...(hand.barred[seat] ?? []), tile] } }));
}

/**
 * After a throw: the seat's own turn is over, so its missed tiles are free
 * again and the tile it threw is sacred (S-028). The last available tile is
 * never discarded: a throw after it ends the hand drawn (S-131).
 */
export function afterDiscard(draft: Draft, seat: Seat, _events: Event[], emit: Emit): boolean {
  const tile = draft.lastDiscard?.tile;
  updateHand(draft, (hand) => ({
    barred: { ...hand.barred, [seat]: tile === undefined ? [] : [tile] },
    kongRun: { ...hand.kongRun, [seat]: 0 },
  }));
  if (tilesLeft(draft as GameState) === 0) {
    finishDrawn(draft, "the last available tile was drawn with no winner", emit);
    return true;
  }
  return false;
}

/** Who pays for all this win (S-110-S-114, S-043), or null. */
function liableFor(state: GameState, seat: Seat, from: Seat | null, selfDrawn: boolean, tile: string, score: TaiScore): Seat | null {
  if (score.thirteenWonders) return null;
  const hand = handOf(state);
  if (!selfDrawn && from !== null) return liableOnDiscard(state, seat, from, tile, false);
  const fresh = hand.freshKong;
  if (fresh !== null && fresh.seat === seat && hand.lastLoose?.seat === seat && hand.lastLoose.why === "kong") return fresh.from;
  return hand.liable[seat] ?? null;
}

/** The ledger entries a scored win pays (S-101-S-103, S-110); Practice grades its payment drill by them. */
export function winEntries(state: GameState, seat: Seat, from: Seat | null, selfDrawn: boolean, score: TaiScore, liable: Seat | null): LedgerEntry[] {
  const unit = unitFor(score.tai, capOf(state));
  const losers = SEATS.filter((other) => other !== seat);
  const entry = (payer: Seat, points: number, reason: string): LedgerEntry => ({ from: payer, to: seat, points, reason, kind: "win" });
  const words = `${score.handName}, ${score.tai} tai`;
  if (liable !== null) {
    const whole = selfDrawn || from === null ? unit * 2 * 3 : unit * 4;
    return [entry(liable, whole, `${words} (pays for all)`)];
  }
  // S-102: Thirteen Wonders is paid at the self-draw rate however it is won.
  if (selfDrawn || from === null || score.thirteenWonders) {
    return losers.map((payer) => entry(payer, unit * 2, `${words} (self-draw rate)`));
  }
  if (optionsOf(state).whoPays === "shooter") {
    return [entry(from, unit * 4, `${words} (the shooter pays for all)`)];
  }
  return losers.map((payer) => (payer === from ? entry(payer, unit * 2, `${words} (shooter)`) : entry(payer, unit, words)));
}

export function finishWin(
  draft: Draft,
  seat: Seat,
  from: Seat | null,
  selfDrawn: boolean,
  winningTile: string,
  emit: Emit,
  robbedKong = false,
): ApplyError | null {
  const player = playerOf(draft as GameState, seat);
  const score = scoreWin(draft as GameState, seat, {
    concealed: player.hand,
    winningTile,
    selfDrawn,
    robbedKong,
  });
  if (score === null) return { error: `the hand is not a winning hand with at least ${optionsOf(draft as GameState).minTai} tai`, state: draft as GameState };
  settle(draft, seat, from, selfDrawn, winningTile, score, emit);
  return null;
}

/** S-035: eight flowers win at once with the limit; seven win on the eighth, its drawer paying as the shooter. */
export function checkEightFlowers(draft: Draft, seat: Seat, tile: string, emit: Emit): void {
  if (!/^[fs][1-4]$/.test(tile)) return;
  const cap = capOf(draft as GameState);
  const count = (who: Seat): number => {
    const player = playerOf(draft as GameState, who);
    return player.flowers.length + player.seasons.length;
  };
  const limit = (id: string, name: string): TaiScore => {
    const element: TaiElement = { id, name, tai: cap, limit: true, rule: "S-035" };
    return { base: cap, tai: cap, raw: cap, limit: true, elements: [element], handId: id, handName: name, thirteenWonders: false };
  };
  if (count(seat) === 8) {
    settle(draft, seat, null, true, tile, limit("eight-flowers", "Eight Flowers"), emit);
    return;
  }
  const robber = SEATS.find((other) => other !== seat && count(other) === 7);
  if (robber !== undefined) settle(draft, robber, seat, false, tile, limit("robbing-the-eighth", "Robbing the Eighth"), emit);
}

function settle(draft: Draft, seat: Seat, from: Seat | null, selfDrawn: boolean, winningTile: string, score: TaiScore, emit: Emit): void {
  const liable = liableFor(draft as GameState, seat, from, selfDrawn, winningTile, score);
  const details = {
    tai: score.tai,
    raw: score.raw,
    base: score.base,
    limit: score.limit,
    cap: capOf(draft as GameState),
    unit: unitFor(score.tai, capOf(draft as GameState)),
    elements: score.elements.map((element) => ({ ...element })),
    ...(liable === null ? {} : { paidForAllBy: liable }),
    // The result screen says where the deal goes next (S-121, S-122).
    ...dealNote(draft, seat === draft.dealer ? draft.dealer : nextSeat(draft.dealer)),
  };
  emit({ type: "WinDeclared", seat, from, selfDrawn, tile: winningTile, patternId: score.handId, tier: null, points: score.tai });
  emit({
    type: "HandScored",
    seat,
    patternId: score.handId,
    patternName: score.handName,
    tier: null,
    points: score.tai,
    limit: capOf(draft as GameState),
    matches: score.elements.map((element) => element.id),
  });
  const entries = winEntries(draft as GameState, seat, from, selfDrawn, score, liable);
  draft.ledger.push(...entries);
  emit({ type: "Payments", entries });

  draft.phase = "finished";
  draft.claimWindow = null;
  draft.lastDiscard = null;
  draft.lastDraw = null;
  draft.turn = seat;
  draft.result = {
    kind: "win",
    winner: seat,
    from,
    selfDrawn,
    patternId: score.handId,
    patternName: score.handName,
    tier: null,
    points: score.tai,
    ground: null,
    doubles: null,
    raw: null,
    items: null,
    limit: capOf(draft as GameState),
    // S-121: the dealer keeps the deal on a win; otherwise it passes on.
    nextDealer: seat === draft.dealer ? draft.dealer : nextSeat(draft.dealer),
    reason: `win: ${score.handName}, ${score.tai} tai`,
    details,
  };
}

/**
 * What the result screen needs to explain the deal: who dealt, who deals next,
 * the prevailing wind, and whether this hand closes the round (S-122: the deal
 * is back with the First Dealer) and so the game (S-123: the North round).
 */
function dealNote(draft: Draft, nextDealer: Seat): { dealer: Seat; nextDealer: Seat; round: string; roundEnds: boolean } {
  return {
    dealer: draft.dealer,
    nextDealer,
    round: draft.prevailingWind,
    roundEnds: nextDealer !== draft.dealer && nextDealer === (draft.roundDealer ?? "E"),
  };
}

export function finishDrawn(draft: Draft, reason: string, emit: Emit): void {
  const kongs = handOf(draft as GameState).kongs;
  draft.phase = "finished";
  draft.claimWindow = null;
  draft.lastDraw = null;
  draft.result = {
    kind: "drawn",
    winner: null,
    from: null,
    selfDrawn: false,
    patternId: null,
    patternName: null,
    tier: null,
    points: null,
    ground: null,
    doubles: null,
    raw: null,
    items: null,
    limit: capOf(draft as GameState),
    // S-130: the dealer deals again unless a kong was declared this hand.
    nextDealer: kongs > 0 ? nextSeat(draft.dealer) : draft.dealer,
    reason,
    // The result screen says why the deal passed, or did not (S-130).
    details: { drawn: true, kongs, ...dealNote(draft, kongs > 0 ? nextSeat(draft.dealer) : draft.dealer) },
  };
  emit({ type: "DrawnHand", reason, dealer: draft.dealer });
}
