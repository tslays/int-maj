/**
 * The look of the table (Settings, Style): the felt, the tile backs and
 * fronts, the room around the table, the accent colours of the buttons and
 * the art printed on the tiles, each a curated choice, plus themes that set
 * all six at once. Device
 * preferences like the sound and the pace, safe with missing, refusing or
 * garbled storage; they change only how the table looks, never the game.
 *
 * Pure data and preferences, for Node tests; `appearance-apply.ts` paints
 * them onto the 3D table and the page.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

/** Every swatch has an id and a name; the rest depends on the aspect. */
export interface Swatch {
  readonly id: string;
  readonly name: string;
}

export interface FeltSwatch extends Swatch {
  readonly stops: readonly [string, string, string];
  readonly guide: string;
  readonly bounce: string;
}

export interface BackSwatch extends Swatch {
  readonly tile: string;
  readonly chip: string;
}

export type Ground = "light" | "dark";

export interface FrontSwatch extends Swatch {
  readonly tile: string;
  readonly chip: string;
  readonly ground: Ground;
}

export interface FaceSetSwatch extends Swatch {
  readonly ground: Ground;
  readonly winds: string | null;
  readonly frame: string | null;
  readonly index: string;
  /** True where the set draws its own red fives (b0, c0, o0); otherwise the plain five is tinted red. */
  readonly redFives: boolean;
}

export interface RoomSwatch extends Swatch {
  readonly rail: string;
  readonly floor: string;
}

type Pair = readonly [string, string];

export interface AccentSwatch extends Swatch {
  readonly gold: Pair;
  readonly blue: Pair;
  readonly silver: Pair;
}

/** Felt: a radial gradient (centre, middle, edge), the engraved guides and the light the felt throws back. */
export const FELTS: readonly FeltSwatch[] = [
  { id: "jade", name: "Jade", stops: ["#1f716d", "#185a59", "#0b3334"], guide: "rgba(4, 26, 26, 0.45)", bounce: "#10292a" },
  { id: "emerald", name: "Emerald", stops: ["#2a7a45", "#1f6036", "#0d311b"], guide: "rgba(4, 24, 10, 0.45)", bounce: "#10291a" },
  { id: "navy", name: "Navy", stops: ["#24497a", "#1b3a63", "#0b1c33"], guide: "rgba(4, 12, 28, 0.5)", bounce: "#101c2c" },
  { id: "burgundy", name: "Burgundy", stops: ["#7a2632", "#621d28", "#320c12"], guide: "rgba(28, 4, 8, 0.5)", bounce: "#2a1014" },
  { id: "plum", name: "Plum", stops: ["#5d3672", "#4a2a5c", "#24122e"], guide: "rgba(20, 6, 26, 0.5)", bounce: "#221428" },
  { id: "charcoal", name: "Charcoal", stops: ["#454b50", "#363b3f", "#17191b"], guide: "rgba(0, 0, 0, 0.45)", bounce: "#1a1c1e" },
  { id: "sand", name: "Sand", stops: ["#9a8058", "#806a48", "#4a3c26"], guide: "rgba(40, 28, 10, 0.45)", bounce: "#2a2418" },
];

/** Tile backs: the lacquer of the 3D tiles, and the flat colour of the small chips. */
export const BACKS: readonly BackSwatch[] = [
  { id: "sky", name: "Sky", tile: "#7fc2e4", chip: "#8ccbea" },
  { id: "jade", name: "Jade", tile: "#3fa47c", chip: "#55b48e" },
  { id: "crimson", name: "Crimson", tile: "#c2343c", chip: "#cf4a50" },
  { id: "amber", name: "Amber", tile: "#e0a12e", chip: "#e8b04a" },
  { id: "violet", name: "Violet", tile: "#7d5cc6", chip: "#9074d0" },
  { id: "coral", name: "Coral", tile: "#ef7d64", chip: "#f2907a" },
  { id: "ink", name: "Ink", tile: "#23272e", chip: "#3a404a" },
];

/**
 * Tile fronts: light ones for faces printed in dark ink and dark ones for
 * faces printed in light ink (`ground`), so the ink always stands out. Only
 * the fronts that suit the chosen faces are offered.
 */
