/*
  What every tool of TanAra's MCP server shares (MCP.md): the member's clock and the app's day, reading each
  table at most once a call, the shapes the tools answer with, the argument schemas, and writing the profile.

  Plain JS with no Deno or browser API (tests/mcp.test.js runs it in Node). Every number comes from the app's
  own modules, always with the day passed in: their default is the device's clock, which here is the server's.
*/
import { effectiveTargets, kidney } from '../../../js/domain/targets.js';
import { MEALS5, baseMeal, SNACK2_HOUR, meal5ForNow } from '../../../js/domain/meals.js';
import { totals, sortedWeights, rollingAvg, rate4w, logMarks, fullDay } from '../../../js/domain/stats.js';
import { dayQuality } from '../../../js/domain/quality.js';
import { dayFromMidnight } from '../../../js/domain/plan.js';
import { isRamadan } from '../../../js/domain/occasions.js';
import { pauseOn } from '../../../js/domain/pause.js';
import { TAGS_KEY, tagsOf, avoidTest } from '../../../js/domain/health.js';
import { nutrOf } from '../../../js/domain/nutrients.js';
import { TAGS } from '../../../js/domain/health.js';
import { perUnit, recipeTotals, itemTotals } from '../../../js/domain/recipe.js';
import { GRAM, SEED_FOODS } from '../../../js/data/seedFoods.js';
import { DAY_START_HOUR, addDays, diffDays, faFull, fromJalali } from '../../../js/lib/dates.js';

export const DEFAULT_TZ = 'Asia/Tehran';
export const MEAL_KEYS = Object.keys(MEALS5); // breakfast, snack1, lunch, snack2, dinner
export const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const r1 = x => Math.round(x * 10) / 10;
export const num = v => Number(v) || 0;
export const uid = () => crypto.randomUUID();
export const nowIso = ctx => (ctx.now || new Date()).toISOString();

// A mistake the assistant can fix (a wrong id, a day in the future): shown to it as a tool error.
export class ToolError extends Error {}
export const fail = msg => { throw new ToolError(msg); };

/* ---------------- time ---------------- */

// The wall clock in a time zone: { cal: 'YYYY-MM-DD', hour, minute }.
export function clock(tz, now = new Date()) {
  const opts = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  let f;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || DEFAULT_TZ, ...opts }); } catch { f = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ, ...opts }); }
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  return { cal: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, minute: Number(p.minute) };
}
const hourIn = (at, tz) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? null : clock(tz, d).hour; };
export const timeIn = (at, tz) => { const d = new Date(at); if (Number.isNaN(d.getTime())) return null; const c = clock(tz, d); return `${c.cal} ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`; };

// Which of the five meals an entry is in: a plain 'snack' (logged with the four meals) by the hour it was logged.
export function meal5(e, tz) {
  if (e.meal !== 'snack') return e.meal;
  const h = hourIn(e.created_at, tz);
  return h !== null && (h >= SNACK2_HOUR || h < DAY_START_HOUR) ? 'snack2' : 'snack1';
}
// The meal for an hour, as the app picks it (mealForNow in dates.js, then the five meals).
export const mealAt = h => meal5ForNow(h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 19 || h < 2 ? 'dinner' : 'snack', h);

/* ---------------- what one call reads once ---------------- */

