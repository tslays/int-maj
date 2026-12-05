/**
 * Riichi turn flow (rules/riichi/RULES.md Part I): calls, riichi, furiten,
 * quads, the abortive draws and what a seat may do on its turn.
 *
 *   - calls (J-021-J-024): chii from the player on the left, pon and kan
 *     from anyone, ron by anyone not furiten; no call once the live wall is
 *     empty; no swap-calling after a call (kuikae)
 *   - riichi (J-040-J-047): a closed ready hand, enough tiles left and
 *     points; the deposit is paid once the discard stands; the hand is then
 *     locked: only the drawn tile is thrown, and only a closed quad that
 *     keeps every reading
 *   - furiten (J-050, J-051): by the seat's own discards, for a passed
 *     winning tile until its next discard, and for good once in riichi
 *   - quads (J-030-J-032): at most four; a kan dora each, turned at once
 *   - abortive draws (J-080, H-8): nine terminals, four winds, four riichi,
 *     four quads
 */

import type { Action } from "../../kernel/game/actions.ts";
import { applyDiscard } from "../../kernel/game/reduce.ts";
import { payIntoPot, scoresNow } from "../../kernel/game/pot.ts";
import {
  SEATS,
  effectiveCount,
  nextSeat,
  playerOf,
  seatWindOf,
  tilesLeft,
  type ClaimRecord,
  type GameState,
  type MeldState,
  type Seat,
} from "../../kernel/game/state.ts";
import { type ApplyError, type Draft, type Emit, draftPlayer, sortKeys } from "../../kernel/game/draft.ts";
import type { Event } from "../../kernel/game/events.ts";
import { kindKey, sameKind } from "../../kernel/tiles.ts";
import { rulesOf } from "./options.ts";
import { handOf, updateHand, type RiichiHand } from "./hand-state.ts";
import { isValidHand, readingsOf, splits, waitsFor } from "./shape.ts";
import { scoreHand, type RiichiScore } from "./score.ts";
import { MAX_QUADS, doraIndicators, indicatorIndex, isOrphan, isWind, kindCounts, kindOf, keyOf, uraIndicators, windIndex, isDragon } from "./tiles.ts";
import type { WinSituation } from "./yaku.ts";
import { abortiveDraw, exhaustiveAnswer, finishWin } from "./settle.ts";

// Facts of the hand ----------------------------------------------------------

export function inRiichi(state: GameState, seat: Seat): boolean {
  return handOf(state).riichi[seat] !== undefined;
}

/** A hand with no called tile; a closed quad keeps it closed. */
export function isClosed(melds: readonly MeldState[]): boolean {
  return melds.every((meld) => !meld.exposed);
}

/** The seat's first go-round is unbroken: it has not discarded, and nobody has called (J-045, J-080, J-110). */
export function firstGoRound(state: GameState, seat: Seat): boolean {
  const hand = handOf(state);
  return hand.pond[seat].length === 0 && hand.calls === 0;
}

/** The dora indicators face up now. */
export function indicatorsNow(state: GameState): string[] {
  return doraIndicators(state, handOf(state).quads.length);
}

/**
 * J-051: the seat may not win by ron: a tile that completes its hand is
 * among its own discards (`throwing` adds one about to be thrown), it let a
 * winning tile pass since its last discard, or it did so in riichi.
 */
export function isFuriten(state: GameState, seat: Seat, throwing?: string): boolean {
  const hand = handOf(state);
  if (hand.riichiFuriten.includes(seat)) return true;
  const pond = hand.pond[seat];
  if (throwing === undefined && hand.passed[seat] !== undefined && hand.passed[seat] === pond.length) return true;
  const player = playerOf(state, seat);
  const concealed = throwing === undefined ? player.hand : withoutOne(player.hand, throwing);
  const waits = waitsFor(concealed, player.melds);
  const thrown = new Set([...pond.map((entry) => kindOf(entry.tile)), ...(throwing === undefined ? [] : [kindOf(throwing)])]);
  return waits.some((wait) => thrown.has(wait));
}

