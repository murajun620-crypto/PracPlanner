import { SKILLS, SKILL_TIERS, isAwardKey, evaluateAchievements } from "./achievements.js";
import { parseYouTubeUrl } from "./youtube.js";

export const CATEGORIES = SKILLS.filter(skill => !skill.legacy);
export const ALL_CATEGORIES = SKILLS;
export const TIERS = SKILL_TIERS;
const categoryNames = new Map(SKILLS.map(skill => [skill.id, skill.name]));
export const categoryName = id => categoryNames.get(id) ?? "その他";

const PREFIX = "pracplanner.practice.v2.";
const OLD_PREFIX = "pracplanner.practice.v1.";
// Old rank-only records contain no acquisition date. A known date always
// wins when another device or a surviving practice history supplies one.
export const UNKNOWN_AWARD_DATE = "9999-12-31";
const LEGACY_TIMESTAMP = "1970-01-01T00:00:00.000Z";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function validId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function todayKey(date = new Date()) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function localDate(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new Error("正しい日付を入力してください。");
  }
  const date = new Date(key + "T12:00:00");
  if (date.getFullYear() < 1 || todayKey(date) !== key) {
    throw new Error("正しい日付を入力してください。");
  }
  return date;
}

export function periodRange(key = todayKey(), mode = "week") {
  const start = localDate(key);
  const end = localDate(key);
  if (mode === "month") {
    start.setDate(1);
    end.setMonth(end.getMonth() + 1, 0);
  } else if (mode === "week") {
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
  } else {
    throw new Error("集計期間を選択してください。");
  }
  return { start: todayKey(start), end: todayKey(end) };
}

function percentage(completed, total) {
  return total ? Math.round(100 * completed / total) : 0;
}

export function getStats(practices, start, end) {
  let total = 0;
  let completed = 0;
  let minutes = 0;
  let completedMinutes = 0;
  for (const practice of practices) {
    if ((start && practice.date < start) || (end && practice.date > end)) continue;
    total++;
    minutes += practice.minutes;
    if (practice.done) {
      completed++;
      completedMinutes += practice.minutes;
    }
  }
  return { total, completed, rate: percentage(completed, total), minutes, completedMinutes };
}

function readEntries(strict = false) {
  let storage;
  try {
    storage = globalThis.localStorage;
  } catch {
    if (strict) throw storageError();
    return [];
  }
  if (!storage) return [];
  const current = new Map();
  const legacy = [];
  let incomplete = false;
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    const old = key?.startsWith(OLD_PREFIX);
    if (!old && !key?.startsWith(PREFIX)) {
      if (strict && key?.startsWith("pracplanner.practice.v")) throw unsupportedRecord();
      continue;
    }
    try {
      const entry = JSON.parse(storage.getItem(key));
      const id = key.slice((old ? OLD_PREFIX : PREFIX).length);
      if (entry?.id !== undefined && entry.id !== id) throw invalidRecord();
      const record = normalizeRecord({ ...entry, id });
      if (old) legacy.push(record);
      else current.set(id, record);
    } catch (error) {
      // Show readable entries, but never sync a partial snapshot or overwrite
      // a record whose format this build cannot interpret.
      if (strict) throw error;
      incomplete = true;
    }
  }
  const merged = new Map(current);
  let migrate = false;
  for (const record of legacy) {
    const existing = current.get(record.id);
    const result = mergeRecord(existing, record);
    if (!existing || JSON.stringify(existing) !== JSON.stringify(result)) migrate = true;
    merged.set(record.id, result);
  }
  const entries = [...merged.values()];
  if (migrate && !incomplete) {
    // Mirror old records once into v2. A still-open v1 tab cannot erase the
    // new ledger. A later write by that tab is reconciled on the next read.
    const originals = serialized(current.values());
    attachAwards(entries, mergeAwards([evaluated([...current.values()]), evaluated(legacy), evaluated(entries)]));
    try {
      persistChanges(entries, originals);
    } catch (error) {
      if (strict) throw error;
    }
  }
  return entries;
}

function orderedMilestones(a, b = {}) {
  const merged = {};
  for (const { id } of ALL_CATEGORIES) {
    const highest = Math.max(a[id] ?? -1, b[id] ?? -1);
    if (highest >= 0) merged[id] = highest;
  }
  return merged;
}

