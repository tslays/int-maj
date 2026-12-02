/**
 * The Western style's own actions and phases, outside the shared turn:
 *   - fishing: the announce phase after a discard, `DeclareFishing`, and the
 *     review of a shown fish after each throw (R67-R71)
 *   - the Goulash: the exchange phase and its three three-tile exchanges
 *     (R100-R104)
 *   - `RequestReshuffle` for a featureless hand before play (R82)
 *   - `FalseMahJong`, the half-limit penalty
 *   - the Bouquet choice: a player who forms a Bouquet must decide at once
 *     between the bonus from every other player and the three doubles
 *     (Companion p. 63, owner ruling 2026-12-02; rules/RULES.md Part III §4, C3)
 *
 * Moved here unchanged from the kernel's reducer, legality and view; the
 * kernel reaches them through the style's extras hooks.
 */

import type { Action, BouquetDecision } from "../../../kernel/game/actions.ts";
import type { Event } from "../../../kernel/game/events.ts";
import {
  SEATS,
  type BouquetKind,
  type BouquetRef,
  type GameState,
  type LedgerEntry,
  type Seat,
} from "../../../kernel/game/state.ts";
import {
  type ApplyError,
  type Draft,
  type Emit,
  draftPlayer,
  removeKeys,
  sameTiles,
  sortKeys,
} from "../../../kernel/game/draft.ts";
import { openClaims } from "../../../kernel/game/reduce.ts";
import { dealHand } from "../../../kernel/game/deal.ts";
import { parseTile } from "../../../kernel/tiles.ts";
import type { StyleViewExtras } from "../../../kernel/style.ts";
import { DEFAULT_LIMIT } from "../score.ts";
import { declareFishing } from "../fishing.ts";
import {
  barredWinOf,
  drawOnlyWaits,
  exclusionsOf,
  fishingDeclarationFor,
  fishingValueFor,
  hasRule,
  isFeaturelessHand,
  waitsOf,
} from "./hands.ts";
import { roundTo100 } from "./settle.ts";

/**
 * A seat that showed the fish and has just thrown: if its tiles no longer
 * wait, the fish comes down (it may be shown again once the hand waits
 * anew); if they wait on something else, the record follows the new wait.
 * Only a throw brings a hand back to 13 tiles, so this is the one place a
 * wait can be given up or changed.
 */
function reviewFish(draft: Draft, seat: Seat, emit: Emit): void {
  const at = draft.fishing.findIndex((entry) => entry.seat === seat);
  if (at < 0) return;
  const wait = waitsOf(draft as GameState, seat);
  const scored = wait.length === 0 ? null : fishingValueFor(draft as GameState, seat, wait);
  if (scored === null) {
    draft.fishing.splice(at, 1);
    emit({ type: "FishingWithdrawn", seat });
    return;
  }
  draft.fishing[at] = { seat, wait: sortKeys(wait), tier: scored.tier, value: scored.value };
}

/** After a throw: review a shown fish, then offer the announcement if the hand waits. */
export function afterDiscard(draft: Draft, seat: Seat, _events: Event[], emit: Emit): boolean {
  reviewFish(draft, seat, emit);
  const declaration = fishingDeclarationFor(draft as GameState, seat);
  if (declaration !== null) {
    draft.phase = "announce";
    draft.turn = seat;
    return true;
  }
  return false;
}

function applyReshuffle(
  draft: Draft,
  seat: Seat,
  events: Event[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "discard") {
    return { error: "a reshuffle is requested only before play", state: draft as GameState };
  }
  if (draft.players.some((player) => player.discards.length > 0 || player.melds.length > 0)) {
    return { error: "a reshuffle is requested before the first discard", state: draft as GameState };
  }
  if (!isFeaturelessHand(draft as GameState, seat)) {
    return { error: `${seat} was not dealt a featureless hand`, state: draft as GameState };
  }
  emit({ type: "Reshuffled", seat, hand: draft.handNumber });
  dealHand(draft, draft.seed, draft.rngSteps + 144, draft.dealer, draft.handNumber, events, emit);
  return null;
}

