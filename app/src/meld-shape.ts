/**
 * How a called set is laid on a Riichi table: left to right, the tile that
 * was called lies sideways, and where it lies says whom it came from (the
 * player on your left, across, or on your right). A chi always comes from the
 * left. A called kan has four tiles, with the sideways one at the same side
 * (from across, the second tile). An added kan stacks its fourth tile on the
 * sideways tile of the pon it grew from. A concealed kan lies with its two
 * end tiles face down. One place decides the shape, so the 3D table, the
 * claims sheet, the result card and the lessons all draw the same set.
 */

import type { MeldState, Seat } from "engine";

/** Whom a set was called from, as seen by the player who called it. */
export type Side = "left" | "across" | "right";

/** One column of a laid set: a tile (null: face down), lying sideways or upright, with an added kan's tile on top of it. */
export interface MeldColumn {
  readonly key: string | null;
  readonly turned: boolean;
  /** An added kan's fourth tile, lying sideways above this one. */
  readonly over?: string;
}

const SEAT_ORDER: readonly Seat[] = ["E", "S", "W", "N"];

/** The side `from` sits on as seen from `owner`: the seat before you is on your left, the seat after you on your right. */
export function sideOf(owner: Seat, from: Seat): Side {
  const back = (SEAT_ORDER.indexOf(owner) - SEAT_ORDER.indexOf(from) + 4) % 4;
  return back === 1 ? "left" : back === 2 ? "across" : "right";
}

/** The set's facts that decide its shape; a `MeldState` has them all, a lesson's set has them too. */
export interface MeldFacts {
  readonly kind: MeldState["kind"];
  readonly tiles: readonly string[];
  readonly exposed?: boolean;
  readonly called?: string | undefined;
  readonly added?: string | undefined;
}

/** A red five is told apart from a plain one by its key's 0 (`b0`). */
const isRed = (key: string): boolean => /^[bco]0$/.test(key);

function without(keys: readonly string[], one: string): string[] {
  const at = keys.indexOf(one);
  return at < 0 ? [...keys] : [...keys.slice(0, at), ...keys.slice(at + 1)];
}

/** Where the sideways tile lies among `count` tiles for a side: 0 left, the second from the left across, the last on the right. */
function turnedAt(side: Side, count: number): number {
  return side === "left" ? 0 : side === "across" ? 1 : count - 1;
}

/**
 * The columns of a set, left to right. `side` is where the called tile came
 * from; null for a set that was not called (a concealed kan).
 */
export function meldColumns(meld: MeldFacts, side: Side | null): MeldColumn[] {
  const { kind, tiles } = meld;
  if (side === null || meld.exposed === false) {
    // Closed kan: the two outer tiles face down, the middle two face up (a red five among them shows).
    if (kind !== "kong") return tiles.map((key) => ({ key, turned: false }));
    const faces = [...tiles].sort((a, b) => Number(isRed(b)) - Number(isRed(a))).slice(0, 2);
    return [
      { key: null, turned: false },
      ...faces.map((key) => ({ key, turned: false })),
      { key: null, turned: false },
    ];
  }
  const called = meld.called !== undefined && tiles.includes(meld.called) ? meld.called : tiles[0]!;
  if (kind === "chow") {
    // Always from the left: the called tile first, sideways, then the two it joins in order.
    return [{ key: called, turned: true }, ...without(tiles, called).map((key) => ({ key, turned: false }))];
  }
  const added = kind === "kong" && meld.added !== undefined && tiles.includes(meld.added) && tiles.length === 4 ? meld.added : undefined;
  const base = added === undefined ? tiles : without(tiles, added);
  const rest = without(base, called);
  const at = turnedAt(side, base.length);
  const columns: MeldColumn[] = rest.map((key) => ({ key, turned: false }));
  columns.splice(at, 0, added === undefined ? { key: called, turned: true } : { key: called, turned: true, over: added });
  return columns;
}

/**
 * The columns of a set on the table or on a card: the side it was called from
 * comes from who threw the tile. A set with no record of it (a fixed board's)
 * reads as called from across, or from the left for a chi.
 */
export function columnsOf(meld: MeldState, owner: Seat): MeldColumn[] {
  if (!meld.exposed) return meldColumns(meld, null);
  const side: Side = meld.kind === "chow" ? "left" : meld.from === undefined ? "across" : sideOf(owner, meld.from);
  return meldColumns(meld, side);
}
