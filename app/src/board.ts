/**
 * The board: every tile on the table, kept equal to the latest game payload.
 *
 * `reconcile(payload)` compares the payload with what is on the table and
 * animates only the difference: a longer discard row is a throw, a discard
 * that disappears was claimed and flies to the claimer, a new meld drops in,
 * a bigger hand is a draw. Anything it cannot explain (a new hand)
 * is rebuilt in place. The screen therefore cannot drift from the game.
 *
 * Seats are placed relative to you: rel 0 is your seat at the bottom, rel 1
 * the seat to your right, rel 2 opposite, rel 3 on your left. Each has a frame
 * turned about the table's centre, laid out as if it were the bottom seat.
 */

import * as THREE from "three";
import { D, H, W, fishTexture, makeTile, roundedRect, markTile, markMaterial, markFillMaterial, markHaloMaterial, poseFaceUp, poseFaceDown, TABLE } from "./tiles.ts";
import { discardPlace, EVEN_WALLS, handTiles, latestPlate, LATEST_MARGIN, meldLayout, pondPad, wallTileCount } from "./layout.ts";
import { bonusTiles } from "./tile-order.ts";
import { createPile, PILE, pileReach } from "./pile.ts";
import { discardLayout } from "./discard-layout.ts";
import { wallReserve } from "./wall-reserve.ts";
import { barFacts, doraKinds, sidewaysAt } from "./riichi-facts.ts";
import { showDoraShine } from "./dora-shine-run.ts";
import { pace } from "./pace.ts";
import { sound } from "./sound.ts";
import { animate, easeInOutCubic, easeOutBack, easeOutCubic, handScene, handLeftOf, onViewChange, requestRender, setPondCounts, setPondReach, tableScene, tween } from "./stage.ts";
import { handMethods } from "./board-hand.ts";
import { wallMethods } from "./board-wall.ts";
import { stickMethods } from "./board-sticks.ts";
import { roundMethods } from "./board-round.ts";
import { claimMethods } from "./board-claim.ts";
import { phoneDiscards } from "./phone-discards.ts";
import type { MeldState, Seat, StatePayload, TableSeat } from "engine";
import { columnsOf } from "./meld-shape.ts";
import type { MeldShape } from "./layout.ts";
import { styleUi } from "./style-ui.ts";
import type { TileObject } from "./tiles.ts";
import type { Box } from "./layout.ts";
import type { SettledTile } from "./pile.ts";
import type { WallMarker, WallPlan } from "./layout.ts";

/** A tile in your hand row. */
export interface HandEntry {
  key: string;
  tile: TileObject;
  /** The tile just drawn: it stands apart at the end of the row. */
  drawn: boolean;
  /** Counts the glides started on it: a later one, or the pointer, takes over. */
  glide: number;
  /** Where the glide in flight is taking it. */
  aim?: { x?: number | undefined; y?: number | undefined } | null;
  /** The teal marks of a tile a Goulash exchange brought in. */
  received?: THREE.Group | null;
  /** The fish of a tile whose discard leaves you fishing, and the hand it is for. */
  fishing?: THREE.Mesh | null;
  fishHand?: string | null;
  /** The mark of a tile whose throw leaves you waiting, where it carries no fish (`markReady`). */
  ready?: THREE.Mesh | null;
  /** The coach's arrow: a lesson asks for this tile (`markCoach`, `course.ts`). */
  coach?: THREE.Group | null;
}

/** A discard on the table, and its large face on a phone (`board-round.ts`). */
export interface DiscardItem {
  key: string;
  tile: TileObject;
  layer?: THREE.Group | null;
  edge?: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial> | null;
}

/** What the board keeps for one seat. */
export interface SeatState {
  discards: DiscardItem[];
  callCount: number;
  /** Tile backs standing in an opponent's row (-1: not laid yet). */
  backs: number;
  row: THREE.Group;
  melds: THREE.Group;
  meldsKey: string;
  pad: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  fishShown?: boolean;
  /** The bonus tiles last laid in the lane, so a new one can drop in. */
  bonusShown?: Set<string>;
}

/** The wall as it stands (`board-wall.ts`). */
export interface WallState {
  plan: WallPlan;
  builder: Seat;
  dice: number[];
  /** The break stack, while a closed wall waits for the opening to lift it. */
  lifted: TileObject[];
  tiles: TileObject[];
  markers: Record<WallMarker["which"], TileObject>;
  goneHead: number;
  goneTail: number;
  held: number;
  used: number;
  /** Tiles drawn from the open end, and the tiles at the end never drawn (#370). */
  front: number;
  reserve: number;
  /** Per seat, one more than the highest wall slot still standing. */
  extent: number[];
  /** The style whose wall this is (Riichi sets its dead wall apart, `board-wall.ts`). */
  style: string;
  /** Riichi: where the first replacement tile is (still on its stack, on its way down, or set down), and how many indicators are turned up. */
  drop: "stack" | "moving" | "down";
  turned: number;
}

/** One piece of an exposed group: its face (null: face down) and how it lies. */
interface GroupPiece {
  key: string | null;
  faceUp: boolean;
  scale?: number;
  /** Lying sideways: a Riichi called tile (or an added kan's fourth), see `meld-shape.ts`. */
  turned?: boolean;
}

const SEATS: readonly Seat[] = ["E", "S", "W", "N"];
const { WALL_STACKS, WALL_R, HAND_Z, DISCARD_SCALE } = TABLE;
const GAP = 0.02;
/* The pile's throw: the hop onto the felt, the slide into the pile, and when the slide reaches the tiles it knocks. */
const PILE_HOP_MS = 260;
const PILE_HOP_APEX = 3.0; // well over a wall two tiles high
const PILE_SLIDE_MS = 420; // a full run, from the flick to a stop

