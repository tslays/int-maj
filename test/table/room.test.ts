/**
 * Online rooms (docs/MULTIPLAYER.md, M1): several people at one table.
 *   - seats: join, rejoin by token, full room, leaving to a bot
 *   - the room waits on exactly the engine's actor, and only that person may act
 *   - bots play empty and dropped seats, never a connected person's
 *   - a timed-out decision makes the move that changes least, once
 *   - the next hand waits until every connected person asks
 *   - no payload ever carries another seat's concealed tiles
 *   - a snapshot restores the room exactly
 *   - a Singapore room deals, plays, pays and words its events in Singapore
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chooseAction } from "../../src/core/styles/western/game/bot.ts";
import { SEATS, type Seat } from "../../src/core/kernel/game/state.ts";
import { styleFor } from "../../src/core/kernel/style.ts";
import { isRoomError, Room, type RoomPayload, type RoomResult, type RoomSettings } from "../../src/table/room.ts";
import { DEFAULT_HOUSE_RULES } from "../../src/table/session.ts";

function ok<T>(result: RoomResult<T> | null): T {
  assert.ok(result !== null, "expected a change");
  if (isRoomError(result)) assert.fail(result.error);
  return result;
}

function seated(names: readonly string[], seed = "room-test"): Room {
  const room = new Room("TEST");
  names.forEach((name, index) => ok(room.join(name, `token-${index}`)));
  ok(room.start(seed));
  return room;
}

/** Each person plays what the bot policy would, from their own payload. */
function personMove(room: Room, seat: Seat) {
  const view = room.payloadFor(seat).state!.view;
  const action = chooseAction(view, seat);
  assert.ok(action !== null, `${seat} has nothing to do`);
  return action;
}

/** Play until the hand is over; `check` sees every change. */
function playHand(room: Room, check: (events: number) => void = () => {}, limit = 2000): void {
  for (let i = 0; i < limit; i++) {
    const waiting = room.waitingOn();
    if (waiting === null) return;
    const update = waiting.human ? ok(room.act(waiting.seat, personMove(room, waiting.seat))) : ok(room.stepBot());
    check(update.events.length);
  }
  assert.fail("the hand did not end");
}

const TILE_KEY = /^[a-z]+\d*$/;
const ALLOWED = [
  /^state\.view\.player\./,
  /^state\.view\.opponents\[\d+\]\.(melds|discards|flowers|seasons)(\.|\[|$)/,
  /^state\.view\.(lastDiscard|lastDraw|claimWindow)\.tile$/,
  /^state\.view\.fishing\[\d+\]\.wait(\[\d+\])?$/,
  /^state\.(view\.)?legalActions\[\d+\]\.(tile|tiles\[\d+\]|wait\[\d+\])$/,
  /^state\.checker\./,
  // The waits preview names the tile kinds a throw would leave you waiting on, never where they are.
  /^state\.readyAfter\[\d+\]\.(tile|ready\.waits\[\d+\]\.tile)$/,
  /^state\.table\[\d+\]\.(melds|discards|flowers|seasons)(\.|\[|$)/,
  /^state\.pond\[\d+\]\.tile$/,
  /^state\.outcome\./,
];

function tilePaths(value: unknown, path = "", found: { path: string; key: string }[] = []) {
  if (typeof value === "string") {
    if (TILE_KEY.test(value)) found.push({ path, key: value });
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => tilePaths(item, `${path}[${index}]`, found));
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) tilePaths(child, path === "" ? key : `${path}.${key}`, found);
  }
  return found;
}

function assertNoLeak(room: Room, seat: Seat, payload: RoomPayload): void {
  const state = room.inspect()!.state;
  if (state.phase === "finished") return; // the outcome shows the winning hand to all
  const hidden = new Set(state.players.filter((player) => player.seat !== seat).flatMap((player) => player.hand));
  const own = new Set(state.players.find((player) => player.seat === seat)!.hand);
  for (const hit of tilePaths(payload)) {
    if (!hidden.has(hit.key) || own.has(hit.key)) continue;
    assert.ok(
      ALLOWED.some((pattern) => pattern.test(hit.path)),
      `${seat} could see ${hit.key} at ${hit.path}`,
    );
  }
  for (const opponent of payload.state?.view.opponents ?? []) assert.equal("hand" in opponent, false);
}

