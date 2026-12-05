/**
 * Table geometry, as plain numbers: no 3D library, so the tests can check it.
 *
 * One unit is a tile's width. Each seat's things are laid out in that seat's
 * frame, as if it sat at the bottom (+z) looking at the centre; the frame is
 * then turned about the centre (rel 1 by +90 degrees, and so on).
 *
 * The discard areas form a pinwheel around the centre console. Each seat's
 * rows are exactly as wide as the console square, so the four areas meet only
 * at the corners and never overlap. Rows one to three hold six tiles; the
 * fourth row takes every later tile and runs on to the seat's right, into the
 * corner that no other seat uses.
 *
 * Melds follow the table custom: they lie in the player's own wall lane,
 * starting in the table corner on the player's left and growing to the right
 * as the wall in front of the player is used up - never inside the walls.
 */

import type { StyleId } from "engine";
import { byStyle } from "./style-ui.ts";

/** A seat counted from the viewer: 0 near (you), 1 right, 2 far, 3 left. */
export type Rel = number;
/** A point on the table, or in a seat's frame. */
export interface Point {
  x: number;
  z: number;
}
/** A table-space rectangle. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
/** A pad or plate: its centre and size in a seat's frame. */
export interface Box extends Point {
  width: number;
  depth: number;
}

export const W = 1;
export const H = 1.36;
export const D = 0.78;
/** How far a selected hand tile rises above the rest of the row. */
export const HAND_LIFT = 0.32;

const GAP = 0.03;
const ROW = 6;
const FULL_ROWS = 3;
const DISCARD_SCALE = 1.15;
const STEP_X = (W + GAP) * DISCARD_SCALE;
const STEP_Z = (H + GAP) * DISCARD_SCALE;
const ROW_HALF = (ROW * STEP_X) / 2;

const WALL_STACKS = 18;
const WALL_R = 11.0;

export const TABLE = Object.freeze({
  WALL_STACKS,
  // At least WALL_STACKS / 2 + H / 2, so the pinwheel walls never touch.
  WALL_R,
  HAND_Z: 12.9,
  // The console is the square the discard rows stand around.
  CENTER_HALF: ROW_HALF - 0.3,
  DISCARD_Z: ROW_HALF + 0.05,
  // Discards are drawn a little larger than the wall: they carry the game.
  DISCARD_SCALE,
  TABLE_HALF: 15.0,
  ROW,
  FULL_ROWS,
});

/** Where discard `index` lies in its seat's frame (the tile's centre). */
export function discardSlot(index: number): Point {
  return discardPlace(index, null);
}

/** What a riichi tile turned sideways takes of its row beyond a plain tile's width. */
export const SIDEWAYS_EXTRA = (H - W) * DISCARD_SCALE;

/** A discard's place: the tile's centre, and whether it lies sideways (the riichi tile). */
export interface DiscardPlace extends Point {
  sideways: boolean;
}

/**
 * Where discard `index` lies, with the riichi tile at `sidewaysAt` (an index
 * among the seat's discards, null for none) turned a quarter. As on a real
 * table it keeps its row's edge towards the console and takes more room along
 * the row, so the tiles after it in that row each move on by `SIDEWAYS_EXTRA`.
 */
export function discardPlace(index: number, sidewaysAt: number | null = null): DiscardPlace {
  const row = Math.min(Math.floor(index / ROW), FULL_ROWS);
  const column = row < FULL_ROWS ? index % ROW : index - FULL_ROWS * ROW;
  let x = -ROW_HALF + STEP_X * (column + 0.5);
  let z = TABLE.DISCARD_Z + STEP_Z * (row + 0.5);
  const sameRow = sidewaysAt !== null && Math.min(Math.floor(sidewaysAt / ROW), FULL_ROWS) === row;
  const sideways = sameRow && index === sidewaysAt;
  if (sameRow && index > sidewaysAt!) x += SIDEWAYS_EXTRA;
  if (sideways) {
    x += SIDEWAYS_EXTRA / 2;
    z -= SIDEWAYS_EXTRA / 2;
  }
  return { x, z, sideways };
}

/**
 * The pad under a seat's first three discard rows (the six-wide block that
 * stands against the console). It tints the pond, so each seat's discards read
 * as that seat's; the fourth row runs on beyond it. Inset a hair so the four
 * pads, which meet at the corners, never touch. { x, z, width, depth } in the
 * seat's frame, the centre and the size.
 */
export const POND_INSET = 0.12;
export function pondPad(): Box {
  return {
    x: 0,
    z: TABLE.DISCARD_Z + (STEP_Z * FULL_ROWS) / 2,
    width: ROW * STEP_X - POND_INSET * 2,
    depth: FULL_ROWS * STEP_Z - POND_INSET * 2,
  };
}

/** The plate under the latest discard: its tile's footprint and a margin all round. */
export const LATEST_MARGIN = 0.12;
export function latestPlate(index: number, sidewaysAt: number | null = null): Box {
  const slot = discardPlace(index, sidewaysAt);
  const [across, along] = slot.sideways ? [H, W] : [W, H];
  return {
    x: slot.x,
    z: slot.z,
    width: across * DISCARD_SCALE + LATEST_MARGIN * 2,
    depth: along * DISCARD_SCALE + LATEST_MARGIN * 2,
  };
}

