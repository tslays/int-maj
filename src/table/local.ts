/**
 * The table's API, answered inside the browser.
 *
 * The app has no server: the 3D table (`app/src/main.ts`) hands each request
 * to `request` here, and `routeApi` answers it from an in-page `GameStore`.
 * Answers pass through a JSON round trip, so the table only ever sees plain
 * data - never a live engine object.
 *
 * After every answer about the dealt game, its seed and decisions are written
 * to storage, so closing the tab (or iOS evicting it) never loses a hand:
 * `resume` replays the saved steps through the reducer and continues. If a
 * new version can no longer replay the hand in progress, that hand starts
 * again from its checkpoint; the game and its scores are kept.
 */

import { createApiContext, routeApi } from "./api.ts";
import type { GameView } from "../core/kernel/game/view.ts";
import { isPlayableStyle } from "../core/kernel/style.ts";
import { describeForSeat } from "../core/kernel/game/describe.ts";
import { buildReport, buildScreenReport, type ReportInfo } from "./report.ts";
import { isSessionSnapshot, statePayload } from "./session.ts";

/** The shapes the table receives, for `import type { ... } from "engine"`. */
export type * from "./app-types.ts";

/** Bump the suffix when a saved game can no longer be replayed. */
export const SAVE_KEY = "int-maj:game:v1";

/** The subset of the Web Storage API this module uses. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocalApi {
  /** Same contract as the client's `fetch` wrapper: resolve data or throw. */
  request(path: string, body?: unknown): Promise<unknown>;
  /**
   * The saved game's first payload, or null when there is nothing to resume.
   * `restartedHand: true` on it means the hand in progress had to start again.
   */
  resume(): unknown;
  /** Forget the saved game. */
  clear(): void;
  /**
   * The problem-report text for this device's game, or null before one is
   * dealt. Sent from another screen (an online room, Practice) with no game
   * here, it is a report with an empty replay that says where the tester was.
   */
  report(info: ReportInfo): string | null;
  /**
   * Keep the latest view of a game played elsewhere (an online room) under
   * `game`, so `/api/closest?game=` answers for it like a local game.
   */
  remember(game: string, view: unknown, style?: string): void;
}

/** What the app tells the table about itself. */
export interface LocalApiOptions {
  /** The app's build id: a newly dealt game records it, and its report names it. */
  readonly build?: string;
}

export function createLocalApi(storage: KeyValueStorage | null, options: LocalApiOptions = {}): LocalApi {
  const context = createApiContext();
  // Only the dealt game is saved; review scenarios never overwrite it.
  let saved: string | null = null;

  function save(id: string): void {
    const snapshot = context.store.snapshot(id);
    if (storage === null || snapshot === undefined) return;
    try {
      storage.setItem(SAVE_KEY, JSON.stringify(snapshot));
    } catch {
      // Storage full or refused (private mode): play on without saving.
    }
  }

  function clear(): void {
    try {
      storage?.removeItem(SAVE_KEY);
    } catch {
      // Nothing to clear.
    }
  }

  return {
    async request(path, body) {
      const url = new URL(path, "http://local.invalid");
      const answer = routeApi(context, {
        method: body === undefined ? "GET" : "POST",
        path: url.pathname,
        query: url.searchParams,
        body,
      });
      if (answer === null) throw new Error(`not found: ${url.pathname}`);
      const data = JSON.parse(JSON.stringify(answer.body)) as Record<string, unknown>;
      if (answer.status >= 400) {
        throw new Error(typeof data.error === "string" ? data.error : `HTTP ${answer.status}`);
      }
      if (url.pathname === "/api/new" && typeof data.game === "string") {
        saved = data.game;
        if (options.build !== undefined) context.store.noteDealtBuild(saved, options.build);
      }
      const game = (body as { game?: unknown } | undefined)?.game ?? data.game;
      if (body !== undefined && game === saved && saved !== null) save(saved);
      return data;
    },

    resume() {
      let text: string | null = null;
      try {
        text = storage?.getItem(SAVE_KEY) ?? null;
      } catch {
        return null;
      }
      if (text === null) return null;
      let snapshot: unknown;
      try {
        snapshot = JSON.parse(text);
      } catch {
        clear();
        return null;
      }
      if (!isSessionSnapshot(snapshot)) {
        clear();
        return null;
      }
      const restored = context.store.restore(snapshot);
      if ("error" in restored) {
        clear();
        return null;
      }
      saved = restored.session.id;
      // A hand that had to start again is saved as such at once.
      if (restored.restartedHand === true) save(saved);
      return JSON.parse(
        JSON.stringify({
          ...statePayload(restored.session),
          events: restored.events.flatMap((event) => describeForSeat(event, restored.session.seat).split("\n")),
          replaceLog: true,
          ...(restored.restartedHand === true ? { restartedHand: true } : {}),
        }),
      );
    },

    clear,

    remember(game, view, style) {
      context.views.clear();
      context.viewStyles.clear();
      context.views.set(game, view as GameView);
      if (isPlayableStyle(style)) context.viewStyles.set(game, style);
    },

    report(info) {
      const session = saved === null ? undefined : context.store.get(saved);
      if (session !== undefined) return buildReport(session, info);
      // From a room or Practice with no game on this device, the header still says where the tester was.
      return info.screen === undefined || info.screen.kind === "game" ? null : buildScreenReport(info);
    },
  };
}
