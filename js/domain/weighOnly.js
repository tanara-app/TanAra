/*
  «فقط وزن» (BAZGASHT.md, 2026-12-22; the owner's choice). A member who is worn out by logging food keeps only
  one thing: a weigh-in a week, on a weekday they pick. «امروز» shows their weight in place of calories and
  meals (ui/weighOnly.js), and one reminder comes on that day; no evening reminder and no push of an absence.

  profile.data.weighOnly: { from: day, dow: 0–6 (as Date.getDay), foodUntil?: day }. While `foodUntil` has not
  passed, food is logged as before (the few days offered when the weight has gone up two weeks in a row).
  Pure functions; supabase/functions/remind has a copy of weighOnlyOn, schedOf and weighDue.
*/
import { addDays, diffDays, parse } from '../lib/dates.js';
import { isTeen } from './targets.js';

export const EARLY = 2;       // a weigh-in up to this many days before the chosen day counts for it
export const RISE_KG = 0.5;   // up two weeks in a row, by this much in all
export const FOOD_DAYS = 3;   // days of logging food offered then
export const WEEK_MAX = 10;   // a weigh-in this many days back is still «last week's»
// Saturday first, as the week runs
export const DAYS = [[6, 'شنبه'], [0, 'یکشنبه'], [1, 'دوشنبه'], [2, 'سه‌شنبه'], [3, 'چهارشنبه'], [4, 'پنجشنبه'], [5, 'جمعه']];
export const dayName = dow => DAYS.find(d => d[0] === Number(dow))?.[1] || '';
export const dowOf = day => parse(day).getDay();

// Never with a possible eating-disorder history (a screen of nothing but weight), nor in pregnancy.
const barred = p => ['yes', 'unsure'].includes(p?.edHistory) || p?.pregnancy === 'pregnant';
// Whom it is offered to: also not to a teen, whose weight goes up as they grow.
export const canWeighOnly = (p, day) => !!p?.onboarded && !barred(p) && !isTeen(p, day);
// Chosen, whether or not food is being logged for a few days.
export const weighOnlyChosen = p => !!p?.weighOnly && !barred(p);
export const weighOnlyOn = (p, day) => weighOnlyChosen(p) && !(p.weighOnly.foodUntil && day <= p.weighOnly.foodUntil);

export const startWeighOnly = (p, day, dow) => ({
  ...p, weighOnly: { from: p.weighOnly?.from || day, dow: Number(dow) },
  // its reminder is the weigh-in one: on, for those who have reminders at all
  ...(p.reminders ? { reminders: { ...p.reminders, weigh: { at: '08:00', every: 7, ...p.reminders.weigh, on: true } } } : {}),
});
export const endWeighOnly = p => { const { weighOnly, ...rest } = p; return rest; };
export const logFoodAWhile = (p, day) => ({ ...p, weighOnly: { ...p.weighOnly, foodUntil: addDays(day, FOOD_DAYS - 1) } });

// The latest chosen weekday on or before `day`.
export const schedOf = (dow, day) => addDays(day, -((dowOf(day) - Number(dow) + 7) % 7));
const lastOf = (weights, day) => weights.reduce((m, w) => (w.day <= day && w.day > m ? w.day : m), '');

// Time to weigh: nothing since the last chosen day. A day missed stays due until they weigh.
export function weighDue(p, weights, day) {
  if (!weighOnlyChosen(p)) return false;
  const last = lastOf(weights, day);
  return !last || last < addDays(schedOf(p.weighOnly.dow, day), -EARLY);
}
// The next chosen day after today that still needs a weigh-in.
export function nextWeigh(p, weights, day) {
  const next = addDays(schedOf(p.weighOnly.dow, day), 7);
  return lastOf(weights, day) >= addDays(next, -EARLY) ? addDays(next, 7) : next;
}

// The latest weigh-in, and the one about a week before it (the newest at least 5 days older): { now, prev, diff }.
export function weekChange(sorted, day) {
  const list = sorted.filter(w => w.day <= day), now = list.at(-1);
  if (!now) return null;
  const prev = list.filter(w => w.day <= addDays(now.day, -5)).at(-1) || null;
  return { now, prev, diff: prev ? Number(now.kg) - Number(prev.kg) : null };
}
// Up two weeks in a row, by RISE_KG or more in all: the day of the latest weigh-in (it names the rise), or null.
export function rising(sorted, day) {
  const a = weekChange(sorted, day);
  if (!a?.prev || diffDays(day, a.now.day) > WEEK_MAX || diffDays(a.now.day, a.prev.day) > WEEK_MAX) return null;
  const b = weekChange(sorted, a.prev.day);
  if (!b.prev || diffDays(a.prev.day, b.prev.day) > WEEK_MAX) return null;
  return a.diff > 0 && b.diff > 0 && a.diff + b.diff >= RISE_KG - 1e-9 ? a.now.day : null;
}