/** The table-space rectangle of a pad or plate `{ x, z, width, depth }` in seat `rel`'s frame. */
export function frameRect(rel: Rel, box: Box): Rect {
  const centre = toTable(rel, box.x, box.z);
  const [halfX, halfZ] = rel % 2 === 0 ? [box.width / 2, box.depth / 2] : [box.depth / 2, box.width / 2];
  return { minX: centre.x - halfX, maxX: centre.x + halfX, minZ: centre.z - halfZ, maxZ: centre.z + halfZ };
}

/** A seat-frame point turned into table coordinates for seat `rel`. */
export function toTable(rel: Rel, x: number, z: number): Point {
  const angle = (rel * Math.PI) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}

/** The table-space rectangle a discard covers: { minX, maxX, minZ, maxZ }. */
export function discardRect(rel: Rel, index: number, sidewaysAt: number | null = null): Rect {
  const slot = discardPlace(index, sidewaysAt);
  const centre = toTable(rel, slot.x, slot.z);
  const across = ((slot.sideways ? H : W) * DISCARD_SCALE) / 2;
  const along = ((slot.sideways ? W : H) * DISCARD_SCALE) / 2;
  // A quarter turn swaps the tile's width and height on the table.
  const [halfX, halfZ] = rel % 2 === 0 ? [across, along] : [along, across];
  return { minX: centre.x - halfX, maxX: centre.x + halfX, minZ: centre.z - halfZ, maxZ: centre.z + halfZ };
}

/** The inner edge of the walls: discards must stay inside this square. */
export const WALL_INNER = WALL_R - H / 2;

/**
 * The round layers, for phones only. Each tile the other players throw this
 * round gets its face laid flat on top of it - the same place, angle and
 * orientation as the tile - `SCALE` times the tile's size, until you throw
 * and the next round starts. A layer floats `LIFT` (in the tile's own units)
 * above the tile's face, plus `STEP` for each layer before it in the round,
 * so it lies over its neighbours and a later layer over an earlier one. A
 * screen whose short side is at most `MAX_SHORT_SIDE` CSS pixels is a phone:
 * every iPhone held sideways is at most 440 high, the smallest iPad 744.
 */
export const ROUND_LAYER = Object.freeze({ SCALE: 2, LIFT: 0.06, STEP: 0.03, MAX_SHORT_SIDE: 500 });

/** Whether a screen of this size (CSS pixels) is small enough for the round layers. */
export function roundLayersWanted(width: number, height: number): boolean {
  return Math.min(width, height) <= ROUND_LAYER.MAX_SHORT_SIDE;
}

/**
 * Where a layer's group sits in its tile's frame, `scale` times the face's
 * size and the `order`-th of the round (0 first): the face, which the group
 * holds at z = D / 2, then lies `LIFT + order * STEP` above the tile's face.
 */
export function roundLayerZ(scale: number, order: number): number {
  return D / 2 + ROUND_LAYER.LIFT + order * ROUND_LAYER.STEP - (scale * D) / 2;
}

/**
 * How far from the table's centre the ponds reach, given each seat's number
 * of discards: the half-side of the square the zoomed, top-down view frames.
 * Never less than the three full rows, so the view does not jump about early
 * in a hand; a long fourth row pushes it out towards the walls.
 */
export function pondExtent(counts: readonly number[]): number {
  let extent = TABLE.DISCARD_Z + STEP_Z * FULL_ROWS;
  counts.forEach((count, rel) => {
    for (let index = FULL_ROWS * ROW; index < count; index++) {
      const rect = discardRect(rel, index);
      extent = Math.max(extent, -rect.minX, rect.maxX, -rect.minZ, rect.maxZ);
    }
  });
  return extent;
}

/** How far to the right of its place a newly drawn hand tile starts, to slide in from. */
export const DRAWN_SLIDE = 1.4;

/**
 * Where a hand tile that has just appeared starts: a drawn tile slides in from
 * the right and drops from above, but when nothing is animated (a game just
 * dealt, a hand resumed, an undo) it goes straight to its own place, never to
 * the slide's start, which lies past the screen's edge.
 */
export function handTileStart(x: number, drawn: boolean, animated: boolean): { x: number; y: number } {
  return { x: animated && drawn ? x + DRAWN_SLIDE : x, y: animated ? 0.9 : 0 };
}

/**
 * Where wall stack `slot` lies in its seat's frame: slot 0 is the seat's
 * right end. A wall of `stacks` stacks is centred on the seat as an 18-stack
 * one is, so a longer wall reaches half a tile further at each end.
 */
export function wallSlotX(slot: number, stacks: number = WALL_STACKS): number {
  return (stacks / 2 - 0.5 - slot) * W - H / 2 + W / 2;
}

/** Stacks in each wall, by `Rel` (0 near, 1 right, 2 far, 3 left). */
export type WallStacks = readonly [number, number, number, number];

/** Four walls of 18 stacks: 144 tiles (Western, I p. 18). */
export const EVEN_WALLS: WallStacks = [WALL_STACKS, WALL_STACKS, WALL_STACKS, WALL_STACKS];

/**
 * The walls a style builds, by `Rel`, with the dealer at `dealerRel`. Western:
 * four of 18. Singapore: the dealer and the player opposite build 19 stacks,
 * the other two 18 (S-013), so 148 tiles.
 */
