import assert from "node:assert/strict";
import test from "node:test";
import { ACHIEVEMENTS, SKILLS, evaluateAchievements, isAwardKey } from "../achievements.js";

function practice(date, { category = "handling", done = true, minutes = 20 } = {}) {
  return { date, category, done, minutes };
}

function dailyPlans(startDate, days, perDay = 1, options = {}) {
  const result = [];
  const day = new Date(startDate + "T12:00:00Z");
  for (let i = 0; i < days; i++) {
    const date = day.toISOString().slice(0, 10);
    for (let j = 0; j < perDay; j++) result.push(practice(date, options));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return result;
}

test("empty history and future plans earn nothing, including plans marked done early", () => {
  const cutoff = "2026-12-30";
  assert.deepEqual(evaluateAchievements([], cutoff), {});
  assert.deepEqual(evaluateAchievements([
    practice("2026-12-31"), practice("2027-01-01", { done: false }),
  ], cutoff), {});
  assert.deepEqual(evaluateAchievements([practice(cutoff)], cutoff), { "handling.bronze": cutoff });
});

test("complete planned days form a streak across rest days and New Year", () => {
  const plans = [
    practice("2026-12-26"), practice("2026-12-26", { category: "shooting" }),
    practice("2026-12-30"), practice("2027-01-03"),
  ];
  assert.equal(evaluateAchievements(plans, "2026-12-31")["streak-three"], undefined);
  assert.equal(evaluateAchievements(plans, "2027-01-03")["streak-three"], "2027-01-03");
});

test("a partly completed day resets a streak, then fully completed days count again", () => {
  const plans = [
    practice("2026-12-26"), practice("2026-12-28"), practice("2026-12-28", { done: false }),
    practice("2026-12-30"), practice("2027-01-02"), practice("2027-01-10"),
  ];
  const awards = evaluateAchievements(plans, "2027-01-10");
  assert.equal(awards.comeback, "2027-01-02");
  assert.equal(awards["streak-three"], "2027-01-10");
  assert.deepEqual(evaluateAchievements([...plans].reverse(), "2027-01-10"), awards);
});

test("monthly rates require enough distinct practice days and enough completed plans", () => {
  const key = "month-accuracy@2026-03";
  const cutoff = "2026-03-31";
  assert.equal(evaluateAchievements(dailyPlans("2026-03-01", 1, 20), cutoff)[key], undefined);
  assert.equal(evaluateAchievements(dailyPlans("2026-03-01", 5), cutoff)[key], undefined);
  const plans = dailyPlans("2026-03-01", 4, 2);
  plans.push(practice("2026-03-04", { done: false }), practice("2026-03-04", { done: false }));
  assert.equal(evaluateAchievements(plans, cutoff)[key], "2026-03-04"); // 8 of 10
  plans.push(practice("2026-03-04", { done: false }));
  assert.equal(evaluateAchievements(plans, cutoff)[key], undefined);
});

test("monthly awards recur independently, while lifetime dates span month and year boundaries", () => {
  const plans = dailyPlans("2026-12-28", 8, 2, { minutes: 60 });
  const awards = evaluateAchievements(plans, "2027-01-04");
  assert.equal(awards["month-accuracy@2026-12"], "2026-12-31");
  assert.equal(awards["month-accuracy@2027-01"], "2027-01-04");
  assert.equal(awards["hours-ten"], "2027-01-01");
  assert.equal(awards["handling.silver"], "2026-12-30");
  assert.equal(awards["handling.gold"], "2027-01-04");
  assert.equal(evaluateAchievements(plans, "2027-01-03")["month-accuracy@2027-01"], undefined);
});

test("a skill rate uses every plan on the date and the exact fraction", () => {
  // A rounded display of 60% must not qualify 142 of 237 plans.
  const complete = dailyPlans("2026-05-01", 1, 142);
  const incomplete = dailyPlans("2026-05-01", 1, 95, { done: false });
  const plans = [...complete, ...incomplete];
  assert.equal(evaluateAchievements(plans, "2026-05-01")["handling.silver"], undefined);
  plans.push(practice("2026-05-02"));
  assert.equal(evaluateAchievements(plans, "2026-05-02")["handling.silver"], "2026-05-02");
});

test("only valid monthly instances or known lifetime and skill keys can sync", () => {
  for (const definition of ACHIEVEMENTS) {
    const monthly = definition.scope === "monthly";
    assert.equal(isAwardKey(definition.id), !monthly);
    assert.equal(isAwardKey(definition.id + "@2027-01"), monthly);
  }
  for (const invalid of ["month-days@2026-00", "month-days@2026-13", "month-days@2026-12@x", "unknown", "constructor", null]) {
    assert.equal(isAwardKey(invalid), false);
  }
  assert.ok(isAwardKey("fitness.platinum"));
});

test("legacy skills retain their badges and the all-rounder badge requires the nine current skills", () => {
  const date = "2026-10-21";
  const plans = SKILLS.filter(skill => skill.id !== "rope").map(skill => practice(date, { category: skill.id }));
  const awards = evaluateAchievements(plans, date);
  assert.equal(awards["fitness.bronze"], date);
  assert.equal(awards["all-skills"], undefined);
  plans.push(practice(date, { category: "rope" }));
  assert.equal(evaluateAchievements(plans, date)["all-skills"], date);
});
