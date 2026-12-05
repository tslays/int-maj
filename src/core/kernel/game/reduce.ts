/**
 * The deterministic reducer: `GameState + Action -> { state, events }`.
 *
 * The shared turn is here, with its helpers `draws.ts` (the wall) and
 * `deal.ts` (dealing and rounds), all working on the `draft.ts` copy:
 *   - draw, discard, the claim window and its precedence (win > pung/kong >
 *     chow, then nearest after the discarder; seats are asked in that order
 *     and the window closes once nobody still waiting can beat a claim made),
 *     kongs and the rob window
 *   - bonus tiles are replaced at once; kong and bonus replacements come from
 *     the loose tiles
 * Everything a rule family decides (which claims are open, what wins, how a
 * hand is scored and paid, the style's own actions) is asked of the game's
 * style through `styleFor(state)` (kernel/style.ts). The Western rules are
 * summarised in `src/core/styles/western/index.ts`.
 *
 * Purity: `apply` deep-clones the input, never mutates it, never throws for an
 * ordinary illegal move (it returns `{ error, state }` with the input state
 * untouched), and never reads a clock or `Math.random`.
 */

import { styleFor } from "../style.ts";
import type { Action, ClaimKind } from "./actions.ts";
import type { Event } from "./events.ts";
import {
  SEATS,
  nextSeat,
  playerOf,
  seatIndex,
  tilesLeft,
  type ClaimRecord,
  type GameState,
  type Seat,
} from "./state.ts";
import { type ApplyError, type ApplyResult, type Draft, type Emit, addMeld, countKind, countOf, draftOf, draftPlayer, noteFirstDiscardClaim, removeKeys, sameTiles, sortKeys, takeDiscard, tilesOfKind } from "./draft.ts";
import { sameKind } from "../tiles.ts";
import { drawFrom, replaceBonus } from "./draws.ts";
import { kongTileAvailable, turnBeganWithClaim } from "./legal.ts";

/**
 * The rank of a claim on a discard: the style's own (`claimRank`), else a win
 * 3, a pung or kong 2, a chow 1 (a chow that completes the hand is a win).
 */
function claimPriority(state: GameState, claim: ClaimRecord, discarder: Seat, tile: string): number {
  const style = styleFor(state);
  const ranked = style.claimRank?.(state, claim, discarder, tile);
  if (ranked !== undefined) return ranked;
  if (claim.kind === "mahjong") return 3;
  if (claim.kind === "chow") {
    const needed = claim.tiles.filter((key) => key !== tile);
    return style.completesAsChow(state, claim.seat, playerOf(state, claim.seat).hand, claim.tiles, needed) ? 3 : 1;
  }
  return claim.kind === "kong" || claim.kind === "pung" ? 2 : 1;
}

/** True when the claim wins: a win claimed, or a chow that completes the hand. */
function isWinClaim(state: GameState, claim: ClaimRecord, tile: string): boolean {
  if (claim.kind === "mahjong") return true;
  if (claim.kind !== "chow") return false;
  const needed = claim.tiles.filter((key) => key !== tile);
  return styleFor(state).completesAsChow(state, claim.seat, playerOf(state, claim.seat).hand, claim.tiles, needed);
}

/** True when `seat` could win on the discard `tile`. */
function couldWin(state: GameState, seat: Seat, tile: string, discarder: Seat): boolean {
  return styleFor(state)
    .claimOptions(state, seat, tile, discarder)
    .some((option) => isWinClaim(state, { ...option, seat }, tile));
}

/** How far after the discarder a seat sits: the nearer wins a tie of rank. */
function distanceFrom(discarder: Seat, seat: Seat): number {
  return (seatIndex(seat) - seatIndex(discarder) + SEATS.length) % SEATS.length;
}

/** The best rank a seat could claim the tile with. */
function potentialOf(state: GameState, seat: Seat, tile: string, discarder: Seat): number {
  const options = styleFor(state).claimOptions(state, seat, tile, discarder);
  return Math.max(0, ...options.map((option) => claimPriority(state, { ...option, seat }, discarder, tile)));
}

