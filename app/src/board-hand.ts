/**
 * Your own hand on the 3D table: keeping its tiles equal to the payload,
 * laying them out, and everything the pointer does with them (picking,
 * lifting, dragging into your own order, arming a throw). Methods of `Board`
 * (see board.js), which installs them on its prototype; `this` is the board.
 */

import * as THREE from "three";
import { W, makeTile, markCoach, markFishing, markReady, markReceived, tileOrder } from "./tiles.ts";
import { picksStand, planHand } from "./hand-plan.ts";
import { sortPref } from "./sort-pref.ts";
import { H, HAND_DRAWN_GAP, HAND_GAP, HAND_LIFT, handTileStart, handWidth } from "./layout.ts";
import { pace } from "./pace.ts";
import { sound } from "./sound.ts";
import { animate, easeOutCubic, handCamera, renderer, requestRender, setHandRowWidth, tween, viewport } from "./stage.ts";
import type { StatePayload } from "engine";
import type { Board, HandEntry } from "./board.ts";

type PointerSpot = { clientX: number; clientY: number };

const HAND_TILT = -0.16;

export const handMethods = {
  /* ------------------------------------------------------- your hand */

  reconcileHand(payload: StatePayload, animated: boolean): Promise<void>[] {
    const view = payload.view;
    const keys = [...view.player.hand];
    const ownTurn = view.phase === "discard" && view.turn === this.me;
    let drawnKey: string | null = null;
    if (ownTurn && view.lastDraw !== null && view.lastDraw.seat === this.me && keys.includes(view.lastDraw.tile)) {
      drawnKey = view.lastDraw.tile;
    }
    // Picked for a Goulash pass, or just thrown: these copies are the ones that leave (#210, #214).
    const leaving = new Set<HandEntry>(this.raised);
    if (this.thrown !== null) leaving.add(this.thrown);
    const { order } = planHand({ hand: this.hand, keys, drawnKey, sorted: sortPref.on, leaving });

    const next: HandEntry[] = [];
    const fresh = new Set<HandEntry>();
    for (const item of order) {
      let entry = item.entry;
      if (entry === null) {
        entry = { key: item.key, tile: makeTile(item.key, { shadows: false, inHand: true }), drawn: false, glide: 0 };
        entry.tile.rotation.x = HAND_TILT;
        this.handGroup.add(entry.tile);
        fresh.add(entry);
      }
      entry.drawn = item.drawn;
      next.push(entry);
    }
    for (const entry of this.hand) if (!next.includes(entry)) entry.tile.removeFromParent();
    if (this.thrown !== null && !next.includes(this.thrown)) this.thrown = null;
    this.hand = next;
    for (const entry of this.raised) if (!next.includes(entry)) this.raised.delete(entry);
    // Picks stand up only while an exchange is offered: once it is over none stays raised.
    if (!picksStand(payload)) this.raised.clear();
    // The tile you raised was used up (a call took it): if you still hold another copy, the lift moves to it.
    if (this.lifted !== null && !next.includes(this.lifted)) {
      const key = this.lifted.key;
      this.lifted = next.find((entry) => entry.key === key && !fresh.has(entry)) ?? next.find((entry) => entry.key === key) ?? null;
      if (this.lifted === null) this.clearMarks();
    }

    // A tile you are carrying stays with your pointer, even if the table moves on meanwhile.
    const work = this.layoutHand(fresh, animated, this.carried);

    return work;
  },

  /** Positions of the hand tiles, with the drawn tile set apart. */
  handPlaces(): { places: Map<HandEntry, number>; total: number } {
    const plain = this.hand.filter((entry) => !entry.drawn);
    const total = handWidth(plain.length);
    let x = -total / 2 + W / 2;
    const places = new Map<HandEntry, number>();
    for (const entry of plain) {
      places.set(entry, x);
      x += W + HAND_GAP;
    }
    const drawn = this.hand.find((entry) => entry.drawn);
    if (drawn) places.set(drawn, x - HAND_GAP + HAND_DRAWN_GAP);
    return { places, total };
  },

  /**
   * Move the tiles beside a carried tile out of its way. The carried tile
   * follows the pointer, but the row only reorders when it passes a tile's
   * middle, so it would cover up to half a neighbour: instead each tile on
   * either side keeps at least a tile's width from it, pushing the next one on.
   */
  pushAside(places: Map<HandEntry, number>, carried: HandEntry): void {
    const at = this.hand.indexOf(carried);
    const pitch = W + HAND_GAP;
    const x = carried.tile.position.x;
    let edge = x;
    for (let index = at + 1; index < this.hand.length; index++) {
      const entry = this.hand[index]!;
      edge = Math.max(places.get(entry)!, edge + pitch);
      places.set(entry, edge);
    }
    edge = x;
    for (let index = at - 1; index >= 0; index--) {
      const entry = this.hand[index]!;
      edge = Math.min(places.get(entry)!, edge - pitch);
      places.set(entry, edge);
    }
  },

  layoutHand(fresh: ReadonlySet<HandEntry>, animated: boolean, skip: HandEntry | null = null): Promise<void>[] {
    const { places, total } = this.handPlaces();
    setHandRowWidth(total);
    if (skip !== null && skip === this.carried && this.sorting) this.pushAside(places, skip);
    const work: Promise<void>[] = [];
    for (const entry of this.hand) {
      if (entry === skip) continue;
      const x = places.get(entry)!;
      if (fresh.has(entry)) {
        const start = handTileStart(x, entry.drawn, animated);
        entry.tile.position.set(start.x, start.y, 0);
        if (animated) {
          work.push(tween(entry.tile.position, { x, y: 0 }, 260, easeOutCubic));
          if (entry.drawn) sound.cue("draw", { own: true, delay: pace.scale(0.17) });
        }
        continue;
      }
      // A tile you have raised (or picked for a Goulash pass) stays raised while the hand shifts around it.
      const y = entry === this.lifted || this.raised.has(entry) ? HAND_LIFT : 0;
      const position = entry.tile.position;
      if (Math.abs(position.x - x) > 1e-3 || Math.abs(position.y - y) > 1e-3) {
        if (animated) work.push(this.glide(entry, { x, y }, 220));
        else {
          entry.glide += 1; // put straight there: no glide in flight may move it on
          entry.aim = null;
          position.set(x, y, 0);
        }
      }
    }
    return work;
  },

  /* ------------------------------------------------------- input */

  /** The hand tile under a pointer event, or null. */
  pick(event: PointerSpot): HandEntry | null {
    const rect = renderer.domElement.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const fromBottom = rect.bottom - event.clientY;
    if (fromBottom > viewport.strip) return null;
    const pointer = new THREE.Vector2((x / rect.width) * 2 - 1, (fromBottom / viewport.strip) * 2 - 1);
    this.raycaster.setFromCamera(pointer, handCamera);
    const hits = this.raycaster.intersectObjects(this.handGroup.children, true);
    if (hits.length === 0) return this.liftedGapHit() ? this.lifted : null;
    let object = hits[0]!.object;
    while (object.parent !== null && object.parent !== this.handGroup) object = object.parent;
    return this.hand.find((entry) => entry.tile === object) ?? null;
  },

  /**
   * Whether the pointer ray (set by `pick`) passes through the gap a raised
   * tile leaves beneath it. That gap counts as part of the tile, so moving
   * from the tile down into it keeps the tile up instead of flickering.
   */
  liftedGapHit(): boolean {
    const entry = this.lifted;
    if (entry === null || !this.hand.includes(entry)) return false;
    const tile = entry.tile;
    const y = tile.position.y;
    const box = new THREE.Box3().setFromObject(tile);
    tile.position.y = 0;
    tile.updateMatrixWorld(true);
    box.union(new THREE.Box3().setFromObject(tile));
    tile.position.y = y;
    tile.updateMatrixWorld(true);
    return this.raycaster.ray.intersectsBox(box);
  },

  /** Raise a hand tile (marking its copies on the table) or put it back; `lifted` is the one raised. */
  lift(entry: HandEntry, up: boolean): Promise<void> {
    if (up) {
      this.lifted = entry;
      this.markCopies(entry.key);
    } else {
      if (this.lifted === entry) this.lifted = null;
      this.clearMarks();
    }
    this.noteLift();
    // A raised tile (a Goulash pick, a set a lesson shows) stays up when the hover or tap lets it go.
    return this.glide(entry, { y: up || this.raised.has(entry) ? HAND_LIFT : 0 }, 140);
  },

  /**
   * Raise or lower a tile picked for a Goulash pass. Several can be up at
   * once, and none marks its copies on the table.
   */
  raise(entry: HandEntry, up: boolean): Promise<void> {
    if (up) this.raised.add(entry);
    else this.raised.delete(entry);
    this.showCoachArrows();
    return this.glide(entry, { y: up ? HAND_LIFT : 0 }, 140);
  },

  /**
   * The keyboard's place in a Goulash pick (`keys.ts`): the tile stands half
   * raised, below a picked one. A picked tile stays as it is.
   */
  peek(entry: HandEntry, on: boolean): Promise<void> {
    if (this.raised.has(entry)) return Promise.resolve();
    return this.glide(entry, { y: on ? HAND_LIFT * 0.45 : 0 }, 140);
  },

  /** Put every picked tile down (a new exchange, or the exchange is over). */
  lowerAll(): Promise<void>[] {
    const work = [...this.raised].map((entry) => this.glide(entry, { y: 0 }, 140));
    this.raised.clear();
    this.showCoachArrows();
    return work;
  },

  /**
   * Mark the tiles a Goulash exchange just brought in (#119), replacing the
   * marks of the exchange before. One mark per copy received.
   */
  markReceived(keys: Iterable<string>): void {
    this.clearReceived();
    const left = [...keys];
    for (const entry of [...this.hand].reverse()) {
      const at = left.indexOf(entry.key);
      if (at < 0) continue;
      left.splice(at, 1);
      entry.received = markReceived(entry.tile);
    }
    requestRender();
  },

  clearReceived(): void {
    for (const entry of this.hand) {
      entry.received?.removeFromParent();
      entry.received = null;
    }
    requestRender();
  },

  /**
   * Put a fish on every copy of each tile whose discard leaves you fishing
   * (`marks`: tile key -> hand, from `fishingMarks`), and take it off the
   * rest. Every copy, since throwing any one of them is the same throw.
   */
  markFishing(marks: ReadonlyMap<string, string>): void {
    for (const entry of this.hand) {
      const hand = marks.get(entry.key) ?? null;
      if (hand !== null && !entry.fishing) entry.fishing = markFishing(entry.tile);
      if (hand === null && entry.fishing) {
        entry.fishing.removeFromParent();
        entry.fishing = null;
      }
      entry.fishHand = hand;
    }
    this.noteLift();
    requestRender();
  },

  /**
   * Put the waits mark on every copy of each tile in `keys` (throws that leave
   * you waiting) that carries no fish, and take it off the rest.
   */
  markReady(keys: ReadonlySet<string>): void {
    for (const entry of this.hand) {
      const want = keys.has(entry.key) && !entry.fishing;
      if (want && !entry.ready) entry.ready = markReady(entry.tile);
      if (!want && entry.ready) {
        entry.ready.removeFromParent();
        entry.ready = null;
      }
    }
    this.noteLift();
    requestRender();
  },

  /** Put the coach's arrow on every copy of each tile in `keys` (a lesson's step), and take it off the rest. */
  markCoach(keys: ReadonlySet<string>): void {
    for (const entry of this.hand) {
      const want = keys.has(entry.key);
      if (want && !entry.coach) entry.coach = markCoach(entry.tile);
      if (!want && entry.coach) {
        entry.coach.removeFromParent();
        entry.coach = null;
      }
    }
    this.showCoachArrows();
    requestRender();
  },

  /**
   * The coach's arrows point while you look for the tile: once one of the
   * marked tiles is up (hovered, tapped or shown), they all step aside, and
   * come back when it goes down. Their rings stay.
   */
  showCoachArrows(): void {
    const chosen = (this.lifted?.coach ?? null) !== null || [...this.raised].some((entry) => entry.coach);
    for (const entry of this.hand) {
      const arrow = entry.coach?.getObjectByName("coach-arrow");
      if (arrow !== undefined) arrow.visible = !chosen;
    }
  },

  /**
   * Where on the page the waits panel should stand: `x` the centre of the
   * lifted tile, or of the row with nothing lifted (or `overLifted` false);
   * `top` the page y of the tiles' top edge, the lifted tile's once fully up.
   * Null with no hand. `only`: that tile's centre instead.
   */
  handAnchor(overLifted = true, only?: HandEntry): { x: number; top: number } | null {
    const lifted = overLifted ? this.lifted : null;
    const tiles = only !== undefined ? [only] : lifted !== null ? [lifted] : this.hand.length > 0 ? [this.hand[0]!, this.hand[this.hand.length - 1]!] : [];
    if (tiles.length === 0) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    const points = tiles.map((entry) => {
      // Where the tile rests (or is rising to): its row position, lifted by HAND_LIFT if it is the lifted one.
      const point = new THREE.Vector3(entry.tile.position.x, (entry === lifted ? HAND_LIFT : 0) + H / 2, entry.tile.position.z);
      this.handGroup.localToWorld(point);
      point.project(handCamera);
      return {
        x: rect.left + ((point.x + 1) / 2) * rect.width,
        top: rect.bottom - ((point.y + 1) / 2) * viewport.strip,
      };
    });
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      top: Math.min(...points.map((point) => point.top)),
    };
  },

  /** Tell the table which hand the lifted tile would fish for, if it carries a fish, and which tile is up (`onLiftNote`). */
  noteLift(): void {
    // A lifted tile's arrow would rise out of the hand's strip; the panel over it says the same.
    for (const entry of this.hand) if (entry.ready) entry.ready.visible = entry !== this.lifted;
    this.showCoachArrows();
    this.onLiftNote?.(this.lifted?.fishHand ?? null, this.lifted?.key ?? null);
  },

  /**
   * Move a hand tile; a newer move of the same tile replaces the one in
   * flight, but keeps where that one was taking it on the axis it leaves
   * alone. A tile lifted by the hover while it slides along the row still
   * reaches its place, instead of stopping half-way on top of its neighbour.
   */
  glide(entry: HandEntry, to: { x?: number; y?: number }, ms: number): Promise<void> {
    const id = (entry.glide = (entry.glide ?? 0) + 1);
    const position = entry.tile.position;
    const from = { x: position.x, y: position.y };
    const aim = { x: to.x ?? entry.aim?.x, y: to.y ?? entry.aim?.y };
    entry.aim = aim;
    return animate(ms, (t) => {
      if (entry.glide !== id) return;
      const k = easeOutCubic(t);
      if (aim.x !== undefined) position.x = from.x + (aim.x - from.x) * k;
      if (aim.y !== undefined) position.y = from.y + (aim.y - from.y) * k;
      if (t >= 1) entry.aim = null;
    });
  },

  /* ------------------------------------------------------- arranging */

  /** Hand-space x under a pointer event (on the hand's plane), or null. */
  handX(event: PointerSpot): number | null {
    const rect = renderer.domElement.getBoundingClientRect();
    // A tile swiped up out of the strip still tracks along the hand's row.
    const fromBottom = Math.max(0, Math.min(viewport.strip, rect.bottom - event.clientY));
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (fromBottom / viewport.strip) * 2 - 1,
    );
    this.raycaster.setFromCamera(pointer, handCamera);
    const hit = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    return this.raycaster.ray.intersectPlane(plane, hit) ? hit.x : null;
  },

  /** Swap two tiles' places in the hand (used while dragging past a tile). */
  swap(a: HandEntry, b: HandEntry): void {
    const i = this.hand.indexOf(a);
    const j = this.hand.indexOf(b);
    if (i < 0 || j < 0 || i === j) return;
    this.hand[i] = b;
    this.hand[j] = a;
    [a.drawn, b.drawn] = [b.drawn, a.drawn];
    sortPref.set(false, "arranged"); // your own order now: the game stops sorting (#213, #269)
    sound.cue("swap");
  },

  /** Back to the default order: sorted, the drawn tile apart at the end. */
  autoSort(): Promise<void>[] {
    const drawn = this.hand.filter((entry) => entry.drawn);
    const plain = this.hand.filter((entry) => !entry.drawn);
    plain.sort((a, b) => tileOrder(a.key) - tileOrder(b.key));
    this.hand = [...plain, ...drawn];
    return this.layoutHand(new Set(), true);
  },

  /**
   * Carry a tile with the pointer; with `reorder` it trades places with each
   * tile it passes (and so turns Sort off), otherwise it only follows.
   */
  dragTo(entry: HandEntry, event: PointerSpot, reorder = true): void {
    const x = this.handX(event);
    if (x === null) return;
    const { places } = this.handPlaces();
    this.carried = entry;
    entry.glide += 1; // the pointer owns this tile now
    entry.aim = null;
    // Never past the row's first or last place: a tile carried there hung half off the row.
    const ends = [...places.values()];
    entry.tile.position.x = Math.max(Math.min(...ends), Math.min(Math.max(...ends), x));
    entry.tile.position.y = HAND_LIFT;
    let target = this.hand.indexOf(entry);
    let best = Infinity;
    this.hand.forEach((other, index) => {
      const distance = Math.abs(places.get(other)! - x);
      if (distance < best) {
        best = distance;
        target = index;
      }
    });
    this.sorting = reorder;
    let at = this.hand.indexOf(entry);
    if (!reorder) return;
    while (at !== target) {
      const step = target > at ? 1 : -1;
      this.swap(entry, this.hand[at + step]!);
      at += step;
    }
    this.layoutHand(new Set(), true, entry);
  },

  /** Show (or clear) that releasing this carried tile will throw it: it swells a little. */
  armThrow(entry: HandEntry, on: boolean): boolean {
    const k = on ? 1.12 : 1;
    if (entry.tile.scale.x === k) return false;
    entry.tile.scale.setScalar(k);
    requestRender();
    return true;
  },

  /** Settle every hand tile into its place (after a drag or a swap). */
  settle(): Promise<void>[] {
    this.clearMarks();
    this.carried = null;
    this.sorting = false;
    this.lifted = null;
    return this.layoutHand(new Set(), true);
  },

  /** Remember where the tile you throw left the hand, so its arc starts there. */
  noteThrow(entry: HandEntry): void {
    this.lastThrowX = entry.tile.position.x;
    this.thrown = entry; // this copy leaves the hand, not another of the same face
    this.carried = null;
    this.sorting = false;
    this.lifted = null;
  },
} satisfies ThisType<Board>;
