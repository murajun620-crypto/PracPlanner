import { CATEGORIES, categoryName, todayKey, periodRange, getPractices, savePractice, togglePractice, deletePractice, getStats, getAwardLedger } from "./planner.js";
import { countAwardTypes, renderAwardReveal, renderBadgeSpotlight, renderBadgeCollection } from "./badges.js";
import { renderPlanView } from "./plan-view.js";
import { mountCalendar } from "./calendar.js";
import { mountAppUpdate } from "./app-update.js";
import { icon, esc, practiceVideoButton } from "./ui.js";
import { parseYouTubeUrl } from "./youtube.js";
import { savePracticeTemplate } from "./practice-templates.js";
import { openTemplatePicker } from "./template-picker.js";
import { renderSharing, initSharing, syncAfterEdit, sharingLabel } from "./sharing.js";

const routes = {
  home: { title: "ダッシュボード", label: "ホーム", en: "DASHBOARD", icon: "home" },
  plan: { title: "練習プラン", label: "練習プラン", en: "PRACTICE PLAN", icon: "list" },
  calendar: { title: "カレンダー", label: "カレンダー", en: "CALENDAR", icon: "calendar" },
  badges: { title: "バッジコレクション", label: "バッジ", en: "BADGE COLLECTION", icon: "award" },
  sharing: { title: "家族で共有", label: "家族で共有", en: "FAMILY SHARING", icon: "family" }
};
const exercises = [
  { category: "dribble", title: "左右のクロスオーバー", minutes: 10, icon: "ball" },
  { category: "handling", title: "ボールハンドリング", minutes: 10, icon: "activity" },
  { category: "shooting", title: "フリースロー練習", minutes: 15, icon: "target" },
  { category: "strength-upper", title: "上半身トレーニング", minutes: 10, icon: "weight" },
  { category: "strength-lower", title: "下半身トレーニング", minutes: 10, icon: "weight" },
  { category: "running", title: "ランニング", minutes: 20, icon: "timer" },
  { category: "ladder", title: "ラダーステップ", minutes: 10, icon: "ladder" },
  { category: "tipoff", title: "TipOff コート練習", minutes: 60, icon: "court" },
  { category: "rope", title: "縄跳び", minutes: 5, icon: "rope" }
];
const state = {
  date: todayKey(), mode: "week", homeMode: "week",
  badgeFilter: "all", badgeMonth: todayKey().slice(0, 7)
};
const editor = document.querySelector("#editor");
const templatePicker = document.querySelector("#template-picker");
const videoDialog = document.querySelector("#practice-video");
const reveal = document.querySelector("#award-reveal");
const page = document.querySelector("#page");
const dow = ["日","月","火","水","木","金","土"];
const parse = key => new Date(key + "T12:00:00");
const route = () => Object.hasOwn(routes, location.hash.slice(1)) ? location.hash.slice(1) : "home";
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
  if (mode === "all") return "通期";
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
function templateShortcut() {
  return `<button type="button" class="small-button template-shortcut" data-action="open-templates" aria-haspopup="dialog">${icon("clipboard", 16)} テンプレートから追加</button>`;
}
function segment() {
  return `<div class="segmented" role="group" aria-label="集計期間">${[["week","週間"],["month","月間"],["all","通期"]].map(([id,label]) =>
    `<button data-action="period" data-mode="${id}" aria-pressed="${state.homeMode === id}">${label}</button>`).join("")}</div>`;
}
function homeHero(stats, range) {
  const mode = state.homeMode;
  const unit = mode === "week" ? "週" : "月";
  const periodLabel = mode === "week" ? `${shortDate(range.start)} – ${shortDate(range.end)}` :
    mode === "month" ? `${range.start.slice(0,4)}年${parse(range.start).getMonth()+1}月` : "今日までの全計画";
  const pager = mode === "all" ? periodLabel : `
    <button data-action="shift-home" data-step="-1" aria-label="前の${unit}の成績">${icon("chevron-left",14)}</button>
    <span>${periodLabel}</span>
    <button data-action="shift-home" data-step="1" aria-label="次の${unit}の成績">${icon("chevron-right",14)}</button>`;
  return `<section class="hero" aria-label="達成率"><div class="hero-inner">
    <div class="hero-meta"><span class="live-dot"></span> PERFORMANCE <span class="meta-line"></span></div>
    <h2>${periodName(mode)}の達成率</h2><div class="hero-rate">${stats.rate}<span>%</span></div>
    <div class="hero-bar"><i style="width:${stats.rate}%"></i></div>
    <div class="hero-caption"><span><strong>${stats.completed}</strong> / ${stats.total} メニュー完了</span><span class="hero-range">${pager}</span></div>
  </div></section>`;
}
function tiles(stats, totalBadges) {
  const tile = (sym, cls, label, val, unit) => `<div class="metric ${cls}"><span class="metric-icon">${icon(sym,22)}</span><div><div class="metric-label">${label}</div><div class="metric-value">${val}<small>${unit}</small></div></div></div>`;
  return `<div class="metrics">${tile("clipboard","lime","完了した練習",stats.completed,"回")}${tile("timer","orange","実施した時間",stats.completedMinutes,"分")}${tile("award","purple","獲得バッジ",totalBadges,"個")}</div>`;
}
function row(p) {
  return `<div class="practice-row ${p.done ? "is-done" : ""}"><button data-action="toggle" data-id="${esc(p.id)}" class="check-button" aria-label="${esc(p.title)}を${p.done ? "未完了" : "完了"}にする" aria-pressed="${p.done}">${p.done ? icon("check",15) : ""}</button>
    <div class="row-info"><strong>${esc(p.title)}</strong><small>${esc(categoryName(p.category))}<span>·</span>${p.time ? esc(p.time)+" · " : ""}${p.minutes}分</small>${practiceVideoButton(p)}</div>
    <button class="icon-button" data-action="edit" data-id="${esc(p.id)}" aria-label="${esc(p.title)}を編集">${icon("edit",16)}</button></div>`;
}
function homePlan(plans) {
  const start = periodRange(state.date,"week").start;
  const dayPlans = plans.filter(p=>p.date === state.date);
  const quickRows = exercises.map((exercise, index) =>
    `<button class="quick-row" data-action="template" data-index="${index}"><span class="quick-icon q-${index % 3}">${icon(exercise.icon,19)}</span><span class="row-info"><strong>${exercise.title}</strong><small>${categoryName(exercise.category)}<span>·</span>${exercise.minutes}分</small></span><span class="quick-plus">${icon("plus",15)}</span></button>`);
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
    <div class="quick-title"><span>クイック追加</span>${templateShortcut()}</div>
    <div class="quick-list">${quickRows.slice(0,3).join("")}</div>
    <details class="quick-more"><summary>ほかの6種目${icon("chevron-right",14)}</summary>${quickRows.slice(3).join("")}</details>
    </section>`;
}
let unmountCalendar;
function render() {
  unmountCalendar?.();
  unmountCalendar = undefined;
  const plans = getPractices();
  const section = route();
  document.title = `${routes[section].title} | COURTLOG`;
  nav();
  let content = "";
  if (section === "home") {
    const range = state.homeMode === "all" ? {end:todayKey()} : periodRange(state.date,state.homeMode);
    const stats = getStats(plans,range.start,range.end);
    const ledger = getAwardLedger(plans);
    content = `<div class="section-line"><h2>${icon("activity",18)} パフォーマンス</h2>${segment()}</div>
    ${homeHero(stats,range)}${tiles(stats,countAwardTypes(ledger))}
    <div class="dashboard-grid">${homePlan(plans)}${renderBadgeSpotlight(plans,ledger)}</div>`;
  } else if (section === "plan") content = renderPlanView(plans,state);
  else if (section === "badges") content = renderBadgeCollection(plans,state.badgeFilter,state.badgeMonth);
  else content = '<div id="mounted"></div>';
  const templateBar = section === "plan" || section === "calendar"
    ? `<div class="template-bar">${templateShortcut()}</div>`
    : "";
  page.innerHTML = header(section) + templateBar + content;
  if (section === "calendar") unmountCalendar = mountCalendar(document.querySelector("#mounted"),{
    plans, selectedDate:state.date, onSelectDate:key=>state.date=key, onAddPlan:key=>openEditor({date:key}),
    onEditPlan:id=>{
      const practice = getPractices().find(item=>item.id === id);
      if (practice) openEditor(practice);
    }
  });
  if (section === "sharing") renderSharing(document.querySelector("#mounted"));
}
function shiftMonth(key, direction) {
  const d = parse(key);
  const end = new Date(d.getFullYear(),d.getMonth()+direction+1,0,12);
  end.setDate(Math.min(d.getDate(),end.getDate()));
  return todayKey(end);
}
function showNewAwards(before, fallback) {
  const after = getAwardLedger();
  const keys = Object.keys(after).filter(key => !Object.hasOwn(before, key));
  if (!keys.length) return notify(fallback);
  reveal.innerHTML = renderAwardReveal(keys);
  reveal.showModal();
}
function openPracticeVideo(practice) {
  const video = parseYouTubeUrl(practice.youtubeUrl);
  if (!video) return;
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${video.id}`);
  embed.searchParams.set("playsinline", "1");
  embed.searchParams.set("rel", "0");
  if (video.start) embed.searchParams.set("start", video.start);
  videoDialog.innerHTML = `<header class="dialog-head practice-video-head">
    <div><span class="practice-video-caption">練習動画</span><h2 id="practice-video-title">${esc(practice.title)}</h2></div>
    <form method="dialog"><button class="icon-button" autofocus aria-label="閉じる">${icon("close")}</button></form></header>
    <iframe class="practice-video-frame" title="YouTube 練習動画" src="${esc(embed.href)}"
      referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
    <a class="practice-video-link" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">YouTubeで開く ${icon("arrow-right", 14)}</a>`;
  if (!videoDialog.open) videoDialog.showModal();
}
function addFromTemplate(practice) {
  const before = getAwardLedger();
  savePractice(practice, { allowArchivedCategory: true });
  state.date = practice.date;
  templatePicker.close();
  render();
  showNewAwards(before, "テンプレートから練習を追加しました");
}