export function wallStacksFor(style: string, dealerRel: Rel): WallStacks {
  return byStyle(WALLS, style)(dealerRel);
}

/** Each style's walls, by the dealer's position (`wallStacksFor`). */
const WALLS: Readonly<Record<StyleId, (dealerRel: Rel) => WallStacks>> = {
  western: () => EVEN_WALLS,
  singapore: (dealerRel) => {
    const long = (rel: number) => (rel === dealerRel || rel === (dealerRel + 2) % 4 ? 19 : 18);
    return [long(0), long(1), long(2), long(3)];
  },
  // 136 tiles: four walls of 17 stacks (J-001).
  riichi: () => [17, 17, 17, 17],
};

/** Tiles in a set of walls (two to a stack). */
export function wallTileCount(stacks: WallStacks): number {
  return stacks.reduce((sum, count) => sum + count * 2, 0);
}

/** A seat's melds start in the table corner on its left, in its wall's lane. */
export const MELD_LANE_X0 = -(TABLE.TABLE_HALF - 0.35);
// Set aside tiles sit towards the rail, as they do on a real table.
export const LANE_OUT = 0.6;
const NEAR_CORNER_INSET = 2.8;
const LANE_FAR = TABLE.TABLE_HALF - 0.2;
const LANE_END = TABLE.TABLE_HALF - 1.6;

// Your own lane may take more rows. Their space comes from two places:
//
//  1. Above the camera line (the hand strip's top edge, which is where a
//     full-size single row ends): rows stack up towards the pond. A second
//     row's far edge stays clear of your own fourth discard row. A third
//     reaches further, because that discard row runs to your right and never
//     comes near the lane's left end: what limits it is the left-hand seat's
//     wall (its far end is `wallSlotX(0) + W / 2`) and that seat's pond, whose
//     fourth row begins at x = -OWN_LANE_FAR: so a row that high stops short
//     of that line and clears the wall by a margin.
//
//  2. Below the camera line: the felt between the lane and the rail, which
//     the hand strip covers only as far as the hand reaches. Every claim takes
//     three tiles from the hand (`handTiles`), so after one, two, three and
//     four claims the hand has 11, 8, 5 and 2 tiles on your turn, and its left
//     end leaves more of that felt free on the left. The screen decides how far
//     (a portrait phone's hand reaches about half as far as a landscape
//     phone's), so the app measures it and passes it as `handLeft`: a row
//     lying below the camera line must end before it.
const OWN_LANE_NEAR = WALL_R + LANE_OUT + (H * 0.9) / 2;
export { OWN_LANE_NEAR };
const OWN_LANE_FAR = TABLE.DISCARD_Z + STEP_Z * (FULL_ROWS + 1) + 0.06;
// The left-hand seat's wall end, for a wall of `stacks` (19 in Singapore's long walls).
const thirdRowFar = (stacks: number) => wallSlotX(0, stacks) + W / 2 + 0.3;
const THIRD_ROW_TOP_END = -OWN_LANE_FAR;
const LANE_LOW = TABLE.TABLE_HALF - 0.6; // the lowest a row's near edge may lie
const HAND_MARGIN = 0.5; // a row below the camera line keeps this far from the hand's end
/** The largest scale at which an added kan's pair of sideways tiles, against the rail, stays clear of the seat's own standing hand. */
const PAIR_SCALE_MAX = (TABLE.TABLE_HALF - 0.2 - (TABLE.HAND_Z + D / 2) - 0.05) / (2 * W);
const WALL_FRONT = WALL_R + H / 2 + 0.1; // rows below this are no longer beside the wall
const ROW_GAP = 0.1;
const MAX_LANE_ROWS = 3;
// How much larger the tiles must get before another row is worth starting.
const EXTRA_ROW_GAIN = 0.1;

/** Tiles in your hand on your turn after `claims` melds: 14, and three fewer for each claim. */
export function handTiles(claims: number): number {
  return 14 - 3 * claims;
}

/** The gap between hand tiles, and the wider one before the tile just drawn (board-hand.js lays the hand out with them). */
export const HAND_GAP = 0.04;
export const HAND_DRAWN_GAP = 0.45;

/** The width of the hand row for `tiles` tiles, with the room the drawn tile takes. */
export function handWidth(tiles: number): number {
  return tiles * (W + HAND_GAP) - HAND_GAP + HAND_DRAWN_GAP + W;
}

/**
 * Lay a seat's exposed groups along its wall's lane. With `bonusFirst` the
 * first group is its flowers and seasons: hard left in the table corner, with
 * a wider space before the melds. The melds follow in the order made, each
 * new one to the right of the last. The wall never slides: stacks only vanish
 * where they stand, so `wallExtent` is one more than the highest slot still
 * standing, and the lane grows as the wall's left end is used up.
 * Everything lies in one row, flowers and melds together; when the lane is
 * short the tiles shrink to fit. Your own lane (rel 0) is the exception: while
 * the wall leaves it short, a group that no longer fits goes to a second row
 * beneath, and then a third, whenever each keeps the tiles at least
 * `EXTRA_ROW_GAIN` larger than fewer rows would. Those rows may also hang
 * below the camera line, onto the felt the hand leaves free: `handLeft` is the
 * table x where the left end of your hand meets that line (none given means the
 * hand is taken to cover all of it). A group is never split across rows.
 * Returns the scale and each tile's centre.
 *
 * A kong (its group index listed in `kongs`) is a pung with the fourth tile
 * lying on top of the middle one: it takes the room of three tiles, and that
 * tile comes back with `level: 1`.
 */
