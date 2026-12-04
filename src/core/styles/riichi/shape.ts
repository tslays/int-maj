/**
 * The readings of a Riichi hand (rules/riichi/RULES.md J-050, J-052, J-056,
 * J-120-J-123): the ways its tiles make a valid hand, each with the wait the
 * winning tile completed.
 *
 *   - standard: four groups and a pair. Called melds are fixed groups; the
 *     concealed tiles are split every way they can be, and the winning tile
 *     is placed in each concealed group or pair of its kind, which sets the
 *     wait (J-121: the wait scored is the one in the reading chosen);
 *   - pairs: seven different pairs (chiitoitsu);
 *   - orphans: Thirteen Orphans (kokushi musou).
 *
 * Scoring picks the reading that pays most (J-056); this module only lists
 * them. Everything is by kind: a red five is a five.
 */

import type { MeldState } from "../../kernel/game/state.ts";
import { ORPHANS, isOrphan, kindCounts, kindOf, rankOf } from "./tiles.ts";

export type GroupKind = "sequence" | "triplet" | "quad";

export interface Group {
  readonly kind: GroupKind;
  /** The kind index of its lowest tile. */
  readonly first: number;
  /** Called from another player (chii, pon, open or added quad); a closed quad is not. */
  readonly called: boolean;
  /**
   * Concealed for fu and for sanankou / suuankou: a triplet in the hand not
   * completed by ron, or a closed quad (J-122, J-123).
   */
  readonly concealed: boolean;
}

export type Wait = "ryanmen" | "kanchan" | "penchan" | "shanpon" | "tanki";

export interface StandardReading {
  readonly kind: "standard";
  readonly groups: readonly Group[];
  readonly pair: number;
  readonly wait: Wait;
}

export interface PairsReading {
  readonly kind: "pairs";
  readonly pairs: readonly number[];
}

export interface OrphansReading {
  readonly kind: "orphans";
  /** The kind held twice. */
  readonly pair: number;
  /** The 13 tiles before the win were all different: a 13-sided wait (J-112). */
  readonly thirteenWait: boolean;
}

export type Reading = StandardReading | PairsReading | OrphansReading;

/** The groups of the called melds and closed quads, fixed in every reading. */
export function meldGroups(melds: readonly MeldState[]): Group[] {
  return melds.map((meld) => {
    const first = Math.min(...meld.tiles.map(kindOf));
    const kind: GroupKind = meld.kind === "chow" ? "sequence" : meld.kind === "pung" ? "triplet" : "quad";
    return { kind, first, called: meld.exposed, concealed: !meld.exposed };
  });
}

interface Split {
  readonly groups: readonly { kind: "sequence" | "triplet"; first: number }[];
  readonly pair: number;
}

/** Every way `counts` makes `sets` groups and a pair (no quads: those are melds). */
export function splits(counts: readonly number[], sets: number): Split[] {
  const out: Split[] = [];
  const work = counts.slice();
  const groups: { kind: "sequence" | "triplet"; first: number }[] = [];
  const walk = (pair: number): void => {
    let at = 0;
    while (at < 34 && work[at] === 0) at += 1;
    if (at === 34) {
      if (groups.length === sets) out.push({ groups: groups.slice(), pair });
      return;
    }
    if (groups.length === sets) return;
    if (work[at]! >= 3) {
      work[at]! -= 3;
      groups.push({ kind: "triplet", first: at });
      walk(pair);
      groups.pop();
      work[at]! += 3;
    }
    if (at < 27 && at % 9 <= 6 && work[at + 1]! > 0 && work[at + 2]! > 0) {
      work[at]! -= 1;
      work[at + 1]! -= 1;
      work[at + 2]! -= 1;
      groups.push({ kind: "sequence", first: at });
      walk(pair);
      groups.pop();
      work[at]! += 1;
      work[at + 1]! += 1;
      work[at + 2]! += 1;
    }
  };
  for (let pair = 0; pair < 34; pair++) {
    if (work[pair]! < 2) continue;
    work[pair]! -= 2;
    walk(pair);
    work[pair]! += 2;
  }
  return out;
}

