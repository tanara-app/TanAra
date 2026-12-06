// fitPlate, version 2 of the amounts (SAHM.md phase 3). The behaviour both versions share is in
// portion.test.js (fitBehaviour); here what only version 2 does, and the user's decisions it carries.
import { suite, test, eq, ok } from './harness.js';
import { fitPlate, fitUsual } from '../js/domain/fit.js';
import { SEED_FOODS, GRAM } from '../js/data/seedFoods.js';
import { NUTR } from '../js/data/nutrients.js';
import { mealLimits } from '../js/domain/nutrients.js';
import { MEAL_SHARES5, isSweet } from '../js/domain/portion.js';

const seed = name => {
  const f = SEED_FOODS.find(x => x.name === name);
  if (!f) throw new Error(`no seed food ${name}`);
  return { ...f, id: name };
};
const carbsOf = f => (NUTR[f.name] || [0, 0])[0];

suite('fit v2', () => {
  test('kidney: the protein limit comes before the calories (the user, 2026-11-20)', () => {
    const r = fitPlate([seed('نیمرو'), seed('نان بربری')], 590, {}, { proteinMax: 13 });
    ok(r.protein <= 13.5, `protein ${r.protein}`);
    ok(r.total < 590 - 100, `fewer calories, ${r.total}`);
    eq(r.over, 0);
  });

  test('kidney: the protein of bread and rice counts too', () => {
    const foods = [seed('برنج سفید (کته یا چلو)'), seed('قورمه‌سبزی (بدون روغن رو)'), seed('ماست‌وخیار'), seed('سالاد شیرازی (بدون روغن)')];
    for (const k of [450, 600, 750]) ok(fitPlate(foods, k, {}, { proteinMax: 16 }).protein <= 16.5, `${k}`);
  });

  test('diabetes: the carbohydrate of every food counts, the stew\'s too', () => {
    const foods = [seed('برنج سفید (کته یا چلو)'), seed('قیمه (بدون روغن رو)'), seed('سالاد شیرازی (بدون روغن)')];
    for (const k of [400, 550, 700]) {
      const cap = Math.round(k * 0.4 / 4);
      const r = fitPlate(foods, k, {}, { carbMax: cap, carbsOf });
      ok(r.carbs <= cap + Math.max(4, cap * 0.1) + 1e-9, `${k}: ${r.carbs} of ${cap}`);
    }
  });

  test('the plate that fits is found: a lunch of 700 and a dinner of 400', () => {
    const lunch = fitPlate([seed('برنج سفید (کته یا چلو)'), seed('قورمه‌سبزی (بدون روغن رو)'), seed('ماست‌وخیار')], 700, {}, { proteinMin: 30 });
    ok(lunch.total >= 665 && lunch.total <= 715, `lunch ${lunch.total}`);
    ok(lunch.protein >= 27, `lunch protein ${lunch.protein}`);
    const dinner = fitPlate([seed('تخم‌مرغ آب‌پز'), seed('نان سنگک'), seed('خیار')], 400, {}, { proteinMin: 25 });
    ok(dinner.protein >= 20, `dinner protein ${dinner.protein}`);
  });

  test('the same answer every time', () => {
    const foods = [seed('نان سنگک'), seed('پنیر سفید'), seed('گردو (مغز کامل)')];
    eq(fitPlate(foods, 430, {}, { proteinMin: 23 }).items.map(it => it.qty), fitPlate(foods, 430, {}, { proteinMin: 23 }).items.map(it => it.qty));
  });

  test('eight foods weighed in grams: still quick, and every amount a step of 5 g', () => {
    const own = (name, cat, kcal100, p100) => ({ id: name, name, category: cat, unit: GRAM, grams: 1, kcal: kcal100 / 100, protein: p100 / 100 });
    const foods = [own('مرغ', 'protein', 165, 31), own('برنج', 'grain', 130, 2.7), own('خورش', 'stew', 110, 7), own('ماست', 'dairy', 60, 3.5),
      own('پنیر', 'other', 260, 17), own('نان', 'grain', 270, 9), own('میوه', 'fruit', 50, 0.5), own('شیرینی', 'sweet', 450, 5)];
    const t = Date.now();
    const r = fitPlate(foods, 900, {}, { proteinMin: 35 });
    ok(Date.now() - t < 200, `${Date.now() - t} ms`);
    for (const it of r.items) eq(it.qty % 5, 0);
  });

  test('conditions together: diabetes, reduced kidney function and high lipids keep every limit, and the plate is not empty', () => {
    const sodiumOf = f => (NUTR[f.name] || [0, 0])[1];
    const cases = [
      [['برنج سفید (کته یا چلو)', 'جوجه‌کباب', 'سالاد شیرازی (بدون روغن)'], 'lunch', 650],
      [['نان سنگک', 'پنیر سفید', 'گوجه‌فرنگی', 'خیار'], 'breakfast', 450],
      [['عدسی', 'نان سنگک'], 'dinner', 500],
    ];
    for (const [names, meal, kcal] of cases) {
      const o = mealLimits({ meal, budget: kcal, shares: MEAL_SHARES5, dayKcal: 1800, protein: 50, proteinIsLimit: true, conditions: ['diabetes', 'kidney', 'lipids', 'bp'], main: true });
      const foods = names.map(seed);
      const r = fitPlate(foods, kcal, {}, { ...o, carbsOf, sodiumOf });
      const least = fitPlate(foods, 0, {}, { ...o, carbsOf, sodiumOf });
      ok(r.total > 0, `${meal}: empty`);
      // a limit is kept wherever the smallest plate keeps it
      if (least.protein <= o.proteinMax + 0.5) ok(r.protein <= o.proteinMax + 0.5, `${meal}: protein ${r.protein} of ${o.proteinMax}`);
      if (least.carbs <= o.carbMax + Math.max(4, o.carbMax * 0.1)) ok(r.carbs <= o.carbMax + Math.max(4, o.carbMax * 0.1) + 1e-9, `${meal}: carbs ${r.carbs} of ${o.carbMax}`);
    }
  });

  test('speed: 400 hard plates (4 to 8 foods, most weighed in grams) at most 20 ms for 95 of 100, 100 ms for any (also on a phone: tests/index.html)', () => {
    const own = (name, cat, kcal100, p100) => ({ id: name, name, category: cat, unit: GRAM, grams: 1, kcal: kcal100 / 100, protein: p100 / 100 });
    const grams = [own('مرغ', 'protein', 165, 31), own('برنج', 'grain', 130, 2.7), own('خورش', 'stew', 110, 7), own('ماست', 'dairy', 60, 3.5),
      own('پنیر', 'other', 260, 17), own('نان', 'grain', 270, 9), own('میوه', 'fruit', 50, 0.5), own('شیرینی', 'sweet', 450, 5)];
    const starters = SEED_FOODS.filter(f => f.kcal > 0).map(f => ({ ...f, id: f.name }));
    let s = 77; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const times = [];
    for (let i = 0; i < 400; i++) {
      const n = 4 + Math.floor(rnd() * 5);
      const foods = [];
      while (foods.length < n) { const f = rnd() < 0.6 ? grams[Math.floor(rnd() * grams.length)] : starters[Math.floor(rnd() * starters.length)]; if (!foods.includes(f)) foods.push(f); }
      const opts = [{}, { proteinMin: 25 }, { proteinMax: 15 }, { carbMax: 50, carbsOf: f => f.kcal * 0.5 / 4 }, { sodiumMax: 500, sodiumOf: f => f.kcal * 1.5 }][i % 5];
      const t = now();
      fitPlate(foods, 200 + Math.floor(rnd() * 900), {}, opts);
      times.push(now() - t);
    }
    times.sort((a, b) => a - b);
    ok(times[379] <= 20, `p95 ${times[379].toFixed(1)} ms`);
    ok(times[399] <= 100, `max ${times[399].toFixed(1)} ms`);
  });
});

