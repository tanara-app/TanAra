/*
  «دارو و مکمل»: what a member takes again and again (a medicine, whey, creatine), on the weekdays and at the
  times they set, with an alarm (js/ui/doses.js in the app, supabase/functions/remind when it is closed).

  profile.data.doses: { tz, list: [{ id, name, amount, days: [0..6 as Date.getDay], times: [{ at: 'HH:MM', from }], on }] }
    from: 'YYYY-MM-DD HH:MM', when that time was set, so a time already past that day is not shown as missed.
    past: [{ at, days, from, to }], times it no longer has or had on other weekdays, so the report of a past day is
    what was due that day, not what today's plan would make of it.
  Each time taken is its own note, `dose:<day>:<id>@<HH:MM>` with data { state: 'took' | 'skip' | 'snooze', at, until },
  not one note a day: two devices (or the MCP) marking at once must not lose a mark, or a medicine rings again
  after it was taken.
  Days here are calendar days, not the app's day that starts at 5: an alarm is a time of the clock.
  Pure functions; the wall clock comes in as now = { day, min }. The app, `remind` and `mcp` all import this file.
*/
import { addDays } from '../lib/dates.js';

export const DOSES_MAX = 20, TIMES_MAX = 6, SNOOZE_MIN = 10, PAST_MAX = 60;
// minutes after its time that an unanswered one rings (again), and how long the app still rings when opened
export const RING_SLOTS = [0, 5, 10, 20, 30], RING_FOR = 35;
const LATE_MIN = 6 * 60; // after midnight, yesterday's stay on the list this long
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // Saturday first
export const DAY_FA = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'];
export const KEY_RE = /^dose:\d{4}-\d{2}-\d{2}:[\w-]+@\d{2}:\d{2}$/;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = n => String(n).padStart(2, '0');
const minOf = at => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
const abs = (day, min) => Math.round(Date.parse(`${day}T00:00:00Z`) / 60000) + min;
const absStamp = s => abs(s.slice(0, 10), minOf(s.slice(11)));
export const stamp = now => `${now.day} ${pad(Math.floor(now.min / 60))}:${pad(now.min % 60)}`;
// `now` plus some minutes, over midnight too
export function later(now, minutes) {
  const m = now.min + minutes;
  return { day: addDays(now.day, Math.floor(m / 1440)), min: ((m % 1440) + 1440) % 1440 };
}

export const doseKey = (day, id, at) => `dose:${day}:${id}@${at}`;
// Read with care: the profile is written by the member's own devices, an imported backup and the MCP, and the server
// rings from it for everyone, so a broken item is left out here and nothing odd reaches a screen.
const isStamp = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(s) && !Number.isNaN(Date.parse(s.slice(0, 10)));
const cleanDays = l => (Array.isArray(l) ? [...new Set(l)].filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : []);
const cleanTimes = l => (Array.isArray(l) ? l.filter(t => typeof t?.at === 'string' && TIME_RE.test(t.at)) : []);
export function doseList(data) {
  const l = data?.doses?.list;
  if (!Array.isArray(l)) return [];
  return l.filter(d => typeof d?.id === 'string' && /^[\w-]{1,40}$/.test(d.id) && typeof d.name === 'string').slice(0, DOSES_MAX).map(d => {
    const past = cleanTimes(d.past).filter(t => isStamp(t.from) && isStamp(t.to)).slice(-PAST_MAX)
      .map(t => ({ at: t.at, days: cleanDays(t.days), from: t.from, to: t.to }));
    return {
      id: d.id, name: d.name.slice(0, 60), amount: typeof d.amount === 'string' ? d.amount.slice(0, 40) : '', days: cleanDays(d.days),
      times: cleanTimes(d.times).slice(0, TIMES_MAX).map(t => ({ at: t.at, ...(isStamp(t.from) ? { from: t.from } : {}) })),
      on: !!d.on, ...(past.length ? { past } : {}),
    };
  });
}
// Their marks from the notes: Map(key → { state, until })
export const doseMarks = notes => new Map((notes || []).filter(n => n.kind === 'dose').map(n => [n.key, n.data || {}]));

const closed = m => m?.state === 'took' || m?.state === 'skip';
const dowOf = day => new Date(`${day}T12:00:00Z`).getUTCDay();

