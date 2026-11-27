/**
 * Paying for all (包 bāo, rules/singapore/RULES.md S-110-S-114, S-043).
 *
 * One player becomes liable for the whole win when their high-risk discard
 * lets a visibly near hand through: they pay the other losers' shares as well
 * as their own. Modelled:
 *   - displays (S-111): two dragon sets and the third dragon; three wind sets
 *     and the fourth wind; three or four sets of one suit, or of honours, and
 *     a tile of it; three or four green sets and a green tile (when Pure Green
 *     is a hand, H-6); three or four terminal pongs and a terminal; three
 *     kongs and a fresh tile konged
 *   - the fresh-tile rules (S-113, H-7): with 5 or fewer tiles left, a fresh
 *     discard won on; with 7 or fewer, a fresh discard konged (its kong
 *     payment, and the win on its replacement inside the 5-tile zone)
 * Thirteen Wonders is exempt from the fresh-tile rules (S-112).
 */

import { playerOf, tilesLeft, type GameState, type MeldState, type Seat } from "../../kernel/game/state.ts";
import { capOf, optionsOf } from "./options.ts";
import { exposedTai, pongTai } from "./tai.ts";

const DRAGONS = ["dR", "dG", "dW"];
const WINDS = ["wE", "wS", "wW", "wN"];
const GREEN = new Set(["b2", "b3", "b4", "b6", "b8", "dG"]);
const TERMINALS = new Set(["b1", "b9", "c1", "c9", "o1", "o9"]);

/** S-113: the zones, counted in playable tiles left. */
export const FRESH_WIN_ZONE = 5;
export const FRESH_KONG_ZONE = 7;

const group = (key: string): string => (/^[bco]/.test(key) ? key[0]! : "honour");

function exposedSets(melds: readonly MeldState[]): MeldState[] {
  return melds.filter((meld) => meld.exposed);
}

/** True when taking `tile` (to win on it or to complete a set) breaks a high-risk display (S-111). */
export function completesDisplay(state: Pick<GameState, "styleOptions">, melds: readonly MeldState[], tile: string): boolean {
  const shown = exposedSets(melds);
  const triplets = shown.filter((meld) => meld.kind !== "chow").map((meld) => meld.tiles[0]!);
  const dragonSets = triplets.filter((key) => DRAGONS.includes(key));
  if (dragonSets.length === 2 && DRAGONS.includes(tile) && !dragonSets.includes(tile)) return true;
  const windSets = triplets.filter((key) => WINDS.includes(key));
  if (windSets.length === 3 && WINDS.includes(tile) && !windSets.includes(tile)) return true;
  if (shown.length >= 3) {
    const groups = new Set(shown.flatMap((meld) => meld.tiles).map(group));
    if (groups.size === 1 && groups.has(group(tile))) return true;
    if (
      optionsOf(state).pureGreen !== "none" &&
      shown.every((meld) => meld.tiles.every((key) => GREEN.has(key))) &&
      GREEN.has(tile)
    ) {
      return true;
    }
  }
  const terminalPongs = triplets.filter((key) => TERMINALS.has(key));
  if (terminalPongs.length >= 3 && TERMINALS.has(tile)) return true;
  return false;
}

/**
 * S-111, the cap - 1 and cap - 2 rows: A's exposed tai (`melds` are A's sets
 * before the tile) are exactly the cap less what a pong of `tile` is worth, so
 * taking it reaches the cap.
 */
export function reachesCapOn(state: GameState, seat: Seat, melds: readonly MeldState[], tile: string): boolean {
  const value = pongTai(state, seat, tile);
  return value > 0 && exposedTai(state, seat, melds) === capOf(state) - value;
}

/** S-114 (H-7): no copy of `tile` is visible, the copies in `except` aside. */
export function isFresh(state: GameState, tile: string, exceptMeldOf?: Seat): boolean {
  const options = optionsOf(state);
  let seen = 0;
  for (const player of state.players) {
    seen += player.discards.filter((key) => key === tile).length;
    if (options.freshTile === "unseen") {
      for (const meld of player.melds) {
        if (!meld.exposed || (player.seat === exceptMeldOf && meld.tiles[0] === tile)) continue;
        seen += meld.tiles.filter((key) => key === tile).length;
      }
    }
  }
  return seen === 0;
}

/** Who pays for all on a win on `from`'s discard, or null. */
export function liableOnDiscard(state: GameState, winner: Seat, from: Seat, tile: string, thirteenWonders: boolean): Seat | null {
  const hand = playerOf(state, winner);
  if (completesDisplay(state, hand.melds, tile)) return from;
  // The cap - 1 and cap - 2 rows: A wins with the tile as a set, not as the pair. H-4 leaves only the self-draw.
  if (
    optionsOf(state).whoPays !== "shooter" &&
    hand.hand.filter((key) => key === tile).length >= 3 &&
    reachesCapOn(state, winner, hand.melds, tile)
  ) {
    return from;
  }
  if (!thirteenWonders && tilesLeft(state) <= FRESH_WIN_ZONE && isFresh(state, tile)) return from;
  return null;
}

/** Three exposed kongs and a fresh tile konged: the discarder is liable for the fourth (S-111). */
export function liableForFourthKong(state: GameState, melds: readonly MeldState[], tile: string, konger: Seat): boolean {
  const kongs = melds.filter((meld) => meld.kind === "kong" && meld.tiles[0] !== tile).length;
  return kongs >= 3 && isFresh(state, tile, konger);
}
