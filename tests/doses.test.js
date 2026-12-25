// «دارو و مکمل» (js/domain/doses.js): when each dose is due, when it rings, and what a mark changes.
import { suite, test, eq, ok } from './harness.js';
import { putDose, dayDoses, todayDoses, overdue, ringing, doseMarks, doseKey, later, stamp, daysText, ringNote, doseReport, firstDay, doseList, KEY_RE, RING_FOR, DOSES_MAX } from '../js/domain/doses.js';

// 2026-12-25 is a Friday
const FRI = '2026-12-25', at = (hhmm, day = FRI) => ({ day, min: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) });
const OLD = at('00:00', '2026-12-01');
const one = (over = {}) => putDose([], { id: 'a', name: 'کراتین', amount: '۵ گرم', times: ['08:00'], ...over }, OLD);
const marks = o => doseMarks(Object.entries(o).map(([key, data]) => ({ kind: 'dose', key, data })));
const K = doseKey(FRI, 'a', '08:00');

suite('doses', () => {
  test('only on its weekdays, in order of time, and not when off', () => {
    const list = one({ days: [5, 6], times: ['20:00', '08:00', '08:00'] });
    eq(dayDoses(list, marks({}), FRI).map(o => o.at), ['08:00', '20:00']);
    eq(dayDoses(list, marks({}), '2026-12-24').length, 0);
    eq(dayDoses(putDose(list, { id: 'a', on: false }, OLD), marks({}), FRI).length, 0);
  });

  test('a time already past when it was set is not missed; an old time keeps its start', () => {
    let list = putDose([], { id: 'a', name: 'قرص', times: ['08:00', '21:00'] }, at('15:00'));
    eq(dayDoses(list, marks({}), FRI).map(o => o.at), ['21:00']);
    list = putDose(one(), { id: 'a', times: ['08:00', '14:00'] }, at('15:00'));
    eq(overdue(list, marks({}), at('15:00')).map(o => o.at), ['08:00']);
    list = putDose(putDose(one(), { id: 'a', on: false }, at('07:00')), { id: 'a', on: true }, at('15:00'));
    eq(dayDoses(list, marks({}), FRI).length, 0, 'turned on again: from now');
  });

  test('rings at its minute, again at each slot, then stops', () => {
    const r = t => ringing(one(), marks({}), at(t)).map(o => o.slot);
    eq([r('07:59'), r('08:00'), r('08:04'), r('08:05'), r('08:12'), r('08:34'), r('08:35')], [[], [0], [0], [5], [10], [30], []]);
    const ring = t => ringing(one(), marks({}), at(t))[0].ring;
    ok(ring('08:00') === ring('08:03') && ring('08:00') !== ring('08:05'), 'each ring has one mark');
    eq(RING_FOR, 35);
  });

  test('taken or skipped is quiet; a snooze rings when it ends', () => {
    for (const state of ['took', 'skip']) {
      eq(ringing(one(), marks({ [K]: { state } }), at('08:05')).length, 0);
      eq(overdue(one(), marks({ [K]: { state } }), at('09:00')).length, 0);
    }
    const m = marks({ [K]: { state: 'snooze', until: stamp(later(at('08:02'), 10)) } });
    eq([ringing(one(), m, at('08:05')).length, ringing(one(), m, at('08:12')).map(o => o.slot)], [0, [0]]);
    eq(overdue(one(), m, at('08:05')).length, 1, 'still to be taken');
  });

  test('over midnight', () => {
    const list = one({ times: ['23:50'] }), SAT = '2026-12-26';
    eq(ringing(list, marks({}), at('00:10', SAT)).map(o => [o.day, o.slot]), [[FRI, 20]]);
    eq(todayDoses(list, marks({}), at('00:10', SAT)).map(o => o.day), [FRI, SAT]);
    eq(todayDoses(list, marks({}), at('09:00', SAT)).map(o => o.day), [SAT]);
    eq(stamp(later(at('23:55'), 10)), '2026-12-26 00:05');
  });

  test('the report: taken, missed, left out, still open', () => {
    const list = one({ times: ['08:00', '20:00'] }), days = ['2026-12-23', '2026-12-24', FRI, '2026-12-26'];
    const m = marks({ [doseKey('2026-12-23', 'a', '08:00')]: { state: 'took' }, [doseKey('2026-12-23', 'a', '20:00')]: { state: 'took' },
      [doseKey('2026-12-24', 'a', '08:00')]: { state: 'skip' }, [K]: { state: 'took' } });
    const r = doseReport(list, m, days, at('21:00'));
    eq([...r.days].map(([, l]) => l.map(o => o.is)), [['took', 'took'], ['missed', 'missed'], ['took', 'open']]);
    eq([r.took, r.missed], [3, 2]);
    eq(firstDay(list), '2026-12-01');
  });

  test('the report keeps a past day as it was when the plan changes', () => {
    const TUE = '2026-12-22', is = (l, day, m = {}) => (doseReport(l, marks(m), [day], at('23:00')).days.get(day) || []).map(o => `${o.at} ${o.is}`);
    // another time: the old one was due until yesterday, and today's wrong 08:00 is not a missed one
    const moved = putDose(one(), { id: 'a', times: ['20:00'] }, at('15:00'));
    eq([is(moved, TUE), is(moved, FRI)], [['08:00 missed'], ['20:00 open']]);
    eq(is(moved, FRI, { [K]: { state: 'took' } }), ['08:00 took', '20:00 open'], 'one taken before the change stays');
    // other weekdays, and off then on again
    const fewer = putDose(one(), { id: 'a', days: [5] }, at('15:00'));
    eq([is(fewer, TUE), is(fewer, FRI)], [['08:00 missed'], ['08:00 open']]);
    eq(dayDoses(fewer, marks({}), '2026-12-29').length, 0);
    const off = putDose(one(), { id: 'a', on: false }, at('07:00', '2026-12-20'));
    eq([is(off, '2026-12-19'), is(off, TUE)], [['08:00 missed'], []]);
    eq(ringing(off, marks({}), at('08:00')).length, 0);
    const back = putDose(off, { id: 'a', on: true }, at('07:00', '2026-12-24'));
    eq([is(back, '2026-12-19'), is(back, TUE), is(back, '2026-12-24')], [['08:00 missed'], [], ['08:00 missed']]);
    eq(putDose(one(), { id: 'a', name: 'نو' }, at('15:00'))[0].past, undefined, 'a new name changes nothing due');
  });

  test('stored data that is broken is left out, good data is untouched', () => {
    const good = one({ times: ['08:00', '20:00'] }), moved = putDose(good, { id: 'a', times: ['09:00'] }, at('15:00'));
    eq(doseList({ doses: { list: moved } }), moved);
    const x = '"><img src=x onerror=alert(1)>';
    const bad = [null, 7, { id: x, name: 'a' }, { id: 'n' }, { id: 'b', name: 'ب', days: 'x', times: { a: 1 }, on: true, past: 3 },
      { id: 'c', name: 'ج', amount: { a: 1 }, days: [1, 9, '2'], times: [{ at: x }, null, { at: '08:00', from: x }], on: true, past: [{ at: '08:00', days: [1], from: 5, to: x }] }];
    const l = doseList({ doses: { list: bad } });
    eq(l, [{ id: 'b', name: 'ب', amount: '', days: [], times: [], on: true }, { id: 'c', name: 'ج', amount: '', days: [1], times: [{ at: '08:00' }], on: true }]);
    ringing(l, marks({}), at('08:00'));
    eq(doseList({ doses: { list: Array(50).fill(good[0]) } }).length, 20);
  });

  test('input that cannot be kept is refused', () => {
    const code = f => { try { f(); return null; } catch (e) { return e.code; } };
    eq(code(() => one({ name: ' ' })), 'name');
    eq(code(() => one({ days: [] })), 'days');
    eq(code(() => one({ times: ['25:00'] })), 'times');
    eq(code(() => putDose(Array.from({ length: DOSES_MAX }, (_, i) => ({ id: String(i) })), { id: 'x', name: 'x', times: ['08:00'] }, OLD)), 'many');
  });

  test('words and the notification', () => {
    eq(daysText([0, 1, 2, 3, 4, 5, 6]), 'هر روز');
    eq(daysText([1, 6]), 'شنبه، دوشنبه');
    ok(KEY_RE.test(K));
    const n = ringNote(ringing(one(), marks({}), at('08:00')));
    eq([n.title, n.body, n.took], ['کراتین', '۵ گرم', [K]]);
  });
});
