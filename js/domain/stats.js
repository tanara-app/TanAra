// Aggregations over entries and weights. Pure functions.
import { addDays, weekStart, diffDays, range, parse } from '../lib/dates.js';

import { baseMeal } from './meals.js';
import { round50 } from '../lib/fa.js';
export { MEALS, MEALS5, mealLabel, baseMeal, meal5 } from './meals.js';

/*
  Whether a day was logged in full, the rule used everywhere (the measured energy use, the
  under-eating warning, the meal pattern, the rewards): what they said about that day if they
  said anything (the «ثبت کامل» / «ثبت ناقص» of «ثبت امروز», a note `logday:<day>` with
  data.full), else the app's guess: at least two different meals. They correct the guess both
  ways: a light day of one meal that really was all they ate, or two meals with a third missing.
*/
export const LOGDAY_KEY = day => `logday:${day}`;
export const logMarks = notes => new Map((notes || []).filter(n => n.kind === 'logday' && typeof n.data?.full === 'boolean').map(n => [n.key.slice(7), n.data.full]));
export const fullDay = (day, meals, marks) => marks?.get(day) ?? meals >= 2;

export function entriesOn(entries, day) {
  return entries.filter(e => e.day === day);
}

export function totals(list) {
  let kcal = 0, protein = 0, veg = 0;
  for (const e of list) {
    kcal += Number(e.kcal) || 0;
    protein += Number(e.protein) || 0;
    if (e.is_veg) veg += vegServings(e);
  }
  return { kcal, protein, veg };
}

// One vegetable serving is ~80 g (the WHO / «5 a day» portion), so weighed entries count by weight.
export const VEG_SERVING_G = 80;
export const vegServings = e => (e.unit === 'گرم' ? (Number(e.qty) || 0) / VEG_SERVING_G : Number(e.qty) || 1);

/*
  «۷ روز اخیر»: the seven days before `day` (the running one is not over, so it would pull the average down), oldest first, each beside
  the target `targetOf(day)` gives ({ kcal, floor }). A day not logged in full tells nothing about what was eaten: it stays empty and out
  of the average. `diff`: calories a day over (+) or under (−) the target, to the nearest 50 like the day's own number. `good`: days
  within the target and not below the safe floor. Null under WEEK_MIN full days: an average of one or two says little.
*/
export const WEEK_MIN = 3;
export function lastWeek(entries, marks, targetOf, day) {
  const days = range(addDays(day, -7), addDays(day, -1)).map(d => {
    const es = entriesOn(entries, d), t = targetOf(d), kcal = totals(es).kcal;
    const full = es.length > 0 && fullDay(d, new Set(es.map(e => baseMeal(e.meal))).size, marks), over = full && round50(kcal) > round50(t.kcal);
    return { day: d, kcal, target: t.kcal, full, over, good: full && !over && kcal >= t.floor };
  });
  const xs = days.filter(d => d.full), avg = k => xs.reduce((s, d) => s + d[k], 0) / xs.length;
  if (xs.length < WEEK_MIN) return null;
  return { days, full: xs.length, good: xs.filter(d => d.good).length, kcal: round50(avg('kcal')), target: round50(avg('target')), diff: round50(avg('kcal') - avg('target')) };
}

// Days in a row with something logged, ending on `day` (0 when nothing is logged that day).
export function streak(entries, day) {
  const days = new Set(entries.map(e => e.day));
  let n = 0;
  for (let d = day; days.has(d); d = addDays(d, -1)) n++;
  return n;
}

export function daysLoggedInWeek(entries, ws) {
  const end = addDays(ws, 6);
  return new Set(entries.filter(e => e.day >= ws && e.day <= end).map(e => e.day)).size;
}

export const sortedWeights = weights => [...weights].sort((a, b) => (a.day < b.day ? -1 : 1));

// Trailing 7-day mean of whatever weigh-ins exist in [day-6, day].
export function rollingAvg(sorted, day, span = 7) {
  const from = addDays(day, -(span - 1));
  const w = sorted.filter(x => x.day >= from && x.day <= day);
  if (!w.length) return null;
  return w.reduce((s, x) => s + Number(x.kg), 0) / w.length;
}

// The chart's line: the trailing mean at each weigh-in, so weighing once a week draws straight
// lines between the weigh-ins instead of stairs.
export function trendLine(sorted, from, to, span = 7) {
  return sorted.filter(x => x.day >= from && x.day <= to).map(x => ({ day: x.day, kg: rollingAvg(sorted, x.day, span) }));
}

export function weekAvg(sorted, ws) {
  const end = addDays(ws, 6);
  const w = sorted.filter(x => x.day >= ws && x.day <= end);
  if (!w.length) return null;
  return { avg: w.reduce((s, x) => s + Number(x.kg), 0) / w.length, n: w.length };
}

// kg per week over the last 28 days, by least squares. Needs ≥2 weigh-ins spanning ≥7 days.
export function rate4w(sorted, day) {
  const from = addDays(day, -27);
  const w = sorted.filter(x => x.day >= from && x.day <= day);
  if (w.length < 2 || diffDays(w[w.length - 1].day, w[0].day) < 7) return null;
  const xs = w.map(x => diffDays(x.day, from));
  const ys = w.map(x => Number(x.kg));
  const mx = xs.reduce((a, b) => a + b) / xs.length;
  const my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? (num / den) * 7 : null;
}

