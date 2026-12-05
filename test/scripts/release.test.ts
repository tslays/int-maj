/** `npm run release-prep`: the next tag and the commit list. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RIICHI } from "../../scripts/alpha-tracks.ts";
import { alphaSince, nextAlpha, parseLog, resolveTag, versionLabel } from "../../scripts/release-prep.ts";

describe("release-prep", () => {
  it("counts on in the stage of the last tag", () => {
    assert.equal(resolveTag("v0.1.0-alpha.8"), "v0.1.0-alpha.9");
    assert.equal(resolveTag("v0.1.0-alpha.12"), "v0.1.0-alpha.13");
    assert.equal(resolveTag("v0.1.0-beta.1"), "v0.1.0-beta.2");
    assert.equal(resolveTag("v0.1.0-rc.2"), "v0.1.0-rc.3");
  });

  it("takes a named version, which must be later", () => {
    assert.equal(resolveTag("v0.1.0-alpha.20", "beta.1"), "v0.1.0-beta.1");
    assert.equal(resolveTag("v0.1.0-beta.3", "rc.1"), "v0.1.0-rc.1");
    assert.equal(resolveTag("v0.1.0-beta.1", "beta.4"), "v0.1.0-beta.4");
    assert.equal(resolveTag("v0.1.0-rc.2", "v0.1.0"), "v0.1.0");
    assert.equal(resolveTag("v0.1.0-rc.2", "0.1.0"), "v0.1.0");
    assert.equal(resolveTag("v0.1.0", "v0.2.0-alpha.1"), "v0.2.0-alpha.1");
    assert.throws(() => resolveTag("v0.1.0-beta.2", "alpha.9"), /only moves forward/);
    assert.throws(() => resolveTag("v0.1.0-beta.2", "beta.2"), /not later/);
    assert.throws(() => resolveTag("v0.1.0-beta.2", "beta"), /name the count/);
    assert.throws(() => resolveTag("v0.1.0", "v0.1.0"), /not later/);
  });

  it("needs a version named after a final release", () => {
    assert.throws(() => resolveTag("v0.1.0"), /name the next version/);
    assert.equal(resolveTag("v0.1.0", "v0.1.1"), "v0.1.1");
    assert.throws(() => resolveTag("nonsense"));
  });

  it("labels a version the way the app does", () => {
    assert.equal(versionLabel("v0.1.0-beta.2"), "beta.2");
    assert.equal(versionLabel("v0.1.0"), "0.1.0");
  });

  it("splits the pull request number off a squash subject", () => {
    assert.deepEqual(parseLog("e5fdf93 Show real groups (#160)\nabc1234 A direct commit\n"), [
      { hash: "e5fdf93", subject: "Show real groups", pr: 160 },
      { hash: "abc1234", subject: "A direct commit", pr: null },
    ]);
  });

  it("counts the Singapore alpha on from the newest release", () => {
    assert.equal(nextAlpha(null), "sg-alpha.1");
    assert.equal(nextAlpha("sg-alpha.1"), "sg-alpha.2");
    assert.equal(nextAlpha("sg-alpha.12"), "sg-alpha.13");
    assert.throws(() => nextAlpha("beta.2"), /not an alpha/);
    assert.equal(nextAlpha(null, RIICHI), "riichi-alpha.1");
    assert.equal(nextAlpha("riichi-alpha.1", RIICHI), "riichi-alpha.2");
    assert.throws(() => nextAlpha("sg-alpha.3", RIICHI), /not an alpha/);
  });

  it("starts the alpha list at the newest alpha's commit and needs no tag then", () => {
    const noTags = (): string => {
      throw new Error("no tags in a shallow clone");
    };
    assert.deepEqual(alphaSince("babc945", noTags), { since: "babc945", tag: null });
    assert.deepEqual(alphaSince(null, () => "v0.1.0-beta.6"), { since: "v0.1.0-beta.6", tag: "v0.1.0-beta.6" });
    assert.throws(() => alphaSince(null, noTags), /no tags/);
  });
});
