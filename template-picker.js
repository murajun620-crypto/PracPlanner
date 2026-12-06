import { categoryName } from "./planner.js";
import { getPracticeTemplates, deletePracticeTemplate } from "./practice-templates.js";
import { esc, icon } from "./ui.js";

export function openTemplatePicker(dialog, { date, onAdd }, message = "") {
  const templates = getPracticeTemplates();
  const ready = templates.length > 0;
  dialog.innerHTML = `<header class="dialog-head">
    <h2 id="template-picker-title">テンプレートから追加</h2>
    <form method="dialog"><button class="icon-button" aria-label="閉じる" ${ready ? "" : "autofocus"}>${icon("close")}</button></form>
    </header>
    ${message ? `<p class="template-feedback" role="status">${esc(message)}</p>` : ""}
    ${ready ? `<form class="template-picker-form">
      <label>練習テンプレート<select name="template" ${templates.length > 1 ? "autofocus" : ""}>
        ${templates.map(item => `<option value="${esc(item.id)}">${esc(item.title)}</option>`).join("")}
      </select></label>
      <p class="template-meta"></p>
      <label>日付<input name="date" type="date" value="${esc(date)}" required ${templates.length === 1 ? "autofocus" : ""}></label>
      <p class="form-error" role="alert"></p>
      <div class="dialog-actions template-actions">
        <button type="button" class="small-button" data-template-remove>テンプレートを削除</button>
        <button type="submit" class="primary-button">${icon("plus", 16)} この日に追加</button>
      </div>
      <div class="delete-confirm" hidden>
        <p>選んだテンプレートを削除しますか？ 追加済みの練習は残ります。</p>
        <button type="button" class="small-button" data-template-cancel>戻る</button>
        <button type="button" class="delete-button" data-template-confirm>削除する</button>
      </div>
    </form>` : '<p class="template-empty">練習の追加・編集画面で「テンプレートに保存」を押すと、ここから選べます。</p>'}`;
  if (!dialog.open) dialog.showModal();
  if (!ready) {
    dialog.querySelector("button").focus();
    return;
  }

  const form = dialog.querySelector(".template-picker-form");
  const choice = form.elements.template;
  const confirm = form.querySelector(".delete-confirm");
  const error = form.querySelector(".form-error");
  const remove = form.querySelector("[data-template-remove]");
  const cancel = form.querySelector("[data-template-cancel]");
  const selected = () => getPracticeTemplates().find(item => item.id === choice.value);
  function showSummary() {
    const item = templates.find(template => template.id === choice.value);
    form.querySelector(".template-meta").textContent = [
      categoryName(item.category), item.time || "時刻未定", `${item.minutes}分`, item.youtubeUrl ? "YouTube動画あり" : "",
    ].filter(Boolean).join(" · ");
    confirm.hidden = true;
    error.textContent = "";
  }
  choice.addEventListener("change", showSummary);
  showSummary();
  remove.addEventListener("click", () => {
    confirm.hidden = false;
    cancel.focus();
  });
  cancel.addEventListener("click", () => {
    confirm.hidden = true;
    remove.focus();
  });
  form.querySelector("[data-template-confirm]").addEventListener("click", () => {
    try {
      deletePracticeTemplate(choice.value);
      openTemplatePicker(dialog, { date: form.elements.date.value || date, onAdd }, "テンプレートを削除しました。");
      dialog.querySelector("select")?.focus();
    } catch (err) { error.textContent = err.message; }
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const template = selected();
      if (!template) {
        openTemplatePicker(dialog, { date: form.elements.date.value, onAdd }, "選んだテンプレートは削除されています。");
        dialog.querySelector("select")?.focus();
        return;
      }
      const { category, title, time, minutes, youtubeUrl } = template;
      onAdd({ category, title, time, minutes, youtubeUrl, date: form.elements.date.value });
    } catch (err) { error.textContent = err.message; }
  });
}
