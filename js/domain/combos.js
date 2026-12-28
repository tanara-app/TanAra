/*
  The meal sheet (ui/eat.js): the combinations offered for one meal. Pure functions —
  no DOM, no storage, no AI.

  Three sources, in this order:
  - own: their saved combos for this meal (the «بسته‌ها» packs: { id, name, meals, ids, from? }, packMeals);
  - usual: the same foods eaten together in this meal on two days or more (usualCombos);
  - starter: the app's combos (data/combos.js), with foods matched to their bank by name.
  A starter combo they changed and saved is replaced by their own (`from`: its id); one they
  turned down is in `hidden` as `lib:<id>`, a usual one as its foods' key. Combos with a food their
  conditions keep out (`avoid`: food id → tag or null) or a food they said they don't eat are left
  out. Amounts are never stored: fitMeal (portion.js) gives them from what the meal has left.
*/
import { norm } from '../lib/fa.js';
import { packKey, roleOf } from './portion.js';
import { MEALS, baseMeal } from './meals.js';
import { isFree } from './plan.js';
import { frequentFoods } from './stats.js';

export const libKey = id => `lib:${id}`;

/*
  The meals of a pack (2026-12-28: one pack serves as many as they like), in the order of the day; the two snacks are one.
  A pack from before has only `meal`; savePack still writes the first one there, for an app copy not yet updated.
*/
export const PACK_MEALS = ['breakfast', 'lunch', 'snack', 'dinner'];
export const packMeals = p => {
  const on = new Set((p.meals?.length ? p.meals : [p.meal]).map(baseMeal));
  return PACK_MEALS.filter(m => on.has(m));
};
export const packMealsText = meals => (meals.length === PACK_MEALS.length ? 'همه‌ی وعده‌ها' : meals.map(m => MEALS[m]).join('، '));

// Packs with one name and the same foods are one pack, for all their meals (before, each meal needed its own). `also`: the ids
// of the others, which go when the pack is saved or deleted.
export function mergePacks(list) {
  const out = new Map();
  for (const p of [...list].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const k = `${norm(p.name)}|${packKey(p.ids)}`, x = out.get(k);
    if (!x) { out.set(k, { ...p, meals: packMeals(p) }); continue; }
    x.meals = packMeals({ meals: [...x.meals, ...packMeals(p)] });
    x.also = [...(x.also || []), p.id];
    if (!x.from && p.from) x.from = p.from;
  }
  return [...out.values()];
}
// the pack that already holds just these foods, whatever its name
export const samePack = (packs, ids) => packs.find(p => packKey(p.ids) === packKey(ids)) || null;

// A short name for a food in a one-line list: without the bracketed note («قیمه (بدون روغن رو)» → «قیمه»)
// or the second name after a slash («روغن خورش / غذا» → «روغن خورش»).
export const shortName = name => String(name).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*\/.*$/, '').trim();

// the order foods are named in: the dish first, bread or rice, then what goes beside them
const ORDER = ['main', 'protein', 'starch', 'dairy', 'rich', 'fat', 'fruit', 'veg', 'treat', 'drink'];
const byRole = list => [...list].sort((a, b) => ORDER.indexOf(roleOf(a)) - ORDER.indexOf(roleOf(b)));

// The bank foods of a starter combo, matched by exact (normalised) name; null if one is missing.
export function comboFoods(combo, foods) {
  const byName = new Map(foods.map(f => [norm(f.name), f]));
  const out = combo.foods.map(n => byName.get(norm(n)));
  return out.every(Boolean) ? out : null;
}

/*
  «چه چیزهایی نمی‌خوری؟» is free text («ماهی، بادمجان، شیر»). A food is out when a phrase of it
  is one of its whole words (or runs of words): «ماهی» takes out «تن ماهی» but «شیر» keeps
  «شیرینی خشک».
*/
// like norm(), but the spaces between words stay (one each)
const words = s => norm(String(s || '').replace(/[()\/،,]/g, ' ').trim().split(/\s+/).join('\u0001')).split('\u0001');
export function dislikeTest(text) {
  const parts = String(text || '').split(/[،,؛;\n]|\s+و\s+/).map(s => words(s).join(' ')).filter(s => s.length >= 2);
  if (!parts.length) return () => false;
  return food => {
    const w = ` ${words(food.name).join(' ')} `;
    return parts.some(p => w.includes(` ${p} `));
  };
}

/*
  The combos for `meal`, each { key, name, foods, ids, kind: 'own' | 'usual' | 'starter', pack?, lib? }.
  `usual`: from usualCombos (portion.js). `starters`: data/combos.js.
*/
export function mealCombos({ meal, foods, packs = [], usual = [], starters = [], hidden = [], avoid = null, dislikes = '' }) {
  const byId = new Map(foods.map(f => [f.id, f]));
  const hide = new Set(hidden);
  const disliked = dislikeTest(dislikes);
  const ok = list => list.every(f => !(avoid && f.id && avoid(f.id)) && !disliked(f));
  const seen = new Set();
  const out = [];
  const add = c => {
    const k = packKey(c.ids);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(c);
  };

  for (const p of packs) {
    if (!packMeals(p).includes(meal)) continue;
    const list = p.ids.map(id => byId.get(id)).filter(Boolean);
    if (list.length) add({ key: `p:${p.id}`, name: p.name, foods: list, ids: list.map(f => f.id), kind: 'own', pack: p });
  }
  // a pack in any meal already stands for those foods
  for (const p of packs) seen.add(packKey(p.ids));
  const replaced = new Set(packs.map(p => p.from).filter(Boolean));

  for (const c of usual) {
    if ((c.meals?.[meal] || 0) < 2) continue;
    const k = packKey(c.ids);
    if (hide.has(k)) continue;
    const list = byRole(c.ids.map(id => byId.get(id)).filter(Boolean));
    if (list.length < 2 || !ok(list)) continue;
    add({ key: `u:${k}`, name: list.map(f => shortName(f.name)).join(' و '), foods: list, ids: list.map(f => f.id), kind: 'usual' });
  }

  for (const c of starters) {
    if (!c.meals.includes(meal) || hide.has(libKey(c.id)) || replaced.has(c.id)) continue;
    const list = comboFoods(c, foods);
    if (!list || !ok(list)) continue;
    add({ key: `s:${c.id}`, name: c.name, foods: list, ids: list.map(f => f.id), kind: 'starter', lib: c });
  }
  return out;
}

/*
  «هر وقت گرسنه شدی»: foods free to eat whenever (isFree: a vegetable with at most 50 kcal a unit, or
  next to nothing like unsweetened tea), from their own bank, without one their illness keeps out
  (`avoid`). The ones they eat most in this meal first, then the ones they eat at all, then by name.
*/
export function freeFoods(foods, entries, day, meal, { avoid = null, limit = 6 } = {}) {
  const inMeal = new Map(frequentFoods(entries, foods, day, meal, 60).map((x, n) => [x.food.id, n]));
  const used = new Set(entries.map(e => e.food_id).filter(Boolean));
  return foods.filter(f => isFree(f) && !(avoid && avoid(f.id)))
    .sort((a, b) => (inMeal.get(a.id) ?? 99) - (inMeal.get(b.id) ?? 99) || (used.has(b.id) ? 1 : 0) - (used.has(a.id) ? 1 : 0) || a.name.localeCompare(b.name, 'fa'))
    .slice(0, limit);
}
