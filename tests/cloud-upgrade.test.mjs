import test from "node:test";
import assert from "node:assert/strict";
import { syncFamily } from "../cloud-sync.js";
import { deletePractice, getAwardLedger, getPractices, getSyncRecords, mergeSyncRecords, savePractice, togglePractice } from "../planner.js";

class DeviceStorage {
  entries = new Map();
  get length() { return this.entries.size; }
  key(index) { return [...this.entries.keys()][index] ?? null; }
  getItem(key) { return this.entries.get(key) ?? null; }
  setItem(key, value) { this.entries.set(key, value); }
  removeItem(key) { this.entries.delete(key); }
}

test("upgrade a v1 family file, sync deletion and badges, and protect newer file versions", async t => {
  const device = new DeviceStorage();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: device });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));

  const legacyPlan = {
    id: "old-plan", date: "2025-01-02", title: "フットワーク",
    time: "", category: "fitness", minutes: 10, done: true
  };
  device.setItem("pracplanner.practice.v1." + legacyPlan.id, JSON.stringify({
    practice: legacyPlan, milestones: { fitness: 0 }
  }));
  assert.equal(getPractices()[0].title, legacyPlan.title);
  assert.equal(getAwardLedger()["fitness.bronze"], legacyPlan.date);
  let file = {
    version: 1,
    records: [{
      id: legacyPlan.id, updatedAt: "2025-01-02T12:00:00.000Z",
      deleted: false, practice: legacyPlan, milestones: { fitness: 1 }
    }]
  };
  let revision = 1;
  t.mock.method(globalThis, "fetch", async (url, request) => {
    const repo = "murajun620-crypto/PracPlanner-family";
    const base = "https://api.github.com/repos/" + repo;
    if (url === base) return Response.json({ id: 123, full_name: repo, private: true, default_branch: "main" });
    if (url === base + "/contents/family-practice.json?ref=main") {
      return Response.json({
        type: "file", path: "family-practice.json", sha: String(revision), encoding: "base64",
        content: Buffer.from(JSON.stringify(file)).toString("base64")
      });
    }
    assert.equal(url, base + "/contents/family-practice.json");
    assert.equal(request.method, "PUT");
    const body = JSON.parse(request.body);
    assert.equal(body.sha, String(revision));
    file = JSON.parse(Buffer.from(body.content, "base64").toString("utf8"));
    revision++;
    return Response.json({});
  });

  // Only the transport is mocked. Both devices use the application's storage and merge code.
  const mockKey = "github_pat_" + "test";
  await syncFamily(mockKey);
  assert.equal(file.version, 2);
  assert.equal(getPractices()[0].category, "fitness");
  const earned = getAwardLedger();
  assert.equal(earned["fitness.bronze"], "2025-01-02");
  assert.ok(earned["fitness.silver"]);
  deletePractice(legacyPlan.id);
  await syncFamily(mockKey);

  device.entries.clear();
  await syncFamily(mockKey);
  assert.deepEqual(getPractices(), []);
  assert.deepEqual(getAwardLedger(), earned);
  assert.equal(revision, 3, "unchanged records should not generate commits");

  file = { version: 4, records: [] };
  await assert.rejects(syncFamily(mockKey), /上書きを中止/);
  assert.equal(revision, 3);
  assert.deepEqual(getAwardLedger(), earned);

  file = { version: 2, records: [] };
  const video = "https://www.youtube.com/watch?v=AbCdEfG1234";
  savePractice({ ...legacyPlan, id: "new-plan", category: "handling", youtubeUrl: video });
  await syncFamily(mockKey);
  assert.equal(file.version, 3);
  assert.equal(file.records.find(record => record.id === "new-plan").practice.youtubeUrl, video);

  device.entries.clear();
  await syncFamily(mockKey);
  assert.equal(getPractices()[0].youtubeUrl, video);
  savePractice({ id: "new-plan", youtubeUrl: "" });
  await syncFamily(mockKey);
  const cleared = file.records.find(record => record.id === "new-plan");
  assert.ok(cleared.youtubeUpdatedAt);
  assert.ok(!Object.hasOwn(cleared.practice, "youtubeUrl"));
  deletePractice("new-plan");
  await syncFamily(mockKey);
  assert.equal(file.version, 3);
  assert.ok(file.records.every(record => record.practice === null));
});

