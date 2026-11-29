/**
 * The discard you could take: while a call (Chow, Pung, Kong, Mah Jong) is
 * offered to you, the latest discard gets a soft cyan light under it and a
 * cyan arrow pointing at it, both breathing gently, so the tile the call would
 * take is found at a glance (the claim buttons mark the same tile, main.ts).
 * Cyan is the latest discard's own light; gold stays for your hand's marks.
 *
 * On a phone the claim also holds the large discard (`board-round.ts`): the
 * left player's large face, which otherwise clears by itself on the beat, stays
 * until the window closes, and with Phone discards on Zoom the large face shows
 * for the window too. With Phone discards Off, no large face: the light and the
 * arrow are the whole mark (owner ruling 2026-11-29).
 *
 * The light and the arrow are children of the pond tile, so they go wherever
 * it goes; they grow with its large face. Installed on the `Board` like
 * `board-round.ts`.
 */

import { CLAIM_ARROW, D, claimArrow, claimGlow } from "./tiles.ts";
import { ROUND_LAYER, roundLayersWanted } from "./layout.ts";
import { animate, requestRender, viewport } from "./stage.ts";
import { phoneDiscards } from "./phone-discards.ts";
import type { Board, DiscardItem } from "./board.ts";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
/** The arrow's tip, this far above the tile's face (or its large face), in tile units. */
const ARROW_GAP = 0.7;
/** How far the arrow bobs towards the tile, and the breath's period. */
const BOB = 0.1;
const BREATH_MS = 1100;

export const claimMethods = {
  /** The discard a call offered to you would take, or null. */
  claimItem(): DiscardItem | null {
    const last = this.lastPayload?.view.lastDiscard;
    if (!last || last.seat === this.me) return null;
    const item = this.seats[last.seat]?.discards.at(-1);
    return item !== undefined && item.key === last.tile ? item : null;
  },

  /** A call is offered to you (`on`), or no longer: mark the discard it would take, or take the mark away. */
  markClaim(on: boolean): void {
    const item = on ? this.claimItem() : null;
    if (item !== null && item === this.claimed) return;
    this.unmarkClaim();
    if (item === null) return;
    this.claimHeld = true;
    this.claimed = item;
    const seat = this.lastPayload!.view.lastDiscard!.seat;
    // A large face the beat already cleared comes back for the claim (where the phone shows large faces at all).
    if (!item.layer && (phoneDiscards.large || phoneDiscards.zoom) && roundLayersWanted(viewport.width, viewport.height)) {
      this.addRoundLayer(item, seat);
    }
    this.refreshRound();
    const glow = claimGlow();
    const arrow = claimArrow();
    item.tile.add(glow, arrow);
    this.claimMarks = [glow, arrow];
    const id = ++this.claimId;
    const SPAN = 600000;
    void animate(SPAN, (t) => {
      if (this.claimId !== id) return false;
      const ms = t * SPAN;
      const still = reducedMotion.matches;
      const breath = still ? 1 : 0.5 + 0.5 * Math.cos((ms / BREATH_MS) * Math.PI * 2);
      const intro = still ? 1 : Math.min(1, ms / 180);
      // The large face, while it shows, is what the light and the arrow frame.
      const layer = item.layer?.visible ? item.layer : null;
      const scale = layer ? layer.scale.x : 1;
      const top = layer ? D / 2 + ROUND_LAYER.LIFT : D / 2;
      glow.scale.setScalar(scale);
      // Under the tile, just above the felt: a light the tile lies in.
      glow.position.set(0, 0, -D / 2 + 0.02);
      glow.material.opacity = intro * (0.5 + 0.35 * breath);
      // Over the tile's centre, its tip a little above the face (or the large face), bobbing towards it.
      arrow.position.set(0, 0, top + ARROW_GAP + BOB * (1 - breath));
      arrow.scale.set(CLAIM_ARROW.W * scale, CLAIM_ARROW.H * scale, 1);
      arrow.material.opacity = intro * 0.95;
      return true;
    }, { fixed: true });
    requestRender();
  },

  /** The claim window closed: the light and the arrow go, and the large face follows the table's beat again. */
  unmarkClaim(): void {
    if (!this.claimHeld) return;
    this.claimId++;
    for (const mark of this.claimMarks) mark.removeFromParent();
    this.claimMarks = [];
    const item = this.claimed;
    this.claimHeld = false;
    this.claimed = null;
    // Its beat ran out while you decided, or it showed only for the claim (Zoom): it goes now.
    if (item !== null && this.round.includes(item) && (this.layerOverdue || !phoneDiscards.large)) {
      this.clearRound();
      this.layerShownAt = null;
    }
    this.layerOverdue = false;
    this.refreshRound();
  },
} satisfies ThisType<Board>;
