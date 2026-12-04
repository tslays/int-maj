/**
 * Riichi Hints: the lines of play nearest to a seat, each with the han it is
 * sure of, the tiles still needed and a rough chance (rules/riichi/RULES.md
 * J-052: a hand needs a yaku to win, so a hint is a yaku to play for).
 *
 * The lines are the bot's own (`bot/plan.ts`: a riichi hand, yakuhai,
 * tanyao, honitsu, chinitsu, toitoi, chiitoitsu, kokushi), priced on the
 * same table the bot reads (`riichiPlanTable`), so a hint and a bot never
 * disagree about what a line is worth or how near it is. This file only
 * picks, orders and names what `linesOf` returns; the names are the yaku's
 * own (`yaku.ts`), which is also how the index of all hands files them.
 *
 * Only the seat's own `GameView` goes in, so nothing here can show another
 * player's concealed tiles. Pure and deterministic.
 *
 * Reading the hand: between turns the seat holds 13 tiles, and each line is
 * measured as it stands. On the seat's own turn it holds 14; a line that is
 * already complete says so, and any other is measured after the discard that
 * brings it nearest.
 */

import { KEYS } from "../../kernel/game/bot-kit.ts";
import type { GameView } from "../../kernel/game/view.ts";
import type { HintTarget } from "../../kernel/style.ts";
import { riichiPlanTable } from "./bot.ts";
import { linesOf, planHandOf, type Line, type PlanHand, type PlanTable, type PlanTune } from "./bot/plan.ts";
import { isDragon, kindOf } from "./tiles.ts";
import { YAKU, YAKUMAN } from "./yaku.ts";

/** Lines shown by default: enough to compare, few enough for a phone. */
export const RIICHI_HINTS_SHOWN = 3;

/** Lines the planner can offer at most. */
export const RIICHI_HINTS_MOST = 7;

/** A line further than this many tiles away is not a target yet. */
const MOST_AWAY = 6;

/** Every line priced, not a beginner bot's short list. */
const TUNE: PlanTune = { simple: false };

const NAMES = new Map([...YAKU, ...YAKUMAN].map((entry) => [entry.id, entry.name]));

/** The yaku id of a value honour's set: a dragon by its colour, else the seat or round wind. */
function valueEntry(index: number, table: PlanTable): string | null {
  if (isDragon(index)) return index === 31 ? "chun" : index === 32 ? "hatsu" : "haku";
  if (index === table.seatWind) return "seat-wind";
  if (index === table.roundWind) return "round-wind";
  return null;
}

/**
 * The yaku a plain line stands on, as an entry of the index: a closed hand's
 * riichi (or, with riichi out of reach, menzen tsumo), an open hand's value
 * set or value pair.
 */
function plainEntry(view: GameView, hand: PlanHand, table: PlanTable): string | null {
  const open = view.player.melds.some((meld) => meld.exposed);
  // A hand already in riichi has its yaku: the line is riichi's.
  const declared = Object.hasOwn((view.styleTable?.riichi ?? {}) as object, view.seat);
  if (!open) return table.riichiOk || declared ? "riichi" : "menzen-tsumo";
  const kinds = [
    ...view.player.melds.filter((meld) => meld.kind !== "chow").map((meld) => kindOf(meld.tiles[0]!)),
    ...Array.from(hand.concealed).flatMap((count, index) => (index >= 27 && count >= 2 ? [index] : [])),
  ];
  for (const index of kinds) {
    const entry = valueEntry(index, table);
    if (entry !== null) return entry;
  }
  return null;
}

function nearer(candidate: Line, held: Line): boolean {
  return candidate.shanten < held.shanten || (candidate.shanten === held.shanten && candidate.value > held.value);
}

/** Two discards that suit a line equally well: either may be thrown, so the tiles that finish it are both their tiles. */
function together(a: Line, b: Line): Line {
  const left = new Map<string, number>();
  for (const tile of [...(a.helpful ?? []), ...(b.helpful ?? [])]) left.set(tile.key, Math.max(left.get(tile.key) ?? 0, tile.left));
  return { ...a, helpful: [...left].map(([key, count]) => ({ key, left: count })) };
}

/** The keys less one copy of `key`. */
function without(keys: readonly string[], key: string): string[] {
  const out = [...keys];
  out.splice(out.indexOf(key), 1);
  return out;
}

/** Each line as the seat can build it: as it stands, or after its best discard when it holds a tile too many. */
function bestLines(view: GameView, table: PlanTable): Line[] {
  const keys = view.player.hand;
  const lines = (held: readonly string[]): Line[] => linesOf(planHandOf(held, view.player.melds), table, TUNE, true);
  const whole = lines(keys);
  if (keys.length % 3 !== 2) return whole;
  // 14 tiles: a complete line stands; the others are measured after the discard that suits them best.
  const best = new Map<string, Line>(whole.filter((line) => line.shanten < 0).map((line) => [line.id, line]));
  for (const key of new Set(keys)) {
    for (const line of lines(without(keys, key))) {
      const held = best.get(line.id);
      if (held === undefined || nearer(line, held)) best.set(line.id, line);
      else if (held.shanten >= 0 && line.shanten === held.shanten && Math.abs(line.value - held.value) < 1e-9) best.set(line.id, together(held, line));
    }
  }
  return [...best.values()];
}

/** The lines nearest to the seat, nearest first, then by what they are worth. */
export function riichiHints(view: GameView, limit: number = RIICHI_HINTS_SHOWN): HintTarget[] {
  if (view.phase === "finished") return [];
  const table = riichiPlanTable(view);
  const ranked: { target: HintTarget; value: number }[] = [];
  for (const line of bestLines(view, table)) {
    const away = line.shanten + 1;
    if (away > MOST_AWAY) continue;
    // A line no unseen tile can bring nearer is out of the wall's reach.
    if (away > 0 && line.chance <= 0) continue;
    const yakuman = line.id === "kokushi";
    const entry = line.id === "plain" ? plainEntry(view, planHandOf(view.player.hand, view.player.melds), table) : line.id;
    // An open hand with no value set or pair has no yaku to play for on this line.
    if (entry === null) continue;
    const helpful = [...(line.helpful ?? [])].sort((a, b) => b.left - a.left || KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
    ranked.push({
      value: line.value,
      target: {
        id: line.id,
        name: NAMES.get(entry) ?? entry,
        entry,
        tai: 0,
        han: yakuman ? 13 : Math.max(1, Math.round(line.sure)),
        limit: yakuman,
        away,
        need: helpful.map((tile) => tile.key),
        unseen: Object.fromEntries(helpful.map((tile) => [tile.key, tile.left])),
        chance: line.chance,
      },
    });
  }
  ranked.sort((a, b) => a.target.away - b.target.away || b.value - a.value || (a.target.id < b.target.id ? -1 : 1));
  return ranked.slice(0, Math.max(1, Math.min(limit, RIICHI_HINTS_MOST))).map((entry) => entry.target);
}
