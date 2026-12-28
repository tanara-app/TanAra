/*
  «وضعیت خانواده» (the owner's request, 2026-12-28): how each member is doing, as days and nothing else. A day is active when
  anything was logged on it (food, activity, a weigh-in). Never what was eaten, calories, minutes or weight, and no score or
  rank: the order never follows who does more.

  A member's row, as family_status() gives it: { user_id, name, me, state: 'pause' | 'weekly' | null, food: [day], move: [day],
  seen: [day], last: day | null }.
*/
import { addDays, diffDays, range, weekStart } from '../lib/dates.js';
import { pauseOn } from './pause.js';
import { weighOnlyChosen } from './weighOnly.js';

export const WEEKS = 4;
export const sinceDay = day => addDays(weekStart(day), -7 * (WEEKS - 1));

const days = (rows, ok = () => true) => [...new Set((rows || []).filter(ok).map(x => x.day))].sort();

// This member's own row, from what is on this device: right at once, before the server has it.
export function ownRow({ entries, activity, weights, waists }, p, day) {
  const from = sinceDay(day), inside = d => d >= from && d <= day;
  const food = days(entries), move = days(activity, a => Number(a.minutes) > 0), seen = days([...(weights || []), ...(waists || [])]);
  return {
    me: true, state: pauseOn(p?.pauses, day) ? 'pause' : weighOnlyChosen(p) ? 'weekly' : null,
    food: food.filter(inside), move: move.filter(inside), seen: seen.filter(inside),
    last: [...food, ...move, ...seen].filter(d => d <= day).sort().pop() || null,
  };
}

// One member as the page shows them, seen on `day`: a cell for every day of the last WEEKS weeks, and the last seven of them.
export function view(r, day) {
  const food = new Set(r.food), move = new Set(r.move), on = new Set([...food, ...move, ...(r.seen || [])]);
  const cells = range(sinceDay(day), day).map(d => ({ day: d, on: on.has(d), food: food.has(d), move: move.has(d) }));
  // today is not over: a run up to yesterday still stands
  let run = 0;
  for (let d = on.has(day) ? day : addDays(day, -1); on.has(d); d = addDays(d, -1)) run++;
  return {
    ...r, cells, week: range(addDays(day, -6), day).map(d => ({ day: d, on: on.has(d) })), today: cells.at(-1),
    count: cells.filter(c => c.on).length, moves: cells.filter(c => c.move).length, run,
    gap: r.last ? Math.max(0, diffDays(day, r.last)) : null,
  };
}

// Their state in a word or two. fa: Persian digits.
export function word(v, fa) {
  if (v.gap === 0) return 'امروز فعال';
  if (v.state === 'pause') return 'در استراحت';
  if (v.gap === null) return 'هنوز شروع نکرده';
  if (v.gap === 1) return 'دیروز';
  if (v.gap < 7) return `${fa(v.gap)} روز پیش`;
  if (v.state === 'weekly' && v.gap < 14) return 'هفتگی';
  return v.gap < 30 ? `${fa(Math.floor(v.gap / 7))} هفته پیش` : `${fa(Math.floor(v.gap / 30))} ماه پیش`;
}

// Always the same order: this member, then the others by name.
export const order = rows => [...rows].sort((a, b) => Number(!!b.me) - Number(!!a.me) || String(a.name).localeCompare(String(b.name), 'fa'));