/**
 * Open the claim window on the last discard, or pass the turn when nobody can
 * claim. The seats that could claim are asked strongest first (#388): those
 * that could win, then pung or kong, then chow, nearest first within a rank,
 * which is the order the claims are settled in. So a seat is only asked while
 * its claim can still take the tile: a chow is never offered when a pung has
 * already taken it.
 */
export function openClaims(draft: Draft, discarder: Seat, events: Event[], emit: Emit): void {
  const tile = draft.lastDiscard?.tile;
  if (tile === undefined) {
    advanceTurn(draft, discarder, events, emit);
    return;
  }
  const state = draft as GameState;
  const candidates: { seat: Seat; potential: number }[] = [];
  let seat = nextSeat(discarder);
  for (let step = 0; step < SEATS.length - 1; step++) {
    const potential = potentialOf(state, seat, tile, discarder);
    if (potential > 0) candidates.push({ seat, potential });
    seat = nextSeat(seat);
  }
  if (candidates.length === 0) {
    if (discardStood(draft, discarder, tile, null, emit)) return;
    advanceTurn(draft, discarder, events, emit);
    return;
  }
  candidates.sort((a, b) => b.potential - a.potential || distanceFrom(discarder, a.seat) - distanceFrom(discarder, b.seat));
  const pending = candidates.map((candidate) => candidate.seat);
  draft.phase = "claim";
  draft.turn = pending[0]!;
  draft.claimWindow = { discarder, tile, pending, claims: [] };
}

/**
 * True when a claim already made on this discard beats anything the seat
 * asked next could claim, so nobody still waiting can take the tile. Seats
 * are asked strongest first, so the next seat is the strongest still waiting.
 */
function claimSettled(draft: Draft): boolean {
  const window = draft.claimWindow;
  if (window === null || window.kind === "kong" || window.claims.length === 0) return false;
  const next = window.pending[0];
  if (next === undefined) return true;
  const state = draft as GameState;
  const { discarder, tile } = window;
  // A style where several seats may win on one discard asks every seat that
  // could still win too, once a win is claimed (Riichi J-055).
  if (
    styleFor(state).severalWins !== undefined &&
    window.claims.some((claim) => isWinClaim(state, claim, tile)) &&
    couldWin(state, next, tile, discarder)
  ) {
    return false;
  }
  const best = Math.max(...window.claims.map((claim) => claimPriority(state, claim, discarder, tile)));
  const nearest = Math.min(
    ...window.claims
      .filter((claim) => claimPriority(state, claim, discarder, tile) === best)
      .map((claim) => distanceFrom(discarder, claim.seat)),
  );
  const rival = potentialOf(state, next, tile, discarder);
  return best > rival || (best === rival && nearest < distanceFrom(discarder, next));
}

/**
 * The seats that win when `claimants` (in turn order after `from`) all claim
 * a win on `tile`: every one of them unless the style plays several wins
 * otherwise (`Style.severalWins`). Null when the style ends the hand drawn
 * instead (Riichi: three rons abort); the draw is then already settled.
 */
function winnersAmong(draft: Draft, from: Seat, tile: string, claimants: readonly Seat[], emit: Emit): readonly Seat[] | null {
  const several = styleFor(draft).severalWins;
  if (claimants.length < 2 || several === undefined) return claimants.slice(0, 1);
  const decided = several.winners(draft as GameState, from, tile, claimants);
  if ("drawn" in decided) {
    styleFor(draft).finishDrawn(draft, decided.drawn, emit);
    return null;
  }
  if (decided.length === 0 || decided.some((seat) => !claimants.includes(seat))) {
    throw new Error(`severalWins.winners must pick among the claimants ${claimants.join(",")}`);
  }
  return [...decided].sort((a, b) => distanceFrom(from, a) - distanceFrom(from, b));
}

/**
 * The discard stood: nobody won on it (`Style.discardStands`). True when the
 * style ended the hand there.
 */
