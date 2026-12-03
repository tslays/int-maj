import assert from "node:assert/strict";

// Registers the styles: the free hand asks a style's bot directly.
import "../../src/core/styles/index.ts";
import { createApiContext, routeApi, type ApiContext } from "../../src/table/api.ts";
import { expectMatches, type CourseStatus } from "../../src/table/course.ts";
import type { Action } from "../../src/core/kernel/game/actions.ts";
import { styleFor } from "../../src/core/kernel/style.ts";
import { viewFor } from "../../src/core/kernel/game/view.ts";
import type { TablePayload } from "../../src/table/app-types.ts";

export type Answer = TablePayload & { readonly course?: CourseStatus; readonly done?: true };

export function call(context: ApiContext, path: string, body?: unknown): Answer {
  const url = new URL(path, "http://local.invalid");
  const answer = routeApi(context, { method: body === undefined ? "GET" : "POST", path: url.pathname, query: url.searchParams, body });
  assert.ok(answer !== null, path);
  assert.equal(answer.status, 200, `${path}: ${JSON.stringify(answer.body)}`);
  return JSON.parse(JSON.stringify(answer.body)) as Answer;
}

/** What the player did at each step, for a lesson's trace. */
interface Played {
  readonly step: number;
  readonly did: string;
}

/**
 * Play a lesson through as the app does: Next and lifts at once, the move
 * each step asks for when it is offered, a Pass the course sends for you, a
 * draw when it is all you can do, the bots when you have nothing to do, and
 * in a free hand the Easy bot's choice for you.
 */
export function playLesson(
  style: string,
  lesson: number,
  log?: (line: string) => void,
  track: "beginner" | "advanced" = "beginner",
): { readonly played: Played[]; readonly last: Answer; readonly answers: Answer[] } {
  const context = createApiContext();
  let payload = call(context, "/api/course/start", { style, lesson, track });
  const answers: Answer[] = [payload];
  const game = payload.game;
  const played: Played[] = [];
  for (let guard = 0; guard < 2000; guard++) {
    const course = payload.course!;
    answers.push(payload);
    if (course.done) return { played, last: payload, answers };
    const expect = course.expect!;
    if ("next" in expect || ("lift" in expect)) {
      // A claim window still open closes first.
      if (payload.view.phase === "claim" && payload.legalActions.length === 0) {
        payload = call(context, "/api/step", { game });
        continue;
      }
      played.push({ step: course.step, did: "next" in expect ? "next" : `lift ${expect.lift[0]}` });
      payload = call(context, "/api/course/next", { game, ...("lift" in expect ? { tile: expect.lift[0] } : {}) });
      continue;
    }
    const legal = payload.legalActions as readonly Action[];
    if (legal.length === 0) {
      const next = call(context, "/api/step", { game });
      if (next.done === true) {
        payload = call(context, `/api/state?game=${game}`);
        assert.ok(payload.legalActions.length > 0 || payload.view.phase === "finished", `lesson ${lesson} stalled at step ${course.step}`);
        if (payload.view.phase === "finished" && !("play" in expect)) assert.fail(`lesson ${lesson} ended before step ${course.step}`);
        continue;
      }
      if (log) for (const line of next.events ?? []) log(`    ${line}`);
      payload = next;
      continue;
    }
    let action: Action | undefined;
    if ("play" in expect) {
      const state = context.store.state(game)!;
      action = styleFor(state).bot(viewFor(state, payload.seat), payload.seat, "easy") ?? undefined;
    } else if (course.skip !== null) action = course.skip;
    else if (legal.length === 1 && legal[0]!.type === "Draw") action = legal[0];
    else action = legal.find((item) => expectMatches(expect, item));
    assert.ok(action !== undefined, `lesson ${lesson} step ${course.step}: nothing to do among ${legal.map((item) => item.type).join(", ")}`);
    played.push({ step: course.step, did: action.type === "Discard" ? `throw ${action.tile}` : action.type });
    payload = call(context, "/api/move", { game, action });
    if (log) for (const line of payload.events ?? []) log(`    ${line}`);
  }
  assert.fail(`lesson ${lesson} did not finish`);
}