// The doses of one calendar day, in order of time.
export function dayDoses(list, marks, day) {
  const dow = dowOf(day), out = [];
  const seen = new Set();
  for (const d of list) {
    const plan = [...(d.on ? d.times.map(t => ({ ...t, days: d.days })) : []), ...(d.past || [])];
    for (const t of plan) {
      const key = doseKey(day, d.id, t.at), m = marks.get(key), when = abs(day, minOf(t.at));
      if (seen.has(key) || !t.days.includes(dow)) continue;
      // an answered one stays whatever changed since
      if (!closed(m) && ((t.from && when < absStamp(t.from)) || (t.to && when >= absStamp(t.to)))) continue;
      seen.add(key);
      out.push({ key, id: d.id, name: d.name, amount: d.amount || '', day, at: t.at, state: m?.state || null, until: m?.until || null });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

// What the list of «امروز» shows: today's, and just after midnight yesterday's still open ones.
export function todayDoses(list, marks, now) {
  const at = abs(now.day, now.min);
  const late = dayDoses(list, marks, addDays(now.day, -1)).filter(o => !closed(o) && at - abs(o.day, minOf(o.at)) <= LATE_MIN);
  return [...late, ...dayDoses(list, marks, now.day)];
}

// Open ones whose time has come (the number on the tile).
export const overdue = (list, marks, now) => todayDoses(list, marks, now)
  .filter(o => !closed(o) && abs(o.day, minOf(o.at)) <= abs(now.day, now.min));

// What rings at `now`: open, its time (or the end of its snooze) at most RING_FOR minutes ago. `slot` is the last
// of RING_SLOTS reached, `ring` a mark of that very ring, so the server sends each one once.
export function ringing(list, marks, now) {
  const t = abs(now.day, now.min);
  return [...dayDoses(list, marks, addDays(now.day, -1)), ...dayDoses(list, marks, now.day)].flatMap(o => {
    if (closed(o)) return [];
    const base = o.state === 'snooze' && o.until ? absStamp(o.until) : abs(o.day, minOf(o.at));
    const past = t - base;
    if (past < 0 || past >= RING_FOR) return [];
    const slot = RING_SLOTS.filter(s => s <= past).pop();
    return [{ ...o, slot, ring: `${o.key}#${base + slot}` }];
  });
}

// The list with one item added or changed (by its id). Throws an Error with `code` on input that cannot be kept.
export function putDose(list, input, now) {
  const bad = code => { throw Object.assign(new Error(code), { code }); };
  const old = list.find(d => d.id === input.id);
  const name = String(input.name ?? old?.name ?? '').trim().slice(0, 60);
  if (!name) bad('name');
  const days = [...new Set(input.days ?? old?.days ?? EVERY_DAY)].filter(d => EVERY_DAY.includes(d)).sort();
  if (!days.length) bad('days');
  const ats = [...new Set(input.times ?? old?.times.map(t => t.at) ?? [])].filter(t => TIME_RE.test(t)).sort();
  if (!ats.length) bad('times');
  if (ats.length > TIMES_MAX) bad('many_times');
  if (!old && list.length >= DOSES_MAX) bad('many');
  const on = input.on ?? old?.on ?? true;
  const from = stamp(now);
  // a time that was there keeps its start; a new one, and all of them on other weekdays or turned on again, start now
  const same = !!old?.on && !!on && days.join() === old.days.join();
  const kept = at => (same ? old.times.find(t => t.at === at)?.from : null) || from;
  // what goes is kept for the report: up to now, or up to this morning when today no longer has it (a time set
  // wrong and put right is not a missed one)
  const gone = !old?.on ? [] : old.times.filter(t => !same || !ats.includes(t.at)).map(t => ({
    at: t.at, days: old.days, from: t.from, to: on && ats.includes(t.at) && days.includes(dowOf(now.day)) ? from : `${now.day} 00:00`,
  })).filter(t => t.from < t.to);
  const past = [...(old?.past || []), ...gone].slice(-PAST_MAX);
  const item = {
    id: old?.id || input.id, name, amount: String(input.amount ?? old?.amount ?? '').trim().slice(0, 40),
    days, times: ats.map(at => ({ at, from: kept(at) })), on: !!on, ...(past.length ? { past } : {}),
  };
  return old ? list.map(d => (d.id === old.id ? item : d)) : [...list, item];
}

/*
  The report: every dose of each day of `days` (YYYY-MM-DD, in order) up to now, as took, missed or still open.
  «این بار نه» is one not taken (its state stays `skip`). An unanswered one is missed once its day is over (just
  after midnight it is still open, as on the list). Returns { days: Map(day → doses with `is`), took, missed }.
*/
export function doseReport(list, marks, days, now) {
  const t = abs(now.day, now.min), out = { days: new Map(), took: 0, missed: 0 };
  for (const day of days) {
    if (day > now.day) break;
    const doses = dayDoses(list, marks, day).map(o => {
      const open = !closed(o) && (day === now.day || (day === addDays(now.day, -1) && t - abs(day, minOf(o.at)) <= LATE_MIN));
      return { ...o, is: o.state === 'took' ? 'took' : open ? 'open' : 'missed' };
    });
    out.days.set(day, doses);
    for (const o of doses) if (o.is !== 'open') out[o.is]++;
  }
  return out;
}
// The first day anything was due, or null.
export const firstDay = list => list.flatMap(d => [...d.times, ...(d.past || [])]).map(t => (t.from || '').slice(0, 10)).filter(Boolean).sort()[0] || null;

export const daysText = days => (days.length === 7 ? 'هر روز' : WEEK_ORDER.filter(d => days.includes(d)).map(d => DAY_FA[d]).join('، '));

// The notification of what rings: one for all of them.
export function ringNote(items) {
  const line = o => (o.amount ? `${o.name}، ${o.amount}` : o.name);
  return {
    ring: true, tag: 'dose', url: './#/doses', title: items.length === 1 ? items[0].name : 'وقت خوردن',
    body: items.length === 1 ? items[0].amount || 'وقت خوردنش است' : items.map(line).join('\n'),
    took: items.map(o => o.key),
  };
}