function discardStood(draft: Draft, discarder: Seat, tile: string, claimedBy: Seat | null, emit: Emit): boolean {
  const hook = styleFor(draft).discardStands;
  if (hook === undefined) return false;
  hook(draft, discarder, tile, claimedBy, emit);
  return draft.phase === "finished";
}

function advanceTurn(draft: Draft, from: Seat, events: Event[], emit: Emit): void {
  draft.claimWindow = null;
  draft.phase = "draw";
  draft.turn = nextSeat(from);
  draft.lastDraw = null;
  if (tilesLeft(draft as GameState) === 0) {
    styleFor(draft).finishDrawn(draft, "wall exhausted with no winner", emit);
  }
}

function afterDiscard(draft: Draft, seat: Seat, events: Event[], emit: Emit): void {
  if (styleFor(draft).afterDiscard(draft, seat, events, emit)) return;
  openClaims(draft, seat, events, emit);
}

function resolveClaims(draft: Draft, events: Event[], emit: Emit): ApplyError | null {
  const style = styleFor(draft);
  const window = draft.claimWindow;
  if (window === null) return null;
  const claims = [...window.claims];
  const discarder = window.discarder;
  const tile = window.tile;

  draft.claimWindow = null;
  draft.lastDiscard = null;

  if (window.kind === "kong") {
    const kong = window.kong!;
    if (claims.length === 0) {
      return finishKongReplacement(
        draft,
        kong.seat,
        kong.tile,
        kong.concealed !== true,
        kong.meldIndex,
        events,
        emit,
      );
    }
    // The robbed kong is never made: the robber takes one of its tiles, and the
    // konger keeps the rest (the hand ends, and no kong is paid). The seats
    // were asked in turn order, so the first claim is the nearest robber.
    // The log says who robbed which kong, and each win it brings says it
    // robbed one, so a replay from the events alone declares the kong again.
    const claimants = claims.map((claim) => claim.seat);
    emit({ type: "KongRobbed", seat: kong.seat, kind: kong.concealed === true ? "concealed" : "added", tile: kong.tile, by: claimants });
    const robEmit: Emit = (event) => emit(event.type === "WinDeclared" ? { ...event, robbedKong: true } : event);
    const robbers = winnersAmong(draft, kong.seat, kong.tile, claimants, robEmit);
    if (robbers === null) return null;
    removeKeys(draftPlayer(draft, kong.seat).hand as string[], [kong.tile]);
    for (const robber of robbers) {
      const winner = draftPlayer(draft, robber);
      winner.hand.push(kong.tile);
      winner.hand.splice(0, winner.hand.length, ...sortKeys(winner.hand));
    }
    if (robbers.length > 1) return style.severalWins!.finish(draft, robbers, kong.seat, kong.tile, robEmit, true);
    return style.finishWin(draft, robbers[0]!, kong.seat, false, kong.tile, robEmit, true);
  }

  if (claims.length === 0) {
    if (discardStood(draft, discarder, tile, null, emit)) return null;
    advanceTurn(draft, discarder, events, emit);
    return null;
  }

  const winsOnClaim = (claim: ClaimRecord): boolean => {
    if (claim.kind === "mahjong") return true;
    if (claim.kind !== "chow") return false;
    const claimant = playerOf(draft as GameState, claim.seat);
    const needed = claim.tiles.filter((key) => key !== tile);
    return style.completesAsChow(draft as GameState, claim.seat, claimant.hand, claim.tiles, needed);
  };
  const priority = (claim: ClaimRecord): number => claimPriority(draft as GameState, claim, discarder, tile);
  claims.sort((a, b) => priority(b) - priority(a) || distanceFrom(discarder, a.seat) - distanceFrom(discarder, b.seat));
  let claim = claims[0]!;

  // Several wins on one discard: the style says who wins (Riichi J-055, H-5).
  const wins = claims
    .filter(winsOnClaim)
    .sort((a, b) => distanceFrom(discarder, a.seat) - distanceFrom(discarder, b.seat));
  if (style.severalWins !== undefined && wins.length > 1) {
    const winners = winnersAmong(draft, discarder, tile, wins.map((win) => win.seat), emit);
    if (winners === null) return null;
    if (winners.length > 1) {
      takeDiscard(draft, discarder, tile);
      for (const seat of winners) {
        const win = wins.find((candidate) => candidate.seat === seat)!;
        const winner = draftPlayer(draft, seat);
        if (win.kind === "chow") {
          removeKeys(winner.hand as string[], win.tiles.filter((key) => key !== tile));
          addMeld(draft, seat, { kind: "chow", tiles: sortKeys(win.tiles), exposed: true });
        } else {
          winner.hand.push(tile);
          winner.hand.splice(0, winner.hand.length, ...sortKeys(winner.hand));
        }
      }
      return style.severalWins.finish(draft, winners, discarder, tile, emit, false);
    }
    claim = wins.find((win) => win.seat === winners[0])!;
  }
  noteFirstDiscardClaim(draft, discarder, claim.seat);

  if (claim.kind === "mahjong") {
    takeDiscard(draft, discarder, tile);
    const winner = draftPlayer(draft, claim.seat);
    winner.hand.push(tile);
    winner.hand.splice(0, winner.hand.length, ...sortKeys(winner.hand));
    return style.finishWin(draft, claim.seat, discarder, false, tile, emit);
  }

  if (winsOnClaim(claim)) {
    takeDiscard(draft, discarder, tile);
    const winner = draftPlayer(draft, claim.seat);
    const needed = claim.tiles.filter((key) => key !== tile);
    removeKeys(winner.hand as string[], needed);
    addMeld(draft, claim.seat, {
      kind: "chow",
      tiles: sortKeys(claim.tiles),
      exposed: true,
    });
    return style.finishWin(draft, claim.seat, discarder, false, tile, emit);
  }

  takeDiscard(draft, discarder, tile);
  const claimant = draftPlayer(draft, claim.seat);
  // The claim names the whole set, the discard included: the claimant gives up
  // the other tiles exactly as named (a red five stays a red five).
  if (claim.kind === "pung" || claim.kind === "kong") {
    removeKeys(claimant.hand as string[], withoutOne(claim.tiles, tile));
    addMeld(draft, claim.seat, { kind: claim.kind, tiles: sortKeys(claim.tiles), exposed: true });
  } else {
    const needed = claim.tiles.filter((key) => key !== tile);
    removeKeys(claimant.hand as string[], needed);
    addMeld(draft, claim.seat, {
      kind: "chow",
      tiles: sortKeys(claim.tiles),
      exposed: true,
    });
  }

  emit({
    type: "Promoted",
    seat: claim.seat,
    from: discarder,
    kind: claim.kind,
  });
  emit({
    type: "Claimed",
    seat: claim.seat,
    from: discarder,
    kind: claim.kind,
    tiles: claim.tiles,
  });
  style.onClaimed(draft, claim.seat, claim, discarder, tile, emit);
  if (discardStood(draft, discarder, tile, claim.seat, emit)) return null;

  draft.turn = claim.seat;
  draft.phase = "discard";
  draft.lastDraw = null;
  // A chow or a pung claimed: no kong before this seat throws (S-024, R-064).
  if (claim.kind === "pung" || claim.kind === "chow") draft.claimedTurn = claim.seat;

  if (claim.kind === "kong") {
    style.onKong(draft, claim.seat, tile, "claimed", discarder, emit);
    const replacement = drawFrom(draft, "loose");
    if (replacement === null) {
      style.finishDrawn(draft, "wall exhausted while replacing a claimed kong", emit);
      return null;
    }
    emit({ type: "KongReplacementDrawn", seat: claim.seat, tile: replacement });
    const tileAfter = replaceBonus(draft, claim.seat, replacement, events, emit);
    if (tileAfter === null) return null;
    draft.lastDraw = { seat: claim.seat, tile: tileAfter, end: "loose" };
    draftPlayer(draft, claim.seat).hand.push(tileAfter);
    draftPlayer(draft, claim.seat).hand.splice(
      0,
      draftPlayer(draft, claim.seat).hand.length,
      ...sortKeys(draftPlayer(draft, claim.seat).hand),
    );
  }
  return null;
}

