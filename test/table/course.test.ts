import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApiContext, routeApi } from "../../src/table/api.ts";
import { courseFor } from "../../src/table/course.ts";
import { call, playLesson } from "../helpers/course-play.ts";

describe("the Western course", () => {
  const course = courseFor("western")!;

  it("lists its six lessons", () => {
    const list = call(createApiContext(), "/api/course?style=western") as unknown as { lessons: { id: string }[] };
    assert.deepEqual(
      list.lessons.map((lesson) => lesson.id),
      ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
    );
  });

  for (const [index, lesson] of course.lessons.entries()) {
    it(`plays "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("western", index);
      // Every step the player is asked for is done, in order.
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  it("cites a rule for every line, in one short sentence or two", () => {
    for (const lesson of course.lessons) {
      for (const step of lesson.steps) {
        assert.ok(step.cite.length > 0 && step.cite.every((cite) => /^R-\d{3}[a-z]?$/.test(cite)), `${lesson.id}: ${step.say}`);
        assert.ok(step.say.length <= 140, `${lesson.id}: too long: ${step.say}`);
      }
    }
  });

  it("answers every right tap on a tile, and shows only tiles of the hand it names", () => {
    for (const lesson of course.lessons) {
      for (const step of lesson.steps) {
        if (!("lift" in step.expect)) continue;
        assert.ok((step.reply ?? "").length > 0, `${lesson.id}: a reply to "${step.say}"`);
        const shown = step.expect.set ?? step.expect.lift;
        const hand = lesson.stack.hands?.E ?? [];
        for (const tile of [...step.expect.lift, ...shown]) assert.ok(hand.includes(tile), `${lesson.id}: ${tile} is in your hand`);
      }
    }
  });

  it("plays the same way every time", () => {
    assert.deepEqual(playLesson("western", 3).played, playLesson("western", 3).played);
  });

  it("takes only the move the step asks for", () => {
    const context = createApiContext();
    const payload = call(context, "/api/course/start", { style: "western", lesson: 2 });
    // Step 0 is a Next: no move is taken yet.
    const early = routeApi(context, { method: "POST", path: "/api/move", query: new URLSearchParams(), body: { game: payload.game, action: { type: "Discard", seat: "E", tile: "wN" } } });
    assert.equal(early?.status, 400);
    const next = call(context, "/api/course/next", { game: payload.game });
    assert.equal(next.course?.step, 1);
    const wrong = routeApi(context, { method: "POST", path: "/api/move", query: new URLSearchParams(), body: { game: payload.game, action: { type: "Discard", seat: "E", tile: "o2" } } });
    assert.equal(wrong?.status, 400);
    const right = call(context, "/api/move", { game: payload.game, action: { type: "Discard", seat: "E", tile: "wN" } });
    assert.equal(right.course?.step, 2);
    // A lesson is one hand, played once.
    const undo = routeApi(context, { method: "POST", path: "/api/undo", query: new URLSearchParams(), body: { game: payload.game } });
    assert.equal(undo?.status, 400);
  });

  it("refuses a style with no course and a lesson out of range", () => {
    const context = createApiContext();
    assert.equal(routeApi(context, { method: "GET", path: "/api/course", query: new URLSearchParams("style=singapore") })?.status, 404);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 9 } })?.status, 400);
  });
});