function applyFalseMahJong(draft: Draft, seat: Seat, emit: Emit): ApplyError | null {
  if (draft.phase === "finished") {
    return { error: "the hand is already finished", state: draft as GameState };
  }
  const exposed = draft.players.some((player) =>
    player.melds.some((meld) => meld.exposed),
  );
  if (!exposed) {
    return {
      error: "play continues: no other player has exposed a hand",
      state: draft as GameState,
    };
  }
  const amount = roundTo100((draft.limit ?? DEFAULT_LIMIT) / 2);
  const entries: LedgerEntry[] = SEATS.filter((other) => other !== seat).map((other) => ({
    from: seat,
    to: other,
    points: amount,
    reason: "false Mah Jong (half limit)",
    kind: "false-mahjong",
  }));
  draft.ledger.push(...entries);
  emit({ type: "Payments", entries });
  return null;
}

/**
 * R-100 [I p. 21, 63]: three exchanges of three tiles each. First across the
 * table (East-West, South-North), then East-South and West-North, and last
 * East-North and West-South.
 */
export const GOULASH_PAIRS: readonly (readonly (readonly [Seat, Seat])[])[] = [
  [["E", "W"], ["S", "N"]],
  [["E", "S"], ["W", "N"]],
  [["E", "N"], ["W", "S"]],
];

/** Who `seat` exchanges with in Goulash `stage` (0, 1 or 2). */
export function goulashPartner(stage: 0 | 1 | 2, seat: Seat): Seat {
  const pair = GOULASH_PAIRS[stage]!.find(([a, b]) => a === seat || b === seat)!;
  return pair[0] === seat ? pair[1] : pair[0];
}

function applyGoulashExchange(
  draft: Draft,
  seat: Seat,
  tiles: readonly string[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "exchange" || draft.turn !== seat) {
    return { error: `not your exchange: ${seat}`, state: draft as GameState };
  }
  if (tiles.length !== 3) {
    return { error: "a Goulash exchange is exactly three tiles", state: draft as GameState };
  }
  const player = draftPlayer(draft, seat);
  const remaining = [...player.hand];
  for (const tile of tiles) {
    const index = remaining.indexOf(tile);
    if (index < 0) return { error: `not in hand: ${tile}`, state: draft as GameState };
    remaining.splice(index, 1);
  }
  const picks = { ...(draft.goulashPicks ?? {}) };
  if (picks[seat] !== undefined) {
    return { error: `already exchanged: ${seat}`, state: draft as GameState };
  }
  picks[seat] = [...tiles];
  draft.goulashPicks = picks;

  const next = SEATS.find((candidate) => picks[candidate] === undefined);
  if (next !== undefined) {
    draft.turn = next;
    return null;
  }

  const stage = draft.goulashStage ?? 0;
  const received: Partial<Record<Seat, string[]>> = {};
  for (const [a, b] of GOULASH_PAIRS[stage]!) {
    const pickedA = picks[a]!;
    const pickedB = picks[b]!;
    const handA = draftPlayer(draft, a).hand as string[];
    const handB = draftPlayer(draft, b).hand as string[];
    removeKeys(handA, pickedA);
    removeKeys(handB, pickedB);
    handA.push(...pickedB);
    handB.push(...pickedA);
    handA.splice(0, handA.length, ...sortKeys(handA));
    handB.splice(0, handB.length, ...sortKeys(handB));
    received[a] = [...pickedB];
    received[b] = [...pickedA];
    emit({
      type: "GoulashExchanged",
      stage,
      a: { seat: a, tiles: [...pickedA] },
      b: { seat: b, tiles: [...pickedB] },
    });
  }
  draft.goulashLast = { stage, received };

  if (stage < 2) {
    draft.goulashStage = (stage + 1) as 1 | 2;
    draft.goulashPicks = {};
    draft.turn = draft.dealer;
  } else {
    draft.goulashStage = undefined;
    draft.goulashPicks = undefined;
    draft.phase = "discard";
    draft.turn = draft.dealer;
    draft.lastDraw = null;
  }
  return null;
}

function applyDeclareFishing(
  draft: Draft,
  seat: Seat,
  wait: readonly string[],
  events: Event[],
  emit: Emit,
): ApplyError | null {
  if (draft.phase !== "announce") {
    return { error: `cannot declare fishing in phase ${draft.phase}`, state: draft as GameState };
  }
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  const declaration = fishingDeclarationFor(draft as GameState, seat);
  if (declaration === null) {
    return { error: "fishing is not legal: no wait to announce", state: draft as GameState };
  }
  if (!sameTiles(declaration.wait, wait)) {
    return {
      error: `declared wait must name every wait tile: ${declaration.wait.join(" ")}`,
      state: draft as GameState,
    };
  }
  let fixed;
  try {
    fixed = declareFishing({
      player: seat,
      wait: declaration.wait,
      tier: declaration.tier,
      value: declaration.value,
    });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      state: draft as GameState,
    };
  }
  const entry = {
    seat,
    wait: [...fixed.wait],
    tier: fixed.tier,
    value: fixed.value ?? null,
  };
  draft.fishing.push(entry);
  emit({
    type: "FishingDeclared",
    seat,
    wait: entry.wait,
    tier: entry.tier,
  });
  openClaims(draft, seat, events, emit);
  return null;
}

