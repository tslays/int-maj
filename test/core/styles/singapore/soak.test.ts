/**
 * Seeded self-play soak for the Singapore style: the Western soak's table
 * invariants (test/core/kernel/soak.test.ts), checked after every action of
 * a Singapore hand.
 *
 * - all 148 tiles are accounted for: hands, melds, discards, the bonus pools
 *   (flowers, seasons, animals) and the undrawn wall are the dealt set, tile
 *   by tile (S-001-S-005);
 * - the Wall counter every seat sees equals the tiles still undrawn less the
 *   15 that are never drawn, and a drawn hand leaves exactly those 15 (S-130);
 * - a mid-hand state survives serialize / deserialize unchanged;
 * - every payment, the instant ones included, is between two different seats
 *   for a positive whole amount, the ledger sums to zero, and it matches the
 *   Payments events;
 * - a win emits one WinDeclared and one HandScored for the winner;
 * - a recorded hand replays to the identical event log and state.
 *
 * The policy is the Singapore bot (easy and hard on alternate hands), with
 * every third action a seeded random legal one instead (a win when there is
 * one), so hands are won and scored and odd paths still get walked. `npm test` plays
 * 24 hands; `npm run soak` plays 300 (`SOAK_SEEDS` sets the count).
 */

import assert from "node:assert/strict";
import { it } from "node:test";

import {
  apply,
  deserialize,
  isApplyError,
  legalActions,
  ledgerTotals,
  newGame,
  replaySteps,
  serialize,
  SEATS,
  viewFor,
  type Action,
  type Event,
  type GameState,
} from "../../../../src/core/game/index.ts";
import { createRng } from "../../../../src/core/kernel/rng.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const SOAK_SEEDS = positiveInteger(process.env.SOAK_SEEDS, 24);
const REPLAY_EVERY = positiveInteger(process.env.SOAK_REPLAY_EVERY, 20);
const MAX_STEPS = 3000;
const TILES = 148;
const UNDRAWN_AT_DRAW = 15;

function sorted(keys: readonly string[]): string[] {
  return [...keys].sort();
}

/** Every tile the table can see or still draw, as one sorted list. */
function census(state: GameState): string[] {
  const keys: string[] = [];
  for (const player of state.players) {
    keys.push(...player.hand, ...player.flowers, ...player.seasons, ...(player.animals ?? []), ...player.discards);
    for (const meld of player.melds) keys.push(...meld.tiles);
  }
  keys.push(...state.wall.tiles.slice(state.wall.front, state.wall.back + 1), ...state.wall.loose);
  return sorted(keys);
}

function undrawn(state: GameState): number {
  let held = 0;
  for (const player of state.players) {
    held += player.hand.length + player.flowers.length + player.seasons.length + (player.animals?.length ?? 0);
    held += player.discards.length;
    for (const meld of player.melds) held += meld.tiles.length;
  }
  return state.wall.tiles.length - held;
}

function assertTable(state: GameState, dealt: readonly string[], where: string): void {
  assert.deepEqual(census(state), dealt, `${where}: the tiles on the table are not the dealt set`);
  const left = undrawn(state) - UNDRAWN_AT_DRAW;
  assert.ok(left >= 0, `${where}: a tile of the last ${UNDRAWN_AT_DRAW} was drawn`);
  for (const seat of SEATS) {
    assert.equal(viewFor(state, seat).drawsLeft, left, `${where}: ${seat}'s Wall counter is not the ${left} tiles left to draw`);
  }
}

function assertPayments(entries: readonly { from: string; to: string; points: number | null; reason: string }[], where: string): void {
  for (const entry of entries) {
    assert.ok((SEATS as readonly string[]).includes(entry.from), `${where}: bad payer ${entry.from}`);
    assert.ok((SEATS as readonly string[]).includes(entry.to), `${where}: bad payee ${entry.to}`);
    assert.notEqual(entry.from, entry.to, `${where}: a seat paid itself`);
    assert.ok(entry.reason.trim().length > 0, `${where}: a payment has no reason`);
    assert.ok(Number.isInteger(entry.points) && entry.points! > 0, `${where}: bad points ${entry.points}`);
  }
}

interface Stats {
  wins: number;
  drawn: number;
  selfDrawn: number;
  claims: number;
  kongs: number;
  payments: number;
  replays: number;
  roundTrips: number;
}

