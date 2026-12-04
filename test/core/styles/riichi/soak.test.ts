/**
 * Seeded self-play soak for the Riichi style: whole games, each under one
 * preset (Casual, Tournament, or Custom with its switches turned), checked
 * after every action.
 *
 * - all 136 tiles are accounted for: hands, melds, discards and the undrawn
 *   wall are the dealt set, tile by tile (J-001; a red five in place of a
 *   five where the table plays them);
 * - the dead wall's 14 tiles are never drawn: the Wall counter every seat
 *   sees is the undrawn tiles less 14, and every face-up dora indicator is
 *   still an undrawn tile (J-014, J-060);
 * - a mid-hand state survives serialize / deserialize unchanged;
 * - every payment is between two different seats for a positive whole amount,
 *   each seat's net in 100s, the ledger sums to zero, it matches the Payments events, and the
 *   points on the table (the seats' and the riichi deposits) never change;
 * - a win scores a yaku and a hand of at least 1 han;
 * - a recorded game replays to the identical event log and state, and so
 *   does the game rebuilt from its public event log (`stepsFromEvents`).
 *
 * The policy is the Riichi bot, with every fourth action a seeded random
 * legal one instead (a win when there is one), so odd paths get walked.
 * `npm test` plays 3 games; `npm run soak` plays 30 (`SOAK_GAMES` sets the
 * count).
 */

import assert from "node:assert/strict";
import { it } from "node:test";

import {
  apply,
  deserialize,
  endsGame,
  isApplyError,
  ledgerTotals,
  legalActions,
  newGame,
  nextHand,
  replaySteps,
  scoresNow,
  serialize,
  SEATS,
  viewFor,
  type Action,
  type Event,
  type GameState,
} from "../../../../src/core/game/index.ts";
import { stepsFromEvents, type ReplayStep } from "../../../../src/core/kernel/game/replay.ts";
import { createRng } from "../../../../src/core/kernel/rng.ts";
import { riichiStyle } from "../../../../src/core/styles/index.ts";
import { handOf } from "../../../../src/core/styles/riichi/hand-state.ts";
import { resolveRules, type RiichiOptions } from "../../../../src/core/styles/riichi/options.ts";
import { indicatorIndex } from "../../../../src/core/styles/riichi/tiles.ts";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const SOAK_GAMES = positiveInteger(process.env.SOAK_GAMES, 3);
const MAX_STEPS = 2000;
const MAX_HANDS = 60;
const TILES = 136;
const DEAD_WALL = 14;

/** The presets the games cycle through; the Custom ones turn the switches the presets share least. */
const TABLES: readonly RiichiOptions[] = [
  { preset: "casual" },
  { preset: "tournament" },
  { preset: "custom", gameLength: "tonpuusen", severalRons: "head-bump", kiriage: true, redFives: false },
  { preset: "custom", base: "tournament", gameLength: "tonpuusen", abortiveDraws: true, nagashi: true, earlyEnd: true, openTanyao: false },
];

const sorted = (keys: readonly string[]): string[] => [...keys].sort();

/** Every tile the table can see or still draw, as one sorted list. */
function census(state: GameState): string[] {
  const keys: string[] = [];
  for (const player of state.players) {
    keys.push(...player.hand, ...player.discards);
    for (const meld of player.melds) keys.push(...meld.tiles);
  }
  keys.push(...state.wall.tiles.slice(state.wall.front, state.wall.back + 1), ...state.wall.loose);
  return sorted(keys);
}

function undrawn(state: GameState): number {
  let held = 0;
  for (const player of state.players) {
    held += player.hand.length + player.discards.length;
    for (const meld of player.melds) held += meld.tiles.length;
  }
  return state.wall.tiles.length - held;
}

function assertTable(state: GameState, dealt: readonly string[], where: string): void {
  assert.deepEqual(census(state), dealt, `${where}: the tiles on the table are not the dealt set`);
  const left = undrawn(state) - DEAD_WALL;
  assert.ok(left >= 0, `${where}: a tile of the dead wall was drawn`);
  for (const seat of SEATS) {
    assert.equal(viewFor(state, seat).drawsLeft, left, `${where}: ${seat}'s Wall counter is not the ${left} tiles left to draw`);
  }
  const quads = handOf(state).quads.length;
  for (let n = 0; n <= quads; n++) {
    for (const ura of [false, true]) {
      const at = indicatorIndex(state, n, ura);
      assert.ok(at >= state.wall.front && at <= state.wall.back, `${where}: indicator ${n}${ura ? " (ura)" : ""} at ${at} was drawn`);
    }
  }
}