/** Passing on the fishing announcement opens the claim window as usual. */
function applyAnnouncePass(draft: Draft, seat: Seat, events: Event[], emit: Emit): ApplyError | null {
  if (draft.turn !== seat) return { error: `not your turn: ${seat}`, state: draft as GameState };
  openClaims(draft, seat, events, emit);
  return null;
}

// ---------------------------------------------------------------------------
// The Bouquet choice (rules/RULES.md Part III §4, row C3).
//
// The Companion: a player who forms a Bouquet "must" decide when it is formed,
// either to receive bonus points from each player or to save the Bouquet and
// take three doubles, and cannot change it later [C p. 63]. The Companion
// prints no amount; the Illustrated's is one 1000-point counter from each
// other player, the four tiles then turned face down [I p. 32, R-072] - a
// recorded reading ([A], rules/archive/ASSUMPTIONS.md, "The Companion over the
// Illustrated"). The app cannot know whether a player is after a special
// hand, so the choice is offered whenever a Bouquet is formed.
// ---------------------------------------------------------------------------

/** One 1000-point counter from each other player (I p. 32, R-072). A flat counter, not a hand score: East neither pays nor receives double. */
export const BOUQUET_BONUS = 1000;

const BOUQUET_NAMES: Readonly<Record<BouquetKind, string>> = { seasons: "Bouquet of Seasons", flowers: "Bouquet of Flowers" };

/** The Bouquet decision waiting, oldest first; null when none. */
export function pendingBouquet(state: GameState): BouquetRef | null {
  return state.bouquetPending?.[0] ?? null;
}

/** A bonus tile was set out: when it completes a Bouquet, that seat must decide on it. */
export function onBonusExposed(draft: Draft, seat: Seat, tile: string): void {
  const kind = parseTile(tile).kind;
  const bouquet: BouquetKind | null = kind === "season" ? "seasons" : kind === "flower" ? "flowers" : null;
  if (bouquet === null) return;
  if (draftPlayer(draft, seat)[bouquet].length !== 4) return;
  draft.bouquetPending = [...(draft.bouquetPending ?? []), { seat, bouquet }];
}

/**
 * After the deal: a Bouquet formed in the opening hand is decided before the
 * first discard, by the seat that formed it; East's turn returns after.
 */
export function holdForBouquet(draft: Draft): void {
  const first = draft.bouquetPending?.[0];
  if (first === undefined) return;
  draft.bouquetResume = draft.turn;
  draft.turn = first.seat;
}

/** The hand is over: a decision still waiting (the wall ran out under it) lapses. */
export function dropBouquetDecisions(draft: Draft): void {
  delete draft.bouquetPending;
  delete draft.bouquetResume;
}

function applyBouquetChoice(
  draft: Draft,
  seat: Seat,
  bouquet: BouquetKind,
  choice: BouquetDecision,
  emit: Emit,
): ApplyError | null {
  const waiting = draft.bouquetPending?.[0];
  if (waiting === undefined) return { error: "no Bouquet is waiting for a decision", state: draft as GameState };
  if (waiting.seat !== seat) return { error: `not your Bouquet to decide: ${seat}`, state: draft as GameState };
  if (waiting.bouquet !== bouquet) {
    return { error: `the Bouquet to decide is the ${waiting.bouquet}, not the ${bouquet}`, state: draft as GameState };
  }
  if (choice !== "collect" && choice !== "keep") {
    return { error: `a Bouquet is collected or kept, not "${String(choice)}"`, state: draft as GameState };
  }

  emit({ type: "BouquetDecided", seat, bouquet, choice });
  if (choice === "collect") {
    // The four tiles are turned face down and out of play: they score nothing
    // more, no own-Season or own-Flower double, no Bouquet doubles.
    const player = draftPlayer(draft, seat);
    player.collected = sortKeys([...(player.collected ?? []), ...player[bouquet]]);
    player[bouquet] = [];
    const entries: LedgerEntry[] = SEATS.filter((other) => other !== seat).map((other) => ({
      from: other,
      to: seat,
      points: BOUQUET_BONUS,
      reason: `${BOUQUET_NAMES[bouquet]} collected`,
      kind: "bouquet",
    }));
    draft.ledger.push(...entries);
    emit({ type: "Payments", entries });
  }

  const rest = draft.bouquetPending!.slice(1);
  if (rest.length > 0) {
    draft.bouquetPending = rest;
    draft.turn = rest[0]!.seat;
  } else {
    delete draft.bouquetPending;
    if (draft.bouquetResume !== undefined) {
      draft.turn = draft.bouquetResume;
      delete draft.bouquetResume;
    }
  }
  return null;
}

