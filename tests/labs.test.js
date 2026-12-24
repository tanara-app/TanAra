// «آزمایش خون»: a lab sheet's numbers, typed in or read by an assistant, and the checks on them. Made-up sheets only (no member's data).
import { suite, test, eq, ok, near } from './harness.js';
import { parseValue, unitKey, toUnit, parseRange, normRow, checkSums, typedRows, unitsOf, status, series, latest, sheetsOf, suggestions, toSaved, KEYS, TESTS } from '../js/domain/labs.js';

// a sheet as an assistant reads it, with the units and spellings labs print
const row = (key, name, value, unit, range = '', prev = '') => ({ key, name, value, unit, range, prev });
const READ = {
  found: true, lab: 'آزمایشگاه نمونه', date: '2026-11-10', prev_date: '2026-03-02',
  person: { name: 'نمونه', age: 50, sex: 'male' },
  rows: [
    row('fbs', 'Blood Sugar (F)', '98', 'mg/dl', 'Normal, 70-105', '104'),
    row('hba1c', 'HbA1C', '5.4', '%HbA1C', 'Normal < 5.7', '5.6'),
    row('chol', 'S. Cholesterol', '180', 'Mg/dl', '120-200', '190'),
    row('hdl', 'HDL Cholesterol', '38', 'Mg/dl', 'Normal, 30-70', '41'),
    row('ldl', 'LDL Cholesterol', '112', 'Mg/dl', '60-130', '118'),
    row('vldl', 'VLDL', '30', 'Mg/dl', '13-60', '31'),
    row('tg', 'S. Triglycerides', '150', 'Mg/dl', '35-160', ''),
    row('hgb', 'Haemoglobin', '15.0', 'gm/dl', '13-18', '15.2'),
    row('hct', 'Hematocrit', '45.0', '', '40-54', ''),
    row('rbc', 'R.B.C. Count', '5.00', 'mil/cmm', '4.5-6.5', ''),
    row('mcv', 'MCV', '90.0', 'cu micron', '80-94', ''),
    row('mch', 'MCH', '30.0', 'picograms', '27-31', ''),
    row('mchc', 'MCHC', '33.3', 'g/dl', '31.5-35', ''),
    row('wbc', 'Total WBC Count', '6,200', '\\cmm', '4000-11000', '5900'),
    row('plt', 'Platelet Count', '250', 'x10^3/u', '150-400', ''),
    row('neut', 'Neutrophils', '55', '%', '40-70', ''),
    row('lymph', 'Lymphocytes', '35', '%', '20-40', ''),
    row('mono', 'Monocytes', '6', '%', '2-8', ''),
    row('eos', 'Eosinophils', '3', '%', '0-4', ''),
    row('baso', 'Basophils', '1', '%', '0-1', ''),
    row('vitd', '25-OH Vitamin D', '22.5', 'ng/ml', 'Optimal 30-50', ''),
    row('tsh', 'TSH', '2.10', 'uIU/ML', '0.35-4.94', '2.30'),
    row('u_glucose', 'Sugar', 'Absent', '', 'Absent', 'Trace'),
    row('other', 'Anti streptolysin O titer', '120', 'IU/ml', 'More than 200 is positive', '<100'),
  ],
};
const copy = o => JSON.parse(JSON.stringify(o));
// as save_lab_sheet does it
const rowsOf = sheet => checkSums(sheet.rows.map(normRow));
const saved = sheet => toSaved({ day: sheet.date, prevDay: sheet.prev_date, lab: sheet.lab }, rowsOf(sheet));

