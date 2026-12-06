import { FAMILY_REPO, syncFamily } from "./cloud-sync.js";
import { esc, icon } from "./ui.js";

const key = "courtlog.family.token.v1";
const stampKey = "courtlog.family.last-sync.v1";
const createTokenUrl = "https://github.com/settings/personal-access-tokens/new?name=COURTLOG&target_name=murajun620-crypto&contents=write&expires_in=90";
function stored(storageKey) {
  try { return localStorage.getItem(storageKey) || ""; } catch { return ""; }
}
let token = stored(key);
let lastSync = stored(stampKey);
let message = "";
let status = "idle";
let activeRequest;
let queued = false;
let timer;
let viewChanged = () => {};
let tell = () => {};

export function sharingLabel() {
  if (!token) return "この端末に記録を保存";
  if (status === "busy") return "家族の記録を同期中";
  if (status === "error") return "家族の記録は同期待ち";
  return "家族とクラウド共有中";
}
function refreshStatus() {
  const footer = document.querySelector(".rail-foot");
  if (footer) footer.innerHTML = `<span class="storage-dot"></span>${esc(sharingLabel())}`;
  const panel = document.querySelector("#family-panel");
  if (panel && token) renderSharing(panel.parentElement);
}
async function runSync() {
  if (!token) return;
  if (activeRequest) { queued = true; return; }
  const controller = new AbortController();
  const current = token;
  activeRequest = controller;
  status = "busy"; message = ""; refreshStatus();
  const timeout = setTimeout(()=>controller.abort(),30000);
  try {
    const result = await syncFamily(current,{signal:controller.signal});
    if (token !== current) return;
    lastSync = result.syncedAt;
    try { localStorage.setItem(stampKey,lastSync); } catch {}
    status = "idle";
    if (result.changed) viewChanged();
  } catch (error) {
    if (token !== current) return;
    status = "error";
    message = !navigator.onLine ? "オフラインです。次の接続時に同期します。" : (error.name === "AbortError" ? "通信がタイムアウトしました。もう一度同期してください。" : error.message);
  } finally {
    clearTimeout(timeout);
    activeRequest = undefined;
    refreshStatus();
    if (queued) { queued = false; syncAfterEdit(); }
  }
}
export function syncAfterEdit() {
  clearTimeout(timer);
  if (token) timer = setTimeout(runSync,450);
}
export function initSharing(onChanged, onNotice) {
  viewChanged = onChanged;
  tell = onNotice;
  window.addEventListener("online",syncAfterEdit);
  window.addEventListener("practicechange",syncAfterEdit);
  window.addEventListener("storage",event=>{
    if (event.key === key || event.key === null) {
      activeRequest?.abort();
      token = stored(key); lastSync = stored(stampKey); message = ""; status = "idle";
      viewChanged(); syncAfterEdit();
    }
  });
  document.addEventListener("visibilitychange",()=>{ if (!document.hidden) syncAfterEdit(); });
  setInterval(()=>{ if (!document.hidden && !activeRequest && navigator.onLine) syncAfterEdit(); },45000);
  syncAfterEdit();
}
function lastLabel() {
  return lastSync ? new Date(lastSync).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "初回同期待ち";
}
export function renderSharing(root) {
  const connected = Boolean(token);
  root.innerHTML = `<section id="family-panel" class="panel family-panel">
    <div class="family-icon">${icon("family",26)}</div><h2>親子で練習記録を共有</h2>
    <p>計画・実績・獲得バッジ・練習テンプレートを、家族専用の非公開リポジトリで同期します。部活・クラブのカレンダーは端末ごとに設定できます。</p>
    <div class="family-dest"><small>共有先</small><strong>${esc(FAMILY_REPO)}</strong></div>
    ${connected ? `<div role="status" class="sync-state"><strong>${status === "busy" ? "同期中…" : status === "error" ? "同期待ち" : "共有に接続中"}</strong><small>最終同期　${esc(lastLabel())}</small>${message ? `<p class="form-error">${esc(message)}</p>` : ""}</div>
      <div class="family-actions"><button class="primary-button" id="sync-now" ${status === "busy" ? "disabled" : ""}>今すぐ同期</button><button class="small-button" id="unlink-family">この端末の共有を解除</button></div>` :
      `<ol class="connect-steps"><li>保護者のGitHubアカウントで、この端末用のアクセストークンを発行します。<a href="${createTokenUrl}" target="_blank" rel="noopener noreferrer">GitHubでトークンを作成 ↗</a></li>
      <li>「Only select repositories」で <b>PracPlanner-family</b> を選び、「Contents」を <b>Read and write</b> に設定します。</li>
      <li>発行したトークンを下に入力します。もう一方の端末でも同じ手順で接続してください。</li></ol>
      <form id="family-connect"><label>この端末用のトークン<input type="password" name="token" required autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="github_pat_…"></label>
      <small>接続するとこのブラウザーにトークンを保存し、今ある練習記録も共有します。</small>
      <p class="form-error" role="alert"></p><button type="submit" class="primary-button">家族の記録に接続</button></form>`}
  </section>`;
  if (connected) {
    root.querySelector("#sync-now").onclick = runSync;
    root.querySelector("#unlink-family").onclick = () => {
      try { localStorage.removeItem(key); localStorage.removeItem(stampKey); }
      catch { tell("ブラウザーが共有設定の変更を拒否しました"); return; }
      token = ""; lastSync = ""; message = ""; status = "idle";
      activeRequest?.abort(); clearTimeout(timer);
      viewChanged(); tell("この端末の共有を解除しました");
    };
    return;
  }
  const form = root.querySelector("#family-connect");
  form.onsubmit = async event => {
    event.preventDefault();
    const input = form.elements.token;
    const candidate = input.value.trim();
    const errorBox = form.querySelector(".form-error");
    if (!candidate.startsWith("github_pat_")) {
      errorBox.textContent = "GitHubのfine-grained personal access tokenを入力してください。"; return;
    }
    const submit = form.querySelector("button");
    submit.disabled = true; submit.textContent = "接続しています…";
    errorBox.textContent = "";
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),30000);
    try {
      const result = await syncFamily(candidate,{signal:controller.signal});
      localStorage.setItem(key,candidate);
      token = candidate; lastSync = result.syncedAt; status = "idle"; message = "";
      localStorage.setItem(stampKey,lastSync);
      input.value = "";
      viewChanged(); tell("家族の記録に接続しました");
    } catch (error) {
      errorBox.textContent = error.name === "AbortError" ? "接続がタイムアウトしました。もう一度お試しください。" : error.message;
    } finally {
      clearTimeout(timeout);
      submit.disabled = false; submit.textContent = "家族の記録に接続";
    }
  };
}
