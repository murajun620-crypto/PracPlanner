import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { isFamilyReadKey, normalizeFamilyCalendarOrigin, readFamilyCalendarEvents } from "../family-calendar-events.js";

const origin = "https://demo-calendar.example-account.workers.dev";
const readKey = Buffer.alloc(32, 0x5a).toString("base64url");
const query = { origin, readKey, start: "2027-01-01", end: "2027-01-02" };
const previousZone = process.env.TZ;
before(() => { process.env.TZ = "Asia/Tokyo"; });
after(() => {
  if (previousZone === undefined) delete process.env.TZ;
  else process.env.TZ = previousZone;
});

function timed(id, dateTime, endTime) {
  return { id, summary: id, start: { dateTime }, end: { dateTime: endTime } };
}
function allDay(id, date, endDate) {
  return { id, summary: id, start: { date }, end: { date: endDate } };
}

test("validate the deployed Worker origin and a 32-byte canonical base64url read key before fetching", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected request"); });
  assert.equal(normalizeFamilyCalendarOrigin(origin.toUpperCase() + "/"), origin);
  for (const value of [
    "", null, "https://workers.dev", "https://account.workers.dev", "https://preview.demo.account.workers.dev",
    origin.replace("https:", "http:"), origin.replace("demo-calendar", "-bad"),
    origin.replace("demo-calendar", "x".repeat(64)), origin + ":443",
    origin + "/events", origin + "/a/..", origin + "?", origin + "#", origin + ".example.test",
    origin.replace("://", "://name@"), origin + "\\anything",
  ]) {
    assert.equal(normalizeFamilyCalendarOrigin(value), "");
    const { errors } = await readFamilyCalendarEvents({ ...query, origin: value });
    assert.match(errors[0].message, /サーバーURL/);
  }
  assert.ok(isFamilyReadKey(readKey));
  for (const key of [null, "", readKey.slice(1), readKey + "=", readKey + "\n", "A".repeat(42) + "B", "A".repeat(42) + "/"]) {
    assert.equal(isFamilyReadKey(key), false);
    assert.match((await readFamilyCalendarEvents({ ...query, readKey: key })).errors[0].message, /読み取りキー/);
  }
  for (const dates of [
    { start: "2027-02-29", end: "2027-03-01" }, { start: "2027-01-02", end: "2027-01-01" },
    { start: "2027-01-01", end: "2027-02-05" },
  ]) await assert.rejects(readFamilyCalendarEvents({ ...query, ...dates }), /日付|期間/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("a single private GET reads both sources, filters the padded UTC window in local time and orders the retained events", async t => {
  const controller = new AbortController();
  const evening = timed("同じID", "2027-01-01T14:30:00Z", "2027-01-01T15:00:00Z");
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, origin + "/events?start=2027-01-01&end=2027-01-02");
    assert.equal(options.headers.Authorization, "Bearer " + readKey);
    assert.equal(options.method, "GET");
    assert.equal(options.signal, controller.signal);
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    return Response.json({ sources: [
      { sourceIndex: 1, items: [evening, evening, { ...evening, id: "取消", status: "cancelled" }] },
      { sourceIndex: 0, items: [
        { ...evening, summary: "朝練", start: { dateTime: "2026-12-31T22:00:00Z" }, location: "応答に含めない場所" },
        timed("期間前の終了", "2026-12-31T14:30:00Z", "2026-12-31T15:00:00Z"),
        timed("期間後の開始", "2027-01-02T15:00:00Z", "2027-01-02T16:00:00Z"),
        allDay("合宿", "2026-12-31", "2027-01-03"), allDay("試合", "2027-01-01", "2027-01-02"),
        null, allDay("不正日付", "2026-12-30", "2026-12-35"),
      ] },
    ] });
  });
  const { events, errors } = await readFamilyCalendarEvents({ ...query, signal: controller.signal });
  assert.deepEqual(errors, []);
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(events.map(e => [e.calendarName, e.sourceIndex, e.title, e.startDate, e.endDate, e.startTime, e.endTime]), [
    ["部活", 0, "合宿", "2026-12-31", "2027-01-02", "", ""],
    ["部活", 0, "試合", "2027-01-01", "2027-01-01", "", ""],
    ["部活", 0, "朝練", "2027-01-01", "2027-01-01", "07:00", "00:00"],
    ["クラブチーム", 1, "同じID", "2027-01-01", "2027-01-01", "23:30", "00:00"],
  ]);
  assert.notEqual(events[2].id, events[3].id);
  assert.ok(!JSON.stringify(events).includes("応答に含めない場所"));
});

