/**
 * Singapore Hints: the scoring targets nearest to a seat, with their tai, the
 * tiles still needed and a rough chance.
 *
 * The targets are the bot's own lines of play (`bot/plan.ts`: the plain hand
 * with its value tiles, Triplets, Sequence, the flushes, Thirteen Wonders),
 * priced through the same planning context the bot uses (`planningOf`), so a
 * hint and a bot never disagree about what a line pays or how likely it is.
 * Nothing is copied from the planner: this file only picks, orders and names
 * what `linesOf` returns, and the names come from `TAI_ELEMENTS`, the list the
 * index of all hands is built from.
 *
 * Only the seat's own `GameView` goes in, so nothing here can show another
 * player's concealed tiles. Pure and deterministic.
 *
 * Reading the hand: between turns the seat holds 13 tiles, and each line is
 * measured as it stands. On the seat's own turn it holds 14; a line that is
 * already complete says so, and any other is measured after the discard that
 * brings it nearest (the one the seat would make if it played for that line).
 */

import { countsOf, KEYS, type Counts } from "../../kernel/game/bot-kit.ts";
import type { GameView } from "../../kernel/game/view.ts";
import type { HintTarget } from "../../kernel/style.ts";
import { planningOf } from "./bot.ts";
import { linesOf, without, type Line, type PlanHand, type PlanTune } from "./bot/plan.ts";
import { TAI_ELEMENTS } from "./tai.ts";

/** Targets shown by default: enough to compare, few enough for a phone. */
export const SINGAPORE_HINTS_SHOWN = 3;

/** Targets the planner can offer at most (its lines). */
export const SINGAPORE_HINTS_MOST = 6;

/** A line further than this many tiles away is not a target yet. */
const MOST_AWAY = 6;

/**
 * The player's own view, not a bot's temperament: every line is priced, the
 * tai are the ones the hand holds (`held`), and each tile still to change
 * costs the chance 30 %, because the planner counts a useful tile on every
 * draw and cannot see the three other players taking tiles you need. The
 * hard bot discounts at 65 % a tile to prefer quick hands; a hint only needs
 * its bands (Likely .. Remote) to read right, which this does for the near
 * lines and keeps the far ones from reading as sure things.
 */
const TUNE: PlanTune = { simple: false, haste: 0.7, greed: 1, held: true };

/** A planner line's element of `TAI_ELEMENTS`, which is also its entry in the index of all hands; the plain hand has none. */
const ELEMENT = new Map(TAI_ELEMENTS.map((element) => [element.id, element]));

/** What the plain line is called: four sets and a pair, scoring only from bonus tiles and value pongs. */
const PLAIN = "Four sets and a pair";

const same = (a: Line, b: Line): boolean => a.shanten === b.shanten && Math.abs(a.chance - b.chance) < 1e-9;

function nearer(candidate: Line, held: Line): boolean {
  return candidate.shanten < held.shanten || (candidate.shanten === held.shanten && candidate.chance > held.chance);
}

/** Two discards that suit a line equally well: either may be thrown, so the tiles that finish it are both their tiles. */
function together(a: Line, b: Line): Line {
  const left = new Map<string, number>();
  for (const tile of [...(a.helpful ?? []), ...(b.helpful ?? [])]) left.set(tile.key, Math.max(left.get(tile.key) ?? 0, tile.left));
  return { ...a, helpful: [...left].map(([key, count]) => ({ key, left: count })) };
}

/** Each line as the seat can build it: as it stands, or after its best discard when it holds a tile too many. */
function bestLines(view: GameView, hand: (counts: Counts) => PlanHand, table: Parameters<typeof linesOf>[1]): Line[] {
  const counts = countsOf(view.player.hand);
  const whole = linesOf(hand(counts), table, TUNE, true);
  if (view.player.hand.length % 3 !== 2) return whole;
  // 14 tiles: a complete line stands; the others are measured after the discard that suits them best.
  const best = new Map<string, Line>(whole.filter((line) => line.shanten < 0).map((line) => [line.id, line]));
  for (const key of new Set(view.player.hand)) {
    const after = without(counts, [key]);
    if (after === null) continue;
    for (const line of linesOf(hand(after), table, TUNE, true)) {
      const held = best.get(line.id);
      if (held === undefined || nearer(line, held)) best.set(line.id, line);
      else if (held.shanten >= 0 && same(line, held)) best.set(line.id, together(held, line));
    }
  }
  return [...best.values()];
}

/** The scoring targets nearest to the seat, nearest first, then by what they are worth. */
export function singaporeHints(view: GameView, limit: number = SINGAPORE_HINTS_SHOWN): HintTarget[] {
  if (view.phase === "finished") return [];
  const plan = planningOf(view);
  const { options } = plan.table;
  const hand = (concealed: Counts): PlanHand => ({ concealed, melds: plan.melds, bonusTai: plan.bonusTai, hasBonus: plan.hasBonus });
  const ranked: { target: HintTarget; value: number }[] = [];
  for (const line of bestLines(view, hand, plan.table)) {
    const away = line.shanten + 1;
    if (away > MOST_AWAY) continue;
    // A line no unseen tile can bring nearer is out of the wall's reach, as a Western hand with every copy in sight is.
    if (away > 0 && line.chance <= 0) continue;
    const limitHand = line.id === "thirteen-wonders";
    // With a bonus tile in hand the all-chows hand is the Lesser Sequence Hand, 1 tai (S-071), not the 4-tai Sequence Hand (S-070).
    const entry = line.id === "sequence" && plan.hasBonus ? "lesser-sequence" : line.id;
    const planned = limitHand ? options.limit : Math.min(options.limit, Math.round(line.tai));
    // A Sequence Hand ready on one tile (an edge or closed wait, or the pair) is not a Sequence Hand off a discard (S-070 (1)):
    // the panel says what that discard would score, the tai the hand holds already (none, without a bonus tile), the way a
    // riichi app says "no yaku", and only mentions the 4 tai that drawing the tile yourself would pay (S-070 (2)).
    // With all four chows called, a single wait is never a Sequence Hand at all, drawn or not.
    const singleWait = line.id === "sequence" && away === 1 && line.waits === 1;
    const fourCalled = plan.melds.length === 4 && plan.melds.every((meld) => meld.kind === "chow" && meld.exposed);
    const tai = singleWait ? Math.min(options.limit, Math.round(plan.bonusTai)) : planned;
    // A hand that would fall short of the minimum cannot be declared: not a target, unless it is this trap, which the panel must show as it is.
    if (tai < options.minTai && !singleWait) continue;
    const drawnTai = singleWait && !fourCalled && planned > tai ? planned : undefined;
    const helpful = [...(line.helpful ?? [])].sort((a, b) => b.left - a.left || KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
    ranked.push({
      value: line.value,
      target: {
        id: line.id,
        name: ELEMENT.get(entry)?.name ?? PLAIN,
        entry: ELEMENT.has(entry) ? entry : null,
        tai,
        limit: limitHand,
        away,
        need: helpful.map((tile) => tile.key),
        unseen: Object.fromEntries(helpful.map((tile) => [tile.key, tile.left])),
        chance: line.chance,
        ...(drawnTai === undefined ? {} : { drawnTai }),
      },
    });
  }
  ranked.sort((a, b) => a.target.away - b.target.away || b.value - a.value || (a.target.id < b.target.id ? -1 : 1));
  return ranked.slice(0, Math.max(1, Math.min(limit, SINGAPORE_HINTS_MOST))).map((entry) => entry.target);
}
