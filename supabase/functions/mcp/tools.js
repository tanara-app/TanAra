/*
  The tools of TanAra's MCP server (MCP.md): what an AI assistant a member connected to their own account
  (Claude, ChatGPT, any MCP client) can read and change there.

  Plain JS with no Deno or browser API: the Edge Function (index.ts) runs it against Supabase with the
  member's own token, so every table is RLS-locked to them, and tests/mcp.test.js runs it in Node against an
  in-memory database (`db` below is the same small interface for both, see db.js).

  Every number is worked out the way the app works it out, with the app's own modules: the targets of the
  day (effectiveTargets), the app's day that starts at 5 am in the member's time zone, the five meals, the
  calories of a bank food (photoItems, as for a photographed plate), the 7-day average and the 4-week pace
  of «پیشرفت». A write makes the same row the app makes, so the app shows it as its own once it pulls.

  When a feature of the app is added, changed or removed, this file and MCP.md change with it (CLAUDE.md).
*/
import { effectiveTargets, ageOn, CONDITIONS, ACTIVITY } from '../../../js/domain/targets.js';
import { MEALS5, baseMeal, SNACK2_HOUR, meal5ForNow } from '../../../js/domain/meals.js';
import { totals, sortedWeights, rollingAvg, rate4w, logMarks, fullDay, LOGDAY_KEY, ACTIVITY_GOAL, activityWeek, waistToHeight, WHTR_GOAL } from '../../../js/domain/stats.js';
import { dayQuality } from '../../../js/domain/quality.js';
import { photoItems } from '../../../js/domain/photo.js';
import { perUnit } from '../../../js/domain/recipe.js';
import { dayFromMidnight } from '../../../js/domain/plan.js';
import { isRamadan } from '../../../js/domain/occasions.js';
import { pauseOn } from '../../../js/domain/pause.js';
import { tipOfDay } from '../../../js/domain/tips.js';
import { TIPS } from '../../../js/data/tips.js';
import { CATEGORIES, GRAM } from '../../../js/data/seedFoods.js';
import { DAY_START_HOUR, addDays, diffDays, weekStart, faFull, fromJalali } from '../../../js/lib/dates.js';
import { norm } from '../../../js/lib/fa.js';

export const DEFAULT_TZ = 'Asia/Tehran';
const MEAL_KEYS = Object.keys(MEALS5); // breakfast, snack1, lunch, snack2, dinner
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const r1 = x => Math.round(x * 10) / 10;
const num = v => Number(v) || 0;
const uid = () => crypto.randomUUID();

// A mistake the assistant can fix (a wrong id, a day in the future): shown to it as a tool error.
export class ToolError extends Error {}
const fail = msg => { throw new ToolError(msg); };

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
const timeIn = (at, tz) => { const d = new Date(at); if (Number.isNaN(d.getTime())) return null; const c = clock(tz, d); return `${c.cal} ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`; };

// Which of the five meals an entry is in: a plain 'snack' (logged with the four meals) by the hour it was logged.
function meal5(e, tz) {
  if (e.meal !== 'snack') return e.meal;
  const h = hourIn(e.created_at, tz);
  return h !== null && (h >= SNACK2_HOUR || h < DAY_START_HOUR) ? 'snack2' : 'snack1';
}
// The meal for an hour, as the app picks it (mealForNow in dates.js, then the five meals).
const mealAt = h => meal5ForNow(h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 19 || h < 2 ? 'dinner' : 'snack', h);

/* ---------------- what one call reads once ---------------- */

