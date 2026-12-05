/**
 * The riichi stick on the 3D table: a seat in riichi has put its 1,000-point
 * stick (a tenbou: ivory, one red dot) in the slot on its edge of the console
 * (`stage.ts` paints the four slots at a Riichi table). It is set down once
 * the declaring discard has stood: it arcs in from the seat's hand over the
 * table, turning flat as it falls, lands with a clack, a bounce and a ring of
 * light spreading across the console. Methods of `Board` (see board.ts),
 * which installs them on its prototype; `this` is the board.
 */

import * as THREE from "three";
import { RIICHI_STICK, CONSOLE_TOP, STICK_SLOT } from "./layout.ts";
import { TABLE, roundedRect } from "./tiles.ts";
import { animate, easeInOutCubic, easeOutCubic, requestRender, sleep, tween } from "./stage.ts";
import { pace } from "./pace.ts";
import { sound } from "./sound.ts";
import { tenbouBody, tenbouDots, type DotTone, type TenbouBody, type TenbouLook } from "./tenbou.ts";
import { tenbouLook } from "./tenbou-look.ts";
import type { Seat, StatePayload } from "engine";
import type { Board } from "./board.ts";

const SEATS: readonly Seat[] = ["E", "S", "W", "N"];

const BODY_COLOUR: Readonly<Record<TenbouBody, number>> = { ivory: 0xf6f2e6, red: 0xd8362c, yellow: 0xf2d21b, blue: 0x2447c9, green: 0x1fa650 };
const DOT_COLOUR: Readonly<Record<DotTone, number>> = { black: 0x1b1b1b, red: 0xd9282a, white: 0xffffff, orange: 0xe0561a, dark: 0x3b3d3a };
const bodies = new Map<TenbouBody, THREE.MeshStandardMaterial>();
const marks = new Map<DotTone, THREE.MeshStandardMaterial>();
let bar: THREE.ExtrudeGeometry | null = null;
let disc: THREE.CircleGeometry | null = null;
/** The dots are drawn a little larger than the real ones: a stick on the table is small on screen. */
const DOT_BOOST = 1.25;

function bodyMaterial(colour: TenbouBody): THREE.MeshStandardMaterial {
  let material = bodies.get(colour);
  if (material === undefined) {
    material = new THREE.MeshStandardMaterial({ color: BODY_COLOUR[colour], roughness: 0.34, metalness: 0.02 });
    bodies.set(colour, material);
  }
  return material;
}

function markMaterial(tone: DotTone): THREE.MeshStandardMaterial {
  let material = marks.get(tone);
  if (material === undefined) {
    material = new THREE.MeshStandardMaterial({ color: DOT_COLOUR[tone], roughness: 0.4, ...(tone === "red" ? { emissive: 0x4a0707 } : {}) });
    marks.set(tone, material);
  }
  return material;
}

/**
 * A point stick (tenbou) lying along x (the console edge) with its centre at the origin and its underside on y = 0: a rounded bar in the body
 * colour of its value in the look, and the dots of the real stick on its top (`tenbou.ts`, never a number). The riichi stick is the 1,000.
 */
export function makeStick(value = 1000, look: TenbouLook = "classic"): THREE.Group {
  const { length, width, thick } = RIICHI_STICK;
  bar ??= new THREE.ExtrudeGeometry(roundedRect(length, width, width * 0.34), {
    depth: thick - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 6,
  });
  disc ??= new THREE.CircleGeometry(1, 28);
  const group = new THREE.Group();
  // The extrusion runs along +z from the shape's plane; laid flat it rises along y, the shape's y running along -z (its width).
  const body = new THREE.Mesh(bar, bodyMaterial(tenbouBody(value, look)));
  body.rotation.x = -Math.PI / 2;
  body.position.y = 0.02;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const top = thick + 0.003;
  for (const dot of tenbouDots(value, look, length / width)) {
    const mark = new THREE.Mesh(disc, markMaterial(dot.tone));
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(dot.u * width, top, dot.v * width);
    mark.scale.setScalar(dot.r * width * DOT_BOOST);
    group.add(mark);
  }
  return group;
}

/** A soft pool of gold light, one texture for every stick's halo. */
let haloTexture: THREE.CanvasTexture | null = null;
function halo(): THREE.Mesh {
  if (haloTexture === null) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 32;
    const context = canvas.getContext("2d")!;
    const gradient = context.createRadialGradient(64, 16, 2, 64, 16, 60);
    gradient.addColorStop(0, "rgba(255, 214, 110, 0.95)");
    gradient.addColorStop(0.45, "rgba(255, 150, 70, 0.4)");
    gradient.addColorStop(1, "rgba(255, 120, 60, 0)");
    context.save();
    context.scale(1, 0.26);
    context.fillStyle = gradient;
    context.fillRect(0, -40, 128, 160);
    context.restore();
    haloTexture = new THREE.CanvasTexture(canvas);
  }
  const material = new THREE.MeshBasicMaterial({ map: haloTexture, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(RIICHI_STICK.length * 1.5, RIICHI_STICK.width * 4.5), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  mesh.renderOrder = 3;
  return mesh;
}

/** How strongly a stick in its slot glows: the seat is in riichi. */
const HALO_OPACITY = 0.55;

const rippleMaterial = () => new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });

export const stickMethods = {
  /**
   * Put each seat's stick in its slot: a seat in riichi has one, as the engine
   * says (`styleTable.riichi`, once the declaring discard has stood). A new
   * one flies in (`animated`); the others are already there.
   */
  placeSticks(payload: StatePayload, animated: boolean): Promise<void>[] {
    if (payload.style !== "riichi") return [];
    const inRiichi = new Set(Object.keys((payload.view.styleTable?.riichi ?? {}) as object));
    const work: Promise<void>[] = [];
    for (const seat of SEATS) {
      const have = this.sticks.get(seat);
      if (!inRiichi.has(seat)) {
        if (have !== undefined) {
          have.removeFromParent();
          this.sticks.delete(seat);
        }
        continue;
      }
      if (have !== undefined) continue;
      const stick = makeStick(1000, tenbouLook.id);
      const glow = halo();
      stick.add(glow);
      const rest = new THREE.Vector3(0, CONSOLE_TOP, STICK_SLOT.z);
      stick.position.copy(rest);
      this.sticks.set(seat, stick);
      const frame = this.frameOf(seat);
      if (!animated) {
        (glow.material as THREE.MeshBasicMaterial).opacity = HALO_OPACITY;
        frame.add(stick);
        continue;
      }
      stick.visible = false;
      frame.add(stick);
      work.push(this.dropStick(seat, stick, rest));
    }
    return work;
  },

  /** The look of the set was changed in Settings: every stick on the table is made again in it, already in its slot. */
  restyleSticks(payload: StatePayload): void {
    for (const stick of this.sticks.values()) stick.removeFromParent();
    this.sticks.clear();
    void this.placeSticks(payload, false);
    requestRender();
  },

  /** The declaration's moment: the stick comes in from the seat's hand, over the table, and settles in its slot. */
  async dropStick(seat: Seat, stick: THREE.Group, rest: THREE.Vector3): Promise<void> {
    // The discard it came with lands first.
    await sleep(pace.scale(460));
    if (stick.parent === null) return;
    const mine = seat === this.me;
    const from = new THREE.Vector3(mine ? 1.2 : 0.6, 2.6, TABLE.HAND_Z - 2.2);
    stick.visible = true;
    stick.position.copy(from);
    stick.rotation.set(0.55, mine ? -0.5 : 0.4, 0.25);
    requestRender();
    const start = stick.rotation.clone();
    await animate(560, (t) => {
      const k = easeOutCubic(t);
      stick.position.lerpVectors(from, rest, k);
      // Over the pond and the rows' tiles: up and over, then down onto the console.
      stick.position.y += Math.sin(Math.PI * Math.min(1, t * 1.05)) * 3.6;
      const turn = easeInOutCubic(t);
      stick.rotation.set(start.x * (1 - turn), start.y * (1 - turn), start.z * (1 - turn));
    });
    stick.position.copy(rest);
    stick.rotation.set(0, 0, 0);
    sound.cue("clack", { intensity: 1, ...this.ear(seat) });
    sound.cue("riichiLand", { own: mine, ...this.ear(seat) });
    await tween(stick.position, { y: rest.y + 0.14 }, 70, easeOutCubic);
    const settle = tween(stick.position, { y: rest.y }, 110, easeOutCubic);
    this.stickRipple(seat, rest);
    // The slot lights as the stick settles, and stays lit: this seat is in riichi.
    const glow = stick.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh && (child.material as THREE.Material).transparent === true);
    if (glow !== undefined) void tween(glow.material as unknown as Record<string, number>, { opacity: HALO_OPACITY }, 420, easeOutCubic);
    await settle;
  },

  /** A ring of light that spreads from the stick across the console and fades, once. */
  stickRipple(seat: Seat, at: THREE.Vector3): void {
    const material = rippleMaterial();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, CONSOLE_TOP + 0.02, at.z);
    ring.renderOrder = 4;
    this.frameOf(seat).add(ring);
    void animate(620, (t) => {
      const k = easeOutCubic(t);
      const scale = 0.5 + k * 3.4;
      ring.scale.set(scale, scale, 1);
      material.opacity = 0.8 * (1 - t);
      if (t >= 1) {
        ring.removeFromParent();
        ring.geometry.dispose();
        material.dispose();
      }
    });
  },
} satisfies ThisType<Board>;
