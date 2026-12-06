import { CATEGORIES, TIERS, getBadges } from "./planner.js";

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

function emblem(category, face, dark, shine) {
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
function medal(category, tier, place) {
  const [light, mid, copper, shadow, dark] = metals[tier.id];
  const id = `bd-${place}-${category}-${tier.id}`;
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
    ${emblem(category, face, dark, light)}
    <path d="m37 88 22 2 2 13-24 2 6-9zm106 0-22 2-2 13 24 2-6-9z" fill="${face}" stroke="${dark}" stroke-width="1.4"/>
    <path d="m53 89 14-4v18l-14 4zm74 0-14-4v18l14 4z" fill="${shadow}" stroke="${dark}" stroke-width="1.2"/>
    <path d="M53 89q37 8 74 0v12q-37 10-74 0Z" fill="${edge}" stroke="${dark}" stroke-width="1.4"/>
    <path d="M56 91q34 7 68 0" stroke="${light}" stroke-width="1" opacity=".9"/>
    <g fill="${shadow}" stroke="none"><path d="m83 98 3 2-3 2-3-2zm7 0 3 2-3 2-3-2zm7 0 3 2-3 2-3-2z"/></g>
    <path d="m82 111 8 4 8-4-8 8z" fill="${edge}"/>
  </svg>`;
}

function progress(badge, tier) {
  const byRate = tier.rate && badge.total ? badge.count * 100 / (badge.total * tier.rate) : 1;
  return Math.min(badge.count / tier.count, byRate, 1);
}

function meter(fraction) {
  const value = Math.round(100 * fraction);
  return `<div class="bd-meter" role="meter" aria-label="獲得条件の進捗" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"><span style="width:${value}%"></span></div>`;
}

function stage(badge, tier, place) {
  return `<div class="bd-stage"><div class="bd-orbit" aria-hidden="true"></div>${medal(badge.category, tier, place)}</div>`;
}

export function renderBadgeSpotlight(practices) {
  const badges = getBadges(practices);
  const plansPerCategory = new Map();
  for (const practice of practices) {
    plansPerCategory.set(practice.category, (plansPerCategory.get(practice.category) || 0) + 1);
  }
  const goals = badges.filter(badge => badge.nextLevel).sort((a, b) =>
    progress(b, b.nextLevel) - progress(a, a.nextLevel) ||
    (plansPerCategory.get(b.category) || 0) - (plansPerCategory.get(a.category) || 0)
  );
  const badge = goals[0] || badges[0];
  const tier = badge.nextLevel || badge.level;
  const rule = tier.rate ? `<span>達成率 ${badge.rate}% / ${tier.rate}%</span>` : "";
  return `<section class="panel bd-spot">
    <div class="bd-spot-head"><h2>${icon("medal", 19)}${goals.length ? "次のバッジ" : "獲得したバッジ"}</h2><span>${goals.length ? "NEXT BADGE" : "COLLECTION"}</span></div>
    ${stage(badge, tier, "home")}
    <div class="bd-spot-body">
      <div class="bd-tier" style="--metal:${metals[tier.id][1]}"><i></i>${tier.name}</div>
      <h3>${badge.name}</h3>
      ${goals.length ? `<div class="bd-progress-line"><span>獲得までの進捗</span><span><strong>${badge.count}</strong> / ${tier.count} 回</span></div>
        ${meter(progress(badge, tier))}${rule ? `<div class="bd-rate">${rule}</div>` : ""}`
        : '<p class="bd-rate">すべてのランクを獲得しました。</p>'}
    </div>
    <button class="bd-link" type="button" data-action="view-badges">コレクションを見る${icon("arrow", 16)}</button>
  </section>`;
}

function categoryCard(badge, earnedOnly) {
  const tiers = earnedOnly ? badge.earned : TIERS;
  const next = badge.nextLevel;
  return `<article class="panel bd-category">
    <div class="bd-category-head"><h2>${badge.name}</h2><span>${badge.earned.length}<small> / 4</small></span></div>
    <div class="bd-stats">達成 ${badge.count} 回 <b>·</b> 達成率 ${badge.rate}%</div>
    <div class="bd-tier-list">${tiers.map(tier => {
      const earned = badge.earned.includes(tier);
      return `<div class="bd-tier-item ${earned ? "bd-earned" : "bd-locked"}" style="--metal:${metals[tier.id][1]}">
        ${medal(badge.category, tier, "collection")}
        <div class="bd-medal-name">${tier.name}</div>
        <div class="bd-earned-state">${earned ? icon("check", 11) + "獲得済み" : "未獲得"}</div>
      </div>`;
    }).join("")}</div>
    ${next ? `<div class="bd-card-progress"><div class="bd-progress-line"><span>次は${next.name}</span><span>${badge.count} / ${next.count} 回</span></div>${meter(progress(badge, next))}</div>` : '<div class="bd-all-earned">全ランク獲得</div>'}
  </article>`;
}

export function renderBadgeCollection(practices, filter = "all") {
  const badges = getBadges(practices);
  const earnedOnly = filter === "earned";
  const count = badges.reduce((sum, badge) => sum + badge.earned.length, 0);
  const shown = earnedOnly ? badges.filter(badge => badge.earned.length) : badges;
  return `<div class="bd-collection">
    <div class="panel bd-summary"><div class="bd-summary-icon">${icon("medal", 27)}</div>
      <div><div class="bd-summary-label">獲得したバッジ</div><div class="bd-summary-value">${count}<small> / ${CATEGORIES.length * TIERS.length} 個</small></div></div>
    </div>
    <details class="panel bd-rules"><summary>バッジの獲得条件${icon("chevron", 17)}</summary>
      <div class="bd-rules-content">${TIERS.map(tier => `<div class="bd-rule" style="--metal:${metals[tier.id][1]}"><span><i></i>${tier.name}</span><span>${tier.count} 回達成${tier.rate ? `・達成率 ${tier.rate}% 以上` : ""}</span></div>`).join("")}
      <p>カテゴリーごとに判定します。達成率は、今日までの計画と、先に完了した計画から計算します。</p></div>
    </details>
    <div class="bd-filters" role="group" aria-label="バッジの絞り込み">
      <button type="button" data-action="filter-badges" data-filter="all" aria-pressed="${!earnedOnly}">すべて</button>
      <button type="button" data-action="filter-badges" data-filter="earned" aria-pressed="${earnedOnly}">獲得済み</button>
    </div>
    ${shown.length ? `<div class="bd-cards">${shown.map(badge => categoryCard(badge, earnedOnly)).join("")}</div>`
      : `<div class="panel bd-empty">${stage(badges[0], TIERS[0], "empty")}<h2>最初のバッジを獲得しよう</h2><p>自主練を1回完了すると、そのカテゴリーのブロンズバッジがもらえます。</p></div>`}
  </div>`;
}
