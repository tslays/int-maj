/**
 * The large discard, on phones only: the tile another player has just thrown
 * gets its face laid flat on top of it, larger, in the tile's own place,
 * angle and orientation, so a glance tells what was thrown without leaning in
 * or zooming. One at a time (owner ruling for alpha.7: the whole round at
 * once was too distracting): each new throw takes the large face from the one
 * before. It appears only once its tile has landed and settled, expanding
 * briefly out of the tile. The tile the player on your left throws has no next
 * throw to replace it, so it clears by itself after as long as the two before
 * it stayed up (measured, so it keeps the table's rhythm at any pace); your
 * own throw clears it too. A claimed tile takes its large face with it. Settings has a switch
 * for it (Phone discards: Large, `phone-discards.ts`). It has the latest discard's
 * cyan edge (it covers that plate).
 *
 * Each layer is a child of its tile (`makeFaceLayer` in `tiles.ts`), so it
 * goes wherever the tile goes. Sizes and the phone test are plain numbers in
 * `layout.ts` (`ROUND_LAYER`, `roundLayerZ`). Installed on the `Board` like
 * `board-wall.ts` and `board-hand.ts`; a round entry is the pond's own
 * `{ key, tile }` item, given `layer` and `edge`.
 */

import { layerEdge, makeFaceLayer } from "./tiles.ts";
import { ROUND_LAYER, roundLayersWanted, roundLayerZ } from "./layout.ts";
import { animate, easeInOutCubic, easeOutCubic, requestRender, viewport } from "./stage.ts";
import { pace } from "./pace.ts";
import { phoneDiscards } from "./phone-discards.ts";
import type { Seat } from "engine";
import type { Board, DiscardItem } from "./board.ts";

const GROW_MS = 200;
/** Going, a large face shrinks back into its own tile (where it matches the face exactly) and is gone. */
const SHRINK_MS = 260;
/** Before any large face has been timed (a new game), how long the left player's one stays up. */
const FIRST_HOLD_MS = 1500;
const SEATS: readonly Seat[] = ["E", "S", "W", "N"];
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

function setLayerScale(item: DiscardItem, scale: number, order: number): void {
  if (!item.layer) return;
  item.layer.scale.setScalar(scale);
  item.layer.position.z = roundLayerZ(scale, order);
}

export const roundMethods = {
  /** Whether the layers show: on a phone-sized screen, with Phone discards on Large (Settings), or on Zoom while a claim holds them. */
  roundShown(): boolean {
    // On Zoom, the large face shows only while a claim holds it (board-claim.ts).
    return (phoneDiscards.large || (phoneDiscards.zoom && this.claimHeld)) && roundLayersWanted(viewport.width, viewport.height);
  },

  /**
   * An opponent's discard has landed and settled: lay its face over it,
   * expanding out of the tile; the one before goes. `seat` threw it.
   */
  addRoundLayer(item: DiscardItem, seat: Seat): void {
    if (!item.tile.parent || this.round.includes(item)) return;
    const now = performance.now();
    // A face replaced by the next throw tells how long a large face stays up at this pace.
    if (this.round.length > 0 && this.layerShownAt !== null) {
      this.layerHolds = [...(this.layerHolds ?? []), now - this.layerShownAt].slice(-2);
    }
    this.clearRound();
    this.layerShownAt = now;
    // The player on your left throws last before you: nothing replaces it, so it goes by itself, on the beat.
    const left = SEATS[(SEATS.indexOf(this.me) + 3) % 4];
    if (seat === left) {
      const holds = this.layerHolds ?? [];
      const hold = holds.length > 0 ? holds.reduce((sum, ms) => sum + ms, 0) / holds.length : pace.scale(FIRST_HOLD_MS);
      const token = (this.layerTimer = (this.layerTimer ?? 0) + 1);
      setTimeout(() => {
        if (this.layerTimer === token && this.round.includes(item)) {
          // A call offered to you holds it: it goes once you have decided (board-claim.ts).
          if (this.claimHeld) {
            this.layerOverdue = true;
            return;
          }
          this.clearRound();
          this.layerShownAt = null;
        }
      }, hold);
    }
    const order = this.round.length;
    const { group, edge } = makeFaceLayer(item.key);
    group.visible = this.roundShown();
    item.layer = group;
    item.edge = edge;
    item.tile.add(group);
    this.round.push(item);
    this.markNewestLayer();
    if (reducedMotion.matches) {
      setLayerScale(item, ROUND_LAYER.SCALE, order);
      requestRender();
      return;
    }
    setLayerScale(item, 1, order);
    void animate(GROW_MS, (t) => {
      if (item.layer !== group) return false;
      setLayerScale(item, 1 + (ROUND_LAYER.SCALE - 1) * easeOutCubic(t), order);
      return true;
    }, { fixed: true });
  },

  /** Your own throw (or the next throw): the large face goes. */
  clearRound(): void {
    for (const item of this.round) this.removeLayer(item);
    this.round = [];
    requestRender();
  },

  /** Your own throw: the large face goes, and the next one is not timed from it. */
  endRound(): void {
    this.clearRound();
    this.layerShownAt = null;
    this.layerTimer = (this.layerTimer ?? 0) + 1;
  },

  /** A discard leaves the pond (claimed, or the pond rebuilt): its layer goes with it. */
  dropRoundLayer(item: DiscardItem): void {
    if (item === this.claimed) this.unmarkClaim();
    const index = this.round.indexOf(item);
    if (index < 0) return;
    this.removeLayer(item);
    this.round.splice(index, 1);
    this.layerShownAt = null;
    this.markNewestLayer();
    requestRender();
  },

  /** The large face goes: it shrinks smoothly back into its tile and vanishes there, seamlessly. */
  removeLayer(item: DiscardItem): void {
    const group = item.layer;
    item.layer = null;
    item.edge = null;
    if (!group) return;
    const from = group.scale.x;
    if (reducedMotion.matches || !group.visible || from <= 1.001) {
      group.removeFromParent();
      return;
    }
    void animate(SHRINK_MS, (t) => {
      const scale = from + (1 - from) * easeInOutCubic(t);
      group.scale.setScalar(scale);
      group.position.z = roundLayerZ(scale, 0);
      return true;
    }, { fixed: true }).then(() => {
      group.removeFromParent();
      requestRender();
    });
  },

  /** The screen changed size or the switch was turned: show the layers, or hide them. */
  refreshRound(): void {
    const shown = this.roundShown();
    for (const item of this.round) if (item.layer) item.layer.visible = shown;
    requestRender();
  },

  /** Only the newest layer carries the latest discard's cyan edge. */
  markNewestLayer(): void {
    this.round.forEach((item, index) => {
      if (item.edge) item.edge.material = index === this.round.length - 1 ? layerEdge.latest : layerEdge.plain;
    });
  },
} satisfies ThisType<Board>;
