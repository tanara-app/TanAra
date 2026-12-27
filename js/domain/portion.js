/*
  «سهم وعده»: they eat what they like; they pick the foods of a meal and the app says how
  much of each fits. Pure functions — no DOM, no storage, no AI, so it costs nothing.

  Sharing the calories out by kind of food gave as many calories of ارده as of شیره خرما, so half as
  many grams of the denser one. Here every food starts from a usual helping (theirs from their own
  history, else the app's, data/usual.js) and the whole plate is scaled to the meal's calories, each
  kind stretching as much as it does on a real plate (fitMeal). Every food also has a role on the
  plate (roleOf), worked out from its category and its own numbers, so their own foods get one too:
  it sets how far the food stretches and its absolute limits.
*/
import { addDays } from '../lib/dates.js';
import { GRAM } from '../data/seedFoods.js';
import { USUAL } from '../data/usual.js';
import { baseMeal } from './meals.js';

// g: [least, most] grams in one meal, whatever the usual helping. units: the same when a unit's
// weight is unknown. (w: the old share of the meal, no longer used by fitMeal.)
export const ROLES = {
  main: { label: 'غذای اصلی', w: 4, g: [150, 450], units: [0.5, 3] },
  protein: { label: 'پروتئین', w: 3, g: [50, 250], units: [0.5, 3] },
  starch: { label: 'نان و برنج', w: 3, g: [30, 300], units: [0.5, 3] },
  dairy: { label: 'شیر و ماست', w: 2, g: [100, 300], units: [0.5, 2] },
  rich: { label: 'پرکالری', w: 1.2, g: [15, 60], units: [0.5, 1.5] },
  fruit: { label: 'میوه', w: 1.5, g: [80, 300], units: [0.5, 2] }, // at most two pieces: the diet plan's cap too (maxQty)
  veg: { label: 'سبزی', w: 1, g: [50, 400], units: [0.5, 3] },
  fat: { label: 'چربی و شیرینی کم', w: 0.6, g: [5, 30], units: [0.5, 1.5] },
  treat: { label: 'تنقلات', w: 0.6, g: [10, 120], units: [0.5, 1.5] },
  drink: { label: 'نوشیدنی', w: 0, g: [0, 0], units: [1, 1] },
};
// When the meal does not fit, these are the first to go: the order to suggest dropping.
export const DROP_ORDER = ['treat', 'fat', 'rich', 'drink', 'starch', 'dairy', 'fruit', 'main', 'protein', 'veg'];

const gramsOf = f => (f.unit === GRAM ? 1 : Number(f.grams) > 0 ? Number(f.grams) : null);

// The food's role on the plate, from its category, calories per gram and protein's part.
export function roleOf(f) {
  const kcal = Number(f.kcal) || 0;
  const g = gramsOf(f);
  const d = g ? kcal / g : null;               // calories per gram
  const ps = kcal > 0 ? (Number(f.protein) || 0) * 4 / kcal : 0; // part of calories from protein
  switch (f.category) {
    case 'veg': return d != null && d > 2.5 ? 'fat' : 'veg'; // mayonnaise is a sauce, not a salad
    case 'fruit': return 'fruit';
    case 'grain': return ps >= 0.1 && (d == null || d < 2.2) ? 'main' : 'starch'; // لوبیاپلو is a meal; rice and bread are not
    case 'stew': return d != null && d > 4 ? 'fat' : 'main'; // روغن خورش
    case 'legume': return 'main';
    case 'protein': return 'protein';
    case 'drink': return 'drink';
    case 'sweet': return 'treat';
    case 'nuts': return d != null && d < 3.6 ? 'fruit' : 'fat'; // a date or a raisin is eaten like fruit; a walnut is not
  }
  // breakfast, dairy, other and the user's own foods: from the numbers
  if (kcal <= 0) return 'veg';
  if (d == null) return ps >= 0.2 ? 'protein' : 'main';
  if (ps >= 0.2 && d <= 2.3) return d < 0.9 ? 'dairy' : 'protein'; // egg, omelette, Greek yoghurt
  if (ps >= 0.15 && d > 2.3) return 'rich';                         // cheese, peanut butter
  if (d > 2) return 'fat';                                           // butter, cream, honey, jam, ارده
  if (d < 1 && f.category === 'dairy') return 'dairy';               // milk, yoghurt
  return 'main';
}

