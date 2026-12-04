/**
 * Riichi test helpers: score a hand from text (`scoreText`), and deal a
 * Riichi game with chosen tiles (`deal`), on the real turn engine.
 */

import "../../../../src/core/styles/index.ts";
import { apply, isApplyError, newGame, type Action, type GameState, type Seat } from "../../../../src/core/game/index.ts";
import type { MeldState } from "../../../../src/core/kernel/game/state.ts";
import { resolveRules, type RiichiOptions } from "../../../../src/core/styles/riichi/options.ts";
import { scoreHand, type RiichiScore } from "../../../../src/core/styles/riichi/score.ts";
import type { WinSituation } from "../../../../src/core/styles/riichi/yaku.ts";
import { windIndex } from "../../../../src/core/styles/riichi/tiles.ts";

export const split = (spec: string): string[] => spec.trim().split(/\s+/).filter(Boolean);

export interface MeldSpec {
  readonly kind: MeldState["kind"];
  readonly tiles: string;
  /** Called from another player; false for a closed quad. Default true. */
  readonly exposed?: boolean;
}

export interface ScoreSpec {
  readonly melds?: readonly MeldSpec[];
  /** The winning tile; default the last tile of the concealed text. */
  readonly win?: string;
  readonly tsumo?: boolean;
  readonly dealer?: boolean;
  readonly seat?: "E" | "S" | "W" | "N";
  readonly round?: "E" | "S" | "W" | "N";
  readonly dora?: string;
  readonly ura?: string;
  readonly options?: RiichiOptions;
  readonly situation?: Partial<WinSituation>;
}

/** The score of the concealed tiles (the winning tile among them) as the spec wins them. */
export function scoreText(concealed: string, spec: ScoreSpec = {}): RiichiScore | null {
  const tiles = split(concealed);
  const situation: WinSituation = {
    selfDrawn: spec.tsumo ?? false,
    riichi: 0,
    ippatsu: false,
    chankan: false,
    rinshan: false,
    haitei: false,
    houtei: false,
    tenhou: false,
    chiihou: false,
    renhou: false,
    seatWind: windIndex(spec.seat ?? (spec.dealer === true ? "E" : "S")),
    roundWind: windIndex(spec.round ?? "E"),
    ...spec.situation,
  };
  return scoreHand({
    concealed: tiles,
    melds: (spec.melds ?? []).map((meld) => ({ kind: meld.kind, tiles: split(meld.tiles), exposed: meld.exposed ?? true })),
    winningTile: spec.win ?? tiles[tiles.length - 1]!,
    situation,
    dealer: spec.dealer ?? false,
    doraIndicators: split(spec.dora ?? ""),
    uraIndicators: split(spec.ura ?? ""),
    rules: resolveRules(spec.options),
  });
}

/** The ids of the yaku (or yakuman) a hand scores; null when it is no win. */
export function yakuIds(concealed: string, spec: ScoreSpec = {}): string[] | null {
  const score = scoreText(concealed, spec);
  return score === null ? null : score.yaku.map((yaku) => yaku.id);
}

export interface DealSpec {
  readonly hands?: Partial<Record<Seat, string>>;
  readonly draws?: string;
  readonly loose?: string;
  readonly options?: RiichiOptions;
  readonly dealer?: Seat;
  readonly seed?: string;
}

/** A Riichi game whose first hand is dealt as the spec says (a stacked deal), East dealing. */
export function deal(spec: DealSpec = {}): GameState {
  return newGame(spec.seed ?? "riichi-test", {
    style: "riichi",
    dealer: spec.dealer ?? "E",
    ...(spec.options === undefined ? {} : { styleOptions: spec.options as Record<string, unknown> }),
    stack: {
      hands: Object.fromEntries(Object.entries(spec.hands ?? {}).map(([seat, text]) => [seat, split(text!)])),
      draws: split(spec.draws ?? ""),
      loose: split(spec.loose ?? ""),
    },
  }).state;
}

/** Apply actions in order; throws on the first one the engine refuses. */
export function play(state: GameState, ...actions: Action[]): GameState {
  let current = state;
  for (const action of actions) {
    const result = apply(current, action);
    if (isApplyError(result)) throw new Error(`${JSON.stringify(action)}: ${result.error}`);
    current = result.state;
  }
  return current;
}

// The board helper lives in the engine, so Practice can build its questions on it.
export { board, type BoardSeat, type BoardSpec } from "../../../../src/core/styles/riichi/board.ts";
