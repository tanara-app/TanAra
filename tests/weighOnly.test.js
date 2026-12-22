import { suite, test, eq, ok } from './harness.js';
import { canWeighOnly, weighOnlyOn, weighOnlyChosen, startWeighOnly, endWeighOnly, logFoodAWhile, schedOf, weighDue, nextWeigh, weekChange, rising, dowOf } from '../js/domain/weighOnly.js';
import { addDays } from '../js/lib/dates.js';

const D = '2026-12-22'; // a Tuesday (2)
const P = { onboarded: true, age: 34, sex: 'male', heightCm: 178, edHistory: 'no' };
const on = (dow, p = P) => startWeighOnly(p, D, dow);
const w = (...list) => list.map(([ago, kg]) => ({ day: addDays(D, -ago), kg }));

suite('weighOnly', () => {
  test('whom it is for', () => {
    ok(canWeighOnly(P, D));
    for (const x of [{ edHistory: 'yes' }, { edHistory: 'unsure' }, { pregnancy: 'pregnant' }, { age: 15 }, { onboarded: false }]) ok(!canWeighOnly({ ...P, ...x }, D), JSON.stringify(x));
    ok(!weighOnlyOn({ ...on(2), edHistory: 'unsure' }, D), 'an answer that changes later turns it off');
  });

  test('on, a few days of food, off', () => {
    const p = on(6, { ...P, reminders: { log: { on: true }, weigh: { on: false, at: '07:00' } } });
    eq(p.weighOnly, { from: D, dow: 6 });
    eq(p.reminders.weigh, { at: '07:00', every: 7, on: true });
    eq(on(6).reminders, undefined);
    const f = logFoodAWhile(p, D);
    ok(weighOnlyChosen(f) && !weighOnlyOn(f, D) && !weighOnlyOn(f, addDays(D, 2)) && weighOnlyOn(f, addDays(D, 3)), 'three days, today included');
    eq(endWeighOnly(p).weighOnly, undefined);
  });

  test('due on the chosen day, and until they weigh', () => {
    eq(dowOf(D), 2);
    eq(schedOf(2, D), D);
    eq(schedOf(3, D), addDays(D, -6));
    ok(weighDue(on(2), [], D));
    ok(weighDue(on(2), w([7, 80]), D));
    ok(!weighDue(on(2), w([7, 80], [0, 80]), D));
    ok(!weighDue(on(2), w([2, 80]), D), 'two days early counts');
    ok(weighDue(on(2), w([3, 80]), D));
    ok(!weighDue(on(3), w([6, 80]), D), 'weighed on the last chosen day');
    ok(weighDue(on(1), w([8, 80]), D), 'missed yesterday');
    ok(!weighDue(P, [], D));
  });

  test('the next day to weigh', () => {
    eq(nextWeigh(on(2), w([0, 80]), D), addDays(D, 7));
    eq(nextWeigh(on(3), w([6, 80]), D), addDays(D, 1));
    eq(nextWeigh(on(3), w([0, 80]), D), addDays(D, 8), 'a day early: the week after');
  });

  test('the change of a week', () => {
    eq(weekChange([], D), null);
    eq(weekChange(w([0, 80]), D).diff, null);
    eq(weekChange(w([7, 81], [2, 79], [0, 80]), D).diff, -1, 'not against two days ago');
  });

  test('two rising weeks', () => {
    eq(rising(w([14, 80], [7, 80.4], [0, 80.8]), D), D);
    eq(rising(w([14, 80], [7, 80.1], [0, 80.3]), D), null, 'too little');
    eq(rising(w([14, 80], [7, 81], [0, 80.9]), D), null);
    eq(rising(w([7, 80], [0, 82]), D), null, 'one week');
    eq(rising(w([40, 80], [7, 81], [0, 82]), D), null, 'a long gap is not a week');
  });
});