/** How long a slide of `run` takes: the same flick and friction every time, cut short where it meets the pile. */
function slideMsFor(run: number): number {
  return PILE_SLIDE_MS * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, run / PILE.RUN))));
}

/**
 * Lay a meld's tiles in a row; a kong is a pung with its fourth tile on top of
 * the middle one, and a concealed kong shows its two outer tiles face down.
 */
/**
 * The fish a bot shows once it has announced it is fishing (C p. 55), lying
 * in its claims lane two tiles' room after its last meld, as if it were one
 * more claimed set. A sprite, so it faces the camera from every seat. The
 * texture is the one the hand's fish marks use (`fishTexture`).
 */
let fishMaterial: THREE.SpriteMaterial | null = null;
function makeFishMarker(scale: number): THREE.Sprite {
  fishMaterial ??= new THREE.SpriteMaterial({ map: fishTexture(), transparent: true, depthWrite: false });
  const fish = new THREE.Sprite(fishMaterial);
  fish.scale.set(2 * W * scale, 1.25 * W * scale, 1);
  fish.userData.fish = true;
  return fish;
}

/** A Riichi set laid by its shape: the called tile sideways on the side it came from, an added kan's tile beside it, a closed kan's ends face down. */
function shapedMeld(meld: MeldState, owner: Seat): { pieces: GroupPiece[]; shape: MeldShape[] } {
  const columns = columnsOf(meld, owner);
  const pieces: GroupPiece[] = [];
  for (const column of columns) {
    pieces.push({ key: column.key, faceUp: column.key !== null, turned: column.turned });
    if (column.over !== undefined) pieces.push({ key: column.over, faceUp: true, turned: true });
  }
  return { pieces, shape: columns.map((column) => ({ turned: column.turned, over: column.over !== undefined })) };
}

function meldTiles(meld: MeldState, scale: number): GroupPiece[] {
  return meld.tiles.map((key, index) => {
    const hidden = !meld.exposed && meld.kind === "kong" && (index === 0 || index === 2);
    return { key: hidden ? null : key, faceUp: !hidden, scale };
  });
}

/* Who threw what, at a glance: a faint pad tints each seat's pond (coral for the
   dealer, as on the console), and the latest discard lies on a soft cyan plate,
   the same light as the console's turn light. Both are still, flat on the felt. */
const padMaterials = { dealer: new THREE.MeshBasicMaterial({ color: 0xff6b5e, transparent: true, opacity: 0.13, depthWrite: false }),
  other: new THREE.MeshBasicMaterial({ color: 0xcfe8e6, transparent: true, opacity: 0.07, depthWrite: false }) };
const plateMaterial = new THREE.MeshBasicMaterial({ color: 0x62f2ea, transparent: true, opacity: 0.55, depthWrite: false });

function flatPlate<M extends THREE.Material>(box: Box, material: M, radius: number, y: number): THREE.Mesh<THREE.ShapeGeometry, M> {
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(box.width, box.depth, radius), 6), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(box.x, y, box.z);
  mesh.renderOrder = 1;
  return mesh;
}

export class Board {
  declare me: Seat;
  declare handId: string | null;
  declare frames: THREE.Group[];
  declare seats: Partial<Record<Seat, SeatState>>;
  declare wall: WallState | null;
  declare handGroup: THREE.Group;
  declare hand: HandEntry[];
  declare carried: HandEntry | null;
  declare sorting: boolean;
  declare lifted: HandEntry | null;
  declare raised: Set<HandEntry>;
  declare thrown: HandEntry | null;
  declare lastThrowX: number;
  declare raycaster: THREE.Raycaster;
  declare marked: THREE.Group[];
  declare markId: number;
  declare round: DiscardItem[];
  declare layerShownAt: number | null;
  declare layerHolds: number[];
  declare layerTimer: number;
  /** A call is offered to you: the discard it would take is marked, and its large face held (`board-claim.ts`). */
  declare claimHeld: boolean;
  declare claimed: DiscardItem | null;
  declare claimMarks: THREE.Object3D[];
  declare claimId: number;
  /** The left player's large face ran out its beat while a claim held it: it goes when the claim does. */
  declare layerOverdue: boolean;
  declare pileSim: ReturnType<typeof createPile> | null;
  declare pilePoses: Map<Seat, SettledTile[]> | null;
  declare lastPayload: StatePayload | null;
  declare plate: THREE.Mesh | null;
  /** Riichi: each seat's 1,000 stick lying in its slot of the console (`board-sticks.ts`). */
  declare sticks: Map<Seat, THREE.Group>;
  /** Riichi: which discard of each seat lies sideways (its index among the seat's discards). */
  declare sideways: Partial<Record<Seat, number>>;
  /** Told the hand a lifted tile would fish for, or null, and the lifted tile's key (main.ts shows them). */
  declare onLiftNote: ((hand: string | null, key: string | null) => void) | undefined;