function openEditor(p = {}) {
  const existing = Boolean(p.id);
  const choices = [...CATEGORIES];
  if (existing && !choices.some(c => c.id === p.category)) {
    choices.push({id:p.category, name:categoryName(p.category)});
  }
  editor.innerHTML = `<form id="practice-form"><div class="dialog-head"><div><div class="card-label"><span></span> PRACTICE PLAN</div><h2 id="editor-title">${existing ? "練習を編集" : "練習を追加"}</h2></div>
    <button type="button" class="icon-button" data-action="close" aria-label="閉じる">${icon("close")}</button></div>
    <label>練習種目<select name="category">${choices.map(c=>`<option value="${esc(c.id)}" ${c.id === p.category ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
    <label>メニュー名 <small>任意</small><input name="title" value="${esc(p.title)}" maxlength="100" placeholder="空欄の場合は種目名で記録"></label>
    <label>日付<input type="date" name="date" value="${esc(p.date || state.date)}" required></label>
    <div class="field-grid"><label>開始時刻 <small>任意</small><input type="time" name="time" value="${esc(p.time)}"></label><label>練習時間（分）<input type="number" inputmode="numeric" name="minutes" min="1" max="1440" step="1" value="${esc(p.minutes ?? 10)}" required></label></div>
    <label>YouTubeリンク <small>任意</small><input name="youtubeUrl" value="${esc(p.youtubeUrl)}"
      inputmode="url" maxlength="2048" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://youtu.be/…"></label>
    <div class="template-save-row">
      <button type="button" class="small-button" data-save-template>${icon("clipboard", 16)} テンプレートに保存</button>
      <p class="template-feedback" role="status"></p>
    </div>
    <p class="form-error" role="alert"></p>
    <div class="dialog-actions">${existing ? `<button type="button" class="delete-button" data-action="ask-delete">${icon("trash",16)} 削除</button>` : ""}
    <button type="submit" class="primary-button">${icon("check",17)} ${existing ? "変更を保存" : "計画を保存"}</button></div>
    <div class="delete-confirm" hidden><p>この練習を削除しますか？</p><button type="button" class="small-button" data-action="cancel-delete">戻る</button> <button type="button" class="delete-button" data-action="delete" data-id="${esc(p.id)}">削除する</button></div></form>`;
  if (!editor.open) editor.showModal();
  const form = editor.querySelector("form");
  const youtubeField = form.elements.youtubeUrl;
  const errorBox = form.querySelector(".form-error");
  const feedback = form.querySelector(".template-feedback");
  youtubeField.addEventListener("input", () => youtubeField.setCustomValidity(""));
  form.addEventListener("input", () => { feedback.textContent = ""; errorBox.textContent = ""; });
  function readForm() {
    errorBox.textContent = "";
    const fields = Object.fromEntries(new FormData(form));
    const video = parseYouTubeUrl(fields.youtubeUrl);
    if (fields.youtubeUrl.trim() && !video) {
      youtubeField.setCustomValidity("YouTubeの動画リンクを入力してください。");
      youtubeField.reportValidity();
      return;
    }
    fields.youtubeUrl = video?.url ?? "";
    if (!fields.title.trim()) fields.title = categoryName(fields.category);
    return fields;
  }
  form.querySelector("[data-save-template]").addEventListener("click", () => {
    feedback.textContent = "";
    const fields = readForm();
    if (!fields) return;
    try {
      savePracticeTemplate(fields);
      feedback.textContent = "テンプレートに保存しました。";
    } catch (error) { errorBox.textContent = error.message; }
  });
  form.addEventListener("submit", e=>{
    e.preventDefault();
    const fields = readForm();
    if (!fields) return;
    if (fields.youtubeUrl === (p.youtubeUrl ?? "")) delete fields.youtubeUrl;
    try {
      if (existing && !getPractices().some(item=>item.id === p.id)) throw new Error("ほかの端末で削除された練習です。");
      const before = getAwardLedger();
      savePractice({...fields,...(existing ? {id:p.id} : {})});
      state.date = fields.date;
      editor.close();
      render();
      syncAfterEdit();
      showNewAwards(before, existing ? "練習プランを更新しました" : "練習を計画に追加しました");
    } catch (error) { errorBox.textContent = error.message; }
  });
}
document.addEventListener("click", e=>{
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const {action,date,mode,step,id,index,filter} = btn.dataset;
  try {
    if (action === "add") return openEditor({date:date || state.date});
    if (action === "open-templates") {
      return openTemplatePicker(templatePicker, { date: state.date, onAdd: addFromTemplate });
    }
    if (action === "edit" || action === "practice-video") {
      const found = getPractices().find(p=>p.id === id);
      if (found && action === "edit") openEditor(found);
      if (found && action === "practice-video") openPracticeVideo(found);
      return;
    }
    if (action === "template") return openEditor({...exercises[Number(index)],date:state.date});
    if (action === "close") return editor.close();
    if (action === "close-reveal") return reveal.close();
    if (action === "reveal-collection") { reveal.close(); location.hash = "badges"; return; }
    if (action === "ask-delete" || action === "cancel-delete") {
      editor.querySelector(".delete-confirm").hidden = action === "cancel-delete";
      if (action === "ask-delete") editor.querySelector('[data-action="cancel-delete"]').focus();
      return;
    }
    if (action === "delete") {
      const before = getAwardLedger();
      deletePractice(id);
      editor.close();
      syncAfterEdit();
      render();
      showNewAwards(before, "練習を削除しました");
      return;
    } else if (action === "toggle") {
      const before = getAwardLedger();
      const updated = togglePractice(id);
      syncAfterEdit();
      render();
      showNewAwards(before, updated.done ? "練習を完了しました" : "未完了に戻しました");
      return;
    } else if (action === "view-badges") { location.hash = "badges"; return; }
    else if (action === "filter-badges") state.badgeFilter = filter;
    else if (action === "badge-month") state.badgeMonth = shiftMonth(state.badgeMonth + "-01", Number(step)).slice(0,7);
    else if (action === "pick-date") state.date = date;
    else if (action === "period") {
      if (route() === "home") state.homeMode = mode;
      else state.mode = mode;
    }
    else if (action === "today") state.date = todayKey();
    else if (action === "shift-period" || action === "shift-home") {
      const activeMode = action === "shift-home" ? state.homeMode : state.mode;
      state.date = activeMode === "week" ? offset(state.date,Number(step)*7) : shiftMonth(state.date, Number(step));
    }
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
videoDialog.addEventListener("close", () => {
  if (!videoDialog.open) videoDialog.replaceChildren();
});
window.addEventListener("hashchange",()=>{
  if(editor.open) editor.close();
  if(templatePicker.open) templatePicker.close();
  if(videoDialog.open) videoDialog.close();
  if(reveal.open) reveal.close();
  render(); window.scrollTo(0,0);
  document.querySelector("#main").focus({preventScroll:true});
});
window.addEventListener("storage", e=>{
  if (!e.key || e.key.startsWith("pracplanner.")) render();
});
mountAppUpdate(document.getElementById("app-update"));
render();
initSharing(render, notify);
