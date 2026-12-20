import { suite, test, eq, ok, near } from './harness.js';
import { eatingPattern, sharesFrom, PATTERN } from '../js/domain/pattern.js';
import { SLOTS } from '../js/domain/plan.js';
import { addDays } from '../js/lib/dates.js';

const DAY = '2026-03-01';
const entry = (day, meal, kcal, name = meal) => ({ id: `${day}-${meal}-${name}`, day, meal, kcal, name, unit: 'واحد', qty: 1, food_id: null });
// n full days ending yesterday, the same meals each day
const log = (n, meals) => Array.from({ length: n }, (_, i) => Object.entries(meals).map(([m, k]) => entry(addDays(DAY, -1 - i), m, k))).flat();
const sumOf = s => Object.values(s).reduce((a, b) => a + b, 0);

const food = (id, unit, kcal) => ({ id, name: id, unit, kcal, protein: 5, grams: 100, is_veg: false, created_at: '2026-01-01T00:00:00Z' });
const FOODS = [food('rice', 'کفگیر', 100), food('stew', 'کفگیر', 150), food('apple', 'عدد', 80), food('egg', 'عدد', 75), food('bread', 'کف‌دست', 80), food('milk', 'لیوان', 100)];
const opts = (...qs) => ({ pick: 1, options: qs.map(q => ({ title: q[0], items: [{ food_id: q[0], qty: q[1] }] })) });

suite('pattern', () => {
  test('too few full days: not ready, and says how many are missing', () => {
    const m = eatingPattern(log(10, { lunch: 800, dinner: 600 }), [], DAY);
    eq([m.ready, m.days, m.need], [false, 10, PATTERN.MIN_DAYS - 10]);
  });

  test('days with one meal logged do not count', () => {
    const m = eatingPattern(log(30, { lunch: 800 }), [], DAY);
    eq([m.ready, m.days], [false, 0]);
  });

  test('shares follow their habit and add up to the whole day', () => {
    // the real shape that started this: a big lunch, hardly any snacks
    const m = eatingPattern(log(20, { breakfast: 520, lunch: 800, dinner: 540, snack: 140 }), [], DAY);
    ok(m.ready);
    eq(m.eaten, { breakfast: 26, lunch: 40, dinner: 27, snack: 7 });
    near(sumOf(m.shares), 1, 1e-9);
    ok(m.shares.lunch > SLOTS.lunch.share, `lunch ${m.shares.lunch}`);
    eq([m.shares.snack1, m.shares.snack2], [PATTERN.SNACK[0], PATTERN.SNACK[0]]); // held at the lowest a snack can be
  });

  test('no share runs past its limits, even for a very lopsided day', () => {
    const s = sharesFrom({ breakfast: 50, lunch: 1900, dinner: 50 });
    ok(s.lunch <= PATTERN.MAIN[1] + 0.011, `lunch ${s.lunch}`);
    ok(s.breakfast >= PATTERN.MAIN[0] - 0.001 && s.dinner >= PATTERN.MAIN[0] - 0.001);
    ok(s.snack1 >= PATTERN.SNACK[0] - 0.001);
    near(sumOf(s), 1, 1e-9);
  });

  test('a day marked «ثبت ناقص» does not count', () => {
    const notes = Array.from({ length: 5 }, (_, i) => ({ key: `logday:${addDays(DAY, -1 - i)}`, kind: 'logday', data: { full: false } }));
    eq(eatingPattern(log(20, { lunch: 800, dinner: 600 }), notes, DAY).days, 15);
  });

  test('a day of one meal they marked «ثبت کامل» counts', () => {
    const notes = Array.from({ length: 4 }, (_, i) => ({ key: `logday:${addDays(DAY, -1 - i)}`, kind: 'logday', data: { full: true } }));
    eq(eatingPattern(log(10, { lunch: 800 }), notes, DAY).days, 4);
  });

  test('usual foods per meal, most logged first, with the usual amount; one-offs are left out', () => {
    const e = (i, meal, name, qty) => ({ ...entry(addDays(DAY, -1 - i), meal, 300, name), qty });
    const entries = [...log(20, { lunch: 800, dinner: 600 })];
    [1, 2, 3].forEach(i => entries.push(e(i, 'lunch', 'برنج', 2)));
    entries.push(e(4, 'lunch', 'برنج', 4), e(5, 'lunch', 'سوپ', 1));
    const m = eatingPattern(entries, [], DAY);
    const rice = m.usual.lunch.find(u => u.name === 'برنج');
    eq([rice.n, rice.qty], [4, 2]);
    ok(!m.usual.lunch.some(u => u.name === 'سوپ'));
    eq(m.usual.lunch[0].name, 'lunch'); // logged 20 times
  });

});
