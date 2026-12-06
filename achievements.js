export const SKILLS = [
  { id: "dribble", name: "ドリブル", badgeName: "ドリブルマスター" },
  { id: "handling", name: "ハンドリング", badgeName: "ハンドリングマスター" },
  { id: "strength-upper", name: "筋トレ（上半身）", badgeName: "上半身トレーニングマスター" },
  { id: "strength-lower", name: "筋トレ（下半身）", badgeName: "下半身トレーニングマスター" },
  { id: "running", name: "ランニング", badgeName: "ランニングマスター" },
  { id: "ladder", name: "ラダー", badgeName: "ラダーマスター" },
  { id: "shooting", name: "シュート", badgeName: "シュートマスター" },
  { id: "tipoff", name: "TipOff（貸しコート）", badgeName: "TipOffマスター" },
  { id: "rope", name: "縄跳び", badgeName: "縄跳びマスター" },
  { id: "finishing", name: "フィニッシュ", badgeName: "フィニッシュマスター", legacy: true },
  { id: "defense", name: "ディフェンス", badgeName: "ディフェンスマスター", legacy: true },
  { id: "fitness", name: "フィジカル", badgeName: "フィジカルマスター", legacy: true },
  { id: "other", name: "その他", badgeName: "チャレンジマスター", legacy: true },
];

export const SKILL_TIERS = [
  { id: "bronze", name: "ブロンズ", count: 1, rate: 0 },
  { id: "silver", name: "シルバー", count: 5, rate: 60 },
  { id: "gold", name: "ゴールド", count: 15, rate: 75 },
  { id: "platinum", name: "プラチナ", count: 30, rate: 90 },
];

const monthlyAwards = [
  { id: "month-accuracy", name: "有言実行", description: "月初から4日以上練習し、計画を6件以上達成。その日までの計画の達成率が80%以上になった。", tier: "silver", symbol: "target" },
  { id: "month-precision", name: "月間エース", description: "月初から10日以上練習し、計画を15件以上達成。その日までの計画の達成率が95%以上になった。", tier: "platinum", symbol: "crown" },
  { id: "month-variety", name: "クロストレーナー", description: "同じ月に4種目以上で、それぞれ2件以上の計画を達成した。", tier: "silver", symbol: "compass" },
  { id: "month-days", name: "充実の12日", description: "同じ月に、その日の計画をすべて達成した日が12日に達した。", tier: "gold", symbol: "calendar" },
  { id: "month-rhythm", name: "ひと月のリズム", description: "同じ月の上旬（1〜10日）、中旬（11〜20日）、下旬（21日〜末日）に、それぞれ2日以上練習した。", tier: "gold", symbol: "sunrise" },
];

const careerAwards = [
  { id: "streak-three", name: "スリーポイント", description: "練習を計画した3日連続で、その日の計画をすべて達成した。間の休養日は飛ばして数える。", tier: "bronze", symbol: "flame" },
  { id: "streak-ten", name: "止まらない10日", description: "練習を計画した10日連続で、その日の計画をすべて達成した。間の休養日は飛ばして数える。", tier: "gold", symbol: "bolt" },
  { id: "hours-ten", name: "積み重ねの10時間", description: "5日以上練習し、達成した練習の合計時間が10時間に達した。", tier: "silver", symbol: "clock" },
  { id: "hours-fifty", name: "50時間の軌跡", description: "25日以上練習し、達成した練習の合計時間が50時間に達した。", tier: "platinum", symbol: "hourglass" },
  { id: "career-accuracy", name: "信頼のプレーヤー", description: "通算30日以上練習し、計画を60件以上達成。その日までの全計画の達成率が90%以上になった。", tier: "platinum", symbol: "shield" },
  { id: "all-skills", name: "オールラウンダー", description: "ドリブルから縄跳びまで、9つの自主練種目をすべて1回以上達成した。", tier: "gold", symbol: "star" },
  { id: "comeback", name: "リバウンド", description: "練習を始めてから計画をやり残した日があり、その後の2計画日続けてすべての予定を達成した。", tier: "silver", symbol: "return" },
];

export const ACHIEVEMENTS = [
  ...SKILLS.flatMap(skill => SKILL_TIERS.map(tier => ({
    id: skill.id + "." + tier.id,
    scope: "skill",
    name: skill.badgeName,
    description: tier.rate
      ? `${skill.name}の計画を通算${tier.count}回以上達成。その日までの種目達成率が${tier.rate}%以上になった。`
      : `${skill.name}の練習を初めて達成した。`,
    tier: tier.id,
    symbol: skill.id,
    ...(skill.legacy && { legacy: true }),
  }))),
  ...monthlyAwards.map(definition => ({ ...definition, scope: "monthly" })),
  ...careerAwards.map(definition => ({ ...definition, scope: "career" })),
];

