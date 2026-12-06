import { CATEGORIES, todayKey, periodRange, getPractices, savePractice, togglePractice, deletePractice, getStats, getBadges } from "./planner.js";
import { renderBadgeSpotlight, renderBadgeCollection } from "./badges.js";
import { renderPlanView } from "./plan-view.js";
import { mountCalendar } from "./calendar.js";
import { icon, esc } from "./ui.js";
import { renderSharing, initSharing, syncAfterEdit, sharingLabel } from "./sharing.js";

const routes = {
  home: { title: "ダッシュボード", label: "ホーム", en: "DASHBOARD", icon: "home" },
  plan: { title: "練習プラン", label: "練習プラン", en: "PRACTICE PLAN", icon: "list" },
  calendar: { title: "カレンダー", label: "カレンダー", en: "CALENDAR", icon: "calendar" },
  badges: { title: "バッジコレクション", label: "バッジ", en: "BADGE COLLECTION", icon: "award" },
  sharing: { title: "家族で共有", label: "家族で共有", en: "FAMILY SHARING", icon: "family" }
};
const exercises = [
  { category: "handling", title: "ドリブルハンドリング", minutes: 10, icon: "ball" },
  { category: "shooting", title: "フリースロー練習", minutes: 15, icon: "target" },
  { category: "fitness", title: "フットワーク", minutes: 10, icon: "bolt" }
];
const state = { date: todayKey(), mode: "week", badgeFilter: "all" };
const editor = document.querySelector("#editor");
const page = document.querySelector("#page");
const dow = ["日","月","火","水","木","金","土"];
const parse = key => new Date(key + "T12:00:00");
const route = () => Object.hasOwn(routes, location.hash.slice(1)) ? location.hash.slice(1) : "home";
const cat = id => CATEGORIES.find(x => x.id === id)?.name || "その他";
function offset(key, days) {
  const date = parse(key);
  date.setDate(date.getDate() + days);
  return todayKey(date);
}
function labelDate(key, year = false) {
  const date = parse(key);
  return (year ? date.getFullYear() + "年" : "") + (date.getMonth()+1) + "月" + date.getDate() + "日";
}
function shortDate(key) {
  const date = parse(key);
  return (date.getMonth()+1) + "/" + date.getDate();
}
function periodName(mode) {
  const current = periodRange(todayKey(), mode).start === periodRange(state.date, mode).start;
  return mode === "week" ? (current ? "今週" : "選択週") : (current ? "今月" : "選択月");
}
let noticeTimer;
function notify(text) {
  const notice = document.querySelector("#notice");
  notice.textContent = text;
  notice.classList.add("shown");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove("shown"), 3800);
}
function nav() {
  const selected = route();
  const markup = Object.entries(routes).map(([id,item]) =>
    `<a href="#${id}" class="nav-item${id === selected ? " active" : ""}" ${id === selected ? 'aria-current="page"' : ""}>${icon(item.icon,20)}<span>${item.label}</span></a>`
  ).join("");
  document.querySelector("#side-nav").innerHTML = markup;
  document.querySelector("#mobile-nav").innerHTML = markup;
  document.querySelector(".rail-foot").innerHTML = `<span class="storage-dot"></span>${esc(sharingLabel())}`;
}
function header(section) {
  const item = routes[section];
  const today = todayKey();
  return `<header class="page-head"><div><div class="overline"><i></i>${item.en}</div><h1>${item.title}</h1></div>
    <div class="head-tools"><span class="head-date">${icon("calendar",16)}${labelDate(today,true)}（${dow[parse(today).getDay()]}）</span>
    ${section !== "sharing" ? `<button class="primary-button" data-action="add">${icon("plus",18)} 練習を追加</button>` : ""}</div></header>`;
}
function segment() {
  return `<div class="segmented" aria-label="集計期間">${[["week","週間"],["month","月間"]].map(([id,label]) =>
    `<button data-action="period" data-mode="${id}" aria-pressed="${state.mode === id}" class="${state.mode === id ? "active" : ""}">${label}</button>`).join("")}</div>`;
}
function homeHero(stats, range) {
  return `<section class="hero" aria-label="達成率"><div class="hero-inner">
    <div class="hero-meta"><span class="live-dot"></span> PERFORMANCE <span class="meta-line"></span></div>
    <h2>${periodName(state.mode)}の達成率</h2><div class="hero-rate">${stats.rate}<span>%</span></div>
    <div class="hero-bar"><i style="width:${stats.rate}%"></i></div>
    <div class="hero-caption"><span><strong>${stats.completed}</strong> / ${stats.total} メニュー完了</span><span>${shortDate(range.start)} – ${shortDate(range.end)}</span></div>
  </div></section>`;
}
function tiles(stats, badges) {
  const totalBadges = badges.reduce((sum, b) => sum + b.earned.length, 0);
  const tile = (sym, cls, label, val, unit) => `<div class="metric ${cls}"><span class="metric-icon">${icon(sym,22)}</span><div><div class="metric-label">${label}</div><div class="metric-value">${val}<small>${unit}</small></div></div></div>`;
  return `<div class="metrics">${tile("clipboard","lime","完了した練習",stats.completed,"回")}${tile("timer","orange","実施した時間",stats.completedMinutes,"分")}${tile("award","purple","獲得バッジ",totalBadges,"個")}</div>`;
}
function row(p) {
  return `<div class="practice-row ${p.done ? "is-done" : ""}"><button data-action="toggle" data-id="${esc(p.id)}" class="check-button" aria-label="${esc(p.title)}を${p.done ? "未完了" : "完了"}にする" aria-pressed="${p.done}">${p.done ? icon("check",15) : ""}</button>
    <div class="row-info"><strong>${esc(p.title)}</strong><small>${esc(cat(p.category))}<span>·</span>${p.time ? esc(p.time)+" · " : ""}${p.minutes}分</small></div>
    <button class="icon-button" data-action="edit" data-id="${esc(p.id)}" aria-label="${esc(p.title)}を編集">${icon("edit",16)}</button></div>`;
}
function homePlan(plans) {
  const start = periodRange(state.date,"week").start;
  const dayPlans = plans.filter(p=>p.date === state.date);
  const weekButtons = Array.from({length:7},(_,i)=>{
    const key = offset(start,i);
    const d = parse(key);
    const hasPlan = plans.some(p=>p.date === key);
    return `<button class="week-day${state.date === key ? " selected" : ""}" data-action="pick-date" data-date="${key}" aria-label="${labelDate(key)}" aria-pressed="${state.date === key}">
      <small>${dow[d.getDay()]}</small><b>${d.getDate()}</b><i class="${hasPlan || key === todayKey() ? "marked" : ""}"></i></button>`;
  }).join("");
  return `<section class="panel plan-card">
    <div class="card-head"><div><div class="card-label"><span></span> TRAINING PLAN</div><h2>練習スケジュール</h2></div>
      <a class="text-link" href="#plan">プラン一覧 ${icon("chevron-right",13)}</a></div>
    <div class="week-title"><span>${icon("calendar",15)} ${parse(state.date).getFullYear()}年${parse(state.date).getMonth()+1}月</span>
      <div class="week-arrows"><button class="icon-button" data-action="week-step" data-step="-1" aria-label="前の週">${icon("chevron-left",15)}</button><button class="icon-button" data-action="week-step" data-step="1" aria-label="次の週">${icon("chevron-right",15)}</button></div></div>
    <div class="week-strip">${weekButtons}</div>
    <div class="day-heading"><h3>${state.date === todayKey() ? "今日" : labelDate(state.date)}のメニュー</h3><span>${dayPlans.length} 件</span></div>
    ${dayPlans.length ? dayPlans.map(row).join("") : `<button class="empty-add" data-action="add">${icon("plus",16)} この日に練習を追加</button>`}
    <div class="quick-title">クイック追加</div>
    <div class="quick-list">${exercises.map((ex,i)=>`<button class="quick-row" data-action="template" data-index="${i}"><span class="quick-icon q-${i}">${icon(ex.icon,19)}</span><span class="row-info"><strong>${ex.title}</strong><small>${cat(ex.category)}<span>·</span>${ex.minutes}分</small></span><span class="quick-plus">${icon("plus",15)}</span></button>`).join("")}</div>
    </section>`;
}
function render() {
  const plans = getPractices();
  const section = route();
  document.title = `${routes[section].title} | COURTLOG`;
  nav();
  let content = "";
  if (section === "home") {
    const range = periodRange(state.date,state.mode);
    const stats = getStats(plans,range.start,range.end);
    content = `<div class="section-line"><h2>${icon("activity",18)} パフォーマンス</h2>${segment()}</div>
    ${homeHero(stats,range)}${tiles(stats,getBadges(plans))}
    <div class="dashboard-grid">${homePlan(plans)}${renderBadgeSpotlight(plans)}</div>`;
  } else if (section === "plan") content = renderPlanView(plans,state);
  else if (section === "badges") content = renderBadgeCollection(plans,state.badgeFilter);
  else content = '<div id="mounted"></div>';
  page.innerHTML = header(section) + content;
  if (section === "calendar") mountCalendar(document.querySelector("#mounted"),{
    plans,selectedDate:state.date,onSelectDate:key=>state.date=key,onAddPlan:key=>openEditor({date:key})
  });
  if (section === "sharing") renderSharing(document.querySelector("#mounted"));
}
function shiftPeriod(direction) {
  if (state.mode === "week") state.date = offset(state.date,direction*7);
  else {
    const d = parse(state.date);
    const end = new Date(d.getFullYear(),d.getMonth()+direction+1,0,12);
    end.setDate(Math.min(d.getDate(),end.getDate()));
    state.date = todayKey(end);
  }
}
function openEditor(p = {}) {
  const existing = Boolean(p.id);
  editor.innerHTML = `<form id="practice-form"><div class="dialog-head"><div><div class="card-label"><span></span> PRACTICE PLAN</div><h2 id="editor-title">${existing ? "練習を編集" : "練習を追加"}</h2></div>
    <button type="button" class="icon-button" data-action="close" aria-label="閉じる">${icon("close")}</button></div>
    <label>練習メニュー名<input name="title" value="${esc(p.title)}" maxlength="100" required placeholder="例：ドリブルハンドリング" autofocus></label>
    <label>カテゴリー<select name="category">${CATEGORIES.map(c=>`<option value="${c.id}" ${c.id === p.category ? "selected" : ""}>${c.name}</option>`).join("")}</select></label>
    <label>日付<input type="date" name="date" value="${esc(p.date || state.date)}" required></label>
    <div class="field-grid"><label>開始時刻 <small>任意</small><input type="time" name="time" value="${esc(p.time)}"></label><label>練習時間（分）<input type="number" inputmode="numeric" name="minutes" min="1" max="1440" step="1" value="${esc(p.minutes ?? 10)}" required></label></div>
    <p class="form-error" role="alert"></p>
    <div class="dialog-actions">${existing ? `<button type="button" class="delete-button" data-action="ask-delete">${icon("trash",16)} 削除</button>` : ""}
    <button type="submit" class="primary-button">${icon("check",17)} ${existing ? "変更を保存" : "計画を保存"}</button></div>
    <div class="delete-confirm" hidden><p>この練習を削除しますか？</p><button type="button" class="small-button" data-action="cancel-delete">戻る</button> <button type="button" class="delete-button" data-action="delete" data-id="${esc(p.id)}">削除する</button></div></form>`;
  if (!editor.open) editor.showModal();
  editor.querySelector("form").addEventListener("submit", e=>{
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.target));
    try {
      if (existing && !getPractices().some(item=>item.id === p.id)) throw new Error("ほかの端末で削除された練習です。");
      savePractice({...fields,...(existing ? {id:p.id} : {})});
      state.date = fields.date;
      editor.close();
      render();
      notify(existing ? "練習プランを更新しました" : "練習を計画に追加しました");
      syncAfterEdit();
    } catch (error) { editor.querySelector(".form-error").textContent = error.message; }
  });
}
document.addEventListener("click", e=>{
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const {action,date,mode,step,id,index,filter} = btn.dataset;
  try {
    if (action === "add") return openEditor({date:date || state.date});
    if (action === "edit") {
      const found = getPractices().find(p=>p.id === id);
      if (found) openEditor(found);
      return;
    }
    if (action === "template") return openEditor({...exercises[Number(index)],date:state.date});
    if (action === "close") return editor.close();
    if (action === "ask-delete" || action === "cancel-delete") {
      editor.querySelector(".delete-confirm").hidden = action === "cancel-delete";
      if (action === "ask-delete") editor.querySelector('[data-action="cancel-delete"]').focus();
      return;
    }
    if (action === "delete") {
      deletePractice(id); editor.close(); notify("練習を削除しました"); syncAfterEdit();
    } else if (action === "toggle") {
      const before = getBadges().map(b=>b.earned.length);
      const updated = togglePractice(id);
      const earned = getBadges().find((b,i)=>b.earned.length > before[i]);
      notify(earned ? `${earned.name}・${earned.level.name}を獲得！` : updated.done ? "練習を完了しました" : "未完了に戻しました");
      syncAfterEdit();
    } else if (action === "view-badges") { location.hash = "badges"; return; }
    else if (action === "filter-badges") state.badgeFilter = filter;
    else if (action === "pick-date") state.date = date;
    else if (action === "period") state.mode = mode;
    else if (action === "today") state.date = todayKey();
    else if (action === "shift-period") shiftPeriod(Number(step));
    else if (action === "week-step") state.date = offset(state.date,Number(step)*7);
    else return;
    render();
  } catch (error) { notify(error.message); }
});
editor.addEventListener("click", e=>{
  if (e.target !== editor) return;
  const rect=editor.getBoundingClientRect();
  if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) editor.close();
});
window.addEventListener("hashchange",()=>{
  if(editor.open) editor.close();
  render(); window.scrollTo(0,0);
  document.querySelector("#main").focus({preventScroll:true});
});
window.addEventListener("storage", e=>{
  if (!e.key || e.key.startsWith("pracplanner.")) render();
});
render();
initSharing(render, notify);