/** One laid-out meld tile: its group, its place in the group, its level (1: a kong's top tile) and its centre. */
export interface MeldTile extends Point {
  group: number;
  index: number;
  level: number;
  /** Lying sideways (a Riichi called tile): it takes `H` of the row's length and `W` of its depth. */
  turned: boolean;
}

/**
 * The columns of a Riichi set laid by its shape (`meld-shape.ts`): each is a
 * tile, sideways or upright, and an added kan's column also has the fourth
 * tile stacked beside the sideways one (it follows that column's tile in the group).
 */
export interface MeldShape {
  readonly turned: boolean;
  readonly over: boolean;
}

export interface MeldOptions {
  bonusFirst?: boolean;
  rel?: Rel;
  kongs?: readonly number[];
  /** Groups laid by their shape (Riichi), by group index: a group with no entry is a plain row of tiles. */
  shapes?: readonly (readonly MeldShape[] | undefined)[];
  handLeft?: number;
  /** Stacks in each wall, by `Rel` (`wallStacksFor`); four of 18 when absent. */
  walls?: WallStacks;
}

export function meldLayout(
  groupSizes: readonly number[],
  wallExtent: number,
  handCount: number,
  { bonusFirst = false, rel = 0, kongs = [], shapes = [], handLeft = -Infinity, walls = EVEN_WALLS }: MeldOptions = {},
): { scale: number; tiles: MeldTile[] } {
  // The seat on your right starts in the corner beside your own hand, which
  // your hand strip covers, so its lane begins a little further along.
  const laneStart = rel === 1 ? MELD_LANE_X0 + NEAR_CORNER_INSET : MELD_LANE_X0;
  // Your own lane lies by your wall and ends where the wall begins. The other
  // three lie against the rail, outside their walls, so they run the rail's
  // length, up to the corner where the next seat's lane begins.
  const own = walls[0];
  const rowZero = rel !== 0 ? LANE_END : wallExtent > 0 ? wallSlotX(wallExtent - 1, own) - W / 2 - 0.25 : wallSlotX(0, own) + W / 2;
  const THIRD_ROW_FAR = thirdRowFar(walls[3]);
  // `drop` is how many rows lie below the camera line: 0 stacks them up from it.
  const place = (scale: number, rows: number, drop: number): { scale: number; tiles: MeldTile[] } | null => {
    const tileStep = (W + GAP) * scale;
    const groupGap = 0.3 * scale;
    // An added kan's stacked pair is deeper than a tile is long: every row gives it room towards the table's middle.
    const pairs = shapes.some((shape) => shape?.some((column) => column.over));
    const reach = pairs ? (2 * W - H) * scale : 0;
    // Against the rail the pair reaches in as far as the seat's standing hand: the tiles are as large as keeps it clear.
    if (pairs && rel !== 0 && scale > PAIR_SCALE_MAX) return null;
    const pitch = H * scale + ROW_GAP + reach;
    // Your own lane stays by the wall, above your hand strip; the others lie against the rail.
    const singleZ = rel === 0 ? WALL_R + LANE_OUT : LANE_FAR - (H * scale) / 2;
    // The first row lies furthest from the camera, the last `drop` rows below the line.
    const lastZ = OWN_LANE_NEAR - (H * scale) / 2 + drop * pitch;
    const rowZs = rows === 1 ? [singleZ] : Array.from({ length: rows }, (_, row) => lastZ - (rows - 1 - row) * pitch);
    // Where each row must end: by the wall beside it, short of the left seat's
    // pond when it reaches up that far, and short of the hand when it lies below the line.
    const rowEnds = rowZs.map((z) => {
      if (rows === 1) return rowZero;
      const top = z - (H * scale) / 2 - reach;
      const bottom = z + (H * scale) / 2;
      let end = top < WALL_FRONT ? rowZero : Infinity;
      // Only a third row reaches up past your own fourth discard row; two rows never do.
      if (top < OWN_LANE_FAR - 1e-9) end = rows < 3 || top < THIRD_ROW_FAR - 1e-9 ? -Infinity : Math.min(end, THIRD_ROW_TOP_END);
      if (bottom > OWN_LANE_NEAR + 1e-9) end = bottom > LANE_LOW + 1e-9 ? -Infinity : Math.min(end, handLeft - HAND_MARGIN);
      return end;
    });
    const tiles: MeldTile[] = [];
    let row = 0;
    let x = laneStart;
    let fits = true;
    groupSizes.forEach((size, group) => {
      const shape = shapes[group];
      const stacked = shape === undefined && kongs.includes(group) && size === 4;
      const footprint = stacked ? 3 : size;
      const length = shape === undefined ? footprint * tileStep - GAP * scale : shape.reduce((sum, column) => sum + (column.turned ? H : W) * scale + GAP * scale, -GAP * scale);
      let end = x + length;
      if (end > rowEnds[row]! && x > laneStart && row + 1 < rows) {
        // This group would not fit on the row: it starts the next one.
        row += 1;
        x = laneStart;
        end = x + length;
      }
      if (end > rowEnds[row]!) fits = false;
      const rowZ = rowZs[row]!;
      if (shape !== undefined) {
        // Left to right; sideways tiles keep the row's near edge, as on a real table, and an added kan's fourth tile lies beside its sideways tile, further in.
        let cursor = x;
        let index = 0;
        for (const column of shape) {
          const across = (column.turned ? H : W) * scale;
          const z = column.turned ? rowZ + ((H - W) * scale) / 2 : rowZ;
          tiles.push({ group, index: index++, level: 0, x: cursor + across / 2, z, turned: column.turned });
          if (column.over) tiles.push({ group, index: index++, level: 0, x: cursor + across / 2, z: z - W * scale, turned: true });
          cursor += across + GAP * scale;
        }
      } else {
        for (let index = 0; index < size; index++) {
          const level = stacked && index === 3 ? 1 : 0;
          const column = level === 1 ? 1 : index;
          tiles.push({ group, index, level, x: x + column * tileStep + (W * scale) / 2, z: rowZ, turned: false });
        }
      }
      x = end + (bonusFirst && group === 0 ? 3 * groupGap : groupGap);
    });
    // A layout uses every row it claims: one with an empty row is a layout with fewer rows.
    return fits && row + 1 === rows ? { scale, tiles } : null;
  };
  const largest = (rows: number, drop: number) => {
    for (let scale = 0.9; scale >= 0.1; scale -= 0.02) {
      const laid = place(scale, rows, drop);
      if (laid !== null) return laid;
    }
    return null;
  };
  let laid = largest(1, 0);
  // Another row, or a row lower down, only starts when it clearly helps: one
  // that merely squeezes a few per cent more would shift the whole lane for nothing.
  if (rel === 0) {
    for (let rows = 2; rows <= MAX_LANE_ROWS; rows++) {
      for (let drop = 0; drop <= rows; drop++) {
        const more = largest(rows, drop);
        if (more !== null && (laid === null || more.scale >= laid.scale + EXTRA_ROW_GAIN)) laid = more;
      }
    }
  }
  if (laid === null) throw new Error(`meld lane cannot hold groups of ${groupSizes.join(", ")}`);
  return laid;
}

