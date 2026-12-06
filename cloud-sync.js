import { getSyncRecords, mergeSyncRecords } from "./planner.js";
import { getTemplateSyncRecords, mergeTemplateSyncRecords, normalizeTemplateSyncRecords } from "./practice-templates.js";

export const FAMILY_REPO = "murajun620-crypto/PracPlanner-family";
const repositoryUrl = "https://api.github.com/repos/" + FAMILY_REPO;
const fileUrl = repositoryUrl + "/contents/family-practice.json";
const baseVersion = 2;
const videoVersion = 3;
const templateVersion = 4;
const maxAttempts = 4;
let activeSync;

function request(token, url, signal, options = {}) {
  const { accept = "application/vnd.github+json", body } = options;
  const headers = {
    Accept: accept,
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (body) headers["Content-Type"] = "application/json";
  return fetch(url, {
    method: body ? "PUT" : "GET",
    headers, body: body && JSON.stringify(body), signal,
    cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
  }).catch(error => {
    if (signal?.aborted) throw error;
    throw new Error("GitHubに接続できませんでした。通信が戻ったら再度同期してください。");
  });
}

function checkResponse(response) {
  if (response.ok) return;
  if (response.status === 401) throw new Error("共有キーの有効期限または入力内容を確認してください。");
  if (response.status === 429 || response.headers.get("X-RateLimit-Remaining") === "0") {
    throw new Error("GitHubの利用上限に達しました。しばらくしてから同期してください。");
  }
  if (response.status === 403 || response.status === 404) {
    throw new Error("共有先にアクセスできません。家族用リポジトリの選択とContentsの読み書き権限を確認してください。");
  }
  throw new Error(`GitHubで同期できませんでした（HTTP ${response.status}）。時間をおいて再度同期してください。`);
}

async function verifyRepository(token, signal) {
  const response = await request(token, repositoryUrl, signal);
  checkResponse(response);
  const repo = await response.json();
  if (repo.full_name !== FAMILY_REPO || repo.private !== true || !repo.id || !repo.default_branch) {
    throw new Error("家族用リポジトリの非公開設定を確認できないため、同期を停止しました。");
  }
  return repo;
}

function encodeFile(text) {
  const bytes = new TextEncoder().encode(text);
  const chunks = [];
  for (let index = 0; index < bytes.length; index += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)));
  }
  return btoa(chunks.join(""));
}

function decodeFile(content) {
  const bytes = Uint8Array.from(atob(content), character => character.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function readRemote(token, branch, signal) {
  const url = fileUrl + "?ref=" + encodeURIComponent(branch);
  const response = await request(token, url, signal);
  if (response.status === 404) return { sha: null, snapshot: { version: 0, records: [] } };
  checkResponse(response);
  const file = await response.json();
  if (file.type !== "file" || file.path !== "family-practice.json" || !file.sha) {
    throw new Error("家族用の同期ファイルを確認できませんでした。");
  }
  // The Contents API omits inline Base64 data for files larger than 1 MiB.
  let raw;
  if (file.encoding === "none") {
    const rawResponse = await request(token, url, signal, { accept: "application/vnd.github.raw+json" });
    checkResponse(rawResponse);
    raw = await rawResponse.text();
  }
  try {
    if (file.encoding === "base64" && typeof file.content === "string") raw = decodeFile(file.content);
    const data = JSON.parse(raw);
    const validTemplates = data?.version === templateVersion ? Array.isArray(data.templates) : !Object.hasOwn(data ?? {}, "templates");
    if ([1, baseVersion, videoVersion, templateVersion].includes(data?.version) && Array.isArray(data.records) && validTemplates) {
      const snapshot = { version: data.version, records: data.records };
      if (data.version === templateVersion) {
        // Check every incoming template before applying even the first practice.
        snapshot.templates = normalizeTemplateSyncRecords(data.templates);
      }
      return { sha: file.sha, snapshot };
    }
  } catch {
    // Format errors must never be interpreted as a new, empty file.
  }
  throw new Error("同期ファイルの形式を確認できません。クラウドへの上書きを中止しました。");
}

function localSnapshot(previousVersion, templates = getTemplateSyncRecords()) {
  const records = getSyncRecords();
  // A tombstone is history too. Older clients must never rewrite a newer schema.
  if (templates.length || previousVersion === templateVersion) {
    return { version: templateVersion, records, templates };
  }
  const version = previousVersion === videoVersion || records.some(record => record.youtubeUpdatedAt)
    ? videoVersion : baseVersion;
  return { version, records };
}

async function runSync(token, signal) {
  let changed = false;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const repo = await verifyRepository(token, signal);
    const { sha, snapshot } = await readRemote(token, repo.default_branch, signal);
    let templates = getTemplateSyncRecords();
    if (mergeSyncRecords(snapshot.records)) changed = true;
    if (snapshot.templates && mergeTemplateSyncRecords(snapshot.templates)) {
      changed = true;
      templates = getTemplateSyncRecords();
    }
    const content = JSON.stringify(localSnapshot(snapshot.version, templates));
    if (sha && JSON.stringify(snapshot) === content) return changed;

    const destination = await verifyRepository(token, signal);
    if (destination.id !== repo.id || destination.default_branch !== repo.default_branch) {
      throw new Error("同期中に共有先が変更されました。設定を確認してから再度同期してください。");
    }
    const body = {
      message: "Sync family practice records",
      content: encodeFile(content),
      branch: repo.default_branch,
    };
    if (sha) body.sha = sha;
    const response = await request(token, fileUrl, signal, { body });
    if (response.status === 409 || (!sha && response.status === 422)) continue;
    checkResponse(response);
    // Capture edits made on this device while the upload was in flight.
    if (JSON.stringify(localSnapshot(snapshot.version)) === content) return changed;
  }
  throw new Error("ほかの更新と重なりました。端末の記録は保存されています。もう一度同期してください。");
}

export function syncFamily(value, { signal } = {}) {
  const token = String(value || "").trim();
  if (!/^github_pat_[a-zA-Z0-9_]+$/.test(token)) {
    return Promise.reject(new Error("家族用リポジトリ専用のFine-grained personal access tokenを入力してください。"));
  }
  if (activeSync && activeSync.token === token && activeSync.signal === signal) {
    return activeSync.promise;
  }
  const job = { token, signal };
  job.promise = runSync(token, signal)
    .then(changed => ({ changed, syncedAt: new Date().toISOString() }))
    .finally(() => { if (activeSync === job) activeSync = undefined; });
  activeSync = job;
  return job.promise;
}
