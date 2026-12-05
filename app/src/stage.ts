/**
 * The stage: renderer, the table scene and its camera, the hand scene and its
 * camera, lights, the felt table, the centre console, and a small animation
 * system whose tweens are promises.
 *
 * Two passes are drawn each frame: the table in perspective over the whole
 * screen, then your hand in its own strip along the bottom so it stays large
 * on a phone.
 */

import * as THREE from "three";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";
import { HAND_FOV, fitHandCamera, fitPondCamera, fitTableCamera, handLeftAtLane } from "./camera.ts";
import { HAND_LIFT, STICK_SLOT, WALL_INNER, pondExtent } from "./layout.ts";
import { FELTS, ROOMS, type FeltSwatch, type RoomSwatch } from "./appearance.ts";
import { pace } from "./pace.ts";
import { D, H, TABLE } from "./tiles.ts";

const { TABLE_HALF, WALL_R, HAND_Z, CENTER_HALF } = TABLE;
const RAIL = 1.1;

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Khronos PBR Neutral keeps the inks their own colour; ACES bleached the red
// characters pink once the ivory reached the top of its range.
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;

const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

export const tableScene = new THREE.Scene();
tableScene.background = new THREE.Color(0x11191c);
tableScene.environment = environment;
tableScene.environmentIntensity = 0.3;

export const handScene = new THREE.Scene();
handScene.environment = environment;
handScene.environmentIntensity = 0.32;

export const tableCamera = new THREE.PerspectiveCamera(17, 1, 0.5, 1200);
// A long lens: the hand strip is about eight times wider than tall, and a wide
// lens would stretch the tiles at its ends.
export const handCamera = new THREE.PerspectiveCamera(HAND_FOV, 1, 1, 600);

const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

/* --------------------------------------------------------- table */

/* The look chosen in Settings, Style (`appearance.ts`): the felt's colours, the rail and the room. */
let tableLook: { felt: FeltSwatch; room: RoomSwatch } = { felt: FELTS[0]!, room: ROOMS[0]! };
const FELT_SIZE = 1024;
const feltCanvas = document.createElement("canvas");
// Sized before the texture is made: a texture keeps the size of its first upload.
feltCanvas.width = FELT_SIZE;
feltCanvas.height = FELT_SIZE;
let feltPainted: FeltSwatch | null = null;
const feltMap = new THREE.CanvasTexture(feltCanvas);
feltMap.colorSpace = THREE.SRGBColorSpace;
feltMap.anisotropy = maxAnisotropy;
const railMaterial = new THREE.MeshPhysicalMaterial({ color: 0x2a3236, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.3 });
const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x11191c, roughness: 1 });
const tableBounce = new THREE.HemisphereLight(0xf4fbff, 0x10292a, 0.28);

