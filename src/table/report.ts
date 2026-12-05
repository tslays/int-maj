/**
 * The "Report a problem" text: who sent it, plus everything needed to replay
 * the game to the same state.
 *
 * A report is plain text. The header lines are for a human; the block between
 * the BEGIN/END markers is JSON holding the seed, the first dealer (East of
 * hand 1, by the dice) and every decision (`ReplayStep`) in order, bots included. `bin/replay.ts` reads a
 * report as it is, and `replayReport` here is the same replay in code.
 *
 * Nothing else leaves the table: no `GameState`, no checkpoint, no hand or
 * wall tiles. The seed deals the wall, so replaying reconstructs the hands -
 * that is the one thing a replayable report must carry, and it is the same
 * data the saved game already holds.
 */

import { replaySteps, type ApplyOk, type ReplayOptions, type ReplayStep } from "../core/game/index.ts";
import { SEATS, seatWindOf, tilesLeft, type GameState, type Seat } from "../core/kernel/game/state.ts";
import type { Action } from "../core/kernel/game/actions.ts";
import { legalActions } from "../core/kernel/game/legal.ts";
import type { Event } from "../core/kernel/game/events.ts";
import { ledgerTotals } from "../core/styles/western/game/settle.ts";
import { handTotals, scoresNow } from "../core/kernel/game/pot.ts";
import { DEFAULT_STYLE, isStyleId, styleOf, type StyleId } from "../core/kernel/style.ts";
import { TABLE_STYLES } from "./style-table.ts";
import { riichiReportLine } from "./game-log-riichi.ts";
import { houseRulesOf, type HouseRules, type WebSession } from "./session.ts";

export const REPORT_FORMAT = "int-maj-report/1";
export const REPLAY_BEGIN = "-----BEGIN REPLAY-----";
export const REPLAY_END = "-----END REPLAY-----";

/**
 * Every choice the player has made on the device, as the app keeps it: the
 * table cannot see these, and a bug often turns on one of them. Values are the
 * app's own ids (`medium`, `pile`), printed as they are.
 */
export interface ReportSettings {
  /** Bot level: easy, medium or hard. */
  readonly botLevel: string;
  /** Pace: slower, normal or faster. */
  readonly pace: string;
  /** Hint style: likeliest, mixed or discovery. */
  readonly hintStyle: string;
  /** Hand names (Singapore): english, pinyin or characters. Absent from a report an older page filed. */
  readonly handNames?: string;
  /** Table animations (dice, dealing, thrown counters) on or skipped. */
  readonly animations: boolean;
  /** Sound on, or muted. */
  readonly sound: boolean;
  /** Phone discards: zoom, large or off; the phone's choice, reported whichever device filed the report. */
  readonly phoneDiscards: string;
  /** Tile numbers: "all", "hand" or "off"; a report an older page filed holds on (true) or off (false). */
  readonly tileNumbers: boolean | string;
  /** Discards laid out in rows or in a pile. */
  readonly discards: string;
  /** End of the wall (Singapore, #370): the 15 tiles never drawn dimmed, set apart by a gap, or off. Absent from a report an older page filed. */
  readonly wallReserve?: string;
  /** The Hints toggle: the closest-hands panel shown. */
  readonly hints: boolean;
  /** Show waits (Settings): the tiles a ready hand waits on are shown. Absent from a report an older page filed. */
  readonly waits?: boolean;
  /** Riichi point sticks (Settings, Table): classic or coloured. Absent from a report an older page filed. */
  readonly pointSticks?: string;
  /** The style chosen on the start screen for the next new game. Absent from a report an older page filed. */
  readonly nextStyle?: string;
  /** Tips shown on this device; "No more tips" turns them off. */
  readonly tips: boolean;
  /** Sort: the game keeps the hand in order; off, the tiles stay where the player put them. */
  readonly sort: boolean;
  /** Calls: on, or off. Off, a window offering only a Pung, Kong or Chow is passed for the player, so a call "not offered" is not an engine fault. */
  readonly calls: boolean;
  /** The look (Settings, Style): the theme, or the felt, backs, fronts, room, buttons and faces chosen. */
  readonly look: string;
  /** The hands pinned to the panel, in pin order (Western; Singapore has no pins). */
  readonly pinned: readonly string[];
  /**
   * Singapore Hints: the targets the panel shows right now, nearest first;
   * empty when it shows none or Hints is off. What the player saw, which the
   * replay (the hand's end) cannot say.
   */
  readonly hintTargets?: readonly { readonly id: string; readonly tai: number; readonly han?: number; readonly away: number }[];
  /** The house rules chosen for the next deal; they differ from the hand's in force when pending. */
  readonly rules: HouseRules;
  /**
   * Another style's house rules chosen in Settings, Rules (Singapore: minTai,
   * limit, scale), as a new game of that style is dealt with them.
   */
  readonly styleRules?: Readonly<Record<string, unknown>>;
  /** The style `styleRules` are for (`singapore`, `riichi`); absent means Singapore, as an older page sent. */
  readonly styleRulesFor?: string;
}

