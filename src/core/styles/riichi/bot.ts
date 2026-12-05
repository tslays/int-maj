/**
 * The Riichi bot: a deterministic policy that decides from its own view only
 * (`viewFor`), like the Western and Singapore bots, and plays for points;
 * at all last, for its final place (bot/placement.ts).
 *
 * Every choice is priced in expected points by the planner (bot/plan.ts):
 * the value of the hand's lines of play (a riichi hand, tanyao, yakuhai,
 * honitsu and chinitsu, toitoi, chiitoitsu, kokushi) under the table's
 * rules, a ready hand scored exactly by the engine's own scorer, less the
 * danger of the tile thrown (bot/defence.ts). The policy:
 *
 *   1. Win whenever a win is legal (at all last, a ron that leaves the seat
 *      where it stands may pass for a tsumo that moves it up); always draw;
 *      show a ready hand at an
 *      exhaustive draw (J-081: a hand not shown pays); end a hand of nine
 *      terminals unless it is near the thirteen orphans (J-080).
 *   2. Discard the tile whose loss costs least, less its danger: an opponent
 *      in riichi or with a threatening display, its genbutsu, suji and kabe.
 *      Pushing and folding are the same sum: a good hand pushes, a poor one
 *      throws safe tiles.
 *   3. Declare riichi when the ready hand is worth more declared (one more
 *      han, ura dora, a yaku for a hand that has none) than quiet, the
 *      deposit counted (J-040).
 *   4. Call a chii, pon or kan only when the hand is worth more after the
 *      call (and the best discard that follows, kuikae kept, J-023) than
 *      before it: an open hand gives up riichi and needs a yaku, so a good
 *      closed hand lets the tile go. How much faster calls make an open
 *      hand (`callReach`) is what keeps a strong bot from calling too often.
 *   5. Make a closed or added quad when it costs the hand nothing, and not
 *      into an opponent's riichi with a hand that is not ready.
 *   6. At all last (the hand that may end the game), price a win, a deal-in
 *      and a riichi deposit by the uma and oka of the place they lead to as
 *      well as their points (`stakesFor`): first place guards its lead, a
 *      seat behind plays for the hand that moves it up.
 *
 * Each seat has a temperament, and the table sets a level:
 *   - Easy chases value on the plain lines (plain, seven pairs, kokushi)
 *     with no thought for speed, calls freely, always declares riichi,
 *     never defends, plays every hand for points, and misjudges its
 *     discards.
 *   - Medium prices every line, puts speed half first, calls less, defends
 *     half as hard, minds its place at all last half as much, and
 *     misjudges a little.
 *   - Hard prices every line, puts speed first (`speedFirst`), calls only
 *     when the call clearly pays, defends fully, plays all last for its
 *     place, and makes no slips.
 * docs/BALANCE.md ("Riichi bots") has the duels that set these.
 * The misjudgement is a hash of the view (`slip`), never a random source, so
 * the same view at the same level gives the same action.
 */

import type { Action } from "../../kernel/game/actions.ts";
import { DEFAULT_BOT_LEVEL, type BotLevel } from "../../kernel/game/bot-level.ts";
import { slip, unseenCounts, wondersShanten, type Counts } from "../../kernel/game/bot-kit.ts";
import { SEATS, type MeldState, type Seat } from "../../kernel/game/state.ts";
import type { GameView } from "../../kernel/game/view.ts";
import { WINDS, kindKey } from "../../kernel/tiles.ts";
import { resolveRules, type RiichiOptions } from "./options.ts";
import { swapKinds } from "./play.ts";
import { doraAfter, isHonour, isTerminal, kindOf, windIndex } from "./tiles.ts";
import { danger, threatsOf, type Threat } from "./bot/defence.ts";
import { HAZARD, depositCost, handShanten, handValue, planHandOf, readyValue, ronWorthNow, type PlanTable, type PlanTune } from "./bot/plan.ts";
import { waitsFor } from "./shape.ts";
import { stakesFor } from "./bot/placement.ts";

