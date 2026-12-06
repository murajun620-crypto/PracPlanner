import { todayKey } from "./planner.js";
import { calendarRange, renderCalendarView } from "./calendar-views.js";
import { readGoogleEvents } from "./google-events.js";
import { isFamilyReadKey, readFamilyCalendarEvents } from "./family-calendar-events.js";
import { authorizeCalendar, clearCalendarAccess, getCalendarAccessToken, prepareCalendarSignIn } from "./google-calendar-auth.js";
import { calendarDefaults } from "./calendar-defaults.js";
import { esc, icon } from "./ui.js";

const sourceKey = "pracplanner.team-calendars.v1";
const settingsKey = "pracplanner.team-calendar-settings.v2";
const modeKey = "pracplanner.team-calendar-view.v1";
const teamNames = ["部活", "クラブチーム"];
const modes = ["month", "week", "day"];
const refreshInterval = 5 * 60 * 1000;
const googleOrigin = "https://calendar.google.com";

function readSetting(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function validId(value) {
  return typeof value === "string" && /^[^\s@/<>?&]+@[^\s@/<>?#&]+\.[^\s@/<>?#&]+$/.test(value);
}

export function parseCalendarId(input) {
  const value = input.trim();
  if (!value || validId(value)) return value;
  try {
    const url = new URL(value);
    if (url.origin !== googleOrigin || !url.pathname.startsWith("/calendar/")) return null;
    const publicFeed = url.pathname.match(/^\/calendar\/ical\/([^/]+)\/public\/basic\.ics$/);
    if (publicFeed) {
      const id = decodeURIComponent(publicFeed[1]);
      return validId(id) ? id : null;
    }
    const id = url.searchParams.get("src") || url.searchParams.get("cid");
    if (!id) return null;
    if (validId(id)) return id;
    const decoded = atob(id.replace(/-/g, "+").replace(/_/g, "/"));
    return validId(decoded) ? decoded : null;
  } catch { return null; }
}

function loadSettings() {
  let config, oldIds;
  try { config = JSON.parse(readSetting(settingsKey)); } catch {}
  try { oldIds = JSON.parse(readSetting(sourceKey)); } catch {}
  const ids = config?.ids ?? oldIds;
  return {
    ids: teamNames.map((_, i) => validId(ids?.[i]) ? ids[i] : ""),
    method: ["public", "login", "family"].includes(config?.method)
      ? config.method : calendarDefaults.workerOrigin ? "family" : calendarDefaults.apiKey ? "public" : "login",
    apiKey: typeof config?.apiKey === "string" ? config.apiKey : "",
    clientId: typeof config?.clientId === "string" ? config.clientId : "",
    familyReadKey: isFamilyReadKey(config?.familyReadKey) ? config.familyReadKey : ""
  };
}

function googleUrl(ids) {
  const url = new URL("/calendar/embed", googleOrigin);
  url.search = new URLSearchParams({hl:"ja", mode:"AGENDA", ctz:Intl.DateTimeFormat().resolvedOptions().timeZone});
  for (const id of new Set(ids.filter(Boolean))) url.searchParams.append("src", id);
  return url.href;
}

function sourceList(config) {
  return config.ids.map((id, sourceIndex) => ({id, name:teamNames[sourceIndex], sourceIndex})).filter(source => source.id);
}

function moveDate(selected, mode, direction) {
  const date = new Date(selected + "T12:00:00");
  if (mode === "month") {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + direction);
    const last = new Date(date);
    last.setMonth(last.getMonth() + 1, 0);
    date.setDate(Math.min(day, last.getDate()));
  } else {
    date.setDate(date.getDate() + direction * (mode === "week" ? 7 : 1));
  }
  return todayKey(date);
}

function renderSettings(panel, config, save) {
  panel.innerHTML = `<summary class="team-summary">
    ${icon("calendar",16)}<span class="team-title">Googleカレンダー連携</span>
    <span class="team-brief" aria-live="polite"></span>${icon("chevron-right",15)}
  </summary><div class="team-content">
    <div class="team-status" role="status" aria-live="polite"></div>
    <div class="team-actions"></div>
    <details class="pp-cal-settings"><summary class="pp-cal-small-btn">${icon("calendar",15)} ${config.ids.some(Boolean) || config.familyReadKey ? "連携設定" : "カレンダーを連携"}</summary>
    <form class="pp-cal-form">
      <label>予定の読み取り方法<select name="method">
        ${calendarDefaults.workerOrigin || config.method === "family" ? '<option value="family">家族用の閲覧キーで読む</option>' : ""}
        <option value="login">Googleにログインして読む（非公開・限定共有）</option><option value="public">公開カレンダーを読む</option>
      </select></label>
      <label class="team-family">家族用カレンダー閲覧キー<input type="password" name="familyReadKey" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="43">
        <small>この端末用のキーを初回だけ登録すると、登録済みの部活・クラブの予定を再ログインせずに表示できます。</small></label>
      <div class="team-id-fields">
      <p class="pp-cal-muted">Googleカレンダーの「設定と共有」→「カレンダーの統合」でIDを確認できます。</p>
      ${teamNames.map((name,i)=>`<label>${name}のカレンダーID<input name="source${i}" value="${esc(config.ids[i])}" placeholder="カレンダーID または 共有URL" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`).join("")}</div>
      <label class="team-public">Google Calendar APIキー<input type="password" name="apiKey" autocomplete="off" spellcheck="false">
        <small>${calendarDefaults.apiKey ? "空欄でアプリに設定済みのキーを使用します。" : "公開予定の読み取りに使います。Google CloudでGoogle Calendar APIを有効にしたキーを入力してください。"}</small></label>
      <div class="team-private"><label>OAuthクライアントID<input name="clientId" placeholder="…apps.googleusercontent.com" autocomplete="off" spellcheck="false" autocapitalize="off">
        <small>${calendarDefaults.clientId ? "空欄でアプリに設定済みのクライアントIDを使用します。" : "Google Cloudで作成したウェブ用クライアントIDを入力します。"} 保存したら「Googleに接続」で、予定が見えるアカウントを選んでください。</small></label>
        <details class="team-setup-guide"><summary>クライアントIDの作り方</summary>
          <ol><li>Google Cloudでプロジェクトを選び、<a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener noreferrer">Google Calendar API</a> を有効にします。</li>
          <li>Google Auth Platformで同意画面を設定し、「データアクセス」で予定の閲覧権限 <code>https://www.googleapis.com/auth/calendar.events.readonly</code> を追加します。外部向けのテスト中は、利用する家族のGoogleアカウントをテストユーザーに追加します。</li>
          <li><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">クライアント</a>で「ウェブ アプリケーション」を作成し、「承認済みのJavaScript生成元」に <code>${esc(location.origin)}</code> を登録します。</li>
          <li>発行されたクライアントIDを上の欄に貼り付けます。</li></ol>
        </details></div>
      <p class="pp-cal-muted">自主練はアプリ内で管理します。Google側の予定は読み取り専用です。
        <a href="https://github.com/murajun620-crypto/PracPlanner#googleカレンダーを読み取るための初期設定" target="_blank" rel="noopener noreferrer">初期設定の手順 ↗</a></p>
      <p role="alert" class="form-error"></p><button type="submit" class="pp-cal-btn">設定を保存</button>
    </form></details></div>`;
  if (config.method !== "family" && config.ids.some(Boolean)) {
    const original = document.createElement("details");
    original.className = "team-original";
    original.innerHTML = "<summary>Googleの元の予定表を表示</summary><p class='pp-cal-muted'>ここにはGoogleで閲覧できる予定が表示されます。非公開の予定を自主練と一緒に表示するには、アプリでもGoogleに接続してください。</p>";
    original.addEventListener("toggle", () => {
      if (!original.open || original.querySelector("iframe")) return;
      const frame = document.createElement("iframe");
      frame.title = "Googleカレンダーの部活・クラブ予定";
      frame.referrerPolicy = "no-referrer";
      frame.src = googleUrl(config.ids);
      original.append(frame);
    });
    panel.querySelector(".team-content").append(original);
  }
  const form = panel.querySelector("form");
  form.elements.method.value = config.method;
  form.elements.apiKey.value = config.apiKey;
  form.elements.clientId.value = config.clientId;
  form.elements.familyReadKey.value = config.familyReadKey;
  function showMethod() {
    const method = form.elements.method.value;
    panel.querySelector(".team-family").hidden = method !== "family";
    panel.querySelector(".team-id-fields").hidden = method === "family";
    panel.querySelector(".team-public").hidden = method !== "public";
    panel.querySelector(".team-private").hidden = method !== "login";
  }
  showMethod();
  form.elements.method.onchange = showMethod;
  form.onsubmit = event => {
    event.preventDefault();
    const method = form.elements.method.value;
    const nextIds = method === "family" ? config.ids : teamNames.map((_, i) => parseCalendarId(form.elements["source"+i].value));
    const invalid = nextIds.indexOf(null);
    const message = form.querySelector(".form-error");
    message.textContent = "";
    if (invalid >= 0) {
      message.textContent = `${teamNames[invalid]}のカレンダーIDまたはGoogleの共有URLを確認してください。`;
      form.elements["source"+invalid].focus();
      return;
    }
    const clientId = form.elements.clientId.value.trim();
    if (method === "login" && clientId && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
      message.textContent = "Google Cloudのウェブ用OAuthクライアントIDを入力してください。";
      form.elements.clientId.focus();
      return;
    }
    const familyReadKey = form.elements.familyReadKey.value.trim();
    if (method === "family" && familyReadKey && !isFamilyReadKey(familyReadKey)) {
      message.textContent = "この端末用のカレンダー閲覧キーを確認してください。";
      form.elements.familyReadKey.focus();
      return;
    }
    const next = {ids:nextIds, method, apiKey:form.elements.apiKey.value.trim(), clientId,
      familyReadKey: method === "family" ? familyReadKey : config.familyReadKey};
    try { localStorage.setItem(settingsKey, JSON.stringify(next)); }
    catch { message.textContent = "連携設定を保存できませんでした。ブラウザーの保存設定を確認してください。"; return; }
    // After the v2 settings exist, the v1 entry is no longer needed (including removed IDs).
    try { localStorage.removeItem(sourceKey); } catch {}
    save(next);
    panel.querySelector("summary").focus();
  };
}

export function mountCalendar(root, {plans = [], selectedDate, onAddPlan, onSelectDate, onEditPlan} = {}) {
  let selected = selectedDate || todayKey();
  const savedMode = readSetting(modeKey);
  let mode = modes.includes(savedMode) ? savedMode : "month";
  let config = loadSettings();
  let request, loading = false, disposed = false, authBusy = false;
  let authReady = false, authError = "", feedback = "";
  let loadedRange = null, errors = [], events = [], lastRead = 0;
  let authGeneration = 0;
  let needsAttention = false;

  root.innerHTML = '<div class="pp-cal"><details class="pp-cal-card pp-cal-teams"></details><div class="team-view"></div></div>';
  const view = root.querySelector(".team-view");
  const panel = root.querySelector(".pp-cal-teams");
  const clientId = () => config.clientId || calendarDefaults.clientId;
  const apiKey = () => config.apiKey || calendarDefaults.apiKey;
  const authToken = () => config.method === "login" && clientId() ? getCalendarAccessToken(clientId()) : "";
  const hasSource = () => config.method === "family" || config.ids.some(Boolean);
  function canRead() {
    if (config.method === "family") return Boolean(calendarDefaults.workerOrigin && config.familyReadKey);
    return hasSource() && Boolean(config.method === "public" ? apiKey() : authToken());
  }

  function setDate(date) {
    selected = date;
    onSelectDate?.(date);
    update();
  }
  function paint() {
    let emptyText = "予定はありません。";
    if (loading) emptyText = "Googleの予定を読み込み中です。";
    else if (errors.length || (hasSource() && canRead() && !lastRead)) emptyText = "表示できる予定はありません。Google連携の状態を確認してください。";
    renderCalendarView(view, {
      selected, mode, plans, events, emptyText,
      onSelect:setDate, onAdd:onAddPlan, onEdit:onEditPlan,
      onNavigate:direction => setDate(moveDate(selected, mode, direction)),
      onToday:() => setDate(todayKey()),
      onMode:next => {
        if (!modes.includes(next) || next === mode) return;
        mode = next;
        try { localStorage.setItem(modeKey, next); } catch {}
        update();
      }
    });
  }
  function cancel() {
    request?.abort();
    request = undefined;
    loading = false;
  }
  function resetResults() {
    cancel();
    loadedRange = null; events = []; errors = []; lastRead = 0;
  }
  function status() {
    const names = sourceList(config).map(source => source.name);
    const familyMode = config.method === "family";
    const calendarLabel = familyMode ? "Googleカレンダー" : names.join("・");
    const hasToken = Boolean(authToken());
    const needsLogin = names.length && config.method === "login" && clientId() && !hasToken;
    const readyToRead = canRead();
    const problem = Boolean(authError || errors.length);
    const attention = problem || (hasSource() && !readyToRead);
    let label = "接続中";
    let message = feedback;
    if (!hasSource()) {
      label = "未設定";
      message ||= "部活・クラブを連携すると、自主練と同じカレンダーに予定が表示されます。";
    } else if (loading) {
      label = "読み込み中";
      message = `${calendarLabel}の予定を読み込み中…`;
    } else if (problem) {
      label = "要確認";
      message = authError;
    } else if (needsLogin) {
      label = "要ログイン";
      message = "予定を共有されたGoogleアカウントで接続してください。";
    } else if (!readyToRead) {
      label = "要設定";
      if (familyMode) {
        message = calendarDefaults.workerOrigin
          ? "この端末の家族用カレンダー閲覧キーを登録してください。"
          : "家族用カレンダーの中継が未設定です。";
      } else {
        message = config.method === "public" ? "IDを登録済みです。部員や家族だけに共有されている場合は「非公開カレンダーを接続」を選んでください。一般公開の予定にはAPIキーを使います。" : "IDを登録済みです。OAuthクライアントIDを保存すると、予定が見えるGoogleアカウントで接続できます。";
      }
    } else if (lastRead) {
      label = "連携済み";
      message = `${calendarLabel}の予定を反映しました。最終更新 ${new Date(lastRead).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})}`;
    }
    const brief = panel.querySelector(".team-brief");
    if (brief.textContent !== label) brief.textContent = label;
    brief.classList.toggle("team-attention", attention);
    if (attention && !needsAttention) panel.open = true;
    needsAttention = attention;
    const info = panel.querySelector(".team-status");
    info.replaceChildren();
    if (message) info.append(document.createTextNode(message));
    for (const error of errors) {
      const line = document.createElement("p");
      line.className = "form-error";
      line.textContent = (error.calendarName ? error.calendarName + "　" : "") + error.message;
      info.append(line);
    }
    const actions = panel.querySelector(".team-actions");
    const offerLoginSetup = !familyMode && names.length && !needsLogin && !hasToken &&
      (!readyToRead || errors.some(error => error.status === 403 || error.status === 404));
    const offerFamilySetup = calendarDefaults.workerOrigin && (!familyMode || !readyToRead || errors.some(error => error.status === 401));
    actions.innerHTML = `${needsLogin ? `<button class="pp-cal-btn" type="button" data-cal="login" ${authBusy || (!authReady && !authError) ? "disabled" : ""}>${authError && !authReady ? "Google接続を再試行" : "Googleに接続"}</button>` : ""}
      ${offerLoginSetup ? '<button class="pp-cal-btn" type="button" data-cal="login-setup">非公開カレンダーを接続</button>' : ""}
      ${offerFamilySetup ? '<button class="pp-cal-btn" type="button" data-cal="family-setup">家族用の閲覧キーを登録</button>' : ""}
      ${readyToRead ? `<button class="pp-cal-small-btn" type="button" data-cal="refresh" ${loading ? "disabled" : ""}>予定を更新</button>` : ""}
      ${hasToken ? '<button class="pp-cal-small-btn" type="button" data-cal="disconnect">Google接続を解除</button>' : ""}
      ${!familyMode && names.length ? `<a class="pp-cal-link" href="${esc(googleUrl(config.ids))}" target="_blank" rel="noopener noreferrer">Googleで元の予定表を開く ↗</a>` : ""}`;
  }
  async function prepareLogin() {
    const generation = ++authGeneration;
    authReady = false; authError = "";
    if (config.method !== "login" || !clientId() || !config.ids.some(Boolean)) return;
    try {
      await prepareCalendarSignIn();
      if (disposed || generation !== authGeneration) return;
      authReady = true;
    } catch {
      if (disposed || generation !== authGeneration) return;
      authError = "Googleの接続画面を準備できませんでした。通信を確認して再試行してください。";
    }
    status();
  }
  async function update(force = false) {
    const range = calendarRange(selected, mode);
    const token = authToken();
    if (!canRead()) {
      resetResults(); paint(); status(); return;
    }
    const contained = loadedRange && range.start >= loadedRange.start && range.end <= loadedRange.end;
    if (!force && contained && (loading || Date.now() - lastRead < refreshInterval)) {
      paint(); status(); return;
    }
    cancel();
    if (!contained) events = [];
    errors = []; feedback = ""; loading = true;
    loadedRange = range;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 25000);
    paint(); status();
    try {
      const signal = controller.signal;
      const result = config.method === "family"
        ? await readFamilyCalendarEvents({origin:calendarDefaults.workerOrigin, readKey:config.familyReadKey, ...range, signal})
        : await readGoogleEvents({calendars:sourceList(config), ...range,
          apiKey:config.method === "public" ? apiKey() : "", accessToken:token, signal});
      if (disposed || request !== controller) return;
      events = result.events; errors = result.errors; lastRead = Date.now();
      if (token && errors.some(e => e.status === 401)) {
        clearCalendarAccess(); events = []; lastRead = 0;
      }
    } catch {
      if (disposed || request !== controller) return;
      errors = [{message:"Googleの予定を取得できませんでした。「予定を更新」で再試行してください。"}];
      events = []; lastRead = 0;
    } finally {
      clearTimeout(timeout);
      if (!disposed && request === controller) {
        request = undefined; loading = false; paint(); status();
      }
    }
  }
  function buildSettings() {
    panel.open = !canRead();
    renderSettings(panel, config, next => {
      if (next.method !== config.method || next.clientId !== config.clientId || !next.ids.some(Boolean)) clearCalendarAccess();
      config = next;
      authBusy = false;
      feedback = "設定を保存しました。";
      resetResults(); buildSettings(); prepareLogin(); update();
    });
  }
  panel.addEventListener("click", async event => {
    const action = event.target.closest("[data-cal]")?.dataset.cal;
    if (action === "login-setup" || action === "family-setup") {
      const form = panel.querySelector("form");
      panel.querySelector(".pp-cal-settings").open = true;
      const family = action === "family-setup";
      form.elements.method.value = family ? "family" : "login";
      form.elements.method.dispatchEvent(new Event("change"));
      form.elements[family ? "familyReadKey" : "clientId"].focus();
      return;
    }
    if (action === "refresh") update(true);
    if (action === "disconnect") {
      clearCalendarAccess(); resetResults(); authError = ""; update();
    }
    if (action !== "login" || authBusy) return;
    if (!authReady) { await prepareLogin(); return; }
    const generation = authGeneration;
    authBusy = true; authError = ""; status();
    try {
      await authorizeCalendar(clientId());
      if (disposed || generation !== authGeneration) return;
      panel.open = false;
      await update(true);
    } catch (error) {
      if (!disposed && generation === authGeneration) authError = error.message;
    } finally {
      if (!disposed && generation === authGeneration) { authBusy = false; status(); }
    }
  });
  function refreshIfVisible() {
    if (!document.hidden) update();
  }
  buildSettings(); prepareLogin(); update();
  const timer = setInterval(refreshIfVisible, refreshInterval);
  document.addEventListener("visibilitychange",refreshIfVisible);
  window.addEventListener("online",refreshIfVisible);
  return () => {
    disposed = true; cancel(); clearInterval(timer);
    document.removeEventListener("visibilitychange",refreshIfVisible);
    window.removeEventListener("online",refreshIfVisible);
  };
}