/** `keys` with one copy of `key` taken out. */
function withoutOne(keys: readonly string[], key: string): string[] {
  const rest = [...keys];
  const index = rest.indexOf(key);
  if (index >= 0) rest.splice(index, 1);
  return rest;
}

function applyDraw(draft: Draft, seat: Seat, events: Event[], emit: Emit): ApplyError | null {
  if (draft.phase !== "draw") return { error: `cannot draw in phase ${draft.phase}`, state: draft as GameState };
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  const tile = drawFrom(draft, "front");
  if (tile === null) {
    styleFor(draft).finishDrawn(draft, "wall exhausted with no winner", emit);
    return null;
  }
  emit({ type: "Drew", seat, tile, end: "front", replacement: false });
  const after = replaceBonus(draft, seat, tile, events, emit);
  if (after === null) return null;
  draftPlayer(draft, seat).hand.push(after);
  draftPlayer(draft, seat).hand.splice(
    0,
    draftPlayer(draft, seat).hand.length,
    ...sortKeys(draftPlayer(draft, seat).hand),
  );
  draft.phase = "discard";
  draft.turn = seat;
  draft.lastDraw = { seat, tile: after, end: "front" };
  return null;
}

/**
 * `seat` throws `tile` in the discard phase: the shared discard, which a
 * style's own action may end with (Riichi: declaring riichi throws a tile).
 */
