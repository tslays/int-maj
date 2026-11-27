/**
 * The Singapore bot: a deterministic policy that decides from its own view
 * only (`viewFor`), like the Western bot, and plays for tai.
 *
 * Every decision is priced by the planner (bot/plan.ts): the expected points
 * of the hand's lines of play (value pongs, triplets, sequence, flushes,
 * Thirteen Wonders) under the table's minimum tai and limit, less the danger
 * of the tile thrown (bot/defence.ts). The policy:
 *
 *   1. Win whenever a win is legal; always draw; always declare a concealed or
 *      added kong (paid at once, S-040, S-041).
 *   2. Claim a pong, chow or kong only when the hand is worth more after the
 *      claim (and the best discard that follows) than before it. Exposing a
 *      set gives up the Fully Concealed Hand (H-5) and narrows the lines, so a
 *      good concealed hand lets a discard go.
 *   3. Discard the tile whose loss costs least, less its danger: an opponent
 *      that looks ready, a one-suit display, a tile that would make the thrower
 *      pay for all (S-111, S-113).
 *
 * Each seat has a temperament, and the table sets a level:
 *   - Easy plays for the plain hand only (value pongs its sole tai), calls
 *     almost anything, never defends, and misjudges its discards widely.
 *   - Medium prices every line, defends half as hard, and misjudges a little.
 *   - Hard prices every line in full, defends fully, and makes no slips.
 * The misjudgement is a hash of the view (`slip`), never a random source, so
 * the same view at the same level gives the same action.
 */

import type { Action } from "../../kernel/game/actions.ts";
import { DEFAULT_BOT_LEVEL, type BotLevel } from "../../kernel/game/bot-level.ts";
import { countsOf, indexOf, slip, unseenCounts, type Counts } from "../../kernel/game/bot-kit.ts";
import { SEATS, type Seat } from "../../kernel/game/state.ts";
import type { GameView } from "../../kernel/game/view.ts";
import { WINDS, type Wind } from "../../kernel/tiles.ts";
import { DEFAULT_OPTIONS, type SingaporeOptions } from "./options.ts";
import { danger, type DefenceTable } from "./bot/defence.ts";
import { handValue, without, POINTS_PER_UNIT, type PlanHand, type PlanMeld, type PlanTable, type PlanTune } from "./bot/plan.ts";

/** A seat's playing style. */
interface Temperament {
  readonly greed: number;
  readonly callMargin: number;
  readonly caution: number;
}

const TEMPERAMENTS: readonly Temperament[] = [
  { greed: 1, callMargin: 0.1, caution: 1 }, // steady
  { greed: 1.1, callMargin: 0.2, caution: 0.85 }, // ambitious
  { greed: 0.9, callMargin: 0, caution: 0.9 }, // quick
  { greed: 1, callMargin: 0.15, caution: 1.3 }, // careful
];

interface Skill {
  readonly simple: boolean;
  readonly greed: number;
  readonly haste: number;
  readonly caution: number;
  readonly callShift: number;
  readonly noise: number;
}

const SKILLS: Readonly<Record<BotLevel, Skill>> = {
  easy: { simple: true, greed: 0.6, haste: 0.6, caution: 0, callShift: -0.4, noise: 0.3 },
  medium: { simple: false, greed: 0.8, haste: 0.5, caution: 0.1, callShift: 0, noise: 0.2 },
  hard: { simple: false, greed: 1, haste: 0.35, caution: 0.25, callShift: 0, noise: 0 },
};

interface Playing extends PlanTune {
  readonly caution: number;
  readonly callMargin: number;
  readonly noise: number;
}

function playing(seat: Seat, level: BotLevel): Playing {
  const base = TEMPERAMENTS[SEATS.indexOf(seat)]!;
  const skill = SKILLS[level];
  return {
    simple: skill.simple,
    haste: skill.haste,
    greed: Math.min(1, base.greed * skill.greed),
    caution: base.caution * skill.caution,
    callMargin: base.callMargin + skill.callShift,
    noise: skill.noise,
  };
}