/** Table-space rectangles of a seat's meld tiles. */
export function meldRects(
  rel: Rel,
  groupSizes: readonly number[],
  wallExtent: number,
  handCount: number,
  options: Omit<MeldOptions, "rel"> = {},
): Rect[] {
  const { scale, tiles } = meldLayout(groupSizes, wallExtent, handCount, { ...options, rel });
  return tiles.map((tile) => (tile.turned ? tileRect(rel, tile.x, tile.z, H * scale, W * scale) : tileRect(rel, tile.x, tile.z, W * scale, H * scale)));
}

/** How far past the rail a tap still counts for a seat's claims. */
const CLAIMS_REACH = TABLE.TABLE_HALF + 1.5;
/** A tap this near a laid-out tile's centre asks for that tile's seat. */
export const CLAIMS_NEAR = 1.6;
/**
 * Your own second meld row reaches a little inside the walls' square, where
 * taps belong to the pond zoom: a tap this near one of its tiles' centres
 * still asks for the claims.
 */
const CLAIMS_INSIDE = 0.6;

/**
 * Whose claims a tap on the felt at table point (x, z) asks for, as a `rel`,
 * or null. `tiles` are the centres of every seat's laid-out tiles
 * ({ rel, x, z }, table space): a tap near one asks for its seat, as the
 * lanes run on into the corners. Anywhere else from the walls out to the
 * rail, the side of the table decides (unless `nearOnly`). The ponds inside
 * the walls are the pond zoom's.
 */
export function claimsSeatAt(
  x: number,
  z: number,
  tiles: readonly (Point & { rel: Rel })[] = [],
  { nearOnly = false }: { nearOnly?: boolean } = {},
): Rel | null {
  if (Math.max(Math.abs(x), Math.abs(z)) > CLAIMS_REACH) return null;
  const inside = Math.abs(x) < WALL_INNER && Math.abs(z) < WALL_INNER;
  if (inside && !tiles.some((tile) => Math.hypot(tile.x - x, tile.z - z) < CLAIMS_INSIDE)) return null;
  let nearest: Rel | null = null;
  let best = inside ? CLAIMS_INSIDE : CLAIMS_NEAR;
  for (const tile of tiles) {
    const distance = Math.hypot(tile.x - x, tile.z - z);
    if (distance < best) {
      best = distance;
      nearest = tile.rel;
    }
  }
  if (nearest !== null || nearOnly || inside) return nearest;
  if (Math.abs(z) >= Math.abs(x)) return z > 0 ? 0 : 2;
  return x > 0 ? 1 : 3;
}

/** Table-space rectangles of the wall stacks still standing, `slots` in the seat's frame. */
export function wallRects(rel: Rel, slots: readonly number[], stacks: number = WALL_STACKS): Rect[] {
  return slots.map((slot) => tileRect(rel, wallSlotX(slot, stacks), WALL_R, W, H));
}

/** Table-space rectangles of a seat's standing hand. */
export function handRects(rel: Rel, handCount: number): Rect[] {
  const start = -((handCount - 1) / 2) * (W + GAP);
  return Array.from({ length: handCount }, (_, index) => tileRect(rel, start + index * (W + GAP), TABLE.HAND_Z, W, D));
}