/*
  Whether a food is a sweet that a cut takes first (fitUsual, version 4): a treat, or a spread whose sugar is
  the point of it (honey, jam, date syrup; not ارده, butter or cheese). For the person's own foods the
  `sugary` tag (health.js) when they have one, else a word of its name. A dish cooked with sugar (حلیم)
  is the meal itself, not a sweet beside it; a sweet drink is a drink, never cut.
*/
const SWEET_WORDS = new Set(['عسل', 'مربا', 'شیره', 'شکر', 'قند', 'نبات', 'شکلات', 'حلوا', 'کیک', 'شیرینی', 'بیسکویت', 'کلوچه', 'گز',
  'سوهان', 'پشمک', 'باقلوا', 'زولبیا', 'بستنی', 'فرنی', 'شله‌زرد', 'ژله', 'پودینگ', 'کارامل', 'نوتلا']);
export function isSweet(f, tags = null) {
  const role = roleOf(f);
  if (role === 'treat') return true;
  if (role !== 'fat' && role !== 'rich') return false;
  if (tags?.includes('sugary')) return true;
  return String(f?.name || '').split(/[\s()/،,.-]+/).some(w => SWEET_WORDS.has(w) || SWEET_WORDS.has(w.replace(/(ی|ای)$/, '')));
}

// One food's least and most in a meal (absolute, whatever its usual helping) and its step, in its own unit.
function limits(f, role) {
  const R = ROLES[role];
  const g = gramsOf(f);
  if (f.unit === GRAM) return { min: R.g[0], max: R.g[1], step: 5 };
  if (!g) return { min: R.units[0], max: R.units[1], step: 0.5 };
  const step = g <= 15 && f.unit === 'عدد' ? 1 : 0.5; // a walnut or a date: whole ones; half a spoon is fine
  const min = Math.max(step, Math.round(R.g[0] / g / step) * step);
  const max = Math.max(min, Math.floor(R.g[1] / g / step) * step);
  return { min, max, step };
}

const roundTo = (x, step) => Math.round(x / step) * step;
const TOL = 15; // calories

/*
  How much a food stretches when the meal's calories are more or less than its usual plate
  (the helping goes as s^e when the plate is scaled by s): the dish, rice and bread carry the meal,
  protein and yoghurt follow a little less, fruit half as much, and a spread, nuts or a sweet only a
  little: two spoons of ارده stay about two spoons in a big breakfast. Vegetables and drinks keep
  their usual helping beside a meal (a meal of vegetables only still scales them).
*/
export const STRETCH = { main: 1, starch: 1, protein: 0.8, dairy: 0.6, fruit: 0.5, rich: 0.45, fat: 0.35, treat: 0.35, veg: 0, drink: 0 };
// …and when the meal is smaller than its usual plate, everything shrinks nearly together: less bread
// is eaten with less ارده, so a spread does not stay put while the bread goes.
export const SHRINK = { main: 1, starch: 1, protein: 0.9, dairy: 0.9, fruit: 0.8, rich: 1, fat: 1, treat: 1, veg: 0, drink: 0 };
// How far from its usual helping a food may go, as a part of it (inside the absolute limits too).
const RANGE = { main: [0.34, 3], starch: [0.25, 3], protein: [0.4, 2.5], dairy: [0.4, 2], fruit: [0.5, 2], rich: [0.5, 2], fat: [0.5, 2], treat: [0.5, 2], veg: [0.5, 3], drink: [1, 1] };
// A usual helping in grams for a food weighed in grams (no unit to go by).
const USUAL_G = { main: 250, starch: 150, protein: 120, dairy: 200, rich: 30, fruit: 150, veg: 100, fat: 15, treat: 40, drink: 200 };

/*
  A food's usual helping in one meal, in its own unit: theirs when they have logged it at least twice
  (`usual`: food id → amount, usualAmounts), else the app's for a starter food (data/usual.js), else
  from its unit: one spoon, glass, bowl, slice or piece (three of something small like a date), a
  کفگیر and a half of rice, two palms of bread.
*/
export function usualHelping(f, role, usual = null) {
  const own = f.id && usual?.get?.(f.id);
  if (own > 0) return own;
  if (USUAL[f.name] > 0) return USUAL[f.name];
  if (f.unit === GRAM) return USUAL_G[role] || 100;
  const g = gramsOf(f);
  if (f.unit === 'عدد' && g && g <= 15) return role === 'treat' ? 2 : 3;
  if (f.unit === 'کفگیر') return role === 'main' || role === 'starch' ? 1.5 : 1;
  if (f.unit === 'کف‌دست' && role === 'starch') return 2;
  if (f.unit === 'قاشق چای‌خوری') return 2;
  return 1;
}