/** Why a seat is furiten right now, each way on its own (a seat can be furiten in several at once). */
export interface FuritenReasons {
  /** Own discards (faces as thrown) that are a tile the hand waits on, each once; empty when none. */
  readonly discards: readonly string[];
  /** The tiles the hand waits on (kinds, as keys): the discards above are among them. */
  readonly waits: readonly string[];
  /** A winning tile passed since the seat's last throw (J-051.2): ends with its next discard. */
  readonly temporary: boolean;
  /** A winning tile passed after riichi (J-051.3): lasts the rest of the hand. */
  readonly riichi: boolean;
}

/** The ways the seat is furiten now (J-051), or null when it is not. Agrees with `isFuriten` between turns (13 tiles in all). */
export function furitenReasons(state: GameState, seat: Seat): FuritenReasons | null {
  if (!isFuriten(state, seat)) return null;
  const hand = handOf(state);
  const player = playerOf(state, seat);
  const waits = waitsFor(player.hand, player.melds);
  const kinds = new Set(waits);
  const discards = [...new Set(hand.pond[seat].filter((entry) => kinds.has(kindOf(entry.tile))).map((entry) => entry.tile))];
  return {
    discards,
    waits: waits.map(keyOf),
    temporary: hand.passed[seat] !== undefined && hand.passed[seat] === hand.pond[seat].length,
    riichi: hand.riichiFuriten.includes(seat),
  };
}

function withoutOne(keys: readonly string[], key: string): string[] {
  const out = [...keys];
  const at = out.indexOf(key);
  if (at >= 0) out.splice(at, 1);
  return out;
}

/**
 * How a win by `seat` comes about now. With `preview` it is a win still to
 * come (the waits panel): only the seat's riichi counts, none of the
 * moment's own yaku (ippatsu, the first go-round, the last tile, a
 * replacement tile).
 */
export function situationFor(state: GameState, seat: Seat, selfDrawn: boolean, robbedKong: boolean, preview = false): WinSituation {
  const hand = handOf(state);
  const riichi = hand.riichi[seat];
  if (preview) {
    return {
      selfDrawn,
      riichi: riichi === undefined ? 0 : riichi.double ? 2 : 1,
      ippatsu: false,
      chankan: false,
      rinshan: false,
      haitei: false,
      houtei: false,
      tenhou: false,
      chiihou: false,
      renhou: false,
      seatWind: windIndex(seatWindOf(state, seat)),
      roundWind: windIndex(state.prevailingWind),
    };
  }
  const dealer = seat === state.dealer;
  const first = firstGoRound(state, seat);
  const lastTile = tilesLeft(state) === 0;
  const loose = selfDrawn && state.lastDraw?.seat === seat && state.lastDraw.end === "loose";
  return {
    selfDrawn,
    riichi: riichi === undefined ? 0 : riichi.double ? 2 : 1,
    ippatsu: hand.ippatsu.includes(seat),
    chankan: robbedKong,
    rinshan: loose,
    haitei: selfDrawn && lastTile && !loose,
    houtei: !selfDrawn && !robbedKong && lastTile,
    tenhou: selfDrawn && dealer && first && state.lastDraw === null,
    chiihou: selfDrawn && !dealer && first && state.lastDraw?.seat === seat && state.lastDraw.end === "front",
    renhou: !selfDrawn && !dealer && first,
    seatWind: windIndex(seatWindOf(state, seat)),
    roundWind: windIndex(state.prevailingWind),
  };
}

/**
 * The score of `seat` winning with its concealed tiles `concealed` (the
 * winning tile among them), or null when that is no win (J-052). Ura dora
 * count only with `ura` (the hand is over and they are turned).
 */