describe("room seats", () => {
  it("seats people in order, gives a seat back to its token, and fills up", () => {
    const room = new Room("ABCD");
    assert.deepEqual(ok(room.join("  Ann  ", "a")), { seat: "E", rejoined: false });
    assert.deepEqual(ok(room.join("Bo", "b")), { seat: "S", rejoined: false });
    room.disconnect("E");
    assert.deepEqual(room.humans(), ["S"]);
    assert.deepEqual(ok(room.join("whatever", "a")), { seat: "E", rejoined: true });
    ok(room.join("", "c"));
    ok(room.join("Dee with a very long name indeed", "d"));
    assert.deepEqual(room.join("Eve", "e"), { error: "the room is full" });
    const seats = room.lobby().seats;
    assert.deepEqual(
      seats.map((seat) => seat.name),
      ["Ann", "Bo", "Player W", "Dee with a very "],
    );
    room.leave("W");
    assert.deepEqual(ok(room.join("Eve", "e")), { seat: "W", rejoined: false });
  });

  it("needs someone seated to deal, and deals once", () => {
    const room = new Room("ABCD");
    assert.deepEqual(room.start("x"), { error: "nobody is seated" });
    ok(room.join("Ann", "a"));
    ok(room.start("x"));
    assert.deepEqual(room.start("x"), { error: "the game has started" });
    assert.deepEqual(room.configure({ houseRules: { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: false } }), {
      error: "house rules are set before the deal",
    });
    assert.ok(isRoomError(room.configure({ turnSeconds: 2 })));
    assert.equal(ok(room.configure({ turnSeconds: null })).turnSeconds, null);
    assert.deepEqual(room.configure({ style: "western" }), { error: "the style is set before the deal" });
  });

  it("gives every house rule an old client or saved room leaves out its default, off", () => {
    const old = { houseRules: { handSet: "companion", goulashNoHalfLimit: true } } as unknown as Partial<RoomSettings>;
    const room = new Room("ABCD", old);
    assert.deepEqual(room.settings.houseRules, { ...DEFAULT_HOUSE_RULES, goulashNoHalfLimit: true });
    const configured = ok(room.configure({ houseRules: { handSet: "rare" } } as unknown as Partial<RoomSettings>));
    assert.deepEqual(configured.houseRules, { ...DEFAULT_HOUSE_RULES, handSet: "rare" });
    const chosen = ok(room.configure({ houseRules: { ...DEFAULT_HOUSE_RULES, eastOncePerPlayer: true } }));
    assert.equal(chosen.houseRules.eastOncePerPlayer, true);
  });

  it("plays Western unless told otherwise, and refuses an unknown style", () => {
    const room = new Room("ABCD");
    assert.equal(room.settings.style, undefined);
    assert.ok(isRoomError(room.configure({ style: "chinese" as never })));
    assert.equal(ok(room.configure({ style: "western" })).style, "western");
    ok(room.join("Ann", "a"));
    ok(room.start("x"));
    assert.equal(room.payloadFor("E").state?.style ?? room.payloadFor("S").state?.style, "western");
  });
});

