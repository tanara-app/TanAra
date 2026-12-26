/*
  The meals an entry is logged in. Pure; it imports only lib/dates.js (which imports nothing), so any
  module can use it.

  The four everyone sees: صبحانه، ناهار، شام، میان‌وعده ('snack'). The today screen
  (REDESIGN.md) shows five, each snack with its own name in the database (from 2026-11-12): 'snack1' (میان‌وعده‌ی
  صبح, between breakfast and lunch) and 'snack2' (میان‌وعده‌ی عصر, between lunch and dinner). A plain
  'snack' (logged with four meals) is placed in one of them by the hour it was logged. Every view that
  knows four meals counts 'snack1' and 'snack2' as the snack (baseMeal).
*/
import { DAY_START_HOUR } from '../lib/dates.js';

export const MEALS = {
  breakfast: 'صبحانه',
  lunch: 'ناهار',
  dinner: 'شام',
  snack: 'میان‌وعده',
};

export const MEALS5 = {
  breakfast: 'صبحانه',
  snack1: 'میان‌وعده‌ی صبح',
  lunch: 'ناهار',
  snack2: 'میان‌وعده‌ی عصر',
  dinner: 'شام',
};

// a plain snack logged from this hour on was the afternoon one (and so was one logged after midnight,
// before the app's day starts: it is the night of the day before)
export const SNACK2_HOUR = 15;
const evening = h => h >= SNACK2_HOUR || h < DAY_START_HOUR;

export const isSnack = m => m === 'snack' || m === 'snack1' || m === 'snack2';
export const baseMeal = m => (isSnack(m) ? 'snack' : m);
export const mealLabel = m => MEALS5[m] || MEALS[m];

// Which of the five an entry belongs to: a plain snack by the hour it was logged.
export function meal5(e) {
  if (e.meal !== 'snack') return e.meal;
  const at = new Date(e.created_at);
  return !Number.isNaN(at.getTime()) && evening(at.getHours()) ? 'snack2' : 'snack1';
}

// The meal for now, of the five: the snack split at SNACK2_HOUR.
function meal5ForNow(meal4, hour) {
  if (meal4 !== 'snack') return meal4;
  return evening(hour) ? 'snack2' : 'snack1';
}

/*
  The hours of the three main meals, set by the member in «تنظیمات» ← «ساعت وعده‌ها» (the owner, 2026-12-26: their sleep
  and meals move about): profile.mealHours { breakfast, lunch, dinner }, 'HH:MM', when they usually eat each. A main
  meal's turn starts LEAD minutes before its hour, a snack's halfway between the meals around it (if that is earlier).
  Without them the app's fixed hours stand; DEFAULT_MEAL_HOURS says about the same as three hours.
*/
export const MAIN3 = ['breakfast', 'lunch', 'dinner'];
export const DEFAULT_MEAL_HOURS = { breakfast: '08:00', lunch: '12:00', dinner: '20:00' };
const LEAD = 60;
// minutes in the app's day: after midnight comes after the evening
const appMin = min => (min < DAY_START_HOUR * 60 ? min + 1440 : min);
const minOf = s => (/^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? appMin(Number(s.slice(0, 2)) * 60 + Number(s.slice(3))) : NaN);
// three real times, in the order of the day
export const mealHoursOk = h => MAIN3.every(m => minOf(h?.[m]) >= 0) && !misplaced(h).length;
// the meals not after the one before them, with that one
export const misplaced = h => MAIN3.filter((m, k) => [k - 1, k].some(i => i >= 0 && i < 2 && !(minOf(h[MAIN3[i]]) < minOf(h[MAIN3[i + 1]]))));
export const mealHoursOf = p => (mealHoursOk(p?.mealHours) ? p.mealHours : null);

// Whose turn it is, of the five, by the member's own hours; `min`: minutes since midnight.
function turnAt(min, hours) {
  const [b, l, d] = MAIN3.map(m => minOf(hours[m]));
  const at = appMin(min);
  if (at >= d - LEAD) return 'dinner';
  if (at >= (l + d) / 2) return 'snack2';
  if (at >= l - LEAD) return 'lunch';
  return at >= (b + l) / 2 ? 'snack1' : 'breakfast';
}
const minutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// The meal a sheet opens on, of the five.
export function mealToLog(hours, min = minutes()) {
  if (hours) return turnAt(min, hours);
  const h = Math.floor(min / 60);
  return meal5ForNow(h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 19 || h < 2 ? 'dinner' : 'snack', h);
}

// Where a day has got to, for sharing what is left of it (openMeals in portion.js): the meal of the clock today (by
// the member's `hours`, if set), the dinner of a day before, and dinner too in the hours after midnight, which are
// still the night of the app's day.
export function mealNow(day, todayDay, min = minutes(), hours = null) {
  const hour = min / 60;
  if (day < todayDay || hour < DAY_START_HOUR) return 'dinner';
  if (hours) return turnAt(min, hours);
  return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 19 ? 'snack2' : 'dinner';
}
