/**
 * The Singapore bot: a greedy, deterministic policy that decides from its own
 * view only (`viewFor`), like the Western bot.
 *
 *   - it always wins when it can, and always kongs (a kong is paid at once)
 *   - it pongs dragons and winds of value, and tiles a triplets or one-suit
 *     plan wants; it chows only for a one-suit plan (hard) or when the chow
 *     joins a hand that already has a tai source
 *   - it throws the tile its hand needs least; medium and hard also avoid a
 *     tile that completes an opponent's high-risk display (S-111), and hard
 *     avoids fresh tiles once 7 or fewer are left (S-113)
 */

import type { Action } from "../../kernel/game/actions.ts";
import { DEFAULT_BOT_LEVEL, type BotLevel } from "../../kernel/game/bot-level.ts";
import { SEATS, type MeldState, type Seat } from "../../kernel/game/state.ts";
import type { GameView } from "../../kernel/game/view.ts";
import { WINDS, type Wind } from "../../kernel/tiles.ts";
import { FRESH_KONG_ZONE } from "./liability.ts";

const DRAGONS = new Set(["dR", "dG", "dW"]);
const isSuit = (key: string): boolean => /^[bco][1-9]$/.test(key);

function seatWind(view: GameView): Wind {
  const offset = (SEATS.indexOf(view.seat) - SEATS.indexOf(view.dealer) + SEATS.length) % SEATS.length;
  return WINDS[offset]!;
}

/** Honours worth a pong to this seat (S-063, S-064). */
function valuable(view: GameView, key: string): boolean {
  return DRAGONS.has(key) || key === `w${seatWind(view)}` || key === `w${view.prevailingWind}`;
}

function count(keys: readonly string[], key: string): number {
  return keys.reduce((n, k) => n + (k === key ? 1 : 0), 0);
}

/** The suit most of the seat's tiles are in, and how many are. */
function mainSuit(view: GameView): { suit: string | null; share: number } {
  const keys = [...view.player.hand, ...view.player.melds.flatMap((meld) => meld.tiles)].filter(isSuit);
  let best: string | null = null;
  let most = 0;
  for (const suit of ["b", "c", "o"]) {
    const n = keys.filter((key) => key[0] === suit).length;
    if (n > most) {
      most = n;
      best = suit;
    }
  }
  const total = view.player.hand.length + view.player.melds.reduce((n, meld) => n + Math.min(3, meld.tiles.length), 0);
  return { suit: best, share: total === 0 ? 0 : most / total };
}

/** How much the hand wants `key`: copies, neighbours, value, the main suit. */
function keep(view: GameView, hand: readonly string[], key: string, level: BotLevel): number {
  const copies = count(hand, key);
  let score = copies >= 3 ? 9 : copies === 2 ? 5 : 0;
  if (isSuit(key)) {
    const suit = key[0]!;
    const rank = Number(key[1]);
    for (const [delta, weight] of [[-2, 1], [-1, 2], [1, 2], [2, 1]] as const) {
      const near = rank + delta;
      if (near >= 1 && near <= 9 && hand.includes(`${suit}${near}`)) score += weight;
    }
    if (rank === 1 || rank === 9) score -= 0.5;
    if (level !== "easy") {
      const plan = mainSuit(view);
      if (plan.suit === suit && plan.share >= 0.6) score += 3;
    }
  } else {
    if (valuable(view, key)) score += copies >= 2 ? 4 : 1.5;
    else score -= 1;
  }
  return score;
}

/** Copies of `key` the seat can see: discards and exposed sets of everyone, and its own hand. */
function visible(view: GameView, key: string): number {
  let seen = count(view.player.hand, key) + count(view.player.discards, key);
  for (const meld of view.player.melds) seen += count(meld.tiles, key);
  for (const other of view.opponents) {
    seen += count(other.discards, key);
    for (const meld of other.melds) if (meld.exposed) seen += count(meld.tiles, key);
  }
  return seen;
}

/** S-114: no copy on the table (the bot's own hand aside). */
function fresh(view: GameView, key: string): boolean {
  return visible(view, key) - count(view.player.hand, key) === 0;
}

/** S-111: would this discard complete an opponent's high-risk display? */
function risky(melds: readonly MeldState[], key: string): boolean {
  const shown = melds.filter((meld) => meld.exposed);
  const triplets = shown.filter((meld) => meld.kind !== "chow").map((meld) => meld.tiles[0]!);
  const dragons = triplets.filter((k) => DRAGONS.has(k));
  if (dragons.length >= 2 && DRAGONS.has(key)) return true;
  const winds = triplets.filter((k) => k[0] === "w");
  if (winds.length >= 3 && key[0] === "w") return true;
  if (shown.length >= 3) {
    const groups = new Set(shown.flatMap((meld) => meld.tiles).map((k) => (isSuit(k) ? k[0] : "h")));
    if (groups.size === 1 && groups.has(isSuit(key) ? key[0]! : "h")) return true;
  }
  return false;
}

function chooseDiscard(view: GameView, options: readonly Action[], level: BotLevel): Action {
  const hand = view.player.hand;
  let best: Action = options[0]!;
  let bestScore = Infinity;
  for (const action of options) {
    if (action.type !== "Discard") continue;
    const key = action.tile;
    let score = keep(view, hand, key, level);
    if (level !== "easy" && view.opponents.some((other) => risky(other.melds, key))) score += 20;
    if (level === "hard" && view.drawsLeft <= FRESH_KONG_ZONE && fresh(view, key)) score += 15;
    if (score < bestScore) {
      bestScore = score;
      best = action;
    }
  }
  return best;
}

/** Whether to take a set off a discard. */
function wantsClaim(view: GameView, action: Action & { type: "Claim" }, level: BotLevel): boolean {
  const tile = view.claimWindow?.tile ?? action.tiles[0]!;
  if (action.kind === "kong") return true;
  if (action.kind === "pung") {
    if (valuable(view, tile)) return true;
    const pairs = new Set(view.player.hand.filter((key) => count(view.player.hand, key) >= 2)).size;
    if (pairs >= 3) return true;
    const plan = mainSuit(view);
    return level !== "easy" && isSuit(tile) && plan.suit === tile[0] && plan.share >= 0.6;
  }
  if (action.kind === "chow") {
    const plan = mainSuit(view);
    if (level === "hard" && plan.suit === tile[0] && plan.share >= 0.7) return true;
    const hasValue = view.player.melds.some((meld) => meld.kind !== "chow" && valuable(view, meld.tiles[0]!));
    return hasValue && level !== "easy";
  }
  return false;
}

export function chooseSingaporeAction(view: GameView, seat: Seat, level: BotLevel = DEFAULT_BOT_LEVEL): Action | null {
  if (view.seat !== seat) throw new Error(`the Singapore bot got a view for ${view.seat}, not ${seat}`);
  const legal = view.legalActions;
  if (legal.length === 0) return null;
  const win = legal.find((action) => action.type === "Win");
  if (win !== undefined) return win;
  const draw = legal.find((action) => action.type === "Draw");
  if (draw !== undefined) return draw;
  const kong = legal.find((action) => action.type === "ConcealedKong" || action.type === "AddedKong");
  if (kong !== undefined) return kong;
  if (legal.some((action) => action.type === "Discard")) return chooseDiscard(view, legal, level);
  for (const action of legal) {
    if (action.type === "Claim" && action.kind !== "mahjong" && wantsClaim(view, action, level)) return action;
  }
  return legal.find((action) => action.type === "Pass") ?? legal[0]!;
}