// Everything a call reads is read at most once (per request), through these.
function reader(ctx) {
  const cache = new Map();
  const once = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
  const { db } = ctx;
  const r = {
    profile: () => once('profile', async () => (await db.select('profile', { cols: 'data' }))[0]?.data || null),
    foods: () => once('foods', () => db.select('foods', { order: ['created_at', true] })),
    notesOf: kind => once(`notes:${kind}`, () => db.select('ai_notes', { eq: { kind } })),
    entries: (from, to) => once(`entries:${from}:${to}`, () => db.select('entries', { gte: { day: from }, lte: { day: to }, order: ['created_at', true], limit: 5000 })),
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
  'today' or 'yesterday' (the app's day: it starts at 5 am), or nothing for today. Never after today.
*/
async function dayArg(r, v) {
  const t = (await r.today()).day;
  if (v === undefined || v === null || v === '' || v === 'today') return t;
  if (v === 'yesterday') return addDays(t, -1);
  const s = String(v).trim().replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\//g, '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) fail(`"${v}" is not a day: use YYYY-MM-DD (Gregorian), a Jalali YYYY-MM-DD, "today" or "yesterday".`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let day = y < 1700 ? fromJalali(y, mo, d) : `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (!day || !ISO.test(day) || Number.isNaN(Date.parse(day))) fail(`"${v}" is not a real date.`);
  if (day > t) fail(`${day} is after the member's today (${t}); nothing can be recorded for a day that has not come.`);
  if (diffDays(t, day) > 3650) fail(`${day} is more than ten years ago.`);
  return day;
}

/* ---------------- shapes the tools answer with ---------------- */

const entryOut = (e, tz) => ({
  id: e.id, meal: meal5(e, tz), name: e.name, qty: Number(e.qty), unit: e.unit || '',
  kcal: Math.round(num(e.kcal)), protein: r1(num(e.protein)), is_veg: !!e.is_veg, food_id: e.food_id || null,
  logged_at: timeIn(e.created_at, tz),
});

const foodOut = f => {
  const g = f.unit === GRAM ? 1 : Number(f.grams);
  return {
    id: f.id, name: f.name, category: f.category, unit: f.unit, grams_per_unit: g > 0 ? g : null,
    kcal_per_unit: r1(num(f.kcal)), protein_per_unit: r1(num(f.protein)),
    ...(g > 0 ? { kcal_per_100g: Math.round(num(f.kcal) / g * 100), protein_per_100g: r1(num(f.protein) / g * 100) } : {}),
    ...(f.unit2 && Number(f.grams2) > 0 ? { unit2: f.unit2, grams_per_unit2: Number(f.grams2) } : {}),
    is_veg: !!f.is_veg, ...(f.barcode ? { barcode: f.barcode } : {}),
  };
};

const targetsOut = t => ({
  kcal: t.kcal, protein: t.protein, protein_is_limit: !!t.proteinMax, floor_kcal: t.floor, phase: t.phase,
  ...(t.manual ? { set_by_hand: true } : {}), ...(t.teen ? { teen: true } : {}), ...(t.hold ? { no_deficit: true } : {}), ...(t.nursing ? { breastfeeding: true } : {}),
});

// One day as the «امروز» screen shows it.
async function dayView(r, day) {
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
function trend(weights, day) {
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

/* ---------------- the tools ---------------- */

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const SET = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

const DAY = { type: 'string', description: 'The day: YYYY-MM-DD (Gregorian), a Jalali date like 1405-09-10, "today" or "yesterday". Omit for today. The app\'s day starts at 5:00 local time.' };
const MEAL = { type: 'string', enum: MEAL_KEYS, description: 'breakfast صبحانه, snack1 میان‌وعده‌ی صبح, lunch ناهار, snack2 میان‌وعده‌ی عصر, dinner شام. Omit to use the meal of the current hour.' };

export const TOOLS = [
  {
    name: 'get_overview',
    title: 'Overview of the member',
    description: 'Start here. The member\'s profile (sex, age, height, activity, medical conditions, goal weight), their phase and today\'s calorie and protein targets with the safe calorie floor, what they have eaten today and what is left, the weight trend, any pause, and today\'s tip from the app. Read this before giving advice.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async run(r) {
      const [p, now] = await Promise.all([r.profile(), r.today()]);
      if (!p?.onboarded) return { onboarded: false, note: 'The member has not finished the questionnaire in the app yet, so there are no targets.' };
      const day = now.day;
      const [view, weights, acts] = await Promise.all([dayView(r, day), r.weights(), r.activity(weekStart(day), day)]);
      const t = effectiveTargets(p, day);
      const pause = pauseOn(p.pauses, day);
      const tip = tipOfDay(TIPS, p, day);
      const ws = weekStart(day);
      return {
        now: { day, day_fa: view.day_fa, local_time: now.time, time_zone: await r.tz(), meal_now: mealAt(now.hour) },
        profile: {
          sex: p.sex, age: ageOn(p, day), height_cm: Number(p.heightCm) || null,
          activity_level: ACTIVITY[p.activity]?.label || p.activity || null,
          conditions: (p.conditions || []).map(k => ({ key: k, label: CONDITIONS[k] || k })),
          ...(String(p.medications || '').trim() ? { medications: String(p.medications).trim() } : {}),
          ...(p.glucoseMeds ? { glucose_lowering_medication: true } : {}),
          ...(p.pregnancy && p.pregnancy !== 'no' ? { pregnancy: p.pregnancy } : {}),
          eating_disorder_history: p.edHistory === 'yes' || p.edHistory === 'unsure',
          goal_weight_kg: Number(p.goalKg) > 0 ? Number(p.goalKg) : null,
          started: p.startDate || null,
        },
        phase: { key: t.phase, label: { loss: 'کاهش وزن', maintain: 'نگهداری وزن', break: 'استراحت از رژیم' }[t.phase] },
        targets: targetsOut(t),
        today: { eaten: view.eaten, remaining: view.remaining, veg_fruit_servings: view.veg_fruit_servings, meals_logged: MEAL_KEYS.filter(k => view.meals[k].items.length) },
        weight: trend(weights, day),
        activity_this_week: { minutes: activityWeek(acts, ws), goal: ACTIVITY_GOAL[t.phase] || 150, week_starts: ws },
        ...(pause ? { paused: { from: pause.from, to: pause.to, note: 'The member paused the app («مکث»): no pressure to log or weigh.' } } : {}),
        ...(tip ? { tip_of_the_day: { title: tip.title, body: tip.body } } : {}),
      };
    },
  },
  {
    name: 'get_day',
    title: 'One day\'s food log',
    description: 'One day as the app\'s «امروز» screen shows it: every entry (with its id, for update_entry and delete_entry) in the five meals, the totals against that day\'s targets, what is left, vegetable and fruit servings, whether the day counts as fully logged, activity minutes and the weight of that day.',
    inputSchema: { type: 'object', properties: { day: DAY }, additionalProperties: false },
    annotations: READ,
    async run(r, a) { return dayView(r, await dayArg(r, a.day)); },
  },
  {
    name: 'get_days',
    title: 'Daily totals over a period',
    description: 'For each day from `from` to `to` (at most 120 days): calories, protein, vegetable and fruit servings, meals logged, whether the day is fully logged, the calorie target, activity minutes and weight. Plus averages over the fully logged days. For questions about weeks and months.',
    inputSchema: { type: 'object', properties: { from: DAY, to: DAY }, required: ['from'], additionalProperties: false },
    annotations: READ,
    async run(r, a) {
      const from = await dayArg(r, a.from), to = await dayArg(r, a.to);
      if (from > to) fail('`from` is after `to`.');
      if (diffDays(to, from) >= 120) fail('At most 120 days at a time.');
      const [p, list, foods, marks, acts, weights] = await Promise.all([r.profile(), r.entries(from, to), r.foods(), r.notesOf('logday'), r.activity(from, to), r.weights()]);
      const m = logMarks(marks);
      const days = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const es = list.filter(e => e.day === d);
        const tot = totals(es);
        const meals = new Set(es.map(e => baseMeal(e.meal))).size;
        days.push({
          day: d, kcal: Math.round(tot.kcal), protein: r1(tot.protein), veg_fruit_servings: dayQuality(es, foods, d, 0).veg,
          meals_logged: meals, complete: fullDay(d, meals, m), target_kcal: effectiveTargets(p, d).kcal,
          activity_minutes: num(acts.find(x => x.day === d)?.minutes),
          weight_kg: weights.find(w => w.day === d) ? Number(weights.find(w => w.day === d).kg) : null,
        });
      }
      const full = days.filter(d => d.complete);
      const avg = k => (full.length ? Math.round(full.reduce((s, d) => s + d[k], 0) / full.length) : null);
      return { from, to, days, complete_days: full.length, average_of_complete_days: { kcal: avg('kcal'), protein: avg('protein'), target_kcal: avg('target_kcal') } };
    },
  },
  {
    name: 'get_entries',
    title: 'Find logged foods',
    description: 'The logged food entries from `from` to `to` (at most 92 days), each with its id, optionally only those whose name contains `query` or in one meal. For finding an entry to correct, or how often something was eaten.',
    inputSchema: {
      type: 'object',
      properties: { from: DAY, to: DAY, query: { type: 'string', maxLength: 60, description: 'Part of the food\'s name, in Persian.' }, meal: { ...MEAL, description: 'Only this meal.' } },
      required: ['from'], additionalProperties: false,
    },
    annotations: READ,
    async run(r, a) {
      const from = await dayArg(r, a.from), to = await dayArg(r, a.to);
      if (from > to) fail('`from` is after `to`.');
      if (diffDays(to, from) >= 92) fail('At most 92 days at a time.');
      const tz = await r.tz();
      const q = a.query ? norm(a.query) : '';
      const out = (await r.entries(from, to))
        .filter(e => (!q || norm(e.name).includes(q)) && (!a.meal || meal5(e, tz) === a.meal))
        .map(e => ({ day: e.day, ...entryOut(e, tz) }));
      return { from, to, count: out.length, entries: out.slice(0, 400), ...(out.length > 400 ? { truncated: true } : {}) };
    },
  },
  {
    name: 'get_body',
    title: 'Weight, waist and activity',
    description: 'Weigh-ins and waist measurements (newest last) with the numbers of the app\'s «پیشرفت» screen: the 7-day average, the pace over 4 weeks (kg a week, negative is losing), the change since the first weigh-in, the goal weight, the waist-to-height ratio, and activity minutes this week against the weekly goal. Quote the pace and the change from here; do not work them out from the list.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 7, maximum: 3650, description: 'How many days back to list (default 90). The trend numbers always use all the data.' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a) {
      const [p, now, weights, waists] = await Promise.all([r.profile(), r.today(), r.weights(), r.waists()]);
      const day = now.day, from = addDays(day, -((a.days || 90) - 1)), ws = weekStart(day);
      const acts = await r.activity(addDays(ws, -21), day);
      const lastWaist = waists.length ? waists[waists.length - 1] : null;
      const whtr = lastWaist ? waistToHeight(Number(lastWaist.cm), Number(p?.heightCm)) : null;
      const phase = effectiveTargets(p, day).phase;
      return {
        today: day,
        weight: trend(weights, day),
        goal_weight_kg: Number(p?.goalKg) > 0 ? Number(p.goalKg) : null,
        weigh_ins: weights.filter(w => w.day >= from).map(w => ({ day: w.day, kg: Number(w.kg) })),
        waists: waists.filter(w => w.day >= from).map(w => ({ day: w.day, cm: Number(w.cm) })),
        waist_to_height: whtr === null ? null : { ratio: Math.round(whtr * 100) / 100, healthy_below: WHTR_GOAL },
        activity: {
          goal_minutes_a_week: ACTIVITY_GOAL[phase] || 150,
          weeks: [0, 1, 2, 3].map(k => { const w = addDays(ws, -7 * k); return { week_starts: w, minutes: activityWeek(acts, w) }; }),
        },
      };
    },
  },
  {
    name: 'search_foods',
    title: 'Search the food bank',
    description: 'The member\'s own food bank («بانک غذا»): each food with its id, unit, grams in one unit, calories and protein per unit (and per 100 g), and a second unit if it has one. Search it before logging: a food from the bank is logged with its id and the app works out the calories. Names are Persian; try a shorter or different word if nothing comes.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 60, description: 'Part of the name, in Persian. Omit to list the foods.' },
        category: { type: 'string', enum: Object.keys(CATEGORIES), description: 'Only this category.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Default 25.' },
      },
      additionalProperties: false,
    },
    annotations: READ,
    async run(r, a) {
      const q = a.query ? norm(a.query) : '';
      const scored = [];
      for (const f of await r.foods()) {
        if (a.category && f.category !== a.category) continue;
        const n = norm(f.name);
        const s = !q ? 3 : n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : q.split(' ').every(w => n.includes(w)) ? 3 : -1;
        if (s >= 0) scored.push([s, f]);
      }
      scored.sort((x, y) => x[0] - y[0] || x[1].name.length - y[1].name.length);
      const limit = a.limit || 25;
      return { count: scored.length, foods: scored.slice(0, limit).map(([, f]) => ({ ...foodOut(f), category_label: CATEGORIES[f.category] || f.category })), categories: CATEGORIES };
    },
  },
  {
    name: 'get_recipes',
    title: 'The member\'s recipes',
    description: 'The recipes saved in «رسپی‌ها»: name, the unit a serving is logged in, calories and protein per unit (worked out from their own pot), the ingredients by weight and the steps.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', maxLength: 60, description: 'Part of the name.' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a) {
      const q = a.query ? norm(a.query) : '';
      const out = [];
      for (const n of await r.notesOf('recipe')) {
        const x = n.data || {};
        if (!x.name || (q && !norm(x.name).includes(q))) continue;
        const per = perUnit(x);
        out.push({
          name: x.name, unit: x.unit, servings: x.servings, kcal_per_unit: per?.kcal ?? null, protein_per_unit: per?.protein ?? null,
          food_id: x.food_id || null, ingredients: (x.items || []).map(i => ({ name: i.name, grams: i.grams })), steps: x.steps || [],
          ...(x.minutes ? { minutes: x.minutes } : {}),
        });
      }
      return { count: out.length, recipes: out };
    },
  },
  {
    name: 'get_shopping_list',
    title: 'The family shopping list',
    description: 'The one shopping list the whole family shares («لیست خرید»): each item with its id, amount, who wants it and whether it was bought.',
    inputSchema: { type: 'object', properties: { include_bought: { type: 'boolean', description: 'Also the items already bought (default false).' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      const rows = (await ctx.db.rpc('family_shop_list')) || [];
      const items = rows.filter(i => a.include_bought || !i.done)
        .map(i => ({ id: i.id, name: i.name, amount: i.amount || '', for: i.who || null, mine: !!i.me, bought: !!i.done }));
      return { count: items.length, items };
    },
  },
  {
    name: 'get_articles',
    title: 'The weekly magazine',
    description: 'The app\'s weekly magazine («مجله»), one evidence-based article a week for the whole family. Without `week`: the list of articles, newest first. With `week` (the Saturday it came out): that whole article with its key points, the thing to try this week and its sources.',
    inputSchema: { type: 'object', properties: { week: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD of the article\'s week, from the list.' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      if (a.week) {
        const [row] = await ctx.db.select('magazine', { cols: 'week,data', eq: { status: 'ready', week: a.week } });
        if (!row) fail(`No article for the week of ${a.week}.`);
        const d = row.data || {};
        return { week: row.week, title: d.title, summary: d.summary, minutes: d.minutes, body: d.body, key_points: d.key_points, try_this: d.try_this, evidence: d.evidence, sources: d.sources };
      }
      const rows = await ctx.db.select('magazine', { cols: 'week,data', eq: { status: 'ready' }, order: ['week', false], limit: 60 });
      return { articles: rows.map(x => ({ week: x.week, title: x.data?.title, summary: x.data?.summary, category: x.data?.category })) };
    },
  },

  /* ---- writes ---- */
  {
    name: 'log_food',
    title: 'Log food',
    description: 'Logs what the member ate, in one meal of one day (up to 15 foods at once). For a food from the bank give its `food_id` and the amount in its unit, its second unit or grams («گرم»): the app works out calories and protein from the bank, so leave them out. For a food not in the bank give the name, amount, unit and your best estimate of calories and protein for that whole amount. Ask the member first if the amount is unclear. Answers with the new entries and the day\'s totals.',
    inputSchema: {
      type: 'object',
      properties: {
        day: DAY, meal: MEAL,
        items: {
          type: 'array', minItems: 1, maxItems: 15,
          items: {
            type: 'object',
            properties: {
              food_id: { type: 'string', description: 'The id from search_foods, when the food is in the bank.' },
              name: { type: 'string', maxLength: 80, description: 'The food\'s plain name in Persian, as the member would call it (e.g. «پفیلا», «قرمه‌سبزی»), with no amount, oil or note in it: the amount goes in qty and unit. Needed when it is not from the bank.' },
              qty: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'How much, in `unit`.' },
              unit: { type: 'string', maxLength: 30, description: 'For a bank food: its unit (default), its unit2, or «گرم». Otherwise any unit, e.g. «پرس», «عدد», «لیوان».' },
              kcal: { type: 'number', minimum: 0, maximum: 10000, description: 'Calories of the whole amount; only for a food not in the bank.' },
              protein: { type: 'number', minimum: 0, maximum: 500, description: 'Protein in grams of the whole amount; only for a food not in the bank.' },
              is_veg: { type: 'boolean', description: 'Vegetables or salad; only for a food not in the bank.' },
            },
            required: ['qty'], additionalProperties: false,
          },
        },
      },
      required: ['items'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const now = await r.today();
      const meal = a.meal || mealAt(now.hour);
      const foods = await r.foods();
      const byId = new Map(foods.map(f => [f.id, f]));
      const raw = a.items.map((i, k) => {
        const f = i.food_id ? byId.get(i.food_id) : null;
        if (i.food_id && !f) fail(`items[${k}]: no food with id ${i.food_id} in the member's bank; use search_foods.`);
        const unit = String(i.unit || f?.unit || 'پرس').trim();
        if (f && unit !== f.unit && unit !== GRAM && unit !== f.unit2 && !(i.kcal >= 0)) fail(`items[${k}]: «${f.name}» is measured in «${f.unit}»${f.unit2 ? ` or «${f.unit2}»` : ''} or «${GRAM}», not «${unit}».`);
        if (f && unit === GRAM && f.unit !== GRAM && !(Number(f.grams) > 0) && !(i.kcal >= 0)) fail(`items[${k}]: the weight of one «${f.unit}» of «${f.name}» is not known, so it cannot be logged in grams; log it in «${f.unit}».`);
        if (!f && !String(i.name || '').trim()) fail(`items[${k}]: give a name (or a food_id from the bank).`);
        if (!f && !(i.kcal >= 0)) fail(`items[${k}]: «${i.name}» is not from the bank, so give its calories (kcal) for the whole amount.`);
        if (i.qty > (unit === GRAM ? 5000 : 100)) fail(`items[${k}]: ${i.qty} ${unit} is not a real amount.`);
        return { food_id: f?.id || '', name: String(i.name || f?.name || '').trim(), qty: i.qty, unit, kcal: i.kcal, protein: i.protein, is_veg: i.is_veg };
      });
      const ready = photoItems({ items: raw }, foods);
      if (ready.length !== raw.length) fail('Some of the foods could not be worked out; check their amounts and units.');
      const at = (ctx.now || new Date()).toISOString();
      const rows = ready.map(i => ({ id: uid(), day, meal, food_id: i.food_id, name: i.name, unit: i.unit, qty: i.qty, kcal: i.kcal, protein: i.protein, is_veg: i.is_veg, created_at: at }));
      await ctx.db.upsert('entries', rows, 'id');
      const view = await dayView(reader(ctx), day);
      const tz = await r.tz();
      return { logged: rows.map(e => entryOut(e, tz)), day, meal, day_totals: { eaten: view.eaten, remaining: view.remaining, targets: view.targets } };
    },
  },
  {
    name: 'update_entry',
    title: 'Correct a logged food',
    description: 'Corrects one logged entry (its id from get_day or get_entries): the amount, the unit, calories, protein, the meal, the day, the name or whether it is vegetables. A new amount without new calories changes calories and protein in proportion (for a bank food, from the bank).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        qty: { type: 'number', exclusiveMinimum: 0, maximum: 5000 }, unit: { type: 'string', maxLength: 30 },
        kcal: { type: 'number', minimum: 0, maximum: 10000 }, protein: { type: 'number', minimum: 0, maximum: 500 },
        meal: { type: 'string', enum: MEAL_KEYS }, day: DAY, name: { type: 'string', maxLength: 80 }, is_veg: { type: 'boolean' },
      },
      required: ['id'], additionalProperties: false,
    },
    annotations: SET,
    async run(r, a, ctx) {
      const [e] = await ctx.db.select('entries', { eq: { id: a.id } });
      if (!e) fail(`No entry with id ${a.id}.`);
      const next = { ...e };
      if (a.day !== undefined) next.day = await dayArg(r, a.day);
      if (a.meal) next.meal = a.meal;
      if (a.name !== undefined) { if (!String(a.name).trim()) fail('The name cannot be empty.'); next.name = String(a.name).trim(); }
      if (a.is_veg !== undefined) next.is_veg = a.is_veg;
      const qtyChanged = a.qty !== undefined || (a.unit !== undefined && a.unit !== e.unit);
      if (a.qty !== undefined) next.qty = a.qty;
      if (a.unit !== undefined) next.unit = String(a.unit).trim();
      if (qtyChanged && a.kcal === undefined) {
        const f = e.food_id ? (await r.foods()).find(x => x.id === e.food_id) : null;
        const [bank] = f ? photoItems({ items: [{ food_id: f.id, name: next.name, qty: next.qty, unit: next.unit }] }, [f]) : [];
        if (bank) Object.assign(next, { kcal: bank.kcal, protein: a.protein ?? bank.protein });
        else if (next.unit === e.unit && Number(e.qty) > 0) {
          const k = next.qty / Number(e.qty);
          Object.assign(next, { kcal: Math.round(num(e.kcal) * k), protein: a.protein ?? r1(num(e.protein) * k) });
        } else fail('With a new unit, give the calories (kcal) of the new amount too.');
      }
      if (a.kcal !== undefined) next.kcal = Math.round(a.kcal);
      if (a.protein !== undefined) next.protein = r1(a.protein);
      if (Number(next.qty) > (next.unit === GRAM ? 5000 : 100)) fail(`${next.qty} ${next.unit} is not a real amount.`);
      const { user_id, ...row } = next;
      await ctx.db.upsert('entries', [row], 'id');
      const tz = await r.tz();
      return { before: { day: e.day, ...entryOut(e, tz) }, after: { day: row.day, ...entryOut(row, tz) } };
    },
  },
  {
    name: 'delete_entry',
    title: 'Delete a logged food',
    description: 'Deletes one logged entry (its id from get_day or get_entries): a duplicate, or something that was not eaten.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const [e] = await ctx.db.select('entries', { eq: { id: a.id } });
      if (!e) fail(`No entry with id ${a.id}.`);
      await ctx.db.remove('entries', { id: a.id });
      return { deleted: { day: e.day, ...entryOut(e, await r.tz()) } };
    },
  },
  {
    name: 'log_weight',
    title: 'Record a weigh-in',
    description: 'Records the member\'s weight in kg for a day (one a day: a second one for the same day replaces it). Answers with the new 7-day average and pace.',
    inputSchema: { type: 'object', properties: { kg: { type: 'number', minimum: 25, maximum: 350 }, day: DAY }, required: ['kg'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const [old] = await ctx.db.select('weights', { eq: { day } });
      const row = { id: old?.id || uid(), day, kg: r1(a.kg), created_at: old?.created_at || (ctx.now || new Date()).toISOString() };
      await ctx.db.upsert('weights', [row], 'user_id,day');
      const weights = await ctx.db.select('weights', { order: ['day', true] });
      return { recorded: { day, kg: row.kg }, ...(old ? { replaced_kg: Number(old.kg) } : {}), weight: trend(weights, (await r.today()).day) };
    },
  },
  {
    name: 'log_waist',
    title: 'Record a waist measurement',
    description: 'Records the waist in cm for a day (one a day: a second one for the same day replaces it).',
    inputSchema: { type: 'object', properties: { cm: { type: 'number', minimum: 40, maximum: 250 }, day: DAY }, required: ['cm'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const [old] = await ctx.db.select('waists', { eq: { day } });
      const row = { id: old?.id || uid(), day, cm: r1(a.cm), created_at: old?.created_at || (ctx.now || new Date()).toISOString() };
      await ctx.db.upsert('waists', [row], 'user_id,day');
      return { recorded: { day, cm: row.cm }, ...(old ? { replaced_cm: Number(old.cm) } : {}) };
    },
  },
  {
    name: 'delete_measurement',
    title: 'Delete a weigh-in or waist',
    description: 'Deletes a wrong weigh-in or waist measurement of a day. To change the number instead, log_weight or log_waist for the same day is enough.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['weight', 'waist'] }, day: DAY }, required: ['kind', 'day'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const table = a.kind === 'weight' ? 'weights' : 'waists';
      const [old] = await ctx.db.select(table, { eq: { day } });
      if (!old) fail(`No ${a.kind} recorded on ${day}.`);
      await ctx.db.remove(table, { day });
      return { deleted: { kind: a.kind, day, value: Number(old.kg ?? old.cm) } };
    },
  },
  {
    name: 'log_activity',
    title: 'Record activity',
    description: 'Records minutes of activity that got the body moving (a brisk walk counts) for a day. The app keeps one total a day: `add` (default) adds to it, `set` replaces it (0 removes it).',
    inputSchema: {
      type: 'object',
      properties: { minutes: { type: 'integer', minimum: 0, maximum: 1440 }, day: DAY, mode: { type: 'string', enum: ['add', 'set'] } },
      required: ['minutes'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      const [old] = await ctx.db.select('activity', { eq: { day } });
      const total = Math.min(1440, (a.mode === 'set' ? 0 : num(old?.minutes)) + a.minutes);
      if (total <= 0) {
        if (old) await ctx.db.remove('activity', { day });
      } else {
        await ctx.db.upsert('activity', [{ id: old?.id || uid(), day, minutes: total, created_at: old?.created_at || (ctx.now || new Date()).toISOString() }], 'user_id,day');
      }
      const ws = weekStart(day);
      const week = activityWeek(await ctx.db.select('activity', { gte: { day: ws }, lte: { day: addDays(ws, 6) } }), ws);
      return { day, minutes_that_day: total, previous: num(old?.minutes), week: { starts: ws, minutes: week, goal: ACTIVITY_GOAL[effectiveTargets(await r.profile(), day).phase] || 150 } };
    },
  },
  {
    name: 'set_day_complete',
    title: 'Mark a day fully logged or not',
    description: 'Says whether everything eaten on a day was logged («ثبت کامل») or some was left out («ثبت ناقص»). The app counts only fully logged days in its averages, its measure of real energy use and its rewards; without a mark, a day with two meals or more counts as full.',
    inputSchema: { type: 'object', properties: { day: DAY, complete: { type: 'boolean' } }, required: ['complete'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const day = await dayArg(r, a.day);
      await ctx.db.upsert('ai_notes', [{ key: LOGDAY_KEY(day), kind: 'logday', text: '', data: { full: a.complete }, created_at: (ctx.now || new Date()).toISOString() }], 'user_id,key');
      return { day, complete: a.complete };
    },
  },
  {
    name: 'save_food',
    title: 'Add or correct a food in the bank',
    description: 'Adds a food to the member\'s food bank, or corrects one (with its `id`). Numbers are for one `unit`; `grams` is the weight of one unit (leave it out when unknown; for a food measured in grams use unit «گرم» with grams 1 and numbers per gram). A second unit (e.g. «نان کامل» for bread counted in «کف‌دست») needs its weight in `grams2`. Past entries keep their own numbers.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'To correct a food already in the bank.' },
        name: { type: 'string', maxLength: 80 }, unit: { type: 'string', maxLength: 30 },
        grams: { type: 'number', exclusiveMinimum: 0, maximum: 5000 },
        kcal: { type: 'number', minimum: 0, maximum: 10000 }, protein: { type: 'number', minimum: 0, maximum: 1000 },
        category: { type: 'string', enum: Object.keys(CATEGORIES) }, is_veg: { type: 'boolean' },
        unit2: { type: 'string', maxLength: 30 }, grams2: { type: 'number', exclusiveMinimum: 0, maximum: 20000 },
      },
      additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const foods = await r.foods();
      const old = a.id ? foods.find(f => f.id === a.id) : null;
      if (a.id && !old) fail(`No food with id ${a.id} in the bank.`);
      if (!old) {
        for (const k of ['name', 'unit', 'kcal']) if (a[k] === undefined) fail(`A new food needs \`${k}\`.`);
        const same = foods.find(f => norm(f.name) === norm(a.name));
        if (same) fail(`«${same.name}» is already in the bank (id ${same.id}); give that id to correct it.`);
      }
      const f = { ...(old || {}), ...a };
      const name = String(f.name || '').trim(), unit = String(f.unit || '').trim();
      if (!name || !unit) fail('The name and the unit cannot be empty.');
      const at = (ctx.now || new Date()).toISOString();
      const unit2 = f.unit2 && Number(f.grams2) > 0 ? String(f.unit2).trim() : null;
      const row = {
        id: old?.id || uid(), name, category: f.category || 'other', unit,
        grams: unit === GRAM ? 1 : Number(f.grams) > 0 ? Number(f.grams) : null,
        kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0, is_veg: !!f.is_veg, barcode: f.barcode || null,
        unit2, grams2: unit2 ? Number(f.grams2) : null, created_at: old?.created_at || at, updated_at: at,
      };
      await ctx.db.upsert('foods', [row], 'id');
      return { [old ? 'corrected' : 'added']: foodOut(row), ...(old ? { before: foodOut(old) } : {}) };
    },
  },
  {
    name: 'add_to_shopping_list',
    title: 'Add to the shopping list',
    description: 'Adds items to the family\'s shared shopping list, as wanted by this member.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array', minItems: 1, maxItems: 30,
          items: { type: 'object', properties: { name: { type: 'string', minLength: 1, maxLength: 60 }, amount: { type: 'string', maxLength: 40, description: 'e.g. «۲ کیلو», «یک بسته».' } }, required: ['name'], additionalProperties: false },
        },
      },
      required: ['items'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const foods = await r.foods();
      const at = (ctx.now || new Date()).toISOString();
      const rows = a.items.map(i => {
        const name = String(i.name).trim();
        if (!name) fail('An item needs a name.');
        const f = foods.find(x => norm(x.name) === norm(name));
        return { id: uid(), name, amount: String(i.amount || '').trim(), food_id: f?.id || null, done: false, at, updated_at: at };
      });
      await ctx.db.insert('family_shop', rows);
      return { added: rows.map(x => ({ id: x.id, name: x.name, amount: x.amount })) };
    },
  },
  {
    name: 'mark_shopping_bought',
    title: 'Tick shopping items',
    description: 'Marks items of the family shopping list as bought (or back to not bought). Ids from get_shopping_list.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string' } }, bought: { type: 'boolean', description: 'Default true.' } },
      required: ['ids'], additionalProperties: false,
    },
    annotations: SET,
    async run(r, a, ctx) {
      const done = a.bought !== false;
      const changed = [];
      for (const id of a.ids) {
        const rows = await ctx.db.update('family_shop', { id }, { done, updated_at: (ctx.now || new Date()).toISOString() });
        if (rows.length) changed.push({ id, name: rows[0].name });
      }
      if (!changed.length) fail('None of these ids is on the shopping list.');
      return { bought: done, changed, ...(changed.length < a.ids.length ? { not_found: a.ids.filter(id => !changed.some(c => c.id === id)) } : {}) };
    },
  },
];