export function scoreFor(
  state: GameState,
  seat: Seat,
  concealed: readonly string[],
  winningTile: string,
  selfDrawn: boolean,
  robbedKong: boolean,
  ura: boolean,
  preview = false,
): RiichiScore | null {
  const hand = handOf(state);
  const quads = hand.quads.length;
  return scoreHand({
    concealed,
    melds: playerOf(state, seat).melds,
    winningTile,
    situation: situationFor(state, seat, selfDrawn, robbedKong, preview),
    dealer: seat === state.dealer,
    doraIndicators: doraIndicators(state, quads),
    uraIndicators: ura ? uraIndicators(state, quads) : [],
    rules: rulesOf(state),
  });
}

/** True while a rob window on a kong is being opened or answered. */
function robbing(state: GameState): boolean {
  if (state.claimWindow?.kind === "kong") return true;
  // The kernel asks about a rob before it opens the window, while the konger's
  // turn is still in the discard phase; a discard's own claims are asked in
  // that phase too, but then the last discard is the turn player's.
  return state.phase === "discard" && state.lastDiscard?.seat !== state.turn;
}

/** J-051, J-052: `seat` may win on another player's `tile` (a discard or a quad's tile) now. */
export function winsOnDiscard(state: GameState, seat: Seat, tile: string): boolean {
  const player = playerOf(state, seat);
  if (seat === state.turn && state.phase === "discard") return false;
  if (effectiveCount(player) !== 13 || isFuriten(state, seat)) return false;
  return scoreFor(state, seat, [...player.hand, tile], tile, false, robbing(state), false) !== null;
}

/** J-054, H-15: only Thirteen Orphans robs a closed quad, of a tile it waits on. */
export function robsConcealedKong(state: GameState, seat: Seat, tile: string): boolean {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13 || player.melds.length > 0 || isFuriten(state, seat)) return false;
  return readingsOf([...player.hand, tile], [], tile, true).some((reading) => reading.kind === "orphans");
}

export function isWinningHand(state: GameState, seat: Seat, winningTile: string): boolean {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 14) return false;
  return scoreFor(state, seat, player.hand, winningTile, true, false, false) !== null;
}

/** Every kind that completes the seat's 13 tiles (J-050), as keys. */
export function waitsOf(state: GameState, seat: Seat): string[] {
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return [];
  return waitsFor(player.hand, player.melds).map(keyOf);
}

// Calls ----------------------------------------------------------------------

/** Every distinct way to take `count` tiles of `kind` from `hand` (a red five or a plain one). */
function choices(hand: readonly string[], kind: string, count: number): string[][] {
  const held = hand.filter((key) => sameKind(key, kind));
  if (held.length < count) return [];
  const out = new Map<string, string[]>();
  const pick = (from: number, chosen: string[]): void => {
    if (chosen.length === count) {
      const sorted = sortKeys(chosen);
      out.set(sorted.join(","), sorted);
      return;
    }
    for (let at = from; at < held.length; at++) pick(at + 1, [...chosen, held[at]!]);
  };
  pick(0, []);
  return [...out.values()];
}

/** J-023: the kinds a seat may not throw after calling `tile` for `kind` with `tiles`. */
export function swapKinds(kind: "chow" | "pung", tiles: readonly string[], tile: string): string[] {
  const called = kindOf(tile);
  const out = [keyOf(called)];
  if (kind === "chow") {
    const first = Math.min(...tiles.map(kindOf));
    // Called at one end of the sequence: the tile beyond the other end is barred too.
    if (called === first && (first % 9) + 3 <= 8) out.push(keyOf(first + 3));
    if (called === first + 2 && first % 9 >= 1) out.push(keyOf(first - 1));
  }
  return out;
}