function playHand(index: number, stats: Stats): void {
  const seed = `sg-soak-${index}`;
  const policy = createRng(`sg-policy-${seed}`);
  const checks = createRng(`sg-checks-${seed}`);
  const start = newGame(seed, { style: "singapore" });
  let state = start.state;
  const log: Event[] = [...start.events];
  const actions: Action[] = [];
  assert.equal(state.wall.tiles.length, TILES, `${seed}: the set is not ${TILES} tiles`);
  const dealt = sorted(state.wall.tiles);
  assertTable(state, dealt, `${seed} step 0`);

  while (state.phase !== "finished") {
    const where = `${seed} step ${actions.length}`;
    assert.ok(actions.length < MAX_STEPS, `${seed}: the hand did not finish in ${MAX_STEPS} actions`);
    if (checks.int(25) === 0) {
      const json = serialize(state);
      const restored = deserialize(json);
      assert.equal(serialize(restored), json, `${where}: serialisation differs`);
      assert.deepEqual(restored, state, `${where}: the deserialised state differs`);
      stats.roundTrips += 1;
    }
    const actor = state.turn;
    const legal = legalActions(state, actor);
    assert.ok(legal.length > 0, `${where}: no action in ${state.phase}`);
    // Every third action is a random legal one, so the bot's habits do not
    // hide a path; the rest are the bot's, so hands get won and scored.
    const action =
      policy.int(3) === 0
        ? (legal.find((candidate) => candidate.type === "Win") ?? legal[policy.int(legal.length)]!)
        : singaporeStyle.bot(viewFor(state, actor), actor, index % 2 === 0 ? "easy" : "hard");
    assert.ok(action !== null, `${where}: the bot has no action for ${actor}`);
    assert.ok(
      legal.some((candidate) => JSON.stringify(candidate) === JSON.stringify(action)),
      `${where}: the policy chose an illegal ${action.type} for ${actor}`,
    );
    const result = apply(state, action);
    if (isApplyError(result)) assert.fail(`${where}: apply rejected a legal ${action.type}: ${result.error}`);
    state = result.state;
    log.push(...result.events);
    actions.push(action);
    assertTable(state, dealt, `${seed} step ${actions.length}`);
  }

  const result = state.result!;
  const wins = log.filter((event) => event.type === "WinDeclared");
  const scores = log.filter((event) => event.type === "HandScored");
  if (result.kind === "win") {
    assert.equal(wins.length, 1, `${seed}: a win must emit one WinDeclared`);
    assert.equal(scores.length, 1, `${seed}: a win must emit one HandScored`);
    assert.equal(wins[0]!.seat, result.winner, `${seed}: WinDeclared names another seat`);
    assert.equal(scores[0]!.seat, result.winner, `${seed}: HandScored names another seat`);
    stats.wins += 1;
    if (result.selfDrawn) stats.selfDrawn += 1;
  } else {
    assert.equal(wins.length + scores.length, 0, `${seed}: a drawn hand emitted a win`);
    assert.equal(undrawn(state), UNDRAWN_AT_DRAW, `${seed}: a drawn hand left ${undrawn(state)} tiles undrawn`);
    stats.drawn += 1;
  }

  assertPayments(state.ledger, seed);
  const totals = ledgerTotals(state).totals;
  assert.equal(SEATS.reduce((sum, seat) => sum + totals[seat], 0), 0, `${seed}: the ledger does not sum to zero`);
  const paid = log.flatMap((event) => (event.type === "Payments" ? event.entries : []));
  assert.equal(paid.length, state.ledger.length, `${seed}: the ledger and the Payments events differ`);
  stats.payments += paid.length;
  stats.claims += log.filter((event) => event.type === "Claimed").length;
  stats.kongs += log.filter((event) => event.type === "KongDeclared").length;

  if (index % REPLAY_EVERY === 0) {
    const replayed = replaySteps(seed, actions, { style: "singapore" });
    assert.equal(JSON.stringify(replayed.events), JSON.stringify(log), `${seed}: the replay's event log differs`);
    assert.equal(serialize(replayed.state), serialize(state), `${seed}: the replay's state differs`);
    stats.replays += 1;
  }
}

it(`self-plays ${SOAK_SEEDS} seeded Singapore hands and asserts the table invariants`, () => {
  const stats: Stats = { wins: 0, drawn: 0, selfDrawn: 0, claims: 0, kongs: 0, payments: 0, replays: 0, roundTrips: 0 };
  for (let index = 0; index < SOAK_SEEDS; index++) playHand(index, stats);

  assert.equal(stats.wins + stats.drawn, SOAK_SEEDS);
  assert.equal(stats.replays, Math.ceil(SOAK_SEEDS / REPLAY_EVERY));
  assert.ok(stats.payments > 0, "no hand paid anything");
  if (SOAK_SEEDS >= 100) {
    for (const key of ["wins", "drawn", "selfDrawn", "claims", "kongs", "roundTrips"] as const) {
      assert.ok(stats[key] > 0, `the Singapore soak never exercised ${key}; add a targeted seed`);
    }
  }
  console.log(
    `singapore soak: ${SOAK_SEEDS} hands, ${stats.wins} wins (${stats.selfDrawn} self-drawn), ${stats.drawn} drawn, ` +
      `${stats.claims} claims, ${stats.kongs} kongs, ${stats.payments} payments, ` +
      `${stats.replays} replays, ${stats.roundTrips} round-trips`,
  );
});
