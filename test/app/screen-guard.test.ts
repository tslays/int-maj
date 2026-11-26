/**
 * The screen guard's judgement: when the page does not fill the screen, which
 * remedy comes next, and when a reload is allowed. The page-side wiring needs
 * a browser; these are the pure parts.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { mayReload, remedyFor, RELOAD_GAP_MS, screenFault } = await import("../../app/src/screen-guard.ts");

/** An iPhone 15 Pro held sideways in a home-screen app, filling its display. */
const FIT = {
  innerWidth: 852,
  innerHeight: 393,
  screenWidth: 393,
  screenHeight: 852,
  bodyLeft: 0,
  bodyTop: 0,
  bodyWidth: 852,
  bodyHeight: 393,
  scrollX: 0,
  scrollY: 0,
  visual: { offsetLeft: 0, offsetTop: 0, scale: 1 },
  fullScreenPhone: true,
  typing: false,
};

describe("screenFault", () => {
  it("finds nothing wrong with a page that fills the screen", () => {
    assert.equal(screenFault(FIT), null);
  });

  it("finds the gap at the top: the body below the window's corner", () => {
    assert.equal(screenFault({ ...FIT, bodyTop: 54, bodyHeight: 339 }), "offset");
  });

  it("finds a body that is not the window's size", () => {
    assert.equal(screenFault({ ...FIT, bodyHeight: 339 }), "size");
    assert.equal(screenFault({ ...FIT, bodyWidth: 800 }), "size");
  });

  it("finds a home-screen iPhone window shorter than the display it is sideways on", () => {
    // The portrait status-bar band kept: the window and the body agree, both too short.
    const kept = { ...FIT, innerHeight: 339, bodyHeight: 339 };
    assert.equal(screenFault(kept), "short");
  });

  it("holds the full-height rule to a sideways iPhone app only", () => {
    const kept = { ...FIT, innerHeight: 339, bodyHeight: 339 };
    assert.equal(screenFault({ ...kept, fullScreenPhone: false }), null, "a browser tab has bars");
    assert.equal(screenFault({ ...kept, innerWidth: 339, innerHeight: 852, bodyWidth: 339, bodyHeight: 852 }), null, "upright is not checked");
  });

  it("ignores a pixel or two of rounding", () => {
    assert.equal(screenFault({ ...FIT, innerHeight: 392, bodyHeight: 392.4 }), null);
    assert.equal(screenFault({ ...FIT, bodyTop: 0.4 }), null);
  });

  it("finds a scrolled or panned page", () => {
    assert.equal(screenFault({ ...FIT, scrollY: 54 }), "scrolled");
    assert.equal(screenFault({ ...FIT, visual: { offsetLeft: 0, offsetTop: 54, scale: 1 } }), "panned");
  });

  it("leaves a pinch-zoomed page and an open keyboard alone", () => {
    assert.equal(screenFault({ ...FIT, visual: { offsetLeft: 40, offsetTop: 90, scale: 2 } }), null);
    assert.equal(screenFault({ ...FIT, typing: true, bodyTop: 54, scrollY: 54 }), null);
  });

  it("works where the browser has no visual viewport", () => {
    assert.equal(screenFault({ ...FIT, visual: null }), null);
  });
});

describe("remedyFor", () => {
  it("starts gentle and gets firmer, the last remedy repeating", () => {
    assert.deepEqual([1, 2, 3, 4, 9].map(remedyFor), ["refit", "reflow", "viewport-meta", "viewport-meta", "viewport-meta"]);
  });

  it("treats no faults yet like the first", () => {
    assert.equal(remedyFor(0), "refit");
  });
});

describe("mayReload", () => {
  it("allows a first reload", () => {
    assert.equal(mayReload(null, 1_000_000), true);
  });

  it("holds a second one back for a minute, so a stuck screen cannot loop", () => {
    assert.equal(mayReload(1_000_000, 1_000_000 + RELOAD_GAP_MS - 1), false);
    assert.equal(mayReload(1_000_000, 1_000_000 + RELOAD_GAP_MS), true);
  });

  it("does not trust a time stamped in the future", () => {
    assert.equal(mayReload(2_000_000, 1_000_000), true);
  });
});