export const FRONTS: readonly FrontSwatch[] = [
  { id: "ivory", name: "Ivory", tile: "#f1efe9", chip: "#f8f6f0", ground: "light" },
  { id: "bone", name: "Bone", tile: "#efe3c8", chip: "#f4ead4", ground: "light" },
  { id: "pearl", name: "Pearl", tile: "#f4f6fa", chip: "#fbfcfe", ground: "light" },
  { id: "mint", name: "Mint", tile: "#e2f0e6", chip: "#ecf6ef", ground: "light" },
  { id: "obsidian", name: "Obsidian", tile: "#1e1e1e", chip: "#262626", ground: "dark" },
  { id: "slate", name: "Slate", tile: "#262b33", chip: "#2e343d", ground: "dark" },
];

/**
 * Tile faces: the art printed on the tiles, one folder each under
 * `assets/faces/` with all 46 faces (credits in each folder's LICENSE.md).
 * `ground` is the kind of front the ink needs; `winds` repaints the winds in
 * that ink (the riichi art draws them blue), or null to keep the art's own;
 * `redFives` marks a set that draws its own red fives (the others tint the plain five red);
 * `frame` is the ink of the white dragon's frame where the art leaves it
 * blank, or null where the art draws it; `index` the ink of the corner number.
 */
export const FACE_SETS: readonly FaceSetSwatch[] = [
  { id: "riichi", name: "Riichi", ground: "light", winds: "#141414", frame: "#2a5fa8", index: "#1d2a44", redFives: true },
  { id: "riichi-dark", name: "Riichi Dark", ground: "dark", winds: null, frame: "#f0a023", index: "#ffffff", redFives: true },
  { id: "chinese", name: "Classic Chinese", ground: "light", winds: null, frame: null, index: "#1d2a44", redFives: false },
];

/** The room: the table's rail, and the floor and backdrop around it (the page behind the menus too). */
export const ROOMS: readonly RoomSwatch[] = [
  { id: "slate", name: "Slate", rail: "#2a3236", floor: "#11191c" },
  { id: "walnut", name: "Walnut", rail: "#5a3a24", floor: "#1a130e" },
  { id: "midnight", name: "Midnight", rail: "#262a3e", floor: "#0b0d18" },
  { id: "lounge", name: "Lounge", rail: "#4a2630", floor: "#1c1014" },
];

/** Accents: the gold, blue and silver of the buttons, keys and highlights. */
export const ACCENTS: readonly AccentSwatch[] = [
  { id: "classic", name: "Classic", gold: ["#ffe08a", "#e5a12f"], blue: ["#78d8ff", "#2d7fd2"], silver: ["#f3f6f8", "#a6b2bb"] },
  { id: "jade", name: "Jade", gold: ["#c9f2a0", "#5fae3e"], blue: ["#7ff0d8", "#1f9a86"], silver: ["#eef6f2", "#9fb6ac"] },
  { id: "rose", name: "Rose", gold: ["#ffd0dc", "#e0607e"], blue: ["#d6b8ff", "#8a5ad6"], silver: ["#fbf1f4", "#bfa8b0"] },
  { id: "mono", name: "Mono", gold: ["#ffffff", "#b8bec4"], blue: ["#e2e8ee", "#7c8892"], silver: ["#f3f6f8", "#a6b2bb"] },
];

/** Themes: one tap sets all six; a single choice changed afterwards makes it Custom. */
/** The six aspects of the look, and the swatch each one chooses from. */
export interface AspectSwatches {
  felt: FeltSwatch;
  back: BackSwatch;
  front: FrontSwatch;
  room: RoomSwatch;
  accent: AccentSwatch;
  faces: FaceSetSwatch;
}
export type Aspect = keyof AspectSwatches;

export type Bundle = { readonly id: string; readonly name: string } & { readonly [A in Aspect]: string };

export const BUNDLES: readonly Bundle[] = [
  { id: "modern", name: "Modern", felt: "jade", back: "sky", front: "ivory", room: "slate", accent: "classic", faces: "riichi" },
  { id: "midnight", name: "Midnight", felt: "navy", back: "violet", front: "obsidian", room: "midnight", accent: "mono", faces: "riichi-dark" },
  { id: "sakura", name: "Sakura", felt: "plum", back: "coral", front: "pearl", room: "lounge", accent: "rose", faces: "chinese" },
  { id: "casino", name: "Casino", felt: "emerald", back: "crimson", front: "bone", room: "walnut", accent: "classic", faces: "chinese" },
];