  constructor() {
    this.me = "E";
    this.handId = null;
    this.frames = [0, 1, 2, 3].map((rel) => {
      const frame = new THREE.Group();
      frame.rotation.y = (rel * Math.PI) / 2;
      tableScene.add(frame);
      return frame;
    });
    this.seats = {};
    this.wall = null;
    this.handGroup = new THREE.Group();
    this.handGroup.userData.handRow = true; // its raised tiles turn to face the hand camera (stage.js)
    handScene.add(this.handGroup);
    this.hand = []; // { key, tile, drawn }
    this.carried = null; // the hand tile under your pointer: no animation moves it
    this.sorting = false; // the carried tile is being dragged into a new order: its neighbours make way
    this.lifted = null; // the hand tile you have raised (hover or tap): it stays up, and marked, while the table moves
    this.raised = new Set(); // tiles picked for a Goulash pass: up together, unmarked
    this.thrown = null; // the hand tile you just threw: that copy leaves the hand
    this.lastThrowX = 0;
    this.raycaster = new THREE.Raycaster();
    this.marked = [];
    this.markId = 0;
    this.round = []; // this round's opponent discards, each with its face layer on a phone (board-round.js)
    this.layerShownAt = null; // when the large face now up appeared (board-round.js)
    this.layerHolds = []; // how long the last two stayed up
    this.layerTimer = 0;
    this.claimHeld = false;
    this.claimed = null;
    this.claimMarks = [];
    this.claimId = 0;
    this.layerOverdue = false;
    onViewChange(() => {
      this.refreshRound();
      this.refreshOwnMelds();
    });
    phoneDiscards.onChange(() => this.refreshRound());
    // The centre pile (#122): where each discard lies, per seat, in the seat's own frame.
    this.pileSim = null;
    this.pilePoses = null;
    this.sideways = {};
    this.sticks = new Map();
    this.lastPayload = null;
    discardLayout.onChange(() => this.relayDiscards());
    wallReserve.onChange(() => this.markReserve(true));
  }

  /** Where the pile puts each seat's live discards this hand, in table space; null in rows. */
  /** The seat's own state; every seat has one once a hand is on the table. */
  seat(seat: Seat): SeatState {
    const state = this.seats[seat];
    if (state === undefined) throw new Error(`no hand on the table for ${seat}`);
    return state;
  }

  layoutPile(payload: StatePayload): Map<Seat, SettledTile[]> | null {
    if (!discardLayout.pile) return null;
    const seed = `${payload.seed}:${payload.view.handNumber}`;
    if (this.pileSim?.seed !== seed) this.pileSim = createPile(seed);
    // The riichi tile is the seat's discard at `sideways` among those still on the table.
    const placed: Partial<Record<Seat, number>> = {};
    const pond = payload.pond.map((entry) => {
      const at = entry.taken ? -1 : (placed[entry.seat] = (placed[entry.seat] ?? -1) + 1);
      return { rel: this.rel(entry.seat), key: entry.tile, taken: entry.taken, sideways: at >= 0 && at === this.sideways[entry.seat] };
    });
    const poses = this.pileSim.settle(pond);
    const bySeat = new Map<Seat, SettledTile[]>(SEATS.map((seat) => [seat, []]));
    payload.pond.forEach((entry, index) => {
      if (!entry.taken) bySeat.get(entry.seat)!.push(poses[index]!);
    });
    return bySeat;
  }

  /** A pile pose (table space) in `seat`'s frame: { x, z, yaw }. */
  pileLocal(seat: Seat, pose: SettledTile): { x: number; z: number; yaw: number; fromX: number; fromZ: number } {
    const rel = this.rel(seat);
    const a = (-rel * Math.PI) / 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return {
      x: pose.x * cos + pose.z * sin,
      z: -pose.x * sin + pose.z * cos,
      yaw: pose.angle - (rel * Math.PI) / 2,
      fromX: pose.fromX * cos + pose.fromZ * sin,
      fromZ: -pose.fromX * sin + pose.fromZ * cos,
    };
  }

  /** Where discard `index` of `seat` rests: its row slot, or its place in the pile. */
  discardRest(seat: Seat, index: number): { rest: THREE.Object3D; land: { x: number; z: number } | null } {
    const rest = new THREE.Object3D();
    const pose = this.pilePoses?.get(seat)?.[index];
    if (pose === undefined) {
      const slot = discardPlace(index, this.sideways[seat] ?? null);
      poseFaceUp(rest as TileObject, slot.x, slot.z, index * 7 + SEATS.indexOf(seat), DISCARD_SCALE);
      // The riichi tile lies a quarter turn, its top to the left.
      if (slot.sideways) rest.rotation.z += Math.PI / 2;
      return { rest, land: null };
    }
    const local = this.pileLocal(seat, pose);
    poseFaceUp(rest as TileObject, local.x, local.z, 0, DISCARD_SCALE);
    rest.position.set(local.x, rest.position.y, local.z);
    rest.rotation.z = local.yaw;
    return { rest, land: { x: local.fromX, z: local.fromZ } };
  }

  /** In rows: tiles of a row move on (or back) when a riichi tile turns sideways in it; each slides to its place. */
  restRows(fresh: ReadonlySet<DiscardItem>, animated: boolean): Promise<void>[] {
    if (this.pilePoses !== null) return [];
    const work: Promise<void>[] = [];
    for (const seat of SEATS) {
      this.seat(seat).discards.forEach((item, index) => {
        if (fresh.has(item)) return;
        const { rest } = this.discardRest(seat, index);
        const tile = item.tile;
        const turn = rest.rotation.z - tile.rotation.z;
        if (Math.hypot(tile.position.x - rest.position.x, tile.position.z - rest.position.z) < 1e-3 && Math.abs(turn) < 1e-3) return;
        if (!animated) {
          tile.position.copy(rest.position);
          tile.rotation.z = rest.rotation.z;
          return;
        }
        work.push(tween(tile.position, { x: rest.position.x, z: rest.position.z }, 260, easeOutCubic), tween(tile.rotation, { z: rest.rotation.z }, 260, easeOutCubic));
      });
    }
    return work;
  }