/** A tile of `width` across and `depth` along the seat's view, turned onto the table. */
function tileRect(rel: Rel, x: number, z: number, width: number, depth: number): Rect {
  const centre = toTable(rel, x, z);
  const [halfX, halfZ] = rel % 2 === 0 ? [width / 2, depth / 2] : [depth / 2, width / 2];
  return { minX: centre.x - halfX, maxX: centre.x + halfX, minZ: centre.z - halfZ, maxZ: centre.z + halfZ };
}

/* ------------------------------------------------------- wall draw order */

/** The stacks in one wall (two tiles high each). */
export const WALL_TILE_COUNT = 4 * TABLE.WALL_STACKS * 2;

/**
 * The break (I p. 18): two dice are thrown, the wall to break is counted
 * anticlockwise from East's own wall as 1 (the printed table: 5 or 9 East,
 * 2/6/10 South, 3/7/11 West, 4/8/12 North), and its builder counts the same
 * number of stacks from the right-hand end of that wall. The engine does not
 * throw these dice, so the app throws them from the hand's own key: any two
 * dice, always the same for the same hand.
 *
 * Returns `dice` (the two thrown, which the opening shows), `total` (2..12),
 * `wallSeat` (0 East, 1 South, 2 West, 3 North, the wall's builder counted
 * from the dealer) and `count` (stacks right of the
 * break).
 */
export function breakFor(key: unknown, count = 2): { dice: number[]; total: number; wallSeat: number; count: number } {
  let h = 2166136261;
  for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const die = (n: number) => 1 + (Math.imul(h ^ (n * 40503), 2654435761) >>> 16) % 6;
  // Singapore throws three (S-014); the first two are the same as a Western throw for the same key.
  const dice = Array.from({ length: count }, (_, index) => die(index + 1));
  const total = dice.reduce((sum, value) => sum + value, 0);
  return { dice, total, wallSeat: (total - 1) % 4, count: total };
}

/** How a style breaks its wall: Western lifts the break stack off (two dice); Singapore breaks between stacks (three dice, S-014). */
export function breakStyle(style: string): { dice: number; lift: boolean } {
  return { ...byStyle(BREAKS, style) };
}

const BREAKS: Readonly<Record<StyleId, { readonly dice: number; readonly lift: boolean }>> = {
  western: { dice: 2, lift: true },
  singapore: { dice: 3, lift: false },
  // Two dice break the wall between stacks; the 14 tiles of the dead wall run on from the break (J-013, J-014).
  riichi: { dice: 2, lift: false },
};

/**
 * How the wall lies once broken (I p. 18-19, rules 6-8; p. 62), as plain
 * data. `builderRel` is the broken wall's position seen from the viewer
 * (0 near, 1 right, 2 far, 3 left); `count` the dice total, which is the
 * number of the stack lifted, counted from the wall's right-hand end (slot 0).
 *
 * The wall is a closed ring of 72 stacks. `tiles` is that ring with the
 * break stack lifted out, read from the open end: the stack just left of the
 * break first (its top tile, then the one beneath, p. 19), then on to the
 * left, round the corner into the wall at the builder's left, and so on right round to the stack just right of the break,
 * the last of the list. Both ends of the list are used and nothing moves:
 *
 * - ordinary draws leave the HEAD of the list (the open end, on the opening's
 *   left, p. 19);
 * - replacements leave the TAIL: the dead wall's column that touches the
 *   break, then the next away from it, along the wall, round the corner and
 *   on (the owner's reading of where p. 62 takes the replacement pair from,
 *   issue #60).
 *
 * `lifted` is the break stack ("10" in the book's detail), taken off the wall.
 * Entries are { rel, slot, level }; level 1 is a stack's top tile.
 *
 * Singapore (`lift` false, S-014) breaks between two stacks instead: `count`
 * stacks lie right of the break (the dead-wall end) and the rest to its left;
 * no stack is lifted (`lifted` null), draws start just left of the break and
 * replacements just right of it. The loose pair still lies on the dead wall's
 * end column, four high, as a Singapore table marks the end of the dead wall
 * (a courtesy, not a rule: #370, the S-014 note).
 */
/** A wall stack: its seat and its slot from that wall's right-hand end. */
export interface WallStack {
  rel: Rel;
  slot: number;
}
/** One tile of the wall: level 1 is a stack's top tile. */
export interface WallTile extends WallStack {
  level: number;
}
export interface WallPlan {
  count: number;
  /** Stacks in each wall, by `Rel`. */
  stacks: WallStacks;
  rel: Rel;
  /** The stack lifted off at the break; null where the wall breaks between stacks. */
  lifted: WallStack | null;
  tiles: WallTile[];
}

export function wallPlan(builderRel: Rel, count: number, walls: WallStacks = EVEN_WALLS, { lift = true }: { lift?: boolean } = {}): WallPlan {
  if (!lift) {
    const at = Math.max(1, Math.min(count, walls[builderRel]!));
    const ring = wallRing(builderRel, walls);
    return { count: at, stacks: walls, rel: builderRel, lifted: null, tiles: stackTiles([...ring.slice(at), ...ring.slice(0, at)]) };
  }
  const at = Math.max(2, Math.min(count, walls[builderRel]!));
  const ring: WallStack[] = [];
  for (let step = 0; step < 4; step++) {
    // The wall to a builder's left is the one before it in play order.
    const rel = (builderRel + 3 * step) % 4;
    for (let slot = 0; slot < walls[rel]!; slot++) ring.push({ rel, slot });
  }
  const stacks = [...ring.slice(at), ...ring.slice(0, at - 1)];
  return {
    count: at,
    stacks: walls,
    rel: builderRel,
    lifted: ring[at - 1]!,
    tiles: stackTiles(stacks),
  };
}