/** A call that would leave no tile the seat may throw is not offered (J-023). */
function leavesAThrow(hand: readonly string[], used: readonly string[], barred: readonly string[]): boolean {
  const rest = [...hand];
  for (const key of used) rest.splice(rest.indexOf(key), 1);
  return rest.some((key) => !barred.includes(kindKey(key)));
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
  const options: ClaimRecord[] = [];
  if (source === "kong") {
    const concealed = state.claimWindow?.kong?.concealed === true;
    if (concealed ? robsConcealedKong(state, seat, tile) : winsOnDiscard(state, seat, tile)) options.push({ seat, kind: "mahjong", tiles: [tile] });
    return options;
  }
  if (winsOnDiscard(state, seat, tile)) options.push({ seat, kind: "mahjong", tiles: [tile] });
  // J-024: no call on the last discard; J-042: none in riichi.
  if (tilesLeft(state) === 0 || inRiichi(state, seat)) return options;
  for (const pair of choices(player.hand, tile, 2)) {
    if (leavesAThrow(player.hand, pair, swapKinds("pung", [tile, ...pair], tile))) {
      options.push({ seat, kind: "pung", tiles: sortKeys([tile, ...pair]) });
    }
  }
  if (handOf(state).quads.length < MAX_QUADS) {
    for (const three of choices(player.hand, tile, 3)) options.push({ seat, kind: "kong", tiles: sortKeys([tile, ...three]) });
  }
  if (seat === nextSeat(discarder) && kindOf(tile) < 27) {
    const at = kindOf(tile);
    for (const first of [at - 2, at - 1, at]) {
      if (first < 0 || Math.floor(first / 9) !== Math.floor(at / 9) || first % 9 > 6) continue;
      const others = [first, first + 1, first + 2].filter((index) => index !== at).map(keyOf);
      const [a, b] = [choices(player.hand, others[0]!, 1), choices(player.hand, others[1]!, 1)];
      for (const [x] of a) {
        for (const [y] of b) {
          const tiles = sortKeys([tile, x!, y!]);
          if (leavesAThrow(player.hand, [x!, y!], swapKinds("chow", tiles, tile))) options.push({ seat, kind: "chow", tiles });
        }
      }
    }
  }
  return options;
}

/** A chow claim never itself wins: a win is claimed as ron. */
export function completesAsChow(): boolean {
  return false;
}

// Limits on a turn ------------------------------------------------------------

/** J-023, J-042: what `seat` may throw now. */
export function mayDiscard(state: GameState, seat: Seat, tile: string): boolean {
  const hand = handOf(state);
  if (hand.riichi[seat] !== undefined) {
    return state.lastDraw?.seat === seat && state.lastDraw.tile === tile;
  }
  if (hand.kuikae?.seat === seat && hand.kuikae.kinds.includes(kindKey(tile))) return false;
  return true;
}

/**
 * J-043: a closed quad after riichi uses the tile just drawn, and the other
 * three are a triplet in every reading of the riichi hand, so no wait changes.
 */
function keepsReadings(state: GameState, seat: Seat, tile: string): boolean {
  const player = playerOf(state, seat);
  const drawn = state.lastDraw;
  if (drawn === null || drawn.seat !== seat || !sameKind(drawn.tile, tile)) return false;
  const waited = withoutOne(player.hand, drawn.tile);
  const kind = kindOf(tile);
  const waits = waitsFor(waited, player.melds);
  if (waits.length === 0) return false;
  const counts = kindCounts(waited);
  for (const wait of waits) {
    counts[wait]! += 1;
    // Every reading of the finished hand must hold the three as a triplet.
    // Seven pairs and Thirteen Orphans cannot hold three of a kind, so only
    // the standard readings are left to check.
    const standard = splits(counts, 4 - player.melds.length);
    if (standard.length === 0) return false;
    if (!standard.every((split) => split.groups.some((group) => group.kind === "triplet" && group.first === kind))) return false;
    counts[wait]! -= 1;
  }
  const after = waited.filter((key) => !sameKind(key, tile));
  const quad: MeldState = { kind: "kong", tiles: [tile, tile, tile, tile], exposed: false };
  const newWaits = waitsFor(after, [...player.melds, quad]);
  return newWaits.length === waits.length && newWaits.every((wait, index) => wait === waits[index]);
}