  /** The pile settled under every discard: tiles a throw knocked slide to their new places. */
  nudgePile(fresh: ReadonlySet<DiscardItem>, animated: boolean): Promise<void>[] {
    if (this.pilePoses === null) return [];
    const work: Promise<void>[] = [];
    let knocked = false;
    // The knock comes the moment the thrown tile arrives.
    let arrive = PILE_HOP_MS;
    for (const seat of SEATS) {
      this.seat(seat).discards.forEach((item, index) => {
        if (!fresh.has(item)) return;
        const { rest, land } = this.discardRest(seat, index);
        if (land !== null) arrive = Math.max(arrive, PILE_HOP_MS + slideMsFor(Math.hypot(rest.position.x - land.x, rest.position.z - land.z)));
      });
    }
    for (const seat of SEATS) {
      const state = this.seat(seat);
      state.discards.forEach((item, index) => {
        if (fresh.has(item)) return;
        const { rest } = this.discardRest(seat, index);
        const tile = item.tile;
        const far = Math.hypot(tile.position.x - rest.position.x, tile.position.z - rest.position.z);
        const turn = Math.abs(tile.rotation.z - rest.rotation.z);
        if (far < 1e-3 && turn < 1e-3) return;
        if (!animated) {
          tile.position.copy(rest.position);
          tile.rotation.z = rest.rotation.z;
          return;
        }
        knocked = true;
        // Knocked as the flicked tile slides in among them.
        const from = { x: tile.position.x, z: tile.position.z, yaw: tile.rotation.z };
        work.push(
          new Promise<void>((resolve) => setTimeout(resolve, pace.scale(arrive))).then(() =>
            animate(240, (t) => {
              const k = easeOutCubic(t);
              tile.position.x = from.x + (rest.position.x - from.x) * k;
              tile.position.z = from.z + (rest.position.z - from.z) * k;
              tile.rotation.z = from.yaw + (rest.rotation.z - from.yaw) * k;
            }),
          ),
        );
      });
    }
    if (knocked) sound.cue("clack", { delay: pace.scale(arrive / 1000), intensity: 0.35 });
    return work;
  }

  /** The layout changed in Settings: lay every discard again, without animation. */
  relayDiscards(): void {
    const payload = this.lastPayload;
    if (payload === null || this.handId === null) return;
    for (const seat of SEATS) {
      const state = this.seats[seat];
      if (state === undefined) continue;
      for (const item of state.discards) {
        this.dropRoundLayer(item);
        item.tile.removeFromParent();
      }
      state.discards = [];
    }
    this.sideways = sidewaysAt(payload);
    this.pilePoses = this.layoutPile(payload);
    for (const entry of payload.table) {
      entry.discards.forEach((key, index) => void this.addDiscard(entry.seat, key, index, false));
    }
    this.showPond(payload);
    // A bot's fish lies in its claims lane with the pile only.
    for (const entry of payload.table) this.reconcileMelds(entry, false, payload);
    this.markThrower(payload);
    this.keepLift();
    requestRender();
  }

  /** Frame the zoomed view on the rows or the pile; the pads tint the rows only. */
  showPond(payload: StatePayload): void {
    if (this.pilePoses === null) {
      setPondCounts(payload.table.map((entry) => entry.discards.length));
    } else {
      setPondReach(pileReach([...this.pilePoses.values()].flat()));
    }
    for (const seat of SEATS) {
      const state = this.seats[seat];
      if (state?.pad) state.pad.visible = this.pilePoses === null;
    }
  }

  rel(seat: Seat): number {
    return (SEATS.indexOf(seat) - SEATS.indexOf(this.me) + 4) % 4;
  }

  frameOf(seat: Seat): THREE.Group {
    return this.frames[this.rel(seat)]!;
  }

  /** Where a seat sounds from: the side you hear it on, and how far off it is. */
  ear(seat: Seat): { pan: number; far: number } {
    const rel = this.rel(seat);
    return { pan: rel === 1 ? 0.55 : rel === 3 ? -0.55 : 0, far: rel === 0 ? 0 : rel === 2 ? 1 : 0.5 };
  }

  /* ------------------------------------------------------- whole table */

  clear(): void {
    for (const frame of this.frames) frame.clear();
    this.handGroup.clear();
    this.hand = [];
    this.carried = null;
    this.sorting = false;
    this.lifted = null;
    this.raised.clear();
    this.thrown = null;
    this.clearMarks();
    this.seats = {};
    this.endRound();
    for (const seat of SEATS) {
      const state: SeatState = {
        discards: [],
        callCount: 0,
        backs: -1,
        row: new THREE.Group(),
        melds: new THREE.Group(),
        meldsKey: "",
        pad: flatPlate(pondPad(), padMaterials.other, 0.35, 0.008),
      };
      this.seats[seat] = state;
      this.frameOf(seat).add(state.pad, state.row, state.melds);
    }
    this.plate = null;
    this.sideways = {};
    this.sticks = new Map();
    this.wall = null;
  }

  /**
   * A new hand: clear the table and build its wall. A `closed` wall still
   * stands whole (the opening lifts the break stack with `breakWall`).
   */
  startHand(payload: StatePayload, { closed = false }: { closed?: boolean } = {}): void {
    this.me = payload.seat;
    this.handId = `${payload.game}:${payload.view.handNumber}`;
    this.clear();
    this.buildWall(`${payload.seed}:${payload.view.handNumber}`, payload.view.dealer, { closed, style: payload.style });
  }

