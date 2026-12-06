const REFRESH_PARAM = "__courtlog_update";

function readRelease(value) {
  if (!value || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(value.version) ||
      typeof value.build !== "string" || !/^[A-Za-z0-9._-]{1,150}$/.test(value.build)) {
    throw new Error("更新情報の形式が正しくありません。");
  }
  return value;
}

function loadedFiles() {
  const candidates = [...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
    .map(node => node.src || node.href);
  for (const entry of performance.getEntriesByType("resource")) candidates.push(entry.name);
  const base = new URL(".", document.baseURI);
  const files = new Set();
  for (const name of candidates) {
    const file = new URL(name, base);
    if (file.origin === base.origin && file.pathname.startsWith(base.pathname) && /\.(?:m?js|css)$/.test(file.pathname)) {
      files.add(file.href);
    }
  }
  return files;
}

async function freshPage(signal, reloadFiles, beforeReload) {
  const url = new URL(location.href);
  url.searchParams.delete(REFRESH_PARAM);
  const canonical = new URL(url);
  canonical.hash = "";
  const files = reloadFiles ? loadedFiles() : new Set();
  files.add(canonical.href);
  await Promise.all([...files].map(async file => {
    const response = await fetch(file, { cache: "reload", signal });
    // A preceding release can reference a file retired by its successor.
    if (file !== canonical.href && [404,410].includes(response.status)) return;
    if (!response.ok) throw new Error("アプリの取得に失敗しました。");
    await response.arrayBuffer();
  }));
  url.searchParams.set(REFRESH_PARAM, Date.now().toString(36));
  beforeReload?.();
  location.replace(url.href);
}

export function mountAppUpdate(root, { beforeReload } = {}) {
  if (!root) return;
  const current = readRelease({
    version: document.querySelector('meta[name="app-version"]')?.content,
    build: document.querySelector('meta[name="app-build"]')?.content,
  });
  root.innerHTML = `<div class="app-update">
    <div class="app-update-row">
      <span class="app-update-version"></span>
      <button type="button" class="app-update-check">
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M20 4v5h-5M4 20v-5h5"/><path d="M5.4 9a7.2 7.2 0 0 1 12-4L20 8M4 16l2.6 3a7.2 7.2 0 0 0 12-4"/></svg>
        アプリを更新
      </button>
    </div>
    <div class="app-update-feedback"><span role="status" aria-live="polite"></span>
      <button type="button" class="app-update-force" hidden>再読み込み</button>
    </div>
  </div>`;
  const version = root.querySelector(".app-update-version");
  version.textContent = "v" + current.version;
  version.setAttribute("aria-label", "アプリのバージョン " + current.version);
  version.title = current.build === "source" ? version.textContent : version.textContent + " · " + current.build;
  const check = root.querySelector(".app-update-check");
  const force = root.querySelector(".app-update-force");
  const status = root.querySelector('[role="status"]');
  const url = new URL(location.href);
  if (url.searchParams.has(REFRESH_PARAM)) {
    url.searchParams.delete(REFRESH_PARAM);
    history.replaceState(history.state, "", url.href);
    status.textContent = "アプリを読み込み直しました。";
  }

  async function update(forceReload) {
    if (check.disabled) return;
    check.disabled = true;
    force.hidden = true;
    status.textContent = "更新を確認中…";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const manifest = new URL("./version.json", document.baseURI);
      manifest.searchParams.set("check", Date.now().toString(36));
      const response = await fetch(manifest, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("更新情報を取得できませんでした。");
      const latest = readRelease(await response.json());
      if (!forceReload && latest.version === current.version && latest.build === current.build) {
        status.textContent = "最新版です。";
        force.hidden = false;
        return;
      }
      status.textContent = "v" + latest.version + " を読み込み中…";
      await freshPage(controller.signal, forceReload || current.build === "source", beforeReload);
    } catch {
      status.textContent = "更新できませんでした。通信を確認して再試行してください。";
    } finally {
      clearTimeout(timeout);
      check.disabled = false;
    }
  }
  check.addEventListener("click", () => update(false));
  force.addEventListener("click", () => update(true));
}
