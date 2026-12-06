const apiBase = "https://www.googleapis.com/calendar/v3/calendars/";
const pad = value => String(value).padStart(2, "0");
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function localDay(date) {
  return [String(date.getFullYear()).padStart(4, "0"), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

function midnight(key) {
  const date = new Date(key + "T00:00:00");
  if (!datePattern.test(key) || localDay(date) !== key) throw new Error("表示する日付を確認してください。");
  return date;
}

function wallTime(date) {
  return pad(date.getHours()) + ":" + pad(date.getMinutes());
}

function normalizeEvent(raw, calendar) {
  if (!raw.id || raw.status === "cancelled") return null;
  const event = {
    id: calendar.id + "/" + raw.id, calendarId: calendar.id, calendarName: calendar.name,
    sourceIndex: calendar.sourceIndex, title: raw.summary || "予定", allDay: Boolean(raw.start?.date),
  };
  if (event.allDay) {
    const first = raw.start.date;
    const end = raw.end?.date;
    if (!datePattern.test(first) || !datePattern.test(end) || end <= first) return null;
    // Google all-day dates are timezone-independent. The end date is exclusive.
    const last = new Date(end + "T12:00:00");
    last.setDate(last.getDate() - 1);
    return { ...event, startDate: first, endDate: localDay(last), startTime: "", endTime: "", startInstant: null, endInstant: null };
  }
  if (!raw.start?.dateTime || !raw.end?.dateTime) return null;
  const start = new Date(raw.start.dateTime);
  const end = new Date(raw.end.dateTime);
  if (!Number.isFinite(+start) || !Number.isFinite(+end) || end < start) return null;
  const last = new Date(Math.max(+start, +end - 1));
  return {
    ...event, startDate: localDay(start), endDate: localDay(last), startTime: wallTime(start), endTime: wallTime(end),
    startInstant: start.toISOString(), endInstant: end.toISOString(),
  };
}

function errorMessage(status, detail = {}) {
  const reasons = [
    ...(detail?.error?.errors || []).map(item => item.reason),
    ...(detail?.error?.details || []).map(item => item.reason),
  ];
  if (status === 429 || reasons.some(reason => ["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"].includes(reason))) {
    return "読み取り回数の上限に達しました。少し待ってから更新してください。";
  }
  if (reasons.includes("SERVICE_DISABLED") || reasons.includes("accessNotConfigured")) {
    return "Google CloudのプロジェクトでGoogle Calendar APIを有効にしてください。";
  }
  if (reasons.includes("API_KEY_HTTP_REFERRER_BLOCKED")) {
    return "APIキーのウェブサイト制限に、このアプリの公開元を追加してください。";
  }
  if (status === 400) return "APIキーとカレンダーIDが正しいか確認してください。";
  if (status === 401) return "Googleとの接続が切れました。ログインし直してください。";
  if (status === 403) return "読み取り権限を確認してください。非公開の予定は共有されたGoogleアカウントで接続してください。";
  if (status === 404) return "カレンダーが見つかりません。カレンダーIDと共有設定を確認してください。";
  if (status >= 500) return "Googleの応答に問題がありました。時間をおいて更新してください。";
  return "Googleカレンダーを読み取れませんでした。接続状況を確認して更新してください。";
}

async function readCalendar(calendar, query, credentials, range, signal) {
  const { id: calendarId, name: calendarName, sourceIndex } = calendar;
  const failed = (status, message) => ({ events: [], errors: [{ calendarId, calendarName, sourceIndex, status, message }] });
  const headers = { Accept: "application/json" };
  if (credentials.accessToken) headers.Authorization = "Bearer " + credentials.accessToken;
  else if (credentials.apiKey) headers["x-goog-api-key"] = credentials.apiKey;
  else return failed(0, "Googleに接続するか、公開カレンダー用のAPIキーを設定してください。");

  const url = new URL(apiBase + encodeURIComponent(calendarId) + "/events");
  url.search = query.toString();
  const events = new Map();
  const seenTokens = new Set();
  try {
    while (true) {
      const response = await fetch(url, {
        method: "GET", headers, signal, credentials: "omit", cache: "no-store", redirect: "error",
        // Website-restricted Google API keys require a referrer identifying this origin.
        referrerPolicy: "origin",
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        return failed(response.status, errorMessage(response.status, detail));
      }
      const page = await response.json();
      if (!page || (page.items !== undefined && !Array.isArray(page.items))) {
        return failed(0, "Googleカレンダーから予定の一覧を取得できませんでした。");
      }
      for (const raw of page.items || []) {
        const event = normalizeEvent(raw, calendar);
        if (event && event.startDate <= range.end && event.endDate >= range.start) events.set(event.id, event);
      }
      if (!page.nextPageToken) return { events: [...events.values()], errors: [] };
      if (seenTokens.has(page.nextPageToken)) return failed(0, "Googleカレンダーから続きの予定を取得できませんでした。");
      seenTokens.add(page.nextPageToken);
      url.searchParams.set("pageToken", page.nextPageToken);
    }
  } catch (error) {
    if (signal?.aborted || error.name === "AbortError") throw error;
    return failed(0, errorMessage(0));
  }
}

// start and end are inclusive local dates. Each source fails independently.
export async function readGoogleEvents({ calendars = [], start, end, apiKey = "", accessToken = "", signal }) {
  signal?.throwIfAborted();
  const first = midnight(start);
  const after = midnight(end);
  if (after < first) throw new Error("表示する期間を確認してください。");
  after.setDate(after.getDate() + 1);
  const query = new URLSearchParams({
    timeMin: first.toISOString(), timeMax: after.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    singleEvents: "true", showDeleted: "false", orderBy: "startTime", maxResults: "2500",
    fields: "nextPageToken,items(id,status,summary,start(date,dateTime),end(date,dateTime))",
  });
  const unique = new Map();
  for (const calendar of calendars) {
    if (calendar.id && calendar.id !== "." && calendar.id !== ".." && !unique.has(calendar.id)) unique.set(calendar.id, calendar);
  }
  const results = await Promise.all([...unique.values()].map(calendar =>
    readCalendar(calendar, query, { apiKey, accessToken }, { start, end }, signal)
  ));
  signal?.throwIfAborted();
  const events = results.flatMap(result => result.events);
  events.sort((a, b) => a.startDate.localeCompare(b.startDate) || Number(b.allDay) - Number(a.allDay) ||
    a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title, "ja") || a.id.localeCompare(b.id));
  return { events, errors: results.flatMap(result => result.errors) };
}
