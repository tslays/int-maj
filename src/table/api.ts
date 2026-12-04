/**
 * The table's API routes as one pure function.
 *
 * `routeApi` takes a parsed request (method, path, query, JSON body) and
 * returns `{ status, body }`. It has no I/O: the 3D table calls it in the
 * browser through `src/table/local.ts`, and the tests call it directly, so both
 * exercise exactly the same game, bots and projections.
 *
 *   GET  /api/state?game=     one seat's view, legal actions and wait panel
 *   GET  /api/closest?game=   the catalogue hands your tiles are nearest to;
 *                             a Singapore game answers `{ game, style, targets }`: the scoring
 *                             targets nearest to you, each with its tai, the tiles still needed
 *                             and a chance (`&limit=` up to 6; no styles, pins or seen)
 *                             (&style=likeliest|mixed|discovery picks them; &seen=id:n,id:n
 *                             says how familiar hands are, for the discovery places)
 *                             (`&limit=` up to 100 instead of the default three;
 *                             `&pins=a,b,c` also reports how near each pinned hand is)
 *   GET  /api/hand?pattern=   one catalogue hand's conditions (concealed or open)
 *   GET  /api/house-rules     the hand sets on offer and the hands each leaves out
 *   GET  /api/hands?set=      the hands in play (set: companion, companion-pictured, rare) with the book's headings, for the index
 *   GET  /api/hands?style=singapore  Singapore's index: every element a win can show, with its tai, a line and example tiles
 *   GET  /api/scenario?state= a fixed review board (turn, claim, win, ...)
 *   POST /api/new             deal a game from `{ seed, houseRules, style, styleOptions }`;
 *                             `style` is optional (Western when absent);
 *                             `styleOptions` are that style's own house rules
 *                             (Singapore: `{ minTai, limit, scale }` and the rest)
 *   POST /api/move            apply `{ game, action }`, return events as text
 *   POST /api/step            the next single bot decision, or `{ done }`;
 *                             `{ level }` (easy, medium, hard) sets how well
 *                             the bot plays it, hard when absent
 *   POST /api/undo            replay to before the previous human decision
 *   POST /api/retry           play the current hand again from its deal
 *   POST /api/next            deal the next hand after a finished one, under
 *                             `{ houseRules }` when they are given
 *   GET  /api/course?style=   the style's course: its lessons, in order, and
 *                             its advanced lessons
 *   POST /api/course/start    deal lesson `{ style, lesson, track? }` (from 0;
 *                             track beginner or advanced); every
 *                             answer about a lesson's game carries `course`,
 *                             the step in hand (`course.ts`), and /api/move
 *                             takes only the move the step asks for
 *   POST /api/course/next     `{ game }`: the coach's Next, or a tap while a
 *                             set is shown
 *
 * `houseRules` is `{ handSet: "companion" | "companion-pictured" | "rare",
 * goulashNoHalfLimit, noGoulashAfterDraw, noSameSpecialTwice, eastOncePerPlayer,
 * fishingNoOneSuitDouble: boolean }` (each optional, defaulting to companion and
 * false, so an older client that sends none of the rules gets them all off; "all", the first set, reads as companion, and a stale `winNeedsFish`
 * is ignored); a hand keeps the rules
 * it was dealt with, so a change shows from the next deal.
 */