function windOf(view: GameView, seat: Seat): Wind {
  const offset = (SEATS.indexOf(seat) - SEATS.indexOf(view.dealer) + SEATS.length) % SEATS.length;
  return WINDS[offset]!;
}

function optionsOfView(view: GameView): SingaporeOptions {
  return { ...DEFAULT_OPTIONS, ...(view.styleOptions as Partial<SingaporeOptions> | undefined) };
}

/** Bonus-tile tai the seat already holds (S-060-S-062). */
function bonusTai(view: GameView): number {
  const own = WINDS.indexOf(windOf(view, view.seat)) + 1;
  const animals = view.player.animals ?? [];
  let tai = animals.length + (animals.length === 4 ? 1 : 0);
  for (const key of [...view.player.flowers, ...view.player.seasons]) if (Number(key[1]) === own) tai += 1;
  if (view.player.flowers.length === 4) tai += 1;
  if (view.player.seasons.length === 4) tai += 1;
  return tai;
}

interface Context {
  readonly view: GameView;
  readonly play: Playing;
  readonly table: PlanTable;
  readonly defence: DefenceTable;
  readonly bonusTai: number;
  readonly hasBonus: boolean;
}

function contextFor(view: GameView, level: BotLevel): Context {
  const options = optionsOfView(view);
  const unseen = unseenCounts(view);
  let pool = 0;
  for (const copies of unseen) pool += copies;
  const shown = (key: string): number => {
    let seen = 0;
    for (const discards of [view.player.discards, ...view.opponents.map((o) => o.discards)]) seen += discards.filter((k) => k === key).length;
    if (options.freshTile === "unseen") {
      for (const melds of [view.player.melds, ...view.opponents.map((o) => o.melds)]) {
        for (const meld of melds) if (meld.exposed) seen += meld.tiles.filter((k) => k === key).length;
      }
    }
    return seen;
  };
  const bonus = view.player.flowers.length + view.player.seasons.length + (view.player.animals?.length ?? 0);
  // Bonus tiles not yet set out by anyone: what the seat's later draws may bring.
  const shownBonus = new Set(
    [view.player, ...view.opponents].flatMap((player) => [...player.flowers, ...player.seasons, ...(player.animals ?? [])]),
  );
  const own = WINDS.indexOf(windOf(view, view.seat)) + 1;
  const bonusKeys = [1, 2, 3, 4].flatMap((n) => [`f${n}`, `s${n}`, `a${n}`]);
  const hidden = bonusKeys.filter((key) => !shownBonus.has(key));
  const scoring = hidden.filter((key) => key[0] === "a" || Number(key[1]) === own);
  const drawPool = pool + hidden.length;
  return {
    view,
    play: playing(view.seat, level),
    table: {
      seatWind: windOf(view, view.seat),
      prevailingWind: view.prevailingWind,
      options,
      unseen,
      pool,
      draws: Math.max(0, Math.floor(view.drawsLeft / 4)),
      bonusChance: drawPool > 0 ? hidden.length / drawPool : 0,
      taiBonusChance: drawPool > 0 ? scoring.length / drawPool : 0,
    },
    defence: {
      options,
      drawsLeft: view.drawsLeft,
      prevailingWind: view.prevailingWind,
      windOf: (seat) => windOf(view, seat),
      unseen,
      live: (key) => unseen[indexOf(key)]!,
      fresh: (key) => shown(key) === 0,
    },
    bonusTai: bonusTai(view),
    hasBonus: bonus > 0,
  };
}

/**
 * What the planner reads from the seat's own view: the table as it sees it and
 * what its bonus tiles already score. The hints (`hints.ts`) price the seat's
 * lines through the same context the bot does, so the two cannot disagree on
 * the tai or the odds.
 */
