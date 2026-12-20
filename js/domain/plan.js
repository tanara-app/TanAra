/*
  What is left of the old diet-plan mode («رژیم», removed on 2026-12-20; nobody had seen it since the
  rebuilt «امروز» of 2026-11-17): the five eating occasions, how much of one food is sensible, foods
  free to eat, amounts for a calorie budget, and Ramadan fasting. Pure functions: no DOM, no storage.

  A day's note under 'pick:<day>' (kind 'pick') keeps whether they fast that day (`fast`) and, for days
  of the old plan, the options they ticked (`slots`).
*/
import { addDays } from '../lib/dates.js';
import { isRamadan } from './occasions.js';

const GRAM = 'گرم';

// share: part of the day's calories this occasion gets. meal: where its entries are logged.
export const SLOTS = {
  breakfast: { label: 'صبحانه', meal: 'breakfast', share: 0.25 },
  snack1: { label: 'میان‌وعده‌ی صبح', meal: 'snack', share: 0.10 },
  lunch: { label: 'ناهار', meal: 'lunch', share: 0.30 },
  snack2: { label: 'میان‌وعده‌ی عصر', meal: 'snack', share: 0.10 },
  dinner: { label: 'شام', meal: 'dinner', share: 0.25 },
};

/*
  The most of one food an option may hold, whatever the budget: fruit up to 2 units (300 g) — two
  and a half apples at once is a lot of sugar, for a diabetic above all — and a sweet up to about
  250 kcal. Without a cap the fitting would reach a snack's budget with one food piled high.
*/
export function maxQty(food) {
  const g = food.unit === GRAM;
  if (food.category === 'fruit') return g ? 300 : 2;
  if (food.category === 'sweet' && Number(food.kcal) > 0) {
    const st = g ? 5 : 0.5;
    return Math.max(st, Math.floor(250 / food.kcal / st) * st);
  }
  return Infinity;
}
// Free to eat when hungry: a vegetable with at most 50 kcal a unit (100 g), or anything with
// next to none (unsweetened tea, water). A small unit doesn't make a food free: a sugar cube, a
// biscuit or a walnut is under 50 kcal a piece but nothing to eat freely.
export const isFree = f => {
  const per = Number(f.kcal) * (f.unit === GRAM ? 100 : 1);
  return per <= 5 || (!!f.is_veg && per <= 50);
};


/*
  Picks of one day: { [slot]: [{ o: option id, e: [entry ids] }] }. A pick only counts
  while at least one of its entries still exists, so deleting the food from the meal list
  unticks the option.
*/
export function picksOn(notes, entries, day) {
  const data = notes.find(n => n.key === `pick:${day}`)?.data?.slots || {};
  const alive = new Set(entries.filter(e => e.day === day).map(e => e.id));
  const out = {};
  for (const [k, list] of Object.entries(data)) {
    const live = (list || []).filter(p => p.e?.some(id => alive.has(id)));
    if (live.length) out[k] = live;
  }
  return out;
}

/*
  How much of each food fits in `kcal` calories (what is left of an occasion) when they are
  eaten together: the calories are handed out one measurable step at a time (a quarter, then
  half units, or 5 g), always to the food with the fewest calories so far, until no step fits —
  so the foods end up with about equal calories. None goes past a sensible helping (3 units,
  400 g; `capped` when more would still have fitted). Null for a food not even a step of which
  fits. A food with no calories gets one unit (100 g), marked `free`.
*/
export function portionsFor(foods, kcal) {
  const per = foods.map(f => Number(f.kcal) || 0);
  const g = foods.map(f => f.unit === GRAM);
  const max = i => (g[i] ? 400 : 3);
  const next = i => (g[i] ? qty[i] + 5 : qty[i] < 0.5 ? qty[i] + 0.25 : qty[i] + 0.5);
  const qty = foods.map(() => 0);
  let left = kcal + 1e-9;
  const fits = i => per[i] > 0 && next(i) <= max(i) && (next(i) - qty[i]) * per[i] <= left;
  for (;;) {
    const i = foods.map((_, n) => n).filter(fits).sort((a, b) => qty[a] * per[a] - qty[b] * per[b])[0];
    if (i == null) break;
    left -= (next(i) - qty[i]) * per[i];
    qty[i] = next(i);
  }
  return foods.map((_, i) => (per[i] <= 0 ? { qty: g[i] ? 100 : 1, free: true, capped: false }
    : qty[i] > 0 ? { qty: qty[i], free: false, capped: qty[i] === max(i) && (g[i] ? 5 : 0.5) * per[i] <= left } : null));
}

/*
  Whether they fast on a day: what they said that day (kept with the day's picks as `fast`), or
  else what they last said on an earlier day of the same Ramadan. Never outside Ramadan.
*/
export const fastOn = (notes, day) => fastSaid(notes, day) === true;
// … and what they said, or null when they haven't said yet this Ramadan (or it isn't Ramadan).
export function fastSaid(notes, day) {
  if (!isRamadan(day)) return null;
  for (let d = day, n = 0; n < 31 && isRamadan(d); d = addDays(d, -1), n++) {
    const f = notes.find(x => x.key === `pick:${d}`)?.data?.fast;
    if (typeof f === 'boolean') return f;
  }
  return null;
}
/*
  Whether the app's day starts at midnight instead of 5 am (lib/dates.js): on a day of Ramadan, unless
  they said they don't fast. Not yet having said counts as fasting, so on the first night of Ramadan
  سحری goes to its own day, where «امروز روزه‌ام» can be ticked.
*/
export const dayFromMidnight = (notes, day) => isRamadan(day) && fastSaid(notes, day) !== false;