function paintFelt(felt: FeltSwatch): void {
  if (felt === feltPainted) return;
  feltPainted = felt;
  const { stops, guide } = felt;
  const size = FELT_SIZE;
  const canvas = feltCanvas;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.72);
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(0.62, stops[1]);
  gradient.addColorStop(1, stops[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  // Engraved guides: the play square inside the walls, and its diagonals.
  const unit = size / (TABLE_HALF * 2);
  const inner = (WALL_R - H / 2 - 0.35) * unit;
  const centre = size / 2;
  context.strokeStyle = guide;
  context.lineWidth = 3;
  context.strokeRect(centre - inner, centre - inner, inner * 2, inner * 2);
  context.beginPath();
  const corner = CENTER_HALF * unit;
  for (const [dx, dy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    context.moveTo(centre + dx * corner, centre + dy * corner);
    context.lineTo(centre + dx * inner, centre + dy * inner);
  }
  context.stroke();
  const noise = context.getImageData(0, 0, size, size);
  let seed = 7;
  for (let index = 0; index < noise.data.length; index += 4) {
    seed = (seed * 16807) % 2147483647;
    const grain = (seed / 2147483647 - 0.5) * 8;
    noise.data[index] = noise.data[index]! + grain;
    noise.data[index + 1] = noise.data[index + 1]! + grain;
    noise.data[index + 2] = noise.data[index + 2]! + grain;
  }
  context.putImageData(noise, 0, 0);
  feltMap.needsUpdate = true;
}

/**
 * Dress the table in a look from `appearance.ts`: `felt` a swatch of FELTS,
 * `room` one of ROOMS. Works before the table is built and at any moment after.
 */
export function setTableLook({
  felt = tableLook.felt,
  room = tableLook.room,
}: { felt?: FeltSwatch; room?: RoomSwatch } = {}): void {
  paintFelt(felt);
  tableLook = { felt, room };
  railMaterial.color.set(room.rail);
  floorMaterial.color.set(room.floor);
  (tableScene.background as THREE.Color).set(room.floor);
  tableBounce.groundColor.set(felt.bounce);
  requestRender();
}

function buildTable() {
  const felt = new THREE.Mesh(
    new THREE.PlaneGeometry(TABLE_HALF * 2, TABLE_HALF * 2),
    new THREE.MeshStandardMaterial({ map: feltMap, roughness: 0.96, metalness: 0 }),
  );
  felt.rotation.x = -Math.PI / 2;
  felt.receiveShadow = true;
  tableScene.add(felt);

  paintFelt(tableLook.felt);
  const rail = railMaterial;
  for (let side = 0; side < 4; side++) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(TABLE_HALF * 2 + RAIL * 2, 0.7, RAIL), rail);
    piece.position.set(0, 0.35, TABLE_HALF + RAIL / 2);
    piece.castShadow = true;
    piece.receiveShadow = true;
    const frame = new THREE.Group();
    frame.rotation.y = (side * Math.PI) / 2;
    frame.add(piece);
    tableScene.add(frame);
  }
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    floorMaterial,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  tableScene.add(floor);
}

function buildLights() {
  tableScene.add(tableBounce);
  const key = new THREE.DirectionalLight(0xfff1dc, 2.3);
  key.position.set(-7, 22, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {
    left: -TABLE_HALF - 2,
    right: TABLE_HALF + 2,
    top: TABLE_HALF + 2,
    bottom: -TABLE_HALF - 2,
    near: 5,
    far: 60,
  });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  tableScene.add(key);

  handScene.add(new THREE.HemisphereLight(0xfff3df, 0x18302a, 0.32));
  const handKey = new THREE.DirectionalLight(0xfff1dc, 1.9);
  handKey.position.set(-4, 7, 9);
  handScene.add(handKey);
}

/* --------------------------------------------------------- console */

const consoleCanvas = document.createElement("canvas");
consoleCanvas.width = 512;
consoleCanvas.height = 512;
const consoleTexture = new THREE.CanvasTexture(consoleCanvas);
consoleTexture.colorSpace = THREE.SRGBColorSpace;
consoleTexture.anisotropy = maxAnisotropy;
let consoleKey = "";
let consolePanel: THREE.Mesh | null = null;

/** The centre pile has the middle of the table: the console is put away (seat labels show its news). */
export function setConsoleShown(on: boolean): void {
  if (consolePanel === null || consolePanel.visible === on) return;
  consolePanel.visible = on;
  requestRender();
}

/**
 * Where the console's GOULASH sits on screen, for the half-limit reminder to
 * shrink into (#393); null when the console is put away (the centre pile:
 * the round badge carries the mark then).
 */
export function barredMarkPoint(): { x: number; y: number } | null {
  if (consolePanel === null || !consolePanel.visible) return null;
  // The canvas's top edge is the far side of the console (-z); the word's middle is about 106 of 256 px above the centre.
  return screenPoint(new THREE.Vector3(0, 0.24, -CENTER_HALF * (106 / (CONSOLE_SIZE / 2))));
}

function buildConsole() {
  // No clearcoat: seen from straight above (the zoomed pond view), its mirror
  // reflection of the room washed the scoring centre out to grey.
  const top = new THREE.MeshPhysicalMaterial({ map: consoleTexture, roughness: 0.4 });
  const side = new THREE.MeshStandardMaterial({ color: 0x2c3438, roughness: 0.35, metalness: 0.4 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(CENTER_HALF * 2, 0.24, CENTER_HALF * 2), [
    side, side, top, side, side, side,
  ]);
  panel.position.y = 0.12;
  panel.castShadow = true;
  panel.receiveShadow = true;
  tableScene.add(panel);
  consolePanel = panel;
}

const WIND_WORD: Readonly<Record<string, string>> = { E: "EAST", S: "SOUTH", W: "WEST", N: "NORTH" };
const CONSOLE_SIZE = 512;

/* The console is painted in three layers so the turn light can move under the
   lettering: the panel, the light, then the wind, score and wall count. */
function layerCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = CONSOLE_SIZE;
  canvas.height = CONSOLE_SIZE;
  return canvas;
}
const panelLayer = layerCanvas();
const textLayer = layerCanvas();

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

