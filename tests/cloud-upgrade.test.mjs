import test from "node:test";
import assert from "node:assert/strict";
import { FAMILY_REPO, syncFamily } from "../cloud-sync.js";
import { deletePractice, getAwardLedger, getPractices, getSyncRecords, mergeSyncRecords, savePractice, togglePractice } from "../planner.js";
import { deletePracticeTemplate, getTemplateSyncRecords, savePracticeTemplate } from "../practice-templates.js";

const mockKey = "github_pat_" + "test";

class DeviceStorage {
  entries = new Map();
  get length() { return this.entries.size; }
  key(index) { return [...this.entries.keys()][index] ?? null; }
  getItem(key) { return this.entries.get(key) ?? null; }
  setItem(key, value) { this.entries.set(key, value); }
  removeItem(key) { this.entries.delete(key); }
}

function mockFamily(t, file) {
  const base = "https://api.github.com/repos/" + FAMILY_REPO;
  const path = base + "/contents/family-practice.json";
  const server = { file, revision: 1, attempts: 0, beforePut: null };
  t.mock.method(globalThis, "fetch", async (url, request) => {
    if (url === base) return Response.json({ id: 123, full_name: FAMILY_REPO, private: true, default_branch: "main" });
    if (url === path + "?ref=main") {
      if (!server.file) return Response.json({}, { status: 404 });
      return Response.json({
        type: "file", path: "family-practice.json", sha: String(server.revision), encoding: "base64",
        content: Buffer.from(JSON.stringify(server.file)).toString("base64")
      });
    }
    assert.equal(url, path);
    assert.equal(request.method, "PUT");
    server.attempts++;
    const hook = server.beforePut;
    server.beforePut = null;
    hook?.();
    const body = JSON.parse(request.body);
    if (server.file && body.sha !== String(server.revision)) return Response.json({}, { status: body.sha ? 409 : 422 });
    server.file = JSON.parse(Buffer.from(body.content, "base64").toString("utf8"));
    server.revision++;
    return Response.json({});
  });
  return server;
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
  const server = mockFamily(t, {
    version: 1,
    records: [{
      id: legacyPlan.id, updatedAt: "2025-01-02T12:00:00.000Z",
      deleted: false, practice: legacyPlan, milestones: { fitness: 1 }
    }]
  });

  // Only the transport is mocked. Both devices use the application's storage and merge code.
  await syncFamily(mockKey);
  assert.equal(server.file.version, 2);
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
  assert.equal(server.revision, 3, "unchanged records should not generate commits");

  server.file = { version: 5, records: [] };
  await assert.rejects(syncFamily(mockKey), /上書きを中止/);
  assert.equal(server.revision, 3);
  assert.deepEqual(getAwardLedger(), earned);

  server.file = { version: 2, records: [] };
  const video = "https://www.youtube.com/watch?v=AbCdEfG1234";
  savePractice({ ...legacyPlan, id: "new-plan", category: "handling", youtubeUrl: video });
  await syncFamily(mockKey);
  assert.equal(server.file.version, 3);
  assert.equal(server.file.records.find(record => record.id === "new-plan").practice.youtubeUrl, video);

  device.entries.clear();
  await syncFamily(mockKey);
  assert.equal(getPractices()[0].youtubeUrl, video);
  savePractice({ id: "new-plan", youtubeUrl: "" });
  await syncFamily(mockKey);
  const cleared = server.file.records.find(record => record.id === "new-plan");
  assert.ok(cleared.youtubeUpdatedAt);
  assert.ok(!Object.hasOwn(cleared.practice, "youtubeUrl"));
  deletePractice("new-plan");
  await syncFamily(mockKey);
  assert.equal(server.file.version, 3);
  assert.ok(server.file.records.every(record => record.practice === null));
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

test("template creates and deletes from two devices survive a concurrent commit and an in-flight edit", async t => {
  const deviceA = new DeviceStorage(), deviceB = new DeviceStorage();
  let current = deviceA;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => current });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
  const server = mockFamily(t, undefined);
  const base = { title: "フリースロー", category: "shooting", minutes: 15, time: "06:30" };
  const first = savePracticeTemplate({ ...base, youtubeUrl: "https://youtu.be/AbCdEfG1234?t=15" });
  await syncFamily(mockKey);
  assert.equal(server.file.version, 4);
  assert.deepEqual(server.file.templates, getTemplateSyncRecords());
  assert.deepEqual(server.file.records, [], "saving a template does not add a planned practice");
  assert.equal(server.file.templates[0].template.youtubeUrl, "https://www.youtube.com/watch?v=AbCdEfG1234&t=15s");

  current = deviceB;
  assert.equal((await syncFamily(mockKey)).changed, true);
  assert.equal(server.attempts, 1, "device B can pull the template without another commit");
  const fromB = savePracticeTemplate({ ...base, title: "Bのメニュー" });
  savePractice({ ...base, id: "plan-b", date: "2026-11-10" });
  const concurrentFile = { version: 4, records: getSyncRecords(), templates: getTemplateSyncRecords() };

  current = deviceA;
  deletePracticeTemplate(first.id);
  const fromA = savePracticeTemplate({ ...base, title: "Aのメニュー" });
  let duringUpload;
  server.beforePut = () => {
    // Device B commits after A reads the old SHA, so A's first write conflicts.
    server.file = concurrentFile;
    server.revision++;
    // While the retried upload succeeds, A saves a further offline edit.
    server.beforePut = () => { duringUpload = savePracticeTemplate({ ...base, title: "通信中の追加" }); };
  };
  const attemptsBefore = server.attempts;
  await syncFamily(mockKey);
  assert.equal(server.attempts - attemptsBefore, 3, "retry both the remote conflict and the local change");
  assert.deepEqual(server.file.templates, getTemplateSyncRecords());
  assert.deepEqual(server.file.records, getSyncRecords());
  assert.equal(server.file.records[0].id, "plan-b");
  const templates = server.file.templates;
  assert.deepEqual(templates.filter(record => !record.deleted).map(record => record.id).sort(),
    [fromA.id, fromB.id, duringUpload.id].sort());
  assert.equal(templates.find(record => record.id === first.id).template, null);

  current = deviceB;
  assert.equal((await syncFamily(mockKey)).changed, true);
  assert.deepEqual(getTemplateSyncRecords(), templates, "B's stale copy cannot revive A's deleted template");
  const stable = server.revision;
  assert.equal((await syncFamily(mockKey)).changed, false);
  assert.equal(server.revision, stable);
  for (const record of templates.filter(item => !item.deleted)) deletePracticeTemplate(record.id);
  await syncFamily(mockKey);
  assert.equal(server.file.version, 4);
  assert.ok(server.file.templates.every(record => record.deleted && record.template === null));
  current = deviceA;
  await syncFamily(mockKey);
  assert.deepEqual(getTemplateSyncRecords(), server.file.templates);
});

