/**
 * The wall on the 3D table: built once per hand where the dice put the break,
 * then shown as the engine's counts say. Methods of `Board` (see board.js),
 * which installs them on its prototype; `this` is the board.
 */

import { D, TABLE, W, dimTile, makeTile, poseFaceDown, showFace } from "./tiles.ts";
import { RESERVE_GAP, breakFor, breakStyle, deadWall, riichiDrop, wallLook, wallPlan, wallReserve, wallSlotX, wallStacksFor, wallStanding } from "./layout.ts";
import { wallReserve as reservePref } from "./wall-reserve.ts";
import * as THREE from "three";
import { animate, easeInOutCubic, easeOutCubic, screenPoint, tween } from "./stage.ts";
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
   * touching the break (two more meshes, `markers`). In Singapore the stack
   * touching the break is the loose pair, set on its neighbour four high to
   * mark the end of the dead wall (#370). Nothing else on the wall moves.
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
      front: 0,
      reserve: 0,
      extent: [...walls],
      style,
      drop: "stack",
      turned: 0,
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
   *
   * `reserve` tiles at the end are never drawn (Singapore, S-017): they show
   * dimmed, set apart by a gap, or plain, as the player chose (#370, `markReserve`).
   */
  setWall(front: number, used: number, held: number, animated: boolean, reserve = 0): Promise<void>[] {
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
    const up = wallStanding(wall.plan, look.goneHead, look.goneTail);
    const apply = (list: readonly TileObject[]) => {
      list.forEach((tile, index) => {
        const visible = up[index]!;
        if (tile.visible === visible) return;
        if (!visible && animated && changed <= 4) lift(tile);
        else tile.visible = visible;
      });
    };
    apply(wall.tiles);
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
    Object.assign(wall, { goneHead: look.goneHead, goneTail: look.goneTail, held, used, front, reserve });
    work.push(...this.markReserve(animated));
    // The lane for melds is whatever is free at a wall's left end: one more
    // than the highest slot with anything standing on it.
    const extent = [0, 0, 0, 0];
    const note = (rel: number, slot: number) => {
      extent[rel] = Math.max(extent[rel]!, slot + 1);
    };
    wall.plan.tiles.forEach((entry, index) => {
      if (up[index]) note(entry.rel, entry.slot);
    });
    for (const place of look.markers) note(place.rel, place.slot);
    const drop = wall.style === "riichi" ? riichiDrop(wall.plan, up) : null;
    if (drop !== null) note(drop.rel, drop.slot);
    wall.extent = extent;
    return work;
  },

  /**
   * Mark the wall's reserve as the player chose (#370): dimmed, set apart by a
   * small gap where it begins, or not at all. Called by `setWall`, and again
   * when the choice changes. Riichi's dead wall (14 tiles, J-014) is always
   * set apart by the gap, whatever the choice: it is a fixed part of the wall,
   * and the first replacement tile stands down beside it (`placeDrop`).
   */
  markReserve(animated: boolean): Promise<void>[] {
    const wall = this.wall;
    if (wall === null) return [];
    const riichi = wall.style === "riichi";
    const mode = riichi ? "gap" : reservePref.id;
    const up = wallStanding(wall.plan, wall.goneHead, wall.goneTail);
    const reserve = wallReserve(wall.plan, up, wall.held, mode === "off" ? 0 : wall.reserve);
    // Until the break is open (the first live stack dealt) the dead wall cannot slide towards it.
    const open = !up[0] && !up[1];
    const work: Promise<void>[] = [];
    const shiftOf = (rel: number, slot: number) => (mode === "gap" && (!riichi || open) && reserve.shifted.has(`${rel}:${slot}`) ? RESERVE_GAP : 0);
    const place = (tile: TileObject, rel: number, slot: number) => {
      // Higher slots lie to the wall's left (lower x).
      const x = wallSlotX(slot, wall.plan.stacks[rel]) - shiftOf(rel, slot);
      if (Math.abs(tile.position.x - x) < 1e-6) return;
      if (animated && tile.visible) work.push(tween(tile.position, { x }, 220, easeOutCubic));
      else tile.position.x = x;
    };
    const first = riichi ? deadWall(wall.plan).first : -1;
    wall.tiles.forEach((tile, index) => {
      const entry = wall.plan.tiles[index]!;
      dimTile(tile, mode === "dim" && reserve.tiles.has(index));
      // The tile set down stays where it was put (`placeDrop`).
      if (index === first && wall.drop !== "stack") return;
      place(tile, entry.rel, entry.slot);
    });
    // The loose tiles are the last of all to come: in the reserve whenever it is there.
    const loose = (["far", "near"] as const).map((which) => wall.markers[which]).filter((tile) => tile.visible);
    loose.forEach((tile, index) => {
      dimTile(tile, mode === "dim" && index >= loose.length - reserve.loose);
      if (tile.userData.rel !== undefined) place(tile, tile.userData.rel, tile.userData.slot);
    });
    if (riichi) work.push(...this.placeDrop(up, shiftOf, animated));
    return work;
  },

  /**
   * Riichi's staircase: once the first stack of the live wall is dealt, the
   * first replacement tile (the top of the dead wall's end stack) comes down
   * off its stack and stands on the ground beside it, where that stack was.
   * It lifts, slides over and sets down. Until then, and once it is used, it
   * is a tile of the wall like any other.
   */
  placeDrop(up: readonly boolean[], shiftOf: (rel: number, slot: number) => number, animated: boolean): Promise<void>[] {
    const wall = this.wall;
    if (wall === null) return [];
    const index = deadWall(wall.plan).first;
    const tile = wall.tiles[index]!;
    const target = riichiDrop(wall.plan, up);
    if (target === null || wall.drop === "moving") return [];
    const end = wall.plan.tiles[index]!;
    // One tile's width beyond the end stack, wherever the gap has put that.
    const x = wallSlotX(end.slot, wall.plan.stacks[end.rel]) - shiftOf(end.rel, end.slot) - (W + 0.02);
    const ground = D / 2;
    if (wall.drop === "down") {
      tile.position.set(x, ground, WALL_R);
      return [];
    }
    if (!animated || !tile.visible) {
      wall.drop = "down";
      tile.position.set(x, ground, WALL_R);
      return [];
    }
    wall.drop = "moving";
    const top = tile.position.y;
    return [
      (async () => {
        await tween(tile.position, { y: top + 0.7 }, 140, easeOutCubic);
        await tween(tile.position, { x }, 200, easeInOutCubic);
        await tween(tile.position, { y: ground }, 150, easeOutCubic);
        wall.drop = "down";
      })(),
    ];
  },

  /** Where a dora indicator lies on the dead wall (its place in the table's list), on screen, in CSS pixels; null before the wall is built. */
  indicatorScreen(index: number): { x: number; y: number } | null {
    const wall = this.wall;
    if (wall === null) return null;
    const spot = deadWall(wall.plan).indicators[index];
    const tile = spot === undefined ? undefined : wall.tiles[spot];
    return tile === undefined ? null : screenPoint(tile.getWorldPosition(new THREE.Vector3()));
  },

  /**
   * Whether a tap lands on Riichi's dead wall: on a dora indicator stack ("indicators") or one of the two stacks that hold the
   * replacement tiles ("rinshan"), or null. A finger is wider than a tile on a phone, so the tap counts within about a tile
   * and a half of a stack's middle, the nearest stack winning; stacks already taken from (empty) do not answer.
   */
  deadWallTap(event: { clientX: number; clientY: number }): "indicators" | "rinshan" | null {
    const wall = this.wall;
    if (wall === null || wall.style !== "riichi") return null;
    const spots = deadWall(wall.plan);
    const stacks: { at: number; kind: "indicators" | "rinshan" }[] = [
      ...spots.indicators.map((at) => ({ at, kind: "indicators" as const })),
      { at: spots.rinshan[0]!, kind: "rinshan" as const },
      { at: spots.rinshan[2]!, kind: "rinshan" as const },
    ];
    const { clientX: x, clientY: y } = event;
    let best: { kind: "indicators" | "rinshan"; distance: number } | null = null;
    for (const stack of stacks) {
      const tile = wall.tiles[stack.at];
      if (tile === undefined || !tile.visible) continue;
      const centre = tile.getWorldPosition(new THREE.Vector3());
      const here = screenPoint(centre);
      const side = screenPoint(centre.clone().add(new THREE.Vector3(W, 0, 0)));
      const across = screenPoint(centre.clone().add(new THREE.Vector3(0, 0, W)));
      const reach = 1.5 * Math.max(Math.hypot(side.x - here.x, side.y - here.y), Math.hypot(across.x - here.x, across.y - here.y), 8);
      const distance = Math.hypot(here.x - x, here.y - y);
      if (distance <= reach && (best === null || distance < best.distance)) best = { kind: stack.kind, distance };
    }
    return best === null ? null : best.kind;
  },

  /**
   * A kan's new dora indicator, once it has turned: a ring of light spreads
   * out over the wall from the tile and fades, with a soft gold glow that
   * stays a moment on the tile. Small and short: it points, it does not shout.
   */
  indicatorGlow(index: number): void {
    const wall = this.wall;
    if (wall === null) return;
    const spot = deadWall(wall.plan).indicators[index];
    const tile = spot === undefined ? undefined : wall.tiles[spot];
    const parent = tile?.parent;
    if (tile === undefined || parent === null || parent === undefined) return;
    const at = tile.position;
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), ringMaterial);
    const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), glowMaterial);
    for (const piece of [ring, glow]) {
      piece.rotation.x = -Math.PI / 2;
      piece.position.set(at.x, at.y + D * 0.9, at.z);
      piece.renderOrder = 4;
      parent.add(piece);
    }
    glow.scale.set(W * 1.1, W * 1.1, 1);
    void animate(1500, (t) => {
      const k = easeOutCubic(Math.min(1, t * 1.6));
      const spread = W * (0.8 + k * 2.4);
      ring.scale.set(spread, spread, 1);
      ringMaterial.opacity = 0.8 * Math.max(0, 1 - t * 1.6);
      glowMaterial.opacity = 0.5 * Math.sin(Math.min(1, t) * Math.PI);
      if (t >= 1) {
        for (const piece of [ring, glow]) {
          piece.removeFromParent();
          piece.geometry.dispose();
        }
        ringMaterial.dispose();
        glowMaterial.dispose();
      }
    });
  },

  /**
   * Turn Riichi's dora indicators face up as the engine has turned them: the
   * first after the deal, a kan dora with each quad. Each is the top tile of
   * its stack on the dead wall (`deadWall`); a new one flips end over end
   * where it lies, the way a player turns it.
   */
  turnIndicators(keys: readonly string[], animated: boolean): Promise<void>[] {
    const wall = this.wall;
    if (wall === null) return [];
    const spots = deadWall(wall.plan).indicators;
    const work: Promise<void>[] = [];
    for (let at = wall.turned; at < Math.min(keys.length, spots.length); at++) {
      const tile = wall.tiles[spots[at]!]!;
      showFace(tile, keys[at]!);
      const rest = tile.position.y;
      if (animated && tile.visible) {
        work.push(
          Promise.all([
            tween(tile.position, { y: rest + 1.1 }, 180, easeOutCubic).then(() => tween(tile.position, { y: rest }, 200, easeOutCubic)),
            tween(tile.rotation, { x: -Math.PI / 2 }, 380, easeInOutCubic),
          ]).then(() => undefined),
        );
      } else tile.rotation.x = -Math.PI / 2;
    }
    wall.turned = Math.max(wall.turned, Math.min(keys.length, spots.length));
    return work;
  },
} satisfies ThisType<Board>;