export function applyDiscard(
  draft: Draft,
  seat: Seat,
  tile: string,
  events: Event[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "discard") {
    return { error: `cannot discard in phase ${draft.phase}`, state: draft as GameState };
  }
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  const player = draftPlayer(draft, seat);
  const index = player.hand.indexOf(tile);
  if (index < 0) return { error: `tile not in hand: ${tile}`, state: draft as GameState };
  if (styleFor(draft).mayDiscard?.(draft as GameState, seat, tile) === false) {
    return { error: `may not discard ${tile} now`, state: draft as GameState };
  }
  player.hand.splice(index, 1);
  player.discards.push(tile);
  draft.lastDiscard = { seat, tile };
  draft.lastDraw = null;
  delete draft.claimedTurn;
  emit({ type: "Discarded", seat, tile });
  afterDiscard(draft, seat, events, emit);
  return null;
}

function applyClaim(
  draft: Draft,
  seat: Seat,
  kind: ClaimKind,
  tiles: readonly string[],
  events: Event[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "claim" || draft.claimWindow === null) {
    return { error: `no claim window is open`, state: draft as GameState };
  }
  const window = draft.claimWindow;
  if (window.pending[0] !== seat || draft.turn !== seat) {
    return { error: `not your claim to answer: ${seat}`, state: draft as GameState };
  }
  const options = styleFor(draft).claimOptions(
    draft as GameState,
    seat,
    window.tile,
    window.discarder,
    window.kind,
  );
  const match = options.find(
    (option) => option.kind === kind && sameTiles(option.tiles, tiles),
  );
  if (match === undefined) {
    if (kind === "chow" && seat !== nextSeat(window.discarder)) {
      return { error: "chow is only allowed from the player on your right", state: draft as GameState };
    }
    return { error: `illegal ${kind} claim on ${window.tile}`, state: draft as GameState };
  }

  window.claims.push({ ...match, tiles: [...match.tiles] });
  window.pending.shift();
  if (window.pending.length === 0 || claimSettled(draft)) return resolveClaims(draft, events, emit);
  draft.turn = window.pending[0]!;
  return null;
}

function applyPass(draft: Draft, seat: Seat, events: Event[], emit: Emit): ApplyError | null {
  if (draft.phase === "claim" && draft.claimWindow !== null) {
    const window = draft.claimWindow;
    if (window.pending[0] !== seat || draft.turn !== seat) {
      return { error: `not your claim to answer: ${seat}`, state: draft as GameState };
    }
    styleFor(draft).onPass(draft, seat, window.tile, emit);
    window.pending.shift();
    if (window.pending.length === 0 || claimSettled(draft)) return resolveClaims(draft, events, emit);
    draft.turn = window.pending[0]!;
    return null;
  }
  return { error: `cannot pass in phase ${draft.phase}`, state: draft as GameState };
}