/**
 * The turn light. `theta` is where it sits, in seats counted from you (a whole
 * number is a seat's edge; between two is the light on its way round a corner),
 * and `level` how bright it is. Several lights exist only while one fades out
 * under reduced motion, which cross-fades instead of travelling.
 */
interface TurnLight {
  theta: number;
  level: number;
}
let lights: TurnLight[] = [];
let lightTurn: number | null = null; // rel of the seat whose turn it is, or null
let lightToken = 0;
/** Riichi's console has the stick slots along its edges: the turn is a still bar, not the soft pulsing glow the other styles have. */
let lightBar = false;
const TRAVEL_MS = 260;
const FADE_MS = 220;
const PULSE_MS = 4800;
const BAR_PULSE_MS = 2600;

const wrapTurns = (value: number) => ((value % 4) + 4) % 4;
/** The shortest signed way round the four edges from `a` to `b`. */
const turnsBetween = (a: number, b: number) => {
  const d = wrapTurns(b - a);
  return d > 2 ? d - 4 : d;
};

/** A soft, wide glow lying along the bottom edge of the current frame, `offset` along it. */
function paintGlow(context: CanvasRenderingContext2D, offset: number, alpha: number): void {
  const size = CONSOLE_SIZE;
  context.save();
  context.translate(offset, size / 2 - 26);
  context.scale(1, 0.22);
  const radius = 400;
  const glow = context.createRadialGradient(0, 0, 0, 0, 0, radius);
  // Eased stops, so there is no visible edge anywhere on the light.
  glow.addColorStop(0, `rgba(98, 242, 234, ${alpha})`);
  glow.addColorStop(0.3, `rgba(98, 242, 234, ${alpha * 0.62})`);
  glow.addColorStop(0.62, `rgba(98, 242, 234, ${alpha * 0.2})`);
  glow.addColorStop(1, "rgba(98, 242, 234, 0)");
  context.fillStyle = glow;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
  context.restore();
}

/**
 * Riichi's turn light: a short, solid bar of light across the seat's edge, well inside its score and wind (it kept crowding
 * them), bright enough to read at a glance on a phone and clear of the stick slot. `alpha` crossfades it between seats;
 * `breath` (0.62 to 1, a gentle swell about every 2.6 s) gives it a little movement without drawing the eye.
 */
function paintBar(context: CanvasRenderingContext2D, alpha: number, breath: number): void {
  const length = 150;
  const thick = 13;
  const y = CONSOLE_SIZE / 2 - 36 - 36 - 62 - 27;
  const grow = 1 + 0.05 * (breath - 0.81) / 0.19;
  context.save();
  context.shadowColor = `rgba(98, 242, 234, ${0.6 * alpha * breath})`;
  context.shadowBlur = 12 + 6 * breath;
  context.fillStyle = `rgba(98, 242, 234, ${alpha * breath})`;
  context.beginPath();
  context.roundRect((-length * grow) / 2, y, length * grow, thick, thick / 2);
  context.fill();
  context.restore();
}