// Everything a call reads is read at most once (per request), through these.
export function reader(ctx) {
  const cache = new Map();
  const once = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
  const { db } = ctx;
  const r = {
    profileRow: () => once('profileRow', async () => (await db.select('profile', { cols: 'data,updated_at' }))[0] || null),
    profile: async () => (await r.profileRow())?.data || null,
    // after a write, what the rest of the call sees
    setProfile(data, at) { cache.set('profileRow', Promise.resolve({ data, updated_at: at })); },
    foods: () => once('foods', () => db.select('foods', { order: ['created_at', true] })),
    forget: k => cache.delete(k),
    notesOf: kind => once(`notes:${kind}`, () => db.select('ai_notes', { eq: { kind } })),
    note: key => once(`note:${key}`, async () => (await db.select('ai_notes', { eq: { key } }))[0] || null),
    // the health tags and nutrients of their own foods ({ [food id]: { s, t, c, na } }, health.js)
    tags: async () => (await r.note(TAGS_KEY))?.data || {},
    entries: (from, to) => once(`entries:${from}:${to}`, () => db.select('entries', { gte: { day: from }, lte: { day: to }, order: ['created_at', true], limit: 20000 })),
    weights: () => once('weights', () => db.select('weights', { order: ['day', true] })),
    waists: () => once('waists', () => db.select('waists', { order: ['day', true] })),
    activity: (from, to) => once(`activity:${from}:${to}`, () => db.select('activity', { gte: { day: from }, lte: { day: to }, order: ['day', true] })),
    // the member's time zone (set by the app with the reminders), and the app's day now
    async tz() { return ctx.tz || (ctx.tz = (await r.profile())?.reminders?.tz || DEFAULT_TZ); },
    today: () => once('today', async () => {
      const c = clock(await r.tz(), ctx.now || new Date());
      // before 5 am it is still the day before, unless it is a fasting day (Ramadan: سحری stays with its own day)
      let day = c.cal;
      if (c.hour < DAY_START_HOUR && !(isRamadan(c.cal) && dayFromMidnight(await r.notesOf('pick'), c.cal))) day = addDays(c.cal, -1);
      return { day, hour: c.hour, time: `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}` };
    }),
  };
  return r;
}

/*
  A day as an argument: 'YYYY-MM-DD' (Gregorian, as stored), a Jalali date (year below 1700, e.g. 1405-09-10),
  'today' or 'yesterday' (the app's day: it starts at 5 am), or nothing for today. Never after today unless
  `future` (an event to look forward to).
*/
export async function dayArg(r, v, { future = false } = {}) {
  const t = (await r.today()).day;
  if (v === undefined || v === null || v === '' || v === 'today') return t;
  if (v === 'yesterday') return addDays(t, -1);
  const s = String(v).trim().replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\//g, '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) fail(`"${v}" is not a day: use YYYY-MM-DD (Gregorian), a Jalali YYYY-MM-DD, "today" or "yesterday".`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = y < 1700 ? fromJalali(y, mo, d) : `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (!day || !ISO.test(day) || Number.isNaN(Date.parse(day))) fail(`"${v}" is not a real date.`);
  if (day > t && !future) fail(`${day} is after the member's today (${t}); nothing can be recorded for a day that has not come.`);
  if (future && diffDays(day, t) > 3650) fail(`${day} is more than ten years ahead.`);
  if (diffDays(t, day) > 3650) fail(`${day} is more than ten years ago.`);
  return day;
}

/*
  What the app knows of the bank's foods for health (health.js, nutrients.js): a starter food's tags and nutrients
  come with the app, an own food's from the `food_tags` note (Hooshvareh's, or save_food's). `avoid(id)`: the first
  tag of the food that the member's conditions keep out (the red dot in the app), or null; null when nothing is.
*/
export const SEED_NAMES = new Set(SEED_FOODS.map(f => f.name));
export async function foodHealth(r) {
  const [p, foods, saved, recipes] = await Promise.all([r.profile(), r.foods(), r.tags(), r.notesOf('recipe')]);
  const recipeOf = food => recipes.find(n => n.data?.food_id === food.id)?.data || null;
  return {
    saved, recipeOf,
    tags: f => tagsOf(f, saved, SEED_NAMES, recipeOf),
    nutr: f => nutrOf(f, saved, SEED_NAMES, recipeOf),
    avoid: avoidTest(p?.conditions || [], foods, saved, SEED_NAMES, recipeOf) || (() => null),
  };
}

/* ---------------- shapes the tools answer with ---------------- */

// A food's health side, as search_foods shows it (empty when nothing is known).
export function healthOut(f, h) {
  const tags = h.tags(f), n = h.nutr(f), bad = h.avoid(f.id);
  return {
    ...(tags?.length ? { health_tags: tags.map(t => ({ key: t, label: TAGS[t] })) } : {}),
    ...(n ? { carbs_g_per_unit: r1(n.c), sodium_mg_per_unit: Math.round(n.na) } : {}),
    ...(bad ? { keep_out_for_conditions: TAGS[bad] } : {}),
  };
}