  /**
   * Bring the table in line with `payload`. Resolves when every animation it
   * started has finished. Returns what happened worth announcing.
   */
  async reconcile(payload: StatePayload, { animated = true }: { animated?: boolean } = {}): Promise<{ seat: Seat; kind: MeldState["kind"] }[]> {
    // A tile you are studying keeps its gold marks while the bots play; they are refreshed at the end.
    if (this.lifted === null) this.clearMarks();
    this.me = payload.seat;
    const handId = `${payload.game}:${payload.view.handNumber}`;
    if (handId !== this.handId) {
      this.startHand(payload);
      animated = false;
      sound.cue("deal");
    }
    const calls: { seat: Seat; kind: MeldState["kind"] }[] = [];
    const work: Promise<unknown>[] = [];
    const meldsGrew = new Map<Seat, MeldState>();
    for (const entry of payload.table) {
      const state = this.seat(entry.seat);
      if (entry.melds.length > state.callCount && animated) {
        const added = entry.melds[entry.melds.length - 1]!;
        meldsGrew.set(entry.seat, added);
        calls.push({ seat: entry.seat, kind: added.kind });
      }
      state.callCount = entry.melds.length;
    }

    // The wall first: where it stands decides how much lane the melds have.
    // Ordinary draws leave the open end; replacements leave the dead wall's
    // end column, the one touching the break, and go on away from it. `used` is what the loose end has given up (a tournament
    // set also lacks its eight bonus tiles).
    const w = payload.wall;
    const full = this.wall === null ? 144 : wallTileCount(this.wall.plan.stacks);
    const used = Math.max(0, w.size - w.front - (w.remaining + w.loose)) + (full - w.size);
    // The tiles at the end that are never drawn (Singapore keeps 15, S-017; Riichi's dead wall 14): marked as the player chose (#370).
    const reserve = Math.max(0, w.remaining + w.loose - w.draws);
    // Riichi has no loose pair lying on the wall: its dead wall stands where it was dealt.
    const riichi = payload.style === "riichi";
    work.push(...this.setWall(w.front, used, riichi ? 0 : w.loose, animated, reserve));
    if (riichi) work.push(...this.turnIndicators(barFacts(payload)?.indicators ?? [], animated));
    // The tiles that are dora shine (a setting); a table without dora has none.
    showDoraShine(riichi ? doraKinds(barFacts(payload)?.indicators ?? []) : []);
    this.lastPayload = payload;
    // Riichi's tile turned sideways takes more of its row: the rest of the row moves on.
    const turned = JSON.stringify(this.sideways);
    this.sideways = sidewaysAt(payload);
    this.pilePoses = this.layoutPile(payload);
    const fresh = new Set<DiscardItem>();
    for (const entry of payload.table) {
      work.push(...this.reconcileDiscards(entry, meldsGrew, animated, fresh));
    }
    work.push(...this.nudgePile(fresh, animated));
    if (JSON.stringify(this.sideways) !== turned) work.push(...this.restRows(fresh, animated));
    work.push(...this.placeSticks(payload, animated));
    // The zoomed view frames every pond, however far a fourth row has run (or the pile spreads).
    this.showPond(payload);
    for (const entry of payload.table) {
      if (entry.seat !== this.me) work.push(...this.reconcileRow(entry, animated));
      work.push(...this.reconcileMelds(entry, meldsGrew.has(entry.seat), payload, animated));
    }
    work.push(...this.reconcileHand(payload, animated));
    requestRender();
    await Promise.all(work);
    this.markThrower(payload);
    this.keepLift();
    return calls;
  }

  /** After the table moved: a lifted tile still in your hand keeps its marks (a new discard gets one); one that left drops them. */
  keepLift(): void {
    if (this.lifted === null) return;
    if (!this.hand.includes(this.lifted)) {
      this.lifted = null;
      this.clearMarks();
      return;
    }
    this.markCopies(this.lifted.key);
  }

  /* ------------------------------------------------------- discards */

  /** Tint each pond (the dealer's in coral) and lay the plate under the latest discard. */
  markThrower(payload: StatePayload): void {
    for (const entry of payload.table) this.seat(entry.seat).pad.material = entry.dealer ? padMaterials.dealer : padMaterials.other;
    this.plate?.removeFromParent();
    this.plate = null;
    const last = payload.view.lastDiscard;
    const state = last ? this.seats[last.seat] : null;
    if (last && state && state.discards.length > 0 && state.discards[state.discards.length - 1]!.key === last.tile) {
      const index = state.discards.length - 1;
      const pose = this.pilePoses?.get(last.seat)?.[index];
      if (pose === undefined) {
        this.plate = flatPlate(latestPlate(index, this.sideways[last.seat] ?? null), plateMaterial, 0.2, 0.012);
      } else {
        // Under the pile's latest tile, turned with it, so a claim can still find it.
        const local = this.pileLocal(last.seat, pose);
        const box = { x: local.x, z: local.z, width: W * DISCARD_SCALE + LATEST_MARGIN * 2, depth: H * DISCARD_SCALE + LATEST_MARGIN * 2 };
        this.plate = flatPlate(box, plateMaterial, 0.2, 0.012);
        this.plate.rotation.z = local.yaw;
      }
      this.frameOf(last.seat).add(this.plate!);
      // Opened mid-hand (a reload, a review board): the latest discard, if not yours, gets its large face.
      if (this.round.length === 0 && last.seat !== this.me) this.addRoundLayer(state.discards[state.discards.length - 1]!, last.seat);
    }
    requestRender();
  }

  reconcileDiscards(
    entry: TableSeat,
    meldsGrew: ReadonlyMap<Seat, MeldState>,
    animated: boolean,
    fresh: Set<DiscardItem> = new Set(),
  ): Promise<void>[] {
    const state = this.seat(entry.seat);
    const before = state.discards.map((item) => item.key);
    const after = entry.discards;
    const work: Promise<void>[] = [];
    const samePrefix = (length: number) => before.slice(0, length).every((key, index) => key === after[index]);

    if (after.length >= before.length && samePrefix(before.length)) {
      for (let index = before.length; index < after.length; index++) {
        work.push(this.addDiscard(entry.seat, after[index]!, index, animated && after.length - before.length <= 2));
        fresh.add(state.discards.at(-1)!);
      }
    } else if (after.length === before.length - 1 && samePrefix(after.length)) {
      const taken = state.discards.pop()!;
      this.dropRoundLayer(taken);
      const claimer = [...meldsGrew.keys()].find((seat) => seat !== entry.seat) ?? null;
      work.push(animated && claimer !== null ? this.flyToClaimer(taken.tile, claimer) : (taken.tile.removeFromParent(), Promise.resolve()));
    } else {
      for (const item of state.discards) {
        this.dropRoundLayer(item);
        item.tile.removeFromParent();
      }
      state.discards = [];
      after.forEach((key, index) => {
        work.push(this.addDiscard(entry.seat, key, index, false));
        fresh.add(state.discards.at(-1)!);
      });
    }
    return work;
  }

