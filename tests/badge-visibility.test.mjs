import test from "node:test";
import assert from "node:assert/strict";
import { ACHIEVEMENTS } from "../achievements.js";
import { countAwardTypes, renderBadgeCollection, renderBadgeSpotlight, renderAwardReveal } from "../badges.js";

test("an empty collection contains only anonymous medals, including collapsed content", () => {
  const html = renderBadgeSpotlight([]) + renderBadgeCollection([]);
  for (const award of ACHIEVEMENTS) {
    assert.ok(!html.includes(award.name));
    assert.ok(!html.includes(award.description));
  }
  assert.ok(!html.includes("<linearGradient"));
  assert.ok(html.includes("シークレット"));
});

test("the first completion reveals one medal, leaving the other ranks and skills hidden", () => {
  const plans = [{ date: "2025-02-03", category: "tipoff", minutes: 60, done: true }];
  const html = renderBadgeCollection(plans);
  const first = ACHIEVEMENTS.find(award => award.id === "tipoff.bronze");
  assert.ok(html.includes(first.name));
  assert.ok(html.includes(first.description));
  assert.ok(!html.includes("シルバー"));
  assert.ok(!html.includes("ハンドリングマスター"));
  assert.ok(renderAwardReveal([first.id]).includes(first.name));
});

test("repeat monthly awards add to their own months but count as one discovery", () => {
  const monthly = ACHIEVEMENTS.find(award => award.scope === "monthly");
  const ledger = {
    [monthly.id + "@2025-01"]: "2025-01-20",
    [monthly.id + "@2025-02"]: "2025-02-20",
    "dribble.bronze": "2025-01-01"
  };
  assert.equal(countAwardTypes(ledger), 2);
});
