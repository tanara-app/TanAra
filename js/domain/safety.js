// Fixed safety rules. Pure functions; the UI decides where to show them.
import { addDays, weekStart, diffDays } from '../lib/dates.js';
import { baseMeal } from './meals.js';
import { sortedWeights, weekAvg, totals, fullDay } from './stats.js';
import { phaseOn, effectiveTargets } from './targets.js';

/*
  Rapid loss: the weekly mean weight dropped by more than `perWeek` kg (1.5; 1 for a teen and
  with some conditions, see rapidLimit), three weeks in a row.
  Weeks are Sat→Fri. The first three weeks of use are exempt (early water loss is normal),
  so only drops landing in week 4 or later count. A week needs at least one weigh-in;
  the running week counts only once it has three, so a single low reading can't trigger it.
*/
export function rapidLoss(weights, startDay, day, perWeek = 1.5) {
  if (!startDay || weights.length < 4) return null;
  const sorted = sortedWeights(weights);
  const first = weekStart(startDay);
  const current = weekStart(day);
  const weeks = [];
  for (let ws = first; ws <= current; ws = addDays(ws, 7)) {
    const a = weekAvg(sorted, ws);
    const ok = a && (ws < current || a.n >= 3);
    weeks.push(ok ? a.avg : null);
  }
  // latest usable week
  let i = weeks.length - 1;
  while (i >= 0 && weeks[i] === null) i--;
  if (i < 5) return null; // need drops at weeks i, i-1, i-2 all ≥ index 3
  const drops = [];
  for (let k = i; k > i - 3; k--) {
    if (weeks[k] === null || weeks[k - 1] === null) return null;
    drops.push(weeks[k - 1] - weeks[k]);
  }
  if (drops.every(d => d > perWeek)) return { drops, weekIndex: i, perWeek };
  return null;
}

/*
  kg a week that counts as too fast: 1.5, and 1 for a body that is still growing — or with
  gout (fast loss raises uric acid and brings on attacks), gallstones (losing more than about
  1.5 kg a week makes new stones likely, NIDDK) or fatty liver (AASLD: no more than about 1 kg
  a week; faster loss can worsen liver inflammation).
*/
export const SLOW_LOSS = ['gout', 'gallstone', 'liver'];
// …and 1 kg too while breastfeeding or on insulin or a sugar-lowering pill (`slow`: the profile's
// pregnancy / glucoseMeds), where a fast loss risks the milk or a low blood sugar.
export const slowPace = p => !!p?.glucoseMeds || p?.pregnancy === 'breastfeeding';
export const rapidLimit = (teen, conditions = [], slow = false) => (teen || slow || conditions.some(c => SLOW_LOSS.includes(c)) ? 1 : 1.5);

/*
  One word for the 4-week pace beside its number on «پیشرفت» (2026-12-23, in place of the analysis the AI wrote):
  while losing, 0.25 to 1 kg a week is good. Null when a word would mislead: no pace yet, pregnancy or underweight,
  a possible eating disorder, a fast start (the first three weeks are mostly water), a diet break, and the first
  four weeks of maintenance (the pace still has the losing weeks in it).
*/
export function paceWord(rate, p, day) {
  if (rate === null || !p || ['yes', 'unsure'].includes(p.edHistory) || effectiveTargets(p, day)?.hold) return null;
  const r = Math.round(rate * 100) / 100;
  const phase = phaseOn(p, day);
  if (phase === 'maintain') {
    if (!p.maintainFrom?.day || diffDays(day, p.maintainFrom.day) < 28) return null;
    return Math.abs(r) < 0.25 ? 'ثابت' : r > 0 ? 'رو به بالا' : 'رو به پایین';
  }
  if (phase !== 'loss') return null;
  if (r >= 0.1) return 'رو به بالا';
  if (r > -0.1) return 'ثابت';
  if (r > -0.25) return 'آرام';
  if (r >= -1) return 'خوب';
  return p.startDate && diffDays(day, p.startDate) >= 21 ? 'تند' : null;
}

/*
  Under-eating: three days in a row (before today) each logged as a full day and below the
  safety floor. A "full day" is what they said about it, else at least two different meals
  logged (fullDay) — otherwise a day where only breakfast was entered would look like starvation.
*/
export function underEating(entries, floor, day, marks) {
  const days = [1, 2, 3].map(n => addDays(day, -n));
  for (const d of days) {
    const list = entries.filter(e => e.day === d);
    const meals = new Set(list.map(e => baseMeal(e.meal)));
    if (!list.length || !fullDay(d, meals.size, marks)) return null;
    if (totals(list).kcal >= floor) return null;
  }
  return { days };
}

/*
  Fasting in Ramadan with what the Diabetes and Ramadan guidelines (IDF-DAR 2021) rate as moderate or
  high risk: reduced kidney function (eGFR under 30 alone is high risk, 30–45 moderate), pregnancy,
  and insulin or a sulfonylurea (low blood sugar). The app asks for their doctor's OK before it plans
  a fast (the clinical review of 2026-11-20); an OK holds for that Ramadan (FAST_OK_DAYS).
  Returns the reasons, in Persian, or [] when none.
*/
export const FAST_OK_DAYS = 40;
export function fastRisks(p) {
  const out = [];
  if ((p?.conditions || []).includes('kidney')) out.push('کم شدن کارکرد کلیه');
  if (p?.pregnancy === 'pregnant') out.push('بارداری');
  if (p?.glucoseMeds) out.push('انسولین یا قرص قند');
  return out;
}
export const fastAllowed = (p, day) => !!p?.fastOK && diffDays(day, p.fastOK) >= 0 && diffDays(day, p.fastOK) < FAST_OK_DAYS;