/*
  A food's place on a plate: its role, its step, its usual helping (`base`) and the least and most it
  may be (inside RANGE of its usual helping and inside its role's absolute limits), in its own unit.
  fitMeal works inside these; the scorer of SAHM.md phase 2 (tests/golden/score.js) judges with them.
*/
export function foodBounds(f, usual = null) {
  const role = roleOf(f);
  const lim = limits(f, role);
  const base = usualHelping(f, role, usual);
  const [lo, hi] = RANGE[role];
  // the least is from its usual helping (8 dates are not «at least 80 grams of fruit»), never under a step
  const min = Math.max(lim.step, Math.min(lim.max, roundTo(base * lo, lim.step) || lim.step));
  // their own usual helping (logged at least twice) is never cut down to the role's most: two and a half
  // glasses of milk or دوغ are what they drink, not «more than 300 grams of dairy» (SAHM.md, 2026-12-20)
  const own = f.id && usual?.get?.(f.id) > 0 ? roundTo(base, lim.step) : 0;
  const max = Math.max(min, own, Math.min(lim.max, Math.floor(base * hi / lim.step) * lim.step));
  return { role, step: lim.step, min, max, base };
}

/*
  Their usual amount of each food they have logged at least twice in the last `days`: the middle one
  of their amounts, in the food's own unit (an amount in grams or in its second unit is turned back).
  food id → amount.
  SAHM.md phase 5 (2026-11-20): the middle is weighed by how recent each log is (a log HALF_LIFE days
  old counts half), so a habit that changed moves the amount; and with `meal`, the amounts of that meal
  when they have logged the food there at least twice (bread at breakfast is not bread at dinner),
  else all of its logs. No pull towards the app's own amounts: two logs of theirs already win.
*/
export const HALF_LIFE = 45;
// a logged amount in the food's own unit, or null
function inUnits(e, f) {
  const q = Number(e.qty) || 0, g = Number(f.grams);
  if (e.unit === f.unit) return q;
  if (e.unit === GRAM && g > 0) return q / g;
  return f.unit2 && e.unit === f.unit2 && g > 0 ? q * Number(f.grams2) / g : null;
}
// the middle amount of [{ u, w }], by weight
function middleOf(logs) {
  const sorted = [...logs].sort((a, b) => a.u - b.u);
  const half = sorted.reduce((t, x) => t + x.w, 0) / 2;
  let acc = 0;
  for (const x of sorted) { acc += x.w; if (acc >= half - 1e-9) return x.u; }
  return sorted.at(-1).u;
}
export function usualAmounts(entries, foods, day, { days = 120, meal = null } = {}) {
  const from = addDays(day, -days);
  const byId = new Map(foods.map(f => [f.id, f]));
  const seen = new Map();
  for (const e of entries) {
    const f = e.food_id && byId.get(e.food_id);
    if (!f || e.day < from || e.day > day) continue;
    const u = inUnits(e, f);
    const age = Math.max(0, (Date.parse(day) - Date.parse(e.day)) / 864e5);
    if (u > 0) (seen.get(f.id) || seen.set(f.id, []).get(f.id)).push({ u, w: 0.5 ** (age / HALF_LIFE), meal: e.meal && baseMeal(e.meal) });
  }
  const here = meal && baseMeal(meal);
  const out = new Map();
  for (const [id, logs] of seen) {
    const inMeal = here ? logs.filter(x => x.meal === here) : [];
    const use = inMeal.length >= 2 ? inMeal : logs;
    if (use.length < 2) continue;
    out.set(id, middleOf(use));
  }
  return out;
}