// Registers the styles: this module runs the turn engine directly.
import "../core/styles/index.ts";
import { handDetail, handIndex, HINT_STYLES, type HintStyle } from "../core/styles/western/game/closest.ts";
import { HAND_SET_EXCLUDED, HAND_SETS } from "../core/styles/western/patterns/table.ts";
import { singaporeHandIndex } from "../core/styles/singapore/hand-index.ts";
import { riichiHandIndex } from "../core/styles/riichi/hand-index.ts";
import { checkRiichiOptions, type RiichiOptions } from "../core/styles/riichi/options.ts";
import { isPracticeKind, practiceQuestion, PRACTICE_KINDS } from "./practice.ts";
import { isSgPracticeKind, sgPracticeQuestion, SG_PRACTICE_KINDS, type SgPracticeRules } from "./practice-singapore.ts";
import { isRiPracticeKind, riPracticeQuestion, RI_PRACTICE_KINDS } from "./practice-riichi.ts";
import { describeForSeat } from "../core/kernel/game/describe.ts";
import { BOT_LEVELS, DEFAULT_BOT_LEVEL, isBotLevel } from "../core/styles/western/game/bot.ts";
import type { Action } from "../core/kernel/game/actions.ts";
import { viewFor, type GameView } from "../core/kernel/game/view.ts";
import { DEFAULT_STYLE, isPlayableStyle, PLAYABLE_STYLES, styleOf, type PlayableStyleId, type StyleId } from "../core/kernel/style.ts";
import {
  checkStyleOptions,
  closestForView,
  DEFAULT_HOUSE_RULES,
  GameStore,
  houseRulesPayload,
  isDone,
  readHandSet,
  statePayload,
  targetsForView,
  type HouseRules,
  type SessionUpdate,
  type StyleOptions,
} from "./session.ts";
import {
  courseAfterMove,
  courseAllows,
  courseHolds,
  courseList,
  courseNext,
  courseStatus,
  courseFor,
  lessonsOf,
  lessonChoice,
  lessonSession,
  type CourseRun,
} from "./course.ts";
import {
  isScenarioName,
  SCENARIOS,
  scenarioSession,
  type ScenarioName,
} from "./scenarios.ts";

export interface ApiRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  /** The parsed JSON body of a POST; ignored for GET. */
  readonly body?: unknown;
}

export interface ApiResponse {
  readonly status: number;
  readonly body: unknown;
  /** The client asked for indented JSON (`&pretty=1`). */
  readonly pretty?: boolean;
}

/** Everything a router needs to remember between requests. */
export interface ApiContext {
  readonly store: GameStore;
  /** Scenario id per name: reloading a state reuses its board until it moves. */
  readonly scenarios: Map<ScenarioName, string>;
  /** Views of games played elsewhere (an online room), by id, for `/api/closest`. */
  readonly views: Map<string, GameView>;
  /** The style of each view in `views` (Western when absent). */
  readonly viewStyles: Map<string, StyleId>;
  /** The lessons being played, by game id: which step each is on. */
  readonly courses: Map<string, CourseRun>;
}

export function createApiContext(store: GameStore = new GameStore()): ApiContext {
  return { store, scenarios: new Map(), views: new Map(), viewStyles: new Map(), courses: new Map() };
}

/** A lesson's answers carry the step in hand; any other game's answer is left as it is. */
function withCourse<T extends object>(context: ApiContext, game: string, body: T): T {
  const run = context.courses.get(game);
  const session = context.store.get(game);
  if (run === undefined || session === undefined) return body;
  return { ...body, course: courseStatus(run, session) };
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "request body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, `${key} is required`);
  }
  return value;
}

function requireAction(record: Record<string, unknown>): Action {
  const value = record.action;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "action is required");
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.type !== "string") {
    throw new ApiError(400, "action.type is required");
  }
  if (typeof candidate.seat !== "string") {
    throw new ApiError(400, "action.seat is required");
  }
  return value as Action;
}

/** The on/off switches of `HouseRules`: every field but the hand set. */
type OptionalRule = Exclude<keyof HouseRules, "handSet">;