const scopeById = new Map(ACHIEVEMENTS.map(award => [award.id, award.scope]));
const skillIds = new Set(SKILLS.map(skill => skill.id));
const activeSkills = SKILLS.filter(skill => !skill.legacy);

export function isAwardKey(key) {
  if (typeof key !== "string") return false;
  const [id, month, extra] = key.split("@");
  const scope = scopeById.get(id);
  if (scope === "monthly") {
    return extra === undefined && typeof month === "string" &&
      /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month);
  }
  return Boolean(scope) && month === undefined;
}

function countSkill(counts, category, planned, done) {
  const entry = counts.get(category) || { planned: 0, done: 0 };
  entry.planned += planned;
  entry.done += done;
  counts.set(category, entry);
  return entry;
}

function calendarDays(practices, asOf) {
  const byDate = new Map();
  for (const practice of practices) {
    if (practice.date > asOf || !skillIds.has(practice.category)) continue;
    let day = byDate.get(practice.date);
    if (!day) {
      day = { planned: 0, done: 0, minutes: 0, skills: new Map() };
      byDate.set(practice.date, day);
    }
    day.planned++;
    const done = practice.done === true ? 1 : 0;
    day.done += done;
    if (done) day.minutes += practice.minutes;
    countSkill(day.skills, practice.category, 1, done);
  }
  return byDate;
}

function totals() {
  return { planned: 0, done: 0, days: 0, fullDays: 0, minutes: 0, skills: new Map() };
}

function includeDay(total, day) {
  total.planned += day.planned;
  total.done += day.done;
  total.minutes += day.minutes;
  if (day.done) total.days++;
  if (day.planned === day.done) total.fullDays++;
  for (const [category, count] of day.skills) {
    countSkill(total.skills, category, count.planned, count.done);
  }
}

function meetsRate(total, minimumDays, minimumDone, rate) {
  return total.days >= minimumDays && total.done >= minimumDone && total.done * 100 >= total.planned * rate;
}

// Evaluate each calendar date after every plan on that date has been counted.
// Persist the first qualifying date even if a later day's rate drops.
export function evaluateAchievements(practices, asOf) {
  if (typeof asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    throw new Error("バッジの判定日を指定してください。");
  }
  const awards = {};
  const days = calendarDays(practices, asOf);
  const career = totals();
  let monthKey, month, thirds;
  let streak = 0;
  let recovering = false;

  for (const date of [...days.keys()].sort()) {
    const day = days.get(date);
    const key = date.slice(0, 7);
    if (monthKey !== key) {
      monthKey = key;
      month = totals();
      thirds = [0, 0, 0];
    }
    if (day.done !== day.planned) {
      recovering = career.days > 0;
      streak = 0;
    } else {
      streak++;
    }
    includeDay(career, day);
    includeDay(month, day);
    if (!day.done) continue;
    const third = Math.min(2, Math.floor((Number(date.slice(8)) - 1) / 10));
    thirds[third]++;
    // The award catalog lives in the app. Only earned IDs and dates are returned.
    const award = (id, condition) => {
      if (condition && !awards[id]) awards[id] = date;
    };
    for (const [category, daily] of day.skills) {
      if (!daily.done) continue;
      const count = career.skills.get(category);
      for (const tier of SKILL_TIERS) {
        award(category + "." + tier.id, count.done >= tier.count && count.done * 100 >= count.planned * tier.rate);
      }
    }
    const suffix = "@" + key;
    award("month-accuracy" + suffix, meetsRate(month, 4, 6, 80));
    award("month-precision" + suffix, meetsRate(month, 10, 15, 95));
    award("month-variety" + suffix, [...month.skills.values()].filter(count => count.done >= 2).length >= 4);
    award("month-days" + suffix, month.fullDays >= 12);
    award("month-rhythm" + suffix, thirds.every(count => count >= 2));
    award("streak-three", streak >= 3);
    award("streak-ten", streak >= 10);
    award("hours-ten", career.days >= 5 && career.minutes >= 600);
    award("hours-fifty", career.days >= 25 && career.minutes >= 3000);
    award("career-accuracy", meetsRate(career, 30, 60, 90));
    award("all-skills", activeSkills.every(skill => career.skills.get(skill.id)?.done > 0));
    award("comeback", recovering && streak === 2);
  }
  return awards;
}
