/**
 * The online room's Durable Object and the app Worker's room routes
 * (docs/MULTIPLAYER.md, M2), with the Workers runtime stood in for:
 *   - a room opens once per code and is joined over a WebSocket
 *   - each socket gets its own seat's payload; strangers get nothing
 *   - bots and timed-out people are moved by the alarm, stale alarms do nothing
 *   - a dropped phone's seat goes to the bot; the room survives hibernation
 *   - the routes validate codes, rate-limit new rooms, and need the binding
 *   - a room opened with a style deals in it; a style nobody plays is refused
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chooseAction } from "../../src/core/styles/western/game/bot.ts";
import type { Seat } from "../../src/core/kernel/game/state.ts";
import { EXPIRE_MS, RoomObject, type RoomObjectState, type RoomRuntime, type RoomSocket, type RoomStorage } from "../../src/worker/room-object.ts";
import { handleRoom, isRoomCode, newCode, type RoomNamespace } from "../../src/worker/room-route.ts";

class FakeSocket implements RoomSocket {
  readonly sent: Record<string, unknown>[] = [];
  closed = false;
  private attachment: unknown = null;
  send(message: string): void {
    this.sent.push(JSON.parse(message) as Record<string, unknown>);
  }
  close(): void {
    this.closed = true;
  }
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return this.attachment;
  }
  last(type: string): Record<string, unknown> | undefined {
    return this.sent.findLast((message) => message.type === type);
  }
}

class FakeState implements RoomObjectState {
  readonly data = new Map<string, unknown>();
  alarm: number | null = null;
  sockets: FakeSocket[] = [];
  readonly storage: RoomStorage = {
    get: async <T>(key: string) => structuredClone(this.data.get(key)) as T | undefined,
    put: async (key, value) => void this.data.set(key, structuredClone(value)),
    delete: async (key) => this.data.delete(key),
    deleteAll: async () => this.data.clear(),
    setAlarm: async (time) => void (this.alarm = time),
    deleteAlarm: async () => void (this.alarm = null),
  };
  acceptWebSocket(socket: RoomSocket): void {
    this.sockets.push(socket as FakeSocket);
  }
  getWebSockets(): RoomSocket[] {
    return this.sockets.filter((socket) => !socket.closed);
  }
}

function runtime(): RoomRuntime & { clock: number } {
  let n = 0;
  const fake = {
    clock: 1_000_000,
    now: () => fake.clock,
    random: () => `secret-${++n}`,
    pair: () => ({ client: {}, server: new FakeSocket() }),
    // Node's Response refuses status 101; the test only needs the server end accepted.
    upgrade: () => new Response(null, { status: 204 }),
  };
  return fake;
}

const upgrade = () => new Request("https://room/", { headers: { upgrade: "websocket" } });

async function openRoom() {
  const state = new FakeState();
  const clock = runtime();
  const object = new RoomObject(state, {}, clock);
  const created = await object.fetch(new Request("https://room/create?code=ABCD", { method: "POST" }));
  assert.equal(created.status, 201);
  return { state, clock, object };
}

async function connect(object: RoomObject, state: FakeState): Promise<FakeSocket> {
  await object.fetch(upgrade());
  return state.sockets.at(-1)!;
}

const say = (object: RoomObject, socket: FakeSocket, message: unknown) =>
  object.webSocketMessage(socket, JSON.stringify(message));

interface Payload {
  readonly you: Seat;
  readonly room: { readonly waitingOn: { seat: Seat; human: boolean } | null; readonly seats: { connected: boolean }[] };
  readonly state: { readonly view: Parameters<typeof chooseAction>[0]; readonly seat: Seat; readonly outcome: unknown } | null;
}

const latest = (socket: FakeSocket) => socket.last("room") as unknown as Payload;

describe("room object", () => {
  it("opens a room once and refuses a socket before it exists or without an upgrade", async () => {
    const { object } = await openRoom();
    const again = await object.fetch(new Request("https://room/create?code=ABCD", { method: "POST" }));
    assert.equal(again.status, 409);
    assert.equal((await object.fetch(new Request("https://room/"))).status, 426);
    const empty = new RoomObject(new FakeState(), {}, runtime());
    assert.equal((await empty.fetch(upgrade())).status, 404);
  });

  it("seats two phones, deals, and sends each only its own seat", async () => {
    const { state, object } = await openRoom();
    const ann = await connect(object, state);
    const bo = await connect(object, state);
    const stranger = await connect(object, state);
    await say(object, stranger, { type: "start" });
    assert.equal(stranger.last("error")?.error, "join the room first");

    await say(object, ann, { type: "join", protocol: 1, name: "Ann" });
    await say(object, bo, { type: "join", protocol: 1, name: "Bo", token: "bo-token" });
    assert.deepEqual(ann.last("seated"), { type: "seated", seat: "E", token: "secret-1" });
    assert.deepEqual(bo.last("seated"), { type: "seated", seat: "S", token: "bo-token" });
    await say(object, ann, { type: "join", protocol: 1, name: "Ann again" });
    assert.equal(ann.last("error")?.error, "you are already seated");

    await say(object, bo, { type: "start" });
    assert.equal(latest(ann).state!.seat, "E");
    assert.equal(latest(bo).state!.seat, "S");
    assert.equal(stranger.last("room"), undefined, "an unseated socket is told nothing");
    assert.notDeepEqual(latest(ann).state!.view.player.hand, latest(bo).state!.view.player.hand);
    await say(object, ann, { type: "ping" });
    assert.deepEqual(ann.sent.at(-1), { type: "pong" });
    await object.webSocketMessage(ann, "not json");
    assert.equal(ann.last("error")?.error, "unreadable message");
  });

  it("plays a hand: people by message, bots and the next deal by alarm", async () => {
    const { state, clock, object } = await openRoom();
    const sockets = { E: await connect(object, state), S: await connect(object, state) } as Record<Seat, FakeSocket>;
    await say(object, sockets.E, { type: "join", protocol: 1, name: "Ann" });
    await say(object, sockets.S, { type: "join", protocol: 1, name: "Bo" });
    await say(object, sockets.E, { type: "configure", settings: { turnSeconds: null } });
    await say(object, sockets.E, { type: "start" });

    let botMoves = 0;
    for (let i = 0; i < 2000; i++) {
      const payload = latest(sockets.E);
      const waiting = payload.room.waitingOn;
      if (waiting === null) break;
      if (waiting.human) {
        assert.equal(state.alarm, null, "no clock when the room waits for ever");
        const own = latest(sockets[waiting.seat]);
        const action = chooseAction(own.state!.view, waiting.seat)!;
        await say(object, sockets[waiting.seat], { type: "act", action });
        assert.equal(sockets[waiting.seat].last("error"), undefined);
      } else {
        assert.ok(state.alarm !== null, "a bot's move is on the alarm");
        clock.clock = state.alarm;
        await object.alarm();
        botMoves++;
      }
    }
    assert.ok(latest(sockets.E).state!.outcome !== null, "the hand ended");
    assert.ok(botMoves > 10);

    await say(object, sockets.E, { type: "next" });
    assert.equal(latest(sockets.E).room.waitingOn, null, "one person asking is not enough");
    await say(object, sockets.S, { type: "next" });
    assert.notEqual(latest(sockets.E).room.waitingOn, null, "the next hand is dealt");
  });

  it("moves a person whose time ran out, once, and ignores a stale alarm", async () => {
    const { state, clock, object } = await openRoom();
    const sockets = [await connect(object, state), await connect(object, state), await connect(object, state), await connect(object, state)];
    for (const [index, socket] of sockets.entries()) await say(object, socket, { type: "join", protocol: 1, name: `P${index}` });
    await say(object, sockets[0]!, { type: "start" });
    const waiting = latest(sockets[0]!).room.waitingOn!;
    assert.equal(waiting.human, true);
    assert.equal(state.alarm, clock.clock + 15_000);
    const timer = state.data.get("timer") as { stamp: number };
    const steps = () => (state.data.get("room") as { game: { steps: unknown[] } }).game.steps.length;
    assert.equal(steps(), timer.stamp);

    clock.clock = state.alarm!;
    await object.alarm();
    assert.equal(steps(), timer.stamp + 1, "the room moved for them");

    // A deadline set for a decision already taken changes nothing.
    const before = JSON.stringify(state.data.get("room"));
    state.data.set("timer", { kind: "turn", stamp: timer.stamp, at: 0 });
    await object.alarm();
    assert.equal(JSON.stringify(state.data.get("room")), before);
  });

  it("hands a dropped phone's seat to the bot and keeps the room through hibernation", async () => {
    const { state, clock, object } = await openRoom();
    const ann = await connect(object, state);
    await say(object, ann, { type: "join", protocol: 1, name: "Ann", token: "ann" });
    await say(object, ann, { type: "start" });

    ann.closed = true;
    await object.webSocketClose(ann);
    const snapshot = state.data.get("room") as { players: Record<string, unknown> };
    assert.ok(snapshot.players.E !== undefined, "the seat is kept for the phone's return");

    // The object wakes from hibernation with no memory: only storage and sockets.
    const woken = new RoomObject(state, {}, clock);
    const back = await connect(woken, state);
    await say(woken, back, { type: "join", protocol: 1, name: "", token: "ann" });
    assert.deepEqual(back.last("seated"), { type: "seated", seat: "E", token: "ann" });
    assert.equal(latest(back).room.seats[0]!.connected, true);
    assert.equal(latest(back).state!.seat, "E");

    const later = new RoomObject(state, {}, clock);
    await say(later, back, { type: "ping" });
    assert.deepEqual(back.sent.at(-1), { type: "pong" });
    await say(later, back, { type: "leave" });
    assert.deepEqual(back.last("left"), { type: "left" });
  });
});

describe("room style", () => {
  it("opens a Singapore room, shows the style in the lobby, and deals in it", async () => {
    const state = new FakeState();
    const object = new RoomObject(state, {}, runtime());
    const created = await object.fetch(new Request("https://room/create?code=SGPR&style=singapore", { method: "POST" }));
    assert.equal(created.status, 201);
    const ann = await connect(object, state);
    await say(object, ann, { type: "join", protocol: 1, name: "Ann" });
    const lobby = ann.last("room") as { room: { settings: { style?: string } } };
    assert.equal(lobby.room.settings.style, "singapore");
    await say(object, ann, { type: "start" });
    assert.equal((ann.last("room") as { state: { style: string } }).state.style, "singapore");
  });

  it("refuses a style nobody plays, and lets the lobby change the style until the deal", async () => {
    const refused = await new RoomObject(new FakeState(), {}, runtime()).fetch(
      new Request("https://room/create?code=ABCD&style=chinese", { method: "POST" }),
    );
    assert.equal(refused.status, 400);
    const { state, object } = await openRoom();
    const ann = await connect(object, state);
    await say(object, ann, { type: "join", protocol: 1, name: "Ann" });
    await say(object, ann, { type: "configure", settings: { style: "singapore" } });
    assert.equal((ann.last("room") as { room: { settings: { style?: string } } }).room.settings.style, "singapore");
    await say(object, ann, { type: "start" });
    await say(object, ann, { type: "configure", settings: { style: "western" } });
    assert.equal(ann.last("error")?.error, "the style is set before the deal");
  });
});

describe("room upkeep", () => {
  it("tells a phone on another protocol to reload", async () => {
    const { state, object } = await openRoom();
    const old = await connect(object, state);
    await say(object, old, { type: "join", name: "Ann" });
    assert.deepEqual(old.sent.at(-1), { type: "reload", protocol: 1 });
    assert.equal(old.last("seated"), undefined);
  });

  it("stops the bots when nobody is here, and closes an empty room after a day", async () => {
    const { state, clock, object } = await openRoom();
    assert.equal((state.data.get("timer") as { kind: string }).kind, "expire", "a room nobody joins expires too");
    const ann = await connect(object, state);
    await say(object, ann, { type: "join", protocol: 1, name: "Ann" });
    await say(object, ann, { type: "start" });
    ann.closed = true;
    await object.webSocketClose(ann);
    const timer = state.data.get("timer") as { kind: string; at: number };
    assert.equal(timer.kind, "expire", "no bot plays on for an empty table");
    assert.equal(timer.at, clock.clock + EXPIRE_MS);

    clock.clock = timer.at;
    await object.alarm();
    assert.equal(state.data.size, 0, "the room is gone");
    assert.equal(state.alarm, null);
    assert.equal((await object.fetch(upgrade())).status, 404);
  });

  it("keeps a room someone came back to", async () => {
    const { state, object } = await openRoom();
    const ann = await connect(object, state);
    await say(object, ann, { type: "join", protocol: 1, name: "Ann" });
    state.data.set("timer", { kind: "expire", stamp: 0, at: 0 });
    await object.alarm();
    assert.ok(state.data.has("room"));
  });
});

describe("room routes", () => {
  function namespace(taken: Set<string> = new Set()) {
    const seen: Request[] = [];
    const rooms: RoomNamespace = {
      idFromName: (name) => name,
      get: (id) => ({
        async fetch(request: Request) {
          seen.push(request);
          if (request.method === "POST") {
            if (taken.has(id as string)) return new Response("{}", { status: 409 });
            taken.add(id as string);
            return new Response("{}", { status: 201 });
          }
          return new Response(`room ${String(id)}`, { status: 200 });
        },
      }),
    };
    return { rooms, seen };
  }

  it("needs the binding", async () => {
    const answer = await handleRoom(new Request("https://int/api/room/new", { method: "POST" }), {});
    assert.equal(answer.status, 503);
  });

  it("opens a room under a fresh readable code, drawing again when one is taken", async () => {
    const draws = [new Uint8Array([0, 0, 0, 0]), new Uint8Array([1, 2, 3, 4])];
    const { rooms } = namespace(new Set(["AAAA"]));
    const answer = await handleRoom(new Request("https://int/api/room/new", { method: "POST" }), { ROOMS: rooms }, () => draws.shift()!);
    assert.equal(answer.status, 201);
    assert.deepEqual(await answer.json(), { code: "CDEF" });
    assert.ok(isRoomCode(newCode()));
    assert.equal(isRoomCode("AB0O"), false);
  });

  it("passes the creator's rules to the new room, and refuses rules nobody plays", async () => {
    const draws = () => new Uint8Array([1, 2, 3, 4]);
    const post = (body?: string) => new Request("https://int/api/room/new", { method: "POST", ...(body === undefined ? {} : { body }) });
    const sg = namespace();
    assert.equal((await handleRoom(post('{"style":"singapore"}'), { ROOMS: sg.rooms }, draws)).status, 201);
    assert.equal(new URL(sg.seen[0]!.url).searchParams.get("style"), "singapore");
    const plain = namespace();
    assert.equal((await handleRoom(post(), { ROOMS: plain.rooms }, draws)).status, 201);
    assert.equal(new URL(plain.seen[0]!.url).searchParams.get("style"), null, "no body: the room's own default");
    for (const body of ['{"style":"chinese"}', "not json", "[1]"]) {
      const bad = namespace();
      assert.equal((await handleRoom(post(body), { ROOMS: bad.rooms }, draws)).status, 400, body);
      assert.equal(bad.seen.length, 0, "no room is opened");
    }
  });

  it("rate-limits new rooms by address", async () => {
    const { rooms } = namespace();
    const answer = await handleRoom(new Request("https://int/api/room/new", { method: "POST" }), {
      ROOMS: rooms,
      ROOM_LIMIT: { limit: async () => ({ success: false }) },
    });
    assert.equal(answer.status, 429);
  });

  it("forwards a WebSocket join to the room named by its code, any case", async () => {
    const { rooms, seen } = namespace();
    const join = await handleRoom(new Request("https://int/api/room/cdef", { headers: { upgrade: "websocket" } }), { ROOMS: rooms });
    assert.equal(await join.text(), "room CDEF");
    assert.equal(seen.length, 1);
    assert.equal((await handleRoom(new Request("https://int/api/room/CDEF"), { ROOMS: rooms })).status, 426);
    assert.equal((await handleRoom(new Request("https://int/api/room/nope!"), { ROOMS: rooms })).status, 404);
  });
});
