/*
  The kitchen tools of TanAra's MCP server (MCP.md): «سهم وعده» (each meal's share of the day and how much of each
  food fits it), «رسپی‌ها», «بسته‌ها» (foods eaten together), deleting a bank food and taking items off the
  family shopping list.

  The amounts are the app's own: the meal's calories from what is left of the day (mealBudget, with the member's
  own eating pattern once there is one), its limits for their conditions (mealLimits), their usual helpings
  as learned for this meal and the foods beside each other (learnedAmounts, «سنجه» version 8), cut as little as it can be (fitUsual). The same
  calls as the meal sheet makes (js/ui/today.js budgetFor and js/ui/eat.js drawPlate); change them together.
*/
import { effectiveTargets } from '../../../js/domain/targets.js';
import { MEALS5, baseMeal, mealNow, mealHoursOf } from '../../../js/domain/meals.js';
import { mealBudget, mealStanding, openPart, mealShares5From, learnedAmounts, isSweet } from '../../../js/domain/portion.js';
import { fitUsual } from '../../../js/domain/fit.js';
import { mealLimits, nutrTotals } from '../../../js/domain/nutrients.js';
import { eatingPattern } from '../../../js/domain/pattern.js';
import { fastOn } from '../../../js/domain/plan.js';
import { isRamadan } from '../../../js/domain/occasions.js';
import { PACK_MEALS, packMeals, mergePacks, samePack } from '../../../js/domain/combos.js';
import { recipeFrom, recipeFood, perUnit } from '../../../js/domain/recipe.js';
import { CATEGORIES, GRAM } from '../../../js/data/seedFoods.js';
import { addDays, faFull } from '../../../js/lib/dates.js';
import { norm } from '../../../js/lib/fa.js';
import {
  r1, num, uid, nowIso, fail, meal5, mealAt, dayArg, foodOut, recipeOut, foodHealth, healthOut,
  READ, WRITE, SET, DELETE, DAY, MEAL, ID,
} from './common.js';

// a fasting day in Ramadan, as «امروز» shows it: three meals and their part of the day (js/ui/today.js)
const FAST_MEALS = { breakfast: 'سحری', snack2: 'افطار', dinner: 'شام' };
const FAST_SHARES5 = { breakfast: 0.4, snack2: 0.3, dinner: 0.3 };
const fastMeal = m => (m === 'snack1' ? 'breakfast' : m === 'lunch' || m === 'snack' ? 'snack2' : m);

/*
  One day of «سهم وعده», as the meal sheet sees it: the meals (five, or three on a fasting day), each meal's part of
  the day, the entries in the meal they are shown in, and budgetFor(meal): its calories now and its limits.
*/
async function mealDay(r, day) {
  const tz = await r.tz();
  const [p, foods, logday, picks] = await Promise.all([r.profile(), r.foods(), r.notesOf('logday'), r.notesOf('pick')]);
  if (!p?.onboarded) fail('The member has not finished the questionnaire in the app yet, so there are no targets.');
  const notes = [...logday, ...picks];
  const list = await r.entries(addDays(day, -120), day);
  const t = effectiveTargets(p, day);
  const fast = isRamadan(day) && fastOn(notes, day);
  const meals = fast ? FAST_MEALS : MEALS5;
  const shown = list.map(e => ({ ...e, meal: fast && e.day === day ? fastMeal(meal5(e, tz)) : meal5(e, tz) }));
  const pat = eatingPattern(list, notes, day);
  const shares = fast ? FAST_SHARES5 : mealShares5From(pat.ready ? pat.shares : null);
  const main = new Set(fast ? ['breakfast', 'snack2', 'dinner'] : ['breakfast', 'lunch', 'dinner']);
  const h = await foodHealth(r);
  const eaten = shown.filter(e => e.day === day);
  const byId = new Map(foods.map(f => [f.id, f]));
  const byName = new Map(foods.map(f => [norm(f.name), f]));
  const n = nutrTotals(eaten, e => byId.get(e.food_id) || byName.get(norm(e.name)), h.nutr);
  // a meal whose time has passed keeps no part of what is left (SAHM.md); not on a fasting day
  const clock = await r.today();
  const now = fast ? null : mealNow(day, clock.day, clock.min, mealHoursOf(p));
  const budgetFor = m => {
    const kcal = mealBudget(shown, day, m, t.kcal, shares, now);
    const today = { part: openPart(shown, day, m, shares, now), protein: eaten.reduce((a, e) => a + num(e.protein), 0), carbs: n.carbs, sodium: n.sodium };
    return { kcal, ...mealLimits({ meal: m, budget: kcal, shares, dayKcal: t.kcal, protein: t.protein, proteinIsLimit: !!t.proteinMax, conditions: p.conditions || [], main: main.has(m), today }) };
  };
  return { p, t, foods, list, shown, eaten, meals, shares, fast, pattern: pat.ready, now, budgetFor, h, n };
}

