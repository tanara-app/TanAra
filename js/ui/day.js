/*
  One day of the member's, worked out for whoever shows it or logs into it: its targets, its meals as they are shown (five, or the
  three of a fasting day in Ramadan), what each meal has and may have («سهم وعده»), the quality of the day. The rules themselves are in
  js/domain; this only puts today's records through them.
*/
import * as store from '../data/store.js';
import { effectiveTargets } from '../domain/targets.js';
import { MEALS5, mealLabel, baseMeal, meal5, entriesOn, totals, logMarks, fullDay } from '../domain/stats.js';
import { mealNow, mealHoursOf } from '../domain/meals.js';
import { mealBudget, mealShares5From, mealStanding, openPart } from '../domain/portion.js';
import { eatingPattern } from '../domain/pattern.js';
import { nutrTotals, countsCarbs, countsSalt, carbLimit, SALT_MAX_G, mealLimits } from '../domain/nutrients.js';
import { dayQuality } from '../domain/quality.js';
import { fastOn } from '../domain/plan.js';
import { isRamadan } from '../domain/occasions.js';
import { foodTags, foodNutr } from '../ai/foodTags.js';
import { norm, round50 } from '../lib/fa.js';
import { today } from '../lib/dates.js';

// a fasting day: its three meals and their part of the day
const FAST_MEALS = { breakfast: 'سحری', snack2: 'افطار', dinner: 'شام' };
const FAST_SHARES5 = { breakfast: 0.4, snack2: 0.3, dinner: 0.3 };
// the meals that carry protein (on a fasting day افطار is one: it sits in 'snack2')
const MAIN = new Set(['breakfast', 'lunch', 'dinner']), FAST_MAIN = new Set(['breakfast', 'snack2', 'dinner']);
// on a fasting day what was logged in another meal goes with the nearest one
// a fasting day by the clock: سحری until noon, افطار until eight, then شام
export const fastNow = (h = new Date().getHours()) => (h < 12 ? 'breakfast' : h < 20 ? 'snack2' : 'dinner');
const fastMeal = m => (m === 'snack1' ? 'breakfast' : m === 'lunch' || m === 'snack' ? 'snack2' : m);

// the nutrients of some entries, from their foods (by id, else by name)
function nutrOf(list, foods) {
  const byId = new Map(foods.map(f => [f.id, f])), byName = new Map(foods.map(f => [norm(f.name), f]));
  return nutrTotals(list, e => byId.get(e.food_id) || byName.get(norm(e.name)), foodNutr);
}

export function dayState(day) {
  const s = store.get(), p = store.profile(), cond = p.conditions || [];
  const t = effectiveTargets(p, day), list = entriesOn(s.entries, day), tot = totals(list);
  const ramadan = isRamadan(day), fast = ramadan && fastOn(s.ai_notes, day);
  const meals = fast ? FAST_MEALS : MEALS5, main = fast ? FAST_MAIN : MAIN;
  // a plain snack is placed by the hour it was logged; every entry gets the meal it is shown in
  const asShown = es => es.map(e => ({ ...e, meal: fast && e.day === day ? fastMeal(meal5(e)) : meal5(e) }));
  const shares = () => {
    if (fast) return FAST_SHARES5;
    const st = store.get(), pat = eatingPattern(st.entries, st.ai_notes, day);
    return mealShares5From(pat.ready ? pat.shares : null);
  };
  // a meal whose time has passed keeps no part of what is left (SAHM.md); not on a fasting day, whose سحری may be its last
  const nowMeal = () => (fast ? null : mealNow(day, today(), undefined, mealHoursOf(store.profile())));
  // the meal's calories, and its limits and goals for the amounts (mealLimits in nutrients.js: carbohydrate with diabetes, the kidney
  // protein limit, a main meal's protein, sodium), from what is left of the day (SAHM.md phase 4). Reads the store again at each call:
  // the sheets keep it while foods are being logged
  const budgetFor = m => {
    const st = store.get(), sh = shares(), es = asShown(st.entries);
    const kcal = mealBudget(es, day, m, t.kcal, sh, nowMeal());
    const eaten = es.filter(e => e.day === day), n = nutrOf(eaten, st.foods);
    const so = { part: openPart(es, day, m, sh, nowMeal()), protein: eaten.reduce((a, e) => a + (Number(e.protein) || 0), 0), carbs: n.carbs, sodium: n.sodium };
    return {
      kcal, label: meals[m] || mealLabel(m), meals, main: main.has(m),
      ...mealLimits({ meal: m, budget: kcal, shares: sh, dayKcal: t.kcal, protein: t.protein, proteinIsLimit: !!t.proteinMax, conditions: cond, main: main.has(m), today: so }),
    };
  };
  // with diabetes carbohydrate takes the place of sweets, with blood pressure (heart, kidney) salt comes under them (nutrients.js)
  const carbs = countsCarbs(cond), salt = countsSalt(cond), n = carbs || salt ? nutrOf(list, s.foods) : null;
  const q = dayQuality(list, s.foods, day, t.kcal, foodTags);
  const nutrients = [
    { name: 'پروتئین', v: Math.round(tot.protein), max: t.protein, unit: 'گرم', over: !!t.proteinMax && tot.protein > t.protein },
    { name: 'سبزی و میوه', v: q.veg, max: q.vegGoal, unit: 'وعده', over: false },
    carbs ? { name: 'کربوهیدرات', v: n.carbs, max: carbLimit(t.kcal), unit: 'گرم', over: n.carbs > carbLimit(t.kcal) }
      : { name: 'شیرینی', v: q.sweet, max: q.sweetMax, unit: 'کالری', over: q.sweet > q.sweetMax },
    ...(salt ? [{ name: 'نمک', v: n.salt, max: SALT_MAX_G, unit: 'گرم', over: n.salt > SALT_MAX_G }] : []),
  ];
  const marks = logMarks(s.ai_notes), shown = asShown(list), all = asShown(s.entries), sh = shares(), at = nowMeal();
  return {
    day, isToday: day === today(), t, list, tot, ramadan, fast, meals, budgetFor, nutrients,
    left: round50(t.kcal) - round50(tot.kcal),
    // the meal of this hour
    now: fast ? (day === today() ? fastNow() : 'dinner') : at,
    itemsOf: m => shown.filter(e => e.meal === m).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
    // `much`: how strong the red light of a meal past its share is, from just over 0 to 1 at half as much again. Never with a possible
    // eating disorder: a red alarm on food can do harm
    standing: m => {
      const s = mealStanding(all, day, m, t.kcal, sh, at);
      return s.over && !['yes', 'unsure'].includes(p.edHistory) ? { ...s, much: Math.max(.05, Math.min(1, (s.eaten - s.share) / s.share / .5)).toFixed(2) } : s;
    },
    // «ثبت کامل / ناقص»: what they said of the day (undefined: nothing yet), and what the app takes it for
    said: marks.get(day), full: fullDay(day, new Set(list.map(e => baseMeal(e.meal))).size, marks),
  };
}