test("video links survive edits from older devices, while explicit removals converge", t => {
  const device = new DeviceStorage();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: device });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
  const plan = {
    id: "video-example", date: "2025-01-02", time: "", title: "シュート",
    category: "shooting", minutes: 10, done: false
  };
  const video = "https://www.youtube.com/watch?v=AbCdEfG1234";
  savePractice({ ...plan, youtubeUrl: "   " });
  const original = getSyncRecords()[0];
  assert.ok(!Object.hasOwn(original, "youtubeUpdatedAt"));
  assert.ok(!Object.hasOwn(original.practice, "youtubeUrl"));
  assert.throws(() => savePractice({ id: plan.id, youtubeUrl: "https://example.test/watch" }), /YouTube/);
  assert.deepEqual(getSyncRecords(), [original]);

  savePractice({ id: plan.id, youtubeUrl: " https://youtu.be/AbCdEfG1234 " });
  const linked = getSyncRecords()[0];
  assert.equal(linked.practice.youtubeUrl, video);
  togglePractice(plan.id);
  savePractice({ id: plan.id, minutes: 15 });
  assert.equal(getPractices()[0].youtubeUrl, video);
  assert.equal(getSyncRecords()[0].youtubeUpdatedAt, linked.youtubeUpdatedAt);

  const sameStamp = { ...original, updatedAt: linked.updatedAt };
  const editFromOldApp = { ...original, updatedAt: "2090-01-01T00:00:00.000Z", practice: { ...plan, title: "変更後", done: true } };
  for (const old of [sameStamp, editFromOldApp]) {
    device.entries.clear();
    mergeSyncRecords([linked, old]);
    assert.equal(getPractices()[0].youtubeUrl, video);
    assert.equal(getSyncRecords()[0].youtubeUpdatedAt, linked.youtubeUpdatedAt);
  }
  assert.equal(getPractices()[0].title, "変更後");
  assert.equal(getPractices()[0].done, true);
  savePractice({ id: plan.id, youtubeUrl: "" });
  const cleared = getSyncRecords()[0];
  assert.ok(!Object.hasOwn(cleared.practice, "youtubeUrl"));
  assert.ok(cleared.youtubeUpdatedAt > linked.youtubeUpdatedAt);

  for (const order of [[editFromOldApp, linked, cleared], [cleared, linked, editFromOldApp], [linked, cleared, editFromOldApp]]) {
    device.entries.clear();
    for (const record of order) mergeSyncRecords([record]);
    assert.deepEqual(getSyncRecords(), [cleared]);
  }
  const simultaneous = { ...cleared, practice: { ...cleared.practice, youtubeUrl: video } };
  mergeSyncRecords([simultaneous]);
  assert.deepEqual(getSyncRecords(), [cleared], "same-time removal wins over an addition");
  for (const invalid of [
    { ...linked, practice: { ...linked.practice, youtubeUrl: "https://example.test/" } },
    { ...linked, practice: { ...linked.practice, youtubeUrl: 42 } },
    { ...linked, youtubeUpdatedAt: "not a timestamp" },
    { ...linked, youtubeUpdatedAt: "2099-01-01T00:00:00.000Z" }
  ]) {
    assert.throws(() => mergeSyncRecords([simultaneous, invalid]));
    assert.deepEqual(getSyncRecords(), [cleared], "invalid remote data never partially rewrites the local copy");
  }
  savePractice({ id: plan.id, youtubeUrl: video });
  deletePractice(plan.id);
  const removed = getSyncRecords()[0];
  assert.equal(removed.practice, null);
  assert.ok(!Object.hasOwn(removed, "youtubeUpdatedAt"));
  mergeSyncRecords([linked]);
  assert.deepEqual(getSyncRecords(), [removed]);
});
