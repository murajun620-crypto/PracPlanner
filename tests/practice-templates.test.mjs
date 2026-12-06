import assert from "node:assert/strict";
import test from "node:test";
import {
  deletePracticeTemplate, getPracticeTemplates, getTemplateSyncRecords, mergeTemplateSyncRecords,
  normalizeTemplateSyncRecords, savePracticeTemplate,
} from "../practice-templates.js";
import { getAwardLedger, getPractices, getSyncRecords } from "../planner.js";

const source = {
  id: "source-practice", date: "2025-01-02", done: true, category: "handling",
  title: " ボール練習 ", time: "00:00", minutes: 15, youtubeUrl: "https://youtu.be/AbCdEfG1234?t=65",
};
const content = {
  category: "handling", title: "ボール練習", time: "00:00", minutes: 15,
  youtubeUrl: "https://www.youtube.com/watch?v=AbCdEfG1234&t=65s",
};
const record = { id: "shared", updatedAt: "2026-01-01T00:00:00.000Z", deleted: false, template: content };

function device(t) {
  const data = new Map();
  const storage = {
    get length() { return data.size; },
    key(index) { return [...data.keys()][index] ?? null; },
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  const window = new EventTarget();
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "localStorage");
    Reflect.deleteProperty(globalThis, "window");
  });
  return { data, storage, window };
}

test("save only reusable practice fields, reuse duplicates and retain archived categories", t => {
  const { window } = device(t);
  let changes = 0;
  window.addEventListener("practicechange", () => changes++);
  const first = savePracticeTemplate(source);
  assert.match(first.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.deepEqual(first, { id: first.id, ...content });
  const snapshot = getTemplateSyncRecords();
  assert.deepEqual(snapshot[0].template, content);
  assert.ok(!JSON.stringify(snapshot).includes(source.id));
  assert.deepEqual(savePracticeTemplate({ ...content, id: "another", done: false, date: "2027-01-04", minutes: "15" }), first);
  assert.deepEqual(getTemplateSyncRecords(), snapshot);
  assert.equal(changes, 1);
  for (const category of ["fitness", "finishing", "defense", "other"]) {
    const archived = savePracticeTemplate({ ...source, time: undefined, youtubeUrl: "  ", category });
    assert.equal(archived.category, category);
    assert.equal(archived.time, "");
    assert.ok(!Object.hasOwn(archived, "youtubeUrl"));
  }
  assert.equal(getPracticeTemplates().length, 5);
  assert.deepEqual(getPractices(), []);
  assert.deepEqual(getSyncRecords(), []);
  assert.deepEqual(getAwardLedger(), {});
  assert.equal(deletePracticeTemplate(first.id), true);
  assert.equal(deletePracticeTemplate(first.id), false);
  assert.equal(changes, 6);
  const replacement = savePracticeTemplate(source);
  assert.notEqual(replacement.id, first.id);
  assert.equal(getPracticeTemplates().length, 5);
});

test("snapshot normalization and merge converge; a repeated or stale save never resurrects a deletion", t => {
  const { data, window } = device(t);
  let changes = 0;
  window.addEventListener("practicechange", () => changes++);
  const earlier = { ...record, template: { ...content, title: "以前" }, updatedAt: "2025-01-01T00:00:00.000Z" };
  const competing = { ...record, template: { ...content, title: "同時に変更" } };
  const another = { ...record, id: "another" };
  assert.ok(mergeTemplateSyncRecords([record, another]));
  assert.equal(getPracticeTemplates().length, 2, "separately created identical templates retain their own IDs");
  const canonical = normalizeTemplateSyncRecords([record, competing, earlier, another]);
  assert.deepEqual(canonical.map(entry => entry.id), ["another", "shared"]);
  for (const order of [[record, competing, earlier], [earlier, competing, record], [competing, earlier, record]]) {
    data.clear();
    for (const entry of [...order, another]) mergeTemplateSyncRecords([entry]);
    assert.deepEqual(getTemplateSyncRecords(), canonical);
    assert.equal(mergeTemplateSyncRecords(canonical), false);
  }
  const tombstone = { ...record, deleted: true, template: null };
  assert.ok(mergeTemplateSyncRecords([tombstone]));
  assert.equal(mergeTemplateSyncRecords([record, earlier]), false);
  assert.deepEqual(getTemplateSyncRecords().find(entry => entry.id === record.id), tombstone);
  assert.equal(changes, 0, "downloading does not queue another upload");

  // A device whose clock is behind can still delete a newer remote template.
  const future = { ...record, id: "ahead", updatedAt: "2099-12-31T23:59:59.001Z" };
  mergeTemplateSyncRecords([future]);
  deletePracticeTemplate(future.id);
  assert.equal(getTemplateSyncRecords().find(entry => entry.id === future.id).updatedAt, "2099-12-31T23:59:59.002Z");
  assert.equal(mergeTemplateSyncRecords([future]), false);
});

test("invalid local input or remote snapshots cannot overwrite templates; partial writes roll back", t => {
  const { data, storage } = device(t);
  const original = savePracticeTemplate(source);
  const before = new Map(data);
  assert.throws(() => savePracticeTemplate(null));
  for (const input of [
    { title: " " }, { time: "24:00" }, { category: "__unknown__" }, { minutes: 0 },
    { minutes: 1441 }, { youtubeUrl: "https://example.test/watch?v=AbCdEfG1234" },
  ]) assert.throws(() => savePracticeTemplate({ ...source, ...input }));
  for (const invalid of [
    { ...record, id: "bad/id" }, { ...record, updatedAt: "today" }, { ...record, deleted: true },
    { ...record, extra: "future field" }, { ...record, template: { ...content, done: true } },
    { ...record, template: { ...content, minutes: "15" } }, { ...record, template: { ...content, youtubeUrl: 123 } },
  ]) assert.throws(() => mergeTemplateSyncRecords([record, invalid]));
  assert.deepEqual(data, before);
  assert.deepEqual(getPracticeTemplates(), [original]);

  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (key.endsWith(".zz")) throw new Error("quota exceeded");
    write(key, value);
  };
  assert.throws(() => mergeTemplateSyncRecords([record, { ...record, id: "zz" }]), /保存できません/);
  assert.deepEqual(data, before);
  data.set("pracplanner.templates.v2.future", "{}");
  assert.throws(() => getTemplateSyncRecords(), /新しい形式/);
  assert.deepEqual(getPracticeTemplates(), [original]);
});
