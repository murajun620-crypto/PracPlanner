import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeFamilyCalendarOrigin } from "../family-calendar-events.js";

const site = process.argv[2];
if (!site) throw new Error("Usage: node scripts/configure-calendar.mjs <site-directory>");
const { CALENDAR_API_KEY = "", CALENDAR_CLIENT_ID = "", CALENDAR_WORKER_ORIGIN = "" } = process.env;
const workerOrigin = normalizeFamilyCalendarOrigin(CALENDAR_WORKER_ORIGIN);
if (CALENDAR_WORKER_ORIGIN.trim() && !workerOrigin) throw new Error("CALENDAR_WORKER_ORIGIN must be an HTTPS Workers origin.");

const defaults = { apiKey: CALENDAR_API_KEY, clientId: CALENDAR_CLIENT_ID, workerOrigin };
await writeFile(join(site, "calendar-defaults.js"), "export const calendarDefaults = " + JSON.stringify(defaults) + ";\n");
if (workerOrigin) {
  const index = join(site, "index.html");
  const html = await readFile(index, "utf8");
  const connectDirective = "connect-src 'self' ";
  if (!html.includes(connectDirective)) throw new Error("GitHub Pages connect-src directive is missing.");
  await writeFile(index, html.replace(connectDirective, connectDirective + workerOrigin + " "));
}
