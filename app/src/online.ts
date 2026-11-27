/**
 * Playing with friends (docs/MULTIPLAYER.md, M3): the room sheet, the
 * connection to the room, and the pill that says whose turn it is.
 *
 * A room is one table on the server (`/api/room/<code>`, a WebSocket). It
 * pushes this phone a payload for its own seat after every change; each one
 * goes through the same `apply` and `run` as a local answer, so the board, the
 * hints and the result screen work as they do against the bots. Your moves go
 * up the socket (`send`), and the table moves when the room answers.
 *
 * A room plays one style for the whole game: the creator's Rules choice on
 * the start screen (`game-style.ts`), which anyone seated may change in the
 * lobby until the deal. A shared link names it (`?room=CODE&rules=singapore`),
 * so the join sheet says which rules the table plays before you sit down.
 *
 * The room and your seat token are kept in localStorage, so a reload or a
 * dropped connection takes the same seat back. Rejoining is the only way back
 * to a seat: there are no accounts.
 */

import type { Action, LobbyPayload, RoomPayload, Seat, StatePayload, TablePayload } from "engine";
import { gameStyle, roomLink, rulesEntry } from "./game-style.ts";
import { sgRules } from "./sg-rules.ts";
import { houseRules } from "./options.ts";
import { $, onTable, state, storage, toast, type ApplyAnswer } from "./shared.ts";

const SAVE_KEY = "int-maj:room";
const NAME_KEY = "int-maj:name";
const CODE = /^[ACDEFGHJKMNPQRTUVWXY34679]{4}$/;
const PING_MS = 25_000;
/** The room's message format; `PROTOCOL` in src/worker/room-object.ts must match. */
export const PROTOCOL = 1;
/** After the phone wakes, a socket that says nothing for this long is taken for dead. */
const WAKE_CHECK_MS = 4000;
const RELOADED_KEY = "int-maj:room-reloaded";
/** Reconnect after 1, 2, 4 ... seconds, at most 15. */
/** What the room sends this phone (`src/worker/room-object.ts`). */
type ServerMessage =
  | { type: "seated"; seat: Seat; token: string }
  | ({ type: "room" } & RoomPayload)
  | { type: "error"; error: string }
  | { type: "pong" }
  | { type: "left" }
  | { type: "reload"; protocol: number };

/** What the table does for the room (`main.ts`). */
export interface OnlineHooks {
  enterRoom(): void;
  leftRoom(): void;
  apply: ApplyAnswer;
  run(): Promise<void>;
}

/** This phone's place in a room: the code, the name shown, and the token that keeps the seat. */
interface RoomSeat {
  code: string;
  name: string;
  token: string;
}

const retryDelay = (attempt: number) => Math.min(15_000, 1000 * 2 ** attempt);

let hooks: OnlineHooks | null = null;
let socket: WebSocket | null = null;
/** `{ code, token, name }` of the room this phone sits in, or null. */
let seat: RoomSeat | null = null;
let lobby: LobbyPayload | null = null;
let you: Seat | null = null;
let attempt = 0;
let everOpened = false;
let pinger: ReturnType<typeof setInterval> | undefined;
let lastStamp: number | null = null;
/** Pushes are applied one at a time, in order, each after the last animation. */
let queue: Promise<void> = Promise.resolve();
/** The payload a move was sent for: one move per position, never two. */
let sentFor: StatePayload | null = null;
/** Next hand asked for; the result card stays down until the room deals. */
let waitingNext = false;
let clock: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let wakeTimer: ReturnType<typeof setTimeout> | undefined;

function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) storage()?.removeItem(key);
    else storage()?.setItem(key, value);
  } catch {
    // Private mode: the room still plays, a reload just cannot rejoin.
  }
}

function savedSeat(): RoomSeat | null {
  try {
    const value = JSON.parse(read(SAVE_KEY) ?? "null");
    return value !== null && CODE.test(value.code) && typeof value.token === "string" ? value : null;
  } catch {
    return null;
  }
}

export function isOnline(): boolean {
  return seat !== null && state.online === true;
}

/** The room this phone plays in and its seat there, for a problem report; null when not in one. */
export function roomWhere(): { code: string; seat: Seat | null } | null {
  return isOnline() && seat !== null ? { code: seat.code, seat: you } : null;
}

/** Waiting for the others to ask for the next hand. */
export function awaitingNextHand(): boolean {
  return waitingNext;
}