/** The body's `houseRules`, or undefined when the request does not set them. */
function optionalHouseRules(record: Record<string, unknown>): HouseRules | undefined {
  const value = record.houseRules;
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "houseRules must be an object");
  }
  const rules = value as Record<string, unknown>;
  const handSet = readHandSet(rules.handSet ?? DEFAULT_HOUSE_RULES.handSet);
  if (handSet === null) {
    throw new ApiError(400, `houseRules.handSet must be one of ${HAND_SETS.join(", ")}`);
  }
  const optional = (name: OptionalRule): boolean => {
    const value = rules[name] ?? DEFAULT_HOUSE_RULES[name];
    if (typeof value !== "boolean") throw new ApiError(400, `houseRules.${name} must be true or false`);
    return value;
  };
  return {
    handSet,
    goulashNoHalfLimit: optional("goulashNoHalfLimit"),
    noGoulashAfterDraw: optional("noGoulashAfterDraw"),
    noSameSpecialTwice: optional("noSameSpecialTwice"),
    eastOncePerPlayer: optional("eastOncePerPlayer"),
    fishingNoOneSuitDouble: optional("fishingNoOneSuitDouble"),
  };
}

/** `/api/new`'s `styleOptions`: the style's own house rules (Singapore's minimum tai, cap and payment scale), checked by the style. */
function optionalStyleOptions(record: Record<string, unknown>, style: StyleId): StyleOptions | undefined {
  if (record.styleOptions === undefined) return undefined;
  const checked = checkStyleOptions(style, record.styleOptions);
  if ("error" in checked) throw new ApiError(400, checked.error);
  return checked.options;
}

/** The public event log as text lines the client can append to its log. */
function responsePayload(update: SessionUpdate, extraEvents: readonly string[] = []) {
  return {
    ...statePayload(update.session),
    events: [
      ...update.events.flatMap((event) => describeForSeat(event, update.session.seat).split("\n")),
      ...extraEvents,
    ],
  };
}

const ok = (body: unknown, pretty = false): ApiResponse => ({ status: 200, body, pretty });
const fail = (status: number, error: string): ApiResponse => ({ status, body: { error } });

/**
 * What each style answers on the routes whose answer is the style's own: the
 * hints panel (`/api/closest`), All hands (`/api/hands`) and the practice
 * drills (`/api/practice`). A new style adds its entry here; the compiler
 * lists this map until it does.
 */
interface StyleRoutes {
  /** The nearest hands or scoring targets for the player's own view. */
  closest(game: string, style: StyleId, view: GameView, query: URLSearchParams): ApiResponse;
  /** The index of every hand the style knows. */
  hands(query: URLSearchParams): ApiResponse;
  /** One practice question, built and graded by the engine. */
  practice(query: URLSearchParams): ApiResponse;
}

/** A positive whole number from the query, or undefined. */
function positiveLimit(query: URLSearchParams): number | undefined {
  const limit = Number(query.get("limit") ?? "");
  return Number.isInteger(limit) && limit > 0 ? limit : undefined;
}

/** The focus list of a practice query: the hands the player missed (at most a handful are honoured). */
const practiceFocus = (query: URLSearchParams) => (query.get("focus") ?? "").split(",").filter((id) => id.length > 0).slice(0, 8);

/** A style whose hints are its own scoring targets (`Style.hints`), not the Western catalogue's hands. */
const targetHints: StyleRoutes["closest"] = (game, style, view, query) => ok(targetsForView(game, style, view, positiveLimit(query)), query.has("pretty"));