// fitUsual, version 4 (the user, 2026-12-06, mockup «الف»): the member's usual plate, changed as little as it can be.
suite('fit v4: the usual plate, cut as little as it can be', () => {
  const RICE = seed('برنج سفید (کته یا چلو)'), STEW = seed('قورمه‌سبزی (بدون روغن رو)'), DOOGH = seed('دوغ');
  const BREAD = seed('نان سنگک'), ARDE = seed('ارده'), CHEESE = seed('پنیر سفید'), SALAD = seed('سالاد شیرازی (بدون روغن)');
  const SHIRE = { id: 'shire', name: 'شیره خرما', category: 'sweet', unit: 'قاشق غذاخوری', grams: 20, kcal: 58, protein: 0.2 };
  const own = pairs => new Map(pairs);
  const dinner = [RICE, STEW, DOOGH];
  const usual = own([[RICE.id, 2], [STEW.id, 1.5]]);   // 360 + 255 + a glass of دوغ, 75: 690

  test('inside its share the plate is the usual one, nothing cut, and a share far bigger does not fill it up', () => {
    for (const k of [680, 700, 1200]) {
      const r = fitUsual(dinner, k, {}, { usual });
      eq(r.items.map(it => it.qty), [2, 1.5, 1], `${k}`);
      eq(r.items.some(it => it.cut), false, `${k}`);
      eq(r.over, 0);
    }
  });

  test('the mockup: 90 calories over, only the rice loses half a کفگیر; the stew and the glass of دوغ stay', () => {
    const r = fitUsual(dinner, 600, {}, { usual });
    eq(r.items.map(it => it.qty), [1.5, 1.5, 1]);
    eq(r.items.map(it => it.cut), [true, false, false]);
    eq(r.items.map(it => it.usual), [2, 1.5, 1]);
    eq(Math.round(r.total), 600);
  });

  test('foods are only cut, never grown; drinks, vegetables, foods with no calories and amounts set by hand are not touched', () => {
    const tea = { id: 'tea', name: 'چای', category: 'drink', unit: 'لیوان', grams: 240, kcal: 0, protein: 0 };
    const foods = [RICE, STEW, DOOGH, SALAD, tea];
    for (const k of [0, 200, 350, 500, 650, 800]) {
      const r = fitUsual(foods, k, { 1: 2 }, { usual });
      r.items.forEach((it, i) => ok(it.locked || it.qty <= it.usual + 1e-9, `${k}: ${foods[i].name} ${it.usual} → ${it.qty}`));
      eq([r.items[1].qty, r.items[2].qty, r.items[3].qty, r.items[4].qty], [2, 1, 1, 1], `${k}`);
    }
  });

  test('the sweet goes first (the user\'s report of 2026-12-01), the bread before the cheese', () => {
    const mine = own([[BREAD.id, 2], [ARDE.id, 2], [SHIRE.id, 2]]);   // 220 + 180 + 116: 516
    for (const k of [300, 340, 380, 420, 460, 500]) {
      const r = fitUsual([BREAD, ARDE, SHIRE], k, {}, { usual: mine });
      ok(r.items[2].cut, `${k}: شیره ${r.items[2].qty}`);
      ok(r.items[1].qty >= r.items[2].qty, `${k}: ارده ${r.items[1].qty}, شیره ${r.items[2].qty}`);
    }
    // with the app's own helpings too, in spoons and in grams
    for (const k of [200, 250, 300, 350, 400, 450, 550]) {
      const r = fitUsual([BREAD, ARDE, SHIRE], k);
      ok(r.items[1].qty >= r.items[2].qty && r.items[1].qty * ARDE.grams >= r.items[2].qty * SHIRE.grams, `${k}: ارده ${r.items[1].qty}, شیره ${r.items[2].qty}`);
    }
    // honey is a spread by its numbers, a sweet by its name
    const honey = seed('عسل');
    for (const k of [250, 300, 350]) {
      const r = fitUsual([BREAD, ARDE, honey], k, {}, { usual: own([[BREAD.id, 2], [ARDE.id, 2], [honey.id, 1]]) });   // 220 + 180 + 65
      ok(r.items[2].qty === 0.5 || !r.items.some(it => it.cut), `${k}: عسل ${r.items[2].qty}, ارده ${r.items[1].qty}, نان ${r.items[0].qty}`);
    }
    eq([isSweet(honey), isSweet(SHIRE), isSweet(ARDE), isSweet(CHEESE), isSweet(seed('مربا')), isSweet(seed('خرما'))], [true, true, false, false, true, false]);
    eq(isSweet({ name: 'پنیر خامه‌ای', category: 'dairy', unit: 'قاشق غذاخوری', grams: 15, kcal: 50, protein: 1 }, ['sugary']), true, 'by its tag');
    const b = fitUsual([BREAD, CHEESE], 250, {}, { usual: own([[BREAD.id, 2], [CHEESE.id, 1.5]]) });   // 220 + 120: 340
    ok(b.items[0].cut && !b.items[1].cut, `bread ${b.items[0].qty}, cheese ${b.items[1].qty}`);
  });

  test('kidney: a usual plate inside its calories but past the protein limit is cut to the limit', () => {
    const kebab = seed('جوجه‌کباب');
    const r = fitUsual([RICE, kebab, SALAD], 900, {}, { proteinMax: 30, usual: own([[RICE.id, 2], [kebab.id, 1.5]]) });   // 52.5 g
    ok(r.protein <= 30.5, `protein ${r.protein}`);
    ok(r.items[1].cut, 'the kebab');
  });

  test('diabetes: past the carbohydrate limit is cut too', () => {
    const r = fitUsual(dinner, 900, {}, { carbMax: 60, carbsOf, usual });
    ok(r.carbs <= 60 + 6, `carbs ${r.carbs}`);
    ok(r.items[0].cut, 'the rice');
  });

  test('a plate that cannot fit even at its least: says by how much and what to go without', () => {
    const r = fitUsual(dinner, 180, {}, { usual });   // the least is 250
    eq(r.over, 70);
    ok(r.drop != null, 'one food to go without');
    eq(fitUsual(dinner, 0, {}, { usual }).drop, null, 'nothing when going without one still does not fit');
  });

  test('amounts on their steps and inside their limits, the same answer every time, quick', () => {
    const starters = SEED_FOODS.filter(f => f.kcal > 0).map(f => ({ ...f, id: f.name }));
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 300; i++) {
      const foods = [];
      while (foods.length < 2 + Math.floor(rnd() * 4)) { const f = starters[Math.floor(rnd() * starters.length)]; if (!foods.includes(f)) foods.push(f); }
      const k = 150 + Math.floor(rnd() * 800);
      const a = fitUsual(foods, k), b = fitUsual(foods, k);
      eq(a.items.map(it => it.qty), b.items.map(it => it.qty));
      a.items.forEach((it, j) => ok(it.role === 'drink' || it.free || Math.abs(it.qty / it.step - Math.round(it.qty / it.step)) < 1e-9, `${foods[j].name} ${it.qty}`));
      ok(a.nodes < 50000, `nodes ${a.nodes}`);
    }
  });
});