/** J-031, J-042, J-043: quads beyond what the wall allows. */
export function mayKong(state: GameState, seat: Seat, tile: string, kind: "concealed" | "added"): boolean {
  if (handOf(state).quads.length >= MAX_QUADS) return false;
  if (inRiichi(state, seat)) return kind === "concealed" && keepsReadings(state, seat, tile);
  return true;
}

// Riichi and the style's own actions -----------------------------------------

/** J-040, J-041: the tiles `seat` may throw to declare riichi now. */
export function riichiTiles(state: GameState, seat: Seat): string[] {
  if (state.phase !== "discard" || state.turn !== seat) return [];
  const hand = handOf(state);
  if (hand.riichi[seat] !== undefined || hand.pending !== null) return [];
  const player = playerOf(state, seat);
  if (!isClosed(player.melds) || effectiveCount(player) !== 14) return [];
  const rules = rulesOf(state);
  if (tilesLeft(state) < rules.riichiMinTiles) return [];
  if (rules.riichiNeedsPoints && (scoresNow(state)?.[seat] ?? 0) < 1000) return [];
  const out: string[] = [];
  for (const tile of new Set(player.hand)) {
    if (!mayDiscard(state, seat, tile)) continue;
    if (waitsFor(withoutOne(player.hand, tile), player.melds).length > 0) out.push(tile);
  }
  return sortKeys(out);
}

/** J-080: nine different terminals and honours on the seat's first turn, before any call. */
export function mayAbortNineTerminals(state: GameState, seat: Seat): boolean {
  if (!rulesOf(state).abortiveDraws || state.phase !== "discard" || state.turn !== seat) return false;
  if (!firstGoRound(state, seat)) return false;
  const drawnFirst = state.lastDraw?.seat === seat || (seat === state.dealer && state.lastDraw === null);
  if (!drawnFirst) return false;
  const kinds = new Set(playerOf(state, seat).hand.map(kindOf).filter(isOrphan));
  return kinds.size >= 9;
}

/** J-110: the dealer's dealt hand is complete (tenhou); the turn engine offers a tsumo only on a drawn tile. */
function dealtWinTile(state: GameState, seat: Seat): string | null {
  if (state.phase !== "discard" || state.turn !== seat || seat !== state.dealer || state.lastDraw !== null) return null;
  if (!firstGoRound(state, seat)) return null;
  const hand = playerOf(state, seat).hand;
  const tile = hand[hand.length - 1];
  return tile !== undefined && isWinningHand(state, seat, tile) ? tile : null;
}

export function extraActions(state: GameState, seat: Seat): Action[] {
  const asking = handOf(state).asking;
  if (state.phase === "announce") {
    return asking?.[0] === seat
      ? [
          { type: "ShowTenpai", seat, show: true },
          { type: "ShowTenpai", seat, show: false },
        ]
      : [];
  }
  const out: Action[] = [];
  if (dealtWinTile(state, seat) !== null) out.push({ type: "Win", seat, kind: "self-drawn" });
  for (const tile of riichiTiles(state, seat)) out.push({ type: "Riichi", seat, tile });
  if (mayAbortNineTerminals(state, seat)) out.push({ type: "NineTerminals", seat });
  return out;
}

