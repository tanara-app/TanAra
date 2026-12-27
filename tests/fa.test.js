// Reading the numbers members type, and the ones the app itself filled in.
import { suite, test, eq, ok } from './harness.js';
import { fa, parseNum } from '../js/lib/fa.js';

suite('Persian numbers', () => {
  test('a number written by fa() is read back as it was', () => {
    for (const n of [0, 7, 120, 1250, 12500, 1234567]) eq(parseNum(fa(n)), n);
    eq(parseNum(fa(1250.5, 1)), 1250.5);
  });
  test('Persian, Arabic and Latin digits, and every decimal mark in use', () => {
    for (const s of ['۸۴٫۵', '٨٤٫٥', '84.5', '۸۴/۵', '۸۴،۵', '84,5']) eq(parseNum(s), 84.5);
  });
  test('nothing typed is not a number', () => { ok(Number.isNaN(parseNum('')) && Number.isNaN(parseNum(null)) && Number.isNaN(parseNum('سیب'))); });
});