function finishKongReplacement(
  draft: Draft,
  seat: Seat,
  tile: string,
  added: boolean,
  meldIndex: number,
  events: Event[],
  emit: Emit,
): ApplyError | null {
  const player = draftPlayer(draft, seat);
  if (added) {
    removeKeys(player.hand as string[], [tile]);
    const meld = player.melds[meldIndex]!;
    meld.kind = "kong";
    meld.tiles = sortKeys([...meld.tiles, tile]);
  } else {
    // Every tile of the kind, exactly as held (a red five among them).
    const four = tilesOfKind(player.hand, tile, 4);
    removeKeys(player.hand as string[], four);
    addMeld(draft, seat, { kind: "kong", tiles: sortKeys(four), exposed: false });
  }

  emit({ type: "KongDeclared", seat, kind: added ? "added" : "concealed", tile });
  const style = styleFor(draft);
  style.onKong(draft, seat, tile, added ? "added" : "concealed", null, emit);
  const replacement = drawFrom(draft, "loose");
  if (replacement === null) {
    style.finishDrawn(draft, "wall exhausted while replacing a kong", emit);
    return null;
  }
  emit({ type: "KongReplacementDrawn", seat, tile: replacement });
  const after = replaceBonus(draft, seat, replacement, events, emit);
  if (after === null) return null;
  player.hand.push(after);
  player.hand.splice(0, player.hand.length, ...sortKeys(player.hand));
  draft.lastDraw = { seat, tile: after, end: "loose" };
  draft.phase = "discard";
  draft.turn = seat;
  return null;
}

/**
 * Opens the rob window for a kong of `tile` that `seat` has just declared, when
 * some other seat may rob it: any seat that wins on the tile for an added kong,
 * or one the style lets rob a concealed kong (`robsConcealedKong`). The seats
 * are asked in turn order after the konger. False when no one may rob it.
 */
function openRobWindow(draft: Draft, seat: Seat, tile: string, meldIndex: number, concealed: boolean): boolean {
  const style = styleFor(draft);
  const pending: Seat[] = [];
  let candidate = nextSeat(seat);
  for (let step = 0; step < SEATS.length - 1; step++) {
    const robs = concealed
      ? style.robsConcealedKong(draft as GameState, candidate, tile)
      : style.winsOnDiscard(draft as GameState, candidate, tile);
    if (robs) pending.push(candidate);
    candidate = nextSeat(candidate);
  }
  if (pending.length === 0) return false;
  draft.phase = "claim";
  draft.turn = pending[0]!;
  draft.claimWindow = {
    discarder: seat,
    tile,
    pending,
    claims: [],
    kind: "kong",
    kong: { seat, tile, meldIndex, ...(concealed ? { concealed: true } : {}) },
  };
  return true;
}