export function applyExtra(draft: Draft, action: Action, events: Event[], emit: Emit): ApplyError | null | undefined {
  const state = draft as GameState;
  switch (action.type) {
    case "Riichi": {
      if (!riichiTiles(state, action.seat).includes(action.tile)) {
        return { error: `may not declare riichi with ${action.tile}`, state };
      }
      const double = firstGoRound(state, action.seat);
      updateHand(draft, () => ({ pending: { seat: action.seat, double } }));
      emit({ type: "RiichiDeclared", seat: action.seat, tile: action.tile, double });
      return applyDiscard(draft, action.seat, action.tile, events, emit);
    }
    case "NineTerminals":
      if (!mayAbortNineTerminals(state, action.seat)) return { error: "no nine terminals and honours to show", state };
      abortiveDraw(draft, "nine terminals", emit, action.seat);
      return null;
    case "ShowTenpai":
      if (state.phase !== "announce" || handOf(state).asking?.[0] !== action.seat) {
        return { error: `${action.seat} is not asked to show a hand`, state };
      }
      exhaustiveAnswer(draft, action.seat, action.show, emit);
      return null;
    case "Win": {
      if (action.kind !== "self-drawn") return undefined;
      const tile = dealtWinTile(state, action.seat);
      return tile === null ? undefined : finishWin(draft, action.seat, null, true, tile, emit);
    }
    default:
      return undefined;
  }
}

// Hooks on the turn -----------------------------------------------------------

/** A seat for whom `tile` completes a valid hand lets it pass: furiten (J-051.2, J-051.3). */
function notePassed(draft: Draft, tile: string, except: readonly Seat[]): void {
  const state = draft as GameState;
  for (const seat of SEATS) {
    if (except.includes(seat)) continue;
    const player = playerOf(state, seat);
    if (effectiveCount(player) !== 13 || !isValidHand([...player.hand, tile], player.melds)) continue;
    if (inRiichi(state, seat)) {
      updateHand(draft, (hand) => ({ riichiFuriten: hand.riichiFuriten.includes(seat) ? hand.riichiFuriten : [...hand.riichiFuriten, seat] }));
    } else {
      updateHand(draft, (hand) => ({ passed: { ...hand.passed, [seat]: hand.pond[seat].length } }));
    }
  }
}

/** After a throw: it joins the seat's pond; its ippatsu and its kuikae end. */
export function afterDiscard(draft: Draft, seat: Seat): boolean {
  const tile = draft.lastDiscard?.tile;
  if (tile === undefined) return false;
  updateHand(draft, (hand) => ({
    pond: { ...hand.pond, [seat]: [...hand.pond[seat], { tile }] },
    ippatsu: hand.ippatsu.filter((other) => other !== seat),
    kuikae: null,
  }));
  return false;
}

function count(hand: RiichiHand): number {
  return Object.keys(hand.riichi).length;
}

/**
 * The discard stood (nobody won on it): a pending riichi is paid for and
 * stands (J-040), seats it would have completed are furiten (J-051), and an
 * abortive draw may end the hand (J-080).
 */
export function discardStands(draft: Draft, discarder: Seat, tile: string, claimedBy: Seat | null, emit: Emit): void {
  const state = draft as GameState;
  const discards = playerOf(state, discarder).discards.length;
  if (claimedBy !== null) {
    updateHand(draft, (hand) => {
      const pond = [...hand.pond[discarder]];
      pond[pond.length - 1] = { ...pond[pond.length - 1]!, called: true };
      return { pond: { ...hand.pond, [discarder]: pond } };
    });
  }
  const pending = handOf(state).pending;
  if (pending !== null && pending.seat === discarder) {
    payIntoPot(draft, discarder, 1000, "riichi deposit", "riichi:deposit");
    updateHand(draft, (hand) => ({
      pending: null,
      riichi: { ...hand.riichi, [discarder]: { double: pending.double, sideways: claimedBy === null ? discards - 1 : null } },
      ippatsu: claimedBy === null ? [...hand.ippatsu, discarder] : hand.ippatsu,
    }));
    emit({ type: "RiichiStands", seat: discarder, deposit: 1000 });
  } else {
    const own = handOf(state).riichi[discarder];
    if (own !== undefined && own.sideways === null && claimedBy === null) {
      updateHand(draft, (hand) => ({ riichi: { ...hand.riichi, [discarder]: { ...own, sideways: discards - 1 } } }));
    }
  }
  notePassed(draft, tile, [discarder, ...(claimedBy === null ? [] : [claimedBy])]);

  if (!rulesOf(state).abortiveDraws) return;
  const hand = handOf(state);
  const firsts = SEATS.map((seat) => hand.pond[seat]);
  if (hand.calls === 0 && firsts.every((pond) => pond.length === 1)) {
    const kinds = new Set(firsts.map((pond) => kindOf(pond[0]!.tile)));
    if (kinds.size === 1 && isWind([...kinds][0]!)) {
      abortiveDraw(draft, "four winds", emit);
      return;
    }
  }
  if (count(hand) === 4) {
    abortiveDraw(draft, "four riichi", emit);
    return;
  }
  if (hand.quads.length === MAX_QUADS && new Set(hand.quads).size > 1) {
    abortiveDraw(draft, "four quads", emit);
  }
}