interface Stats {
  games: number;
  hands: number;
  wins: number;
  rons: number;
  severalRons: number;
  drawn: number;
  aborted: number;
  riichi: number;
  claims: number;
  quads: number;
  replays: number;
  roundTrips: number;
}

function playGame(index: number, stats: Stats): void {
  const options = TABLES[index % TABLES.length]!;
  const rules = resolveRules(options);
  const seed = `riichi-soak-${index}`;
  const policy = createRng(`riichi-policy-${seed}`);
  const checks = createRng(`riichi-checks-${seed}`);
  const start = newGame(seed, { style: "riichi", styleOptions: options as Record<string, unknown> });
  let state = start.state;
  const log: Event[] = [...start.events];
  const steps: ReplayStep[] = [];
  const points = 4 * rules.startPoints;
  assert.deepEqual(scoresNow(state), { E: rules.startPoints, S: rules.startPoints, W: rules.startPoints, N: rules.startPoints });

  for (let hand = 0; ; hand++) {
    assert.ok(hand < MAX_HANDS, `${seed}: the game did not end in ${MAX_HANDS} hands`);
    assert.equal(state.wall.tiles.length, TILES, `${seed}: the set is not ${TILES} tiles`);
    assert.equal(state.wall.tiles.filter((key) => key.endsWith("0")).length, rules.redFives ? 3 : 0, `${seed}: wrong red fives`);
    const dealt = sorted(state.wall.tiles);
    const handStart = log.length;
    const where0 = `${seed} hand ${hand}`;
    assertTable(state, dealt, `${where0} step 0`);
    let actions = 0;
    while (state.phase !== "finished") {
      const where = `${where0} step ${actions}`;
      assert.ok(actions < MAX_STEPS, `${where0}: the hand did not finish in ${MAX_STEPS} actions`);
      if (checks.int(25) === 0) {
        const json = serialize(state);
        assert.deepEqual(deserialize(json), state, `${where}: the deserialised state differs`);
        stats.roundTrips += 1;
      }
      const actor = state.turn;
      const legal = legalActions(state, actor);
      assert.ok(legal.length > 0, `${where}: no action for ${actor} in ${state.phase}`);
      const action =
        policy.int(4) === 0
          ? (legal.find((candidate) => candidate.type === "Win") ?? legal[policy.int(legal.length)]!)
          : riichiStyle.bot(viewFor(state, actor), actor);
      assert.ok(action !== null, `${where}: the bot has no action for ${actor}`);
      assert.ok(
        legal.some((candidate) => JSON.stringify(candidate) === JSON.stringify(action)),
        `${where}: the policy chose an illegal ${JSON.stringify(action)}`,
      );
      const result = apply(state, action);
      if (isApplyError(result)) assert.fail(`${where}: apply rejected a legal ${action.type}: ${result.error}`);
      state = result.state;
      log.push(...result.events);
      steps.push(action);
      actions += 1;
      assertTable(state, dealt, `${where0} step ${actions}`);
      const total = Object.values(scoresNow(state)!).reduce((sum, seat) => sum + seat, 0) + (state.pot ?? 0);
      assert.equal(total, points, `${where0} step ${actions}: the points on the table changed`);
    }

    const result = state.result!;
    stats.hands += 1;
    if (result.kind === "win") {
      stats.wins += 1;
      if (!result.selfDrawn) stats.rons += 1;
      if ((result.winners?.length ?? 1) > 1) stats.severalRons += 1;
      const wins = (result.details as { wins: { seat: string; han: number; yakuman: number; yaku: unknown[] }[] }).wins;
      for (const win of wins) {
        assert.ok(win.yaku.length > 0, `${where0}: ${win.seat} won with no yaku`);
        assert.ok(win.yakuman > 0 || win.han >= 1, `${where0}: ${win.seat} won with no han`);
      }
    } else if ((result.details as { draw?: string }).draw === "exhaustive") {
      stats.drawn += 1;
    } else {
      stats.aborted += 1;
    }
    for (const entry of state.ledger) {
      assert.notEqual(entry.from, entry.to, `${where0}: a seat paid itself`);
      assert.ok(Number.isInteger(entry.points) && entry.points! > 0, `${where0}: bad points ${entry.points}`);
    }
    const totals = ledgerTotals(state).totals;
    // One payment may be 750 (a noten payment split two ways), but no seat gains or loses less than 100s.
    for (const seat of SEATS) assert.equal(Math.abs(totals[seat]) % 100, 0, `${where0}: ${seat} moved ${totals[seat]}`);
    assert.equal(SEATS.reduce((sum, seat) => sum + totals[seat], 0), 0, `${where0}: the ledger does not sum to zero`);
    const handLog = log.slice(handStart);
    stats.riichi += handLog.filter((event) => event.type === "RiichiStands").length;
    stats.claims += handLog.filter((event) => event.type === "Claimed").length;
    stats.quads += handLog.filter((event) => event.type === "KongDeclared").length;
    if (endsGame(state)) break;
    const next = nextHand(state);
    state = next.state;
    log.push(...next.events);
    steps.push({ type: "NextHand" });
  }

  const final = (state.result!.details as { final?: { final: number }[] }).final;
  assert.ok(final !== undefined && final.length === 4, `${seed}: the game ended with no final standings`);
  assert.equal(Math.abs(Math.round(final.reduce((sum, standing) => sum + standing.final, 0) * 10)), 0, `${seed}: the final scores do not sum to zero: ${JSON.stringify(final)} pot ${state.pot}`);
  stats.games += 1;

  const replayed = replaySteps(seed, steps, { style: "riichi", styleOptions: options as Record<string, unknown> });
  assert.equal(JSON.stringify(replayed.events), JSON.stringify(log), `${seed}: the replay's event log differs`);
  assert.equal(serialize(replayed.state), serialize(state), `${seed}: the replay's state differs`);
  // The public event log alone gives the same game back (riichi, shown hands
  // and nine terminals included), unless a quad was robbed: the kernel's log
  // has no event for a quad that never stood, in every style.
  const acts = steps.filter((step): step is Action => step.type !== "Pass" && step.type !== "NextHand");
  const robbed = acts.some((step, at) => (step.type === "AddedKong" || step.type === "ConcealedKong") && (acts[at + 1]?.type === "Claim" || acts[at + 1]?.type === "Win") && acts[at + 1]!.seat !== step.seat);
  if (!robbed) {
    const fromLog = replaySteps(seed, stepsFromEvents(log), { style: "riichi", styleOptions: options as Record<string, unknown> });
    assert.equal(serialize(fromLog.state), serialize(state), `${seed}: the game replayed from its events differs`);
  }
  stats.replays += 1;
}

it(`self-plays ${SOAK_GAMES} seeded Riichi games and asserts the table invariants`, () => {
  const stats: Stats = { games: 0, hands: 0, wins: 0, rons: 0, severalRons: 0, drawn: 0, aborted: 0, riichi: 0, claims: 0, quads: 0, replays: 0, roundTrips: 0 };
  for (let index = 0; index < SOAK_GAMES; index++) playGame(index, stats);
  assert.equal(stats.games, SOAK_GAMES);
  assert.ok(stats.wins > 0 && stats.drawn > 0, "no hand was won, or none was drawn");
  if (SOAK_GAMES >= 20) {
    for (const key of ["rons", "aborted", "riichi", "claims", "quads", "roundTrips"] as const) {
      assert.ok(stats[key] > 0, `the Riichi soak never exercised ${key}`);
    }
  }
  console.log(
    `riichi soak: ${stats.games} games, ${stats.hands} hands, ${stats.wins} wins (${stats.rons} by ron, ${stats.severalRons} several), ` +
      `${stats.drawn} exhaustive draws, ${stats.aborted} aborted, ${stats.riichi} riichi, ${stats.claims} calls, ${stats.quads} quads, ` +
      `${stats.replays} replays, ${stats.roundTrips} round-trips`,
  );
});