/** The wait of a sequence starting at `first` completed by `win`. */
function sequenceWait(first: number, win: number): Wait {
  if (win === first + 1) return "kanchan";
  if (win === first && rankOf(first) === 7) return "penchan";
  if (win === first + 2 && rankOf(first) === 1) return "penchan";
  return "ryanmen";
}

/**
 * Every reading of a finished hand: the concealed tiles (the winning tile
 * among them), the melds, the winning tile and whether it came by ron.
 */
export function readingsOf(concealed: readonly string[], melds: readonly MeldState[], winningTile: string, ron: boolean): Reading[] {
  const counts = kindCounts(concealed);
  const win = kindOf(winningTile);
  const fixed = meldGroups(melds);
  const out: Reading[] = [];
  const seen = new Set<string>();
  for (const split of splits(counts, 4 - melds.length)) {
    const place = (wait: Wait, at: number): void => {
      const groups: Group[] = split.groups.map((group, index) => ({
        kind: group.kind,
        first: group.first,
        called: false,
        // J-122, J-123: a triplet completed by ron counts as open.
        concealed: group.kind === "triplet" ? !(ron && index === at) : true,
      }));
      const all = [...fixed, ...groups];
      const key = `${wait}|${split.pair}|${all.map((g) => `${g.kind}${g.first}${g.called ? "c" : ""}${g.concealed ? "h" : ""}`).sort().join(",")}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ kind: "standard", groups: all, pair: split.pair, wait });
    };
    if (split.pair === win) place("tanki", -1);
    split.groups.forEach((group, index) => {
      if (group.kind === "triplet" && group.first === win) place("shanpon", index);
      if (group.kind === "sequence" && win >= group.first && win <= group.first + 2) place(sequenceWait(group.first, win), index);
    });
  }
  if (melds.length === 0) {
    const pairs = counts.flatMap((count, index) => (count === 2 ? [index] : []));
    if (pairs.length === 7) out.push({ kind: "pairs", pairs });
    if (ORPHANS.every((index) => counts[index]! >= 1) && counts.every((count, index) => count === 0 || isOrphan(index))) {
      const pair = ORPHANS.find((index) => counts[index] === 2)!;
      out.push({ kind: "orphans", pair, thirteenWait: pair === win });
    }
  }
  return out;
}

/** J-052: kind counts of the concealed tiles that make a valid hand with `meldCount` melds. */
export function isValidCounts(counts: readonly number[], meldCount: number): boolean {
  if (splits(counts, 4 - meldCount).length > 0) return true;
  if (meldCount > 0) return false;
  if (counts.filter((count) => count === 2).length === 7) return true;
  return ORPHANS.every((index) => counts[index]! >= 1) && counts.every((count, index) => count === 0 || isOrphan(index));
}

/** J-052: the tiles make a valid hand (four groups and a pair, seven pairs, or Thirteen Orphans). */
export function isValidHand(concealed: readonly string[], melds: readonly MeldState[]): boolean {
  return isValidCounts(kindCounts(concealed), melds.length);
}

/**
 * J-050: the kinds that complete 13 concealed tiles and the melds into a
 * valid hand, leaving out a kind the seat already holds all four of (a wait
 * on a fifth tile is no wait, [CMP 12/16]).
 */
export function waitsFor(concealed: readonly string[], melds: readonly MeldState[]): number[] {
  const counts = kindCounts(concealed);
  const held = kindCounts([...concealed, ...melds.flatMap((meld) => meld.tiles)]);
  const out: number[] = [];
  for (let index = 0; index < 34; index++) {
    if (held[index]! >= 4) continue;
    counts[index]! += 1;
    if (isValidCounts(counts, melds.length)) out.push(index);
    counts[index]! -= 1;
  }
  return out;
}