/** While a Bouquet waits, its seat may only decide it; everyone else waits. */
export function heldActions(state: GameState, seat: Seat): Action[] | null {
  const waiting = pendingBouquet(state);
  if (waiting === null) return null;
  if (waiting.seat !== seat) return [];
  return (["collect", "keep"] as const).map((choice) => ({
    type: "BouquetChoice",
    seat,
    bouquet: waiting.bouquet,
    choice,
  }));
}

/** Apply a Western-only action; undefined for an action the kernel handles. */
export function applyExtra(draft: Draft, action: Action, events: Event[], emit: Emit): ApplyError | null | undefined {
  if (draft.bouquetPending !== undefined && draft.bouquetPending.length > 0 && action.type !== "BouquetChoice") {
    const waiting = draft.bouquetPending[0]!;
    return { error: `the ${waiting.bouquet} Bouquet of ${waiting.seat} is decided first`, state: draft as GameState };
  }
  switch (action.type) {
    case "BouquetChoice":
      return applyBouquetChoice(draft, action.seat, action.bouquet, action.choice, emit);
    case "DeclareFishing":
      return applyDeclareFishing(draft, action.seat, action.wait, events, emit);
    case "GoulashExchange":
      return applyGoulashExchange(draft, action.seat, action.tiles, emit);
    case "RequestReshuffle":
      return applyReshuffle(draft, action.seat, events, emit);
    case "FalseMahJong":
      return applyFalseMahJong(draft, action.seat, emit);
    case "Pass":
      return draft.phase === "announce" ? applyAnnouncePass(draft, action.seat, events, emit) : undefined;
    default:
      return undefined;
  }
}

/** The Western actions open to `seat` now, appended after the shared ones. */
export function extraActions(state: GameState, seat: Seat): Action[] {
  if (state.turn !== seat) return [];

  if (state.phase === "exchange") {
    const player = state.players.find((candidate) => candidate.seat === seat)!;
    const actions: Action[] = [];
    for (let i = 0; i < player.hand.length; i++) {
      for (let j = i + 1; j < player.hand.length; j++) {
        for (let k = j + 1; k < player.hand.length; k++) {
          actions.push({
            type: "GoulashExchange",
            seat,
            tiles: [player.hand[i]!, player.hand[j]!, player.hand[k]!],
          });
        }
      }
    }
    return actions;
  }

  if (state.phase === "discard") {
    if (
      state.players.every((entry) => entry.discards.length === 0 && entry.melds.length === 0) &&
      isFeaturelessHand(state, seat)
    ) {
      return [{ type: "RequestReshuffle", seat }];
    }
    return [];
  }

  if (state.phase === "announce") {
    const declaration = fishingDeclarationFor(state, seat);
    const actions: Action[] = [];
    if (declaration !== null) {
      actions.push({
        type: "DeclareFishing",
        seat,
        wait: sortKeys(declaration.wait),
        hand: declaration.hand,
      });
    }
    actions.push({ type: "Pass", seat });
    return actions;
  }

  return [];
}

/** The draw-only tiles of the wait this seat may announce now, else none. */
function drawOnlyOffer(state: GameState, seat: Seat): string[] {
  if (state.phase !== "announce" || state.turn !== seat) return [];
  const declaration = fishingDeclarationFor(state, seat);
  return declaration === null ? [] : drawOnlyWaits(state, seat, declaration.wait);
}

export function viewExtras(state: GameState, seat: Seat): StyleViewExtras {
  return {
    fishingDrawOnly: drawOnlyOffer(state, seat),
    goulash:
      state.phase === "exchange"
        ? { stage: state.goulashStage ?? 0, partner: goulashPartner(state.goulashStage ?? 0, seat) }
        : null,
    excludedHands: [...exclusionsOf(state, seat)],
    barredWin: barredWinOf(state, seat),
    bouquetDecision: pendingBouquet(state),
  };
}