function paintConsole(now = performance.now()): void {
  const context = consoleCanvas.getContext("2d")!;
  context.clearRect(0, 0, CONSOLE_SIZE, CONSOLE_SIZE);
  context.drawImage(panelLayer, 0, 0);
  // Very slow breathing: between 0.78 and 1 of the light's strength.
  const breath = reducedMotion.matches ? 1 : 0.89 + 0.11 * Math.cos((now / PULSE_MS) * Math.PI * 2);
  const reach = CONSOLE_SIZE / 2 - 70;
  // Riichi's bar swells a little faster than the other styles' glow, so there is movement without it nagging.
  const barBreath = reducedMotion.matches ? 1 : 0.81 + 0.19 * Math.cos((now / BAR_PULSE_MS) * Math.PI * 2);
  context.save();
  context.beginPath();
  context.roundRect(16, 16, CONSOLE_SIZE - 32, CONSOLE_SIZE - 32, 34);
  context.clip();
  for (const light of lights) {
    for (let edge = 0; edge < 4; edge++) {
      const away = turnsBetween(edge, light.theta);
      if (Math.abs(away) >= 1) continue;
      const near = 1 - Math.abs(away);
      context.save();
      context.translate(CONSOLE_SIZE / 2, CONSOLE_SIZE / 2);
      context.rotate((-edge * Math.PI) / 2);
      if (lightBar) paintBar(context, light.level * near * near * (3 - 2 * near), barBreath);
      // Leaving an edge it slides on towards the corner; it enters the next from the corner.
      else paintGlow(context, away * reach, 0.6 * light.level * breath * near * near * (3 - 2 * near));
      context.restore();
    }
  }
  context.restore();
  context.drawImage(textLayer, 0, 0);
  consoleTexture.needsUpdate = true;
}

/** Move the light to the seat whose turn it is (`null`: nobody's). */
function moveLight(rel: number | null): void {
  if (rel === lightTurn) return;
  lightTurn = rel;
  const token = ++lightToken;
  const live = lights[lights.length - 1] ?? null;
  const set = () => {
    paintConsole();
    requestRender();
  };
  if (rel === null) {
    const from = lights.map((light) => light.level);
    animate(FADE_MS, (t) => {
      if (token !== lightToken) return false;
      lights.forEach((light, i) => (light.level = from[i]! * (1 - t)));
      if (t >= 1) lights = [];
      set();
    });
    return;
  }
  if (live === null || live.level < 0.05) {
    const only: TurnLight = { theta: rel, level: live?.level ?? 0 };
    lights = [only];
    const start = only.level;
    animate(FADE_MS, (t) => {
      if (token !== lightToken) return false;
      only.level = start + (1 - start) * t;
      set();
    });
    return;
  }
  if (reducedMotion.matches) {
    // A plain fade: the old edge dims while the new one comes up.
    const arriving = { theta: rel, level: 0 };
    const leaving = lights.map((light) => ({ ...light, from: light.level }));
    lights = [...leaving, arriving];
    animate(FADE_MS, (t) => {
      if (token !== lightToken) return false;
      for (const light of leaving) light.level = light.from * (1 - t);
      arriving.level = t;
      if (t >= 1) lights = [arriving];
      set();
    });
    return;
  }
  // Slide the light round the corner: the shortest way, a quick ease.
  const from = live.theta;
  const by = turnsBetween(from, rel);
  const start = live.level;
  lights = [live];
  animate(TRAVEL_MS, (t) => {
    if (token !== lightToken) return false;
    const k = easeInOutCubic(t);
    live.theta = wrapTurns(from + by * k);
    live.level = start + (1 - start) * k;
    set();
  });
}

/** True while the light is lit and still, so the slow breathing needs frames. */
const breathing = () => lightTurn !== null && !reducedMotion.matches;
// The breath is slow, so a modest rate is smooth and spares the battery.
setInterval(() => {
  if (!breathing() || document.hidden) return;
  paintConsole();
  requestRender();
}, 60);

/**
 * Redraw the console: the round, the wall count, and each seat's wind and
 * score along its own edge, reading the right way up for that seat. The seat
 * whose turn it is glows along its edge, softly, breathing slowly; when the
 * turn passes, the light travels to the next seat.
 *
 * `info.seats` is [{ rel, wind, score, dealer, turn }] with rel 0 = you.
 */
/**
 * The fish a seat shows once it has announced fishing (C p. 55: "Many players
 * display a small fish"). Our own drawing: a plump body, a forked tail, an eye.
 * `x`, `y` is the centre of the body in the console's seat frame.
 */