  addDiscard(seat: Seat, key: string, index: number, animated: boolean): Promise<void> {
    const state = this.seat(seat);
    const tile = makeTile(key);
    const { rest, land } = this.discardRest(seat, index);
    tile.scale.copy(rest.scale);
    this.frameOf(seat).add(tile);
    const item: DiscardItem = { key, tile };
    state.discards.push(item);
    if (!animated) {
      tile.position.copy(rest.position);
      tile.rotation.copy(rest.rotation);
      return Promise.resolve();
    }
    // Your throw ends the round: this round's face layers go as it leaves your hand.
    if (seat === this.me) this.endRound();
    // Thrown from the seat's hand, in an arc, turning face up as it lands.
    const fromX = seat === this.me ? this.lastThrowX * 0.45 : 0;
    const from = new THREE.Vector3(fromX, 1.4, HAND_Z - (seat === this.me ? -0.5 : 0.8));
    tile.position.copy(from);
    tile.rotation.set(seat === this.me ? -0.35 : 0.2, 0, 0);
    if (land !== null) return this.flickIntoPile(seat, item, from, rest, land);
    // The arc touches down at about 0.36 of its 0.4 s: that is when it clacks.
    sound.cue("clack", { delay: pace.scale(0.36), intensity: seat === this.me ? 1 : 0.85, ...this.ear(seat) });
    const startRotation = tile.rotation.clone();
    return animate(400, (t) => {
      const k = easeOutCubic(t);
      tile.position.lerpVectors(from, rest.position, k);
      tile.position.y += Math.sin(Math.PI * Math.min(1, t * 1.1)) * 1.4;
      tile.rotation.x = startRotation.x + (rest.rotation.x - startRotation.x) * easeInOutCubic(t);
      tile.rotation.z = startRotation.z + (rest.rotation.z - startRotation.z) * k;
    }).then(() => {
      const y = rest.position.y;
      return tween(tile.position, { y: y + 0.05 }, 60).then(() => tween(tile.position, { y }, 90));
    }).then(() => {
      // Only once the throw has landed and settled does its face layer appear.
      if (seat !== this.me) this.addRoundLayer(item, seat);
    });
  }

  /**
   * The centre pile's throw (#122): a short, low hop over the thrower's own
   * wall onto the felt, turning face up in the air, then a flick along the
   * table into the pile. The slide is the straight line `pile.ts` checked
   * tile by tile, at the tile's final turn, so it never passes through
   * another; the tiles it crashes into are knocked as it arrives
   * (`nudgePile`, timed to its arrival).
   */
  flickIntoPile(
    seat: Seat,
    item: DiscardItem,
    from: THREE.Vector3,
    rest: THREE.Object3D,
    land: { x: number; z: number },
  ): Promise<void> {
    const tile = item.tile;
    const y = rest.position.y;
    const touch = new THREE.Vector3(land.x, y, land.z);
    const startRotation = tile.rotation.clone();
    // Up and over the wall, then down almost straight onto its spot on the felt:
    // it reaches the spot early and drops the last of the way, clipping nothing.
    sound.cue("clack", { delay: pace.scale(PILE_HOP_MS / 1000), intensity: seat === this.me ? 0.9 : 0.75, ...this.ear(seat) });
    const hop = animate(PILE_HOP_MS, (t) => {
      // By the time it is low enough to touch a neighbour it is within a hair of its spot.
      const k = 1 - Math.pow(1 - t, 4);
      tile.position.x = from.x + (touch.x - from.x) * k;
      tile.position.z = from.z + (touch.z - from.z) * k;
      tile.position.y = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * PILE_HOP_APEX + t * t * y;
      tile.rotation.x = startRotation.x + (rest.rotation.x - startRotation.x) * k;
      tile.rotation.z = startRotation.z + (rest.rotation.z - startRotation.z) * k;
    });
    // Every slide leaves at the same speed and the felt's friction slows it evenly to a stop:
    // a full run takes PILE_SLIDE_MS; a run cut short stops sooner, as the same slide would.
    const run = Math.hypot(rest.position.x - touch.x, rest.position.z - touch.z);
    const slideMs = slideMsFor(run);
    return hop.then(() => {
      tile.position.copy(touch);
      tile.rotation.x = rest.rotation.x;
      tile.rotation.z = rest.rotation.z;
      // Constant deceleration: the distance covered by the full run's clock, scaled to this run.
      const full = run > 0 ? Math.min(1, run / PILE.RUN) : 1;
      const used = slideMs / PILE_SLIDE_MS;
      return animate(slideMs, (t) => {
        const clock = t * used; // where on the full run's clock this slide is
        const covered = (clock * (2 - clock)) / full; // ease-out: v falls linearly to 0 at the full run's end
        const k = Math.min(1, covered);
        tile.position.x = touch.x + (rest.position.x - touch.x) * k;
        tile.position.z = touch.z + (rest.position.z - touch.z) * k;
      });
    }).then(() => {
      tile.position.copy(rest.position);
      if (seat !== this.me) this.addRoundLayer(item, seat);
    });
  }