function invalidRecord() {
  return new Error("同期データの形式を確認できませんでした。");
}

function validTimestamp(value) {
  if (typeof value !== "string" || value.length !== 24) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function canonicalVideo(value) {
  if (value === undefined || (typeof value === "string" && !value.trim())) return "";
  const parsed = typeof value === "string" && parseYouTubeUrl(value.trim());
  if (!parsed) throw new Error("YouTubeの動画URLを確認してください。");
  return parsed.url;
}

function unsupportedRecord() {
  return new Error("新しい形式の練習記録があります。アプリを再読み込みしてから同期してください。");
}

function checkFields(object, allowed) {
  if (!object || typeof object !== "object" || Array.isArray(object)) throw invalidRecord();
  if (Object.keys(object).some(key => !allowed.includes(key))) throw unsupportedRecord();
}

function mergeAwards(ledgers) {
  const merged = {};
  for (const ledger of ledgers) {
    for (const [key, date] of Object.entries(ledger)) {
      if (!Object.hasOwn(merged, key) || date < merged[key]) merged[key] = date;
    }
  }
  return Object.fromEntries(Object.keys(merged).sort().map(key => [key, merged[key]]));
}

function normalizeRecord(record) {
  checkFields(record, ["id", "updatedAt", "deleted", "practice", "milestones", "awards", "youtubeUpdatedAt"]);
  const { id, practice: p } = record;
  const legacy = !Object.hasOwn(record, "updatedAt") && !Object.hasOwn(record, "deleted") && !Object.hasOwn(record, "awards");
  const updatedAt = legacy ? LEGACY_TIMESTAMP : record.updatedAt;
  const deleted = legacy ? p === null : record.deleted;
  if (!validId(id) || typeof deleted !== "boolean" || !validTimestamp(updatedAt)) throw invalidRecord();
  let youtubeUpdatedAt = record.youtubeUpdatedAt;
  if (Object.hasOwn(record, "youtubeUpdatedAt") &&
      (deleted || !validTimestamp(youtubeUpdatedAt) || youtubeUpdatedAt > updatedAt)) throw invalidRecord();
  const milestones = Object.hasOwn(record, "milestones") ? record.milestones : {};
  if (!milestones || typeof milestones !== "object" || Array.isArray(milestones)) throw invalidRecord();
  const legacyAwards = {};
  for (const [category, rank] of Object.entries(milestones)) {
    if (!categoryNames.has(category) || !Number.isInteger(rank) || rank < -1 || rank >= TIERS.length) {
      throw invalidRecord();
    }
    for (const tier of TIERS.slice(0, rank + 1)) legacyAwards[category + "." + tier.id] = UNKNOWN_AWARD_DATE;
  }
  const persisted = Object.hasOwn(record, "awards") ? record.awards : {};
  if (!persisted || typeof persisted !== "object" || Array.isArray(persisted)) throw invalidRecord();
  for (const [key, date] of Object.entries(persisted)) {
    if (!isAwardKey(key)) throw unsupportedRecord();
    localDate(date);
    if (key.includes("@") && date.slice(0, 7) !== key.split("@")[1]) throw invalidRecord();
  }
  let practice = null;
  if (deleted) {
    if (p !== null) throw invalidRecord();
  } else {
    checkFields(p, ["id", "date", "time", "title", "category", "minutes", "done", "youtubeUrl"]);
    if (p.id !== id || typeof p.title !== "string" || !p.title.trim() ||
        !categoryNames.has(p.category) ||
        typeof p.time !== "string" || (p.time && !TIME_PATTERN.test(p.time)) ||
        !Number.isInteger(p.minutes) || p.minutes < 1 || p.minutes > 1440 || typeof p.done !== "boolean") {
      throw invalidRecord();
    }
    localDate(p.date);
    practice = { id: p.id, date: p.date, time: p.time, title: p.title.trim(), category: p.category, minutes: p.minutes, done: p.done };
    if (Object.hasOwn(p, "youtubeUrl")) {
      const url = canonicalVideo(p.youtubeUrl);
      if (url) practice.youtubeUrl = url;
      youtubeUpdatedAt ??= updatedAt;
    }
  }
  const normalized = { id, updatedAt, deleted, practice, milestones: orderedMilestones(milestones), awards: mergeAwards([legacyAwards, persisted]) };
  if (youtubeUpdatedAt) normalized.youtubeUpdatedAt = youtubeUpdatedAt;
  return normalized;
}

export function getSyncRecords() {
  return readEntries(true).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function practiceContent(practice) {
  if (!practice) return null;
  const { youtubeUrl, ...content } = practice;
  return content;
}

function latestVideo(a, b) {
  const aTime = a.youtubeUpdatedAt || "", bTime = b.youtubeUpdatedAt || "";
  if (aTime !== bTime) return aTime > bTime ? a : b;
  // If the same instant contains both a removal and an addition, keep the removal.
  if (!a.practice.youtubeUrl) return a;
  if (!b.practice.youtubeUrl) return b;
  return a.practice.youtubeUrl > b.practice.youtubeUrl ? a : b;
}

function mergeRecord(a, b) {
  if (!a) return b;
  let winner;
  // A deleted plan can never be edited back into existence by an offline tab.
  // Starting the same exercise again creates a fresh ID.
  if (a.deleted !== b.deleted) winner = a.deleted ? a : b;
  else if (a.updatedAt !== b.updatedAt) winner = a.updatedAt > b.updatedAt ? a : b;
  else winner = JSON.stringify(practiceContent(a.practice)) > JSON.stringify(practiceContent(b.practice)) ? a : b;
  const merged = { ...winner, milestones: orderedMilestones(a.milestones, b.milestones), awards: mergeAwards([a.awards, b.awards]) };
  if (!merged.deleted && (a.youtubeUpdatedAt || b.youtubeUpdatedAt)) {
    // Older devices know nothing about video links. Their newer edits to the
    // rest of the practice must not undo an addition or an explicit removal.
    const video = latestVideo(a, b);
    merged.practice = practiceContent(winner.practice);
    if (video.practice.youtubeUrl) merged.practice.youtubeUrl = video.practice.youtubeUrl;
    merged.youtubeUpdatedAt = video.youtubeUpdatedAt;
  }
  return merged;
}

function storedAwards(entries) {
  return mergeAwards(entries.map(entry => entry.awards));
}

function evaluated(entries) {
  return evaluateAchievements(entries.flatMap(entry => entry.practice ? [entry.practice] : []), todayKey());
}

function attachAwards(entries, earned, anchorId) {
  if (!entries.length) return;
  const saved = storedAwards(entries);
  const additions = Object.fromEntries(Object.entries(earned).filter(([key, date]) => !Object.hasOwn(saved, key) || date < saved[key]));
  if (!Object.keys(additions).length) return;
  // Local edits are atomic with the awards they cause. After merging devices
  // the lowest ID provides a deterministic home for newly qualified awards.
  const anchor = anchorId ? entries.find(entry => entry.id === anchorId) : entries.reduce((a, b) => a.id < b.id ? a : b);
  anchor.awards = mergeAwards([anchor.awards, additions]);
}

function serialized(entries) {
  return new Map(Array.from(entries, entry => [entry.id, JSON.stringify(entry)]));
}

function persistChanges(entries, originals) {
  const previous = [];
  try {
    for (const entry of entries) {
      const value = JSON.stringify(entry);
      if (value === originals.get(entry.id)) continue;
      const key = PREFIX + entry.id;
      const oldValue = globalThis.localStorage.getItem(key);
      globalThis.localStorage.setItem(key, value);
      previous.push({ key, oldValue });
    }
  } catch {
    for (const { key, oldValue } of previous.reverse()) {
      if (oldValue === null) globalThis.localStorage.removeItem(key);
      else globalThis.localStorage.setItem(key, oldValue);
    }
    throw storageError();
  }
  return previous.length > 0;
}

export function mergeSyncRecords(records) {
  if (!Array.isArray(records)) throw invalidRecord();
  const remote = new Map();
  for (const record of records.map(normalizeRecord)) {
    remote.set(record.id, mergeRecord(remote.get(record.id), record));
  }
  const local = getSyncRecords();
  const originals = serialized(local);
  const merged = new Map(local.map(record => [record.id, record]));
  for (const record of remote.values()) merged.set(record.id, mergeRecord(merged.get(record.id), record));
  const entries = [...merged.values()];
  // Independently preserve each prior history before applying edits/deletions,
  // then qualify any achievements reached only by the combined histories.
  attachAwards(entries, mergeAwards([evaluated(local), evaluated([...remote.values()]), evaluated(entries)]));
  return persistChanges(entries, originals);
}

export function getPractices() {
  const practices = readEntries().flatMap(entry => entry.practice ? [entry.practice] : []);
  return practices.sort((a, b) =>
    a.date.localeCompare(b.date) ||
    (a.time || "24:00").localeCompare(b.time || "24:00") ||
    a.id.localeCompare(b.id)
  );
}

export function getAwardLedger(practices = getPractices(), asOf = todayKey()) {
  return mergeAwards([storedAwards(readEntries()), evaluateAchievements(practices, asOf)]);
}

function storageError() {
  return new Error("練習記録を保存できませんでした。ブラウザの空き容量と保存設定を確認してください。");
}

function writeChange(id, practice, entries) {
  const previous = entries.find(entry => entry.id === id);
  const nextTime = Math.max(Date.now(), Date.parse(previous?.updatedAt ?? LEGACY_TIMESTAMP) + 1);
  const record = {
    id, updatedAt: new Date(nextTime).toISOString(), deleted: !practice, practice,
    milestones: previous?.milestones ?? {}, awards: previous?.awards ?? {},
  };
  if (practice) {
    const linkChanged = practice.youtubeUrl !== previous?.practice?.youtubeUrl;
    const linkStamp = linkChanged ? record.updatedAt : previous?.youtubeUpdatedAt;
    if (linkStamp) record.youtubeUpdatedAt = linkStamp;
  }
  const after = entries.filter(entry => entry.id !== id).concat(record);
  attachAwards(after, mergeAwards([evaluated(entries), evaluated(after)]), id);
  try {
    globalThis.localStorage.setItem(PREFIX + id, JSON.stringify(record));
  } catch {
    throw storageError();
  }
  globalThis.window?.dispatchEvent(new Event("practicechange"));
  return practice;
}

export function savePractice(input, { allowArchivedCategory = false } = {}) {
  const entries = readEntries(true);
  const previous = entries.find(entry => entry.id === input.id);
  if (previous?.deleted) throw new Error("この練習はすでに削除されています。");
  const data = { ...previous?.practice, ...input };
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title) throw new Error("練習メニュー名を入力してください。");
  if (!categoryNames.has(data.category) || (!allowArchivedCategory &&
    data.category !== previous?.practice?.category && !CATEGORIES.some(category => category.id === data.category))) {
    throw new Error("カテゴリーを選択してください。");
  }
  localDate(data.date);
  const time = data.time ?? "";
  if (time !== "" && (typeof time !== "string" || !TIME_PATTERN.test(time))) {
    throw new Error("正しい開始時刻を入力してください。");
  }
  const minutes = Number(data.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error("練習時間は1〜1440分で入力してください。");
  }
  const id = data.id || globalThis.crypto?.randomUUID?.() ||
    Date.now().toString(36) + Math.random().toString(36).slice(2);
  if (!validId(id)) throw new Error("練習を特定できませんでした。");
  const practice = { id, date: data.date, time, title, category: data.category, minutes, done: data.done === true };
  const url = canonicalVideo(input.youtubeUrl === undefined ? previous?.practice?.youtubeUrl : input.youtubeUrl);
  if (url) practice.youtubeUrl = url;
  return writeChange(id, practice, entries);
}

export function togglePractice(id) {
  const entries = readEntries(true);
  const practice = entries.find(entry => entry.id === id)?.practice;
  if (!practice) throw new Error("この練習はすでに削除されています。");
  return writeChange(id, { ...practice, done: !practice.done }, entries);
}

export function deletePractice(id) {
  const entries = readEntries(true);
  if (entries.some(entry => entry.id === id && entry.practice)) writeChange(id, null, entries);
}