// Where the weight trend lands on a future day: the 7-day average (or last weigh-in)
// carried forward at the 4-week rate. kg is missing when there isn't enough data.
export function projectWeight(sorted, from, to) {
  const base = rollingAvg(sorted, from) ?? (sorted.length ? Number(sorted[sorted.length - 1].kg) : null);
  if (base === null) return { base: null, rate: null };
  const rate = rate4w(sorted, from);
  if (rate === null) return { base, rate: null };
  return { base, rate, kg: base + rate * diffDays(to, from) / 7 };
}

/*
  Waist: measured now and then (every week or two), in cm at the level of the navel. The
  value from the questionnaire counts as the first point, on the start day, unless that day
  was measured again. Weight can stand still for weeks while the waist keeps shrinking.
*/
export function waistSeries(waists, p) {
  const list = [...(waists || [])].map(w => ({ day: w.day, cm: Number(w.cm) }));
  if (Number(p?.waistCm) > 0 && p.startDate && !list.some(w => w.day === p.startDate)) list.push({ day: p.startDate, cm: Number(p.waistCm) });
  return list.sort((a, b) => (a.day < b.day ? -1 : 1));
}

// Waist ÷ height. Under 0.5 is the widely used healthy mark (e.g. NICE, 2022).
export const WHTR_GOAL = 0.5;
export const waistToHeight = (cm, heightCm) => (cm > 0 && heightCm > 0 ? cm / heightCm : null);

/*
  The check-in: weight and waist are measured together, in one go. Weight is due every `every`
  days (the interval chosen for the reminder), the waist every two weeks. `weighIn` / `waistIn`
  are the days left until each is due (0 = due now).
*/
export const WAIST_EVERY = 14;
export function measureDue(weights, waists, p, day, every = 7) {
  const last = list => list.filter(x => x.day <= day).pop()?.day || null;
  const left = (d, n) => (d ? Math.max(0, n - diffDays(day, d)) : 0);
  const lastWeigh = last(sortedWeights(weights || []));
  const lastWaist = last(waistSeries(waists, p));
  const weighIn = left(lastWeigh, Math.max(1, Number(every) || 7));
  const waistIn = left(lastWaist, WAIST_EVERY);
  return { weigh: !weighIn, waist: !waistIn, weighIn, waistIn, lastWeigh, lastWaist };
}

// Most-logged foods of one meal in the last 60 days, with the amount used last time in that meal.
export function frequentFoods(entries, foods, day, meal, limit = 6) {
  const from = addDays(day, -60);
  const byId = new Map(foods.map(f => [f.id, f]));
  const stats = new Map();
  for (const e of entries) {
    if (!e.food_id || baseMeal(e.meal) !== baseMeal(meal) || e.day < from || !byId.has(e.food_id)) continue;
    const s = stats.get(e.food_id) || { n: 0, last: null };
    s.n++;
    if (!s.last || e.created_at >= s.last.created_at) s.last = e;
    stats.set(e.food_id, s);
  }
  return [...stats.entries()]
    .sort((a, b) => b[1].n - a[1].n || (a[1].last.created_at < b[1].last.created_at ? 1 : -1))
    .slice(0, limit)
    .map(([id, s]) => ({ food: byId.get(id), last: amountOf(s.last, byId.get(id)), n: s.n }));
}

// The amount to start from: { qty, grams, unit2 } — grams true when it was weighed, unit2 when
// it was in the food's second unit. Only amounts in the food's current units (or grams) carry
// over; after a unit change it starts at 1.
function amountOf(e, food) {
  if (!e) return { qty: 1, grams: false };
  if (e.unit === 'گرم' && food.unit !== 'گرم') return { qty: Number(e.qty), grams: true };
  if (e.unit === food.unit) return { qty: Number(e.qty), grams: false };
  if (food.unit2 && e.unit === food.unit2) return { qty: Number(e.qty), grams: false, unit2: true };
  return { qty: 1, grams: false };
}

export function lastAmountFor(entries, food, meal) {
  let best = null, bestMeal = null;
  for (const e of entries) {
    if (e.food_id !== food.id) continue;
    if (!best || e.created_at > best.created_at) best = e;
    if (baseMeal(e.meal) === baseMeal(meal) && (!bestMeal || e.created_at > bestMeal.created_at)) bestMeal = e;
  }
  return amountOf(bestMeal || best, food);
}

export { weekStart, range, parse };

/*
  Activity: minutes a day that got the body moving (a brisk walk counts). The WHO asks adults
  for 150–300 minutes of moderate activity a week; people who keep lost weight off tend to be
  near the top of that or above it, so maintenance aims higher (ACSM, 2009: 200–300).
*/
export const ACTIVITY_GOAL = { loss: 150, break: 150, maintain: 250 };
export function activityWeek(activity, ws) {
  const end = addDays(ws, 6);
  return (activity || []).filter(a => a.day >= ws && a.day <= end).reduce((s, a) => s + (Number(a.minutes) || 0), 0);
}
