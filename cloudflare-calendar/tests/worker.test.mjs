import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import test from "node:test";
import worker from "../index.js";

const origin = "https://murajun620-crypto.github.io";
const path = "/events?start=2025-12-01&end=2026-01-04";
const oauth = "https://oauth2.googleapis.com/token";
const api = "https://www.googleapis.com";
const key = randomBytes(32).toString("base64url");
const spareKey = randomBytes(32).toString("base64url");
const hash = text => createHash("sha256").update(text).digest("hex");
// Generate a disposable fixture at runtime. No Google credential is required by the tests.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
function environment() {
  return {
    SCHOOL_CALENDAR_ID: "school@example.invalid", CLUB_CALENDAR_ID: "club@example.invalid",
    FAMILY_READ_KEY_HASHES: JSON.stringify([hash(spareKey), hash(key)]),
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account", client_email: "fixture@example.invalid", private_key_id: crypto.randomUUID(),
      private_key: privateKey.export({ format: "pem", type: "pkcs8" }),
      token_uri: "https://unused.invalid/token",
    }),
  };
}
function request({ route = path, bearer = key, from = origin, method = "GET" } = {}) {
  const headers = new Headers();
  if (from) headers.set("Origin", from);
  if (bearer) headers.set("Authorization", "Bearer " + bearer);
  return new Request("https://worker.invalid" + route, { headers, method });
}
const tokenData = { access_token: "mock-access-token", token_type: "Bearer", expires_in: 3600 };
const event = { id: "test-event", status: "confirmed", summary: "合成の練習",
  start: { date: "2026-01-01" }, end: { date: "2026-01-02" } };

test("origin, route, authorization and inclusive dates are checked before any Google call", async t => {
  const outgoing = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected subrequest"); });
  const env = environment();
  const attempts = [
    [{ from: null }, 403], [{ from: origin + ".invalid" }, 403], [{ from: origin, method: "POST" }, 405],
    [{ route: "/elsewhere" }, 404], [{ bearer: null }, 401], [{ bearer: "bad" }, 401],
    [{ bearer: randomBytes(32).toString("base64url") }, 401],
    [{ route: "/events?start=2026-02-30&end=2026-03-01" }, 400],
    [{ route: "/events?start=2026-02-02&end=2026-02-01" }, 400],
    [{ route: "/events?start=2025-12-01&end=2026-01-05" }, 400],
    [{ route: path + "&calendarId=arbitrary" }, 400],
    [{ route: path + "&end=2026-01-01" }, 400],
  ];
  for (const [options, expected] of attempts) {
    const response = await worker.fetch(request(options), env);
    assert.equal(response.status, expected);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("access-control-allow-origin"), expected === 403 ? null : origin);
  }
  const preflight = await worker.fetch(request({ method: "OPTIONS", bearer: null }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-headers"), "Authorization");
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  const otherOrigin = "https://preview.example.invalid";
  assert.equal((await worker.fetch(request(), { ...env, APP_ORIGIN: otherOrigin })).status, 403);
  assert.equal((await worker.fetch(request({ from: otherOrigin, method: "OPTIONS" }), { ...env, APP_ORIGIN: otherOrigin })).status, 204);
  assert.equal((await worker.fetch(request(), { ...env, FAMILY_READ_KEY_HASHES: '["invalid"]' })).status, 503);
  assert.equal((await worker.fetch(request(), { ...env, FAMILY_READ_KEY_HASHES: "[]" })).status, 401);
  assert.equal((await worker.fetch(request(), { ...env, SCHOOL_CALENDAR_ID: "", CLUB_CALENDAR_ID: "" })).status, 503);
  assert.equal((await worker.fetch(request(), { ...env, GOOGLE_SERVICE_ACCOUNT_JSON: '{"private_key":"invalid"}' })).status, 503);
  assert.equal(outgoing.mock.callCount(), 0);
});

test("signs the read-only OAuth assertion, pads the dates, reads all pages and returns only display fields", async t => {
  const env = environment();
  const calls = [];
  t.mock.method(globalThis, "fetch", async (address, init) => {
    const url = new URL(address);
    calls.push({ url, init });
    if (url.href === oauth) return Response.json(tokenData);
    if (url.pathname.includes("club%40")) return Response.json({ error: "private diagnostic" }, { status: 403 });
    if (url.searchParams.has("pageToken")) return Response.json({ items: [{ ...event, id: "second" }] });
    return Response.json({ items: [
      { ...event, description: "not for clients", attendees: [{ email: "private@example.invalid" }], start: { ...event.start, timeZone: "unused" } },
      { ...event, id: "deleted", status: "cancelled" },
    ], nextPageToken: "more" });
  });
  const result = await worker.fetch(request(), env);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await result.json(), { sources: [
    { sourceIndex: 0, items: [event, { ...event, id: "second" }] }, { sourceIndex: 1, status: 403 },
  ] });
  assert.equal(calls.length, 4);
  const post = calls[0];
  assert.equal(post.url.href, oauth);
  assert.equal(post.init.method, "POST");
  assert.equal(post.init.body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const jwt = post.init.body.get("assertion").split(".");
  assert.equal(verify("RSA-SHA256", Buffer.from(jwt.slice(0, 2).join(".")), publicKey, Buffer.from(jwt[2], "base64url")), true);
  const [header, claims] = jwt.slice(0, 2).map(part => JSON.parse(Buffer.from(part, "base64url")));
  assert.equal(header.alg, "RS256");
  assert.equal(header.kid, JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON).private_key_id);
  assert.deepEqual(claims, { iss: "fixture@example.invalid", scope: "https://www.googleapis.com/auth/calendar.events.readonly",
    aud: oauth, iat: claims.iat, exp: claims.iat + 3600 });
  assert.ok(Math.abs(Date.now() / 1000 - claims.iat) < 5);
  for (const { url, init } of calls) {
    assert.ok(!url.href.includes(key) && !String(init.body).includes(key));
    assert.equal(init.redirect, "manual");
    assert.equal(init.cache, "no-store");
    if (url.href === oauth) continue;
    assert.equal(url.origin, api);
    assert.match(url.pathname, /^\/calendar\/v3\/calendars\/(?:school|club)%40example\.invalid\/events$/);
    assert.equal(init.headers.Authorization, "Bearer " + tokenData.access_token);
    assert.equal(url.searchParams.get("timeMin"), "2025-11-30T00:00:00.000Z");
    assert.equal(url.searchParams.get("timeMax"), "2026-01-06T00:00:00.000Z");
    assert.equal(url.searchParams.get("singleEvents"), "true");
    assert.equal(url.searchParams.get("showDeleted"), "false");
    assert.equal(url.searchParams.get("fields"), "nextPageToken,items(id,status,summary,start(date,dateTime),end(date,dateTime))");
  }
  assert.equal(calls.filter(call => call.url.searchParams.get("pageToken") === "more").length, 1);

  // Tokens are scoped to the service credentials, while device revocation is checked on every request.
  env.FAMILY_READ_KEY_HASHES = JSON.stringify([hash(spareKey)]);
  assert.equal((await worker.fetch(request(), env)).status, 401);
  assert.equal(calls.length, 4);
  assert.equal((await worker.fetch(request({ bearer: spareKey }), env)).status, 200);
  assert.equal(calls.filter(call => call.url.href === oauth).length, 1);
});

