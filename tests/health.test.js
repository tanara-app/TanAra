import { suite, test, eq, ok } from './harness.js';
import { AVOID, SEED_TAGS, TAG_KEYS, avoidedTags, tagSig, tagsOf, untagged, avoidTest, cleanTags } from '../js/domain/health.js';
import { CONDITIONS, computeTargets, effectiveTargets, proteinFor } from '../js/domain/targets.js';
import { SEED_FOODS } from '../js/data/seedFoods.js';

const SEED = new Set(SEED_FOODS.map(f => f.name));
const f = (id, name, kcal = 100, extra = {}) => ({ id, name, unit: 'پرس', kcal, protein: 10, grams: 100, ...extra });

suite('health', () => {
  test('every condition the rules name can be ticked, and every tag is known', () => {
    for (const c of Object.keys(AVOID)) ok(CONDITIONS[c], c);
    for (const tags of [...Object.values(AVOID), ...Object.values(SEED_TAGS)]) for (const t of tags) ok(TAG_KEYS.includes(t), t);
  });

  test('seed tags are on real seed names', () => {
    for (const name of Object.keys(SEED_TAGS)) ok(SEED.has(name), name);
  });

  test('conditions keep out their tags; MS, constipation and eczema keep out nothing', () => {
    eq([...avoidedTags(['gout']).keys()], ['purine', 'sweetDrink']);
    eq(avoidedTags(['gout', 'diabetes']).get('sweetDrink'), ['gout', 'diabetes']);
    eq(avoidedTags(['ms', 'constipation', 'eczema']).size, 0);
  });

  test('an own food has the tags saved for it only while it is unchanged', () => {
    const liver = f('a', 'جگر گوسفندی', 200);
    const saved = { a: { s: tagSig(liver), t: ['purine'] } };
    eq(tagsOf(liver, saved, SEED), ['purine']);
    eq(tagsOf({ ...liver, kcal: 250 }, saved, SEED), null);
    eq(tagsOf(f('b', 'نوشابه'), {}, SEED), ['sweetDrink', 'phosphorus']);
    eq(tagsOf(f('c', 'سیب'), {}, SEED), []);
    eq(untagged([liver, f('d', 'کله‌پاچه')], saved, SEED).map(x => x.id), ['d']);
  });

  test('a recipe is asked again when what goes into it changes', () => {
    const food = f('r', 'آش من');
    const r1 = { items: [{ name: 'لوبیا', grams: 100 }] };
    const r2 = { items: [{ name: 'لوبیا', grams: 100 }, { name: 'سیرابی', grams: 200 }] };
    ok(tagSig(food, r1) !== tagSig(food, r2));
    eq(tagsOf(food, { r: { s: tagSig(food, r1), t: [] } }, SEED, () => r2), null);
  });

  test('kidney stones: a protein goal of 1.0 g/kg (EAU), not a limit; only reduced function limits it', () => {
    const base = { sex: 'female', age: 50, heightCm: 160, weightKg: 75, activity: 'light' };
    eq(computeTargets({ ...base, conditions: ['stones', 'ms'] }).protein, Math.round(1.0 * 25 * 1.6 ** 2));
    ok(computeTargets({ ...base, conditions: ['stones'] }).protein < proteinFor({ heightCm: 160 }));
    eq(computeTargets({ ...base, conditions: ['stones'] }).proteinMax, false);
    // targets set before the rule get it too, unless set by hand
    const old = { sex: 'female', heightCm: 160, conditions: ['stones'], targets: { kcal: 1600, protein: 90 } };
    eq(effectiveTargets(old).protein, 64);
    eq(effectiveTargets({ ...old, targets: { ...old.targets, manualProtein: 80 } }).protein, 80);
  });

  test('model tags are kept only if known', () => {
    eq(cleanTags(['purine', 'x', 'purine', 'salty']), ['purine', 'salty']);
    eq(cleanTags(null), []);
  });
});