const STYLE_ROUTES: Readonly<Record<PlayableStyleId, StyleRoutes>> = {
  western: {
    closest(game, _style, view, query) {
      const style = query.get("style") ?? "likeliest";
      const limit = positiveLimit(query);
      return ok(
        closestForView(
          game,
          view,
          limit === undefined ? undefined : Math.min(limit, 100),
          (query.get("pins") ?? "").split(",").filter((id) => id.length > 0),
          { style: style as HintStyle, familiarity: parseSeen(query.get("seen") ?? "") },
        ),
        query.has("pretty"),
      );
    },
    hands(query) {
      const set = readHandSet(query.get("set") ?? "companion");
      if (set === null) return fail(400, `set must be one of ${HAND_SETS.join(", ")}`);
      return ok(handIndex(HAND_SET_EXCLUDED[set]), query.has("pretty"));
    },
    practice(query) {
      const kind = query.get("kind") ?? "name";
      if (!isPracticeKind(kind)) return fail(400, `kind must be one of ${PRACTICE_KINDS.join(", ")}`);
      const set = readHandSet(query.get("set") ?? "companion");
      if (set === null) return fail(400, `set must be one of ${HAND_SETS.join(", ")}`);
      const seed = query.get("seed") ?? "";
      if (seed.length === 0) return fail(400, "seed is required");
      // Hands the player missed, to ask again sooner.
      return ok(practiceQuestion(seed, kind, HAND_SET_EXCLUDED[set], practiceFocus(query)), query.has("pretty"));
    },
  },
  singapore: {
    closest: targetHints,
    hands: (query) => ok(singaporeHandIndex(), query.has("pretty")),
    practice(query) {
      const kind = query.get("kind") ?? "tai";
      if (!isSgPracticeKind(kind)) return fail(400, `kind must be one of ${SG_PRACTICE_KINDS.join(", ")}`);
      const seed = query.get("seed") ?? "";
      if (seed.length === 0) return fail(400, "seed is required");
      // The player's house rules (H-1, H-2): the questions are graded by them.
      const minTai = Number(query.get("minTai") ?? "1");
      const limit = Number(query.get("limit") ?? "5");
      if (minTai !== 1 && minTai !== 2 && minTai !== 3) return fail(400, "minTai must be 1, 2 or 3");
      if (limit !== 5 && limit !== 10) return fail(400, "limit must be 5 or 10");
      const rules: SgPracticeRules = { minTai, limit };
      return ok(sgPracticeQuestion(seed, kind, rules, practiceFocus(query)), query.has("pretty"));
    },
  },
  riichi: {
    closest: targetHints,
    hands(query) {
      // The table's rules (its `styleOptions`, as JSON): the index shows what they play. Casual when absent.
      const raw = query.get("rules");
      let options: RiichiOptions | undefined;
      if (raw !== null && raw.length > 0) {
        try {
          options = JSON.parse(raw) as RiichiOptions;
          checkRiichiOptions(options as Readonly<Record<string, unknown>>);
        } catch (error) {
          return fail(400, `rules: ${error instanceof Error ? error.message : "not valid JSON"}`);
        }
      }
      return ok(riichiHandIndex(options), query.has("pretty"));
    },
    practice(query) {
      const kind = query.get("kind") ?? "wait";
      if (!isRiPracticeKind(kind)) return fail(400, `kind must be one of ${RI_PRACTICE_KINDS.join(", ")}`);
      const seed = query.get("seed") ?? "";
      if (seed.length === 0) return fail(400, "seed is required");
      // Dealt and graded by the Casual rules, the preset the courses teach.
      return ok(riPracticeQuestion(seed, kind, practiceFocus(query)), query.has("pretty"));
    },
  },
};