/*
  «سنجه», version 6 (the owner, 2026-12-25: «واقعا یاد بگیره از طرز غذا خوردن من»): how much of each picked food they are
  most likely to have in THIS meal. usualAmounts gives one middle amount for all days; here every past log of the food
  votes for its amount, and a log counts more the more its situation is like now (LEARN):
    how lately it was, by how many times they have had the food since (`rank`) and by days (`age`)
    the same meal; logged in the food's unit
    the same foods beside it (`picked`: rice with a stew is not rice with a kebab)
  The app's own helping votes too, weakly (`app`): it settles a food logged once, long ago or in another meal, and is
  outvoted by one fresh log. The answer is the middle of the votes, so always an amount they had (or the app's).
  The weights were chosen on the family's own logs, each log guessed from the ones before it (SAHM.md, version 6).
  `meal`: the meal now; `picked`: the foods on the plate. food id → amount in the food's own unit, for the foods with a log.
*/
export const LEARN = { rank: 3, age: 45, meal: 0.5, beside: 1, unit: 0.6, app: 0.4 };
export function learnedAmounts(entries, picked, day, { days = 120, meal = null, learn = LEARN } = {}) {
  const from = addDays(day, -days);
  const want = new Map(picked.filter(f => f?.id).map(f => [f.id, f]));
  const here = meal && baseMeal(meal);
  const seen = new Map();
  const plates = new Map(); // `day|meal` → the foods logged in it
  for (const e of entries) {
    if (e.day < from || e.day > day || !e.food_id) continue;
    const k = `${e.day}|${e.meal}`;
    (plates.get(k) || plates.set(k, new Set()).get(k)).add(e.food_id);
    const f = want.get(e.food_id);
    const u = f ? inUnits(e, f) : null;
    if (u > 0) (seen.get(f.id) || seen.set(f.id, []).get(f.id)).push({ e, u, k });
  }
  const out = new Map();
  for (const [id, logs] of seen) {
    const f = want.get(id);
    // newest first; the same day in the order it was logged
    logs.sort((a, b) => (a.e.day === b.e.day ? String(b.e.created_at || '').localeCompare(String(a.e.created_at || '')) : a.e.day < b.e.day ? 1 : -1));
    const votes = logs.map(({ e, u, k }, i) => {
      const age = (Date.parse(day) - Date.parse(e.day)) / 864e5;
      const beside = [...plates.get(k)].filter(x => x !== id);
      const now = [...want.keys()].filter(x => x !== id);
      const both = beside.filter(x => want.has(x)).length, any = beside.length + now.length - both;
      return {
        u,
        w: 0.5 ** (i / learn.rank + age / learn.age) * (!here || (e.meal && baseMeal(e.meal) === here) ? 1 : learn.meal)
          * Math.exp(learn.beside * (any ? both / any : 1)) * (e.unit === f.unit ? 1 : learn.unit),
      };
    });
    votes.push({ u: usualHelping(f, roleOf(f)), w: learn.app });
    out.set(id, middleOf(votes));
  }
  return out;
}

// The order of the day, for the meals whose time has passed.
const DAY_ORDER = ['breakfast', 'snack1', 'lunch', 'snack2', 'dinner'];

/*
  The meals of `shares` still to come (SAHM.md, 2026-12-25): not eaten from, and not passed. `now`: the meal of the
  clock (mealNow in meals.js). A meal has passed when the clock is at a later one, or a later one is already logged;
  a meal logged more than two places ahead of the clock is one planned in the morning, and passes nothing.
  No `now` (a fasting day): only the meals eaten from are out.
*/
export function openMeals(entries, day, shares, now = null) {
  const had = new Set(entries.filter(e => e.day === day).map(e => e.meal));
  const at = DAY_ORDER.indexOf(now);
  const reached = at < 0 ? -1 : Math.max(at, ...[...had].map(m => DAY_ORDER.indexOf(m)).filter(i => i <= at + 2));
  return Object.keys(shares).filter(m => !had.has(m) && !(DAY_ORDER.includes(m) && DAY_ORDER.indexOf(m) < reached));
}

// The meals that share what is left of the day when `meal` is asked for: itself and those still to come. Asking for the
// main meal after a snack in that snack's hours means that meal is next: the empty snack keeps nothing back from it (2026-12-26).
const AFTER_SNACK = { snack1: 'lunch', snack2: 'dinner' };
const sharing = (entries, day, meal, shares, now) =>
  [...new Set([meal, ...openMeals(entries, day, shares, AFTER_SNACK[now] === meal ? meal : now)])];

// This meal's part of what is left of the day: its share among the meals still to come (itself
// counted), as mealBudget shares the calories (SAHM.md phase 4).
export function openPart(entries, day, meal, shares, now = null) {
  const sum = sharing(entries, day, meal, shares, now).reduce((t, m) => t + (shares[m] || 0), 0);
  return sum ? (shares[meal] || 0) / sum : 0;
}

