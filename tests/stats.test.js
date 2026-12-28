import { suite, test, eq, near } from './harness.js';
import { totals, vegServings, daysLoggedInWeek, rollingAvg, weekAvg, rate4w, projectWeight, waistSeries, waistToHeight, measureDue, frequentFoods, lastAmountFor, activityWeek, streak, trendLine, logMarks, fullDay, LOGDAY_KEY, lastWeek } from '../js/domain/stats.js';
import { weekStart, addDays, diffDays } from '../js/lib/dates.js';

const w = (day, kg) => ({ day, kg });

suite('stats', () => {
  test('streak counts days in a row with something logged, up to the given day', () => {
    const e = ['2026-10-28', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-01'].map(day => ({ day }));
    eq(streak(e, '2026-11-01'), 3);
    eq(streak(e, '2026-10-28'), 1);
    eq(streak(e, '2026-11-02'), 0);
    eq(streak([], '2026-11-01'), 0);
  });

  test('the last seven days: today and days not logged in full stay out; over, good and the average', () => {
    const at = (day, meal, kcal) => ({ day, meal, kcal, protein: 0, qty: 1 });
    const two = (day, kcal) => [at(day, 'breakfast', kcal / 2), at(day, 'dinner', kcal / 2)];
    const t = () => ({ kcal: 2000, floor: 1500 });
    const e = [...two('2026-12-20', 5000), ...two('2026-12-21', 1900), ...two('2026-12-22', 2400), at('2026-12-23', 'lunch', 600), ...two('2026-12-25', 1000), ...two('2026-12-26', 2020), ...two('2026-12-28', 300)];
    const r = lastWeek(e, new Map(), t, '2026-12-28');
    eq(r.days.map(d => d.day), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    eq(r.days.map(d => d.full), [true, true, false, false, true, true, false]);
    eq(r.days.map(d => d.over), [false, true, false, false, false, false, false], '20 over is on target');
    eq([r.full, r.good, r.kcal, r.diff], [4, 2, 1850, -150], 'a day under the floor is not a good one');
    // what they said about a day wins over the guess
    eq(lastWeek(e, new Map([['2026-12-23', true]]), t, '2026-12-28').full, 5);
    eq(lastWeek(e, new Map([['2026-12-21', false], ['2026-12-22', false]]), t, '2026-12-28'), null, 'two full days are too few');
    eq(lastWeek([], new Map([['2026-12-23', true], ['2026-12-24', true], ['2026-12-25', true]]), t, '2026-12-28'), null, 'an empty day marked full is not 0 calories');
  });

  test('weeks start on Saturday', () => {
    eq(weekStart('2026-10-10'), '2026-10-10'); // a Saturday
    eq(weekStart('2026-10-16'), '2026-10-10'); // the Friday after
    eq(weekStart('2026-10-09'), '2026-10-03');
    eq(diffDays(addDays('2026-03-20', 3), '2026-03-20'), 3); // across the Iranian new year / DST change elsewhere
  });

  test('totals; vegetables count by serving, weighed ones by 80 g', () => {
    const list = [
      { kcal: 300, protein: 20, is_veg: false, qty: 1, unit: 'پرس' },
      { kcal: 40, protein: 1, is_veg: true, qty: 2, unit: 'کاسه' },
      { kcal: 30, protein: 1, is_veg: true, qty: 120, unit: 'گرم' },
    ];
    eq(totals(list), { kcal: 370, protein: 22, veg: 3.5 });
    eq(vegServings({ qty: 40, unit: 'گرم' }), 0.5);
  });

  test('days logged in a week', () => {
    const e = [{ day: '2026-10-10' }, { day: '2026-10-10' }, { day: '2026-10-16' }, { day: '2026-10-17' }];
    eq(daysLoggedInWeek(e, '2026-10-10'), 2);
  });

  test('7-day rolling average and week average', () => {
    const s = [w('2026-01-01', 100), w('2026-01-05', 99), w('2026-01-07', 98)];
    eq(rollingAvg(s, '2026-01-07'), 99);
    eq(rollingAvg(s, '2026-01-08'), 98.5);  // the 1st has dropped out
    eq(rollingAvg(s, '2026-02-01'), null);
    eq(weekAvg([w('2026-10-10', 90), w('2026-10-12', 89)], '2026-10-10'), { avg: 89.5, n: 2 });
    eq(weekAvg([], '2026-10-10'), null);
  });

  test('4-week rate by least squares, in kg per week', () => {
    const s = [0, 7, 14, 21].map(i => w(addDays('2026-01-01', i), 100 - i / 7 * 0.5));
    near(rate4w(s, '2026-01-22'), -0.5, 1e-9);
    eq(rate4w([w('2026-01-01', 100), w('2026-01-04', 99)], '2026-01-10'), null); // under a week apart
    const p = projectWeight(s, '2026-01-22', '2026-02-05');
    near(p.kg, p.base - 1, 1e-9);
  });

  test('the chart line has one point per weigh-in, so weekly weighing draws no stairs', () => {
    const s = [{ day: '2026-01-01', kg: 90 }, { day: '2026-01-08', kg: 89 }, { day: '2026-01-15', kg: 88 }];
    eq(trendLine(s, '2026-01-01', '2026-01-20'), [{ day: '2026-01-01', kg: 90 }, { day: '2026-01-08', kg: 89 }, { day: '2026-01-15', kg: 88 }]);
    // weighing more often than the span: each point is the trailing mean
    const d = [{ day: '2026-01-01', kg: 90 }, { day: '2026-01-02', kg: 88 }];
    eq(trendLine(d, '2026-01-01', '2026-01-02')[1].kg, 89);
    eq(trendLine(s, '2026-01-08', '2026-01-08').length, 1);
  });

  test('a full day: what they said, else two meals or more', () => {
    const notes = [{ key: LOGDAY_KEY('2026-10-11'), kind: 'logday', data: { full: false } }, { key: LOGDAY_KEY('2026-10-12'), kind: 'logday', data: { full: true } }, { key: 'logday:2026-10-13', kind: 'tip' }];
    const marks = logMarks(notes);
    eq([...marks], [['2026-10-11', false], ['2026-10-12', true]]);
    eq([fullDay('2026-10-11', 3, marks), fullDay('2026-10-12', 1, marks), fullDay('2026-10-13', 1, marks), fullDay('2026-10-13', 2, marks)], [false, true, false, true]);
  });

  test('waist: the questionnaire value is the first point unless that day was measured', () => {
    const p = { waistCm: 104, startDate: '2026-01-01' };
    eq(waistSeries([{ day: '2026-02-01', cm: '100.5' }], p), [{ day: '2026-01-01', cm: 104 }, { day: '2026-02-01', cm: 100.5 }]);
    eq(waistSeries([{ day: '2026-01-01', cm: 103 }], p), [{ day: '2026-01-01', cm: 103 }]);
    eq(waistSeries([], {}), []);
    near(waistToHeight(90, 180), 0.5);
    eq(waistToHeight(0, 180), null);
  });

  test('the check-in asks for weight on its interval and for the waist every two weeks', () => {
    const p = { startDate: '2026-10-01', waistCm: 100 };
    const pick = d => [d.weigh, d.waist, d.weighIn, d.waistIn];
    eq(pick(measureDue([], [], {}, '2026-10-10')), [true, true, 0, 0]);
    // the questionnaire's waist counts as the first measurement
    eq(pick(measureDue([w('2026-10-01', 90)], [], p, '2026-10-05')), [false, false, 3, 10]);
    eq(pick(measureDue([w('2026-10-01', 90)], [], p, '2026-10-08')), [true, false, 0, 7]);
    eq(pick(measureDue([w('2026-10-08', 89)], [], p, '2026-10-15')), [true, true, 0, 0]);
    eq(pick(measureDue([w('2026-10-15', 89)], [{ day: '2026-10-15', cm: 98 }], p, '2026-10-15')), [false, false, 7, 14]);
    // weighing every day: yesterday's weigh-in is already due again
    eq(pick(measureDue([w('2026-10-14', 89)], [], p, '2026-10-15', 1)).slice(0, 1), [true]);
    eq(pick(measureDue([w('2026-10-15', 89)], [], p, '2026-10-15', 1))[0], false);
  });

  test('frequent foods are per meal and remember the last amount', () => {
    const foods = [{ id: 'a', name: 'نان', unit: 'کف‌دست' }, { id: 'b', name: 'برنج', unit: 'کفگیر' }];
    const e = (day, meal, food_id, qty, unit, at) => ({ day, meal, food_id, qty, unit, created_at: at });
    const entries = [
      e('2026-10-01', 'breakfast', 'a', 1, 'کف‌دست', '1'), e('2026-10-02', 'breakfast', 'a', 2, 'کف‌دست', '2'),
      e('2026-10-02', 'lunch', 'b', 150, 'گرم', '3'), e('2026-10-02', 'lunch', 'gone', 1, 'x', '4'),
    ];
    const f = frequentFoods(entries, foods, '2026-10-03', 'breakfast');
    eq(f.map(x => [x.food.id, x.n, x.last]), [['a', 2, { qty: 2, grams: false }]]);
    eq(lastAmountFor(entries, foods[1], 'dinner'), { qty: 150, grams: true });
    eq(lastAmountFor(entries, { id: 'zzz', unit: 'عدد' }, 'dinner'), { qty: 1, grams: false });
  });
});


suite('activity', () => {
  test('a week of activity minutes', () => {
    eq(activityWeek([{ day: '2026-10-17', minutes: 30 }, { day: '2026-10-23', minutes: 45 }, { day: '2026-10-24', minutes: 60 }], '2026-10-17'), 75);
  });
});
