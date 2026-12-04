/**
 * The words of Singapore Hints: what a target pays, how far it is, and the
 * notes the hand sheet adds. Pure, so the wording is tested on its own
 * (`test/app/sg-hints.test.ts`); `hints-targets.ts` draws them.
 *
 * The chance is a band, never a number, as in the Western panel
 * (`chance.ts`): the figure is the planner's, rough by design.
 */

import { bandOdds, bandRank, chanceWords } from "./chance.ts";

/** The part of a target the words read (`HintTarget` from the engine). */
export interface TargetFacts {
  readonly id: string;
  readonly name: string;
  readonly entry: string | null;
  readonly tai: number;
  readonly limit: boolean;
  readonly away: number;
  readonly need: readonly string[];
  readonly chance: number;
}

/** "4 tai", or "Limit" for a hand that pays the cap by itself. */
export function taiWords(target: Pick<TargetFacts, "tai" | "limit">): string {
  return target.limit ? "Limit" : `${target.tai} tai`;
}

/** "Complete", "1 tile away", "4 tiles away". */
export function awayWords(away: number): string {
  return away === 0 ? "Complete" : away === 1 ? "1 tile away" : `${away} tiles away`;
}

/** A row of the panel for a screen reader; `worth` words a value in another unit (Riichi's han). */
export function rowLabel(target: TargetFacts & { readonly worth?: string }, trend = 0): string {
  const moved = trend === 0 ? "" : `, ${trend > 0 ? "up" : "down"} since your last move`;
  const near = target.away === 0 ? "complete" : `${awayWords(target.away)}, ${chanceWords(target.chance)}${moved}`;
  return `${target.name}, ${target.worth ?? taiWords(target)}, ${near}. Tap for details.`;
}

/** How many bands a target moved since the position before: the panel's arrows. */
export function trendOf(now: number, before: number | undefined): number {
  return before === undefined ? 0 : bandRank(now) - bandRank(before);
}

/**
 * What the sheet says about the target that the index of all hands does not:
 * how this line is counted from the hand in front of you.
 */
export function targetNote(target: Pick<TargetFacts, "id" | "entry" | "limit" | "tai">): string {
  // Off a discard an all-chows hand counts only on a two-sided wait (S-070 (1)), so Hints counts the tiles to one.
  const wait = " Won off a discard, it needs a two-sided wait (ready on two different tiles), so Hints counts the tiles to one.";
  if (target.entry === "lesser-sequence") {
    return "You hold a bonus tile, so an all-chows hand scores the Lesser Sequence Hand, 1 tai. The 4-tai Sequence Hand needs a hand with no bonus tile at all." + wait;
  }
  switch (target.id) {
    case "sequence":
      return "Four chows and a pair, with no bonus tile in your hand: 4 tai. A flower, season or animal you pick up later turns it into the Lesser Sequence Hand, 1 tai." + wait;
    case "triplets":
      return "Every set a pong or a kong: calling a chow ends this line. A hand of pongs scores 2 tai on top of the tai its tiles carry.";
    case "half-flush":
      return "One suit plus any honours. It scores 2 tai on top of the tai its tiles carry.";
    case "full-flush":
      return "One suit only, no honours: 4 tai.";
    case "thirteen-wonders":
      return "A limit hand: one of each terminal and honour, plus a pair of any of them. It must be built concealed, so a call ends this line.";
    default:
      return "Any four sets and a pair. It scores only what you hold: bonus tiles and pongs of dragons or of your seat or the prevailing wind.";
  }
}

/** The line under the tiles of the sheet. */
export function needNote(away: number): string {
  return away === 0
    ? "Complete: you can declare it."
    : "Any of these tiles brings it a tile nearer. The number under each is how many you have not seen yet, in the wall or another player's hand.";
}

/** What the chance means, and what its band means in plain odds. */
export function chanceNote(chance: number): string {
  return (
    "How likely you are to build this hand by the end of the wall if you play for it from now on, worked out from the tiles you can see. " +
    "It is a rough guide to building it, not to winning with it: another player going out first is not counted. " +
    bandOdds(chance)
  );
}