/*
  How much of each food to eat, together, in `kcal` calories.

  Every food starts from its usual helping (usualHelping) and the plate is scaled to the calories:
  each by s^STRETCH[role], with s found by halving, so the foods keep natural proportions to each
  other however big or small the meal is. Each stays inside RANGE of its usual helping and inside
  its role's absolute limits. Then the amounts are rounded to measurable steps, and a step is taken
  off or given where it moves a food least from where it would be.

  `locked` ({ index: qty }): amounts set by hand; the rest is fitted around them.
  `usual`: their own usual amounts (usualAmounts). `proteinMax`: a protein limit for the meal.
  `carbMax` with `carbsOf(food)` (grams in one unit): a carbohydrate limit for the meal (diabetes).
  Returns { items: [{ qty, kcal, protein, role, free, locked, step, atMax, atMin }], total, protein,
  over (calories past the budget even at the least of each), spare (calories left because every
  food reached its most), drop (index of a food whose going makes the meal fit, or null) }.
*/
export function fitMeal(foods, kcal, locked = {}, { proteinMax = null, proteinMin = null, usual = null, carbMax = null, carbsOf = null } = {}) {
  const budget = Math.max(0, Number(kcal) || 0);
  const info = foods.map((f, i) => {
    const per = Number(f.kcal) || 0;
    const isLocked = locked[i] != null;
    const free = per <= 0;
    // the food's own range, from its usual helping, inside the absolute limits
    const { role, step, min, max, base } = foodBounds(f, usual);
    const fixed = isLocked || free || role === 'drink';
    const qty = isLocked ? Number(locked[i]) : free || role === 'drink' ? base : 0;
    return { f, role, per, step, min, max, base, e: STRETCH[role], eDown: SHRINK[role], fixed, free, isLocked, qty };
  });
  // beside a food that carries the meal, a vegetable keeps its usual helping (it never fills the
  // calories left: that gave two bowls of salad or three tomatoes); a meal of vegetables only scales them
  const carried = info.some(x => !x.fixed && x.e > 0);
  for (const x of info) {
    if (x.fixed || x.e > 0) continue;
    if (carried) { x.qty = Math.min(x.max, Math.max(x.min, roundTo(x.base, x.step))); x.fixed = true; } else { x.e = 1; x.eDown = 1; }
  }

  const flex = info.filter(x => !x.fixed);
  const room = budget - info.filter(x => x.fixed).reduce((t, x) => t + x.qty * x.per, 0);
  const clampQ = (x, q) => Math.min(x.max, Math.max(x.min, q));
  const grow = (x, s) => x.base * s ** (s >= 1 ? x.e : x.eDown);
  const at = s => flex.reduce((t, x) => t + clampQ(x, grow(x, s)) * x.per, 0);
  // the scale that fills the room: more calories as it grows, so halving finds it
  let lo = 0.02, hi = 50;
  for (let n = 0; n < 60; n++) { const mid = Math.sqrt(lo * hi); if (at(mid) > room) hi = mid; else lo = mid; }
  const s = Math.sqrt(lo * hi);
  for (const x of flex) { x.target = clampQ(x, grow(x, s)); x.qty = clampQ(x, roundTo(x.target, x.step)); }

  const sum = () => info.reduce((t, x) => t + x.qty * x.per, 0);
  // how far a food would be from where it should be after a step (relative, so a spoon and a bowl compare)
  const off = (x, q) => Math.abs(q - x.target) / Math.max(x.target, x.step);
  // on a tie, a step comes off the spread before the bread, and goes to the bread before the spread
  const prefer = (a, b, dir) => (off(a, a.qty + dir * a.step) - off(a, a.qty)) - (off(b, b.qty + dir * b.step) - off(b, b.qty))
    || (dir < 0 ? a.e - b.e : b.e - a.e);
  // rounding up went past the budget: a step off where it moves a food least from its place
  for (let n = 0; n < 50 && sum() > budget + TOL; n++) {
    const x = flex.filter(y => y.qty - y.step >= y.min - 1e-9 && y.per > 0).sort((a, b) => prefer(a, b, -1))[0];
    if (!x) break;
    x.qty = Math.round((x.qty - x.step) * 100) / 100;
  }
  /*
    `proteinMax` (reduced kidney function: protein is a limit, targets.js): the meal's part of it.
    Steps of protein-rich foods come off first while it is past the limit (down to their least
    helping), and the calories freed go to the other foods below; a protein-rich food is not given
    a step that takes it past the limit again.
  */
  const prot = () => info.reduce((t, x) => t + x.qty * (Number(x.f.protein) || 0), 0);
  const pOf = y => (Number(y.f.protein) || 0) * y.step;
  // a food where protein is a good part of the calories (meat, egg, yoghurt): rice or bread only add a little
  const dense = y => y.per > 0 && (Number(y.f.protein) || 0) * 4 / y.per >= 0.15;
  if (proteinMax != null) {
    for (let n = 0; n < 50 && prot() > proteinMax + 0.5; n++) {
      const x = flex.filter(y => dense(y) && y.qty - y.step >= y.min - 1e-9).sort((a, b) => pOf(b) - pOf(a))[0];
      if (!x) break;
      x.qty = Math.round((x.qty - x.step) * 100) / 100;
      x.target = Math.min(x.target, x.qty);
    }
  }
  /*
    `proteinMin`: the main meal's part of the day's protein (about 20–35 g: enough at a meal for
    fullness and to keep muscle while losing). While it is short, a step goes to the protein-rich
    food that gives the most protein for its calories (up to its most), and the calories are made
    room for by taking steps off the other foods (the spread and the bread before the dish); a step
    that cannot be made room for is not taken. Nothing is added when no protein-rich food is there:
    the screen suggests one (`proteinShort`).
  */
  if (proteinMin != null && proteinMax == null) {
    const perKcal = y => (Number(y.f.protein) || 0) / y.per;
    for (let n = 0; n < 30 && prot() < proteinMin - 0.5; n++) {
      const x = flex.filter(y => dense(y) && y.qty + y.step <= y.max + 1e-9).sort((a, b) => perKcal(b) - perKcal(a))[0];
      if (!x) break;
      const saved = flex.map(y => y.qty);
      x.qty = Math.round((x.qty + x.step) * 100) / 100;
      for (let k = 0; k < 20 && sum() > budget + TOL; k++) {
        // never below 75% of where the bread, rice or dish should be (60% for a spread): more stew must
        // not leave half a کفگیر of rice, and more cheese not a lone palm of bread under the ارده
        const y = flex.filter(z => !dense(z) && z.per > 0 && z.qty - z.step >= z.min - 1e-9 && z.qty - z.step >= z.target * (z.e >= 0.8 ? 0.75 : 0.6) - 1e-9).sort((a, b) => a.e - b.e || prefer(a, b, -1))[0]; // a spread or a sweet gives way before the bread
        if (!y) break;
        y.qty = Math.round((y.qty - y.step) * 100) / 100;
      }
      if (sum() > budget + TOL) { flex.forEach((y, i) => { y.qty = saved[i]; }); break; }
      x.target = Math.max(x.target, x.qty);
    }
  }
  /*
    `carbMax` (diabetes, nutrients.js): the meal's part of the day's carbohydrate. While past it, a
    step comes off a food that carries carbohydrate (a sweet or a spread first, then the one whose
    step holds the most), down to its least helping (a spread or a sweet down to one step, and it is
    not given steps back); the calories freed go to the other foods below
    (up to their most, not only near their place),
    and a carbohydrate food is not given a step that takes the meal past the limit again. What is
    still past it is returned (`carbOver`).
  */
  const cPer = y => (carbsOf ? Number(carbsOf(y.f)) || 0 : 0);
  const carbs = () => info.reduce((t, x) => t + x.qty * cPer(x), 0);
  // carbohydrate is a good part of its calories: rice, bread, fruit, sweets (not a stew with a few split peas)
  const carby = y => y.per > 0 && cPer(y) * 4 / y.per >= 0.35;
  const capCarbs = carbMax != null && !!carbsOf;
  let carbCut = false;
  if (capCarbs) {
    // a little past it is let be (an apple and a few almonds, 24 g, where the snack has 20, are not cut in half)
    for (let n = 0; n < 50 && carbs() > carbMax + Math.max(4, carbMax * 0.1); n++) {
      carbCut = true;
      // a spread or a sweet may go down to one step (half a spoon of jam), so the bread can stay
      const x = flex.filter(y => carby(y) && y.qty - y.step >= (y.e < 0.8 ? y.step : y.min) - 1e-9)
        .sort((a, b) => (b.role === 'treat') - (a.role === 'treat') || a.e - b.e || cPer(b) * b.step - cPer(a) * a.step)[0];
      if (!x) break;
      x.qty = Math.round((x.qty - x.step) * 100) / 100;
      x.target = Math.min(x.target, x.qty);
    }
  }
  // rounding down left room: a step to the food it moves closest to its place
  for (let n = 0; n < 50; n++) {
    const gap = budget - sum();
    // never a step that takes a food far past its place (a whole spoon of oil where half was its share)
    const x = flex.filter(y => y.qty + y.step <= y.max + 1e-9 && y.per > 0 && y.step * y.per <= gap + TOL
      // a spread or a sweet even less: it would pass the bread's partner; once carbohydrate was taken
      // off, the cheese, egg or stew may take its calories up to their most (not butter or ارده)
      && ((carbCut && !carby(y) && (dense(y) || y.e >= 0.6)) || off(y, y.qty + y.step) <= (y.e >= 0.8 ? 0.6 : 0.35))
      && (proteinMax == null || !dense(y) || prot() + pOf(y) <= proteinMax + 0.5)
      && (!capCarbs || !carby(y) || (carbs() + cPer(y) * y.step <= carbMax + 0.5 && !(carbCut && y.e < 0.8)))
      && !(carbCut && !carby(y) && !dense(y) && y.e < 0.6)) // nor more ارده or butter on less bread
      .sort((a, b) => prefer(a, b, 1))[0];
    if (!x) break;
    x.qty = Math.round((x.qty + x.step) * 100) / 100;
  }

  const total = sum();
  // within TOL of the budget is on it: measurable steps can't land closer
  const over = total - budget > TOL ? Math.round(total - budget) : 0;
  const spare = flex.length && flex.every(x => x.qty >= x.max - 1e-9) ? Math.max(0, Math.round(budget - total)) : 0;
  const rank = x => DROP_ORDER.indexOf(x.role);
  // never a food whose amount they set themselves
  const cand = info.map((x, i) => ({ x, i })).filter(({ x }) => !x.free && x.per > 0 && !x.isLocked)
    .sort((a, b) => rank(a.x) - rank(b.x) || b.x.qty * b.x.per - a.x.qty * a.x.per);
  return {
    items: info.map(x => ({
      qty: x.qty, kcal: x.qty * x.per, protein: x.qty * (Number(x.f.protein) || 0), role: x.role,
      free: x.free, locked: x.isLocked, step: x.step,
      atMax: !x.fixed && x.qty >= x.max - 1e-9, atMin: !x.fixed && x.qty <= x.min + 1e-9,
    })),
    total, protein: prot(),
    // grams of carbohydrate, and how far past `carbMax` it still is, from 5 g
    carbs: carbs(), carbOver: capCarbs && carbs() > carbMax + 4.5 ? Math.round(carbs() - carbMax) : 0,
    // grams of protein still short of `proteinMin`, from 5 g (0 when near it or none asked)
    proteinShort: proteinMin != null && proteinMax == null && prot() < proteinMin - 4.5 ? Math.round(proteinMin - prot()) : 0,
    // only a food whose going makes the meal fit: «بدون نان جا می‌شود» must be true
    over, spare, drop: over > 0 && foods.length > 1 ? cand.find(({ x }) => x.qty * x.per >= over - TOL)?.i ?? null : null,
  };
}