/**
 * Where the tester was when they pressed Report. The replay block is always
 * this device's own game, so anywhere else it is not what the tester saw, and
 * the report must say so.
 */
export type ReportScreen =
  | { readonly kind: "game" }
  /** An online room: its code and what this phone's view of it says. */
  | {
      readonly kind: "room";
      readonly code: string;
      readonly seat?: string;
      readonly hand?: number;
      readonly phase?: string;
      /** The room's round wind and dealer as this phone's view shows them: public facts. */
      readonly round?: string;
      readonly dealer?: string;
    }
  | { readonly kind: "practice"; readonly style: string; readonly drill: string }
  | { readonly kind: "review"; readonly scenario: string };

/** The device's screen and setup: a visual report often turns on one of these. */
export interface ReportDevice {
  /** The visible page in CSS pixels, "390x844". */
  readonly viewport: string;
  readonly pixelRatio: number;
  /** "portrait" or "landscape". */
  readonly orientation: string;
  /** Running as the installed app (display-mode standalone), not in a browser tab. */
  readonly installed: boolean;
  readonly language: string;
}

/** What the app knows about itself and the tester; the table knows the rest. */
export interface ReportInfo {
  readonly version: string;
  /** The build id, as shown in the menu. */
  readonly build: string;
  readonly userAgent: string;
  readonly note?: string;
  /** The player's stored choices; absent, the report carries no Settings lines. */
  readonly settings?: ReportSettings;
  /** Where the report was sent from; absent means the device's own game. */
  readonly screen?: ReportScreen;
  /** The panels open over the table (result, hand index, ...), by name. */
  readonly panels?: readonly string[];
  readonly device?: ReportDevice;
  /** The latest errors the page caught (uncaught errors, failed requests), oldest first. */
  readonly errors?: readonly string[];
}

/** Most pinned hands the panel holds; the report lists no more. */
const MAX_PINNED = 3;
const MAX_HINT_TARGETS = 6;
/** Most finished hands the Hands line lists, the latest ones. */
const MAX_HANDS = 8;
/** Most caught errors a report lists, the latest ones. */
export const MAX_ERRORS = 5;

/** The replayable part of a report. */
export interface ReportReplay {
  readonly format: typeof REPORT_FORMAT;
  readonly seed: string | number;
  /** East of hand 1. For a game dealt by the dice this is what they chose. */
  readonly dealer: Seat;
  /** Hand 1 was dealt by the dice, so the seed decides the dealer when replayed. */
  readonly dice?: true;
  /** The house-rule exclusion list hand 1 was dealt with; absent means none. */
  readonly excludedHands?: readonly string[];
  /** The game's style (docs/ENGINE.md, "Styles"); absent means Western, as in every report before styles. */
  readonly style?: StyleId;
  /** The style's house rules the game was dealt with (`GameState.styleOptions`); absent means its defaults. */
  readonly styleOptions?: Readonly<Record<string, unknown>>;
  readonly steps: readonly ReplayStep[];
  /** Indices in `steps` that the human chose. */
  readonly humanSteps: readonly number[];
  /** The device had no game of its own: the block replays nothing the tester saw. */
  readonly noGame?: true;
}

