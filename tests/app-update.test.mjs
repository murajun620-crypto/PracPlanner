import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mountAppUpdate } from "../app-update.js";

const builder = fileURLToPath(new URL("../scripts/prepare-pages.mjs", import.meta.url));
const configureCalendar = fileURLToPath(new URL("../scripts/configure-calendar.mjs", import.meta.url));

test("the Pages calendar configuration allows only the configured Workers origin", async t => {
  const dir = await mkdtemp(join(tmpdir(), "courtlog-calendar-origin-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const htmlPath = join(dir, "index.html");
  const original = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' https://www.googleapis.com; object-src 'none'">`;
  await writeFile(htmlPath, original);
  const worker = "https://calendar.courtlog-example.workers.dev";
  const env = { ...process.env, CALENDAR_API_KEY: "", CALENDAR_CLIENT_ID: "", CALENDAR_WORKER_ORIGIN: worker };

  execFileSync(process.execPath, [configureCalendar, dir], { env });
  const config = await readFile(join(dir, "calendar-defaults.js"), "utf8");
  assert.ok(config.includes(JSON.stringify(worker)));
  const updated = await readFile(htmlPath, "utf8");
  assert.equal(updated, original.replace("connect-src 'self' ", `connect-src 'self' ${worker} `));

  assert.throws(() => execFileSync(process.execPath, [configureCalendar, dir], {
    env: { ...env, CALENDAR_WORKER_ORIGIN: worker + "/;frame-src *" }, stdio: "pipe",
  }));
  assert.equal(await readFile(htmlPath, "utf8"), updated);
});

test("a Pages build stamps nested modules, styles, icons and images with the manifest release", async t => {
  const dir = await mkdtemp(join(tmpdir(), "courtlog-release-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), `<meta name="app-version" content="x"><meta name="app-build" content="x">
    <link rel="icon" href="./assets/icon.svg"><link rel="stylesheet" href="./style.css"><script type="module" src="./app.js"></script>`);
  await writeFile(join(dir, "app.js"), 'import "./a.js"; export { f } from "./b.js"; import("./lazy.js");');
  await writeFile(join(dir, "a.js"), 'import { c } from "./c.js";');
  await writeFile(join(dir, "style.css"), "a{background:url('./assets/court.jpg')} b{fill:url(#shade)}");
  const env = { ...process.env, GITHUB_SHA: "abc123", GITHUB_RUN_ID: "123", GITHUB_RUN_ATTEMPT: "2" };
  execFileSync(process.execPath, [builder, dir], { env });
  const { version, build } = JSON.parse(await readFile(join(dir, "version.json"), "utf8"));
  assert.equal(build, "abc123-123-2");
  const html = await readFile(join(dir, "index.html"), "utf8");
  assert.ok(html.includes(`name="app-version" content="${version}"`) && html.includes(`name="app-build" content="${build}"`));
  for (const file of ["icon.svg","style.css","app.js"]) assert.ok(html.includes(file + "?v=" + build));
  const imported = await readFile(join(dir, "app.js"), "utf8");
  for (const file of ["a.js","b.js","lazy.js"]) assert.ok(imported.includes(file + "?v=" + build));
  assert.ok((await readFile(join(dir, "a.js"), "utf8")).includes("c.js?v=" + build));
  const css = await readFile(join(dir, "style.css"), "utf8");
  assert.ok(css.includes("court.jpg?v=" + build) && css.includes("url(#shade)"));
});

test("check, forced refresh, new deployment and network error preserve the current route", async t => {
  const globals = ["document", "location", "history", "fetch"];
  const previous = globals.map(key => Object.getOwnPropertyDescriptor(globalThis,key));
  t.after(() => globals.forEach((key, i) => previous[i] ? Object.defineProperty(globalThis,key,previous[i]) : delete globalThis[key]));
  const url = "https://example.test/PracPlanner/?family=1#calendar";
  const version = { setAttribute() {} };
  const control = () => ({ addEventListener(_event, listener) { this.click = listener; } });
  const check = control(), force = control(), status = {};
  const nodes = { ".app-update-version":version, ".app-update-check":check, ".app-update-force":force, '[role="status"]':status };
  const root = { querySelector: selector => nodes[selector] };
  globalThis.location = { href:url, replace(href) { this.href = href; } };
  globalThis.history = { state:null, replaceState(_state,_title,href) { globalThis.location.href=href; } };
  globalThis.document = {
    baseURI:url,
    querySelector: selector => ({ content: selector.includes("app-version") ? "1.0.0" : "source" }),
    querySelectorAll: () => [{src:"https://example.test/PracPlanner/app.js"}, {href:"https://example.test/PracPlanner/style.css"}],
  };
  let latest = { version:"1.0.0", build:"source" }, requests = [], snapshots = 0;
  globalThis.fetch = async (input, options) => {
    const path = new URL(input);
    requests.push([path.pathname,options.cache]);
    return path.pathname.endsWith("version.json") ? Response.json(latest) : new Response("OK");
  };
  mountAppUpdate(root, { beforeReload() { snapshots++; } });
  await check.click();
  assert.deepEqual(requests,[["/PracPlanner/version.json","no-store"]]);
  assert.equal(force.hidden,false);
  assert.equal(location.href,url);
  await force.click();
  assert.equal(snapshots,1);
  assert.equal(new URL(location.href).hash,"#calendar");
  assert.equal(new URL(location.href).searchParams.get("family"),"1");
  assert.ok(requests.some(([p,c]) => p.endsWith("app.js") && c === "reload"));
  mountAppUpdate(root);
  assert.equal(location.href,url);
  latest = { version:"1.0.0", build:"new-deploy" };
  await check.click();
  assert.ok(new URL(location.href).searchParams.has("__courtlog_update"));
  globalThis.fetch = async () => { throw new Error("offline"); };
  requests = [];
  globalThis.location.href = url;
  await check.click();
  assert.equal(location.href,url);
  assert.equal(check.disabled,false);
  assert.ok(status.textContent.includes("再試行"));
});