// A recipe (the data of its `recipe:<id>` note, recipe.js) as the tools show it.
export function recipeOut(x) {
  const per = perUnit(x), pot = recipeTotals(x);
  return {
    id: x.id, name: x.name, unit: x.unit, servings: x.servings,
    kcal_per_unit: per.kcal, protein_per_unit: per.protein, grams_per_unit: per.grams,
    pot: { kcal: pot.kcal, protein: pot.protein, raw_grams: pot.grams, cooked_grams: x.cookedGrams || null },
    category: x.category || 'stew', is_veg: !!x.is_veg, food_id: x.food_id || null,
    ingredients: (x.items || []).map(i => ({ name: i.name, grams: i.grams, ...itemTotals(i), food_id: i.food_id || null })),
    steps: x.steps || [],
    ...(x.note ? { note: x.note } : {}), ...(x.minutes ? { minutes: x.minutes } : {}),
  };
}

export const entryOut = (e, tz) => ({
  id: e.id, meal: meal5(e, tz), name: e.name, qty: Number(e.qty), unit: e.unit || '',
  kcal: Math.round(num(e.kcal)), protein: r1(num(e.protein)), is_veg: !!e.is_veg, food_id: e.food_id || null,
  logged_at: timeIn(e.created_at, tz),
});

export const foodOut = f => {
  const g = f.unit === GRAM ? 1 : Number(f.grams);
  return {
    id: f.id, name: f.name, category: f.category, unit: f.unit, grams_per_unit: g > 0 ? g : null,
    kcal_per_unit: r1(num(f.kcal)), protein_per_unit: r1(num(f.protein)),
    ...(g > 0 ? { kcal_per_100g: Math.round(num(f.kcal) / g * 100), protein_per_100g: r1(num(f.protein) / g * 100) } : {}),
    ...(f.unit2 && Number(f.grams2) > 0 ? { unit2: f.unit2, grams_per_unit2: Number(f.grams2) } : {}),
    is_veg: !!f.is_veg, ...(f.barcode ? { barcode: f.barcode } : {}),
  };
};

export const targetsOut = t => ({
  kcal: t.kcal, protein: t.protein, protein_is_limit: !!t.proteinMax, floor_kcal: t.floor, phase: t.phase,
  ...(t.manual ? { set_by_hand: true } : {}), ...(t.teen ? { teen: true } : {}), ...(t.hold ? { no_deficit: true } : {}), ...(t.nursing ? { breastfeeding: true } : {}),
});

/*
  What an assistant must keep in mind on every answer, not only after get_overview (MCP.md, 2026-12-06): the safe
  calorie floor, and each safety rule that applies to this member. Added to the result of every tool that has to do
  with food, weight or targets.
*/
export function safetyOf(p, day) {
  if (!p?.onboarded) return null;
  const t = effectiveTargets(p, day);
  return {
    floor_kcal: t.floor,
    ...(t.hold ? { no_deficit: t.hold } : {}), ...(t.nursing ? { breastfeeding: true } : {}), ...(t.teen ? { teen: true } : {}),
    // with kidney disease protein is a limit even when set by hand (effectiveTargets drops proteinMax then)
    ...(t.proteinMax || kidney(p) ? { protein_is_limit: true } : {}),
    ...(p.edHistory === 'yes' || p.edHistory === 'unsure' ? { eating_disorder_history: true } : {}),
    ...(p.glucoseMeds ? { glucose_lowering_medication: true } : {}),
    ...(pauseOn(p.pauses, day) ? { paused: true } : {}),
  };
}