suite('labs', () => {
  test('numbers as labs print them: Persian digits, decimal commas, thousands, < and text', () => {
    eq(parseValue('۱۸۶'), { n: 186, q: '' });
    eq(parseValue('٠٫٩٥'), { n: 0.95, q: '' });
    eq(parseValue('0,95'), { n: 0.95, q: '' });
    eq(parseValue('4,750'), { n: 4750, q: '' });
    eq(parseValue('< 1.0'), { n: 1, q: '<' });
    eq(parseValue('++'), { t: '++' });
    eq(parseValue('Absent'), { t: 'neg' });
    eq(parseValue('Trace'), { t: 'trace' });
    eq(parseValue(''), null);
  });

  test('units in many spellings', () => {
    eq(unitKey('Mg/dl'), 'mg/dl');
    eq(unitKey('\\cmm'), '/ul');
    eq(unitKey('x10^3/u'), 'e3/ul');
    eq(unitKey('mil/cmm'), 'e6/ul');
    eq(unitKey('cu micron'), 'fl');
    eq(unitKey('uIU/ML'), 'miu/l');
    eq(unitKey('IU/L'), 'u/l');
    eq(unitKey('µmol/L'), 'umol/l');
    eq(unitKey('mEq/L'), 'mmol/l');
  });

  test('values are converted to the unit the app keeps, or the only unit that makes sense', () => {
    near(toUnit('fbs', 5.5, 'mmol/L').v, 99.1, 0.1);
    near(toUnit('cr', 84, 'µmol/L').v, 0.95, 0.01);
    near(toUnit('wbc', 4750, '/cmm').v, 4.75);
    eq(toUnit('tg', 186, '').how, 'same');
    // a cholesterol of 4.5 with no unit can only be mmol/L
    const g = toUnit('chol', 4.5, '');
    eq(g.how, 'guess');
    near(g.v, 174, 0.1);
    eq(toUnit('hgb', 160, 'g/dL').how, 'bad');
  });

  test('printed ranges', () => {
    eq(parseRange('Normal, 70-105', 'fbs', 'mg/dl'), [70, 105]);
    eq(parseRange('<150', 'other', ''), [null, 150]);
    eq(parseRange('Normal < 5.7, Prediabetic 5.7 - 6.5', 'hba1c', '%'), [5.7, 6.5]);
    eq(parseRange('', 'fbs', 'mg/dl'), null);
    eq(parseRange('More than 200 IU/ML is positive', 'other', ''), [null, 200]);
    eq(parseRange('> 60', 'egfr', 'ml/min'), [60, null]);
  });

  test('a sheet read well: every row in the app\'s units, nothing to look at', () => {
    const rows = rowsOf(READ);
    eq(rows.filter(r => r.why || r.bad).length, 0);
    const wbc = rows.find(r => r.k === 'wbc');
    near(wbc.v, 6.2);
    near(wbc.p, 5.9);
    eq(rows.find(r => r.k === 'u_glucose').t, 'neg');
    eq(rows.find(r => r.k === 'other').pq, '<');
  });

  test('numbers that do not add up are pointed out', () => {
    const change = (key, value) => { const a = copy(READ); a.rows.find(r => r.key === key).value = value; return rowsOf(a); };
    const why = (rows, k) => !!rows.find(r => r.k === k).why;
    const ldl = change('ldl', '172');
    for (const k of ['chol', 'ldl', 'hdl', 'tg']) ok(why(ldl, k), k);
    ok(why(change('mchc', '38.3'), 'mchc'));
    ok(why(change('lymph', '45'), 'neut'));
  });

  test('typed by hand: Persian digits, a slash for the decimal, empty rows left out', () => {
    const rows = typedRows([
      { k: 'fbs', value: '۱۰۸', unit: 'mg/dL' }, { k: 'hba1c', value: '۵/۴', unit: '%' }, { k: 'tsh', value: ' ', unit: 'mIU/L' },
      { k: 'vitd', value: '۲۲٫۵', unit: 'ng/mL' }, { k: 'u_protein', value: '++', unit: '' },
    ]);
    eq(rows.map(r => [r.k, r.v ?? r.t]), [['fbs', 108], ['hba1c', 5.4], ['vitd', 22.5], ['u_protein', '++']]);
    ok(rows.every(r => !r.bad && !r.why));
    eq(toSaved({ day: '2026-12-19', lab: '' }, rows).rows[0], { k: 'fbs', n: 'قند ناشتا', v: 108, u: 'mg/dL' });
  });

  test('typed by hand: the other unit, a full blood count, an impossible number', () => {
    const one = (k, value, unit = unitsOf(k)[0]) => typedRows([{ k, value, unit }])[0];
    near(one('chol', '4.66', 'mmol/L').v, 180.2, 0.1);
    ok(one('chol', '4.66').bad);
    near(one('wbc', '6200').v, 6.2);
    near(one('plt', '250000').v, 250);
    near(one('plt', '250').v, 250);
    ok(one('hgb', '150').bad);
    ok(one('fbs', 'abc').bad);
    ok(one('hdl', '-5').bad);
  });

  test('every unit offered for typing is one the app can convert', () => {
    eq(unitsOf('fbs'), ['mg/dL', 'mmol/L']);
    eq(unitsOf('cr'), ['mg/dL', 'µmol/L']);
    eq(unitsOf('wbc').length, 1);
    eq(unitsOf('u_ketone'), []);
    for (const k of KEYS) for (const u of unitsOf(k).slice(1)) ok(TESTS[k].conv[unitKey(u)], `${k} ${u}`);
  });

  test('status uses the guideline range where there is one, the lab range otherwise', () => {
    const rows = rowsOf(READ);
    const st = k => status(rows.find(r => r.k === k), 'male');
    eq(st('hdl'), 'low'); // the lab says 30–70; under 40 is low for a man
    eq(st('tg'), 'high'); // 150 is over the guideline's 149, inside the lab's 35–160
    eq(st('vitd'), 'low');
    eq(st('fbs'), 'ok');
    eq(st('hgb'), 'ok');
    eq(st('u_glucose'), 'ok');
    eq(status({ k: 'hdl', v: 45 }, 'female'), 'low');
  });

  test('saved sheets become one series per test, with the previous-result column as an older point', () => {
    const notes = [{ key: 'lab:a', kind: 'lab', data: saved(READ) }];
    const later = copy(READ);
    later.date = '2026-12-20'; later.prev_date = '2026-11-10';
    later.rows.find(r => r.key === 'hdl').value = '42';
    notes.push({ key: 'lab:b', kind: 'lab', data: saved(later) });
    const sheets = sheetsOf(notes);
    eq(sheets[0].key, 'lab:b');
    const s = series(sheets, 'hdl');
    eq(s.map(p => [p.day, p.v]), [['2026-03-02', 41], ['2026-11-10', 38], ['2026-12-20', 42]]);
    const list = latest(sheets, 'male');
    const hdl = list.find(l => l.k === 'hdl');
    eq(hdl.last.v, 42);
    eq(hdl.before.v, 38);
    eq(hdl.status, 'ok');
    eq(list[0].k, 'fbs');
  });

  test('conditions the numbers point to', () => {
    const list = latest(sheetsOf([{ key: 'lab:a', kind: 'lab', data: saved(READ) }]), 'male');
    eq(suggestions(list, { sex: 'male', conditions: [] }).map(s => [s.cond, s.keys]), [['lipids', ['tg', 'hdl']]]);
    eq(suggestions(list, { sex: 'male', conditions: ['lipids'] }), []);
  });
});
