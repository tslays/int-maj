/**
 * Deterministic turn engine: state + action -> state + events.
 *
 * Entry points:
 *   newGame(seed)            deal hand 1
 *   apply(state, action)     one decision
 *   legalActions(state, seat) what that seat may do
 *   viewFor(state, seat)     hidden-information projection
 *   nextHand(state)          deal after a finished hand
 */

// Registers every style with the kernel before anything plays.
import "../styles/index.ts";

export * from "../kernel/game/state.ts";
export * from "../kernel/game/actions.ts";
export * from "../kernel/game/events.ts";
export * from "../kernel/game/legal.ts";
export * from "../kernel/game/draft.ts";
export * from "../styles/western/game/hands.ts";
export * from "../styles/western/game/settle.ts";
export * from "../styles/western/game/extras.ts";
export * from "../kernel/game/deal.ts";
export * from "../kernel/game/stack.ts";
export * from "../kernel/game/reduce.ts";
export * from "../kernel/game/pot.ts";
export * from "../kernel/game/view.ts";
export * from "../kernel/game/replay.ts";
export * from "../styles/western/game/bot.ts";
export * from "../styles/western/game/closest.ts";
export * from "../kernel/game/describe.ts";
