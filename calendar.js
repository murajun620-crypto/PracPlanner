import { CATEGORIES, todayKey } from "./planner.js";

const SOURCE_KEY = "pracplanner.team-calendars.v1";
const TEAM_NAMES = ["部活", "クラブチーム"];
const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
const calendarBase = "https://calendar.google.com";
const dayFormatter = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" });
const pad = (value) => String(value).padStart(2, "0");

function asLocalDate(key) {
  return new Date(key + "T12:00:00");
}

function eventDescription(plan) {
  const name = CATEGORIES.find((item) => item.id === plan.category)?.name ?? "自主練";
  return `${name} · ${plan.minutes}分`;
}

function validCalendarId(value) {
  return typeof value === "string" && /^[^\s@/<>?#&]+@[^\s@/<>?#&]+\.[^\s@/<>?#&]+$/.test(value);
}

function parseCalendarId(input) {
  const value = input.trim();
  if (!value || validCalendarId(value)) return value;
  try {
    const url = new URL(value);
    if (url.origin !== calendarBase || !url.pathname.startsWith("/calendar/")) return null;
    const id = url.searchParams.get("src") || url.searchParams.get("cid");
    if (!id) return null;
    if (validCalendarId(id)) return id;
    const decoded = atob(id.replace(/-/g, "+").replace(/_/g, "/"));
    return validCalendarId(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function loadTeams() {
  try {
    const ids = JSON.parse(localStorage.getItem(SOURCE_KEY) || "[]");
    return TEAM_NAMES.map((_, index) => validCalendarId(ids?.[index]) ? ids[index] : "");
  } catch {
    return ["", ""];
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, onClick) {
  const control = el("button", className, label);
  control.type = "button";
  control.addEventListener("click", onClick);
  return control;
}

function externalLink(text, url) {
  const link = el("a", "pp-cal-link", text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function teamCalendarUrl(ids) {
  const url = new URL("/calendar/embed", calendarBase);
  url.search = new URLSearchParams({
    mode: "AGENDA", hl: "ja", ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    showTitle: "0", showPrint: "0", showTabs: "0", showCalendars: "0"
  }).toString();
  for (const id of new Set(ids.filter(Boolean))) url.searchParams.append("src", id);
  return url.href;
}

function renderTeams(panel) {
  let ids = loadTeams();
  function draw(message = "") {
    const title = el("h2", "", "チームの予定");
    const header = el("div", "pp-cal-heading");
    const connected = ids.some(Boolean);
    const details = el("details", "pp-cal-settings");
    const setup = el("summary", "pp-cal-small-btn", connected ? "連携設定" : "カレンダーを連携");
    const form = el("form", "pp-cal-form");
    details.append(setup, form);
    const help = el("p", "pp-cal-muted", "パソコンのGoogleカレンダーで「設定と共有」→「カレンダーの統合」を開き、カレンダーIDをコピーしてください。");
    form.append(help);
    const inputs = TEAM_NAMES.map((name, index) => {
      const label = el("label", "", `${name}のカレンダーID`);
      const input = el("input");
      input.type = "text";
      input.placeholder = "カレンダーID または 共有URL";
      input.value = ids[index];
      input.autocomplete = "off";
      input.autocapitalize = "off";
      input.spellcheck = false;
      input.addEventListener("input", () => input.setCustomValidity(""));
      label.append(input);
      form.append(label);
      return input;
    });
    const submit = el("button", "pp-cal-btn", "設定を保存");
    submit.type = "submit";
    form.append(submit);
    header.append(title);
    const content = [header];
    if (connected) {
      const url = teamCalendarUrl(ids);
      const iframe = el("iframe", "pp-cal-frame");
      iframe.title = "Googleカレンダーのチーム練習予定";
      iframe.src = url;
      iframe.loading = "lazy";
      iframe.referrerPolicy = "no-referrer";
      content.push(iframe, externalLink("Googleカレンダーで開く ↗", url),
        el("p", "pp-cal-muted", "非公開の予定を見るには、共有されたGoogleアカウントでログインしてください。"));
    } else {
      content.push(el("p", "pp-cal-muted", "部活やクラブチームのGoogleカレンダーをここで確認できます。"));
    }
    const status = el("span", "pp-cal-status", message);
    status.setAttribute("role", "status");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const next = inputs.map((input) => parseCalendarId(input.value));
      const invalid = next.indexOf(null);
      if (invalid !== -1) {
        inputs[invalid].setCustomValidity("GoogleのカレンダーIDか、カレンダーの共有URLを入力してください。");
        inputs[invalid].reportValidity();
        return;
      }
      try {
        localStorage.setItem(SOURCE_KEY, JSON.stringify(next));
      } catch {
        status.textContent = "設定を保存できませんでした。ブラウザーのストレージ設定を確認してください。";
        return;
      }
      ids = next;
      draw("設定を保存しました。");
      panel.querySelector("summary").focus();
    });
    panel.replaceChildren(...content, details, status);
  }
  draw();
}

export function mountCalendar(root, { plans = [], selectedDate, onAddPlan, onSelectDate } = {}) {
  const today = todayKey();
  let selected = selectedDate || today;
  const calendar = el("section", "pp-cal-card");
  const dayPlans = el("section", "pp-cal-card");
  const teams = el("section", "pp-cal-card pp-cal-teams");
  const layout = el("div", "pp-cal");
  layout.append(calendar, dayPlans, teams);
  root.replaceChildren(layout);

  function select(key, focusSelector) {
    selected = key;
    drawCalendar();
    drawDay();
    if (focusSelector) calendar.querySelector(focusSelector)?.focus();
    onSelectDate?.(key);
  }

  function moveMonth(offset) {
    const date = asLocalDate(selected);
    const last = new Date(date.getFullYear(), date.getMonth() + offset + 1, 0, 12);
    last.setDate(Math.min(date.getDate(), last.getDate()));
    select(todayKey(last), offset < 0 ? ".pp-cal-prev" : ".pp-cal-next");
  }

  function drawCalendar() {
    const cursor = asLocalDate(selected);
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1, 12);
    const last = new Date(year, month + 1, 0, 12);
    const monthPlans = plans.filter((plan) => plan.date.startsWith(selected.slice(0, 7)));
    const counts = new Map();
    for (const plan of monthPlans) counts.set(plan.date, (counts.get(plan.date) || 0) + 1);
    const title = el("h2", "", `${year}年${month + 1}月`);
    const nav = el("div", "pp-cal-controls");
    const prev = button("‹", "pp-cal-arrow pp-cal-prev", () => moveMonth(-1));
    const next = button("›", "pp-cal-arrow pp-cal-next", () => moveMonth(1));
    prev.setAttribute("aria-label", "前の月");
    next.setAttribute("aria-label", "次の月");
    nav.append(prev, button("今日", "pp-cal-today-btn", () => select(today, ".pp-cal-today-btn")), next);
    const heading = el("div", "pp-cal-heading");
    heading.append(title, nav);
    const grid = el("div", "pp-cal-grid");
    for (const weekday of WEEKDAYS) grid.append(el("span", "pp-cal-weekday", weekday));
    const startOffset = (first.getDay() + 6) % 7;
    for (let index = 0; index < startOffset; index++) grid.append(el("span"));
    for (let day = 1; day <= last.getDate(); day++) {
      const key = `${year}-${pad(month + 1)}-${pad(day)}`;
      const count = counts.get(key) || 0;
      const cell = button(String(day), "pp-cal-cell", () => select(key, '.pp-cal-cell[aria-pressed="true"]'));
      cell.setAttribute("aria-pressed", String(key === selected));
      cell.setAttribute("aria-label", `${month + 1}月${day}日、自主練${count}件`);
      if (key === today) cell.setAttribute("aria-current", "date");
      if (count) cell.classList.add("pp-cal-has-plan");
      grid.append(cell);
    }
    const footer = el("div", "pp-cal-footer");
    footer.append(el("span", "pp-cal-key", `自主練 ${monthPlans.length}件`));
    calendar.replaceChildren(heading, grid, footer);
  }

  function drawDay() {
    const items = plans.filter((plan) => plan.date === selected)
      .sort((a, b) => a.time.localeCompare(b.time, "ja") || a.title.localeCompare(b.title, "ja"));
    const heading = el("div", "pp-cal-heading");
    heading.append(el("h2", "", `${dayFormatter.format(asLocalDate(selected))}の自主練`));
    if (onAddPlan) heading.append(button("＋ 計画を追加", "pp-cal-small-btn", () => onAddPlan(selected)));
    dayPlans.replaceChildren(heading);
    if (!items.length) dayPlans.append(el("p", "pp-cal-muted", "この日の自主練はまだありません。"));
    for (const plan of items) {
      const row = el("article", "pp-cal-event");
      const meta = el("p", "pp-cal-event-meta", `${plan.time || "時間未定"}　·　${eventDescription(plan)}${plan.done ? "　·　達成済み" : ""}`);
      row.append(meta, el("h3", "", plan.title));
      dayPlans.append(row);
    }
  }

  drawCalendar();
  drawDay();
  renderTeams(teams);
}