test("an unconfigured source is omitted and an empty configured calendar succeeds", async t => {
  const env = { ...environment(), SCHOOL_CALENDAR_ID: "" };
  const calls = t.mock.method(globalThis, "fetch", async address => Response.json(String(address) === oauth ? tokenData : { items: [] }));
  const result = await worker.fetch(request({ route: "/events?start=2024-02-29&end=2024-02-29" }), env);
  assert.deepEqual(await result.json(), { sources: [{ sourceIndex: 1, items: [] }] });
  assert.equal(calls.mock.callCount(), 2);
});

test("oversized, repeated and excessive pages fail atomically without hiding the successful source", async t => {
  const env = environment();
  let mode = "repeat";
  let pages = 0;
  t.mock.method(globalThis, "fetch", async address => {
    const url = new URL(address);
    if (url.href === oauth) return Response.json(tokenData);
    if (url.pathname.includes("club%40")) return Response.json({ items: [event] });
    pages++;
    if (mode === "bytes") return new Response(" ".repeat(2_000_001));
    if (mode === "items") return Response.json({ items: Array.from({ length: 251 }, () => event) });
    if (mode === "throttled") return new Response(null, { status: 429 });
    if (mode === "redirect") return Response.redirect("https://unused.example.invalid/private");
    return Response.json({ items: [event], nextPageToken: mode === "repeat" ? "again" : "p" + pages });
  });
  for (const [kind, count, status] of [["repeat", 2, 502], ["pages", 8, 502], ["bytes", 1, 502],
      ["items", 1, 502], ["throttled", 1, 429], ["redirect", 1, 502]]) {
    mode = kind;
    pages = 0;
    const response = await worker.fetch(request(), env);
    assert.deepEqual(await response.json(), { sources: [{ sourceIndex: 0, status }, { sourceIndex: 1, items: [event] }] });
    assert.equal(pages, count);
  }
});

test("OAuth errors return no credentials or upstream diagnostic to the device", async t => {
  const outgoing = t.mock.method(globalThis, "fetch", async () => Response.json({ error_description: "sensitive" }, { status: 400 }));
  const result = await worker.fetch(request(), environment());
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { error: "google_unavailable" });
  assert.equal(outgoing.mock.callCount(), 1);
});
