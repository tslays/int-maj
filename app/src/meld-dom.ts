/**
 * A Riichi set as tile chips (the claims sheet, the result card, the lessons),
 * in the same shape the table lays it (`meld-shape.ts`): the called tile
 * turned sideways, an added kan's tile on top of it, a closed kan's ends face down.
 */

import { faceChip } from "./shared.ts";
import type { MeldColumn } from "./meld-shape.ts";

/** What a column's tiles read as for a screen reader, by the group's own label. */
export type ChipMark = (chip: HTMLElement, key: string | null) => void;

/** A chip lying sideways in a box as long as the tile is tall. */
function turnedChip(key: string | null, mark: ChipMark | undefined): HTMLElement {
  const box = document.createElement("span");
  box.className = "meld-turn";
  const chip = faceChip(key);
  mark?.(chip, key);
  box.append(chip);
  return box;
}

/** The nodes of a set's columns, left to right, for a group element to hold. */
export function columnNodes(columns: readonly MeldColumn[], mark?: ChipMark): HTMLElement[] {
  return columns.map((column) => {
    if (!column.turned) {
      const chip = faceChip(column.key);
      mark?.(chip, column.key);
      return chip;
    }
    if (column.over === undefined) return turnedChip(column.key, mark);
    // An added kan: the fourth tile lies above the sideways one.
    const stack = document.createElement("span");
    stack.className = "meld-stack";
    stack.append(turnedChip(column.over, mark), turnedChip(column.key, mark));
    return stack;
  });
}

/** How wide a set is, in tile widths (a sideways tile is a tile's height across). */
export function columnUnits(columns: readonly MeldColumn[]): number {
  return columns.reduce((sum, column) => sum + (column.turned ? 1.3636 : 1), 0);
}