// Which fitMeal gave a suggestion (SAHM.md): raise it whenever its answers change, so the weeks of each can be compared.
// fitPlate (fit.js) is versions 2 and 3, fitUsual (fit.js) version 4.
export const FIT_VERSION = 1;

/*
  What the app suggested for a food logged from the meal sheet, kept with the entry (`entries.fit`;
  SAHM.md, phase 1): which version (`v`), its amount and calories in the unit logged, with no amount
  set by hand on the plate; the amount logged then (a later edit changes the entry, not this); whether
  this food was set by hand; the meal's calories and limits at the time, so the plate can be fitted
  again later by another version; and `sug1`, what version 1 would have said, while another version is
  the one shown (versions 2 and 3). From version 4: `usual`, the usual amount the app started from, and
  `sug2`, what the version before would have said (fitPlate beside version 4 and 5, version 5 beside versions 6 to 8). Taken as it is: qty equal to sug and not by hand.
*/
export function fitMark({ v = FIT_VERSION, sug, sugKcal, qty, hand = false, budget, proteinMin = null, proteinMax = null, carbMax = null, sodiumMax = null, sug1 = null, usual = null, sug2 = null, plain = false }) {
  const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
  const out = { v, sug: r2(sug), sugKcal: Math.round(Number(sugKcal) || 0), qty: r2(qty), hand: !!hand, budget: Math.round(Number(budget) || 0) };
  if (proteinMin != null) out.proteinMin = proteinMin;
  if (proteinMax != null) out.proteinMax = proteinMax;
  if (carbMax != null) out.carbMax = carbMax;
  if (sodiumMax != null) out.sodiumMax = sodiumMax;
  if (sug1 != null) out.sug1 = r2(sug1);
  if (usual != null) out.usual = r2(usual);
  if (sug2 != null) out.sug2 = r2(sug2);
  // logged with «ثبت»: no suggestion shown, so not counted as one taken or turned down (SAHM.md)
  if (plain) out.plain = true;
  return out;
}