describe("room play", () => {
  it("four people play a hand to the end, each seeing only their own tiles", () => {
    const room = seated(["A", "B", "C", "D"]);
    let changes = 0;
    playHand(room, () => {
      changes++;
      if (changes % 7 !== 0) return; // a sample keeps the test quick
      for (const seat of SEATS) assertNoLeak(room, seat, room.payloadFor(seat));
    });
    assert.equal(room.inspect()!.state.phase, "finished");
    assert.ok(changes > 20);
    for (const seat of SEATS) assert.equal(room.payloadFor(seat).state!.seat, seat);
  });

  it("waits on the engine's actor and lets only that person act", () => {
    const room = seated(["A", "B", "C", "D"]);
    const waiting = room.waitingOn()!;
    assert.equal(waiting.human, true);
    assert.equal(room.stepBot(), null, "a bot never plays a connected person's seat");
    const other = SEATS.find((seat) => seat !== waiting.seat)!;
    const action = personMove(room, waiting.seat);
    assert.ok(isRoomError(room.act(other, action)), "acting for another seat is refused");
    assert.ok(isRoomError(room.act(other, { ...action, seat: other })), "acting out of turn is refused");
    const before = room.stamp();
    ok(room.act(waiting.seat, action));
    assert.equal(room.stamp(), before + 1);
  });

  it("lets bots play the empty seats and a dropped person's seat", () => {
    const room = seated(["Solo"]);
    let botMoves = 0;
    for (let i = 0; i < 400 && room.waitingOn() !== null; i++) {
      const waiting = room.waitingOn()!;
      assert.equal(waiting.human, waiting.seat === "E");
      if (waiting.human) {
        room.disconnect("E");
        assert.equal(room.waitingOn()!.human, false);
        ok(room.stepBot());
        ok(room.join("Solo", "token-0"));
      } else {
        ok(room.stepBot());
        botMoves++;
      }
    }
    assert.ok(botMoves > 10);
  });

  it("makes the least move for a person whose time ran out, once", () => {
    const room = seated(["A", "B", "C", "D"]);
    for (let i = 0; i < 200; i++) {
      const stamp = room.stamp();
      const waiting = room.waitingOn();
      if (waiting === null) break;
      const session = room.inspect()!;
      const legal = room.payloadFor(waiting.seat).state!.legalActions;
      ok(room.timeout(stamp));
      const taken = room.inspect()!.steps.at(-1)!;
      assert.equal(room.timeout(stamp), null, "a stale deadline changes nothing");
      if (legal.some((action) => action.type === "Pass")) assert.equal(taken.type, "Pass");
      else if (legal.some((action) => action.type === "Draw")) assert.equal(taken.type, "Draw");
      else if (session.state.lastDraw?.seat === waiting.seat && taken.type === "Discard") {
        assert.equal(taken.tile, session.state.lastDraw.tile);
      }
    }
  });

  it("deals the next hand once every connected person asks", () => {
    const room = seated(["A", "B"]);
    playHand(room);
    assert.ok(isRoomError(room.nextHand("W")), "a bot seat cannot ask");
    assert.equal(ok(room.nextHand("E")).dealt, false);
    assert.deepEqual(
      room.lobby().seats.map((seat) => seat.ready),
      [true, false, false, false],
    );
    const dealt = ok(room.nextHand("S"));
    assert.equal(dealt.dealt, true);
    assert.ok(dealt.events.length > 0);
    assert.notEqual(room.inspect()!.state.phase, "finished");
    assert.ok(isRoomError(room.nextHand("E")), "only after a finished hand");
  });

  it("restores from its snapshot to the same table", () => {
    const room = seated(["A", "B", "C"]);
    for (let i = 0; i < 25; i++) {
      const waiting = room.waitingOn()!;
      if (waiting.human) ok(room.act(waiting.seat, personMove(room, waiting.seat)));
      else ok(room.stepBot());
    }
    const snapshot = JSON.parse(JSON.stringify(room.snapshot()));
    const copy = ok(Room.restore(snapshot));
    assert.deepEqual(copy.humans(), [], "everyone rejoins after a restore");
    for (const [index, seat] of (["E", "S", "W"] as const).entries()) {
      assert.deepEqual(ok(copy.join("", `token-${index}`)), { seat, rejoined: true });
    }
    for (const seat of SEATS) assert.deepEqual(copy.payloadFor(seat).state, room.payloadFor(seat).state);
    assert.equal(copy.stamp(), room.stamp());
    assert.ok(isRoomError(Room.restore({ ...snapshot, version: 2 })));
  });

  it("words events per seat: nobody reads another seat's drawn tile", () => {
    const room = seated(["A", "B", "C", "D"]);
    for (let i = 0; i < 60; i++) {
      const waiting = room.waitingOn();
      if (waiting === null) break;
      const update = ok(room.act(waiting.seat, personMove(room, waiting.seat)));
      for (const event of update.events) {
        if (event.type !== "Drew") continue;
        const own = room.payloadFor(event.seat, [event]).events.join(" ");
        for (const seat of SEATS.filter((other) => other !== event.seat)) {
          const words = room.payloadFor(seat, [event]).events.join(" ");
          assert.match(words, /draws a tile/);
          assert.notEqual(words, own, `${seat} read ${event.seat}'s draw: ${words}`);
        }
      }
    }
  });
});