test("a source failure only affects that team; an unconfigured source can be omitted", async t => {
  let sources = [];
  t.mock.method(globalThis, "fetch", async () => Response.json({ sources }));
  const good = { sourceIndex: 1, items: [allDay("クラブ試合", "2027-01-02", "2027-01-03")] };
  for (const source of [{ sourceIndex: 0, status: 403 }, { sourceIndex: 0, status: 429 }, { sourceIndex: 0, items: {} }]) {
    sources = [good, source];
    const { errors, events } = await readFamilyCalendarEvents(query);
    assert.equal(events.length, 1);
    assert.equal(events[0].calendarName, "クラブチーム");
    assert.equal(errors.length, 1);
    assert.equal(errors[0].calendarName, "部活");
    assert.equal(errors[0].sourceIndex, 0);
    assert.equal(errors[0].status, source.status ?? 0);
    if (source.status === 403) assert.match(errors[0].message, /共有設定/);
  }
  sources = [good];
  assert.deepEqual((await readFamilyCalendarEvents(query)).errors, []);
  sources = [{ sourceIndex: 0, items: [] }];
  assert.deepEqual(await readFamilyCalendarEvents(query), { events: [], errors: [] });
  sources = [{ sourceIndex: 0, status: 401 }, { sourceIndex: 1, status: 404 }];
  assert.deepEqual((await readFamilyCalendarEvents(query)).errors.map(error => error.sourceIndex), [0, 1]);
});

test("relay authentication, availability, malformed replies and network failures produce actionable errors", async t => {
  let reply;
  t.mock.method(globalThis, "fetch", async () => {
    if (reply instanceof Error) throw reply;
    return reply;
  });
  for (const [status, expected] of [[401, /読み取りキー/], [403, /公開元/], [429, /上限/], [503, /連携サーバーのカレンダー設定/]]) {
    reply = Response.json({ error: "private server detail" }, { status });
    const { errors, events } = await readFamilyCalendarEvents(query);
    assert.deepEqual(events, []);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].status, status);
    assert.match(errors[0].message, expected);
    assert.ok(!JSON.stringify(errors).includes("private server detail"));
  }
  for (const invalid of [null, { sources: [] }, { sources: [{ sourceIndex: 2 }] },
    { sources: [{ sourceIndex: 0, items: [] }, { sourceIndex: 0, items: [] }] }]) {
    reply = Response.json(invalid);
    assert.match((await readFamilyCalendarEvents(query)).errors[0].message, /予定の一覧/);
  }
  reply = new Response("{");
  assert.match((await readFamilyCalendarEvents(query)).errors[0].message, /予定の一覧/);
  reply = new TypeError("offline");
  assert.match((await readFamilyCalendarEvents(query)).errors[0].message, /通信状況/);
});

test("abort before fetching or while reading the response propagates instead of displaying an empty calendar", async t => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", async () => ({
    ok: true, json: async () => { controller.abort(); return { sources: [{ sourceIndex: 0, items: [] }] }; },
  }));
  await assert.rejects(readFamilyCalendarEvents({ ...query, signal: AbortSignal.abort() }), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(readFamilyCalendarEvents({ ...query, signal: controller.signal }), { name: "AbortError" });
  assert.equal(fetch.mock.callCount(), 1);
});
