import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readGoogleEvents } from "../google-events.js";

const school = { id: "school#demo@example.test", name: "部活", sourceIndex: 0 };
const club = { id: "club@example.test", name: "クラブチーム", sourceIndex: 1 };
const query = { calendars: [school], start: "2027-01-01", end: "2027-01-02", apiKey: "demo-key" };
const originalZone = process.env.TZ;

before(() => { process.env.TZ = "Asia/Tokyo"; });
after(() => {
  if (originalZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalZone;
});

function timed(id, start, end) {
  return { id, summary: id, start: { dateTime: start }, end: { dateTime: end } };
}

function allDay(id, start, end) {
  return { id, summary: id, start: { date: start }, end: { date: end } };
}

function response(items, extra = {}) {
  return Response.json({ items, ...extra });
}

test("request expands recurring instances and uses local day boundaries and restricted API-key headers", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.origin, "https://www.googleapis.com");
    assert.equal(url.pathname, "/calendar/v3/calendars/school%23demo%40example.test/events");
    assert.equal(url.searchParams.get("timeMin"), "2026-12-31T15:00:00.000Z");
    assert.equal(url.searchParams.get("timeMax"), "2027-01-02T15:00:00.000Z");
    assert.equal(url.searchParams.get("timeZone"), "Asia/Tokyo");
    assert.equal(url.searchParams.get("singleEvents"), "true");
    assert.equal(url.searchParams.get("showDeleted"), "false");
    assert.equal(url.searchParams.get("orderBy"), "startTime");
    assert.ok(!url.href.includes("demo-key"));
    assert.equal(options.headers["x-goog-api-key"], "demo-key");
    assert.equal(options.referrerPolicy, "origin");
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return response([]);
  });
  const result = await readGoogleEvents({ ...query, calendars: [school, school] });
  assert.deepEqual(result, { events: [], errors: [] });
  assert.equal(mock.mock.callCount(), 1);
});

test("multiple pages merge without duplicate, cancelled or out-of-range entries", async t => {
  const event = timed("repeat-1", "2027-01-01T10:00:00+09:00", "2027-01-01T11:00:00+09:00");
  const first = [
    event, { ...event, id: "cancelled", status: "cancelled" },
    allDay("already-finished", "2026-12-30", "2027-01-01"),
  ];
  const second = [
    event, timed("repeat-2", "2027-01-02T10:00:00+09:00", "2027-01-02T11:00:00+09:00"),
    allDay("next-week", "2027-01-07", "2027-01-08"),
  ];
  const mock = t.mock.method(globalThis, "fetch", async url => {
    return url.searchParams.get("pageToken") === "next"
      ? response(second) : response(first, { nextPageToken: "next" });
  });
  const result = await readGoogleEvents(query);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.events.map(event => event.title), ["repeat-1", "repeat-2"]);
  assert.equal(mock.mock.callCount(), 2);
});

test("all-day events and overnight sessions have inclusive displayed dates, including midnight endings", async t => {
  const items = [
    allDay("合宿", "2026-12-31", "2027-01-03"),
    timed("夜練", "2026-12-31T14:30:00Z", "2026-12-31T16:00:00Z"),
    timed("年越し前に終了", "2026-12-31T14:00:00Z", "2026-12-31T15:00:00Z"),
    timed("深夜終了", "2027-01-01T14:00:00Z", "2027-01-01T15:00:00Z"),
  ];
  t.mock.method(globalThis, "fetch", async () => response(items));
  const { events, errors } = await readGoogleEvents(query);
  assert.deepEqual(errors, []);
  assert.deepEqual(events.map(event => [
    event.title, event.allDay, event.startDate, event.endDate, event.startTime, event.endTime,
  ]), [
    ["合宿", true, "2026-12-31", "2027-01-02", "", ""],
    ["夜練", false, "2026-12-31", "2027-01-01", "23:30", "01:00"],
    ["深夜終了", false, "2027-01-01", "2027-01-01", "23:00", "00:00"],
  ]);
});

test("a failed source leaves other calendars visible and identifies the affected source", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer demo-access");
    assert.equal(options.headers["x-goog-api-key"], undefined);
    if (url.pathname.includes("school")) return response([allDay("試合", "2027-01-01", "2027-01-02")]);
    return Response.json({ error: { code: 403 } }, { status: 403 });
  });
  const result = await readGoogleEvents({ ...query, calendars: [school, club], accessToken: "demo-access" });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].calendarName, school.name);
  assert.equal(result.events[0].sourceIndex, 0);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].calendarId, club.id);
  assert.equal(result.errors[0].sourceIndex, 1);
  assert.equal(result.errors[0].status, 403);
});

test("abort stops a read without treating cancellation as an empty calendar", async t => {
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.signal, controller.signal);
    controller.abort();
    options.signal.throwIfAborted();
  });
  await assert.rejects(readGoogleEvents({ ...query, signal: controller.signal }), { name: "AbortError" });
});

test("missing credentials and API failures give an actionable error instead of an empty success", async t => {
  let status = 400;
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({}, { status }));
  const missing = await readGoogleEvents({ ...query, apiKey: "" });
  assert.equal(missing.errors.length, 1);
  assert.equal(mock.mock.callCount(), 0);
  for (const [http, message] of [[400, /APIキー/], [401, /ログイン/], [404, /共有設定/], [429, /上限/]]) {
    status = http;
    const result = await readGoogleEvents(query);
    assert.equal(result.errors[0].status, http);
    assert.match(result.errors[0].message, message);
  }
});

test("day boundaries follow the device timezone across a daylight-saving change", async t => {
  process.env.TZ = "America/New_York";
  try {
    t.mock.method(globalThis, "fetch", async url => {
      assert.equal(url.searchParams.get("timeZone"), "America/New_York");
      assert.equal(url.searchParams.get("timeMin"), "2027-03-14T05:00:00.000Z");
      assert.equal(url.searchParams.get("timeMax"), "2027-03-15T04:00:00.000Z");
      return response([timed("朝練", "2027-03-14T06:30:00Z", "2027-03-14T07:30:00Z")]);
    });
    const result = await readGoogleEvents({ ...query, start: "2027-03-14", end: "2027-03-14" });
    assert.deepEqual(result.errors, []);
    assert.equal(result.events[0].startTime, "01:30");
    assert.equal(result.events[0].endTime, "03:30");
  } finally {
    process.env.TZ = "Asia/Tokyo";
  }
});
