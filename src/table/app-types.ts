/**
 * The shapes the 3D table (`app/src/`) receives from the engine, by name.
 * Types only: every line here is erased, so the browser build gains nothing.
 * The app imports them as `import type { ... } from "engine"` (`local.ts`
 * re-exports this module; `tsconfig.json` maps "engine" to it).
 */

import type { StatePayload } from "./session.ts";
import type { CourseStatus } from "./course.ts";
import type { practiceQuestion } from "./practice.ts";
import type { closestForView, houseRulesPayload, StyleHintsPayload } from "./session.ts";
import type { handIndex } from "../core/styles/western/game/closest.ts";
import type { singaporeHandIndex } from "../core/styles/singapore/hand-index.ts";
import type { riichiHandIndex } from "../core/styles/riichi/hand-index.ts";

export type { Seat } from "../core/kernel/game/state.ts";
export type { HintTarget } from "../core/kernel/style.ts";
/**
 * The app only ever plays, shows and stores a playable style (the API and
 * rooms refuse any other), so its `StyleId` is the playable ones: a style the
 * engine knows but the table does not yet needs no entry in the app's
 * per-style maps until it joins `PLAYABLE_STYLES`.
 */
export type { PlayableStyleId as StyleId } from "../core/kernel/style.ts";
export type { ReadyView, ReadyWait, WaitValue, WaitWin } from "../core/kernel/ready.ts";
export type { LedgerEntry, MeldState, Phase, HandResult } from "../core/kernel/game/state.ts";
export type { Wind, Tile } from "../core/kernel/tiles.ts";
export type { Action, ActionType, ClaimKind, WinKind } from "../core/kernel/game/actions.ts";
export type { GameView, PlayerView, OpponentView, FishingView, ClaimWindowView } from "../core/kernel/game/view.ts";
export type { BotLevel } from "../core/styles/western/game/bot.ts";
export type {
  ClosestHand,
  HandDetail,
  HandGroup,
  HandReading,
  HandSample,
  HintStyle,
  PinnedHand,
} from "../core/styles/western/game/closest.ts";
export type { Tier, PageRefs } from "../core/styles/western/patterns/types.ts";
export type { HandSet } from "../core/styles/western/patterns/table.ts";
export type {
  CheckerPayload,
  HouseRules,
  OutcomeHand,
  OutcomePayload,
  OutcomePattern,
  PondEntry,
  SeatSelectionPayload,
  StatePayload,
  TableSeat,
  WaitPanelEntry,
} from "./session.ts";
export type { PracticeAim, PracticeHand, PracticeKind, PracticeQuestion } from "./practice.ts";
export type {
  SgPracticeKind,
  SgPracticeQuestion,
  SgPracticeRules,
  SgPracticeScore,
} from "./practice-singapore.ts";
export type { RiPracticeKind, RiPracticeQuestion, RiPracticeScore } from "./practice-riichi.ts";
export type { ReportDevice, ReportInfo, ReportScreen, ReportSettings } from "./report.ts";
export type { LobbyPayload, LobbySeat, RoomPayload, RoomSettings } from "./room.ts";
export type { LocalApi } from "./local.ts";
export type { CourseList, CourseStatus, Expect } from "./course.ts";

/**
 * Any answer that carries the table: a state, a move, a step, a new hand, a
 * review board or a resumed game. The extras are set only by some of them.
 */
export interface TablePayload extends StatePayload {
  /** The words for what happened, one line each. */
  readonly events?: readonly string[];
  /** The log starts afresh (a new game, an undo, a resumed hand). */
  readonly replaceLog?: boolean;
  /** A review board's name and title (`/api/scenario`). */
  readonly state?: string;
  readonly title?: string;
  /** A resumed hand that had to start again. */
  readonly restartedHand?: boolean;
  /** A lesson's game: the step in hand (`/api/course/*`, `course.ts`). */
  readonly course?: CourseStatus;
}

/** `/api/step` when the bots have nothing left to do. */
export interface StepDone {
  readonly done: true;
}

export type ClosestPayload = ReturnType<typeof closestForView>;
/** `/api/closest` in a Singapore game: the scoring targets nearest to you. */
export type StyleHintsAnswer = StyleHintsPayload;
export type HandIndexPayload = ReturnType<typeof handIndex>;
export type SingaporeHandIndexPayload = ReturnType<typeof singaporeHandIndex>;
export type RiichiHandIndexPayload = ReturnType<typeof riichiHandIndex>;
export type HouseRulesPayload = ReturnType<typeof houseRulesPayload>;
export type PracticePayload = ReturnType<typeof practiceQuestion>;

/** A copy the table may change (a cloned payload staged for an animation). */
export type Mutable<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? Mutable<U>[]
    : T extends object
      ? { -readonly [K in keyof T]: Mutable<T[K]> }
      : T;
