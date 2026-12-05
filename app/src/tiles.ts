/**
 * Tile models: a rounded ivory front, a lacquered coloured back, and the face
 * printed on top (the chosen set's art from `assets/faces/<set>/` plus a
 * corner index).
 *
 * One unit is a tile's width. A tile's local frame has its face towards +z and
 * the top of the face towards +y; callers turn it to stand, lie or face down.
 */

import * as THREE from "three";

import { D, H, TABLE, W } from "./layout.ts";
import { faceScaleFor } from "./face-scale.ts";
import { tileNumbers } from "./tile-numbers.ts";
import type { FaceSetSwatch, Ground } from "./appearance.ts";

/** A tile on the table: a group of meshes, its face key in `userData.key` (null: face down). */
export type TileObject = THREE.Group;

export { D, H, TABLE, W };
const FRONT = 0.5;
const RADIUS = 0.12;
const BEVEL = 0.04;

const ivory = new THREE.MeshPhysicalMaterial({
  color: 0xf1efe9,
  roughness: 0.36,
  clearcoat: 0.3,
  clearcoatRoughness: 0.3,
});
const lacquer = new THREE.MeshPhysicalMaterial({
  color: 0x7fc2e4,
  roughness: 0.3,
  clearcoat: 0.8,
  clearcoatRoughness: 0.18,
});

/* The wall's reserve, dimmed (#370): the same tile in darker copies of the two
   materials, which follow the dress (`dressTiles`). */
const DIM = 0.55;
const dimIvory = ivory.clone();
const dimLacquer = lacquer.clone();
function dimFollow(): void {
  dimIvory.color.copy(ivory.color).multiplyScalar(DIM);
  dimLacquer.color.copy(lacquer.color).multiplyScalar(DIM);
}
dimFollow();

/** Show a tile made by `makeTile` dimmed or plain. */
export function dimTile(tile: TileObject, dim: boolean): void {
  if (tile.userData.dim === dim || (!dim && tile.userData.dim === undefined)) return;
  tile.userData.dim = dim;
  const [front, back] = tile.children as THREE.Mesh[];
  front!.material = dim ? dimIvory : ivory;
  back!.material = dim ? dimLacquer : lacquer;
}

/** The face set the art comes from (an entry of FACE_SETS in appearance.js). */
let faceSet: Pick<FaceSetSwatch, "id" | "winds" | "frame" | "index" | "redFives"> = { id: "riichi", winds: "#141414", frame: "#2a5fa8", index: "#1d2a44", redFives: true };
/** The front's colour: the halo round the corner index, so it reads over the art. */
let halo = "#f1efe9";

/**
 * Dress every tile at once (Settings, Style): `back` and `front` are hex
 * colours for the lacquered back and the face; `faces` is the face set whose
 * art lies over the front. A new set or front repaints every face in place.
 */
export function setTileLook({
  back,
  front,
  ground,
  faces,
}: {
  back?: string;
  front?: string;
  ground?: Ground;
  faces?: FaceSetSwatch;
}): void {
  if (back !== undefined) lacquer.color.set(back);
  let repaint = false;
  if (ground !== undefined) setLayerGround(ground);
  if (front !== undefined) {
    ivory.color.set(front);
    // The large discard's card is the tile's own front, so light ink stays on a dark ground.
    layerCard.color.set(front);
    repaint = front !== halo;
    halo = front;
  }
  dimFollow();
  if (faces !== undefined && faces.id !== faceSet.id) {
    faceSet = faces;
    // The old set's pictures are no longer needed; the new set's load through the same cache.
    for (const url of faceImages.keys()) if (!url.includes(`/faces/${faces.id}/`)) faceImages.delete(url);
    repaint = true;
  }
  if (repaint) repaintFaces();
}