/** Send one of your decisions; the room's answer moves the table. */
export function sendAction(action: Action): void {
  if (sentFor === state.payload) return;
  sentFor = state.payload;
  send({ type: "act", action });
}

export function askNextHand(): void {
  waitingNext = true;
  send({ type: "next" });
  showStatus();
}

function send(message: Record<string, unknown>): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  else toast("Not connected; trying again");
}

/* --------------------------------------------------------- connection */

function connect(): void {
  const place = seat;
  if (place === null) return;
  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${scheme}//${window.location.host}/api/room/${place.code}`);
  socket = ws;
  showStatus();
  ws.addEventListener("open", () => {
    everOpened = true;
    attempt = 0;
    const joining = seat ?? place;
    ws.send(JSON.stringify({ type: "join", protocol: PROTOCOL, name: joining.name, ...(joining.token ? { token: joining.token } : {}) }));
    clearInterval(pinger);
    pinger = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), PING_MS);
    showStatus();
  });
  ws.addEventListener("message", (event) => receive(String(event.data)));
  ws.addEventListener("close", () => {
    if (socket !== ws) return;
    clearInterval(pinger);
    socket = null;
    if (seat === null) return;
    if (!everOpened) {
      // The room never answered: it is closed, or the code is wrong.
      toast(`Room ${seat.code} is not open`);
      forget();
      hooks?.leftRoom();
      return;
    }
    showStatus();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, retryDelay(attempt++));
  });
}

/**
 * The phone came back (unlocked, back to the tab, back online): a closed
 * socket reconnects at once, and an open one must answer a ping quickly, or
 * it is taken for dead (iOS keeps a frozen socket "open") and replaced.
 */
function wake(): void {
  if (seat === null || document.visibilityState === "hidden") return;
  const ws = socket;
  if (ws === null || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
    clearTimeout(retryTimer);
    attempt = 0;
    connect();
    return;
  }
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send('{"type":"ping"}');
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    if (socket !== ws) return;
    socket = null;
    ws.close();
    attempt = 0;
    connect();
  }, WAKE_CHECK_MS);
}

function receive(data: string): void {
  clearTimeout(wakeTimer);
  let message: ServerMessage;
  try {
    message = JSON.parse(data) as ServerMessage;
  } catch {
    return;
  }
  if (message.type === "reload") {
    // This page is older (or newer) than the room. A reload fetches the current build, once.
    let reloaded = false;
    try {
      reloaded = window.sessionStorage.getItem(RELOADED_KEY) !== null;
      window.sessionStorage.setItem(RELOADED_KEY, "1");
    } catch {
      reloaded = true;
    }
    if (!reloaded) {
      toast("A new version is out: reloading");
      setTimeout(() => window.location.reload(), 1200);
    } else {
      toast("This room runs another version of the game");
      forget();
      hooks?.leftRoom();
    }
    return;
  }
  if (message.type === "seated") {
    try {
      window.sessionStorage.removeItem(RELOADED_KEY);
    } catch {
      // Nothing to clear.
    }
    you = message.seat;
    if (seat === null) return;
    seat = { ...seat, token: message.token };
    write(SAVE_KEY, JSON.stringify(seat));
    return;
  }
  if (message.type === "error") {
    sentFor = null;
    toast(message.error);
    return;
  }
  if (message.type === "left") {
    forget();
    hooks?.leftRoom();
    return;
  }
  if (message.type !== "room") return;
  const room = message.room;
  lobby = room;
  renderLobby();
  showStatus();
  const dealtState = message.state;
  if (dealtState === null) return;
  // A change of seats or settings alone moves nothing on the table.
  if (state.online === true && room.stamp === lastStamp && message.events.length === 0) return;
  const first = state.online !== true;
  const dealt = !first && state.payload !== null && dealtState.view.handNumber !== onTable().view.handNumber;
  lastStamp = room.stamp;
  const payload: TablePayload = { ...dealtState, game: `room:${room.code}`, events: message.events };
  queue = queue.then(async () => {
    if (first) {
      // The phone's own game stops at its next step; the room takes the table after it.
      state.online = true;
      while (state.busy) await new Promise((resolve) => setTimeout(resolve, 50));
      hooks?.enterRoom();
    }
    if (dealt) waitingNext = false;
    state.api?.remember(payload.game, payload.view, payload.style);
    sentFor = null;
    await hooks?.apply(payload, first || dealt ? { animated: false, opening: dealt } : {});
    if (first) $("#room-sheet").hidden = true;
    showStatus();
    void hooks?.run();
  }).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)));
}

