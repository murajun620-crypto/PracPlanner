import { categoryName, getStats, periodRange, todayKey } from "./planner.js";
import { esc, icon, practiceVideoButton } from "./ui.js";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

function asDate(key) {
  return new Date(key + "T12:00:00");
}

function datesWithin(start, end) {
  const dates = [];
  const cursor = asDate(start);
  while (todayKey(cursor) <= end) {
    dates.push(todayKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function shortDate(key) {
  const date = asDate(key);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function rangeTitle(start, end, monthly) {
  const first = asDate(start);
  if (monthly) return `${first.getFullYear()}年 ${first.getMonth() + 1}月`;
  const last = asDate(end);
  if (first.getFullYear() !== last.getFullYear()) {
    return `${first.getFullYear()}年${shortDate(start)} – ${last.getFullYear()}年${shortDate(end)}`;
  }
  return `${shortDate(start)} – ${shortDate(end)}`;
}

function calendarGrid(days, selected, grouped, today) {
  const offset = (asDate(days[0]).getDay() + 6) % 7;
  const weekdayLabels = ["月", "火", "水", "木", "金", "土", "日"];
  const cells = days.map(key => {
    const records = grouped.get(key) || [];
    const shown = records.slice(0, 3);
    const remaining = records.length - shown.length;
    const label = [shortDate(key), `${records.length}件の練習`, ...shown.map(p => p.time || "時刻未定")];
    if (remaining) label.push(`ほか${remaining}件`);
    return `<button type="button" class="pv-cell" data-action="pick-date" data-date="${key}"
      aria-pressed="${key === selected}" aria-label="${esc(label.join("、"))}"${key === today ? ' aria-current="date"' : ""}>
      <span class="pv-number">${asDate(key).getDate()}</span>
      ${shown.map(p => `<span class="pv-cell-time${p.time ? "" : " pv-unscheduled"}">${esc(p.time || "未定")}</span>`).join("")}
      ${remaining ? `<span class="pv-extra">+${remaining}</span>` : ""}
    </button>`;
  });
  return `<div class="pv-calendar" role="group" aria-label="日付を選ぶ">
    ${weekdayLabels.map(day => `<span class="pv-weekday" aria-hidden="true">${day}</span>`).join("")}
    ${'<span aria-hidden="true"></span>'.repeat(offset)}${cells.join("")}
  </div>`;
}

function practiceRow(practice) {
  const title = esc(practice.title);
  const id = esc(practice.id);
  const category = esc(categoryName(practice.category));
  return `<li class="pv-practice${practice.done ? " pv-done" : ""}">
    <button type="button" class="pv-check" data-action="toggle" data-id="${id}"
      aria-pressed="${practice.done}" aria-label="${title}の実施記録">${practice.done ? icon("check", 16) : ""}</button>
    <div class="pv-practice-detail">
      <strong>${title}</strong>
      <span class="pv-meta"><span>${category}</span><span>${icon("clock", 13)}${esc(practice.time || "時刻未定")} · ${esc(practice.minutes)}分</span></span>
      ${practiceVideoButton(practice)}
    </div>
    <button type="button" class="pv-edit" data-action="edit" data-id="${id}" aria-label="${title}を編集">${icon("edit", 16)}</button>
  </li>`;
}

function daySection(key, records, today) {
  const label = `${shortDate(key)}（${WEEKDAYS[asDate(key).getDay()]}）`;
  return `<section class="pv-day">
    <header class="pv-day-head">
      <h3><time datetime="${key}">${label}</time>${key === today ? '<span class="pv-today-label">今日</span>' : ""}</h3>
      <button type="button" class="pv-add" data-action="add" data-date="${key}" aria-label="${label}に練習を追加">${icon("plus", 15)} 練習を追加</button>
    </header>
    ${records?.length ? `<ul class="pv-practices">${records.map(practiceRow).join("")}</ul>` : ""}
  </section>`;
}

export function renderPlanView(practices, { date = todayKey(), mode = "week" } = {}) {
  const monthly = mode === "month";
  const { start, end } = periodRange(date, mode);
  const today = todayKey();
  const days = datesWithin(start, end);
  const grouped = new Map();
  const stats = getStats(practices, start, end);
  for (const record of practices) {
    if (record.date < start || record.date > end) continue;
    if (!grouped.has(record.date)) grouped.set(record.date, []);
    grouped.get(record.date).push(record);
  }
  for (const records of grouped.values()) {
    records.sort((a, b) => (a.time || "24:00").localeCompare(b.time || "24:00") || a.title.localeCompare(b.title, "ja"));
  }

  const unit = monthly ? "月" : "週";
  const otherDays = monthly ? days.filter(key => key !== date && grouped.has(key)) : days;
  const daySections = otherDays.map(key => daySection(key, grouped.get(key), today)).join("");
  return `<div class="pv">
    <section class="panel pv-controls" aria-label="期間の選択と集計">
      <div class="pv-controls-head">
        <div class="pv-tabs" role="group" aria-label="表示期間">
          <button type="button" data-action="period" data-mode="week" aria-pressed="${!monthly}">週間</button>
          <button type="button" data-action="period" data-mode="month" aria-pressed="${monthly}">月間</button>
        </div>
        <button type="button" class="pv-today" data-action="today">今日へ</button>
      </div>
      <div class="pv-range">
        <h2>${rangeTitle(start, end, monthly)}</h2>
        <div class="pv-arrows">
          <button type="button" data-action="shift-period" data-step="-1" aria-label="前の${unit}">${icon("chevron-left", 18)}</button>
          <button type="button" data-action="shift-period" data-step="1" aria-label="次の${unit}">${icon("chevron-right", 18)}</button>
        </div>
      </div>
      <div class="pv-stats">
        <span>練習 <b>${stats.completed}</b> / ${stats.total} 件完了</span>
        <span>達成率 <b>${stats.rate}%</b></span>
      </div>
      <progress class="pv-progress" value="${stats.rate}" max="100" aria-label="期間の達成率">${stats.rate}%</progress>
      ${monthly ? calendarGrid(days, date, grouped, today) : ""}
    </section>
    <section class="panel pv-agenda">
      <h2 class="pv-agenda-heading">${monthly ? "選択日の練習" : "週間スケジュール"}</h2>
      ${monthly ? daySection(date, grouped.get(date), today) : daySections}
    </section>
    ${monthly && daySections ? `<section class="panel pv-agenda"><h2 class="pv-agenda-heading">同じ月のほかの練習</h2>${daySections}</section>` : ""}
  </div>`;
}