/** A seat's playing style. */
interface Temperament {
  readonly callMargin: number;
  readonly caution: number;
  readonly riichiMargin: number;
}

const TEMPERAMENTS: readonly Temperament[] = [
  { callMargin: 0.1, caution: 1, riichiMargin: 0 }, // steady
  { callMargin: 0.25, caution: 0.85, riichiMargin: -0.1 }, // ambitious: stays closed, declares
  { callMargin: 0, caution: 0.9, riichiMargin: 0.05 }, // quick: calls for speed
  { callMargin: 0.15, caution: 1.25, riichiMargin: 0.05 }, // careful
];

interface Skill {
  readonly simple: boolean;
  readonly caution: number;
  readonly callShift: number;
  readonly noise: number;
  readonly alwaysRiichi: boolean;
  /**
   * Speed first: a throw that leaves the hand a step further from ready gives
   * up this share of the best value. Without it the planner chases value and
   * loses races (docs/BALANCE.md, "Riichi bots").
   */
  readonly speedFirst: number;
  /**
   * How much nearer a call brings an open line, per draw (`PlanTune.callReach`):
   * a call needs a tile from the right seat and leaves a hand that cannot
   * fold well, so a strong player counts on it less than a beginner does.
   * At 0.9 the bots called on half their hands (docs/BALANCE.md, "Riichi bots").
   */
  readonly callReach: number;
  /** At all last, how much the final place counts besides the points (bot/placement.ts): 0 not at all, 1 fully. */
  readonly placeWeight: number;
}

const SKILLS: Readonly<Record<BotLevel, Skill>> = {
  easy: { simple: true, caution: 0, callShift: -0.3, noise: 0.25, alwaysRiichi: true, speedFirst: 0, callReach: 0.9, placeWeight: 0 },
  medium: { simple: false, caution: 0.5, callShift: 0, noise: 0.1, alwaysRiichi: false, speedFirst: 0.12, callReach: 0.6, placeWeight: 0.5 },
  hard: { simple: false, caution: 1, callShift: 0, noise: 0, alwaysRiichi: false, speedFirst: 0.25, callReach: 0.4, placeWeight: 1 },
};

interface Playing extends PlanTune {
  readonly level: BotLevel;
  readonly caution: number;
  readonly callMargin: number;
  readonly riichiMargin: number;
  readonly noise: number;
  readonly alwaysRiichi: boolean;
  readonly speedFirst: number;
  readonly placeWeight: number;
}

function knob(level: BotLevel, name: string, fallback: number): number {
  const all = (globalThis as { __RT?: Record<string, Record<string, number>> }).__RT ?? {};
  return all[level]?.[name] ?? fallback;
}

function playing(seat: Seat, level: BotLevel): Playing {
  const base = TEMPERAMENTS[SEATS.indexOf(seat)]!;
  const skill = SKILLS[level];
  return {
    callReach: knob(level, "callReach", skill.callReach),
    yakuReach: knob(level, "yakuReach", knob(level, "callReach", skill.callReach)),
    placeWeight: knob(level, "placeWeight", skill.placeWeight),
    level,
    simple: skill.simple,
    caution: base.caution * skill.caution,
    callMargin: base.callMargin + skill.callShift,
    riichiMargin: base.riichiMargin,
    noise: skill.noise,
    alwaysRiichi: skill.alwaysRiichi,
    speedFirst: skill.speedFirst,
  };
}

/** What the Riichi view's `styleTable` holds (index.ts, `tableFor`). */
interface RiichiTableView {
  readonly honba?: number;
  readonly firstDealer?: Seat;
  readonly allLast?: boolean;
  readonly doraIndicators?: readonly string[];
  readonly riichi?: Partial<Record<Seat, { readonly double: boolean; readonly sideways: number | null }>>;
}

