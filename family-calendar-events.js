import { addCalendarEvents, calendarDayBounds, calendarReadFailure, combineCalendarResults } from "./google-events.js";

const calendars = [
  { id: "family-school", name: "部活", sourceIndex: 0 },
  { id: "family-club", name: "クラブチーム", sourceIndex: 1 },
];
const service = { id: "family", name: "", sourceIndex: null };
const invalidResponse = "家族カレンダーから予定の一覧を取得できませんでした。時間をおいて更新してください。";
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// Only the deployed Worker's origin is permitted. No paths, credentials, ports or preview hosts.
export function normalizeFamilyCalendarOrigin(value) {
  if (typeof value !== "string") return "";
  const match = /^https:\/\/([a-z0-9-]+)\.([a-z0-9-]+)\.workers\.dev\/?$/.exec(value.trim().toLowerCase());
  if (!match || !dnsLabel.test(match[1]) || !dnsLabel.test(match[2])) return "";
  return "https://" + match[1] + "." + match[2] + ".workers.dev";
}

export function isFamilyReadKey(value) {
  // The last base64url character encodes four data bits and two zero padding bits.
  return typeof value === "string" && value.length === 43 && /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value);
}

function serviceFailure(status) {
  if (status === 401) return calendarReadFailure(service, status, "読み取りキーが一致しません。連携設定に現在のキーを入力してください。");
  if (status === 403) return calendarReadFailure(service, status, "家族カレンダーへの接続が許可されていません。連携サーバーでこのアプリの公開元が許可されているか確認してください。");
  if (status === 503) return calendarReadFailure(service, status, "家族カレンダーを利用できません。連携サーバーのカレンダー設定を確認して、もう一度更新してください。");
  if (status === 429) return calendarReadFailure(service, status);
  return calendarReadFailure(service, status, "家族カレンダーに接続できませんでした。通信状況と連携サーバーの設定を確認してください。");
}

function sourceResult(source, calendar, range) {
  if (Number.isInteger(source.status) && source.status >= 400 && source.status <= 599) {
    if ([401, 403, 404].includes(source.status)) {
      return calendarReadFailure(calendar, source.status, "予定を読み取れませんでした。連携サーバーのカレンダーIDとGoogleカレンダーの共有設定を確認してください。");
    }
    if (source.status === 429 || source.status >= 500) return calendarReadFailure(calendar, source.status);
    return calendarReadFailure(calendar, source.status, invalidResponse);
  }
  if (source.status !== undefined || !Array.isArray(source.items)) return calendarReadFailure(calendar, 0, invalidResponse);
  const events = new Map();
  addCalendarEvents(events, source.items, calendar, range);
  return { events: [...events.values()], errors: [] };
}

function readSources(payload, range) {
  if (!Array.isArray(payload?.sources) || !payload.sources.length || payload.sources.length > calendars.length) {
    return calendarReadFailure(service, 0, invalidResponse);
  }
  const sources = new Map();
  for (const source of payload.sources) {
    const index = source?.sourceIndex;
    if ((index !== 0 && index !== 1) || sources.has(index)) return calendarReadFailure(service, 0, invalidResponse);
    sources.set(index, source);
  }
  // A slot without a configured Google calendar is omitted by the Worker.
  return combineCalendarResults(calendars.filter(calendar => sources.has(calendar.sourceIndex))
    .map(calendar => sourceResult(sources.get(calendar.sourceIndex), calendar, range)));
}

export async function readFamilyCalendarEvents({ origin, readKey, start, end, signal }) {
  signal?.throwIfAborted();
  const worker = normalizeFamilyCalendarOrigin(origin);
  if (!worker) return calendarReadFailure(service, 0, "家族カレンダーの連携サーバーURLを確認してください。");
  if (!isFamilyReadKey(readKey)) return calendarReadFailure(service, 0, "連携設定に家族カレンダーの読み取りキーを入力してください。");
  const { first, after } = calendarDayBounds(start, end);
  const limit = new Date(first);
  limit.setDate(limit.getDate() + 35);
  if (after > limit) throw new Error("35日以内の期間を指定してください。");
  const url = new URL("/events", worker);
  url.search = new URLSearchParams({ start, end }).toString();
  try {
    const response = await fetch(url, {
      method: "GET", headers: { Accept: "application/json", Authorization: "Bearer " + readKey },
      signal, cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    });
    signal?.throwIfAborted();
    if (!response.ok) return serviceFailure(response.status);
    const payload = await response.json();
    signal?.throwIfAborted();
    return readSources(payload, { start, end });
  } catch (error) {
    signal?.throwIfAborted();
    if (error?.name === "AbortError") throw error;
    return error instanceof SyntaxError ? calendarReadFailure(service, 0, invalidResponse) : serviceFailure(0);
  }
}