// Each meal's part of the day, from the plan's occasions (both snacks are «میان‌وعده»).
export const MEAL_SHARES = { breakfast: 0.25, lunch: 0.3, dinner: 0.25, snack: 0.2 };

/*
  The calories a meal has today: what is left of the day's target, shared by the meals
  still to come (openMeals; this one counted with them). So a big lunch leaves a smaller dinner, and nothing
  is taken out of a meal already eaten. `shares`: per meal, e.g. from their own eating pattern.
*/
export function mealBudget(entries, day, meal, target, shares = MEAL_SHARES, now = null) {
  const eaten = entries.filter(e => e.day === day).reduce((t, e) => t + (Number(e.kcal) || 0), 0);
  const all = sharing(entries, day, meal, shares, now).reduce((t, m) => t + (shares[m] || 0), 0);
  return Math.max(0, Math.round((target - eaten) * (all ? (shares[meal] || 0) / all : 1)));
}

/*
  How a meal stands, for its card on the today screen (the rebuild in REDESIGN.md): what was eaten,
  and its share of the day. A meal eaten from keeps its own part of the target, or more when meals before it were skipped or small; a meal not eaten
  yet gets what is left of the day (mealBudget), so a big lunch shows a smaller dinner. `over`:
  past the share by more than the rounding of half-unit steps. `passed`: empty and its time gone; its
  share is then what it would have if eaten now.
*/
export function mealStanding(entries, day, meal, target, shares = MEAL_SHARES, now = null) {
  const eaten = Math.round(entries.filter(e => e.day === day && e.meal === meal).reduce((t, e) => t + (Number(e.kcal) || 0), 0));
  // what it had when it was eaten: after the meals before it, with the empty ones of them passed (so an amount the app gave is never «over»)
  const before = () => mealBudget(entries.filter(e => DAY_ORDER.indexOf(e.meal) < DAY_ORDER.indexOf(meal)), day, meal, target, shares, meal);
  const own = Math.round(target * (shares[meal] || 0));
  const share = eaten > 0 ? (now == null ? own : Math.max(own, before())) : mealBudget(entries, day, meal, target, shares, now);
  const passed = eaten <= 0 && now != null && !entries.some(e => e.day === day && e.meal === meal) && !openMeals(entries, day, shares, now).includes(meal);
  return { eaten, share, over: eaten > share + TOL, ...(passed ? { passed } : {}) };
}
// The share shown while more is being added to a meal: what it has had and the room left for it (`room`, from mealBudget). One already
// past its share keeps that share, the number on its card, so that the part over it is told in full (2026-12-27).
export const shareWith = (st, room) => (st.over ? st.share : st.eaten + room);

