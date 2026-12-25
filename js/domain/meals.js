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

// The meal for now, of the five: like mealForNow, with the snack split at SNACK2_HOUR.
export function meal5ForNow(meal4, hour = new Date().getHours()) {
  if (meal4 !== 'snack') return meal4;
  return evening(hour) ? 'snack2' : 'snack1';
}

// Where a day has got to, for sharing what is left of it (openMeals in portion.js): the meal of the clock today, the
// dinner of a day before, and dinner too in the hours after midnight, which are still the night of the app's day.
export function mealNow(day, todayDay, hour = new Date().getHours()) {
  if (day < todayDay || hour < DAY_START_HOUR || hour >= 19) return 'dinner';
  return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : 'snack2';
}