function drawFish(context: CanvasRenderingContext2D, x: number, y: number): void {
  context.save();
  context.translate(x, y);
  context.scale(1.45, 1.45);
  context.fillStyle = "#ff9a3c";
  context.strokeStyle = "#7a3a06";
  context.lineWidth = 3;
  // Tail first, so the body overlaps its root.
  context.beginPath();
  context.moveTo(14, 0);
  context.lineTo(36, -17);
  context.quadraticCurveTo(30, 0, 36, 17);
  context.closePath();
  context.fill();
  context.stroke();
  context.beginPath();
  context.ellipse(-6, 0, 26, 16, 0, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  // A fin and the eye.
  context.beginPath();
  context.moveTo(-10, -14);
  context.quadraticCurveTo(-2, -26, 8, -13);
  context.stroke();
  context.fillStyle = "#1b2326";
  context.beginPath();
  context.arc(-20, -4, 3.6, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** What the console shows: the round, the wall, and each seat's wind, score and marks. */
export interface ConsoleInfo {
  round: string;
  hand: number;
  wall: number;
  goulash?: boolean;
  goulashBarred?: boolean;
  /** Riichi: each seat's edge of the console has a slot for its 1,000 stick (`board-sticks.ts`). */
  slots?: boolean;
  seats: { rel: number; wind: string; score: number; dealer: boolean; fishing: boolean; turn: boolean }[];
}

export function updateConsole(info: ConsoleInfo): void {
  const turnSeat = info.seats.find((seat) => seat.turn);
  lightBar = info.slots === true;
  const key = JSON.stringify({ ...info, seats: info.seats.map(({ turn, ...rest }) => rest) });
  if (key !== consoleKey) {
    consoleKey = key;
    const size = CONSOLE_SIZE;
    const under = panelLayer.getContext("2d")!;
    under.clearRect(0, 0, size, size);
    under.fillStyle = "#1b2326";
    under.beginPath();
    under.roundRect(0, 0, size, size, 46);
    under.fill();
    under.strokeStyle = "rgba(120, 140, 150, 0.5)";
    under.lineWidth = 4;
    under.beginPath();
    under.roundRect(14, 14, size - 28, size - 28, 36);
    under.stroke();

    if (info.slots) {
      // A recessed slot along each seat's edge, under its score: the seat's riichi stick lies in it.
      const unit = size / 2 / CENTER_HALF;
      for (let rel = 0; rel < 4; rel++) {
        under.save();
        under.translate(size / 2, size / 2);
        under.rotate((-rel * Math.PI) / 2);
        const length = STICK_SLOT.length * unit;
        const width = STICK_SLOT.width * unit;
        const y = STICK_SLOT.z * unit - width / 2;
        under.fillStyle = "#0c1113";
        under.beginPath();
        under.roundRect(-length / 2, y, length, width, width / 2);
        under.fill();
        under.strokeStyle = "rgba(150, 170, 180, 0.35)";
        under.lineWidth = 2;
        under.stroke();
        under.restore();
      }
    }
    const context = textLayer.getContext("2d")!;
    context.clearRect(0, 0, size, size);
    context.textAlign = "center";
    context.fillStyle = "#e8e2cf";
    context.font = `600 38px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    context.fillText(`${WIND_WORD[info.round]} ${info.hand}`, size / 2, size / 2 - 30);
    if (info.goulash) {
      // A Goulash hand, the whole hand through: two quiet lines above the round.
      // One large word, readable from the hand: the bar's mark lives in the badge, sheets and reminder, not here (#393).
      // A ribbon, not one more gold line: dark letters on an amber band, unlike any score.
      context.font = `800 46px -apple-system, "Helvetica Neue", Arial, sans-serif`;
      const ribbon = context.measureText("GOULASH").width + 44;
      context.fillStyle = "#e5a12f";
      context.beginPath();
      context.roundRect(size / 2 - ribbon / 2, size / 2 - 134, ribbon, 58, 12);
      context.fill();
      context.fillStyle = "#2a1a05";
      context.fillText("GOULASH", size / 2, size / 2 - 88);
      context.fillStyle = "#e8e2cf";
    }
    context.fillStyle = "#62f2ea";
    context.font = `700 104px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    context.fillText(String(info.wall), size / 2, size / 2 + 70);

    for (const seat of info.seats) {
      context.save();
      context.translate(size / 2, size / 2);
      context.rotate((-seat.rel * Math.PI) / 2);
      context.fillStyle = seat.dealer ? "#ff6b5e" : "#cfd6d8";
      context.font = `700 64px -apple-system, "Helvetica Neue", Arial, sans-serif`;
      // With the stick slot under it, the score sits a little further in.
      const lift = info.slots ? 36 : 0;
      context.fillText(seat.wind, -92, size / 2 - 34 - lift);
      context.fillStyle = "#f2d36b";
      context.font = `600 52px -apple-system, "Helvetica Neue", Arial, sans-serif`;
      context.fillText(seat.score.toLocaleString("en"), 46, size / 2 - 36 - lift);
      if (seat.fishing) drawFish(context, -176, size / 2 - 54);
      context.restore();
    }
  }
  paintConsole();
  moveLight(turnSeat ? turnSeat.rel : null);
  requestRender();
}

/* --------------------------------------------------------- framing */

export const viewport = { width: 1, height: 1, strip: 1, handTop: 1 };
let handRowWidth = 15.5;

/** The hand row's width in tile units; the hand camera keeps it in view. */
export function setHandRowWidth(width: number): void {
  const next = Math.max(15.5, width * 1.04 + 0.5);
  if (Math.abs(next - handRowWidth) < 0.01) return;
  handRowWidth = next;
  // The strip is sized to the tiles, so a wider row can move the table's floor too.
  fit();
}

/** Fit both cameras to the canvas's size and the hand's width. */
function fit() {
  // The canvas fills its container: the window, or the `?phone` frame.
  const host = renderer.domElement.parentElement ?? document.body;
  const width = Math.max(1, host.clientWidth || window.innerWidth);
  const height = Math.max(1, host.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);
  const portrait = height > width;
  const { strip, tileTop } = fitHandCamera(handCamera, width, height, handRowWidth);
  viewport.width = width;
  viewport.height = height;
  viewport.strip = strip;
  viewport.handTop = tileTop;
  const style = document.documentElement.style;
  style.setProperty("--strip", `${strip}px`);
  // Where the tops of the standing hand tiles are, so the decision buttons
  // sit right above them rather than above the strip's headroom.
  style.setProperty("--hand-top", `${tileTop}px`);
  tableCamera.aspect = width / height;
  fitTableCamera(tableCamera, portrait ? 62 : 46, tileTop / height);
  views.table.position.copy(tableCamera.position);
  views.table.quaternion.copy(tableCamera.quaternion);
  // The zoomed view has the whole screen: the hand slides away for it.
  fitPondCamera(tableCamera, pondReach + POND_MARGIN, 0.05);
  views.pond.position.copy(tableCamera.position);
  views.pond.quaternion.copy(tableCamera.quaternion);
  poseTableCamera();
  viewChanged();
}

const reachCamera = new THREE.PerspectiveCamera();

/**
 * The table x where the left end of a hand of `tiles` tiles stands along your
 * lane's camera line, at the table's playing pose (not mid-zoom): your melds
 * may lie on the felt left of it, below that line.
 */
export function handLeftOf(tiles: number): number {
  reachCamera.copy(tableCamera);
  reachCamera.position.copy(views.table.position);
  reachCamera.quaternion.copy(views.table.quaternion);
  reachCamera.updateMatrixWorld(true);
  return handLeftAtLane(handCamera, reachCamera, tiles);
}

/* Who wants to know when the screen's size or the pond zoom changes (the round layers). */
const viewListeners: (() => void)[] = [];
export function onViewChange(listener: () => void): void {
  viewListeners.push(listener);
}
function viewChanged() {
  for (const listener of viewListeners) listener();
}

/* --------------------------------------------------------- pond zoom */

// A tap on the ponds swings the table camera straight above them, so every
// discard is large and square-on, and your hand slides off the bottom edge to
// give them the whole screen; another tap swings it back.
const POND_MARGIN = 0.35;
const ZOOM_MS = 340;
const views = {
  table: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
  pond: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
};
const zoom = { on: false, k: 0, run: 0 };
let pondReach = pondExtent([]);

/** Set the table camera between its two views: `zoom.k` is 0 at the table, 1 above the ponds. */
function poseTableCamera() {
  tableCamera.position.lerpVectors(views.table.position, views.pond.position, zoom.k);
  tableCamera.quaternion.slerpQuaternions(views.table.quaternion, views.pond.quaternion, zoom.k);
  tableCamera.updateMatrixWorld();
  requestRender();
}

/** How many discards each seat (by `rel`) has: the zoomed view frames them all. */
export function setPondCounts(counts: readonly number[]): void {
  setPondReach(pondExtent(counts));
}

/** Frame the zoomed view on discards reaching `extent` from the centre (the rows, or the pile). */
export function setPondReach(extent: number): void {
  if (Math.abs(extent - pondReach) < 0.01) return;
  pondReach = extent;
  fit();
}

export const pondZoomed = () => zoom.on;

/** Swing to the top-down view of the ponds, or back to the table. */
export function setPondZoom(on: boolean): void {
  if (zoom.on === on) return;
  zoom.on = on;
  document.documentElement.classList.toggle("pond-zoom", on);
  viewChanged();
  const run = ++zoom.run;
  const from = zoom.k;
  const to = on ? 1 : 0;
  if (reducedMotion.matches) {
    zoom.k = to;
    poseTableCamera();
    return;
  }
  void animate(ZOOM_MS, (t) => {
    if (run !== zoom.run) return false;
    zoom.k = from + (to - from) * easeInOutCubic(t);
    poseTableCamera();
    return true;
  }, { fixed: true });
}

const pondRay = new THREE.Raycaster();
const feltPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Where a pointer event meets the felt, in table space, or null off it. With
 * `strip` false, null over the hand strip too (its headroom included).
 */
export function feltPoint(
  event: { clientX: number; clientY: number },
  { strip = false }: { strip?: boolean } = {},
): THREE.Vector3 | null {
  const rect = renderer.domElement.getBoundingClientRect();
  if (!strip && rect.bottom - event.clientY <= viewport.strip) return null;
  const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
  pondRay.setFromCamera(pointer, tableCamera);
  return pondRay.ray.intersectPlane(feltPlane, new THREE.Vector3());
}

/**
 * Whether a pointer event is a tap for the zoom: anywhere once zoomed, else
 * above the hand strip and inside the walls, where the ponds lie.
 */
export function pondTap(event: { clientX: number; clientY: number }): boolean {
  if (zoom.on) return true;
  const hit = feltPoint(event);
  return hit !== null && Math.abs(hit.x) <= WALL_INNER && Math.abs(hit.z) <= WALL_INNER;
}

export const frame = fit;

/** Where a table point appears on screen, in CSS pixels from the top left. */
export function screenPoint(point: THREE.Vector3): { x: number; y: number } {
  // The camera may have moved since the last frame was drawn (the pond zoom): project from where it is now.
  tableCamera.updateMatrixWorld();
  const projected = point.clone().project(tableCamera);
  return {
    x: ((projected.x + 1) / 2) * viewport.width,
    y: ((1 - projected.y) / 2) * viewport.height,
  };
}

/* --------------------------------------------------------- animation */

/** One step of an animation, t from 0 to 1; answering false stops it (its owner moved on). */
export type Step = (t: number) => boolean | void;

interface Tween {
  start: number;
  duration: number;
  step: Step;
  resolve: () => void;
  done: boolean;
}

const tweens: Tween[] = [];
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

/**
 * Queue an animation step function. Frames drive it, but a timer finishes it
 * too: a backgrounded or hidden page gets no frames, and the game must never
 * wait on a picture nobody can see.
 */
function schedule(duration: number, step: Step, fixed = false): Promise<void> {
  // The pace stretches or shrinks the table's motion; `fixed` keeps the
  // ambient and camera animations at their own speed.
  if (!fixed) duration = pace.scale(duration);
  return new Promise<void>((resolve) => {
    const item: Tween = { start: performance.now(), duration, step, resolve, done: false };
    tweens.push(item);
    setTimeout(() => finish(item), duration + 120);
    requestRender();
  });
}

function finish(item: Tween): void {
  if (item.done) return;
  item.done = true;
  const index = tweens.indexOf(item);
  if (index >= 0) tweens.splice(index, 1);
  item.step(1);
  item.resolve();
  requestRender();
}

/** Animate numeric properties of `target`; resolves when done. */
export function tween<T extends object>(
  target: T,
  to: { [K in keyof T]?: number },
  duration: number,
  ease: (t: number) => number = easeOutCubic,
): Promise<void> {
  const names = Object.keys(to) as (keyof T)[];
  const values = target as Record<keyof T, number>;
  const goal = to as Record<keyof T, number>;
  const from = {} as Record<keyof T, number>;
  for (const name of names) from[name] = values[name];
  return schedule(duration, (t) => {
    const k = ease(t);
    for (const name of names) values[name] = from[name] + (goal[name] - from[name]) * k;
  });
}

/** Run `step(t)` for t in 0..1 over `duration` (scaled by the pace unless `fixed`); resolves when done. */
export function animate(duration: number, step: Step, { fixed = false }: { fixed?: boolean } = {}): Promise<void> {
  return schedule(duration, step, fixed);
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function stepTweens(now: number): void {
  for (let index = tweens.length - 1; index >= 0; index--) {
    const item = tweens[index]!;
    const t = item.duration <= 0 ? 1 : Math.min(1, (now - item.start) / item.duration);
    if (t >= 1) {
      finish(item);
      continue;
    }
    // A step that answers `false` is stale (its owner moved on): stop it now.
    if (item.step(t) === false) finish(item);
  }
}

/**
 * Hand tiles off the screen's centre show a sliver of their side. At rest the
 * neighbours hide it, but a raised or carried tile stands clear of them, and
 * its side (ivory with the blue back) showed as a slab hanging beside it. As a
 * tile rises it turns to face the hand camera, so the side runs along the line
 * of sight and stays hidden; it turns back as it settles. Turning swings one
 * edge back into the row, so it also comes forward, never behind a neighbour.
 */
function faceHandCamera() {
  for (const group of handScene.children) {
    if (!group.userData.handRow) continue;
    for (const tile of group.children) {
      const up = Math.min(1, Math.max(0, tile.position.y / HAND_LIFT));
      // Turned, its edge swings up to a sixth of a tile back into the row: it
      // comes forward by more than that, so it always stands in front.
      tile.position.z = up * 0.25;
      tile.rotation.y = up * Math.atan2(handCamera.position.x - tile.position.x, handCamera.position.z - tile.position.z);
    }
  }
}

let renderQueued = false;
let firstFrame: number | null = null;

/** When the table was first drawn (ms since navigation), or null before. */
export function firstFrameAt(): number | null {
  return firstFrame;
}

export function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(render);
}

function render(now: number): void {
  renderQueued = false;
  stepTweens(now);
  const { width, height, strip } = viewport;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, width, height);
  renderer.clear();
  renderer.render(tableScene, tableCamera);
  renderer.clearDepth();
  // The hand's strip slides off the bottom edge as the view zooms onto the ponds.
  if (zoom.k < 1) {
    const sunk = -Math.round(strip * zoom.k);
    renderer.setViewport(0, sunk, width, strip);
    renderer.setScissor(0, 0, width, Math.max(1, strip + sunk));
    renderer.setScissorTest(true);
    faceHandCamera();
    renderer.render(handScene, handCamera);
    renderer.setScissorTest(false);
  }
  if (firstFrame === null) {
    firstFrame = performance.now();
    performance.mark("int-maj:first-frame");
  }
  if (tweens.length > 0) requestRender();
}

export function mountStage(parent: HTMLElement): void {
  parent.prepend(renderer.domElement);
  buildLights();
  buildTable();
  buildConsole();
  frame();
  window.addEventListener("resize", frame);
  // iOS home-screen apps can resume with a stale viewport (a gap at the top,
  // or a scroll offset the page cannot undo). Reset the scroll and re-fit
  // now and again once iOS has settled its own layout.
  const refit = () => {
    window.scrollTo(0, 0);
    frame();
  };
  const resume = () => {
    refit();
    for (const delay of [100, 400, 1000]) setTimeout(refit, delay);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resume();
  });
  window.addEventListener("pageshow", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("orientationchange", resume);
  window.visualViewport?.addEventListener("resize", refit);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(frame).observe(parent);
  }
}