export function roundedRect(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

/** A rounded slab of the given thickness, centred on the origin, face at +z. */
function slab(depth: number): THREE.ExtrudeGeometry {
  const core = depth - 2 * BEVEL;
  const geometry = new THREE.ExtrudeGeometry(roundedRect(W - 2 * BEVEL, H - 2 * BEVEL, RADIUS - BEVEL), {
    depth: core,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 3,
    curveSegments: 5,
  });
  geometry.translate(0, 0, -core / 2);
  return geometry;
}

const frontGeometry = slab(FRONT);
frontGeometry.translate(0, 0, D / 2 - FRONT / 2);
const backGeometry = slab(D - FRONT);
backGeometry.translate(0, 0, -D / 2 + (D - FRONT) / 2);
const faceGeometry = new THREE.PlaneGeometry(W * 0.92, H * 0.92);
faceGeometry.translate(0, 0, D / 2 + 0.004);

/* --------------------------------------------------------- faces */

const FACE_W = 300;
const FACE_H = Math.round(FACE_W * (H / W));
/** How much larger than FACE_W x FACE_H the faces are painted on this screen (`face-scale.ts`). */
let faceScale = 1;

/**
 * How long the faces take: each face is an SVG fetched,
 * decoded and painted into its own canvas texture. `requested` and `painted`
 * count faces; `firstAt` and `lastAt` are page times (ms since navigation) of
 * the first request and the last face painted; `paintMs` adds up the time each
 * face spent from its request to painted, so it counts overlapping work twice.
 */
const faceTiming = { requested: 0, painted: 0, firstAt: null as number | null, lastAt: null as number | null, paintMs: 0 };

/** What the faces have cost so far (the debug handle shows it; `scripts/smoke.ts` prints it). */
export function faceStats(): Readonly<typeof faceTiming> {
  return { ...faceTiming };
}
const faceMaterials = new Map<string, THREE.MeshPhysicalMaterial>();

/* A face is painted two ways: for the tiles of your own hand and for every other tile (discards, melds, the
   walls), because the "Hand" tile-numbers choice numbers only the first. Materials and canvases are kept by
   this id: the key, with a "*" in front for your hand. */
function faceId(key: string, inHand: boolean): string {
  return inHand ? `*${key}` : key;
}
function faceOf(id: string): { key: string; inHand: boolean } {
  return id.startsWith("*") ? { key: id.slice(1), inHand: true } : { key: id, inHand: false };
}

/* The dora shine (Riichi): the faces of the tiles that are dora carry a soft gold glint that sweeps across them. Every
   face material has the same small shader addition; `uShine` is 1 on the dora kinds and 0 elsewhere, so a shared face
   (hand, ponds, melds, wall, the phone's layers) shines wherever it lies. It sweeps from the top left to the bottom right, taking `SHINE_SWEEP` of each
   `SHINE_PERIOD` seconds and rests in between; `dora-shine-run.ts` drives the clock and only draws during the sweep. */
export const SHINE_PERIOD = 2;
export const SHINE_SWEEP = 0.5;
/** The shared clock (seconds) the shader reads. */
export const shineClock = { value: 0 };
const shineGate = { value: 1 };
let shineKinds: ReadonlySet<string> = new Set();
let shineOn = false;

/** The plain key a face stands for (a red five is its five), the kind a dora counts by. */
function kindOfFace(key: string): string {
  return /^[bco]0$/.test(key) ? `${key[0]}5` : key;
}

/** A red five (akadora) always shines, as the dora do; shineKinds holds only the indicator-made dora. */
function shineValue(key: string): number {
  if (!shineOn || shineKinds.size === 0) return 0;
  return shineKinds.has(kindOfFace(key)) || /^[bco]0$/.test(key) ? 1 : 0;
}

/** Which kinds shine now (plain keys, e.g. "o4", "wE") and whether the shine is on; every shared face follows at once. */
export function setShine(kinds: Iterable<string>, on: boolean): void {
  shineKinds = new Set(kinds);
  shineOn = on;
  for (const [id, material] of faceMaterials) {
    const uniform = material.userData.uShine as { value: number } | undefined;
    if (uniform !== undefined) uniform.value = shineValue(faceOf(id).key);
  }
}

/** Whether any face shines now: the dora are known (the red fives shine with them, so a table with the shine on and a dora shows both). */
export function shining(): boolean {
  return shineOn && shineKinds.size > 0;
}

/** Calm the sweep (reduced motion): the faces keep only their faint warm tint. */
export function setShineStill(still: boolean): void {
  shineGate.value = still ? 0 : 1;
}

function addShine(material: THREE.MeshPhysicalMaterial, key: string): void {
  const uShine = { value: shineValue(key) };
  material.userData.uShine = uShine;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShine = uShine;
    shader.uniforms.uShineClock = shineClock;
    shader.uniforms.uShineGate = shineGate;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uShine;\nuniform float uShineClock;\nuniform float uShineGate;\nvoid main() {")
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        if (uShine > 0.5) {
          float cycle = fract(uShineClock / ${SHINE_PERIOD.toFixed(2)});
          float run = clamp(cycle / ${SHINE_SWEEP.toFixed(2)}, 0.0, 1.0) * step(cycle, ${SHINE_SWEEP.toFixed(2)}) * uShineGate;
          float along = (vMapUv.x + (1.0 - vMapUv.y) * 1.36) / 2.36;
          float centre = mix(-0.25, 1.25, run);
          float band = smoothstep(0.2, 0.0, abs(along - centre)) * step(0.001, run);
          // A faint warm rim all the time, and a gold glint across the face while it sweeps. The face art is transparent over
          // the ivory (the tile shows through), so the gold is laid over the whole face and not only over the print.
          vec2 inset = min(vMapUv, 1.0 - vMapUv);
          float rim = smoothstep(0.07, 0.0, min(inset.x * 0.7, inset.y * 0.5));
          float amount = clamp(0.05 + rim * 0.22 + band * 0.5, 0.0, 0.7) * uShine;
          float alpha = amount + gl_FragColor.a * (1.0 - amount);
          vec3 glint = mix(vec3(1.0, 0.84, 0.42), vec3(1.0, 0.98, 0.9), band);
          vec3 premult = glint * amount + gl_FragColor.rgb * gl_FragColor.a * (1.0 - amount);
          gl_FragColor = vec4(premult / max(alpha, 0.0001), alpha);
        }`,
      );
  };
  material.customProgramCacheKey = () => "face-shine";
}
const faceCanvases = new Map<string, { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }>();
let anisotropy = 1;
let onFacePainted: () => void = () => {};

export function initTiles(renderer: THREE.WebGLRenderer, painted: () => void): void {
  anisotropy = renderer.capabilities.getMaxAnisotropy();
  onFacePainted = painted;
  faceScale = faceScaleFor({
    width: window.screen?.width ?? window.innerWidth,
    height: window.screen?.height ?? window.innerHeight,
    pixelRatio: window.devicePixelRatio || 1,
    maxTexture: renderer.capabilities.maxTextureSize,
  });
}

/** Corner index: the rank for suits, the wind's letter, the dragon's letter (R, G or W).
 * Flowers and seasons print their own number and character, as on a real set.
 * None at all when the player has turned tile numbers off. */
function indexFor(key: string, inHand: boolean): { text: string; colour: string } | null {
  if (!tileNumbers.shows(inHand)) return null;
  if (/^[bco][1-9]$/.test(key)) return { text: key[1]!, colour: faceSet.index };
  if (/^[bco]0$/.test(key)) return { text: "5", colour: "#c8201c" };
  if (key.startsWith("w")) return { text: key[1]!, colour: faceSet.winds ?? faceSet.index };
  if (/^d[RGW]$/.test(key)) return { text: key[1]!, colour: faceSet.index };
  return null;
}

/** Every face picture loaded so far, kept: holding the decoded image in the page means the
 * button and claim-sheet chips (plain <img> of the same URL) show at once, with no trip back
 * through the service worker. A failed load is dropped so the next ask tries again. */
const faceImages = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  let loading = faceImages.get(url);
  if (loading === undefined) {
    loading = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image(300, 400);
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    }).then(async (image) => {
      await image.decode().catch(() => {});
      return image;
    });
    loading.catch(() => faceImages.delete(url));
    faceImages.set(url, loading);
  }
  return loading;
}

/** The latest paint asked of each canvas: an older one that finishes later draws nothing. */
const paintTurns = new WeakMap<HTMLCanvasElement, number>();

async function paintFace(canvas: HTMLCanvasElement, id: string): Promise<void> {
  const { key, inHand } = faceOf(id);
  const turn = (paintTurns.get(canvas) ?? 0) + 1;
  paintTurns.set(canvas, turn);
  const set = faceSet;
  // A red five (Riichi) is drawn by the Riichi sets; the other set uses the plain five's art, tinted red below.
  const red = /^[bco]0$/.test(key) && !set.redFives;
  const image = key === "dW" && set.frame !== null ? null : await loadImage(`assets/faces/${set.id}/${red ? `${key[0]}5` : key}.svg`);
  if (paintTurns.get(canvas) !== turn) return;
  const context = canvas.getContext("2d")!;
  context.setTransform(faceScale, 0, 0, faceScale, 0, 0);
  const index = indexFor(key, inHand);
  // The art is always centred on the face. With numbers on it shrinks about its
  // centre to leave the top-left corner to a large index, the same for every
  // tile that has one; flowers, seasons and animals print no index and fill the face.
  const clean = !tileNumbers.shows(inHand) || key.startsWith("f") || key.startsWith("s") || key.startsWith("a");
  const box = clean ? { x: 6, y: 6, w: 288, h: 384 } : { x: 38, y: 50, w: 224, h: 300 };
  context.clearRect(0, 0, FACE_W, FACE_H);
  if (image === null) {
    // The art leaves the white dragon blank: draw its frame, as on a real set.
    context.strokeStyle = set.frame ?? set.index;
    context.lineWidth = 16;
    context.beginPath();
    context.roundRect(box.x + 36, box.y + 40, box.w - 72, box.h - 80, 18);
    context.stroke();
    context.lineWidth = 5;
    context.beginPath();
    context.roundRect(box.x + 58, box.y + 62, box.w - 116, box.h - 124, 10);
    context.stroke();
  } else {
    context.drawImage(image, box.x, box.y, box.w, box.h);
    if (red) {
      // Only the drawn ink takes the colour: the tint lands where the art already is.
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = "rgba(214, 28, 24, 0.62)";
      context.fillRect(0, 0, FACE_W, FACE_H);
      context.globalCompositeOperation = "source-over";
    }
    if (key.startsWith("w") && set.winds !== null) {
      // Winds print in black ink, like a real set; the riichi art draws them blue.
      context.globalCompositeOperation = "source-in";
      context.fillStyle = set.winds;
      context.fillRect(0, 0, FACE_W, FACE_H);
      context.globalCompositeOperation = "source-over";
    }
  }
  if (index !== null) {
    context.font = `800 72px -apple-system, "SF Pro Rounded", "Helvetica Neue", Arial, sans-serif`;
    context.textBaseline = "top";
    // An ivory halo keeps it readable wherever it meets the art.
    context.lineJoin = "round";
    context.lineWidth = 8;
    context.strokeStyle = halo;
    context.strokeText(index.text, 12, 2);
    context.fillStyle = index.colour;
    context.fillText(index.text, 12, 2);
  }
}

function faceMaterial(key: string, inHand = false): THREE.MeshPhysicalMaterial {
  const id = faceId(key, inHand);
  let material = faceMaterials.get(id);
  if (material !== undefined) return material;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(FACE_W * faceScale);
  canvas.height = Math.round(FACE_H * faceScale);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  material = new THREE.MeshPhysicalMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    roughness: 0.36,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  addShine(material, key);
  faceMaterials.set(id, material);
  faceCanvases.set(id, { canvas, texture });
  const asked = performance.now();
  faceTiming.requested += 1;
  if (faceTiming.firstAt === null) {
    faceTiming.firstAt = asked;
    performance.mark("int-maj:faces-asked");
  }
  void paintFace(canvas, id).then(() => {
    texture.needsUpdate = true;
    const now = performance.now();
    faceTiming.painted += 1;
    faceTiming.paintMs += now - asked;
    faceTiming.lastAt = now;
    if (faceTiming.painted === faceTiming.requested) {
      performance.mark("int-maj:faces-painted");
      performance.measure("int-maj:faces", "int-maj:faces-asked", "int-maj:faces-painted");
    }
    onFacePainted();
  });
  return material;
}

/** Paint every face again (tile numbers, face set or front switched): the shared textures update in place. */
function repaintFaces() {
  const painting: Promise<void>[] = [];
  for (const [id, { canvas, texture }] of faceCanvases) {
    painting.push(
      paintFace(canvas, id).then(() => {
        texture.needsUpdate = true;
      }),
    );
  }
  void Promise.all(painting).then(() => onFacePainted());
}
tileNumbers.onChange(repaintFaces);

/** Paint every face up front, so no tile ever appears blank mid-game. */
export function preloadFaces(keys: Iterable<string>): void {
  const hand = tileNumbers.mode === "hand";
  for (const key of keys) {
    faceMaterial(key);
    if (hand) faceMaterial(key, true);
  }
}

/* --------------------------------------------------------- tiles */

/* A bold gold marker laid over a tile's face: "an identical tile is here". A thick
   frame, a tint over the face, and a wider additive halo that spills past the edge
   so it reads at a glance, even on a far-away discard. */
const markOutline = roundedRect(W * 1.0, H * 1.0, RADIUS);
markOutline.holes.push(new THREE.Path(roundedRect(W * 0.74, H * 0.78, RADIUS * 0.7).getPoints(12).reverse()));
const markGeometry = new THREE.ShapeGeometry(markOutline, 8);
const markFillGeometry = new THREE.ShapeGeometry(roundedRect(W * 1.0, H * 1.0, RADIUS), 8);
const haloOutline = roundedRect(W * 1.3, H * 1.24, RADIUS * 1.6);
haloOutline.holes.push(new THREE.Path(roundedRect(W * 0.9, H * 0.94, RADIUS).getPoints(12).reverse()));
const markHaloGeometry = new THREE.ShapeGeometry(haloOutline, 8);
export const markMaterial = new THREE.MeshBasicMaterial({ color: 0xffd02a, transparent: true, depthWrite: false, opacity: 0 });
export const markFillMaterial = new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, depthWrite: false, opacity: 0 });
export const markHaloMaterial = new THREE.MeshBasicMaterial({
  color: 0xffb700,
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.AdditiveBlending,
  opacity: 0,
});

/** Put the gold marker on a tile (child named "mark"); the face stays readable under it. */
export function markTile(tile: TileObject): THREE.Group {
  const frame = new THREE.Group();
  frame.name = "mark";
  const halo = new THREE.Mesh(markHaloGeometry, markHaloMaterial);
  const ring = new THREE.Mesh(markGeometry, markMaterial);
  const fill = new THREE.Mesh(markFillGeometry, markFillMaterial);
  halo.position.z = D / 2 + 0.02;
  fill.position.z = ring.position.z = D / 2 + 0.03;
  halo.renderOrder = 4;
  fill.renderOrder = ring.renderOrder = 5;
  frame.add(halo, fill, ring);
  tile.add(frame);
  return frame;
}

/* Tiles just received in a Goulash exchange: a steady teal wash and ring,
   unlike the breathing gold of a marked copy, so the two never read alike. */
const receivedMaterial = new THREE.MeshBasicMaterial({ color: 0x2fd3c4, transparent: true, depthWrite: false, opacity: 0.95 });
const receivedFillMaterial = new THREE.MeshBasicMaterial({ color: 0x2fd3c4, transparent: true, depthWrite: false, opacity: 0.1 });
// A slim ring on the ivory border, outside the printed face (the face plane is
// 0.92 of the tile), so it never covers the art or the corner number.
const receivedOutline = roundedRect(W * 1.0, H * 1.0, RADIUS);
receivedOutline.holes.push(new THREE.Path(roundedRect(W * 0.94, H * 0.95, RADIUS * 0.85).getPoints(12).reverse()));
const receivedGeometry = new THREE.ShapeGeometry(receivedOutline, 8);

/** Mark a hand tile as just received (child named "received"). */
export function markReceived(tile: TileObject): THREE.Group {
  const frame = new THREE.Group();
  frame.name = "received";
  const ring = new THREE.Mesh(receivedGeometry, receivedMaterial);
  const fill = new THREE.Mesh(markFillGeometry, receivedFillMaterial);
  fill.position.z = ring.position.z = D / 2 + 0.03;
  fill.renderOrder = ring.renderOrder = 5;
  frame.add(fill, ring);
  tile.add(frame);
  return frame;
}

/**
 * The fish (C p. 55): an orange fish facing left, painted once on a 256 x 160
 * canvas and shared by the fish a bot shows beside its melds (`board.ts`)
 * and the fish on your hand tiles (`markFishing`).
 */
let fishCanvasTexture: THREE.CanvasTexture | null = null;
export function fishTexture(): THREE.CanvasTexture {
  if (fishCanvasTexture !== null) return fishCanvasTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const g = canvas.getContext("2d")!;
  g.translate(132, 80);
  g.scale(2.8, 2.8);
  g.lineJoin = "round";
  g.lineWidth = 3;
  g.strokeStyle = "#7a3a06";
  g.fillStyle = "#ff9a3c";
  g.beginPath();
  g.moveTo(14, 0);
  g.lineTo(36, -17);
  g.quadraticCurveTo(30, 0, 36, 17);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(-6, 0, 26, 16, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = "#1b2326";
  g.beginPath();
  g.arc(-20, -4, 3.6, 0, Math.PI * 2);
  g.fill();
  fishCanvasTexture = new THREE.CanvasTexture(canvas);
  fishCanvasTexture.colorSpace = THREE.SRGBColorSpace;
  return fishCanvasTexture;
}

/* A hand tile whose discard leaves you fishing: a small fish standing just
   above the tile's top edge, off the face, so it hides neither the art nor
   the received ring. It rides up with the tile when you lift it. */
const FISH_MARK_W = W * 0.62;
const fishMarkGeometry = new THREE.PlaneGeometry(FISH_MARK_W, FISH_MARK_W * (160 / 256));
let fishMarkMaterial: THREE.MeshBasicMaterial | null = null;

/** Mark a hand tile as one whose discard leaves you fishing (child named "fishing"). */
export function markFishing(tile: TileObject): THREE.Mesh {
  fishMarkMaterial ??= new THREE.MeshBasicMaterial({ map: fishTexture(), transparent: true, depthWrite: false });
  const fish = new THREE.Mesh(fishMarkGeometry, fishMarkMaterial);
  fish.name = "fishing";
  fish.position.set(0, H / 2 + FISH_MARK_W * 0.36, D / 2);
  fish.renderOrder = 6;
  tile.add(fish);
  return fish;
}

/**
 * A small down-arrow drawn on a canvas: a fill with a dark edge, no glow.
 * Gold marks a hand tile whose throw leaves you waiting (`markReady`); cyan,
 * the latest discard's light, the discard you could take now (`claimArrow`).
 */
const arrowMaterials = new Map<string, THREE.MeshBasicMaterial>();
function arrowMaterial(fill: string): THREE.MeshBasicMaterial {
  let material = arrowMaterials.get(fill);
  if (material === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 96;
    const g = canvas.getContext("2d")!;
    g.lineJoin = "round";
    g.lineWidth = 8;
    g.strokeStyle = fill === READY_FILL ? "rgba(58, 34, 4, 0.9)" : "rgba(6, 40, 44, 0.9)";
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(12, 10);
    g.lineTo(148, 10);
    g.lineTo(80, 86);
    g.closePath();
    g.fill();
    g.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.92, depthWrite: false });
    arrowMaterials.set(fill, material);
  }
  return material;
}

/**
 * The mark on a hand tile whose throw leaves you waiting (the waits panel's
 * preview): the gold arrow, above the tile and inside the hand's strip (its
 * headroom is HAND_LIFT + a little; a lifted tile hides its arrow,
 * board-hand.ts). Seen, not shouting.
 */
const READY_FILL = "#e9b54a";
const READY_MARK_W = W * 0.4;
const READY_MARK_H = W * 0.24;
const readyMarkGeometry = new THREE.PlaneGeometry(READY_MARK_W, READY_MARK_H);
export function markReady(tile: TileObject): THREE.Mesh {
  const mark = new THREE.Mesh(readyMarkGeometry, arrowMaterial(READY_FILL));
  mark.name = "ready";
  // The tip just clear of the tile's top edge.
  mark.position.set(0, H / 2 + 0.05 + READY_MARK_H / 2, D / 2);
  mark.renderOrder = 6;
  tile.add(mark);
  return mark;
}

/**
 * The coach's mark (`course.ts`) on a hand tile the lesson asks for: a slim
 * cyan ring on the tile's ivory border, which goes up with the tile when it
 * is lifted, and a cyan arrow over it, taller than the waits mark so the two
 * never read alike. A lifted tile's arrow would rise out of the hand's strip,
 * so it hides while the tile is up (`board-hand.ts`); the ring stays.
 */
const COACH_FILL = "#62f2ea";
const coachMarkGeometry = new THREE.PlaneGeometry(READY_MARK_W * 1.25, READY_MARK_H * 1.25);
const coachRingMaterial = new THREE.MeshBasicMaterial({ color: 0x62f2ea, transparent: true, depthWrite: false, opacity: 0.95 });
export function markCoach(tile: TileObject): THREE.Group {
  const mark = new THREE.Group();
  mark.name = "coach";
  const arrow = new THREE.Mesh(coachMarkGeometry, arrowMaterial(COACH_FILL));
  arrow.name = "coach-arrow";
  arrow.position.set(0, H / 2 + 0.08 + (READY_MARK_H * 1.25) / 2, D / 2 + 0.01);
  arrow.renderOrder = 7;
  const ring = new THREE.Mesh(receivedGeometry, coachRingMaterial);
  ring.position.z = D / 2 + 0.03;
  ring.renderOrder = 5;
  mark.add(arrow, ring);
  tile.add(mark);
  return mark;
}

/** The claim arrow's size, in the frame of the (pond-scaled) tile it points at. */
export const CLAIM_ARROW = Object.freeze({ W: W * 0.62, H: W * 0.37 });
let claimArrowMaterial: THREE.SpriteMaterial | null = null;
/**
 * The cyan arrow floating over the discard you could take, its tip down
 * towards the tile: a sprite, so it faces the camera from every seat
 * (`board-claim.ts` places and bobs it).
 */
export function claimArrow(): THREE.Sprite {
  claimArrowMaterial ??= new THREE.SpriteMaterial({ map: arrowMaterial("#62f2ea").map, transparent: true, depthWrite: false, depthTest: false });
  const arrow = new THREE.Sprite(claimArrowMaterial);
  arrow.name = "claim-arrow";
  arrow.center.set(0.5, 0); // the tip
  arrow.scale.set(CLAIM_ARROW.W, CLAIM_ARROW.H, 1);
  arrow.renderOrder = 7;
  return arrow;
}

/** The soft cyan light under the discard you could take: a round glow wider than the tile. */
let claimGlowMaterial: THREE.MeshBasicMaterial | null = null;
const claimGlowGeometry = new THREE.PlaneGeometry(W * 2.3, H * 1.9);
export function claimGlow(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  if (claimGlowMaterial === null) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(98, 242, 234, 1)");
    glow.addColorStop(0.45, "rgba(98, 242, 234, 0.7)");
    glow.addColorStop(0.75, "rgba(98, 242, 234, 0.22)");
    glow.addColorStop(1, "rgba(98, 242, 234, 0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    claimGlowMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.8, depthWrite: false });
  }
  const glow = new THREE.Mesh(claimGlowGeometry, claimGlowMaterial);
  glow.name = "claim-glow";
  glow.renderOrder = 1;
  return glow;
}

/** A tile; `key` null is a tile seen only from the back; `inHand` marks a tile of your own hand (the "Hand" tile numbers). */
export function makeTile(key: string | null, { shadows = true, inHand = false }: { shadows?: boolean; inHand?: boolean } = {}): TileObject {
  const tile = new THREE.Group();
  const front = new THREE.Mesh(frontGeometry, ivory);
  const back = new THREE.Mesh(backGeometry, lacquer);
  for (const mesh of [front, back]) {
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
  }
  tile.add(front, back);
  if (key !== null) tile.add(new THREE.Mesh(faceGeometry, faceMaterial(key, inHand)));
  tile.userData.key = key;
  return tile;
}

/** Print `key` on a tile made by `makeTile(null)`, so it can be turned face up (a Riichi dora indicator). */
export function showFace(tile: TileObject, key: string): void {
  if (tile.userData.key === key) return;
  tile.userData.key = key;
  const face = tile.children.find((child) => child.name === "face") as THREE.Mesh | undefined;
  if (face) {
    face.material = faceMaterial(key);
    return;
  }
  const added = new THREE.Mesh(faceGeometry, faceMaterial(key));
  added.name = "face";
  tile.add(added);
}

/* The round layer (board-round.js): a tile's face printed on a flat card in
   the tile's front colour with a thin edge, in the tile's own frame and laid out like its face
   (at z = D / 2), so it can lie on top of the tile and scale about its centre. */
const layerCardGeometry = new THREE.ShapeGeometry(roundedRect(W, H, RADIUS), 6);
const layerEdgeGeometry = new THREE.ShapeGeometry(roundedRect(W + 0.08, H + 0.08, RADIUS + 0.04), 6);
const layerCard = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.5 });
export const layerEdge = {
  plain: new THREE.MeshBasicMaterial({ color: 0x14302c, transparent: true, opacity: 0.55, depthWrite: false }),
  latest: new THREE.MeshBasicMaterial({ color: 0x62f2ea, transparent: true, opacity: 0.9, depthWrite: false }),
};

/** The plain edge: a dark rim round a light card, a pale one round a dark card, so the card stands off the felt. */
function setLayerGround(ground: Ground): void {
  const dark = ground === "dark";
  layerEdge.plain.color.set(dark ? 0xc9cfdc : 0x14302c);
  layerEdge.plain.opacity = dark ? 0.4 : 0.55;
}

/** A flat face layer for the tile `key`: { group, edge } (the edge's material marks the latest). */
export function makeFaceLayer(key: string): { group: THREE.Group; edge: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial> } {
  const group = new THREE.Group();
  const edge = new THREE.Mesh(layerEdgeGeometry, layerEdge.plain);
  const card = new THREE.Mesh(layerCardGeometry, layerCard);
  const face = new THREE.Mesh(faceGeometry, faceMaterial(key));
  edge.position.z = D / 2 - 0.006;
  card.position.z = D / 2 - 0.003;
  // The face plane already sits at D / 2 + 0.004 in its geometry.
  edge.renderOrder = 2;
  card.renderOrder = face.renderOrder = 3;
  group.add(edge, card, face);
  group.name = "layer";
  return { group, edge };
}

/** Small irregularity so tiles on the felt look placed by a hand. */
export function jitter(seed: number, amount: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return (value - Math.floor(value) - 0.5) * 2 * amount;
}

/** Pose a tile lying face up, its top towards the table's centre. */
export function poseFaceUp(tile: TileObject, x: number, z: number, seed = 0, scale = 1): TileObject {
  tile.scale.setScalar(scale);
  tile.rotation.set(-Math.PI / 2, 0, jitter(seed, 0.03));
  tile.position.set(x + jitter(seed + 1, 0.025), (D / 2) * scale, z + jitter(seed + 2, 0.025));
  return tile;
}

/** Pose a tile lying face down (a wall tile, a concealed kong's end). */
export function poseFaceDown(tile: TileObject, x: number, y: number, z: number, scale = 1): TileObject {
  tile.scale.setScalar(scale);
  tile.rotation.set(Math.PI / 2, 0, 0);
  tile.position.set(x, y, z);
  return tile;
}

/** Hand order: characters, circles, bamboo, winds, dragons, then bonuses. */
export { tileOrder } from "./tile-order.ts";

export const ALL_FACES: readonly string[] = [
  ..."123456789".split("").flatMap((rank) => ["c", "o", "b"].map((suit) => `${suit}${rank}`)),
  "wE", "wS", "wW", "wN", "dR", "dG", "dW",
  "f1", "f2", "f3", "f4", "s1", "s2", "s3", "s4",
  // Singapore's animals: cat, mouse, rooster, centipede.
  "a1", "a2", "a3", "a4",
  // Riichi's red fives: the five of each suit, tinted red.
  "b0", "c0", "o0",
];
