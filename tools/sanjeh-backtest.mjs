/*
  Scores «سنجه» on real logs (SAHM.md, «آزمون روی ثبت‌های گذشته»): every log is guessed from the ones before it, by
  version 5 (usualAmounts) and version 6 (learnedAmounts), before any cut for the meal's share.
    node tools/sanjeh-backtest.mjs <entries.json> <foods.json> [--from 2026-12-25] [--try '{"rank":2}']
  entries: [[person, day, meal, food_id, name, unit, qty, kcal, created_at in seconds], …]; foods: rows of the bank.
  Members' own data: keep both files in the scratchpad, never in the repo. Prints totals only.
*/
import fs from 'node:fs';
import { usualAmounts, learnedAmounts, foodBounds, roleOf, LEARN } from '../js/domain/portion.js';
import { fitUsual } from '../js/domain/fit.js';
import { GRAM } from '../js/data/seedFoods.js';

const [ef, ff, ...rest] = process.argv.slice(2);
const opt = k => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const foods = new Map(JSON.parse(fs.readFileSync(ff)).map(f => [f.id, f]));
const logs = JSON.parse(fs.readFileSync(ef)).map(r => ({ who: r[0], day: r[1], meal: r[2], food_id: r[3], unit: r[5], qty: Number(r[6]), t: Number(r[8]), created_at: new Date(r[8] * 1000).toISOString() }))
  .sort((a, b) => a.t - b.t);
// a plate: one person's logs of one meal, each within three minutes of the last
const plates = [], last = new Map();
for (const e of logs) {
  const k = `${e.who}|${e.day}|${e.meal}`, p = last.get(k);
  if (p && e.t - p.end < 180) { p.es.push(e); p.end = e.t; } else { const n = { who: e.who, start: e.t, end: e.t, es: [e] }; plates.push(n); last.set(k, n); }
}
// a guess as the sheet would show it, in the unit of the log
const shown = (e, f, x) => {
  const g = Number(f.grams);
  if (e.unit === GRAM && f.unit !== GRAM) return Math.max(5, Math.round(x * g / 5) * 5);
  if (e.unit === f.unit2 && e.unit !== f.unit) return Math.max(0.5, Math.round(x * g / Number(f.grams2) * 2) / 2);
  const { step } = foodBounds(f);
  return roleOf(f) === 'drink' || Number(f.kcal) <= 0 ? x : Math.max(step, Math.round(x / step) * step);
};
const learn = { ...LEARN, ...JSON.parse(opt('--try') || '{}') };
const out = {};
const add = (group, v, miss) => {
  const s = ((out[group] ??= {})[v] ??= { n: 0, exact: 0, near: 0, err: 0 });
  s.n++; s.exact += miss < 0.03; s.near += miss <= Math.log(1.25) + 1e-9; s.err += Math.min(miss, 1.5);
};
for (const p of plates) {
  const before = logs.filter(e => e.who === p.who && e.t < p.start);
  const picked = p.es.map(e => foods.get(e.food_id)).filter(Boolean);
  for (const e of p.es) {
    const f = foods.get(e.food_id);
    if (!f || !(e.qty > 0) || ![f.unit, GRAM, f.unit2].includes(e.unit) || (opt('--from') && e.day < opt('--from'))) continue;
    // the amount the sheet starts from, by the app's own bounds and steps
    const start = usual => fitUsual([f], 1e6, {}, { usual }).items[0].usual;
    const miss = usual => Math.abs(Math.log(shown(e, f, start(usual)) / e.qty));
    const known = before.some(x => x.food_id === f.id) ? 'logged before' : 'first time';
    for (const g of ['all', `person ${e.who}`, known]) {
      add(g, 'v5', miss(usualAmounts(before, [f], e.day, { meal: e.meal })));
      add(g, 'v6', miss(learnedAmounts(before, picked, e.day, { meal: e.meal, learn })));
    }
  }
}
for (const [g, vs] of Object.entries(out)) for (const [v, s] of Object.entries(vs)) {
  console.log(`${g.padEnd(14)} ${v}  n ${String(s.n).padStart(4)}  exact ${(100 * s.exact / s.n).toFixed(1)}%  within 25% ${(100 * s.near / s.n).toFixed(1)}%  mean miss ${(s.err / s.n).toFixed(3)}`);
}
