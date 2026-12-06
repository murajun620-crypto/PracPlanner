import { categoryName, periodRange, todayKey } from "./planner.js";
import { esc, icon, practiceVideoButton } from "./ui.js";

const MODES = { month: "月", week: "週", day: "日" };
const SOURCES = { practice: "自主練", school: "部活", club: "クラブチーム" };
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const atNoon = date => new Date(date + "T12:00:00");

export function calendarRange(selected = todayKey(), mode = "month") {
  if (mode === "day") return { start: selected, end: selected };
  return periodRange(selected, mode);
}

function datesInRange({ start, end }) {
  const days = [];
  const cursor = atNoon(start);
  for (let key = start; key <= end; key = todayKey(cursor)) {
    days.push(key);
    if (key === end) break;
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function dayLabel(key) {
  const date = atNoon(key);
  return `${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAYS[date.getDay()]}）`;
}

function periodLabel({ start, end }, mode) {
  const first = atNoon(start), last = atNoon(end);
  if (mode === "day") return first.getFullYear() + "年" + dayLabel(start);
  if (mode === "month") return `${first.getFullYear()}年${first.getMonth() + 1}月`;
  const startLabel = `${first.getFullYear()}年${first.getMonth() + 1}月${first.getDate()}日`;
  const endYear = first.getFullYear() !== last.getFullYear() ? last.getFullYear() + "年" : "";
  const endMonth = first.getMonth() !== last.getMonth() ? last.getMonth() + 1 + "月" : "";
  return `${startLabel} – ${endYear}${endMonth}${last.getDate()}日`;
}

function practiceEntry(plan) {
  const entry = {
    source: "practice", id: plan.id, title: plan.title,
    youtubeUrl: plan.youtubeUrl,
    startDate: plan.date, endDate: plan.date, startTime: plan.time, endTime: "",
    detail: `${categoryName(plan.category)} · ${plan.minutes}分`, done: plan.done,
  };
  if (plan.time) {
    const start = new Date(plan.date + "T" + plan.time);
    const end = new Date(start.getTime() + plan.minutes * 60000);
    entry.endTime = [end.getHours(), end.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
    // The end instant is exclusive: a plan finishing at midnight belongs to
    // the previous day, while a plan finishing at 00:01 occupies both days.
    entry.endDate = todayKey(new Date(end.getTime() - 1));
  }
  return entry;
}

function timeOrder(entry, day) {
  if (entry.allDay) return -2;
  if (entry.startDate < day) return -1;
  if (!entry.startTime) return 1440;
  return Number(entry.startTime.slice(0, 2)) * 60 + Number(entry.startTime.slice(3));
}

function entriesByDay(days, plans, events) {
  const grouped = new Map(days.map(day => [day, []]));
  const first = days[0], last = days[days.length - 1];
  // Plans may last 24 actual hours, which can span three calendar dates at
  // the start of daylight saving time.
  const earliestPlan = todayKey(new Date(new Date(first + "T00:00:00").getTime() - 24 * 60 * 60000));
  const entries = plans.filter(plan => plan.date >= earliestPlan && plan.date <= last).map(practiceEntry);
  for (const event of events) {
    if (event.sourceIndex !== 0 && event.sourceIndex !== 1) continue;
    entries.push({ ...event, source: event.sourceIndex === 0 ? "school" : "club", title: event.title || "（予定名なし）" });
  }
  for (const entry of entries) {
    if (entry.endDate < first || entry.startDate > last) continue;
    for (const day of days) {
      if (entry.startDate <= day && day <= entry.endDate) grouped.get(day).push(entry);
    }
  }
  for (const [day, items] of grouped) {
    items.sort((a, b) => timeOrder(a, day) - timeOrder(b, day) || a.title.localeCompare(b.title, "ja"));
  }
  return grouped;
}

function timeLabel(entry, day) {
  if (entry.allDay) return "終日";
  if (!entry.startTime) return "時刻未定";
  if (entry.startInstant && entry.startInstant === entry.endInstant) return entry.startTime;
  // For Google events endDate is the last occupied day. Midnight at its far
  // boundary is expressed as 24:00 on that day.
  const midnightBoundary = entry.endTime === "00:00" &&
    (!entry.endInstant || todayKey(new Date(entry.endInstant)) > entry.endDate);
  const end = midnightBoundary ? "24:00" : entry.endTime;
  if (entry.startDate === entry.endDate) return end ? entry.startTime + " – " + end : entry.startTime;
  if (day === entry.startDate) return entry.startTime + "から";
  if (day === entry.endDate && end) return end + "まで";
  return "終日（継続）";
}

function toolbar(mode, range) {
  const buttons = Object.entries(MODES).map(([key, label]) =>
    `<button type="button" data-cv="mode" data-value="${key}" aria-pressed="${key === mode}" aria-label="${label}表示">${label}</button>`
  ).join("");
  return `<div class="cv-toolbar">
    <div class="cv-modes" role="group" aria-label="カレンダーの表示">${buttons}</div>
    <button class="cv-today" type="button" data-cv="today">今日</button>
  </div>
  <div class="cv-period"><h2>${esc(periodLabel(range, mode))}</h2><div class="cv-nav">
    <button type="button" data-cv="navigate" data-value="-1" aria-label="前の${MODES[mode]}">${icon("chevron-left", 18)}</button>
    <button type="button" data-cv="navigate" data-value="1" aria-label="次の${MODES[mode]}">${icon("chevron-right", 18)}</button>
  </div></div>`;
}

function legend() {
  return `<div class="cv-legend" aria-label="予定の区分">${Object.entries(SOURCES).map(([source, label]) =>
    `<span class="cv-source-${source}"><i aria-hidden="true"></i>${label}</span>`).join("")}</div>`;
}

function monthTime(entry, day) {
  if (entry.allDay) return "終日";
  if (entry.startDate < day) return "継続";
  return entry.startTime || "未定";
}

function monthGrid(days, grouped, selected, today) {
  const weekday = atNoon(days[0]).getDay();
  const offset = (weekday + 6) % 7;
  const cells = days.map(day => {
    const items = grouped.get(day);
    const preview = items.slice(0, 3);
    const sample = preview.map(item => `<span class="cv-mini cv-source-${item.source}">
      <span class="cv-mini-time">${esc(monthTime(item, day))}</span><span class="cv-mini-title">${esc(item.title)}</span></span>`).join("");
    const remaining = items.length - preview.length;
    const extra = remaining ? `<span class="cv-mini-more">+${remaining}</span>` : "";
    const descriptions = preview.map(item => `${SOURCES[item.source]} ${timeLabel(item, day)} ${item.title}`);
    if (remaining) descriptions.push(`ほか${remaining}件`);
    const label = `${dayLabel(day)}、${descriptions.join("、") || "予定なし"}`;
    return `<button type="button" class="cv-cell" data-cv="select" data-value="${day}" aria-label="${esc(label)}"
      aria-pressed="${day === selected}"${day === today ? ' aria-current="date"' : ""}>
      <span class="cv-number">${Number(day.slice(-2))}</span>
      <span class="cv-previews" aria-hidden="true">${sample}${extra}</span>
    </button>`;
  });
  return `<div class="cv-grid" role="group" aria-label="日付を選択">
    ${["月", "火", "水", "木", "金", "土", "日"].map(label => `<span class="cv-weekday" aria-hidden="true">${label}</span>`).join("")}
    ${'<span class="cv-pad" aria-hidden="true"></span>'.repeat(offset)}${cells.join("")}
  </div>`;
}

function agendaItem(entry, day, canEdit) {
  const detail = [];
  if (entry.detail && entry.source === "practice") detail.push(entry.detail);
  if (entry.startDate !== entry.endDate) {
    const compact = key => key.slice(0, 4) === day.slice(0, 4)
      ? Number(key.slice(5, 7)) + "/" + Number(key.slice(8))
      : key.replaceAll("-", "/");
    detail.push(compact(entry.startDate) + " – " + compact(entry.endDate));
  }
  const done = entry.source === "practice" && entry.done ? `<span class="cv-done">${icon("check", 12)}完了</span>` : "";
  const edit = canEdit && entry.source === "practice"
    ? `<button type="button" class="cv-edit" data-cv="edit" data-value="${esc(entry.id)}" aria-label="${esc(entry.title)}を編集">${icon("edit", 17)}</button>` : "";
  return `<li class="cv-item cv-source-${entry.source}">
    <div class="cv-item-text"><div class="cv-item-meta"><span class="cv-tag"><i></i>${SOURCES[entry.source]}</span>
      <span class="cv-time">${esc(timeLabel(entry, day))}</span>${done}</div>
      <h4>${esc(entry.title)}</h4>${detail.length ? `<p>${esc(detail.join(" · "))}</p>` : ""}
      ${entry.source === "practice" ? practiceVideoButton(entry) : ""}
    </div>${edit}
  </li>`;
}

function agendaDay(day, items, options, today) {
  const { mode, onEdit, onAdd, emptyText } = options;
  const label = mode === "day" ? "この日の予定" : dayLabel(day);
  const add = onAdd ? `<button type="button" class="cv-add" data-cv="add" data-value="${day}" aria-label="${esc(dayLabel(day))}に自主練を追加">
    ${icon("plus", 15)}<span>自主練を追加</span></button>` : "";
  return `<section class="cv-agenda-day"><div class="cv-agenda-head">
    <h3>${esc(label)}${day === today && mode !== "day" ? '<span class="cv-today-label">今日</span>' : ""}</h3>${add}
  </div>
    ${items.length ? `<ul class="cv-list">${items.map(item => agendaItem(item, day, Boolean(onEdit))).join("")}</ul>`
      : `<p class="cv-empty">${esc(emptyText)}</p>`}
  </section>`;
}

export function renderCalendarView(root, options) {
  const { selected = todayKey(), mode = "month", plans = [], events = [],
    onSelect, onMode, onNavigate, onToday, onAdd, onEdit, emptyText = "予定はありません。" } = options;
  const range = calendarRange(selected, mode);
  const days = datesInRange(range);
  const grouped = entriesByDay(days, plans, events);
  const today = todayKey();
  const agenda = mode === "week" ? days : [selected];
  const view = document.createElement("div");
  view.className = "cv";
  view.innerHTML = `<section class="cv-panel cv-picker">${toolbar(mode, range)}
    ${mode === "month" ? monthGrid(days, grouped, selected, today) : ""}${legend()}</section>
    <div class="cv-panel cv-agenda">${agenda.map(day => agendaDay(day, grouped.get(day), { mode, onEdit, onAdd, emptyText }, today)).join("")}</div>`;

  view.addEventListener("click", event => {
    const control = event.target.closest("button[data-cv]");
    if (!control || !view.contains(control)) return;
    const { cv, value } = control.dataset;
    if (cv === "select") onSelect?.(value);
    else if (cv === "mode") onMode?.(value);
    else if (cv === "navigate") onNavigate?.(Number(value));
    else if (cv === "today") onToday?.();
    else if (cv === "add") onAdd?.(value);
    else if (cv === "edit") onEdit?.(value);
  });
  const focused = root.contains(document.activeElement) && document.activeElement.closest("button[data-cv]");
  root.replaceChildren(view);
  if (focused) {
    const next = [...view.querySelectorAll("button[data-cv]")].find(button =>
      button.dataset.cv === focused.dataset.cv && button.dataset.value === focused.dataset.value);
    next?.focus({ preventScroll: true });
  }
}