/** The six aspects: the bundle field, its storage key and its swatches (the default first). */
export const ASPECTS: readonly { [A in Aspect]: { aspect: A; key: string; swatches: readonly AspectSwatches[A][] } }[Aspect][] = [
  { aspect: "felt", key: "int-maj.felt", swatches: FELTS },
  { aspect: "back", key: "int-maj.tile-back", swatches: BACKS },
  { aspect: "front", key: "int-maj.tile-front", swatches: FRONTS },
  { aspect: "room", key: "int-maj.room", swatches: ROOMS },
  { aspect: "accent", key: "int-maj.accent", swatches: ACCENTS },
  { aspect: "faces", key: "int-maj.tile-faces", swatches: FACE_SETS },
];

/** The fronts that suit a face set: its ink stands out on them. */
export function frontsFor(faces: FaceSetSwatch): FrontSwatch[] {
  return FRONTS.filter((front) => front.ground === faces.ground);
}

/** One swatch kept on the device: an id from `swatches`, the first by default. */
export interface Choice<S extends Swatch> {
  readonly id: string;
  readonly swatch: S;
  set(value: string): boolean;
  reset(): void;
  onChange(listener: (id: string) => void): void;
}

export function createChoice<S extends Swatch>({
  key,
  swatches,
  storage = browserStorage,
}: {
  key: string;
  swatches: readonly S[];
  storage?: StorageSource;
}): Choice<S> {
  const stored = storedString(key, storage);
  const fallback = swatches[0]!.id;
  const known = (value: string | null): value is string => swatches.some((swatch) => swatch.id === value);
  const read = stored.read();
  let id = known(read) ? read : fallback;
  const listeners: ((id: string) => void)[] = [];

  return {
    get id() {
      return id;
    },
    /** The chosen swatch itself. */
    get swatch() {
      return swatches.find((swatch) => swatch.id === id)!;
    },
    /** Choose a swatch and remember it; false for an unknown id. */
    set(value: string): boolean {
      if (!known(value)) return false;
      if (value === id) return true;
      id = value;
      stored.write(id);
      for (const listener of listeners) listener(id);
      return true;
    },
    reset(): void {
      this.set(fallback);
    },
    onChange(listener: (id: string) => void): void {
      listeners.push(listener);
    },
  };
}

/** All six choices together, with the themes over them. */
export type Choices = { readonly [A in Aspect]: Choice<AspectSwatches[A]> };

export function createAppearance({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const choices = Object.fromEntries(
    ASPECTS.map(({ aspect, key, swatches }) => [aspect, createChoice<Swatch>({ key, swatches, storage })]),
  ) as unknown as Choices;
  // The front always suits the faces: light ink never lands on a light front.
  const suitFront = () => {
    const suited = frontsFor(choices.faces.swatch);
    if (!suited.some((front) => front.id === choices.front.id)) choices.front.set(suited[0]!.id);
  };
  suitFront();
  choices.faces.onChange(suitFront);
  return {
    ...choices,
    /** Set every aspect from a theme; false for an unknown one. */
    applyBundle(id: string): boolean {
      const bundle = BUNDLES.find((entry) => entry.id === id);
      if (bundle === undefined) return false;
      // The faces first, so the theme's own front is the one that stays.
      choices.faces.set(bundle.faces);
      for (const { aspect } of ASPECTS) choices[aspect].set(bundle[aspect]);
      return true;
    },
    /** The theme the six choices make up, or null: Custom. */
    matchingBundle(): string | null {
      return BUNDLES.find((bundle) => ASPECTS.every(({ aspect }) => choices[aspect].id === bundle[aspect]))?.id ?? null;
    },
    reset(): void {
      choices.faces.reset();
      for (const { aspect } of ASPECTS) choices[aspect].reset();
    },
    /** Called once for any change, with the aspect that changed. */
    onChange(listener: (aspect: Aspect) => void): void {
      for (const { aspect } of ASPECTS) choices[aspect].onChange(() => listener(aspect));
    },
  };
}

export const appearance = createAppearance();
