import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Run on the already collected Pages artifact. Source files stay unmodified.
if (!process.argv[2]) throw new Error("Usage: node scripts/prepare-pages.mjs <site-directory>");
const site = resolve(process.argv[2]);
if (site === resolve(fileURLToPath(new URL("..", import.meta.url)))) {
  throw new Error("Use a separate Pages artifact directory");
}
const { version } = JSON.parse(await readFile(new URL("../version.json", import.meta.url), "utf8"));
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw new Error("Invalid release version");
const { GITHUB_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = process.env;
const build = GITHUB_SHA && GITHUB_RUN_ID
  ? `${GITHUB_SHA}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT || "1"}`
  : `local-${Date.now().toString(36)}`;
if (!/^[a-zA-Z0-9._-]{1,150}$/.test(build)) throw new Error("Invalid build identifier");

function stamp(path) {
  const url = new URL(path, "https://example.invalid/");
  url.searchParams.set("v", build);
  return path.split(/[?#]/, 1)[0] + url.search + url.hash;
}

function setMeta(html, name, value) {
  const tag = new RegExp(`(<meta\\s+name=["']${name}["']\\s+content=["'])[^"']*(["'])`, "i");
  if (!tag.test(html)) throw new Error(`Missing <meta name="${name}"> in the Pages index`);
  return html.replace(tag, (_, before, after) => before + value + after);
}

const indexPath = join(site, "index.html");
let html = await readFile(indexPath, "utf8");
html = setMeta(setMeta(html, "app-version", version), "app-build", build);
html = html.replace(
  /(<(?:link|script|img)\b[^>]*?\b(?:href|src)=)(["'])(\.\.?\/[^"'\s]+)\2/gi,
  (_, start, quote, path) => start + quote + stamp(path) + quote,
);
await writeFile(indexPath, html);

for (const file of await readdir(site, { withFileTypes: true })) {
  if (!file.isFile() || !/\.(?:js|css)$/.test(file.name)) continue;
  const path = join(site, file.name);
  const source = await readFile(path, "utf8");
  const updated = file.name.endsWith(".js")
    ? source.replace(/(\b(?:from\s+|import\s*(?:\(\s*)?))(["'])(\.\.?\/[^"'\s?#]+\.m?js(?:[?#][^"'\s]*)?)\2/g,
      (_, start, quote, relative) => start + quote + stamp(relative) + quote)
    : source.replace(/(url\(\s*)(["']?)(\.\.?\/[^)"'\s]+)\2(\s*\))/g,
      (_, start, quote, relative, end) => start + quote + stamp(relative) + quote + end);
  if (updated !== source) await writeFile(path, updated);
}
await writeFile(join(site, "version.json"), JSON.stringify({ version, build }, null, 2) + "\n");
