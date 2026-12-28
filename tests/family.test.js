import { suite, test, eq } from './harness.js';
import { ownRow, view, word, order, sinceDay } from '../js/domain/family.js';
import { fa } from '../js/lib/fa.js';

const day = '2026-12-28'; // a Monday
const row = o => ({ user_id: 'x', name: 'x', me: false, state: null, food: [], move: [], seen: [], last: null, ...o });

suite('family status', () => {
  test('four weeks, from a Saturday to today', () => {
    eq(sinceDay(day), '2026-12-05');
    const v = view(row({ food: ['2026-12-27', day], move: ['2026-12-20'], seen: ['2026-12-26'], last: day }), day);
    eq(v.cells.length, 24);
    eq(v.count, 4); eq(v.moves, 1); eq(v.run, 3); eq(v.gap, 0);
    eq(v.week.map(d => Number(d.on)), [0, 0, 0, 0, 1, 1, 1]);
    eq([v.today.food, v.today.move], [true, false]);
  });
  test('a run up to yesterday still stands today', () => {
    eq(view(row({ food: ['2026-12-26', '2026-12-27'], last: '2026-12-27' }), day).run, 2);
    eq(view(row({ food: ['2026-12-25'], last: '2026-12-25' }), day).run, 0);
  });
  test('the word for each state', () => {
    const w = o => word(view(row(o), day), fa);
    eq(w({ food: [day], last: day, state: 'pause' }), 'امروز فعال');
    eq(w({ last: '2026-12-20', state: 'pause' }), 'در استراحت');
    eq(w({}), 'هنوز شروع نکرده');
    eq(w({ last: '2026-12-27' }), 'دیروز');
    eq(w({ last: '2026-12-25' }), '۳ روز پیش');
    eq(w({ last: '2026-12-20', state: 'weekly' }), 'هفتگی');
    eq(w({ last: '2026-12-10' }), '۲ هفته پیش');
    eq(w({ last: '2026-10-20' }), '۲ ماه پیش');
  });
  test("the member's own row carries days only, none of them after today", () => {
    const r = ownRow({
      entries: [{ day, kcal: 500, name: 'نان' }, { day, kcal: 1 }, { day: '2026-11-01' }], activity: [{ day: '2026-12-26', minutes: 30 }, { day: '2026-12-25', minutes: 0 }],
      weights: [{ day: '2026-12-24', kg: 80 }, { day: '2026-12-30', kg: 80 }], waists: [],
    }, { pauses: [{ from: day, to: day }] }, day);
    eq(r, { me: true, state: 'pause', food: [day], move: ['2026-12-26'], seen: ['2026-12-24'], last: day });
  });
  test('this member first, the others by name, whatever they did', () => {
    eq(order([row({ name: 'ب', last: day }), row({ name: 'الف' }), row({ name: 'ی', me: true })]).map(r => r.name), ['ی', 'الف', 'ب']);
  });
});