function routeGet(context: ApiContext, request: ApiRequest): ApiResponse | null {
  const { store, scenarios } = context;
  if (request.path === "/api/scenario") {
    const name = request.query.get("state") ?? "";
    if (!isScenarioName(name)) return fail(400, `unknown state: ${name}`);
    const session = scenarioSession(store, scenarios, name);
    return ok({
      ...statePayload(session),
      state: name,
      title: SCENARIOS[name].title,
      events: session.events.flatMap((event) => describeForSeat(event, session.seat).split("\n")),
    });
  }

  if (request.path === "/api/state") {
    const id = request.query.get("game");
    if (id === null || id.length === 0) return fail(400, "game is required");
    const session = store.get(id);
    if (session === undefined) return fail(404, `unknown game: ${id}`);
    return ok(withCourse(context, id, statePayload(session)), request.query.has("pretty"));
  }

  if (request.path === "/api/course") {
    const list = courseList(request.query.get("style") ?? "western");
    if (list === null) return fail(404, "this style has no course yet");
    return ok(list, request.query.has("pretty"));
  }

  if (request.path === "/api/closest") {
    const id = request.query.get("game");
    if (id === null || id.length === 0) return fail(400, "game is required");
    const session = store.get(id);
    const remote = context.views.get(id);
    if (session === undefined && remote === undefined) return fail(404, `unknown game: ${id}`);
    // The hint style (Western's panel) is checked whatever the game's style, as it always was.
    const hintStyle = request.query.get("style") ?? "likeliest";
    if (!(HINT_STYLES as readonly string[]).includes(hintStyle)) return fail(400, `style must be one of ${HINT_STYLES.join(", ")}`);
    // The player's own view only, from the game here or the room's latest.
    const view = session === undefined ? remote! : viewFor(session.state, session.seat);
    const gameStyle = session === undefined ? (context.viewStyles.get(id) ?? DEFAULT_STYLE) : styleOf(session.state);
    if (!isPlayableStyle(gameStyle)) return fail(400, `no hints for a ${gameStyle} game`);
    return STYLE_ROUTES[gameStyle].closest(id, gameStyle, view, request.query);
  }

  if (request.path === "/api/house-rules") {
    return ok(houseRulesPayload(), request.query.has("pretty"));
  }
  if (request.path === "/api/hands") {
    const style = request.query.get("style") ?? DEFAULT_STYLE;
    if (!isPlayableStyle(style)) return fail(400, `style must be ${PLAYABLE_STYLES.join(" or ")}`);
    return STYLE_ROUTES[style].hands(request.query);
  }

  if (request.path === "/api/practice") {
    const style = request.query.get("style") ?? DEFAULT_STYLE;
    if (!isPlayableStyle(style)) return fail(400, `style must be ${PLAYABLE_STYLES.join(" or ")}`);
    return STYLE_ROUTES[style].practice(request.query);
  }

  if (request.path === "/api/hand") {
    const id = request.query.get("pattern");
    if (id === null || id.length === 0) return fail(400, "pattern is required");
    const detail = handDetail(id);
    if (detail === null) return fail(404, `unknown hand: ${id}`);
    return ok(detail, request.query.has("pretty"));
  }

  return null;
}