describe("Singapore rooms", () => {
  function singapore(names: readonly string[], seed = "sg-room"): Room {
    const room = new Room("SGPR", { style: "singapore" });
    names.forEach((name, index) => ok(room.join(name, `token-${index}`)));
    ok(room.start(seed));
    return room;
  }

  /** A person plays what the table's own style's bot would. */
  function styleMove(room: Room, seat: Seat) {
    const view = room.payloadFor(seat).state!.view;
    const action = styleFor(room.inspect()!.state).bot(view, seat, "hard");
    assert.ok(action !== null, `${seat} has nothing to do`);
    return action;
  }

  it("deals in Singapore and shows the style in the lobby", () => {
    const room = singapore(["Ann", "Bo"]);
    assert.equal(room.lobby().settings.style, "singapore");
    for (const seat of SEATS) assert.equal(room.payloadFor(seat).state!.style, "singapore");
  });

  it("plays hands to a result with payments, never showing another seat's tiles", () => {
    const room = singapore(["Ann", "Bo", "Cy"]);
    const words: string[] = [];
    let changes = 0;
    let won = false;
    for (let hand = 0; hand < 6 && !won; hand++) {
      for (let i = 0; i < 3000 && room.waitingOn() !== null; i++) {
        const waiting = room.waitingOn()!;
        const update = waiting.human ? ok(room.act(waiting.seat, styleMove(room, waiting.seat))) : ok(room.stepBot());
        words.push(...room.payloadFor("E", update.events).events);
        if (++changes % 11 === 0) for (const seat of SEATS) assertNoLeak(room, seat, room.payloadFor(seat));
      }
      const outcome = room.inspect()!.state;
      assert.equal(outcome.phase, "finished", "the hand ends");
      won = words.some((line) => / wins .* tai\)/.test(line));
      if (!won) for (const seat of ["E", "S", "W"] as const) ok(room.nextHand(seat));
    }
    assert.ok(won, "a hand was won within six deals");
    assert.ok(words.some((line) => / pays /.test(line)), "the payments are worded");
  });

  it("deals with the house rules the starter sends, checked before the deal", () => {
    const room = new Room("SGHR", { style: "singapore" });
    ok(room.join("Ann", "token-0"));
    const refused = (settings: object) => (room.configure(settings) as { error?: string }).error ?? "";
    assert.match(refused({ styleOptions: { limit: 7 } }), /limit cannot be 7/);
    ok(room.configure({ styleOptions: { minTai: 2, limit: 10, scale: "half" } }));
    ok(room.start("sg-house-rules"));
    assert.deepEqual(room.inspect()!.state.styleOptions, { minTai: 2, limit: 10, scale: "half" });
    assert.deepEqual(room.payloadFor("E").state!.view.styleOptions, { minTai: 2, limit: 10, scale: "half" });
    assert.match(refused({ styleOptions: { minTai: 1 } }), /before the deal/);
    const copy = ok(Room.restore(JSON.parse(JSON.stringify(room.snapshot()))));
    assert.deepEqual(copy.inspect()!.state.styleOptions, { minTai: 2, limit: 10, scale: "half" });
  });

  it("takes the last-tile house rule (H-8) before the deal and keeps it in a saved room", () => {
    const room = new Room("SGLT", { style: "singapore" });
    ok(room.join("Ann", "token-0"));
    const refused = (settings: object) => (room.configure(settings) as { error?: string }).error ?? "";
    assert.match(refused({ styleOptions: { lastTile: "discard" } }), /lastTile cannot be discard/);
    ok(room.configure({ styleOptions: { lastTile: "kong" } }));
    ok(room.start("sg-last-tile"));
    assert.deepEqual(room.inspect()!.state.styleOptions, { lastTile: "kong" });
    assert.deepEqual(room.payloadFor("E").state!.view.styleOptions, { lastTile: "kong" });
    const copy = ok(Room.restore(JSON.parse(JSON.stringify(room.snapshot()))));
    assert.deepEqual(copy.inspect()!.state.styleOptions, { lastTile: "kong" });
  });

  it("deals Western without the Singapore rules when the lobby changed its Rules back", () => {
    const room = new Room("SGWB", { style: "singapore" });
    ok(room.join("Ann", "token-0"));
    ok(room.configure({ styleOptions: { minTai: 2 } }));
    ok(room.configure({ style: "western" }));
    ok(room.start("sg-then-western"));
    assert.equal(room.payloadFor("E").state!.style, "western");
    assert.equal("styleOptions" in room.inspect()!.state, false);
  });

  it("keeps its style through a snapshot, and words another seat's draw without the tile", () => {
    const room = singapore(["Ann", "Bo", "Cy", "Di"]);
    for (let i = 0; i < 40 && room.waitingOn() !== null; i++) {
      const waiting = room.waitingOn()!;
      const update = ok(room.act(waiting.seat, styleMove(room, waiting.seat)));
      for (const event of update.events) {
        if (event.type !== "Drew") continue;
        for (const seat of SEATS.filter((other) => other !== event.seat)) {
          assert.doesNotMatch(room.payloadFor(seat, [event]).events.join(" "), new RegExp(`draws ${event.tile}`));
        }
      }
    }
    const copy = ok(Room.restore(JSON.parse(JSON.stringify(room.snapshot()))));
    assert.equal(copy.settings.style, "singapore");
    assert.equal(copy.payloadFor("E").state!.style, "singapore");
    assert.deepEqual(copy.payloadFor("S").state, room.payloadFor("S").state);
  });
});