// One day as the «امروز» screen shows it.
export async function dayView(r, day) {
  const tz = await r.tz();
  const [p, list, foods, marks, acts, weights, waists] = await Promise.all([
    r.profile(), r.entries(day, day), r.foods(), r.notesOf('logday'), r.activity(day, day), r.weights(), r.waists(),
  ]);
  const t = effectiveTargets(p, day);
  const tot = totals(list);
  const q = dayQuality(list, foods, day, t.kcal);
  const meals = {};
  for (const k of MEAL_KEYS) {
    const items = list.filter(e => meal5(e, tz) === k).map(e => entryOut(e, tz));
    meals[k] = { label: MEALS5[k], kcal: items.reduce((s, e) => s + e.kcal, 0), protein: r1(items.reduce((s, e) => s + e.protein, 0)), items };
  }
  const logged = new Set(list.map(e => baseMeal(e.meal))).size;
  const mark = logMarks(marks).get(day);
  return {
    day, day_fa: faFull(day),
    targets: targetsOut(t),
    eaten: { kcal: Math.round(tot.kcal), protein: r1(tot.protein) },
    remaining: { kcal: Math.round(t.kcal - tot.kcal), protein: r1(t.protein - tot.protein) },
    veg_fruit_servings: { eaten: q.veg, goal: q.vegGoal },
    complete: fullDay(day, logged, logMarks(marks)), complete_set_by_member: typeof mark === 'boolean',
    activity_minutes: num(acts.find(a => a.day === day)?.minutes),
    weight_kg: weights.find(w => w.day === day) ? Number(weights.find(w => w.day === day).kg) : null,
    waist_cm: waists.find(w => w.day === day) ? Number(waists.find(w => w.day === day).cm) : null,
    meals,
  };
}

// The weight numbers of «پیشرفت»: the latest weigh-in, the 7-day average, the 4-week pace, the change since the first.
export function trend(weights, day) {
  const s = sortedWeights(weights).filter(w => w.day <= day);
  if (!s.length) return null;
  const last = s[s.length - 1], avg = rollingAvg(s, day), pace = rate4w(s, day);
  return {
    latest: { day: last.day, kg: Number(last.kg) },
    avg7_kg: avg === null ? null : r1(avg),
    pace_kg_per_week_4w: pace === null ? null : Math.round(pace * 100) / 100,
    first: { day: s[0].day, kg: Number(s[0].kg) },
    change_since_first_kg: r1((avg ?? Number(last.kg)) - Number(s[0].kg)),
    weigh_ins: s.length,
  };
}

/*
  Changes the profile the way the app does (it keeps one row, profile.data, sent whole), without losing a change made
  elsewhere at the same moment: `change` gets the current data and returns the new data (or null for no change), and
  the row is written only if nobody wrote it since it was read; else it is read again and `change` runs again.
  The app on the member's phone pulls the new row when it is opened or brought back.
*/
export async function writeProfile(ctx, r, change) {
  for (let i = 0; i < 3; i++) {
    const [row] = await ctx.db.select('profile', { cols: 'data,updated_at' });
    if (!row?.data?.onboarded) fail('The member has not finished the questionnaire in the app yet, so there is no profile to change.');
    const next = change(structuredClone(row.data));
    if (!next) return row.data;
    const at = nowIso(ctx);
    const hit = row.updated_at
      ? await ctx.db.update('profile', { updated_at: row.updated_at }, { data: next, updated_at: at })
      : await ctx.db.upsert('profile', [{ data: next, updated_at: at }], 'user_id');
    if (hit.length) { r.setProfile(next, at); return next; }
  }
  fail('The profile was being changed somewhere else at the same moment; try again.');
}

/* ---------------- argument schemas and tool hints ---------------- */

export const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
export const SET = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

export const DAY = { type: 'string', description: 'The day: YYYY-MM-DD (Gregorian), a Jalali date like 1405-09-10, "today" or "yesterday". Omit for today. The app\'s day starts at 5:00 local time.' };
export const MEAL = { type: 'string', enum: MEAL_KEYS, description: 'breakfast صبحانه, snack1 میان‌وعده‌ی صبح, lunch ناهار, snack2 میان‌وعده‌ی عصر, dinner شام. Omit to use the meal of the current hour.' };
export const ID = { type: 'string', minLength: 1, maxLength: 80 };