  /** A claimed discard flies from the heap towards the claimer and goes into the meld. */
  flyToClaimer(tile: TileObject, claimer: Seat): Promise<void> {
    tableScene.attach(tile);
    const target = this.meldTarget(claimer);
    const from = tile.position.clone();
    sound.cue("clack", { delay: pace.scale(0.33), intensity: 0.7, ...this.ear(claimer) });
    return animate(360, (t) => {
      // It lifts off before it travels, so it leaves the heap without brushing its neighbours.
      const k = easeInOutCubic(Math.max(0, (t - 0.25) / 0.75));
      tile.position.lerpVectors(from, target, k);
      tile.position.y += Math.sin(Math.PI * t) * 1.4;
      tile.scale.setScalar(DISCARD_SCALE * (1 - 0.3 * k));
    }).then(() => void tile.removeFromParent());
  }

  /* ------------------------------------------------------- opponents */

  /** An opponent's concealed hand, standing at the table's edge, backs towards you. */
  reconcileRow(entry: TableSeat, animated: boolean): Promise<void>[] {
    const state = this.seat(entry.seat);
    const grewBy = entry.handCount - state.backs;
    if (grewBy === 0) return [];
    state.backs = entry.handCount;
    const row = state.row;
    row.clear();
    const work: Promise<void>[] = [];
    const start = -((entry.handCount - 1) / 2) * (W + GAP);
    for (let index = 0; index < entry.handCount; index++) {
      const tile = makeTile(null);
      tile.position.set(start + index * (W + GAP), H / 2, HAND_Z);
      row.add(tile);
      if (animated && grewBy === 1 && index === entry.handCount - 1) {
        tile.position.y += 0.9;
        work.push(tween(tile.position, { y: H / 2 }, 220, easeOutCubic));
        sound.cue("draw", { delay: pace.scale(0.03), ...this.ear(entry.seat) });
      }
    }
    return work;
  }

  /** The groups a seat has laid out: its bonus tiles first, then its melds in order. */
  exposedGroups(entry: TableSeat, called = false): GroupPiece[][] {
    // The bonus tiles lie face up; a collected Bouquet's four lie face down beside them (Companion p. 63).
    const bonus: GroupPiece[] = [
      ...bonusTiles(entry).map((key) => ({ key, faceUp: true })),
      ...(entry.collected ?? []).map(() => ({ key: null, faceUp: false })),
    ];
    const groups = bonus.length > 0 ? [bonus] : [];
    if (called) return [...groups, ...entry.melds.map((meld) => shapedMeld(meld, entry.seat).pieces)];
    return [...groups, ...entry.melds.map((meld) => meldTiles(meld, 1))];
  }

  /**
   * Every seat's melds and bonus tiles, face up in its own wall's lane: from
   * the table corner on its left, each new meld to the right of the last.
   * With the pile, a bot that has shown its fish has a fish next, in one more
   * slot of the lane (the console that shows it in rows is put away then).
   */
  reconcileMelds(entry: TableSeat, fresh: boolean, payload: StatePayload, animated = false): Promise<void>[] {
    const state = this.seat(entry.seat);
    // A bonus tile just set out (Singapore's animals and flowers too) drops in with a little bounce, so it is seen arriving.
    const shownBonus = state.bonusShown ?? new Set<string>();
    const bonusNow = bonusTiles(entry);
    const bonusNew = new Set(animated ? bonusNow.filter((key) => !shownBonus.has(key)) : []);
    state.bonusShown = new Set(bonusNow);
    const called = styleUi(payload.style).calledMelds;
    const groups = this.exposedGroups(entry, called);
    const rel = this.rel(entry.seat);
    const fishing = discardLayout.pile && rel !== 0 && payload.view.fishing.some((item) => item.seat === entry.seat);
    // Your own lane may hang rows below its camera line, on the felt your hand leaves free: how far depends on the hand you hold
    // after this many claims (not the tiles in it this moment, which would shift the melds with every draw) and on the screen.
    const handLeft = rel === 0 ? Math.round(handLeftOf(handTiles(entry.melds.length)) * 10) / 10 : undefined;
    const key = JSON.stringify([groups, fishing, this.wall?.extent[rel] ?? WALL_STACKS, this.wall?.plan.stacks, handLeft]);
    if (key === state.meldsKey) return [];
    const fishNew = fishing && !state.fishShown;
    state.fishShown = fishing;
    state.meldsKey = key;
    state.melds.clear();
    if (groups.length === 0 && !fishing) return [];
    const work: Promise<void>[] = [];
    const bonusFirst = bonusTiles(entry).length > 0 || (entry.collected?.length ?? 0) > 0;
    const offset = bonusFirst ? 1 : 0;
    const kongs = called ? [] : entry.melds.flatMap((meld, index) => (meld.kind === "kong" ? [index + offset] : []));
    // Riichi lays each set by its shape; a bonus group (none in Riichi) is a plain row.
    const shapes = called ? [...(bonusFirst ? [undefined] : []), ...entry.melds.map((meld) => shapedMeld(meld, entry.seat).shape)] : [];
    const sizes = groups.map((group) => group.length);
    if (fishing) sizes.push(2); // the fish takes two tiles' room
    const walls = this.wall?.plan.stacks ?? EVEN_WALLS;
    const { scale, tiles } = meldLayout(sizes, this.wall?.extent[rel] ?? WALL_STACKS, entry.handCount, { bonusFirst, rel, kongs, shapes, walls, ...(handLeft === undefined ? {} : { handLeft }) });
    for (const place of tiles) {
      if (place.group === groups.length) {
        if (place.index === 1) continue;
        const fish = makeFishMarker(scale);
        // Centred on its two slots, standing just above the felt.
        fish.position.set(place.x + ((W + GAP) * scale) / 2, (W * scale * 1.25) / 2 + 0.05, place.z);
        state.melds.add(fish);
        if (fishNew) {
          const { x, y } = fish.scale;
          fish.scale.set(x * 0.01, y * 0.01, 1);
          work.push(tween(fish.scale, { x, y }, 320, easeOutBack));
        }
        continue;
      }
      const piece = groups[place.group]![place.index]!;
      const tile = makeTile(piece.key);
      if (piece.faceUp) poseFaceUp(tile, place.x, place.z, place.group * 5 + place.index, scale);
      else poseFaceDown(tile, place.x, (D / 2) * scale, place.z, scale);
      if (place.turned) tile.rotation.z += Math.PI / 2; // a called tile lies sideways, as a riichi discard does
      tile.position.y += place.level * D * scale; // the fourth tile of a kong rests on the middle one
      state.melds.add(tile);
      if (fresh && place.group === groups.length - 1) {
        const y = tile.position.y;
        tile.position.y = y + 1.6;
        work.push(tween(tile.position, { y }, 300, easeOutBack));
      } else if (bonusFirst && place.group === 0 && piece.key !== null && bonusNew.has(piece.key)) {
        const y = tile.position.y;
        const { x, z } = tile.scale;
        tile.position.y = y + 2.4;
        tile.scale.set(x * 1.45, tile.scale.y, z * 1.45);
        work.push(tween(tile.position, { y }, 420, easeOutBack), tween(tile.scale, { x, z }, 520, easeOutBack));
      }
    }
    // The dropping tiles first meet the felt at about 0.45 of their 0.3 s.
    if (fresh && groups.length > 0) sound.cue("meld", { delay: pace.scale(0.135), count: groups.at(-1)!.length, ...this.ear(entry.seat) });
    return work;
  }