const NOTE_LIMIT = 280;

/** One line, no control characters, bounded: the note cannot break the layout. */
function oneLine(text: string, limit: number): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim().slice(0, limit);
}

/** The house rules in words; the same wording serves the hand in force and the choice. */
function rulesText(rules: HouseRules): string {
  return [
    `hand set ${oneLine(rules.handSet, 30)}`,
    `half-limit hands in a Goulash ${rules.goulashNoHalfLimit ? "barred" : "allowed"}`,
    `Goulash after a drawn hand ${rules.noGoulashAfterDraw ? "barred" : "allowed"}`,
    `same special hand twice in a row ${rules.noSameSpecialTwice ? "barred" : "allowed"}`,
    `East once per player ${rules.eastOncePerPlayer ? "on" : "off"}`,
    `one-suit double when fishing ${rules.fishingNoOneSuitDouble ? "barred" : "allowed"}`,
  ].join(", ");
}

/**
 * A style's house rules in force (`styleOptions` over the style's defaults),
 * as `option value` pairs in the order of its defaults.
 */
function styleRulesText(state: GameState, defaults: Readonly<Record<string, unknown>>): string {
  const options: Record<string, unknown> = { ...defaults, ...state.styleOptions };
  return Object.keys(defaults)
    .map((key) => `${key} ${oneLine(String(options[key]), 30)}`)
    .join(", ");
}

/**
 * The lines that say how the hand is played. A Western report keeps the lines
 * it has always had (Goulash, the three house rules); another style says its
 * name and its own house rules, and has no Goulash.
 */
function rulesLines(state: GameState, inForce: HouseRules): string[] {
  const table = TABLE_STYLES[styleOf(state)];
  if (table.optionDefaults === null) return [`Goulash: ${goulashWord(state)}`, `House rules: ${rulesText(inForce)}`];
  const rules = table.rulesWords === undefined ? styleRulesText(state, table.optionDefaults) : table.rulesWords(state.styleOptions);
  return [`Style: ${table.name}`, `House rules: ${rules}`];
}

/**
 * The Settings, Pinned hands and Rules chosen lines: the player's choices as
 * they stand when the report is filed. The rules line says whether the choice
 * is the one in force in the hand, or waits for the next deal.
 */
function settingsLines(settings: ReportSettings, inForce: HouseRules, state: GameState | null): string[] {
  const western = state === null || TABLE_STYLES[styleOf(state)].catalogue;
  const word = (value: string) => oneLine(value, 30);
  const onOff = (on: boolean) => (on ? "on" : "off");
  const pinned = settings.pinned.slice(0, MAX_PINNED).map((id) => oneLine(id, 60));
  const chosen = settings.rules;
  const same = rulesText(chosen) === rulesText(inForce);
  // Hint style and pins choose among the Western catalogue's hands; Singapore's panel is its scoring targets.
  // End of the wall is a Singapore setting: Riichi shows its dead wall instead.
  const singapore = state !== null && styleOf(state) === "singapore";
  const wallEnd = !singapore || settings.wallReserve === undefined ? "" : `wall end ${word(settings.wallReserve)}, `;
  const hintStyle = western ? `hint style ${word(settings.hintStyle)}, ` : settings.handNames === undefined ? "" : `hand names ${word(settings.handNames)}, `;
  const riichi = state !== null && styleOf(state) === "riichi";
  const waits = settings.waits === undefined ? "" : `, waits ${onOff(settings.waits)}`;
  // The point sticks are drawn on the Riichi table only.
  const sticks = riichi && settings.pointSticks !== undefined ? `, point sticks ${word(settings.pointSticks)}` : "";
  const next = settings.nextStyle === undefined ? "" : `, next game's style ${word(settings.nextStyle)}`;
  return [
    `Settings: bot level ${word(settings.botLevel)}, pace ${word(settings.pace)}, ${hintStyle}animations ${onOff(settings.animations)}, sound ${onOff(settings.sound)}, phone discards ${word(settings.phoneDiscards)}, tile numbers ${typeof settings.tileNumbers === "string" ? word(settings.tileNumbers) : onOff(settings.tileNumbers)}, discards ${word(settings.discards)}, ${wallEnd}hints ${onOff(settings.hints)}${waits}, tips ${onOff(settings.tips)}, sort ${onOff(settings.sort)}, calls ${onOff(settings.calls)}${sticks}${next}, look ${oneLine(settings.look, 120)}`,
    western ? `Pinned hands: ${pinned.length === 0 ? "none" : pinned.join(", ")}` : hintsLine(settings),
    // The Rules tab is the Western house rules; another style's game does not play them.
    ...(western
      ? [`Rules chosen: ${rulesText(chosen)} (${same ? "in force in this hand" : "change starts next hand"})`]
      : styleRulesLines(settings.styleRules, settings.styleRulesFor, state)),
  ];
}