// The five meals of the rebuilt «امروز» (meals.js): each snack its own part.
export const MEAL_SHARES5 = { breakfast: 0.25, snack1: 0.1, lunch: 0.3, snack2: 0.1, dinner: 0.25 };
export const mealShares5From = s => (s ? { breakfast: s.breakfast, snack1: s.snack1 || 0, lunch: s.lunch, snack2: s.snack2 || 0, dinner: s.dinner } : MEAL_SHARES5);


/*
  Combinations eaten again and again: the same two or more bank foods together in one meal, on
  at least two days of the last `days`. This meal's first, most often, then most recent.
  [{ ids, names, n, last, meal }].
*/
export function usualCombos(entries, foods, day, meal, { days = 60, limit = 6 } = {}) {
  const from = addDays(day, -days);
  const have = new Map(foods.map(f => [f.id, f]));
  const groups = new Map();
  for (const e of entries) {
    if (e.day < from || e.day > day || !e.food_id || !have.has(e.food_id)) continue;
    const k = `${e.day}|${e.meal}`;
    (groups.get(k) || groups.set(k, new Set()).get(k)).add(e.food_id);
  }
  const combos = new Map();
  for (const [k, ids] of groups) {
    if (ids.size < 2 || ids.size > 6) continue;
    const [d, m] = k.split('|');
    const key = [...ids].sort().join(',');
    const c = combos.get(key) || { ids: [...ids].sort(), n: 0, last: d, meals: {} };
    c.n++;
    if (d > c.last) c.last = d;
    c.meals[m] = (c.meals[m] || 0) + 1;
    combos.set(key, c);
  }
  return [...combos.values()].filter(c => c.n >= 2)
    .map(c => ({ ...c, meal: Object.entries(c.meals).sort((a, b) => b[1] - a[1])[0][0], names: c.ids.map(id => have.get(id).name) }))
    .sort((a, b) => (b.meals[meal] ? 1 : 0) - (a.meals[meal] ? 1 : 0) || b.n - a.n || (a.last < b.last ? 1 : -1))
    .slice(0, limit);
}

// The key of a pack or a combo: its food ids, sorted and joined by ',' (as `pack_hide` keeps them).
export const packKey = ids => [...ids].sort().join(',');