interface Context {
  readonly view: GameView;
  readonly play: Playing;
  readonly table: PlanTable;
  readonly threats: readonly Threat[];
  readonly unseen: Counts;
  /** 0 not in riichi; 1 or 2 (double) in riichi. */
  readonly inRiichi: 0 | 1 | 2;
  /** Kinds the seat has discarded: a wait among them is furiten (J-051). */
  readonly thrown: ReadonlySet<number>;
}

function seatWind(view: GameView, seat: Seat): (typeof WINDS)[number] {
  const offset = (SEATS.indexOf(seat) - SEATS.indexOf(view.dealer) + SEATS.length) % SEATS.length;
  return WINDS[offset]!;
}

function contextFor(view: GameView, level: BotLevel): Context {
  const rules = resolveRules(view.styleOptions as RiichiOptions | undefined);
  const extra = (view.styleTable ?? {}) as RiichiTableView;
  const indicators = extra.doraIndicators ?? [];
  const doraOf = new Array<number>(34).fill(0);
  for (const indicator of indicators) doraOf[doraAfter(indicator)]! += 1;
  const unseen = unseenCounts(view);
  // The dora indicators are in sight too.
  for (const indicator of indicators) {
    const index = kindOf(indicator);
    unseen[index] = Math.max(0, unseen[index]! - 1);
  }
  let pool = 0;
  for (const copies of unseen) pool += copies;
  const riichi = extra.riichi ?? {};
  const own = riichi[view.seat];
  const closed = view.player.melds.every((meld) => !meld.exposed);
  const points = view.scores?.[view.seat] ?? 25000;
  const riichiOk = closed && own === undefined && view.drawsLeft >= rules.riichiMinTiles + 4 && (!rules.riichiNeedsPoints || points >= 1000);
  const honba = extra.honba ?? 0;
  const ponds = Object.fromEntries([view.player, ...view.opponents].map((player) => [player.seat, player.discards])) as Record<Seat, readonly string[]>;
  const calls = Object.fromEntries(
    [view.player, ...view.opponents].map((player) => [player.seat, player.melds.filter((meld) => meld.exposed).length]),
  ) as Record<Seat, number>;
  const turn = Math.max(...Object.values(ponds).map((pond) => pond.length));
  const play = playing(view.seat, level);
  const found = threatsOf(view.opponents, { dealer: view.dealer, doraOf, turn, honba, riichi, ponds, calls });
  // At all last the seat plays for its final place: a win or a deal-in is worth the place it gains or loses too.
  const stakes =
    extra.allLast === true && play.placeWeight > 0 && view.scores !== undefined
      ? stakesFor({
          seat: view.seat,
          dealer: view.dealer,
          firstDealer: extra.firstDealer ?? "E",
          scores: pointsNow(view),
          pot: view.pot ?? 0,
          honba,
          rules,
          weight: play.placeWeight,
          winChance: Object.fromEntries(found.map((threat) => [threat.seat, 0.15 + 0.35 * threat.ready])),
        })
      : undefined;
  const threats = stakes === undefined ? found : found.map((threat) => ({ ...threat, loss: stakes.dealIn(threat.seat, threat.loss) }));
  // The others' threats make the hand likelier to end before the seat finishes.
  const pressure = Math.min(0.8, threats.reduce((sum, threat) => sum + (threat.riichi ? 0.35 : threat.ready * 0.2), 0));
  return {
    view,
    play,
    table: {
      rules,
      dealer: view.seat === view.dealer,
      seatWind: windIndex(seatWind(view, view.seat)),
      roundWind: windIndex(view.prevailingWind),
      doraIndicators: indicators,
      doraOf,
      unseen,
      pool,
      draws: Math.max(0, Math.ceil(view.drawsLeft / 4)),
      hazard: HAZARD + 0.06 * pressure,
      bonus: (view.pot ?? 0) + 300 * honba,
      riichiOk,
      ...(stakes === undefined ? {} : { stakes }),
    },
    threats,
    unseen,
    inRiichi: own === undefined ? 0 : own.double ? 2 : 1,
    thrown: new Set(view.player.discards.map(kindOf)),
  };
}