/** The Hints line of a Singapore report: the toggle, and the targets the panel showed. */
function hintsLine(settings: ReportSettings): string {
  if (!settings.hints) return "Hints: off";
  const shown = (settings.hintTargets ?? []).slice(0, MAX_HINT_TARGETS).map((target) => `${oneLine(target.id, 30)} (${target.han !== undefined ? `${target.han} han` : `${target.tai} tai`}, ${target.away} away)`);
  return `Hints: on, showing ${shown.length === 0 ? "nothing" : shown.join(", ")}`;
}

/**
 * Another style's house rules as chosen in Settings, Rules, against the ones
 * the game was dealt with: a game keeps its rules for all its hands, so a
 * change waits for the next new game. A style whose options resolve to more
 * than they say (Riichi's preset and switches) is compared and printed in
 * its resolved words. Rules chosen for another style than the game's say so.
 */
function styleRulesLines(chosen: Readonly<Record<string, unknown>> | undefined, chosenFor: string | undefined, state: GameState | null): string[] {
  if (chosen === undefined) return [];
  const keys = Object.keys(chosen).slice(0, 12);
  if (keys.length === 0) return [];
  const style: StyleId = isStyleId(chosenFor) ? chosenFor : "singapore";
  const words = TABLE_STYLES[style].rulesWords;
  const text = words !== undefined ? words(chosen) : keys.map((key) => `${oneLine(key, 30)} ${oneLine(String(chosen[key]), 30)}`).join(", ");
  if (state === null || styleOf(state) !== style) {
    return [`Rules chosen for ${TABLE_STYLES[style].name}: ${text} (starts with the next new game of that style)`];
  }
  const defaults = TABLE_STYLES[style].optionDefaults ?? {};
  const inForce: Record<string, unknown> = { ...defaults, ...state.styleOptions };
  const same = words !== undefined ? words(state.styleOptions) === text : keys.every((key) => inForce[key] === chosen[key]);
  return [`Rules chosen: ${text} (${same ? "in force in this game" : "starts with the next new game"})`];
}