function applyKong(
  draft: Draft,
  seat: Seat,
  tile: string,
  added: boolean,
  events: Event[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "discard") {
    return { error: `cannot kong in phase ${draft.phase}`, state: draft as GameState };
  }
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  if (turnBeganWithClaim(draft as GameState, seat)) {
    return { error: "no kong on a turn begun by claiming a chow or a pung", state: draft as GameState };
  }
  const player = draftPlayer(draft, seat);
  if (!kongTileAvailable(draft as GameState, seat, tile)) {
    return { error: "no replacement tile available for a kong", state: draft as GameState };
  }
  if (styleFor(draft).mayKong?.(draft as GameState, seat, tile, added ? "added" : "concealed") === false) {
    return { error: `may not declare a kong of ${tile} now`, state: draft as GameState };
  }

  if (!added) {
    if (countKind(player.hand, tile) < 4) {
      return { error: `concealed kong needs four copies: ${tile}`, state: draft as GameState };
    }
    // A concealed kong is robbed only by a hand the style lets rob one
    // (Singapore: Thirteen Wonders, S-042); Western has none.
    if (openRobWindow(draft, seat, tile, -1, true)) return null;
    return finishKongReplacement(draft, seat, tile, false, -1, events, emit);
  }

  const meldIndex = player.melds.findIndex(
    (candidate) => candidate.kind === "pung" && sameKind(candidate.tiles[0]!, tile),
  );
  if (meldIndex < 0) {
    return {
      error: "added kong needs your own pung of that tile",
      state: draft as GameState,
    };
  }
  if (countOf(player.hand, tile) < 1) {
    return { error: `tile not in hand: ${tile}`, state: draft as GameState };
  }

  // An exposed pung may be robbed by any player who can win on the fourth
  // tile (I p. 21). A concealed pung has no rob window.
  const meld = player.melds[meldIndex]!;
  if (meld.exposed && openRobWindow(draft, seat, tile, meldIndex, false)) return null;

  return finishKongReplacement(draft, seat, tile, true, meldIndex, events, emit);
}

function applyWinSelfDrawn(draft: Draft, seat: Seat, events: Event[], emit: Emit): ApplyError | null {
  if (draft.phase !== "discard") {
    return { error: `cannot declare a self-drawn win in phase ${draft.phase}`, state: draft as GameState };
  }
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  if (draft.lastDraw === null || draft.lastDraw.seat !== seat) {
    return { error: "a self-drawn win needs a tile drawn this turn", state: draft as GameState };
  }
  const tile = draft.lastDraw.tile;
  const style = styleFor(draft);
  if (!style.isWinningHand(draft as GameState, seat, tile)) {
    return { error: "hand does not complete", state: draft as GameState };
  }
  return style.finishWin(draft, seat, null, true, tile, emit);
}

export function apply(state: GameState, action: Action): ApplyResult {
  if (!SEATS.includes(action.seat)) {
    return { error: `unknown seat: ${String(action.seat)}`, state };
  }
  const draft = draftOf(state);
  const events: Event[] = [];
  let seq = state.eventSeq;
  const emit: Emit = (event) => {
    events.push({ ...event, seq } as Event);
    seq += 1;
  };

  // The style's own actions (Western: fishing, the Goulash, ...) come first.
  const extra = styleFor(draft).applyExtra(draft, action, events, emit);
  let failure: ApplyError | null = extra ?? null;
  if (extra === undefined) switch (action.type) {
    case "Draw":
      failure = applyDraw(draft, action.seat, events, emit);
      break;
    case "Discard":
      failure = applyDiscard(draft, action.seat, action.tile, events, emit);
      break;
    case "Claim":
      failure = applyClaim(draft, action.seat, action.kind, action.tiles, events, emit);
      break;
    case "ConcealedKong":
      failure = applyKong(draft, action.seat, action.tile, false, events, emit);
      break;
    case "AddedKong":
      failure = applyKong(draft, action.seat, action.tile, true, events, emit);
      break;
    case "Pass":
      failure = applyPass(draft, action.seat, events, emit);
      break;
    case "Win":
      if (action.kind === "self-drawn") {
        failure = applyWinSelfDrawn(draft, action.seat, events, emit);
      } else if (action.kind === "on-discard") {
        const tile = draft.claimWindow?.tile;
        if (tile === undefined) {
          failure = { error: "no claim window is open", state: draft as GameState };
        } else {
          failure = applyClaim(draft, action.seat, "mahjong", [tile], events, emit);
        }
      } else {
        failure = { error: "unknown win kind", state: draft as GameState };
      }
      break;
    default: {
      // Runtime JSON can carry an action the union does not name.
      const unknown = action as unknown as { type?: unknown };
      failure = {
        error: `unknown action type: ${String(unknown.type)}`,
        state: draft as GameState,
      };
      break;
    }
  }

  if (failure !== null) return { error: failure.error, state };
  draft.eventSeq = seq;
  return { state: draft as GameState, events };
}
