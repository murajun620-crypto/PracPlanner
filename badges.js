import { getAwardLedger, getStats, todayKey, UNKNOWN_AWARD_DATE } from "./planner.js";
import { ACHIEVEMENTS, isAwardKey } from "./achievements.js";
import { esc } from "./ui.js";

const metals = {
  bronze:   ["#ffe4ac", "#e3a769", "#ac6035", "#673a26", "#322017"],
  silver:   ["#f4f8f8", "#cbd3d2", "#899b9d", "#475b61", "#233034"],
  gold:     ["#fff5ac", "#f7d778", "#c48b37", "#805326", "#3b2e17"],
  platinum: ["#eaffff", "#b1e8e0", "#93a8e1", "#4c718a", "#243643"],
};

function icon(name, size = 18) {
  const paths = {
    medal: '<circle cx="12" cy="8" r="5.5"/><path d="m8.3 12.4-2.1 8 5.8-3.2 5.8 3.2-2.1-8"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
  };
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

// Icons for revealed achievements are drawn in a 24-unit stamp at the centre of the crest.
const stamps = {
  dribble: '<circle cx="13" cy="14" r="7"/><path d="m8 9 10 10m-12-4 14-3m-8-5c-1 4 .7 9 5 12M2 4l4 2m-5 3 3 1"/>',
  "strength-upper": '<g transform="rotate(-25 12 12)"><path d="M7 12h10M2 10v4m2-7v10m3-12v14m10-14v14m3-12v10m2-7v4"/></g>',
  "strength-lower": '<path d="m7 3 2 6 6 3-5 5 4 3h6l1-2-5-2 4-5-9-8M5 21h4"/>',
  running: '<circle cx="15.5" cy="3.5" r="1.5"/><path d="m7 11 3-5 4 1 2 5 5-1m-9-3-3 6 5 3-2 5m-3-8-3 4H2"/>',
  ladder: '<g transform="rotate(22 12 12)"><path d="M7 2v20M17 2v20M7 5h10M7 10h10M7 15h10M7 20h10"/></g>',
  tipoff: '<rect x="1.5" y="5" width="21" height="14" rx="1.5"/><path d="M12 5v14M2 9h4v6H2m20-6h-4v6h4"/><circle cx="12" cy="12" r="3"/>',
  rope: '<path d="M5 8c-6 15 20 15 14 0M4 8l2-5m12 0 2 5"/><circle cx="6" cy="4" r="1.1"/><circle cx="18" cy="4" r="1.1"/>',
  target: '<circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/>',
  crown: '<path d="m2 7 5 3.6L12 4l5 6.6L22 7l-3 11H5zM6 21h12"/>',
  compass: '<circle cx="12" cy="12" r="9.3"/><path d="m16.7 6.7-2.4 7.4-7.3 3 2.7-7.2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M4 10h16m-12 5 3 3 5-5"/>',
  sunrise: '<path d="M2 17h20M5 20h14M6 16a6 6 0 0 1 12 0M12 2v4m-8 1 3 3m13-3-3 3M1 12l3 1m19-1-3 1"/>',
  flame: '<path d="M12.8 2c1 5.2-2.9 6.8-1.1 10 1.9-.9 3.4-3.3 3.4-5.5 3.7 3.2 5.2 6.7 4.7 9.5-.8 4.3-4 6.2-8.1 6.1-5.3-.2-8.3-3.5-7.8-8 .4-2.5 1.5-4.1 3.4-6.4 0 2 .4 3.1 1.2 3.8C8.1 6.5 11 5.2 12.8 2z"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8L21 9h-8z"/>',
  clock: '<circle cx="12" cy="12" r="9.2"/><path d="M12 6v6l4 3"/>',
  hourglass: '<path d="M5 3h14M5 21h14M7 3c0 5 1 6.1 5 9-4 3-5 4.1-5 9m10-18c0 5-1 6-5 9 4 3 5 4.1 5 9m-9-3h8"/>',
  shield: '<path d="m12 2 8.5 3.5-.7 8.5c-.4 3.4-3.6 6.3-7.8 8-4.4-1.8-7.5-4.8-7.8-8L3.5 5.5z"/><path d="m8.5 11.7 2.7 2.8 4.6-5"/>',
  star: '<path d="m12 2 3.1 6.3 7 .9-5.1 5 1.3 7-6.3-3.4-6.3 3.4 1.3-7-5.1-5 7-.9z"/>',
  return: '<path d="m8.5 3-6 6 6 5M3 9h10a7 7 0 0 1 0 14m-3-4 3 4"/>',
};

function emblem(category, face, dark, shine) {
  if (stamps[category]) return `<g transform="translate(65 36) scale(2.1)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g transform="translate(0 .65)" stroke="${dark}" stroke-width="2.25">${stamps[category]}</g>
    <g stroke="${shine}" stroke-width="1.55">${stamps[category]}</g>
  </g>`;
  const accents = {
    handling: `<circle cx="90" cy="62" r="25" fill="${face}" stroke="${shine}"/>
      <g transform="rotate(-23 90 62)" fill="none" stroke="${dark}" stroke-width="2.6">
        <path d="M65 62h50M90 37v50M76 41c14 9 14 33 0 42m28-42c-14 9-14 33 0 42"/>
      </g><circle cx="90" cy="62" r="25" fill="none" stroke="${dark}" stroke-width="2"/> `,
    shooting: '<path d="M67 41h46v27h-10V52H77v16H67z"/><path d="M73 66h34l-7 18H80z" fill="none" stroke-width="3.5"/><path d="m80 68 9 15 10-15m-12 0 10 15" fill="none" stroke-width="2.5"/><path d="M70 64h40v5H70z"/>',
    finishing: '<path d="m70 78 22-28-10-3 26-9-2 28-7-10-22 28z"/><path d="m68 63 12-14m-8 21 8-9" fill="none" stroke-width="3"/>',
    defense: '<path d="m90 37 23 9-2 19c-1 9-11 18-21 24-10-6-20-15-21-24l-2-19z"/><path d="m90 46 14 6-1 12c-1 6-6 12-13 17z" fill="' + dark + '" stroke="none"/>',
    fitness: '<path d="m96 36-27 31h18l-5 22 30-37H94z"/>',
    other: '<path d="m90 37 7 16 17 2-13 13 3 18-14-9-16 9 3-18-12-13 18-2z"/>',
  };
  return `<g fill="${face}" stroke="${shine}" stroke-linejoin="round" stroke-linecap="round">${accents[category]}</g>`;
}

// A single crest is struck in four metals, with a different relief for each skill.
function medal(award, place) {
  const [light, mid, copper, shadow, dark] = metals[award.tier];
  const id = `bd-${place}-${award.id}`;
  const edge = `url(#${id}-edge)`;
  const face = `url(#${id}-face)`;
  const border = "M90 7 138 24l-2 46c-1 26-17 50-46 67-29-17-45-41-46-67l-2-46Z";
  const leaves = '<path d="M52 119C33 110 22 89 21 66" fill="none" stroke-width="1.5"/>' +
    '<path d="M25 83C17 82 13 72 15 64c5 2 10 10 10 19Zm0-1c-2-10 1-18 6-23 4 9 1 17-6 23Zm5 14c-11-2-17-9-19-17 10 3 16 8 19 17Zm0-2c-3-9-1-19 4-25 4 8 3 18-4 25Zm8 14c-11 0-22-6-25-15 10 1 20 7 25 15Zm1-2c-6-7-7-17-5-24 8 6 10 16 5 24Zm12 12c-12 3-22-1-29-8 11-2 23 1 29 8Z"/>';
  return `<svg class="bd-medal" viewBox="5 3 170 140" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}-edge" x1="0%" y1="0%" x2="100%" y2="94%">
        <stop stop-color="${mid}"/><stop offset=".18" stop-color="${light}"/><stop offset=".37" stop-color="${copper}"/>
        <stop offset=".52" stop-color="${light}"/><stop offset=".73" stop-color="${shadow}"/><stop offset=".90" stop-color="${mid}"/><stop offset="1" stop-color="${copper}"/>
      </linearGradient>
      <linearGradient id="${id}-face" x1="14%" y1="3%" x2="80%" y2="100%">
        <stop stop-color="${light}"/><stop offset=".38" stop-color="${mid}"/><stop offset=".67" stop-color="${copper}"/><stop offset="1" stop-color="${shadow}"/>
      </linearGradient>
      <linearGradient id="${id}-well" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop stop-color="${shadow}"/><stop offset=".44" stop-color="${dark}"/><stop offset="1" stop-color="${shadow}"/>
      </linearGradient>
    </defs>
    <g fill="${face}" stroke="${copper}" stroke-width=".55">${leaves}<g transform="translate(180 0) scale(-1 1)">${leaves}</g></g>
    <path d="${border}" transform="translate(0 3)" fill="${dark}" stroke="${dark}" stroke-width="3"/>
    <path d="${border}" fill="${edge}" stroke="${shadow}" stroke-width="1.3"/>
    <path d="m90 15 40 15-1.5 39c-1 24-16 44-38.5 59-22.5-15-37.5-35-38.5-59L50 30Z" fill="url(#${id}-well)" stroke="${dark}" stroke-width="1.8"/>
    <path d="m90 20 36 13-1.5 36c-1 20-13 39-34.5 54-21.5-15-33.5-34-34.5-54L54 33Z" stroke="${copper}" stroke-width="1.4"/>
    <path d="m47 26 43-16 38 14-38-11-40 15 2 36z" fill="${light}" opacity=".65"/>
    <path d="m90 25 2 4.3 4.7.5-3.5 3 .9 4.4-4.1-2.3-4.1 2.3.9-4.4-3.5-3 4.7-.5Z" fill="${edge}"/>
    ${emblem(award.symbol, face, dark, light)}
    <path d="m37 88 22 2 2 13-24 2 6-9zm106 0-22 2-2 13 24 2-6-9z" fill="${face}" stroke="${dark}" stroke-width="1.4"/>
    <path d="m53 89 14-4v18l-14 4zm74 0-14-4v18l14 4z" fill="${shadow}" stroke="${dark}" stroke-width="1.2"/>
    <path d="M53 89q37 8 74 0v12q-37 10-74 0Z" fill="${edge}" stroke="${dark}" stroke-width="1.4"/>
    <path d="M56 91q34 7 68 0" stroke="${light}" stroke-width="1" opacity=".9"/>
    <g fill="${shadow}" stroke="none"><path d="m83 98 3 2-3 2-3-2zm7 0 3 2-3 2-3-2zm7 0 3 2-3 2-3-2z"/></g>
    <path d="m82 111 8 4 8-4-8 8z" fill="${edge}"/>
  </svg>`;
}

const scopeNames = { monthly: "月間", career: "通期", skill: "種目" };
const tierNames = { bronze: "ブロンズ", silver: "シルバー", gold: "ゴールド", platinum: "プラチナ" };
const tierRank = { bronze: 0, silver: 1, gold: 2, platinum: 3 };
const scopeRank = { skill: 0, career: 1, monthly: 2 };
const definitions = new Map(ACHIEVEMENTS.map(def => [def.id, def]));

function unpack(key) {
  if (!isAwardKey(key)) return null;
  const [id, month] = key.split("@");
  return { award: definitions.get(id), month };
}

function awardKeys(ledger) {
  return Object.keys(ledger).filter(isAwardKey);
}

function featuredFirst(a, b) {
  return tierRank[b.award.tier] - tierRank[a.award.tier] ||
    scopeRank[b.award.scope] - scopeRank[a.award.scope] ||
    (b.month || "").localeCompare(a.month || "") ||
    a.award.id.localeCompare(b.award.id);
}

function discoveredTypes(ledger) {
  return new Set(awardKeys(ledger).map(key => unpack(key).award.id));
}

export function countAwardTypes(ledger) {
  return discoveredTypes(ledger).size;
}

function monthLabel(month) {
  const [year, number] = month.split("-");
  return `${year}年${Number(number)}月`;
}

function discoveryDate(value) {
  if (!value || value === UNKNOWN_AWARD_DATE) return "取得日未記録";
  const [year, month, day] = value.split("-");
  return `${year}年${Number(month)}月${Number(day)}日 獲得`;
}

function secretMedal() {
  return `<svg class="bd-medal bd-mystery" viewBox="5 3 170 140" fill="none" aria-hidden="true" focusable="false">
    <path d="m19 91 14-7 19 11-8 14 10 7-16-2 1 13-10-13 2-9zM161 91l-14-7-19 11 8 14-10 7 16-2-1 13 10-13-2-9z" fill="#3d4641" stroke="#535d56" stroke-width="1.3"/>
    <path d="m90 8 46 17-1.5 44c-.8 24-16.5 47-44.5 65-28-18-43.7-41-44.5-65L44 25z" fill="#454d48" stroke="#78817a" stroke-width="2"/>
    <path d="m90 16 38 14-1.4 38c-.8 20-13.2 40-36.6 57-23.4-17-35.8-37-36.6-57L52 30z" fill="#2d3530" stroke="#1f2621" stroke-width="2"/>
    <path d="m90 21 33 12-1 34c-.9 18-12.2 36.2-32 52-19.8-15.8-31.1-34-32-52l-1-34z" stroke="#58615a" stroke-width="1.1"/>
    <text x="90" y="89" text-anchor="middle" fill="#a1aaa2" font-family="system-ui, sans-serif" font-weight="800" font-size="59">？</text>
  </svg>`;
}

function stage(picture) {
  return `<div class="bd-stage"><span class="bd-orbit" aria-hidden="true"></span>${picture}</div>`;
}

function rank(award) {
  return `<span class="bd-tier" style="--metal:${metals[award.tier][1]}"><i></i>${tierNames[award.tier]}</span>`;
}

export function renderBadgeSpotlight(practices, ledger = getAwardLedger(practices)) {
  const keys = awardKeys(ledger);
  const orderDate = key => ledger[key] === UNKNOWN_AWARD_DATE ? "" : ledger[key];
  keys.sort((a, b) => orderDate(b).localeCompare(orderDate(a)) || featuredFirst(unpack(a),unpack(b)));
  const latest = keys[0] ? unpack(keys[0]) : null;
  const header = latest ? "最近見つけたバッジ" : "シークレットバッジ";
  const body = latest ? `${rank(latest.award)}<h3>${esc(latest.award.name)}</h3>
    <p>${esc(latest.month ? monthLabel(latest.month) + " · " : "")}${esc(discoveryDate(ledger[keys[0]]))}</p>`
    : '<h3>最初のバッジを見つけよう</h3><p>練習を重ねると、勲章の姿が明らかになります。</p>';
  return `<section class="panel bd-spot">
    <div class="bd-spot-head"><h2>${icon("medal",19)}${header}</h2></div>
    ${stage(latest ? medal(latest.award, "spot") : secretMedal())}
    <div class="bd-spot-body">${body}</div>
    <button class="bd-link" type="button" data-action="view-badges">コレクションを見る${icon("arrow",16)}</button>
  </section>`;
}

function currentRecord(award, practices, month) {
  let applicable = practices;
  if (award.scope === "skill") applicable = practices.filter(p => p.category === award.symbol);
  if (award.scope === "monthly") applicable = practices.filter(p => p.date.startsWith(month + "-"));
  const stats = getStats(applicable, undefined, todayKey());
  return stats.total ? `現在の記録　${stats.completed} / ${stats.total}件達成（${stats.rate}%）` : "";
}

function awardCard(award, date, practices, month) {
  const record = currentRecord(award, practices, month);
  return `<article class="bd-award">
    <div class="bd-award-art">${medal(award, "collection")}</div>
    <div class="bd-award-info">${rank(award)}
      <h3>${esc(award.name)}</h3>
      <p>${esc(award.description)}</p>
      ${record ? `<p class="bd-performance">${record}</p>` : ""}
      <small>${esc(discoveryDate(date))}</small>
    </div>
  </article>`;
}

function secretShelf(count) {
  if (!count) return "";
  const preview = Array.from({length: Math.min(3, count)}, secretMedal).join("");
  const cards = Array.from({length: count}, () => `<div class="bd-undiscovered">${secretMedal()}<span>シークレット</span></div>`).join("");
  return `<details class="bd-secret-shelf">
    <summary><span class="bd-stack" aria-hidden="true">${preview}</span><span>シークレット <b>${count}</b> 個</span>${icon("chevron",18)}</summary>
    <div class="bd-secret-grid">${cards}</div>
  </details>`;
}

function collectionGroup(scope, ledger, catalog, earnedOnly, month, currentMonth, practices) {
  const awards = catalog.filter(award => award.scope === scope);
  const rows = awards.map(award => ({ award, date: ledger[scope === "monthly" ? award.id + "@" + month : award.id] }));
  const revealed = rows.filter(row => row.date);
  const hidden = rows.length - revealed.length;
  const monthNav = scope === "monthly" ? `<div class="bd-month-nav">
    <span>${monthLabel(month)}</span>
    <button type="button" aria-label="前の月のバッジ" data-action="badge-month" data-step="-1">‹</button>
    <button type="button" aria-label="次の月のバッジ" data-action="badge-month" data-step="1"${month >= currentMonth ? " disabled" : ""}>›</button>
  </div>` : "";
  return `<section class="panel bd-group">
    <div class="bd-group-head"><h2>${scopeNames[scope]}バッジ</h2><span>${revealed.length} / ${awards.length} 種類</span></div>
    ${monthNav}
    ${revealed.length ? `<div class="bd-award-grid">${revealed.map(({award, date}) => awardCard(award,date,practices,month)).join("")}</div>` : ""}
    ${earnedOnly && !revealed.length ? '<p class="bd-group-empty">獲得したバッジはまだありません。</p>' : ""}
    ${earnedOnly ? "" : secretShelf(hidden)}
  </section>`;
}

export function renderBadgeCollection(practices, filter = "all", month = todayKey().slice(0,7)) {
  const ledger = getAwardLedger(practices);
  const currentMonth = todayKey().slice(0,7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) month = currentMonth;
  const found = discoveredTypes(ledger);
  const catalog = ACHIEVEMENTS.filter(award => !award.legacy || found.has(award.id));
  const earnedOnly = filter === "earned";
  return `<div class="bd-collection">
    <div class="panel bd-summary"><div class="bd-summary-icon">${icon("medal",27)}</div>
      <div><div class="bd-summary-label">これまでに発見したバッジ</div>
        <div class="bd-summary-value">${found.size}<small> / ${catalog.length} 種類</small></div>
      </div>
    </div>
    <div class="bd-filters" role="group" aria-label="バッジの絞り込み">
      <button type="button" data-action="filter-badges" data-filter="all" aria-pressed="${!earnedOnly}">すべて</button>
      <button type="button" data-action="filter-badges" data-filter="earned" aria-pressed="${earnedOnly}">獲得済み</button>
    </div>
    ${["monthly","career","skill"].map(scope => collectionGroup(scope, ledger, catalog, earnedOnly, month, currentMonth, practices)).join("")}
  </div>`;
}

export function renderAwardReveal(keys) {
  const awards = [...new Set(keys)].map(unpack).filter(Boolean).sort(featuredFirst);
  if (!awards.length) return "";
  const [first, ...others] = awards;
  return `<div class="bd-reveal">
    <button class="bd-reveal-x" type="button" aria-label="閉じる" data-action="close-reveal">×</button>
    <h2 id="reveal-title">新しいバッジを発見！</h2>
    ${stage(medal(first.award,"reveal"))}
    ${rank(first.award)}
    <h3>${esc(first.award.name)}</h3>
    <p>${esc(first.award.description)}</p>
    ${first.month ? `<small>${monthLabel(first.month)}の月間バッジ</small>` : ""}
    ${others.length ? `<div class="bd-bonus"><strong>一緒に獲得したバッジ</strong><ul>${others.map(({award,month}) => `<li>${esc(award.name)} · ${tierNames[award.tier]}${month ? " · " + monthLabel(month) : ""}</li>`).join("")}</ul></div>` : ""}
    <button class="bd-reveal-primary" type="button" data-action="reveal-collection">コレクションを見る${icon("arrow",16)}</button>
    <button class="bd-reveal-back" type="button" data-action="close-reveal">閉じる</button>
  </div>`;
}
