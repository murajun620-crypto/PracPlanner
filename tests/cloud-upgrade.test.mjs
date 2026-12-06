import test from "node:test";
import assert from "node:assert/strict";
import { syncFamily } from "../cloud-sync.js";
import { deletePractice, getAwardLedger, getPractices } from "../planner.js";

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

  file = { version: 3, records: [] };
  await assert.rejects(syncFamily(mockKey), /上書きを中止/);
  assert.equal(revision, 3);
  assert.deepEqual(getAwardLedger(), earned);
});