function routePost(context: ApiContext, request: ApiRequest): ApiResponse | null {
  const { store } = context;
  const body = asRecord(request.body);

  if (request.path === "/api/new") {
    const seed = body.seed;
    if (seed !== undefined && typeof seed !== "string" && typeof seed !== "number") {
      throw new ApiError(400, "seed must be a string or number");
    }
    const style = body.style ?? DEFAULT_STYLE;
    if (!isPlayableStyle(style)) throw new ApiError(400, `style must be one of ${PLAYABLE_STYLES.join(", ")}`);
    const update = store.create(seed, optionalHouseRules(body), style, optionalStyleOptions(body, style));
    return ok({ ...responsePayload(update), replaceLog: true });
  }

  if (request.path === "/api/course/start") {
    const style = body.style ?? DEFAULT_STYLE;
    if (typeof style !== "string" || courseFor(style) === null) throw new ApiError(400, "this style has no course yet");
    const track = body.track ?? "beginner";
    if (track !== "beginner" && track !== "advanced") throw new ApiError(400, "track must be beginner or advanced");
    const lesson = body.lesson ?? 0;
    const lessons = lessonsOf(courseFor(style)!, track).length;
    if (!Number.isInteger(lesson) || (lesson as number) < 0 || (lesson as number) >= lessons) {
      throw new ApiError(400, `lesson must be 0 to ${lessons - 1}`);
    }
    const session = store.adopt(lessonSession(style as StyleId, lesson as number, track));
    // One lesson at a time: an earlier one is left behind.
    context.courses.clear();
    context.courses.set(session.id, { style: style as StyleId, track, lesson: lesson as number, step: 0 });
    return ok(withCourse(context, session.id, { ...responsePayload({ session, events: session.events }), replaceLog: true }));
  }

  if (request.path === "/api/course/next") {
    const game = requireString(body, "game");
    const run = context.courses.get(game);
    const session = store.get(game);
    if (run === undefined || session === undefined) return fail(404, `no lesson: ${game}`);
    const refused = courseNext(run);
    if (refused !== null) return fail(400, refused.error);
    return ok(withCourse(context, game, { ...statePayload(session), events: [] }));
  }

  if (request.path === "/api/move") {
    const game = requireString(body, "game");
    const action = requireAction(body);
    const run = context.courses.get(game);
    const session = store.get(game);
    // A lesson takes only the move its step asks for.
    if (run !== undefined && session !== undefined && !courseAllows(run, session, action)) {
      return fail(400, "the lesson asks for another move");
    }
    const update = store.move(game, action);
    if ("error" in update) return fail(400, update.error);
    if (run !== undefined) courseAfterMove(run, update.session, action);
    return ok(withCourse(context, game, responsePayload(update)));
  }

  if (request.path === "/api/step") {
    const game = requireString(body, "game");
    const level = body.level ?? DEFAULT_BOT_LEVEL;
    if (!isBotLevel(level)) throw new ApiError(400, `level must be one of ${BOT_LEVELS.join(", ")}`);
    const run = context.courses.get(game);
    // A lesson waits while the coach does, and its bots always play at Easy.
    const held = store.get(game);
    if (run !== undefined && held !== undefined && courseHolds(run, held)) return ok({ done: true });
    const update = run === undefined ? store.step(game, level) : store.step(game, "easy", undefined, lessonChoice(run));
    if ("error" in update) return fail(400, update.error);
    if (isDone(update)) return ok({ done: true });
    if (run !== undefined) courseAfterMove(run, update.session, null);
    return ok(withCourse(context, game, responsePayload(update)));
  }

  if ((request.path === "/api/undo" || request.path === "/api/retry" || request.path === "/api/next") && context.courses.has(requireString(body, "game"))) {
    return fail(400, "a lesson plays one hand, once");
  }

  if (request.path === "/api/undo") {
    const game = requireString(body, "game");
    const update = store.undo(game);
    if ("error" in update) return fail(400, update.error);
    return ok({
      ...statePayload(update.session),
      events: [
        ...update.session.events.flatMap((event) => describeForSeat(event, update.session.seat).split("\n")),
        "Undid the previous decision.",
      ],
      replaceLog: true,
    });
  }

  if (request.path === "/api/retry") {
    const game = requireString(body, "game");
    const update = store.retry(game);
    if ("error" in update) return fail(400, update.error);
    return ok({
      ...statePayload(update.session),
      events: [
        ...update.session.events.flatMap((event) => describeForSeat(event, update.session.seat).split("\n")),
        "Playing this hand again.",
      ],
      replaceLog: true,
    });
  }

  if (request.path === "/api/next") {
    const game = requireString(body, "game");
    const update = store.next(game, optionalHouseRules(body));
    if ("error" in update) return fail(400, update.error);
    return ok(responsePayload(update));
  }

  return null;
}

/**
 * Answer one API request, or null when the path is not an API route (the
 * caller may then serve a static file). Malformed input becomes a 4xx answer;
 * it never throws.
 */
export function routeApi(context: ApiContext, request: ApiRequest): ApiResponse | null {
  try {
    if (request.method === "GET" || request.method === "HEAD") {
      return routeGet(context, request);
    }
    if (request.method !== "POST") {
      return request.path.startsWith("/api/") ? fail(405, "method not allowed") : null;
    }
    return routePost(context, request) ?? fail(404, "not found");
  } catch (error) {
    if (error instanceof ApiError) return fail(error.status, error.message);
    throw error;
  }
}

/** The `seen` query, "id:weight,id:weight": a weight is a number of zero or more; anything else is ignored. */
function parseSeen(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of text.split(",").slice(0, 200)) {
    const [id, weight] = entry.split(":");
    const value = Number(weight);
    if (id !== undefined && id.length > 0 && weight !== undefined && Number.isFinite(value) && value >= 0) out[id] = value;
  }
  return out;
}
