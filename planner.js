export const CATEGORIES = [
  { id: "handling", name: "ハンドリング", badgeName: "ハンドリングマスター" },
  { id: "shooting", name: "シュート", badgeName: "シュートマスター" },
  { id: "finishing", name: "フィニッシュ", badgeName: "フィニッシュマスター" },
  { id: "defense", name: "ディフェンス", badgeName: "ディフェンスマスター" },
  { id: "fitness", name: "フィジカル", badgeName: "フィジカルマスター" },
  { id: "other", name: "その他", badgeName: "チャレンジマスター" },
];

export const TIERS = [
  { id: "bronze", name: "ブロンズ", count: 1, rate: 0 },
  { id: "silver", name: "シルバー", count: 5, rate: 60 },
  { id: "gold", name: "ゴールド", count: 15, rate: 75 },
  { id: "platinum", name: "プラチナ", count: 30, rate: 90 },
];

const PREFIX = "pracplanner.practice.v1.";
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

// Each practice has its own storage key, so a save in another tab cannot
// overwrite unrelated plans. Earned ranks travel with the record that awarded them.
function readEntries() {
  let storage;
  try {
    storage = globalThis.localStorage;
  } catch {
    return [];
  }
  if (!storage) return [];
  const entries = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      const entry = JSON.parse(storage.getItem(key));
      entries.push(normalizeRecord({
        ...entry,
        id: key.slice(PREFIX.length),
        updatedAt: entry.updatedAt ?? LEGACY_TIMESTAMP,
        deleted: entry.deleted ?? (entry.practice === null),
        milestones: entry.milestones ?? {},
      }));
    } catch {
      // A damaged record should not hide other practices.
    }
  }
  return entries;
}

function orderedMilestones(a, b = {}) {
  const merged = {};
  for (const { id } of CATEGORIES) {
    const highest = Math.max(a[id] ?? -1, b[id] ?? -1);
    if (highest >= 0) merged[id] = highest;
  }
  return merged;
}

function invalidRecord() {
  return new Error("同期データの形式を確認できませんでした。");
}

function normalizeRecord(record) {
  if (!record || !validId(record.id) || typeof record.deleted !== "boolean" ||
      typeof record.updatedAt !== "string" || record.updatedAt.length !== 24) throw invalidRecord();
  const timestamp = new Date(record.updatedAt);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== record.updatedAt) throw invalidRecord();
  const milestones = record.milestones;
  if (!milestones || typeof milestones !== "object" || Array.isArray(milestones)) throw invalidRecord();
  for (const [category, rank] of Object.entries(milestones)) {
    if (!CATEGORIES.some(item => item.id === category) || !Number.isInteger(rank) || rank < -1 || rank >= TIERS.length) {
      throw invalidRecord();
    }
  }
  const p = record.practice;
  let practice = null;
  if (record.deleted) {
    if (p !== null) throw invalidRecord();
  } else {
    if (!p || p.id !== record.id || typeof p.title !== "string" || !p.title.trim() ||
        !CATEGORIES.some(item => item.id === p.category) ||
        typeof p.time !== "string" || (p.time && !TIME_PATTERN.test(p.time)) ||
        !Number.isInteger(p.minutes) || p.minutes < 1 || p.minutes > 1440 || typeof p.done !== "boolean") {
      throw invalidRecord();
    }
    localDate(p.date);
    practice = { id: p.id, date: p.date, time: p.time, title: p.title.trim(), category: p.category, minutes: p.minutes, done: p.done };
  }
  return { id: record.id, updatedAt: record.updatedAt, deleted: record.deleted, practice, milestones: orderedMilestones(milestones) };
}