function join(code: string, name: string): void {
  write(NAME_KEY, name);
  const saved = savedSeat();
  seat = { code, name, token: saved?.code === code ? saved.token : "" };
  write(SAVE_KEY, JSON.stringify(seat));
  everOpened = false;
  attempt = 0;
  lastStamp = null;
  connect();
}

function forget(): void {
  seat = null;
  lobby = null;
  you = null;
  waitingNext = false;
  lastStamp = null;
  write(SAVE_KEY, null);
  const ws = socket;
  socket = null;
  ws?.close();
  clearInterval(pinger);
  clearTimeout(retryTimer);
  clearTimeout(wakeTimer);
  showStatus();
  renderLobby();
}

/** Leave the room for good: the seat goes to a bot, the phone back to its own game. */
export function leaveRoom(): void {
  if (seat === null) return;
  if (socket?.readyState === WebSocket.OPEN) socket.send('{"type":"leave"}');
  forget();
  state.online = false;
}

/* --------------------------------------------------------- the sheet */

/** Play with friends: the start screen opens it too. */
export function openRoomSheet(): void {
  openSheet();
}

function openSheet(prefill = "", rules: string | null = null): void {
  $<HTMLInputElement>("#room-name").value = read(NAME_KEY) ?? "";
  $<HTMLInputElement>("#room-code").value = prefill;
  // A shared link says which rules its table plays; a typed code shows them in the lobby.
  const invite = $("#room-invite");
  invite.hidden = prefill === "";
  invite.textContent = prefill === "" ? "" : `Room ${prefill} · ${rulesEntry(rules).label} rules`;
  renderLobby();
  $("#room-sheet").hidden = false;
}

function renderLobby(): void {
  const inRoom = seat !== null && lobby !== null;
  $("#room-start-view").hidden = inRoom;
  $("#room-lobby-view").hidden = !inRoom;
  if (lobby === null || !inRoom) return;
  $("#room-code-text").textContent = lobby.code;
  const list = $("#room-seats");
  list.replaceChildren(
    ...lobby.seats.map((entry) => {
      const item = document.createElement("li");
      item.className = `room-seat${entry.name === null ? " room-bot" : ""}${entry.connected ? "" : " room-away"}`;
      const name = document.createElement("b");
      name.textContent = entry.name ?? "Bot";
      const note = document.createElement("small");
      note.textContent =
        entry.seat === you ? "you" : entry.name === null ? "plays the empty seat" : entry.connected ? "here" : "away: a bot plays for now";
      item.append(name, note);
      return item;
    }),
  );
  const rules = rulesEntry(lobby.settings.style);
  $("#room-rules-name").textContent = lobby.started ? `${rules.label}, for this game` : rules.kicker;
  for (const button of document.querySelectorAll<HTMLElement>("#room-rules button")) {
    const on = button.dataset.roomRules === rules.id;
    button.classList.toggle("on", on);
    button.setAttribute("aria-checked", String(on));
  }
  $("#room-rules").hidden = lobby.started;
  const timer = lobby.settings.turnSeconds;
  for (const button of document.querySelectorAll<HTMLElement>("#room-timer button")) {
    const on = String(timer) === button.dataset.seconds;
    button.classList.toggle("on", on);
    button.setAttribute("aria-checked", String(on));
  }
  $("#room-start").hidden = lobby.started;
  $("#room-timer-row").hidden = lobby.started;
  $("#room-back").hidden = !lobby.started;
}

async function createRoom(): Promise<void> {
  const name = $<HTMLInputElement>("#room-name").value.trim();
  $<HTMLButtonElement>("#room-create").disabled = true;
  try {
    // The room plays the Rules picked on the start screen; the lobby can still change them.
    const answer = await fetch("/api/room/new", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ style: gameStyle.id }),
    });
    const body = (await answer.json().catch(() => ({}))) as { code?: string; error?: string };
    if (!answer.ok) throw new Error(body.error ?? "Rooms are not available here");
    join(body.code ?? "", name);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    toast(message === "Failed to fetch" ? "No connection" : message);
  } finally {
    $<HTMLButtonElement>("#room-create").disabled = false;
  }
}