/** Every stack of the four walls, from the builder's right-hand end round to its left (play order). */
function wallRing(builderRel: Rel, walls: WallStacks): WallStack[] {
  const ring: WallStack[] = [];
  for (let step = 0; step < 4; step++) {
    const rel = (builderRel + 3 * step) % 4;
    for (let slot = 0; slot < walls[rel]!; slot++) ring.push({ rel, slot });
  }
  return ring;
}

/** The stacks' tiles in draw order: each stack's top tile, then the one beneath (p. 19). */
function stackTiles(stacks: readonly WallStack[]): WallTile[] {
  return stacks.flatMap(({ rel, slot }): WallTile[] => [
    { rel, slot, level: 1 },
    { rel, slot, level: 0 },
  ]);
}

/**
 * What the wall shows at one moment, from the engine's counts: `front` tiles
 * drawn from the open end, `used` loose tiles consumed by replacements, and
 * `held` loose tiles currently lying on top of the dead wall (two, as the book
 * has it: each used pair is made good again, p. 62).
 *
 * Ordinary draws take the head of `plan.tiles`; replacements, and the pair
 * that refills the loose tiles for each two used, come off its tail, the top
 * of each stack before the one beneath (`wallStanding`), so no tile is ever
 * left in the air. The two meet in the end, so every tile is used. Nothing
 * else moves.
 *
 * The marker (owner's rulings on presentation, issues #56 and #60; the book's
 * detail diagram, I p. 19, shows the 2nd and 7th stacks instead, with the same
 * tiles, count and order): both loose tiles lie on the dead wall's end column,
 * the one touching the break. With `used` replacements it is `floor(used / 2)`
 * columns away from the break (round the corner onto the next wall when the
 * break is near it) and carries 2 - (used mod 2) loose tiles: 4 high, then 3
 * high, then the plain two-tile column is lifted onto its neighbour, which is
 * 4 high, and so on. Only that one column is ever 3 or 4 high.
 *
 * Singapore (no stack lifted) does the same, the way its tables mark the end
 * of the dead wall (#370): the loose pair is the stack touching the break,
 * lifted onto its neighbour, so that column is `floor(used / 2) + 1` away.
 *
 * Returns { goneHead, goneTail, markers: [{ which, rel, slot, level }] }:
 * tiles gone from the head and from the tail of `plan.tiles`.
 */
/**
 * Which of `plan.tiles` still stand, by index, with `goneHead` tiles gone from
 * the head and `goneTail` from the tail. The head goes in list order (each
 * stack's top tile, then the one beneath); the tail goes stack by stack from
 * the other end, again top tile first, past any tile the head already took.
 * So a stack with one tile left always keeps its bottom tile: nothing floats.
 */
export function wallStanding(plan: WallPlan, goneHead: number, goneTail: number): boolean[] {
  const total = plan.tiles.length;
  const standing = plan.tiles.map((_, index) => index >= goneHead);
  let left = Math.max(0, Math.min(goneTail, total - goneHead));
  // plan.tiles pairs each stack as [top, bottom]: walk the pairs from the end, top first.
  for (let start = total - 2; start >= 0 && left > 0; start -= 2) {
    for (const index of [start, start + 1]) {
      if (left > 0 && standing[index]) {
        standing[index] = false;
        left--;
      }
    }
  }
  return standing;
}

export interface WallMarker extends WallTile {
  which: "far" | "near";
}

export function wallLook(
  plan: WallPlan,
  front: number,
  used: number,
  held: number,
): { goneHead: number; goneTail: number; markers: WallMarker[] } {
  const total = plan.tiles.length;
  // Broken between stacks (Singapore) or not, the loose pair lies on the end
  // column: there it marks the end of the dead wall, a table courtesy (#370).
  const goneHead = Math.max(0, Math.min(front, total));
  // Western's loose pair is the lifted break stack; Singapore's comes off the
  // tail itself, so its two tiles are gone from the tail too.
  const goneTail = Math.max(0, Math.min(used + held - (plan.lifted === null ? 0 : 2), total - goneHead));
  const up = wallStanding(plan, goneHead, goneTail);
  const standing = plan.tiles.filter((_, index) => up[index]);
  // The end column: the stack of the last tile still standing at the tail;
  // with nothing left, where the last column was, so the loose tiles still lie.
  const end = standing.at(-1) ?? plan.tiles.at(-1)!;
  const base = standing.filter((tile) => tile.rel === end.rel && tile.slot === end.slot).length;
  const wanted: ("far" | "near")[] = [];
  if (held >= 2) wanted.push("far");
  if (held >= 1) wanted.push("near");
  const markers = wanted.map((which, index) => ({ which, rel: end.rel, slot: end.slot, level: base + index }));
  return { goneHead, goneTail, markers };
}