/** Where the report was sent from, and whether the replay below is that game. */
function screenLine(info: ReportInfo, hasGame: boolean): string {
  const screen = info.screen ?? { kind: "game" as const };
  const panels = (info.panels ?? []).slice(0, 6).map((name) => oneLine(name, 30));
  const open = panels.length === 0 ? "" : `, open: ${panels.join(", ")}`;
  const notThis = hasGame
    ? " - the replay below is this device's own game, not this screen"
    : " - this device has no game of its own, so the replay block is empty";
  switch (screen.kind) {
    case "game":
      return `Screen: this device's game${open}`;
    case "room": {
      const where = [
        screen.seat === undefined ? "" : `your seat ${oneLine(screen.seat, 4)}`,
        screen.hand === undefined ? "" : `hand ${screen.hand}`,
        screen.phase === undefined ? "" : `(${oneLine(screen.phase, 20)})`,
        screen.round === undefined ? "" : `${oneLine(screen.round, 4)} round`,
        screen.dealer === undefined ? "" : `dealer ${oneLine(screen.dealer, 4)}`,
      ].filter((part) => part !== "").join(" ");
      return `Screen: online room ${oneLine(screen.code, 12)}${where === "" ? "" : `, ${where}`}${open}${notThis}`;
    }
    case "practice":
      return `Screen: Practice, ${oneLine(screen.style, 20)}, drill ${oneLine(screen.drill, 30)}${open}${notThis}`;
    case "review":
      return `Screen: review board ${oneLine(screen.scenario, 40)}${open}${notThis}`;
  }
}

/**
 * Where the table stands: the round, the dealer and the tester's own seat and
 * wind. The tester always sits at seat E (the bottom of the screen); the dice
 * decide which wind that seat holds, so seat and wind differ in most games.
 */