export function getSyncRecords() {
  return readEntries().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function mergeRecord(a, b) {
  if (!a) return b;
  let winner;
  // A deleted plan can never be edited back into existence by an offline tab.
  // Starting the same exercise again creates a fresh ID.
  if (a.deleted !== b.deleted) winner = a.deleted ? a : b;
  else if (a.updatedAt !== b.updatedAt) winner = a.updatedAt > b.updatedAt ? a : b;
  else winner = JSON.stringify(a.practice) > JSON.stringify(b.practice) ? a : b;
  return { ...winner, milestones: orderedMilestones(a.milestones, b.milestones) };
}

export function mergeSyncRecords(records) {
  if (!Array.isArray(records)) throw invalidRecord();
  const local = getSyncRecords();
  const originals = new Map(local.map(record => [record.id, JSON.stringify(record)]));
  const merged = new Map(local.map(record => [record.id, record]));
  // Validate the entire incoming snapshot before writing its first record.
  for (const record of records.map(normalizeRecord)) {
    merged.set(record.id, mergeRecord(merged.get(record.id), record));
  }
  const entries = [...merged.values()];
  const ranks = storedRanks(entries);
  const practices = entries.flatMap(entry => entry.practice ? [entry.practice] : []);
  // Two partial histories can qualify together for a rank that neither copy held.
  for (const badge of badgeProgress(practices, ranks, todayKey())) {
    const rank = badge.earned.length - 1;
    if (rank <= (ranks[badge.category] ?? -1)) continue;
    const eligible = entries.filter(entry => entry.practice?.done && entry.practice.category === badge.category);
    const anchor = eligible.reduce((a, b) => a.id < b.id ? a : b);
    anchor.milestones = orderedMilestones(anchor.milestones, { [badge.category]: rank });
  }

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

export function getPractices() {
  const practices = readEntries().flatMap(entry => entry.practice ? [entry.practice] : []);
  return practices.sort((a, b) =>
    a.date.localeCompare(b.date) ||
    (a.time || "24:00").localeCompare(b.time || "24:00") ||
    a.id.localeCompare(b.id)
  );
}

function storedRanks(entries) {
  const ranks = {};
  for (const entry of entries) {
    for (const [category, rank] of Object.entries(entry.milestones || {})) {
      ranks[category] = Math.max(ranks[category] ?? -1, rank);
    }
  }
  return ranks;
}

function badgeProgress(practices, ranks, asOf) {
  return CATEGORIES.map(({ id: category, badgeName: name }) => {
    // Tomorrow's uncompleted plans have no bearing on a badge earned today.
    const eligible = practices.filter(p => p.category === category && (p.date <= asOf || p.done));
    const { completed: count, total, rate } = getStats(eligible);
    const qualified = TIERS.filter(tier => count >= tier.count && 100 * count >= tier.rate * total);
    const rank = Math.max(ranks[category] ?? -1, qualified.length - 1);
    return {
      category, name, count, total, rate,
      level: TIERS[rank] ?? null,
      nextLevel: TIERS[rank + 1] ?? null,
      earned: TIERS.slice(0, rank + 1),
    };
  });
}

export function getBadges(practices = getPractices(), asOf = todayKey()) {
  return badgeProgress(practices, storedRanks(readEntries()), asOf);
}

function storageError() {
  return new Error("練習記録を保存できませんでした。ブラウザの空き容量と保存設定を確認してください。");
}

function writeChange(id, practice, entries) {
  const previous = entries.find(entry => entry.id === id);
  const milestones = { ...previous?.milestones };
  const practices = entries.flatMap(entry => entry.id !== id && entry.practice ? [entry.practice] : []);
  if (practice) practices.push(practice);

  const ranks = storedRanks(entries);
  for (const badge of badgeProgress(practices, ranks, todayKey())) {
    const rank = badge.earned.length - 1;
    if (rank > (ranks[badge.category] ?? -1)) milestones[badge.category] = rank;
  }

  const nextTime = Math.max(Date.now(), Date.parse(previous?.updatedAt ?? LEGACY_TIMESTAMP) + 1);
  const record = { id, updatedAt: new Date(nextTime).toISOString(), deleted: !practice, practice, milestones: orderedMilestones(milestones) };
  try {
    globalThis.localStorage.setItem(PREFIX + id, JSON.stringify(record));
  } catch {
    throw storageError();
  }
  globalThis.window?.dispatchEvent(new Event("practicechange"));
  return practice;
}

export function savePractice(input) {
  const entries = readEntries();
  const previous = entries.find(entry => entry.id === input.id);
  if (previous?.deleted) throw new Error("この練習はすでに削除されています。");
  const data = { ...previous?.practice, ...input };
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title) throw new Error("練習メニュー名を入力してください。");
  if (!CATEGORIES.some(category => category.id === data.category)) {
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
  return writeChange(id, practice, entries);
}

export function togglePractice(id) {
  const entries = readEntries();
  const practice = entries.find(entry => entry.id === id)?.practice;
  if (!practice) throw new Error("この練習はすでに削除されています。");
  return writeChange(id, { ...practice, done: !practice.done }, entries);
}

export function deletePractice(id) {
  const entries = readEntries();
  if (entries.some(entry => entry.id === id && entry.practice)) writeChange(id, null, entries);
}