/** A call breaks every ippatsu and the first go-round; kuikae and liability are noted (J-023, J-044, J-113). */
export function onClaimed(draft: Draft, seat: Seat, claim: ClaimRecord, from: Seat, tile: string): void {
  const state = draft as GameState;
  // The new set remembers whom it was called from, for the table's layout of it.
  const newest = draftPlayer(draft, seat).melds.at(-1) as { from?: Seat; called?: string } | undefined;
  if (newest !== undefined) Object.assign(newest, { from, called: tile });
  const melds = playerOf(state, seat).melds;
  const setsOf = (test: (index: number) => boolean): number =>
    melds.filter((meld) => meld.kind !== "chow" && test(kindOf(meld.tiles[0]!))).length;
  updateHand(draft, (hand) => {
    const pao = { ...hand.pao[seat] };
    if (claim.kind === "pung" || claim.kind === "kong") {
      if (isDragon(kindOf(tile)) && setsOf(isDragon) === 3) pao.daisangen = from;
      if (isWind(kindOf(tile)) && setsOf(isWind) === 4) pao.daisuushii = from;
    }
    return {
      calls: hand.calls + 1,
      ippatsu: [],
      kuikae: claim.kind === "chow" || claim.kind === "pung" ? { seat, kinds: swapKinds(claim.kind, claim.tiles, tile) } : null,
      pao: Object.keys(pao).length === 0 ? hand.pao : { ...hand.pao, [seat]: pao },
    };
  });
}

/** A quad: a kan dora is turned at once (J-032); every ippatsu ends (J-044); a passed added tile makes furiten (J-051). */
export function onKong(draft: Draft, seat: Seat, tile: string, kind: "concealed" | "added" | "claimed", _from: Seat | null, emit: Emit): void {
  updateHand(draft, (hand) => ({ quads: [...hand.quads, seat], calls: hand.calls + 1, ippatsu: [] }));
  const quads = handOf(draft as GameState).quads.length;
  if (quads <= MAX_QUADS) {
    emit({ type: "DoraRevealed", indicator: draft.wall.tiles[indicatorIndex(draft as GameState, quads)]!, index: quads });
  }
  if (kind === "added") {
    // The added tile goes on the pung it joined: that set is the one of this kind not yet a quad.
    const pung = draftPlayer(draft, seat).melds.find((meld) => meld.kind === "kong" && meld.added === undefined && meld.from !== undefined && kindOf(meld.tiles[0]!) === kindOf(tile));
    if (pung !== undefined) Object.assign(pung, { added: tile });
    notePassed(draft, tile, [seat]);
  }
}

/** The seats that showed or were asked at an exhaustive draw are kept; nothing to do on a pass. */
export function onPass(): void {}

/** J-080: the first dora indicator is turned after the deal. */
export function afterDeal(draft: Draft, _events: Event[], emit: Emit): void {
  emit({ type: "DoraRevealed", indicator: draft.wall.tiles[indicatorIndex(draft as GameState, 0)]!, index: 0 });
}