function tableLine(session: WebSession): string {
  const { state } = session;
  const wind = { E: "East", S: "South", W: "West", N: "North" } as const;
  return (
    `Table: ${wind[state.prevailingWind]} round, dealer ${state.dealer}, ` +
    `you sit at seat ${session.seat} with the ${wind[seatWindOf(state, session.seat)]} wind` +
    (state.gameOver === true ? ", the game is over" : "")
  );
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/** Each seat's change since the deal of hand 1: the hands before this one, and this hand's ledger. */
function scoresLine(session: WebSession): string {
  const { unknown } = ledgerTotals(session.state);
  // With the deposits of a style that has a pot (Riichi); the same as the ledger for the others.
  const totals = handTotals(session.state);
  const before = session.handStart.scoresBefore;
  const seats = SEATS.map((seat) => `${seat} ${signed(before[seat] + totals[seat])}${seat === session.seat ? " (you)" : ""}`);
  const unit = TABLE_STYLES[styleOf(session.state)].scoreUnit;
  // A style with a running score (Riichi) says where each seat stands, too.
  const now = scoresNow(session.state);
  const standing = now === null ? "" : `; points now ${SEATS.map((seat) => `${seat} ${now[seat]}`).join(", ")}`;
  return `Scores: ${seats.join(", ")} (${unit}, since the start of the game${unknown > 0 ? `; ${unknown} unscored` : ""})${standing}`;
}

/** One win as the Hands line prints it: who, how, the hand and its value. */
function winText(event: Extract<Event, { type: "WinDeclared" }>): string {
  const how = event.selfDrawn ? "self-drawn" : event.robbedKong === true ? `robbing ${event.from ?? "?"}'s kong` : `on ${event.from ?? "?"}`;
  const score =
    event.tier === null
      ? `${event.points} ${event.unit ?? "tai"}`
      : `${event.tier}${event.points === null ? ", calculate" : ` ${event.points}`}`;
  return `${event.seat} won ${how}, ${oneLine(event.patternId, 40)} (${score})`;
}

/**
 * The finished hands, one short entry each: who dealt and how it ended (every
 * winner of a double ron; a drawn hand's reason, and who showed a ready
 * hand). It reads without a replay, and it shows the deal passing or
 * staying. A game restored from storage holds the events of its current hand
 * only, so the line then starts there.
 */
function handsLine(session: WebSession): string {
  const nextDeals = session.events.filter((event) => event.type === "NextDeal").length;
  let hand = session.state.handNumber - nextDeals;
  let dealer: Seat | "?" = hand === 1 ? (session.firstDealer ?? "E") : nextDeals === 0 ? session.state.dealer : "?";
  let wins: string[] = [];
  let drawn: string | null = null;
  let ready: Seat[] = [];
  const done: string[] = [];
  const outcome = (): string => {
    if (wins.length > 0) return wins.join(" + ");
    if (drawn === null) return "?";
    return `drawn (${oneLine(drawn, 40)}${ready.length > 0 ? `; ready ${ready.join(" ")}` : ""})`;
  };
  for (const event of session.events) {
    if (event.type === "WinDeclared") wins.push(winText(event));
    if (event.type === "DrawnHand") drawn = event.declaredBy === undefined ? event.reason : `${event.reason}, by ${event.declaredBy}`;
    if (event.type === "TenpaiShown" && event.tenpai) ready.push(event.seat);
    if (event.type === "NextDeal") {
      done.push(`${hand} dealer ${dealer}: ${outcome()}`);
      hand = event.hand;
      dealer = event.dealer;
      wins = [];
      drawn = null;
      ready = [];
    }
  }
  if (session.state.phase === "finished") done.push(`${hand} dealer ${dealer}: ${outcome()}`);
  if (done.length === 0) return "Hands: none finished yet";
  const earlier = session.state.handNumber - nextDeals > 1 || done.length > MAX_HANDS ? "(earlier hands not listed) " : "";
  return `Hands: ${earlier}${done.slice(-MAX_HANDS).join("; ")}`;
}

/**
 * What the table looks like now, beyond the round and the dealer: the tiles
 * left to draw, and the style's own state (Western: who is fishing; Riichi:
 * the hand in its round, honba, deposits, dora, who is in riichi, and the
 * tester's waits and furiten).
 */
function nowLines(session: WebSession): string[] {
  const { state } = session;
  const left = tilesLeft(state);
  const lines = [`Wall: ${left} ${left === 1 ? "tile" : "tiles"} left to draw`];
  if (state.fishing.length > 0) {
    lines.push(`Fishing: ${state.fishing.map((entry) => `${entry.seat} on ${entry.wait.join(" ")} (${entry.tier})`).join(", ")}`);
  }
  if (styleOf(state) === "riichi") lines.push(riichiReportLine(state, session.seat));
  return lines;
}

/** The decisions offered to the tester right now, grouped: what the buttons could do when they pressed Report. */
function optionsLine(session: WebSession): string {
  const { state } = session;
  if (state.phase === "finished") return "Your options now: none (the hand is over)";
  const actions = legalActions(state, session.seat);
  if (actions.length === 0) {
    const waiting = state.phase === "claim" ? (state.claimWindow?.pending[0] ?? state.turn) : state.turn;
    return `Your options now: none (phase ${state.phase}, waiting on ${waiting})`;
  }
  const groups = new Map<string, string[]>();
  const add = (name: string, tile?: string) => {
    const list = groups.get(name) ?? [];
    if (tile !== undefined) list.push(tile);
    groups.set(name, list);
  };
  for (const action of actions as Action[]) {
    switch (action.type) {
      case "Discard":
        add("discard", action.tile);
        break;
      case "Riichi":
        add("riichi", action.tile);
        break;
      case "Claim":
        add(action.kind === "mahjong" ? "win" : action.kind, action.kind === "mahjong" ? undefined : action.tiles.join(""));
        break;
      case "ConcealedKong":
        add("concealed kong", action.tile);
        break;
      case "AddedKong":
        add("added kong", action.tile);
        break;
      case "Win":
        add("win");
        break;
      case "DeclareFishing":
        add("fishing", action.wait.join(""));
        break;
      default:
        add(action.type);
    }
  }
  const text = [...groups].map(([name, tiles]) => {
    const unique = [...new Set(tiles)];
    if (unique.length === 0) return name;
    return name === "discard" ? `discard (${unique.length} tiles)` : `${name} ${unique.slice(0, 8).join(" ")}`;
  });
  return `Your options now: ${text.join(", ")}`;
}

/** Whether the step log is the game as the tester played it, and the build it was dealt on. */
function integrityLine(session: WebSession, build: string): string {
  const history = session.history ?? {};
  const dealt = history.dealtBuild === undefined ? "unknown" : oneLine(history.dealtBuild, 40);
  const sameBuild = history.dealtBuild === undefined ? "" : history.dealtBuild === build ? " (this build)" : " (an earlier build)";
  return (
    `Integrity: dealt on build ${dealt}${sameBuild}, ` +
    `hands restarted after an update ${history.restarts ?? 0}, undos ${history.undos ?? 0}, retries ${history.retries ?? 0}`
  );
}

function deviceLine(device: ReportDevice): string {
  return (
    `Device: screen ${oneLine(device.viewport, 20)} at ${Number.isFinite(device.pixelRatio) ? device.pixelRatio : "?"}x, ` +
    `${oneLine(device.orientation, 20)}, ${device.installed ? "installed app" : "browser tab"}, language ${oneLine(device.language, 20)}`
  );
}

function errorsLine(errors: readonly string[]): string {
  const latest = errors.slice(-MAX_ERRORS).map((text) => oneLine(text, 160));
  return `Errors: ${latest.length === 0 ? "none" : latest.join(" | ")}`;
}

/**
 * Whether the hand in play is a Goulash, and if so whether the table bars
 * half-limit hands in it. Logged per hand, so a report shows the hand it was
 * filed from, not only the table's house-rule setting.
 */
function goulashWord(state: GameState): string {
  if (state.goulash !== true) return "no (this hand is not a Goulash)";
  const barred = houseRulesOf(state).goulashNoHalfLimit;
  return `yes, half-limit hands ${barred ? "barred" : "allowed"} in this hand`;
}

export function buildReport(session: WebSession, info: ReportInfo): string {
  const style = styleOf(session.state);
  const styleOptions = session.state.styleOptions;
  const replay: ReportReplay = {
    format: REPORT_FORMAT,
    seed: session.seed,
    dealer: session.firstDealer ?? "E",
    ...(session.dealtByDice === true ? { dice: true as const } : {}),
    ...(session.excludedAtStart === undefined || session.excludedAtStart.length === 0
      ? {}
      : { excludedHands: session.excludedAtStart }),
    ...(style === DEFAULT_STYLE ? {} : { style }),
    ...(styleOptions === undefined ? {} : { styleOptions: { ...styleOptions } }),
    steps: session.steps,
    humanSteps: session.humanSteps,
  };
  const note = oneLine(info.note ?? "", NOTE_LIMIT);
  const inForce = houseRulesOf(session.state);
  return [
    "int-maj problem report",
    `Version: ${oneLine(info.version, 40)}`,
    `Build: ${oneLine(info.build, 40)}`,
    `User agent: ${oneLine(info.userAgent, 300)}`,
    `Hand: ${session.state.handNumber} (${session.state.phase})`,
    screenLine(info, true),
    tableLine(session),
    scoresLine(session),
    handsLine(session),
    ...nowLines(session),
    optionsLine(session),
    ...rulesLines(session.state, inForce),
    `Decisions: ${session.steps.length} (yours: ${session.humanSteps.length})`,
    integrityLine(session, info.build),
    ...(info.settings === undefined ? [] : settingsLines(info.settings, inForce, session.state)),
    ...(info.device === undefined ? [] : [deviceLine(info.device)]),
    ...(info.errors === undefined ? [] : [errorsLine(info.errors)]),
    `Note: ${note === "" ? "(none)" : note}`,
    "",
    REPLAY_BEGIN,
    JSON.stringify(replay),
    REPLAY_END,
    "",
  ].join("\n");
}

/**
 * A report from a device with no game of its own (an online room or Practice
 * before any game here): the header says where the tester was, and the replay
 * block is empty and marked so, which the replay tool says rather than
 * dealing an unrelated hand.
 */
export function buildScreenReport(info: ReportInfo): string {
  const replay: ReportReplay = {
    format: REPORT_FORMAT,
    seed: "none",
    dealer: "E",
    steps: [],
    humanSteps: [],
    noGame: true,
  };
  const note = oneLine(info.note ?? "", NOTE_LIMIT);
  return [
    "int-maj problem report",
    `Version: ${oneLine(info.version, 40)}`,
    `Build: ${oneLine(info.build, 40)}`,
    `User agent: ${oneLine(info.userAgent, 300)}`,
    "Hand: none (no game on this device)",
    screenLine(info, false),
    ...(info.settings === undefined ? [] : settingsLines(info.settings, info.settings.rules, null)),
    ...(info.device === undefined ? [] : [deviceLine(info.device)]),
    ...(info.errors === undefined ? [] : [errorsLine(info.errors)]),
    `Note: ${note === "" ? "(none)" : note}`,
    "",
    REPLAY_BEGIN,
    JSON.stringify(replay),
    REPLAY_END,
    "",
  ].join("\n");
}

export function isReportText(text: string): boolean {
  return text.includes(REPLAY_BEGIN);
}

/** Read the replay block back out of a report. */
export function parseReport(text: string): ReportReplay | { readonly error: string } {
  const start = text.indexOf(REPLAY_BEGIN);
  const end = text.indexOf(REPLAY_END);
  if (start < 0 || end < start) return { error: "no replay block in the report" };
  let value: unknown;
  try {
    value = JSON.parse(text.slice(start + REPLAY_BEGIN.length, end));
  } catch {
    return { error: "the replay block is not valid JSON" };
  }
  const record = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (record.format !== REPORT_FORMAT) return { error: "unknown report format" };
  if (typeof record.seed !== "string" && typeof record.seed !== "number") return { error: "report has no seed" };
  if (!SEATS.includes(record.dealer as Seat)) return { error: "report has no dealer" };
  const { steps, humanSteps, excludedHands, dice, style, styleOptions, noGame } = record;
  if (dice !== undefined && dice !== true) return { error: "report has a malformed dice flag" };
  if (noGame !== undefined && noGame !== true) return { error: "report has a malformed no-game flag" };
  if (style !== undefined && !isStyleId(style)) return { error: "report names an unknown style" };
  if (
    styleOptions !== undefined &&
    (typeof styleOptions !== "object" || styleOptions === null || Array.isArray(styleOptions))
  ) {
    return { error: "report has malformed style options" };
  }
  if (
    excludedHands !== undefined &&
    !(Array.isArray(excludedHands) && excludedHands.every((id) => typeof id === "string"))
  ) {
    return { error: "report has a malformed excluded-hands list" };
  }
  if (
    !Array.isArray(steps) ||
    !steps.every((step) => typeof step === "object" && step !== null && typeof (step as { type?: unknown }).type === "string")
  ) {
    return { error: "report has no step list" };
  }
  if (!Array.isArray(humanSteps) || !humanSteps.every((index) => Number.isInteger(index))) {
    return { error: "report has no human step list" };
  }
  return {
    format: REPORT_FORMAT,
    seed: record.seed,
    dealer: record.dealer as Seat,
    ...(dice === true ? { dice: true as const } : {}),
    ...(excludedHands === undefined ? {} : { excludedHands: excludedHands as string[] }),
    ...(style === undefined ? {} : { style: style as StyleId }),
    ...(styleOptions === undefined ? {} : { styleOptions: styleOptions as Record<string, unknown> }),
    steps: steps as ReplayStep[],
    humanSteps: humanSteps as number[],
    ...(noGame === true ? { noGame: true as const } : {}),
  };
}

/** Replay a report's decisions from its seed; throws if they no longer replay. */
export function replayReport(report: ReportReplay): ApplyOk {
  return replaySteps(report.seed, report.steps, replayOptionsOf(report));
}

/** The options `replaySteps` needs to deal a report's game again: dealer, hand set, style and its house rules. */
export function replayOptionsOf(report: ReportReplay): ReplayOptions {
  return {
    ...(report.dice === true ? {} : { dealer: report.dealer }),
    ...(report.excludedHands === undefined ? {} : { excludedHands: report.excludedHands }),
    ...(report.style === undefined ? {} : { style: report.style }),
    ...(report.styleOptions === undefined ? {} : { styleOptions: report.styleOptions }),
  };
}