async function share(): Promise<void> {
  if (lobby === null) return;
  const style = lobby.settings.style;
  const url = roomLink(`${window.location.origin}${window.location.pathname}`, lobby.code, style);
  const text = `Join my ${rulesEntry(style).label} mahjong table: room ${lobby.code}`;
  try {
    if (typeof navigator.share === "function") await navigator.share({ text, url });
    else {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    }
  } catch {
    // Share sheet closed.
  }
}

/* --------------------------------------------------------- whose turn */

function showStatus(): void {
  const pill = $("#room-status");
  clearInterval(clock);
  if (seat === null) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  const name = (who: Seat) => lobby?.seats.find((entry) => entry.seat === who)?.name ?? "Bot";
  if (socket === null || socket.readyState !== WebSocket.OPEN) {
    pill.textContent = `Room ${seat.code} · reconnecting…`;
    return;
  }
  const waiting = lobby?.waitingOn ?? null;
  if (waitingNext) {
    pill.textContent = "Waiting for the others…";
    return;
  }
  if (lobby === null || waiting === null || !waiting.human) {
    pill.textContent = `Room ${seat.code}`;
    return;
  }
  const seconds = lobby.settings.turnSeconds;
  const label = waiting.seat === you ? "Your turn" : `${name(waiting.seat)}'s turn`;
  if (seconds === null) {
    pill.textContent = label;
    return;
  }
  const ends = Date.now() + seconds * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
    pill.textContent = `${label} · ${left}s`;
    pill.classList.toggle("room-hurry", waiting.seat === you && left <= 10);
  };
  tick();
  clock = setInterval(tick, 1000);
}

/* --------------------------------------------------------- install */

/**
 * `hooks.apply` and `hooks.run` drive the table; `enterRoom` clears the local
 * game off it, `leftRoom` puts the phone's own game back.
 * Returns true when the page takes a seat back (a reload in a room): the
 * phone's own game then stays off the table.
 */
export function installOnline(next: OnlineHooks): boolean {
  hooks = next;
  $("#room-open").addEventListener("click", () => {
    $("#options-sheet").hidden = true;
    openSheet();
  });
  $("#room-close").addEventListener("click", () => ($("#room-sheet").hidden = true));
  $("#room-back").addEventListener("click", () => ($("#room-sheet").hidden = true));
  $("#room-sheet").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) $("#room-sheet").hidden = true;
  });
  $("#room-create").addEventListener("click", () => void createRoom());
  $("#room-join-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const code = $<HTMLInputElement>("#room-code").value.trim().toUpperCase();
    if (!CODE.test(code)) {
      toast("A room code is four letters");
      return;
    }
    join(code, $<HTMLInputElement>("#room-name").value.trim());
  });
  $("#room-share").addEventListener("click", () => void share());
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", wake);
  window.addEventListener("pageshow", wake);
  $("#room-start").addEventListener("click", () => {
    // The house rules are the starter's: the Western ones, and in a Singapore room the Singapore ones.
    const singapore = lobby?.settings.style === "singapore";
    send({ type: "configure", settings: { houseRules: houseRules(), ...(singapore ? { styleOptions: sgRules.styleOptions() } : {}) } });
    send({ type: "start" });
  });
  for (const button of document.querySelectorAll<HTMLElement>("#room-rules button")) {
    button.addEventListener("click", () => send({ type: "configure", settings: { style: button.dataset.roomRules } }));
  }
  for (const button of document.querySelectorAll<HTMLElement>("#room-timer button")) {
    button.addEventListener("click", () => {
      const seconds = button.dataset.seconds === "null" ? null : Number(button.dataset.seconds);
      send({ type: "configure", settings: { turnSeconds: seconds } });
    });
  }
  $("#room-leave").addEventListener("click", () => {
    $("#room-sheet").hidden = true;
    const wasPlaying = state.online === true;
    leaveRoom();
    if (wasPlaying) hooks?.leftRoom();
  });

  const query = new URLSearchParams(window.location.search);
  const linked = query.get("room")?.toUpperCase() ?? null;
  const saved = savedSeat();
  if (linked !== null && CODE.test(linked)) {
    window.history.replaceState(null, "", window.location.pathname);
    if (saved?.code !== linked) {
      // A shared link: ask for a name first; the phone's own game waits underneath.
      openSheet(linked, query.get("rules"));
      return false;
    }
  }
  if (saved !== null) {
    join(saved.code, saved.name);
    return true;
  }
  return false;
}