  /** The screen changed shape: your hand reaches over a different part of the felt, so your lane may need laying again. */
  refreshOwnMelds(): void {
    const payload = this.lastPayload;
    if (payload === null || this.handId === null) return;
    const entry = payload.table.find((item) => item.seat === this.me);
    if (entry !== undefined && this.seats[entry.seat] !== undefined) this.reconcileMelds(entry, false, payload);
  }

  /** The centre of every laid-out meld and bonus tile, in table space, with its seat's `rel` (for the claims tap). */
  claimTiles(): { rel: number; x: number; z: number }[] {
    const found: { rel: number; x: number; z: number }[] = [];
    const at = new THREE.Vector3();
    for (const seat of SEATS) {
      const state = this.seats[seat];
      if (state === undefined) continue;
      const rel = this.rel(seat);
      for (const tile of state.melds.children) {
        tile.getWorldPosition(at);
        found.push({ rel, x: at.x, z: at.z });
      }
    }
    return found;
  }

  /** Where a seat's newest meld lands, in table space: the end of its lane. */
  meldTarget(seat: Seat): THREE.Vector3 {
    const state = this.seats[seat];
    const count = Math.max(1, state?.callCount ?? 1);
    const place = meldLayout(new Array(count).fill(3), this.wall?.extent[this.rel(seat)] ?? WALL_STACKS, 8, { rel: this.rel(seat), walls: this.wall?.plan.stacks ?? EVEN_WALLS }).tiles.at(-1)!;
    return this.frameOf(seat).localToWorld(new THREE.Vector3(place.x, 1.2, place.z));
  }

  /* ------------------------------------------------------- marks */

  /** Gold-mark every identical tile already open on the table (discards, melds), never your own hand. */
  markCopies(key: string): void {
    const found: THREE.Object3D[] = [];
    for (const seat of SEATS) {
      const state = this.seat(seat);
      // A tile under a round layer is marked on the layer, which hides it.
      for (const item of state.discards) if (item.key === key) found.push(item.layer?.visible ? item.layer : item.tile);
      for (const tile of state.melds.children) if (tile.userData.key === key) found.push(tile);
    }
    // The very same tiles are already marked (the table moved but nothing changed for this tile): leave the glow breathing.
    const same = found.length === this.marked.length && found.every((tile) => this.marked.some((frame) => frame.parent === tile));
    if (same && found.length > 0) return;
    this.clearMarks();
    if (found.length === 0) return;
    for (const tile of found) this.marked.push(markTile(tile as TileObject));
    const id = ++this.markId;
    // Flash in, then keep breathing for as long as the tile stays selected.
    const SPAN = 600000;
    animate(SPAN, (t) => {
      if (this.markId !== id) return false;
      const ms = t * SPAN;
      const intro = Math.min(1, ms / 160);
      const breath = 0.5 + 0.5 * Math.cos((ms / 900) * Math.PI * 2);
      markMaterial.opacity = intro * (0.85 + 0.15 * breath);
      markFillMaterial.opacity = intro * (0.3 + 0.16 * breath);
      markHaloMaterial.opacity = intro * (0.35 + 0.45 * breath);
    }, { fixed: true });
  }

  clearMarks(): void {
    this.markId++;
    for (const frame of this.marked) frame.removeFromParent();
    this.marked = [];
    requestRender();
  }

  /** Where a seat sits, for placing call-outs: a point on the table in world space. */
  seatPoint(seat: Seat): THREE.Vector3 {
    const point = new THREE.Vector3(0, 1.5, this.rel(seat) === 0 ? WALL_R - 1.6 : HAND_Z - 2.6);
    return this.frameOf(seat).localToWorld(point);
  }
}

/** The board's wall, hand and round-layer methods live in their own modules. */
export interface Board extends StickMethods, WallMethods, HandMethods, RoundMethods, ClaimMethods {}
type WallMethods = typeof wallMethods;
type StickMethods = typeof stickMethods;
type HandMethods = typeof handMethods;
type RoundMethods = typeof roundMethods;
type ClaimMethods = typeof claimMethods;

Object.assign(Board.prototype, stickMethods, wallMethods, handMethods, roundMethods, claimMethods);
