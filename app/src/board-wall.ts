/**
 * The wall on the 3D table: built once per hand where the dice put the break,
 * then shown as the engine's counts say. Methods of `Board` (see board.js),
 * which installs them on its prototype; `this` is the board.
 */

import { D, TABLE, makeTile, poseFaceDown } from "./tiles.ts";
import { breakFor, breakStyle, wallLook, wallPlan, wallSlotX, wallStacksFor } from "./layout.ts";
import { easeOutCubic, tween } from "./stage.ts";
import type { Seat } from "engine";
import type { Board, WallState } from "./board.ts";
import type { TileObject } from "./tiles.ts";
import type { WallTile } from "./layout.ts";

const SEATS: readonly Seat[] = ["E", "S", "W", "N"];
const { WALL_R } = TABLE;

export const wallMethods = {
  /**
   * Stacks of two, four walls of 18 (Western) or 19, 18, 19, 18 from the
   * dealer (Singapore, S-013: `wallStacksFor`), broken where the book's dice
   * put the break (see `breakFor`, `wallPlan`; Singapore throws three dice and
   * breaks between stacks, S-014, lifting nothing). The break stack is lifted off; its two
   * tiles are the loose tiles, which lie on the dead wall's end column, the one
   * touching the break (two more meshes, `markers`). Nothing on the wall ever moves.
   */
  buildWall(
    key: string,
    dealer: Seat = "E",
    { closed = false, style = "western" }: { closed?: boolean; style?: string } = {},
  ): void {
    const tiles = new Map<string, TileObject>();
    const at = (entry: WallTile): TileObject => tiles.get(`${entry.rel}:${entry.slot}:${entry.level}`)!;
    const walls = wallStacksFor(style, this.rel(dealer));
    for (let rel = 0; rel < 4; rel++) {
      for (let stack = 0; stack < walls[rel]!; stack++) {
        for (const level of [0, 1]) {
          const tile = poseFaceDown(makeTile(null), wallSlotX(stack, walls[rel]), D / 2 + level * D, WALL_R);
          this.frames[rel]!.add(tile);
          tiles.set(`${rel}:${stack}:${level}`, tile);
        }
      }
    }
    const how = breakStyle(style);
    const { wallSeat, count, dice: breakDice } = breakFor(key, how.dice);
    const builder = SEATS[(SEATS.indexOf(dealer) + wallSeat) % 4]!;
    const plan = wallPlan(this.rel(builder), count, walls, { lift: how.lift });
    const marker = (): TileObject => {
      const tile = poseFaceDown(makeTile(null), 0, 0, WALL_R);
      tile.visible = false;
      this.frames[plan.rel]!.add(tile);
      return tile;
    };
    const markers = { far: marker(), near: marker() };
    // The break stack is lifted off: at once, or (a `closed` wall, for the
    // opening) left standing until `breakWall` lifts it.
    const lifted = plan.lifted === null ? [] : [0, 1].map((level) => at({ ...plan.lifted!, level }));
    if (!closed) for (const tile of lifted) tile.visible = false;
    this.wall = {
      plan,
      builder,
      dice: breakDice,
      lifted: closed ? lifted : [],
      tiles: plan.tiles.map(at),
      markers,
      goneHead: 0,
      goneTail: 0,
      held: 0,
      used: 0,
      extent: [...walls],
    };
  },

  /**
   * Lift the break stack off a `closed` wall (I p. 19, rule 6), the two tiles
   * the loose tiles. `animated` false just takes it away. Resolves when it is
   * done; a wall already broken does nothing.
   */
  breakWall(animated: boolean): Promise<void>[] {
    const wall = this.wall;
    if (wall === null) return [];
    const lifted = wall.lifted;
    wall.lifted = [];
    return lifted.map((tile) => {
      const restY = tile.position.y;
      const done = () => {
        tile.visible = false;
        tile.position.y = restY;
      };
      if (!animated) return Promise.resolve(done());
      return tween(tile.position, { y: restY + 1.2 }, 220, easeOutCubic).then(done);
    });
  },

  /**
   * Show the wall as the engine's counts say (`wallLook`): `front` tiles gone
   * from the open end, `used` loose tiles consumed, `held` loose tiles lying
   * on the block. Tiles that go vanish where they stand; the loose tiles
   * (re)appear on top of their stacks. Only the draw itself moves.
   */
  setWall(front: number, used: number, held: number, animated: boolean): Promise<void>[] {
    const wall: WallState | null = this.wall;
    if (wall === null) return [];
    const look = wallLook(wall.plan, front, used, held);
    const work: Promise<void>[] = [];
    const changed =
      look.goneHead - wall.goneHead + (look.goneTail - wall.goneTail) + Math.abs(held - wall.held);
    const lift = (tile: TileObject) => {
      const restY = tile.position.y;
      work.push(
        tween(tile.position, { y: restY + 1.2 }, 180, easeOutCubic).then(() => {
          tile.visible = false;
          tile.position.y = restY;
        }),
      );
    };
    const apply = (list: readonly TileObject[], head: number, tail: number) => {
      list.forEach((tile, index) => {
        const visible = index >= head && index < list.length - tail;
        if (tile.visible === visible) return;
        if (!visible && animated && changed <= 4) lift(tile);
        else tile.visible = visible;
      });
    };
    apply(wall.tiles, look.goneHead, look.goneTail);
    // Loose tiles: new ones are set down on top; one used lifts away.
    const arrived = held - (wall.held - (used - wall.used));
    for (const which of ["far", "near"] as const) {
      const tile = wall.markers[which];
      const place = look.markers.find((marker) => marker.which === which);
      if (!place) {
        if (tile.visible) {
          if (animated && changed <= 4) lift(tile);
          else tile.visible = false;
        }
        continue;
      }
      const wasHere =
        tile.visible && tile.userData.rel === place.rel && tile.userData.slot === place.slot && tile.userData.level === place.level;
      // Past the wall's corner the end column is on the neighbouring wall.
      const frame = this.frames[place.rel]!;
      if (tile.parent !== frame) frame.add(tile);
      tile.userData.rel = place.rel;
      tile.position.set(wallSlotX(place.slot, wall.plan.stacks[place.rel]), D / 2 + place.level * D, WALL_R);
      tile.userData.slot = place.slot;
      tile.userData.level = place.level;
      const restY = tile.position.y;
      const dropIn = animated && arrived > 0 && changed <= 4;
      tile.visible = true;
      if (dropIn || (!wasHere && animated && changed <= 4)) {
        tile.position.y = restY + 0.8;
        work.push(tween(tile.position, { y: restY }, 220, easeOutCubic));
      }
    }
    Object.assign(wall, { goneHead: look.goneHead, goneTail: look.goneTail, held, used });
    // The lane for melds is whatever is free at a wall's left end: one more
    // than the highest slot with anything standing on it.
    const extent = [0, 0, 0, 0];
    const note = (rel: number, slot: number) => {
      extent[rel] = Math.max(extent[rel]!, slot + 1);
    };
    wall.plan.tiles.slice(look.goneHead, wall.plan.tiles.length - look.goneTail).forEach((entry) => note(entry.rel, entry.slot));
    for (const place of look.markers) note(place.rel, place.slot);
    wall.extent = extent;
    return work;
  },
} satisfies ThisType<Board>;
