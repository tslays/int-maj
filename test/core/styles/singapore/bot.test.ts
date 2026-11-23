/** The Singapore bot (src/core/styles/singapore/bot.ts): legal, whole games, and better than chance. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { apply, isApplyError, newGame, nextHand, endsGame, viewFor, type GameState } from "../../../../src/core/game/index.ts";
import { styleFor } from "../../../../src/core/kernel/style.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";

describe("Singapore bot", () => {
  it("is the Singapore style's bot", () => {
    const { state } = newGame("sg-bot-0", { style: "singapore" });
    assert.equal(styleFor(state).bot, singaporeStyle.bot);
  });

  it("plays whole games with legal moves, and wins most hands", () => {
    let hands = 0;
    let wins = 0;
    for (let game = 0; game < 3; game++) {
      let state: GameState = newGame(`sg-bot-${game}`, { style: "singapore" }).state;
      for (;;) {
        for (let step = 0; state.phase !== "finished"; step++) {
          assert.ok(step < 3000, "the hand did not finish");
          const actor = state.turn;
          const action = singaporeStyle.bot(viewFor(state, actor), actor, game === 0 ? "easy" : "hard");
          assert.ok(action !== null, `${actor} had no action in ${state.phase}`);
          const result = apply(state, action);
          assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
          state = result.state;
        }
        hands += 1;
        if (state.result!.kind === "win") wins += 1;
        const net = { E: 0, S: 0, W: 0, N: 0 };
        for (const entry of state.ledger) {
          net[entry.to] += entry.points!;
          net[entry.from] -= entry.points!;
        }
        assert.equal(net.E + net.S + net.W + net.N, 0);
        if (endsGame(state)) break;
        state = nextHand(state).state;
      }
    }
    assert.ok(wins / hands > 0.5, `${wins} wins in ${hands} hands`);
  });
});