test("keep the cloud version guard and validate the entire incoming practice/template payload before applying it", async t => {
  const device = new DeviceStorage();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: device });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
  const base = { title: "練習", category: "dribble", time: "", minutes: 15 };
  savePractice({ ...base, id: "valid-practice", date: "2026-12-01" });
  savePracticeTemplate(base);
  const records = getSyncRecords(), templates = getTemplateSyncRecords();
  device.entries.clear();
  const server = mockFamily(t, null);
  for (const file of [
    { version: 4, records },
    { version: 4, records, templates: [...templates, { id: "bad" }] },
    { version: 4, records: [...records, { id: "bad" }], templates },
    { version: 3, records, templates },
    { version: 5, records, templates },
  ]) {
    server.file = file;
    await assert.rejects(syncFamily(mockKey));
    assert.deepEqual(getSyncRecords(), []);
    assert.deepEqual(getTemplateSyncRecords(), []);
    assert.equal(server.attempts, 0);
  }
  device.setItem("pracplanner.templates.v1.damaged", "{");
  server.file = { version: 4, records, templates };
  await assert.rejects(syncFamily(mockKey));
  assert.deepEqual(getSyncRecords(), [], "damaged local template storage blocks a partial import");
  assert.equal(server.attempts, 0);
  device.removeItem("pracplanner.templates.v1.damaged");
  server.file = { version: 4, records: [], templates: [] };
  savePractice({ ...base, id: "later-plan", date: "2026-12-02" });
  await syncFamily(mockKey);
  assert.equal(server.file.version, 4, "an empty but upgraded file must retain its guard");
  assert.deepEqual(server.file.templates, []);
});