/**
 * The wall's reserve (#370): the last `reserve` tiles still to come, which a
 * style never draws (Singapore keeps 15, S-017). The open end reaches the
 * loose tiles last (they lie on the end column), so the reserve is every
 * loose tile (`held`) and then the last standing tiles of `plan.tiles`.
 * `tiles` are their indices in `plan.tiles`; `loose` how many of the loose
 * tiles are in it.
 *
 * `shifted` is what a gap sets apart: the stacks holding a reserved tile on
 * the wall where the reserve begins (`gapRel`), which slide towards the
 * open space the deal left beyond the break, so the gap opens on the side of
 * the tiles still to be drawn. A stack still holding a tile to be drawn stays
 * put, and stacks round the corner too: the corner already parts them.
 */
export function wallReserve(
  plan: WallPlan,
  up: readonly boolean[],
  held: number,
  reserve: number,
): { tiles: Set<number>; loose: number; gapRel: Rel | null; shifted: Set<string> } {
  const tiles = new Set<number>();
  const loose = Math.max(0, Math.min(held, reserve));
  let left = reserve - loose;
  for (let index = plan.tiles.length - 1; index >= 0 && left > 0; index--) {
    if (!up[index]) continue;
    tiles.add(index);
    left--;
  }
  const first = tiles.size > 0 ? plan.tiles[Math.min(...tiles)]! : null;
  const shifted = new Set<string>();
  if (first !== null) {
    for (const index of tiles) {
      const tile = plan.tiles[index]!;
      if (tile.rel === first.rel) shifted.add(`${tile.rel}:${tile.slot}`);
    }
    // A stack whose top tile is still to be drawn stays with the live wall;
    // with no live tile on this wall at all, the corner parts them and nothing moves.
    let live = false;
    plan.tiles.forEach((tile, index) => {
      if (!up[index] || tiles.has(index) || tile.rel !== first.rel) return;
      live = true;
      shifted.delete(`${tile.rel}:${tile.slot}`);
    });
    if (!live) shifted.clear();
  }
  return { tiles, loose, gapRel: first?.rel ?? null, shifted };
}

/** How far a gap sets the reserve apart along its wall, towards higher slots. */
export const RESERVE_GAP = 0.3 * W;

/**
 * Riichi's dead wall (J-014): the last 14 tiles of the wall, seven stacks
 * running from the break. Counting stacks from the end (the one touching the
 * break), the first two hold the four replacement tiles for quads, the third
 * shows the first dora indicator face up on top of its ura indicator, and
 * the next four hold the kan dora, each the same way. Within a stack the top
 * tile comes first: `wallStanding` takes the tail's tiles in that order, and
 * the engine hands out replacements and indicators in the same one
 * (`indicatorIndex` in the Riichi style: engine tile `e` of a wall of
 * `total` tiles is `deadWallTile(plan, e)` of the plan).
 */
export const DEAD_WALL_STACKS = 7;

/** The index in `plan.tiles` of the engine's tile `engine` (one of the dead wall's last 14); the top of a stack first, then its bottom. */
export function deadWallTile(plan: WallPlan, engine: number): number {
  const total = plan.tiles.length;
  const back = total - 1 - engine;
  return total - 2 - 2 * Math.floor(back / 2) + (back % 2);
}

/** The tiles of Riichi's dead wall in `plan.tiles` (`deadWallTile`), by job. */
export function deadWall(plan: WallPlan): { rinshan: number[]; indicators: number[]; ura: number[]; first: number } {
  const total = plan.tiles.length;
  const top = (stack: number) => total - 2 - 2 * stack;
  return {
    // Replacements: the end stack's top and bottom, then the next stack's.
    rinshan: [top(0), top(0) + 1, top(1), top(1) + 1],
    // Dora indicators on the third to seventh stack, each over its ura indicator.
    indicators: [2, 3, 4, 5, 6].map(top),
    ura: [2, 3, 4, 5, 6].map((stack) => top(stack) + 1),
    first: top(0),
  };
}

/**
 * Where the first replacement tile is set down once the break is open (the
 * traditional staircase): on the ground in the place of the first stack of
 * the live wall, beside the dead wall's end stack, which is left one tile
 * high. It waits on its stack until that first live stack has been dealt
 * (`up` says which tiles of `plan.tiles` still stand); null while it waits,
 * and once it has been used.
 */
export function riichiDrop(plan: WallPlan, up: readonly boolean[]): WallStack | null {
  const first = deadWall(plan).first;
  if (!up[first] || up[0] || up[1]) return null;
  const head = plan.tiles[0]!;
  return { rel: head.rel, slot: head.slot };
}

/**
 * The slot in each seat's edge of the console where a Riichi seat's 1,000
 * stick lies once it has declared (the console is painted with the four
 * slots at a Riichi table, `stage.ts`; each is empty until its seat is in
 * riichi). In the seat's frame: `z` is the slot's centre towards the seat, the
 * slot runs along x and is `length` by `width`; the stick lies in it, on the
 * console's top, `top` above the felt. Between the score and the console's
 * rim, clear of the discard rows beyond it.
 */
export const CONSOLE_TOP = 0.24;
export const STICK_SLOT = Object.freeze({ z: 2.78, length: 3.0, width: 0.46 });
export const RIICHI_STICK = Object.freeze({ length: 2.62, width: 0.36, thick: 0.18 });