export function planningOf(view: GameView): { readonly table: PlanTable; readonly bonusTai: number; readonly hasBonus: boolean; readonly melds: readonly PlanMeld[] } {
  const context = contextFor(view, "hard");
  return { table: context.table, bonusTai: context.bonusTai, hasBonus: context.hasBonus, melds: ownMelds(view) };
}

function planHand(context: Context, concealed: Counts, melds: readonly PlanMeld[]): PlanHand {
  return { concealed, melds, bonusTai: context.bonusTai, hasBonus: context.hasBonus };
}

function ownMelds(view: GameView): PlanMeld[] {
  return view.player.melds.map((meld) => ({ kind: meld.kind as PlanMeld["kind"], tiles: meld.tiles, exposed: meld.exposed }));
}

/** What throwing `key` from `concealed` leaves the hand worth, less its danger. */
function discardScore(context: Context, concealed: Counts, melds: readonly PlanMeld[], key: string): number {
  const after = without(concealed, [key]);
  if (after === null) return -Infinity;
  const value = handValue(planHand(context, after, melds), context.table, context.play);
  const risk = context.play.caution > 0 ? context.play.caution * danger(key, context.view.opponents, context.defence) : 0;
  return value - risk;
}

/** The best discard from a hand, with its score. */
function bestDiscard(context: Context, concealed: Counts, melds: readonly PlanMeld[], keys: readonly string[], noisy: boolean): { key: string; score: number } {
  const scored = [...new Set(keys)].map((key) => ({ key, score: discardScore(context, concealed, melds, key) }));
  const top = Math.max(...scored.map((entry) => entry.score));
  const spread = context.play.noise * Math.abs(top);
  let best = scored[0]!;
  let bestScore = -Infinity;
  for (const entry of scored) {
    const score = entry.score + (noisy && spread > 0 ? spread * slip(context.view, entry.key) : 0);
    if (score > bestScore + 1e-9) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

function chooseDiscard(context: Context, legal: readonly Action[]): Action {
  const discards = legal.filter((action): action is Action & { type: "Discard" } => action.type === "Discard");
  const concealed = countsOf(context.view.player.hand);
  const pick = bestDiscard(context, concealed, ownMelds(context.view), discards.map((action) => action.tile), true);
  return discards.find((action) => action.tile === pick.key) ?? discards[0]!;
}

/** Whether to take a set off a discard. */
function wantsClaim(context: Context, action: Action & { type: "Claim" }): boolean {
  const view = context.view;
  const tile = view.claimWindow?.tile ?? action.tiles[0]!;
  const concealed = countsOf(view.player.hand);
  const melds = ownMelds(view);
  const stay = handValue(planHand(context, concealed, melds), context.table, context.play);
  const fromHand = [...action.tiles];
  fromHand.splice(fromHand.indexOf(tile), 1);
  const left = without(concealed, fromHand);
  if (left === null) return false;
  const meld: PlanMeld = { kind: action.kind as PlanMeld["kind"], tiles: action.tiles, exposed: true };
  const after = [...melds, meld];
  let value: number;
  if (action.kind === "kong") {
    // S-040: an exposed kong is paid 2 by each other player at once.
    const paid = 6;
    value = handValue(planHand(context, left, after), context.table, context.play) + paid;
  } else {
    const remaining = [...new Set(view.player.hand)].filter((key) => left[indexOf(key)]! > 0);
    if (remaining.length === 0) return false;
    value = bestDiscard(context, left, after, remaining, false).score;
  }
  return value > stay * (1 + context.play.callMargin) + 0.25;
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
  const context = contextFor(view, level);
  if (legal.some((action) => action.type === "Discard")) return chooseDiscard(context, legal);
  // Easy takes every kong; the others price it like any claim.
  for (const action of legal) {
    if (action.type !== "Claim" || action.kind === "mahjong") continue;
    if (action.kind === "kong" && level === "easy") return action;
    if (wantsClaim(context, action)) return action;
  }
  return legal.find((action) => action.type === "Pass") ?? legal[0]!;
}