/* ---------------- calling a tool ---------------- */

// A small JSON Schema check for the shapes above, so a wrong argument comes back as a message the assistant can act on.
function check(schema, v, path = 'arguments') {
  const t = schema.type;
  if (t === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return `${path} must be an object`;
    for (const k of schema.required || []) if (v[k] === undefined) return `${path}.${k} is required`;
    for (const [k, x] of Object.entries(v)) {
      const s = schema.properties?.[k];
      if (!s) { if (schema.additionalProperties === false) return `${path}.${k} is not a known argument`; continue; }
      if (x === undefined || x === null) continue;
      const e = check(s, x, `${path}.${k}`);
      if (e) return e;
    }
    return null;
  }
  if (t === 'array') {
    if (!Array.isArray(v)) return `${path} must be an array`;
    if (schema.minItems && v.length < schema.minItems) return `${path} needs at least ${schema.minItems} item(s)`;
    if (schema.maxItems && v.length > schema.maxItems) return `${path} takes at most ${schema.maxItems} items`;
    for (let i = 0; i < v.length; i++) { const e = check(schema.items, v[i], `${path}[${i}]`); if (e) return e; }
    return null;
  }
  if (t === 'string') {
    if (typeof v !== 'string') return `${path} must be a string`;
    if (schema.enum && !schema.enum.includes(v)) return `${path} must be one of ${schema.enum.join(', ')}`;
    if (schema.maxLength && v.length > schema.maxLength) return `${path} is longer than ${schema.maxLength}`;
    if (schema.minLength && v.trim().length < schema.minLength) return `${path} is empty`;
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) return `${path} is not in the right form`;
    return null;
  }
  if (t === 'number' || t === 'integer') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return `${path} must be a number`;
    if (t === 'integer' && !Number.isInteger(v)) return `${path} must be a whole number`;
    if (schema.minimum !== undefined && v < schema.minimum) return `${path} must be at least ${schema.minimum}`;
    if (schema.exclusiveMinimum !== undefined && v <= schema.exclusiveMinimum) return `${path} must be more than ${schema.exclusiveMinimum}`;
    if (schema.maximum !== undefined && v > schema.maximum) return `${path} must be at most ${schema.maximum}`;
    return null;
  }
  if (t === 'boolean') return typeof v === 'boolean' ? null : `${path} must be true or false`;
  return null;
}

// What tools/list answers: the tools without their code.
export const toolList = () => TOOLS.map(({ run, ...t }) => t);

/*
  Runs one tool for the member of `ctx` ({ db, tz?, now? }). A mistake the assistant made (a bad argument, a
  wrong id) comes back as { error } for it to fix; anything else throws (the server answers that as an error).
*/
export async function callTool(name, args, ctx) {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) return { unknown: true };
  const a = args ?? {};
  const bad = check(tool.inputSchema, a);
  if (bad) return { error: bad, kind: 'arguments' };
  try {
    return { result: await tool.run(reader(ctx), a, ctx) };
  } catch (e) {
    if (e instanceof ToolError) return { error: e.message, kind: 'refused' };
    throw e;
  }
}