const limitsOut = b => ({
  ...(b.proteinMax != null ? { protein_max_g: b.proteinMax } : {}),
  ...(b.proteinMin != null ? { protein_goal_g: b.proteinMin } : {}),
  ...(b.carbMax != null ? { carbs_max_g: b.carbMax } : {}),
  ...(b.sodiumMax != null ? { sodium_max_mg: b.sodiumMax } : {}),
});

// A meal argument for the day: one of its meals (on a fasting day, a meal of the five goes to the one it is shown in).
function mealOf(d, v, now) {
  const m = v || mealAt(now, d.p);
  const shown = d.fast ? fastMeal(m) : m;
  if (!d.meals[shown]) fail(`${m} is not a meal of this day; its meals are ${Object.keys(d.meals).join(', ')}.`);
  return shown;
}

// The pack notes (`pack:<id>`, js/ui/packs.js): foods eaten together, for one or more meals, no amounts.
const packsOf = async r => mergePacks((await r.notesOf('pack')).filter(n => n.data?.ids?.length).map(n => n.data));
const packById = (packs, id) => packs.find(x => x.id === id || x.also?.includes(id)) || fail(`No pack with id ${id}; use get_packs.`);

export const KITCHEN = [
  {
    name: 'get_meal_budgets',
    title: 'Each meal\'s share of the day',
    description: 'The app\'s «سهم وعده» for a day: for each meal (five, or سحری/افطار/شام on a fasting day of Ramadan) its part of the day, what was eaten in it, its share, and `room_kcal`: the calories it has now, from what is left of the day (a big lunch leaves a smaller dinner). A meal left empty whose time has passed (`passed`) keeps nothing back: its part goes to the meals still to come. Dinner in the afternoon snack\'s hours (and lunch in the morning snack\'s) already has that empty snack\'s part too. The hours are the member\'s own when set (update_settings, meal_hours). A passed meal\'s own share_kcal and room_kcal are what it would have if eaten now, so do not add the rooms up. With the meal\'s limits for the member\'s conditions (protein limit with kidney disease, carbohydrate with diabetes, sodium) and its protein goal. The shares come from the member\'s own eating pattern once there are 14 fully logged days. Use suggest_portions for the amounts of foods in a meal.',
    inputSchema: { type: 'object', properties: { day: DAY }, additionalProperties: false },
    annotations: READ,
    safety: true,
    async run(r, a) {
      const day = await dayArg(r, a.day);
      const d = await mealDay(r, day);
      const all = Object.keys(d.meals).reduce((s, m) => s + (d.shares[m] || 0), 0);
      const eatenKcal = Math.round(d.eaten.reduce((s, e) => s + num(e.kcal), 0));
      return {
        day, day_fa: faFull(day), ...(d.fast ? { fasting_day: true } : {}),
        target_kcal: d.t.kcal, eaten_kcal: eatenKcal, remaining_kcal: Math.round(d.t.kcal - eatenKcal),
        shares_from: d.fast ? 'a fasting day' : d.pattern ? 'the member\'s own eating pattern' : 'the app\'s usual shares',
        ...(d.n.carbs || d.n.sodium ? { eaten_today: { carbs_g: Math.round(d.n.carbs), sodium_mg: Math.round(d.n.sodium) } } : {}),
        meals: Object.entries(d.meals).map(([m, label]) => {
          const st = mealStanding(d.shown, day, m, d.t.kcal, d.shares, d.now);
          const b = d.budgetFor(m);
          return {
            meal: m, label, part_of_day_pct: all ? Math.round((d.shares[m] || 0) / all * 100) : 0,
            eaten_kcal: st.eaten, share_kcal: st.share, ...(st.over ? { over_share: true } : {}), ...(st.passed ? { passed: true } : {}),
            room_kcal: Math.max(0, Math.round(b.kcal)), limits: limitsOut(b),
          };
        }),
      };
    },
  },
  {
    name: 'suggest_portions',
    title: 'How much of each food (سهم وعده)',
    description: 'The app\'s answer to «چقدر بخورم؟»: given the foods of one meal (bank foods by food_id, or recipes by recipe_id), how much of each fits the meal\'s calories now. The app\'s «سنجه», version 8: each food starts at the amount the member is most likely to have now, learned from their own logs (lately, in this meal, beside these foods), so give all the foods of the meal together; if that plate fits the meal\'s share and limits nothing changes, else foods are cut as little as possible, sweets first, never drinks or vegetables. An amount the member already chose can be fixed with `qty` (and `unit`). Answers with each food\'s amount in its unit (and grams), what it usually is and whether it was cut, the totals, the meal\'s room, and when the plate cannot fit, how much it is over and which food to leave out. It logs nothing: log the amounts with log_food once the member agrees.',
    inputSchema: {
      type: 'object',
      properties: {
        day: DAY, meal: MEAL,
        foods: {
          type: 'array', minItems: 1, maxItems: 12,
          items: {
            type: 'object',
            properties: {
              food_id: { type: 'string', description: 'A bank food (search_foods).' },
              recipe_id: { type: 'string', description: 'One of their recipes (get_recipes).' },
              qty: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Only when the member fixed this food\'s amount: the app then fits the others around it.' },
              unit: { type: 'string', maxLength: 30, description: 'The unit of `qty`: the food\'s unit (default), its second unit or «گرم».' },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['foods'], additionalProperties: false,
    },
    annotations: READ,
    safety: true,
    async run(r, a) {
      const day = await dayArg(r, a.day);
      const d = await mealDay(r, day);
      const meal = mealOf(d, a.meal, await r.today());
      const byId = new Map(d.foods.map(f => [f.id, f]));
      const recipes = a.foods.some(x => x.recipe_id) ? await r.notesOf('recipe') : [];
      const picked = a.foods.map((x, k) => {
        if (!!x.food_id === !!x.recipe_id) fail(`foods[${k}]: give a food_id or a recipe_id.`);
        if (x.food_id) return byId.get(x.food_id) || fail(`foods[${k}]: no food with id ${x.food_id} in the member's bank; use search_foods.`);
        const rec = recipes.find(n => n.data?.id === x.recipe_id)?.data || fail(`foods[${k}]: no recipe with id ${x.recipe_id}; use get_recipes.`);
        return (rec.food_id && byId.get(rec.food_id)) || { id: null, name: rec.name, ...perUnit(rec), category: rec.category || 'stew', is_veg: !!rec.is_veg };
      });
      // amounts the member fixed, in the food's own unit
      const locked = {};
      a.foods.forEach((x, k) => {
        if (x.qty == null) return;
        const f = picked[k], g = f.unit === GRAM ? 1 : Number(f.grams), unit = x.unit || f.unit;
        if (unit === f.unit) locked[k] = x.qty;
        else if (unit === GRAM && g > 0) locked[k] = x.qty / g;
        else if (f.unit2 && unit === f.unit2 && g > 0 && Number(f.grams2) > 0) locked[k] = x.qty * Number(f.grams2) / g;
        else fail(`foods[${k}]: «${f.name}» is measured in «${f.unit}»${f.unit2 ? ` or «${f.unit2}»` : ''}${g > 0 ? ` or «${GRAM}»` : ''}, not «${unit}».`);
      });
      const b = d.budgetFor(meal);
      const budget = Math.max(0, Math.round(b.kcal));
      const res = fitUsual(picked, budget, locked, {
        proteinMax: b.proteinMax ?? null, proteinMin: b.proteinMin ?? null,
        usual: learnedAmounts(d.list, picked, day, { meal }),
        carbMax: b.carbMax ?? null, carbsOf: f => d.h.nutr(f)?.c ?? 0,
        sodiumMax: b.sodiumMax ?? null, sodiumOf: f => d.h.nutr(f)?.na ?? 0,
        sweetOf: f => isSweet(f, d.h.tags(f)),
      });
      const items = picked.map((f, i) => {
        const it = res.items[i], g = f.unit === GRAM ? 1 : Number(f.grams);
        return {
          name: f.name, ...(f.id ? { food_id: f.id } : { recipe_id: a.foods[i].recipe_id }),
          qty: r1(it.qty), unit: f.unit, ...(g > 0 && f.unit !== GRAM ? { grams: Math.round(it.qty * g) } : {}),
          kcal: Math.round(it.kcal), protein: r1(it.protein),
          usual_qty: it.usual != null ? r1(it.usual) : null,
          ...(it.cut && !it.locked ? { cut_from_usual: true } : {}), ...(it.locked ? { fixed_by_member: true } : {}),
          ...(it.free ? { no_calories: true } : {}), ...(f.id && d.h.avoid(f.id) ? { keep_out_for_conditions: true } : {}),
        };
      });
      return {
        day, meal, label: d.meals[meal], room_kcal: budget, limits: limitsOut(b),
        items,
        total: { kcal: Math.round(res.total), protein: r1(res.protein), ...(b.carbMax != null ? { carbs_g: Math.round(res.carbs) } : {}), ...(b.sodiumMax != null ? { sodium_mg: Math.round(res.sodium) } : {}) },
        ...(res.over > 0 ? { over_kcal: Math.round(res.over), ...(res.drop != null ? { fits_without: picked[res.drop].name } : {}) } : {}),
        ...(res.proteinShort ? { protein_short: true } : {}), ...(res.carbOver ? { carbs_over: true } : {}),
        note: 'Amounts are in each food\'s unit; log them with log_food (bank foods by food_id, recipes by recipe_id) once the member agrees.',
      };
    },
  },

  /* ---- recipes ---- */
  {
    name: 'save_recipe',
    title: 'Write down or change a recipe',
    description: 'Saves a recipe in «رسپی‌ها»: a home dish as its ingredients by raw weight for the whole pot, so the calories of one serving are those of the member\'s own pot. An ingredient from the bank takes its numbers from the bank (give its food_id); for the rest give calories and protein per 100 g. `servings`: how many of `unit` (e.g. «کفگیر», «پرس») the whole pot makes; `cooked_grams`: the weight of the finished dish, if known (it makes logging by grams exact). By default the recipe is also kept as a food in the bank (`add_to_bank`), so it can be searched and logged like any food. With `id`: changes that recipe (give the whole recipe again). Asked to make a recipe lighter or higher in protein: start from get_recipes, keep it recognisably the same dish (change the oil, a fatty cut, sugar, the share of rice or bread; more vegetables or leaner protein) and within their medical conditions, show calories and protein per unit before and after with what changed, and ask whether to replace it (`id`) or save it apart under another name. Answers with the recipe and its numbers per unit.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'To change a recipe already saved.' },
        name: { type: 'string', minLength: 1, maxLength: 80 },
        ingredients: {
          type: 'array', minItems: 1, maxItems: 40,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', minLength: 1, maxLength: 60 },
              grams: { type: 'number', exclusiveMinimum: 0, maximum: 20000, description: 'Raw weight for the whole pot.' },
              food_id: { type: 'string', description: 'When the ingredient is in the bank.' },
              kcal_per_100g: { type: 'number', minimum: 0, maximum: 900 },
              protein_per_100g: { type: 'number', minimum: 0, maximum: 100 },
            },
            required: ['name', 'grams'], additionalProperties: false,
          },
        },
        steps: { type: 'array', maxItems: 15, items: { type: 'string', maxLength: 400 } },
        unit: { type: 'string', maxLength: 30, description: 'The unit a serving is logged in; default «پرس».' },
        servings: { type: 'number', minimum: 0.5, maximum: 200, description: 'How many of `unit` the whole pot makes; default 1.' },
        cooked_grams: { type: 'number', minimum: 1, maximum: 50000 },
        category: { type: 'string', enum: Object.keys(CATEGORIES) },
        is_veg: { type: 'boolean' },
        note: { type: 'string', maxLength: 400 },
        minutes: { type: 'integer', minimum: 1, maximum: 600, description: 'Time to make it.' },
        add_to_bank: { type: 'boolean', description: 'Also keep it as a food in the bank (default true; a recipe already in the bank stays there and is brought up to date).' },
      },
      required: ['name', 'ingredients'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const [foods, notes] = await Promise.all([r.foods(), r.notesOf('recipe')]);
      const old = a.id ? notes.find(n => n.data?.id === a.id)?.data : null;
      if (a.id && !old) fail(`No recipe with id ${a.id}; use get_recipes.`);
      if (!old && notes.some(n => norm(n.data?.name || '') === norm(a.name))) fail(`A recipe named «${a.name}» is already saved; give its id to change it.`);
      for (const [k, i] of a.ingredients.entries()) {
        if (i.food_id && !foods.some(f => f.id === i.food_id)) fail(`ingredients[${k}]: no food with id ${i.food_id} in the bank.`);
        if (!i.food_id && i.kcal_per_100g === undefined) fail(`ingredients[${k}]: «${i.name}» is not from the bank, so give kcal_per_100g.`);
      }
      const rec = recipeFrom({
        name: a.name, unit: a.unit, servings: a.servings ?? 1, cookedGrams: a.cooked_grams, category: a.category, is_veg: a.is_veg,
        note: a.note, minutes: a.minutes, steps: a.steps,
        items: a.ingredients.map(i => ({ name: i.name, grams: i.grams, food_id: i.food_id, kcal100: i.kcal_per_100g, protein100: i.protein_per_100g })),
      }, foods);
      if (!rec || rec.items.length !== a.ingredients.length) fail('Some ingredients could not be used: an ingredient from the bank needs a known weight per unit there, and the rest need their calories per 100 g.');
      // its bank food, as the app's saveRecipe keeps it (js/ui/recipes.js)
      const linked = old?.food_id ? foods.find(f => f.id === old.food_id) : null;
      const toBank = a.add_to_bank !== false || !!linked;
      const at = nowIso(ctx);
      let food = linked;
      if (toBank) {
        const same = !linked && foods.find(f => norm(f.name) === norm(rec.name));
        if (same) fail(`«${same.name}» is already a food in the bank (id ${same.id}): give the recipe another name, or save it with add_to_bank false.`);
        const per = recipeFood(rec);
        food = {
          id: linked?.id || uid(), name: per.name, category: per.category, unit: per.unit,
          grams: Number(per.grams) > 0 ? Number(per.grams) : null, kcal: per.kcal || 0, protein: per.protein || 0, is_veg: per.is_veg,
          barcode: linked?.barcode || null, unit2: linked?.unit2 || null, grams2: linked?.grams2 || null,
          created_at: linked?.created_at || at, updated_at: at,
        };
        await ctx.db.upsert('foods', [food], 'id');
      }
      const data = {
        id: old?.id || uid(), name: rec.name, items: rec.items, steps: rec.steps, unit: rec.unit, servings: rec.servings,
        cookedGrams: rec.cookedGrams || null, category: rec.category, is_veg: rec.is_veg, note: rec.note || '', minutes: rec.minutes || null,
        food_id: food ? food.id : null,
      };
      await ctx.db.upsert('ai_notes', [{ key: `recipe:${data.id}`, kind: 'recipe', text: data.name, data, created_at: at }], 'user_id,key');
      return { [old ? 'changed' : 'saved']: recipeOut(data), ...(food ? { bank_food: foodOut(food) } : {}) };
    },
  },
  {
    name: 'delete_recipe',
    title: 'Delete a recipe',
    description: 'Deletes a recipe from «رسپی‌ها» (its id from get_recipes). Its food in the bank stays, as in the app; delete that with delete_food if the member wants it gone too.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const x = (await r.notesOf('recipe')).find(n => n.data?.id === a.id)?.data;
      if (!x) fail(`No recipe with id ${a.id}; use get_recipes.`);
      await ctx.db.remove('ai_notes', { key: `recipe:${a.id}` });
      return { deleted: { id: x.id, name: x.name }, ...(x.food_id ? { bank_food_kept: x.food_id } : {}) };
    },
  },

  /* ---- packs ---- */
  {
    name: 'get_packs',
    title: 'Foods eaten together (بسته‌ها)',
    description: 'The member\'s «بسته‌ها»: groups of foods they eat together (e.g. a usual breakfast), saved to pick at once. Each with its id, name, meals (one pack can serve several; snack is both snacks) and foods (no amounts: suggest_portions gives the amounts that fit now).',
    inputSchema: { type: 'object', properties: { meal: { ...MEAL, description: 'Only the packs of this meal.' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a) {
      const byId = new Map((await r.foods()).map(f => [f.id, f]));
      const out = (await packsOf(r)).filter(x => !a.meal || x.meals.includes(baseMeal(a.meal))).map(x => ({
        id: x.id, name: x.name, meals: x.meals,
        foods: x.ids.map(id => byId.get(id)).filter(Boolean).map(f => ({ food_id: f.id, name: f.name, unit: f.unit })),
      }));
      return { count: out.length, packs: out };
    },
  },
  {
    name: 'save_pack',
    title: 'Save foods eaten together',
    description: 'Saves a «بسته»: foods from the bank the member eats together, under a short name, for one or more meals. With `id`: changes that pack (its meals become exactly `meals`). Without `id`, foods that are already a pack make no second one: the meals are added to that pack.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' }, name: { type: 'string', minLength: 1, maxLength: 40 },
        meals: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string', enum: PACK_MEALS }, description: 'The meals it is offered in; snack is both snacks.' },
        food_ids: { type: 'array', minItems: 2, maxItems: 10, items: { type: 'string' } },
      },
      required: ['name', 'meals', 'food_ids'], additionalProperties: false,
    },
    annotations: SET,
    async run(r, a, ctx) {
      const byId = new Map((await r.foods()).map(f => [f.id, f]));
      const bad = a.food_ids.find(id => !byId.has(id));
      if (bad) fail(`No food with id ${bad} in the bank.`);
      const packs = await packsOf(r);
      const ids = [...new Set(a.food_ids)], same = a.id ? null : samePack(packs, ids), old = a.id ? packById(packs, a.id) : same;
      const meals = packMeals({ meals: [...(same?.meals || []), ...a.meals] });
      const data = { id: old?.id || uid(), name: same?.name || a.name.trim(), meal: meals[0], meals, ids, ...(old?.from ? { from: old.from } : {}) };
      await ctx.db.upsert('ai_notes', [{ key: `pack:${data.id}`, kind: 'pack', text: data.name, data, created_at: nowIso(ctx) }], 'user_id,key');
      for (const id of old?.also || []) await ctx.db.remove('ai_notes', { key: `pack:${id}` });
      return { saved: { id: data.id, name: data.name, meals, foods: data.ids.map(id => byId.get(id).name) } };
    },
  },
  {
    name: 'delete_pack',
    title: 'Delete a pack',
    description: 'Deletes one of the member\'s «بسته‌ها» (its id from get_packs). The foods stay in the bank.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const x = packById(await packsOf(r), a.id);
      for (const id of [x.id, ...(x.also || [])]) await ctx.db.remove('ai_notes', { key: `pack:${id}` });
      return { deleted: { id: x.id, name: x.name } };
    },
  },

  /* ---- the bank and the shopping list ---- */
  {
    name: 'delete_food',
    title: 'Delete a food from the bank',
    description: 'Deletes a food from the member\'s food bank (its id from search_foods). Past entries keep their name and numbers; only their link to the food goes, as when it is deleted in the app. A recipe kept in the bank loses its bank food but stays in «رسپی‌ها». Ask the member first.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const f = (await r.foods()).find(x => x.id === a.id);
      if (!f) fail(`No food with id ${a.id} in the bank.`);
      await ctx.db.remove('foods', { id: a.id });
      // a recipe that was this food keeps going without it (the app does the same when the food is gone)
      const at = nowIso(ctx);
      for (const n of await r.notesOf('recipe')) {
        if (n.data?.food_id !== a.id) continue;
        await ctx.db.upsert('ai_notes', [{ key: n.key, kind: 'recipe', text: n.text || n.data.name, data: { ...n.data, food_id: null }, created_at: at }], 'user_id,key');
      }
      return { deleted: foodOut(f) };
    },
  },
  {
    name: 'delete_shopping_items',
    title: 'Take items off the shopping list',
    description: 'Takes items off the family shopping list (ids from get_shopping_list): items this member added, or any item already bought. An item someone else added and is not bought yet stays; ask them, or tick it with mark_shopping_bought.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string' } } }, required: ['ids'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const list = (await ctx.db.rpc('family_shop_list')) || [];
      const gone = [], kept = [];
      for (const id of a.ids) {
        const it = list.find(x => x.id === id);
        if (!it) { kept.push({ id, why: 'not on the list' }); continue; }
        if (!it.me && !it.done) { kept.push({ id, name: it.name, why: `added by ${it.who || 'someone else'} and not bought yet` }); continue; }
        const rows = await ctx.db.remove('family_shop', { id });
        if (rows.length) gone.push({ id, name: it.name }); else kept.push({ id, name: it.name, why: 'could not be removed' });
      }
      if (!gone.length) fail(`Nothing was taken off: ${kept.map(k => `${k.name || k.id} (${k.why})`).join(', ')}.`);
      return { removed: gone, ...(kept.length ? { kept } : {}) };
    },
  },
];