/** Each seat's points now: before the hand, less the deposits it has put on the table since. */
function pointsNow(view: GameView): Record<Seat, number> {
  const scores = { ...view.scores! };
  for (const entry of view.deposits ?? []) scores[entry.seat] += entry.direction === "in" ? -entry.points : entry.points;
  return scores;
}

function withoutKeys(keys: readonly string[], remove: readonly string[]): string[] | null {
  const out = [...keys];
  for (const key of remove) {
    const at = out.indexOf(key);
    if (at < 0) return null;
    out.splice(at, 1);
  }
  return out;
}

/** What the 13 tiles left after a throw are worth. */
function valueOf(context: Context, keys: readonly string[], melds: readonly MeldState[], thrown: ReadonlySet<number>): number {
  return handValue(keys, melds, context.table, context.play, { thrown, inRiichi: context.inRiichi });
}

/** The danger of throwing `key`, weighed by the seat's caution. */
function risk(context: Context, key: string): number {
  return context.play.caution > 0 ? context.play.caution * danger(kindOf(key), context.threats, context.unseen) : 0;
}

/** A hair's preference among equal throws: honours, then terminals, go first. */
function plainOrder(key: string): number {
  const index = kindOf(key);
  return isHonour(index) ? 0.02 : isTerminal(index) ? 0.01 : 0;
}

interface Scored {
  readonly key: string;
  readonly score: number;
}

/** Each throw from `keys` (not one `barred` by kind) with what it leaves the hand worth, less its danger. */
function scoreDiscards(context: Context, keys: readonly string[], melds: readonly MeldState[], candidates: readonly string[]): Scored[] {
  const entries = [...new Set(candidates)].map((key) => {
    const left = withoutKeys(keys, [key])!;
    const thrown = new Set(context.thrown).add(kindOf(key));
    const distance = handShanten(planHandOf(left, melds).concealed, melds);
    return { key, distance, value: valueOf(context, left, melds, thrown), danger: risk(context, key) };
  });
  // Speed first: a throw that leaves the hand further from ready must be clearly worth more.
  const nearest = Math.min(...entries.map((entry) => entry.distance));
  const top = Math.max(...entries.map((entry) => entry.value));
  return entries.map(({ key, distance, value, danger }) => ({
    key,
    score: value - context.play.speedFirst * Math.abs(top) * (distance - nearest) - danger + plainOrder(key),
  }));
}

