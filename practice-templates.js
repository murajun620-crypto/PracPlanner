import { ALL_CATEGORIES } from "./planner.js";
import { parseYouTubeUrl } from "./youtube.js";

const namespace = "pracplanner.templates.";
const prefix = namespace + "v1.";
const categories = new Set(ALL_CATEGORIES.map(category => category.id));
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;

function invalidData() {
  return new Error("練習テンプレートの同期データの形式を確認できませんでした。");
}

function storageError() {
  return new Error("練習テンプレートを保存できませんでした。ブラウザーの空き容量と保存設定を確認してください。");
}

function checkFields(object, required, optional = []) {
  if (!object || typeof object !== "object" || Array.isArray(object) ||
    !required.every(key => Object.hasOwn(object, key)) ||
    Object.keys(object).some(key => !required.includes(key) && !optional.includes(key))) {
    throw invalidData();
  }
}

function templateContent({ category, title, time, minutes, youtubeUrl }) {
  if (!categories.has(category)) throw new Error("練習種目を選択してください。");
  if (typeof title !== "string" || !title.trim()) throw new Error("練習メニュー名を入力してください。");
  if (typeof time !== "string" || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new Error("正しい開始時刻を入力してください。");
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error("練習時間は1〜1440分で入力してください。");
  }
  const template = { category, title: title.trim(), time, minutes };
  if (youtubeUrl !== undefined && !(typeof youtubeUrl === "string" && !youtubeUrl.trim())) {
    const video = parseYouTubeUrl(youtubeUrl);
    if (!video) throw new Error("YouTubeの動画URLを確認してください。");
    template.youtubeUrl = video.url;
  }
  return template;
}

function normalizeRecord(record) {
  checkFields(record, ["id", "updatedAt", "deleted", "template"]);
  const { id, updatedAt, deleted } = record;
  if (typeof id !== "string" || !idPattern.test(id) || typeof deleted !== "boolean" ||
      typeof updatedAt !== "string" || updatedAt.length !== 24) throw invalidData();
  const stamp = new Date(updatedAt);
  if (!Number.isFinite(stamp.getTime()) || stamp.toISOString() !== updatedAt) throw invalidData();
  let template = null;
  if (deleted) {
    if (record.template !== null) throw invalidData();
  } else {
    checkFields(record.template, ["category", "title", "time", "minutes"], ["youtubeUrl"]);
    template = templateContent(record.template);
  }
  return { id, updatedAt, deleted, template };
}

function newer(a, b) {
  if (!a) return b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if (a.deleted !== b.deleted) return a.deleted ? a : b;
  return JSON.stringify(a.template) >= JSON.stringify(b.template) ? a : b;
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function normalizeTemplateSyncRecords(records) {
  if (!Array.isArray(records)) throw invalidData();
  const unique = new Map();
  for (const item of records) {
    const record = normalizeRecord(item);
    unique.set(record.id, newer(unique.get(record.id), record));
  }
  return [...unique.values()].sort(byId);
}

function readRecords(strict) {
  const records = [];
  try {
    const storage = globalThis.localStorage;
    if (!storage) throw storageError();
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(namespace)) continue;
      if (!key.startsWith(prefix)) {
        if (strict) throw new Error("新しい形式の練習テンプレートがあります。アプリを更新してください。");
        continue;
      }
      try {
        const record = normalizeRecord(JSON.parse(storage.getItem(key)));
        if (key !== prefix + record.id) throw invalidData();
        records.push(record);
      } catch (error) {
        // Keep other templates selectable, but never upload a partial snapshot.
        if (strict) throw error;
      }
    }
  } catch (error) {
    if (strict) throw error;
  }
  return records;
}

export function getTemplateSyncRecords() {
  return readRecords(true).sort(byId);
}

export function getPracticeTemplates() {
  return readRecords(false).filter(record => !record.deleted)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.template.title.localeCompare(b.template.title, "ja") || a.id.localeCompare(b.id))
    .map(({ id, template }) => ({ id, ...template }));
}

function writeLocal(record) {
  try {
    globalThis.localStorage.setItem(prefix + record.id, JSON.stringify(record));
  } catch {
    throw storageError();
  }
  globalThis.window?.dispatchEvent(new Event("practicechange"));
}

export function savePracticeTemplate(practice) {
  if (!practice || typeof practice !== "object") throw invalidData();
  const template = templateContent({
    ...practice, time: practice.time ?? "",
    minutes: typeof practice.minutes === "string" ? Number(practice.minutes) : practice.minutes,
  });
  const content = JSON.stringify(template);
  const existing = getTemplateSyncRecords().find(record => !record.deleted && JSON.stringify(record.template) === content);
  if (existing) return { id: existing.id, ...existing.template };
  const id = globalThis.crypto.randomUUID();
  writeLocal({ id, updatedAt: new Date().toISOString(), deleted: false, template });
  return { id, ...template };
}

export function deletePracticeTemplate(id) {
  const record = getTemplateSyncRecords().find(item => item.id === id);
  if (!record || record.deleted) return false;
  const nextTime = Math.max(Date.now(), Date.parse(record.updatedAt) + 1);
  writeLocal({ id, updatedAt: new Date(nextTime).toISOString(), deleted: true, template: null });
  return true;
}

export function mergeTemplateSyncRecords(records) {
  const remote = normalizeTemplateSyncRecords(records);
  const local = new Map(getTemplateSyncRecords().map(record => [record.id, record]));
  const written = [];
  try {
    for (const record of remote) {
      const existing = local.get(record.id);
      if (newer(existing, record) === existing) continue;
      const key = prefix + record.id;
      const oldValue = globalThis.localStorage.getItem(key);
      globalThis.localStorage.setItem(key, JSON.stringify(record));
      written.push({ key, oldValue });
    }
  } catch {
    for (const { key, oldValue } of written.reverse()) {
      if (oldValue === null) globalThis.localStorage.removeItem(key);
      else globalThis.localStorage.setItem(key, oldValue);
    }
    throw storageError();
  }
  return Boolean(written.length);
}
