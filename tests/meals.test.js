import { suite, test, eq, ok } from './harness.js';
import { baseMeal, mealLabel, meal5, MEALS5, mealToLog, mealNow, mealHoursOf, mealHoursOk, misplaced } from '../js/domain/meals.js';
import { mealStanding, shareWith, MEAL_SHARES5, mealShares5From } from '../js/domain/portion.js';
import { frequentFoods } from '../js/domain/stats.js';
import { dayFromMidnight } from '../js/domain/plan.js';
import { dayAt, setFastingDay } from '../js/lib/dates.js';

// a local time on a day, as an ISO string (meal5 reads the hour in local time)
const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:30:00`).toISOString();

suite('meals', () => {
  test('five meals in eating order, each snack with its own name', () => {
    eq(Object.keys(MEALS5), ['breakfast', 'snack1', 'lunch', 'snack2', 'dinner']);
    eq([mealLabel('snack1'), mealLabel('snack2'), mealLabel('snack')], ['میان‌وعده‌ی صبح', 'میان‌وعده‌ی عصر', 'میان‌وعده']);
    eq(['snack1', 'snack2', 'snack', 'lunch'].map(baseMeal), ['snack', 'snack', 'snack', 'lunch']);
  });

  test('a plain snack goes by the hour it was logged; a named one stays', () => {
    const day = '2026-11-10';
    eq(meal5({ day, meal: 'snack', created_at: at(day, 10) }), 'snack1');
    eq(meal5({ day, meal: 'snack', created_at: at(day, 17) }), 'snack2');
    eq(meal5({ day, meal: 'snack1', created_at: at(day, 21) }), 'snack1', 'the morning snack logged at night');
    eq(meal5({ day, meal: 'snack2', created_at: at(day, 9) }), 'snack2');
    eq(meal5({ day, meal: 'lunch', created_at: at(day, 17) }), 'lunch');
  });

  test('the snack for now splits at three in the afternoon', () => {
    eq([5, 11, 17, 20, 1].map(h => mealToLog(null, h * 60)), ['breakfast', 'lunch', 'snack2', 'dinner', 'dinner']);
  });

  test('after midnight it is still the night before: the day starts at 5 am', () => {
    const t = (d, h, m = 0) => new Date(2026, 10, d, h, m);
    eq(dayAt(t(19, 0, 30)), '2026-11-18');
    eq(dayAt(t(19, 4, 59)), '2026-11-18');
    eq(dayAt(t(19, 5, 0)), '2026-11-19');
    eq(dayAt(t(19, 23, 59)), '2026-11-19');
    eq(dayAt(t(1, 2)), '2026-10-31', 'across a month');
    // a snack logged then is the evening one, now and when it is placed later
    eq(mealToLog(null, 3 * 60), 'snack2');
    eq(meal5({ day: '2026-11-09', meal: 'snack', created_at: at('2026-11-10', 3) }), 'snack2');
  });

  test('the member\'s own meal hours (2026-12-26)', () => {
    const H = { breakfast: '09:00', lunch: '14:30', dinner: '19:30' };
    const at = (h, m, hours = H) => mealNow('2026-12-26', '2026-12-26', h * 60 + m, hours);
    eq([at(5, 0), at(11, 44), at(11, 45), at(13, 29), at(13, 30), at(16, 59), at(17, 0), at(18, 29), at(18, 30), at(23, 0), at(2, 0)],
      ['breakfast', 'breakfast', 'snack1', 'snack1', 'lunch', 'lunch', 'snack2', 'snack2', 'dinner', 'dinner', 'dinner']);
    eq(mealToLog(H, 18 * 60 + 30), 'dinner');
    eq(mealNow('2026-12-25', '2026-12-26', 600, H), 'dinner', 'a day before is over');
    // a day turned round: breakfast in the afternoon, dinner after midnight
    const late = { breakfast: '14:00', lunch: '20:00', dinner: '01:30' };
    ok(mealHoursOk(late));
    eq([at(12, 0, late), at(19, 0, late), at(23, 0, late), at(0, 30, late)], ['breakfast', 'lunch', 'snack2', 'dinner']);
    // meals close together leave the snack no turn
    eq(at(18, 0, { ...H, dinner: '15:30' }), 'dinner');
    // out of order, half set or not a time: the app's hours stand
    eq(misplaced({ ...H, lunch: '20:00' }), ['lunch', 'dinner']);
    eq(misplaced({ ...H, breakfast: '15:00' }), ['breakfast', 'lunch']);
    for (const bad of [{ ...H, lunch: '20:00' }, { ...H, dinner: undefined }, { ...H, lunch: '25:00' }, { ...H, dinner: '14:30' }, null]) eq(mealHoursOf({ mealHours: bad }), null);
    eq(mealHoursOf({ mealHours: H }), H);
  });

  test('on a fasting day the day starts at midnight, so سحری stays with its own day', () => {
    // 2027-02-10 is in Ramadan (Umm al-Qura), 2026-11-19 is not
    const notes = [];
    const night = new Date(2027, 1, 10, 4, 0);
    setFastingDay(day => dayFromMidnight(notes, day));
    try {
      eq(dayAt(night), '2027-02-10', 'not said yet: counted as fasting');
      notes.push({ key: 'pick:2027-02-09', data: { fast: true } });
      eq(dayAt(night), '2027-02-10', 'fasting, said the day before');
      notes.push({ key: 'pick:2027-02-10', data: { fast: false } });
      eq(dayAt(night), '2027-02-09', 'not fasting: the night belongs to the day before');
      eq(dayAt(new Date(2026, 10, 19, 4, 0)), '2026-11-18', 'outside Ramadan');
    } finally { setFastingDay(() => false); }
  });

  test('each snack has its own share of the day', () => {
    const day = '2026-11-14';
    const es = [{ day, meal: 'snack1', kcal: 150 }];
    eq(mealStanding(es, day, 'snack1', 2000, MEAL_SHARES5), { eaten: 150, share: 200, over: false });
    eq(mealStanding(es, day, 'snack2', 2000, MEAL_SHARES5).eaten, 0);
    eq(shareWith({ eaten: 1960, share: 1200, over: true }, 0), 1200, 'adding to a meal past its share: the share of its card');
    eq(shareWith({ eaten: 300, share: 600, over: false }, 350), 650, 'else what it has had and the room left');
    eq(mealShares5From({ breakfast: 0.3, snack1: 0.08, lunch: 0.3, snack2: 0.07, dinner: 0.25 }), { breakfast: 0.3, snack1: 0.08, lunch: 0.3, snack2: 0.07, dinner: 0.25 });
  });

  test('views with four meals count both snacks as the snack', () => {
    const food = { id: 'f1', name: 'سیب', unit: 'عدد' };
    const es = [{ day: '2026-11-14', meal: 'snack2', food_id: 'f1', name: 'سیب', unit: 'عدد', qty: 1, created_at: '1' }];
    eq(frequentFoods(es, [food], '2026-11-14', 'snack').map(x => x.food.id), ['f1']);
    eq(frequentFoods(es, [food], '2026-11-14', 'snack1').map(x => x.food.id), ['f1']);
  });

});