function pick(context: Context, scored: readonly Scored[], noisy: boolean): Scored {
  const top = Math.max(...scored.map((entry) => entry.score));
  const spread = noisy ? context.play.noise * Math.max(200, Math.abs(top)) : 0;
  let best = scored[0]!;
  let bestScore = -Infinity;
  for (const entry of scored) {
    const score = entry.score + (spread > 0 ? spread * slip(context.view, entry.key) : 0);
    if (score > bestScore + 1e-9) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

/** Riichi or quiet, for a ready hand after throwing `tile` (J-040). */
function wantsRiichi(context: Context, tile: string): boolean {
  if (context.play.alwaysRiichi) return true;
  const view = context.view;
  const left = withoutKeys(view.player.hand, [tile])!;
  const thrown = new Set(context.thrown).add(kindOf(tile));
  const quiet = readyValue(left, view.player.melds, context.table, 0, thrown);
  const declared = readyValue(left, view.player.melds, context.table, 1, thrown);
  if (declared === null) return false;
  const declaredValue = declared.value - (1 - declared.chance) * depositCost(context.table);
  return declaredValue >= (quiet?.value ?? 0) * (1 + context.play.riichiMargin);
}

/** The discard turn: a quad, riichi, or the best throw. */
function chooseTurn(context: Context, legal: readonly Action[]): Action {
  const view = context.view;
  const discards = legal.filter((action): action is Extract<Action, { type: "Discard" }> => action.type === "Discard");
  const keys = view.player.hand;
  const melds = view.player.melds;

  const nine = legal.find((action) => action.type === "NineTerminals");
  if (nine !== undefined) {
    const near = wondersShanten(planHandOf(keys, melds).concealed) <= 3;
    if (context.play.level === "easy" || !near) return nine;
  }

  // In riichi the drawn tile is the only throw (J-042); a quad the engine allows keeps the wait.
  if (context.inRiichi > 0) {
    const quad = legal.find((action) => action.type === "ConcealedKong");
    if (quad !== undefined) return quad;
    return discards[0] ?? legal[0]!;
  }

  const scored = scoreDiscards(context, keys, melds, discards.map((action) => action.tile));
  const best = pick(context, scored, true);

  for (const action of legal) {
    if (action.type !== "ConcealedKong" && action.type !== "AddedKong") continue;
    if (wantsQuad(context, action, best.score)) return action;
  }

  const riichi = legal.find((action) => action.type === "Riichi" && action.tile === best.key);
  if (riichi !== undefined && wantsRiichi(context, best.key)) return riichi;
  return discards.find((action) => action.tile === best.key) ?? discards[0] ?? legal[0]!;
}

/** A closed or added quad that costs nothing: the replacement draw is free, the kan dora is for everyone (J-032, J-060). */
function wantsQuad(context: Context, action: Extract<Action, { type: "ConcealedKong" | "AddedKong" }>, bestThrow: number): boolean {
  const view = context.view;
  if (context.play.level === "easy") return true;
  const tile = kindKey(action.tile);
  let keys: string[];
  let melds: MeldState[];
  if (action.type === "ConcealedKong") {
    const four = view.player.hand.filter((key) => kindKey(key) === tile);
    if (four.length < 4) return false;
    keys = withoutKeys(view.player.hand, four)!;
    melds = [...view.player.melds, { kind: "kong", tiles: four, exposed: false }];
  } else {
    const at = view.player.melds.findIndex((meld) => meld.kind === "pung" && kindKey(meld.tiles[0]!) === tile);
    const added = view.player.hand.find((key) => kindKey(key) === tile);
    if (at < 0 || added === undefined) return false;
    keys = withoutKeys(view.player.hand, [added])!;
    melds = view.player.melds.map((meld, index) => (index === at ? { kind: "kong", tiles: [...meld.tiles, added], exposed: true } : meld));
  }
  const after = valueOf(context, keys, melds, context.thrown);
  const ready = after > 0 && readyValue(keys, melds, context.table, context.inRiichi, context.thrown) !== null;
  // A quad into a riichi gives it a kan dora (and an added one may be robbed): only with a ready hand.
  if (context.threats.some((threat) => threat.riichi) && !ready) return false;
  return after * 1.05 >= bestThrow;
}

/** The value of taking `action` off the discard, and the best throw after it. */
function claimValue(context: Context, action: Extract<Action, { type: "Claim" }>): number {
  const view = context.view;
  const tile = view.claimWindow!.tile;
  const fromHand = [...action.tiles];
  const at = fromHand.indexOf(tile);
  if (at < 0) return -Infinity;
  fromHand.splice(at, 1);
  const left = withoutKeys(view.player.hand, fromHand);
  if (left === null) return -Infinity;
  const melds: MeldState[] = [...view.player.melds, { kind: action.kind as MeldState["kind"], tiles: [...action.tiles], exposed: true }];
  if (action.kind === "kong") return valueOf(context, left, melds, context.thrown);
  const barred = swapKinds(action.kind as "chow" | "pung", action.tiles, tile);
  const throws = left.filter((key) => !barred.includes(kindKey(key)));
  if (throws.length === 0) return -Infinity;
  return Math.max(...scoreDiscards(context, left, melds, throws).map((entry) => entry.score));
}

/** The claim phase: a call worth more than the hand as it stands, or a pass. */
function chooseClaim(context: Context, legal: readonly Action[]): Action {
  const view = context.view;
  const claims = legal.filter(
    (action): action is Extract<Action, { type: "Claim" }> => action.type === "Claim" && action.kind !== "mahjong",
  );
  const pass = legal.find((action) => action.type === "Pass") ?? legal[0]!;
  if (claims.length === 0) return pass;
  const stayValue = valueOf(context, view.player.hand, view.player.melds, context.thrown);
  const safest = Math.min(...view.player.hand.map((key) => risk(context, key)));
  const stay = stayValue - safest;
  let best: { action: Action; value: number } | null = null;
  for (const claim of claims) {
    // An open quad off a discard is rarely worth it; easy takes it, the others price it.
    const value = claimValue(context, claim);
    if (best === null || value > best.value) best = { action: claim, value };
  }
  if (best === null) return pass;
  const margin = context.play.callMargin;
  const threshold = stay >= 0 ? stay * (1 + margin) : stay * (1 - margin);
  return best.value > threshold + 50 ? best.action : pass;
}

/**
 * At all last, a ron that leaves the seat where it stands can be worth less
 * than letting it pass and drawing the winning tile itself, a tsumo that
 * moves it up (the others pay too). Passing makes the wait furiten
 * (J-051), so what is left is priced by tsumo only.
 */
function waitsForMore(view: GameView, level: BotLevel): boolean {
  const extra = (view.styleTable ?? {}) as RiichiTableView;
  const window = view.claimWindow;
  if (extra.allLast !== true || window === null) return false;
  const context = contextFor(view, level);
  const keys = view.player.hand;
  const melds = view.player.melds;
  const now = ronWorthNow(keys, melds, context.table, context.inRiichi, window.tile, window.discarder);
  if (now === null) return false;
  const furiten = new Set([...context.thrown, ...waitsFor(keys, melds)]);
  const later = readyValue(keys, melds, context.table, context.inRiichi, furiten);
  return later !== null && later.value > now;
}

export function chooseRiichiAction(view: GameView, seat: Seat, level: BotLevel = DEFAULT_BOT_LEVEL): Action | null {
  if (view.seat !== seat) throw new Error(`the Riichi bot got a view for ${view.seat}, not ${seat}`);
  const legal = view.legalActions;
  if (legal.length === 0) return null;
  const win = legal.find((action) => action.type === "Win" || (action.type === "Claim" && action.kind === "mahjong"));
  if (win !== undefined && !(win.type === "Claim" && waitsForMore(view, level))) return win;
  const show = legal.find((action) => action.type === "ShowTenpai" && action.show);
  if (show !== undefined) return show;
  const draw = legal.find((action) => action.type === "Draw");
  if (draw !== undefined) return draw;
  const context = contextFor(view, level);
  if (legal.some((action) => action.type === "Discard" || action.type === "Riichi")) return chooseTurn(context, legal);
  return chooseClaim(context, legal);
}

/** Each throw the seat may make now, with what it leaves the hand worth less its danger, best first (for tests and tuning). */
export function riichiDiscardScores(view: GameView, level: BotLevel = DEFAULT_BOT_LEVEL, withDanger = true): { key: string; score: number }[] {
  const found = contextFor(view, level);
  const context = withDanger ? found : { ...found, play: { ...found.play, caution: 0 } };
  const keys = view.legalActions.flatMap((action) => (action.type === "Discard" ? [action.tile] : []));
  return scoreDiscards(context, view.player.hand, view.player.melds, keys).sort((a, b) => b.score - a.score);
}

/** The table as the planner sees it from this view, the hand's own worth only (no all-last stakes): for hints, tests and tuning. */
export function riichiPlanTable(view: GameView, level: BotLevel = DEFAULT_BOT_LEVEL): PlanTable {
  const { stakes: _stakes, ...table } = contextFor(view, level).table;
  return table;
}
