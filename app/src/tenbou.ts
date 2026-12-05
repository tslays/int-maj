/**
 * Riichi's point sticks (tenbou) as the real ones are marked: dots, never
 * numbers. Pure, so Node tests can load it; the 3D stick on the console
 * (`board-sticks.ts`) and the flat sticks of the payment (`tenbou-dom.ts`)
 * both draw from here, so every place shows the same marks.
 *
 * Two looks, drawn from the owner's photos of real sets:
 *
 *   classic    ivory sticks, 100 / 1,000 / 5,000 / 10,000, with no 500:
 *              100    eight small black dots, two columns of four
 *              1,000  one red dot
 *              5,000  five red dots, two, one, two
 *              10,000 seven red dots (1, 2, a larger 1, 2, 1) between two
 *                     large dark dots at the ends
 *   coloured   the club set: 10,000 red, 5,000 yellow, 1,000 blue and a green
 *              500, each with white dots (orange on the yellow) in the same
 *              patterns, and the white classic stick for the 100
 *
 * A dot sits at `u` along the stick and `v` across it from the middle, both
 * in stick widths, so the patterns hold at any size; `r` is its radius in
 * stick widths. The end dots of the 10,000 sit at a share of the stick's
 * length, so they stay near the ends of a longer stick (`aspect`: its length
 * over its width).
 */

/** The two looks of the set (Settings, Table: Point sticks). */
export type TenbouLook = "classic" | "coloured";

/** A stick's body colour, as the counters name it. */
export type TenbouBody = "ivory" | "red" | "yellow" | "blue" | "green";

/** The colour of a dot. */
export type DotTone = "black" | "red" | "white" | "orange" | "dark";

export interface Dot {
  /** Along the stick from its middle, in stick widths. */
  readonly u: number;
  /** Across the stick from its middle, in stick widths. */
  readonly v: number;
  /** Radius, in stick widths. */
  readonly r: number;
  readonly tone: DotTone;
}

/** The body colour of each stick in each look: the classic set is all ivory; the coloured one has the club colours, and the 100 stays the white classic stick. */
export function tenbouBody(value: number, look: TenbouLook): TenbouBody {
  if (look === "classic") return "ivory";
  switch (value) {
    case 10000:
      return "red";
    case 5000:
      return "yellow";
    case 1000:
      return "blue";
    case 500:
      return "green";
    default:
      return "ivory";
  }
}

/** The colour of each body and each dot as 0xRRGGBB, shared by the 3D stick (`board-sticks.ts`) and the console's counters (`console-counters.ts`). */
export const BODY_COLOUR: Readonly<Record<TenbouBody, number>> = { ivory: 0xf6f2e6, red: 0xd8362c, yellow: 0xf2d21b, blue: 0x2447c9, green: 0x1fa650 };
export const DOT_COLOUR: Readonly<Record<DotTone, number>> = { black: 0x1b1b1b, red: 0xd9282a, white: 0xffffff, orange: 0xe0561a, dark: 0x3b3d3a };

/** The values a look has a stick for, largest first. */
export function tenbouValues(look: TenbouLook): readonly number[] {
  return look === "classic" ? [10000, 5000, 1000, 100] : [10000, 5000, 1000, 500, 100];
}

const STEP = 0.34;
const SIDE = 0.18;

/** Where the end dots of the 10,000 sit, as a share of the stick's length from its middle (the photo's 0.145, a touch further in on a short stick). */
const END = 0.145;

/** The marks of the stick worth `value` in a look; `aspect` is the stick's length over its width. Throws for a value the set has no stick for. */
export function tenbouDots(value: number, look: TenbouLook, aspect = 7): Dot[] {
  const body = tenbouBody(value, look);
  const ink: DotTone = body === "ivory" ? (value === 100 ? "black" : "red") : body === "yellow" ? "orange" : "white";
  const end: DotTone = body === "ivory" ? "dark" : "white";
  switch (value) {
    case 100:
    case 500: {
      // Two columns of four.
      const dots: Dot[] = [];
      for (const row of [-1.5, -0.5, 0.5, 1.5]) for (const side of [-1, 1]) dots.push({ u: row * STEP, v: side * SIDE, r: 0.075, tone: ink });
      return dots;
    }
    case 1000:
      return [{ u: 0, v: 0, r: 0.15, tone: ink }];
    case 5000:
      return [
        { u: -STEP, v: -SIDE, r: 0.08, tone: ink },
        { u: -STEP, v: SIDE, r: 0.08, tone: ink },
        { u: 0, v: 0, r: 0.09, tone: ink },
        { u: STEP, v: -SIDE, r: 0.08, tone: ink },
        { u: STEP, v: SIDE, r: 0.08, tone: ink },
      ];
    case 10000: {
      const reach = END * aspect;
      const row = 0.27;
      return [
        { u: -reach, v: 0, r: 0.2, tone: end },
        { u: -2 * row, v: 0, r: 0.065, tone: ink },
        { u: -row, v: -0.16, r: 0.065, tone: ink },
        { u: -row, v: 0.16, r: 0.065, tone: ink },
        { u: 0, v: 0, r: 0.1, tone: ink },
        { u: row, v: -0.16, r: 0.065, tone: ink },
        { u: row, v: 0.16, r: 0.065, tone: ink },
        { u: 2 * row, v: 0, r: 0.065, tone: ink },
        { u: reach, v: 0, r: 0.2, tone: end },
      ];
    }
    default:
      throw new Error(`no tenbou is worth ${value}`);
  }
}
