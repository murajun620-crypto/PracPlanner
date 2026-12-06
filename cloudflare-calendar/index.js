import { Buffer } from "node:buffer";
import { createHash, sign, timingSafeEqual } from "node:crypto";

const defaultOrigin = "https://murajun620-crypto.github.io";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const calendarEndpoint = "https://www.googleapis.com/calendar/v3/calendars/";
const scope = "https://www.googleapis.com/auth/calendar.events.readonly";
const dayMs = 86_400_000;
const pageSize = 250;
const maxPages = 8;
let cachedToken;
class ConfigurationError extends Error {}

function authorized(header, hashesJson) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header || "");
  // Only canonical unpadded encodings of 32 bytes are valid device keys.
  if (!match || Buffer.from(match[1], "base64url").toString("base64url") !== match[1]) return false;
  const hashes = JSON.parse(hashesJson);
  if (!Array.isArray(hashes) || hashes.some(hash => typeof hash !== "string" || !/^[a-f0-9]{64}$/i.test(hash))) {
    throw new Error("Invalid device key configuration");
  }
  const digest = createHash("sha256").update(match[1], "utf8").digest();
  let matched = 0;
  for (const hash of hashes) matched |= Number(timingSafeEqual(digest, Buffer.from(hash, "hex")));
  return matched !== 0;
}

function utcDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value + "T") ? ms : NaN;
}

function dateRange(params) {
  if ([...params].length !== 2 || !params.has("start") || !params.has("end")) return null;
  const start = utcDay(params.get("start"));
  const end = utcDay(params.get("end"));
  if (!Number.isFinite(start + end) || end < start || end - start >= 35 * dayMs) return null;
  // Include UTC offsets on either side of the requested local dates. Google timeMax is exclusive.
  return { timeMin: new Date(start - dayMs).toISOString(), timeMax: new Date(end + 2 * dayMs).toISOString() };
}

async function readJson(response, budget) {
  const reader = response.body.getReader();
  const chunks = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    budget.bytes -= value.byteLength;
    if (budget.bytes < 0) {
      await reader.cancel();
      throw new Error("Response too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function assertion(credentialsJson, now) {
  try {
    const account = JSON.parse(credentialsJson);
    if (account.type !== "service_account" || !account.client_email || !account.private_key) throw new Error();
    const header = { alg: "RS256", typ: "JWT", kid: account.private_key_id };
    const claims = { iss: account.client_email, scope, aud: tokenEndpoint, iat: now, exp: now + 3600 };
    const unsigned = [header, claims].map(value => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
    const signature = sign("RSA-SHA256", Buffer.from(unsigned), account.private_key).toString("base64url");
    return unsigned + "." + signature;
  } catch {
    throw new ConfigurationError("Invalid service account configuration");
  }
}

async function accessToken(credentialsJson, signal) {
  if (cachedToken?.credentials === credentialsJson && cachedToken.expires > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const response = await fetch(tokenEndpoint, {
    method: "POST", redirect: "manual", signal, cache: "no-store",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: assertion(credentialsJson, now),
    }),
  });
  if (!response.ok) throw new Error("Token exchange failed");
  const data = await readJson(response, { bytes: 32_768 });
  if (typeof data.access_token !== "string" || !data.access_token || data.token_type?.toLowerCase() !== "bearer" ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new Error("Invalid token response");
  // Only reuse completed tokens. Fetch promises and request signals belong to one Worker invocation.
  cachedToken = { credentials: credentialsJson, value: data.access_token, expires: (now + Math.min(data.expires_in, 3600)) * 1000 };
  return cachedToken.value;
}

function eventTime(time) {
  if (typeof time?.date === "string") return { date: time.date };
  if (typeof time?.dateTime === "string") return { dateTime: time.dateTime };
  return null;
}

async function readSource(id, sourceIndex, range, token, signal) {
  const url = new URL(calendarEndpoint + encodeURIComponent(id) + "/events");
  url.search = new URLSearchParams({
    ...range, timeZone: "UTC", singleEvents: "true", showDeleted: "false", orderBy: "startTime",
    maxResults: String(pageSize), fields: "nextPageToken,items(id,status,summary,start(date,dateTime),end(date,dateTime))",
  });
  const seen = new Set();
  const items = [];
  const budget = { bytes: 2_000_000 };
  try {
    for (let page = 0; page < maxPages; page++) {
      const response = await fetch(url, {
        headers: { Authorization: "Bearer " + token }, signal, redirect: "manual", cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401 && cachedToken?.value === token) cachedToken = undefined;
        return { sourceIndex, status: response.status >= 400 ? response.status : 502 };
      }
      const data = await readJson(response, budget);
      if (!data || typeof data !== "object" || Array.isArray(data) ||
          (data.items !== undefined && (!Array.isArray(data.items) || data.items.length > pageSize))) break;
      for (const raw of data.items ?? []) {
        const start = eventTime(raw?.start);
        const end = eventTime(raw?.end);
        if (typeof raw?.id !== "string" || !raw.id || raw.status === "cancelled" || !start || !end) continue;
        const item = { id: raw.id, start, end };
        if (typeof raw.summary === "string") item.summary = raw.summary;
        if (typeof raw.status === "string") item.status = raw.status;
        items.push(item);
      }
      const next = data.nextPageToken;
      if (next === undefined || next === "") return { sourceIndex, items };
      if (typeof next !== "string" || seen.has(next)) break;
      seen.add(next);
      url.searchParams.set("pageToken", next);
    }
  } catch {
    // A source is either complete or failed. Never return a misleading partial list.
  }
  return { sourceIndex, status: signal.aborted ? 504 : 502 };
}

export default {
  async fetch(request, env) {
    const origin = env.APP_ORIGIN || defaultOrigin;
    const headers = { "Cache-Control": "private, no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
    const error = (status, code) => Response.json({ error: code }, { status, headers });
    if (request.headers.get("Origin") !== origin || !/^https?:\/\//.test(origin)) return error(403, "origin_denied");
    headers["Access-Control-Allow-Origin"] = origin;
    const url = new URL(request.url);
    if (url.pathname !== "/events") return error(404, "not_found");
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "Authorization";
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      headers.Allow = "GET, OPTIONS";
      return error(405, "method_not_allowed");
    }
    try {
      if (!authorized(request.headers.get("Authorization"), env.FAMILY_READ_KEY_HASHES)) return error(401, "invalid_key");
    } catch {
      return error(503, "configuration_error");
    }
    const range = dateRange(url.searchParams);
    if (!range) return error(400, "invalid_range");
    const calendars = [env.SCHOOL_CALENDAR_ID, env.CLUB_CALENDAR_ID]
      .map((value, sourceIndex) => ({ id: value?.trim(), sourceIndex })).filter(source => source.id);
    if (!calendars.length || !env.GOOGLE_SERVICE_ACCOUNT_JSON || calendars.some(({ id }) => id === "." || id === "..")) {
      return error(503, "configuration_error");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const token = await accessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON, controller.signal);
      const sources = await Promise.all(calendars.map(({ id, sourceIndex }) => readSource(id, sourceIndex, range, token, controller.signal)));
      return Response.json({ sources }, { headers });
    } catch (cause) {
      if (cause instanceof ConfigurationError) return error(503, "configuration_error");
      return error(controller.signal.aborted ? 504 : 502, "google_unavailable");
    } finally {
      clearTimeout(timer);
    }
  },
};