describe("Riichi rooms", () => {
  function riichi(options?: Record<string, unknown>): Room {
    const room = new Room("RIIC", { style: "riichi", ...(options === undefined ? {} : { styleOptions: options }) });
    ["Ann", "Bo"].forEach((name, index) => ok(room.join(name, `token-${index}`)));
    ok(room.start("ri-room"));
    return room;
  }

  it("deals in Riichi with the preset the starter chose, and no seat sees another's tiles", () => {
    const room = riichi({ preset: "tournament" });
    assert.equal(room.lobby().settings.style, "riichi");
    for (const seat of SEATS) {
      const payload = room.payloadFor(seat);
      assert.equal(payload.state!.style, "riichi");
      assert.deepEqual(payload.state!.view.scores, { E: 30000, S: 30000, W: 30000, N: 30000 });
      assertNoLeak(room, seat, payload);
    }
  });

  it("refuses a preset Riichi does not offer, before the deal", () => {
    const room = new Room("RIIX", { style: "riichi" });
    assert.ok(isRoomError(room.configure({ styleOptions: { preset: "wrc" } } as unknown as Partial<RoomSettings>)));
    assert.ok(!isRoomError(room.configure({ styleOptions: { preset: "custom", base: "tournament", redFives: true } } as unknown as Partial<RoomSettings>)));
  });
});
