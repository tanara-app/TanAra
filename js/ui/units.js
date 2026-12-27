/*
  Units and weights, shared by the food bank form, «غذای دلخواه», the log step and entry editing.

  A food stores kcal and protein for one household unit plus the weight of that unit in
  grams (food.grams). From those it can be logged either in units («۲ کفگیر») or straight in
  grams («۲۵۰ گرم»). A food whose unit is «گرم» has grams = 1 and per-gram values; its
  numbers are shown and typed per ۱۰۰ گرم, like a nutrition label.

  A food can also have a second unit (food.unit2, weighing food.grams2): «نان سنگک» by
  کف‌دست or by نان کامل. Amounts in it go through grams, so it needs the food's weight too.
*/
import { UNITS, UNIT_GRAMS, GRAM } from '../data/seedFoods.js';
import { fa, parseNum, esc, qtyLabel } from '../lib/fa.js';
import { ic, act, acts, paint, err, wrongFor } from './kit.js';
import { say } from './dom.js';

const OTHER = '__other';
const r1 = x => Math.round(x * 10) / 10;
export const hasGrams = f => f.unit === GRAM || Number(f.grams) > 0;
export const hasUnit2 = f => !!f.unit2 && f.unit2 !== f.unit && Number(f.grams2) > 0 && hasGrams(f);
const perGram = f => (f.unit === GRAM ? 1 : 1 / Number(f.grams)); // food units in one gram

// «کفگیر (۱۲۰ گرم) · ۱۸۰ کالری · ۳ گرم پروتئین» — or per ۱۰۰ گرم for weighed foods.
export function foodMeta(f) {
  if (f.unit === GRAM) {
    return `۱۰۰ گرم${hasUnit2(f) ? ` (یا ${unit2Label(f)})` : ''} · ${fa(Math.round(f.kcal * 100))} کالری${f.protein ? ` · ${fa(r1(f.protein * 100), 1)} گرم پروتئین` : ''}`;
  }
  return `${esc(f.unit)}${Number(f.grams) > 0 ? ` (${fa(Math.round(f.grams))} گرم)` : ''}${hasUnit2(f) ? ` یا ${unit2Label(f)}` : ''} · ${fa(Math.round(f.kcal))} کالری${f.protein ? ` · ${fa(r1(f.protein), 1)} گرم پروتئین` : ''}`;
}

function unit2Label(f) {
  return `${esc(f.unit2)} (${fa(f.grams2 < 10 ? r1(f.grams2) : Math.round(f.grams2), 1)} گرم)`;
}

// «۲ کفگیر» / «۲۵۰ گرم» for an amount as stored on an entry.
// amountText is plain (a toast escapes what it is given); amountLabel is for the page: the unit's name is typed by a member
export const amountText = (qty, unit) => `${unit === GRAM ? fa(Math.round(qty)) : qtyLabel(qty)} ${unit}`;
export const amountLabel = (qty, unit) => esc(amountText(qty, unit));

/* ---------------- unit / weight / calorie fields ---------------- */

const field = (label, name, value, a = '', mode = 'decimal', attr = '') => `<label class="f" ${attr}><span>${label}</span><input name="${name}" inputmode="${mode}" autocomplete="off" value="${value}" ${a}></label>`;
// `second`: the food's second unit too; without it the fields are there but hidden, so what a food has is kept
export function unitFields(f, { second = false } = {}) {
  const unit = f.unit || 'کفگیر';
  const known = UNITS.includes(unit);
  const per100 = unit === GRAM;
  const grams = per100 ? '' : Number(f.grams) > 0 ? fa(r1(f.grams), 1) : '';
  const k = f.kcal === '' || f.kcal == null ? '' : fa(per100 ? Math.round(f.kcal * 100) : Math.round(f.kcal));
  const p = f.protein === '' || f.protein == null ? '' : fa(r1(per100 ? f.protein * 100 : f.protein), 1);
  const u2 = f.unit2 || '';
  const g2 = u2 && Number(f.grams2) > 0 ? fa(r1(f.grams2), 1) : '';
  const units2 = UNITS.filter(u => u !== GRAM);
  return `
    <div class="two2"><label class="f"><span>واحد</span>
        <select name="unit">
          ${UNITS.map(u => `<option value="${esc(u)}" ${u === unit ? 'selected' : ''}>${u === GRAM ? 'گرم (وزن‌کردنی)' : esc(u)}</option>`).join('')}
          ${known ? '' : `<option value="${esc(unit)}" selected>${esc(unit)}</option>`}
          <option value="${OTHER}">واحد دیگر…</option>
        </select>
      </label>${field('هر واحد چند گرم؟', 'grams', grams, '', 'decimal', `data-gf ${per100 ? 'hidden' : ''}`)}</div>
    ${field('اسم واحد', 'unitOther', '', 'placeholder="مثلاً قاشق چای‌خوری"', 'text', 'data-other hidden')}
    <div class="two2">${field('<span data-kl>کالری هر واحد</span>', 'kcal', k, '', 'numeric')}${field('<span data-pl>پروتئین (گرم)</span>', 'protein', p)}</div>
    <div class="two2" ${second ? '' : 'hidden'}><label class="f"><span>واحد دوم</span>
        <select name="unit2">
          <option value="" ${u2 ? '' : 'selected'}>ندارد</option>
          ${units2.map(u => `<option value="${esc(u)}" ${u === u2 ? 'selected' : ''}>${esc(u)}</option>`).join('')}
          ${!u2 || units2.includes(u2) ? '' : `<option value="${esc(u2)}" selected>${esc(u2)}</option>`}
          <option value="${OTHER}">واحد دیگر…</option>
        </select>
      </label>${field('هر کدام چند گرم؟', 'grams2', g2, '', 'decimal', `data-g2f ${u2 ? '' : 'hidden'}`)}</div>
    ${field('اسم واحد دوم', 'unit2Other', '', 'placeholder="مثلاً نان کامل"', 'text', 'data-other2 hidden')}`;
}

/*
  Wires unitFields. Returns { read, set, exact, picked }: read() → { unit, grams, kcal, protein } per
  one unit (per gram for «گرم»), or { error }; set(values) fills the fields from such values.

  Numbers that were filled in (a barcode, a label, Hooshvareh) carry an energy density, so
  from then on the weight of a unit sets them: a milk read per ۱۰۰ گرم, switched to «قوطی»
  of ۳۰۰ گرم, shows the calories of ۳۰۰ گرم. Typing a number by hand drops the density.
  set(values, { exact: true }) marks the numbers as read off the pack; exact() then gives
  them per gram (until typed over), so an estimate keeps to them.
*/
export function bindUnitFields(root, F, onChange) {
  let lastUnit = F.unit.value, lastUnit2 = F.unit2.value;
  let dens = null, exact = false; // { kcal, protein } per gram, while the numbers follow the weight
  const gf = root.querySelector('[data-gf]');
  const other = root.querySelector('[data-other]');
  const g2f = root.querySelector('[data-g2f]');
  const other2 = root.querySelector('[data-other2]');
  const unit2Name = () => (F.unit2.value === OTHER ? F.unit2Other.value.trim() : F.unit2.value);
  const unitName = () => (F.unit.value === OTHER ? F.unitOther.value.trim() || 'واحد' : F.unit.value);
  const per100 = () => F.unit.value === GRAM; // weighed foods are typed per ۱۰۰ گرم
  const grams = () => (per100() ? 1 : parseNum(F.grams.value));

  const labels = () => {
    gf.hidden = per100();
    other.hidden = F.unit.value !== OTHER;
    g2f.hidden = !F.unit2.value;
    other2.hidden = F.unit2.value !== OTHER;
    const per = per100() ? '۱۰۰ گرم' : unitName();
    root.querySelector('[data-kl]').textContent = `کالری هر ${per}`;
    root.querySelector('[data-pl]').textContent = 'پروتئین (گرم)';
  };

  // the numbers in the boxes, as per-unit values
  const values = () => {
    const k = parseNum(F.kcal.value), p = parseNum(F.protein.value) || 0;
    return per100() ? { kcal: k / 100, protein: p / 100 } : { kcal: k, protein: p };
  };
  const show = (kcal, protein) => {
    const f = per100() ? 100 : 1;
    if (Number.isFinite(kcal)) F.kcal.value = fa(Math.round(kcal * f));
    if (Number.isFinite(protein)) F.protein.value = fa(r1(protein * f), 1);
  };
  // the numbers of one unit from the density: per ۱۰۰ گرم, or for the unit's weight
  const follow = () => {
    if (!dens) return false;
    const g = grams();
    if (g > 0) show(dens.kcal * g, dens.protein * g);
    else F.kcal.value = F.protein.value = ''; // a unit with no weight yet: nothing to show
    return true;
  };
  // rescale the typed numbers by a factor (unit ↔ ۱۰۰ گرم)
  const scale = f => {
    if (!F.kcal.value) return;
    const k = parseNum(F.kcal.value), p = parseNum(F.protein.value) || 0;
    if (k >= 0) F.kcal.value = fa(Math.round(k * f));
    if (F.protein.value) F.protein.value = fa(r1(p * f), 1);
  };

  F.unit.addEventListener('change', () => {
    const u = F.unit.value;
    const prev = lastUnit;
    lastUnit = u;
    if (u === prev) { labels(); return; }
    if (u === OTHER) { labels(); F.unitOther.focus(); onChange?.(); return; }
    const g = parseNum(F.grams.value);
    // numbers typed per ۱۰۰ گرم have a density of their own
    if (prev === GRAM && !dens && F.kcal.value) dens = { kcal: parseNum(F.kcal.value) / 100, protein: (parseNum(F.protein.value) || 0) / 100 };
    // a weight that was only the old unit's default (or none) follows the new unit
    if (u !== GRAM && (!(g > 0) || g === UNIT_GRAMS[prev] || prev === GRAM)) F.grams.value = UNIT_GRAMS[u] ? fa(UNIT_GRAMS[u]) : '';
    if (!follow() && u === GRAM && g > 0) scale(100 / g); // one unit of g grams → per ۱۰۰ گرم
    labels(); onChange?.();
    if (u !== GRAM && !F.grams.value) F.grams.focus();
  });
  F.unit2.addEventListener('change', () => {
    const u = F.unit2.value, prev = lastUnit2;
    lastUnit2 = u;
    if (u === prev) { labels(); return; }
    // a weight that was only the old unit's default follows the new unit
    const g = parseNum(F.grams2.value);
    if (u !== OTHER && (!(g > 0) || g === UNIT_GRAMS[prev])) F.grams2.value = UNIT_GRAMS[u] ? fa(UNIT_GRAMS[u]) : '';
    labels(); onChange?.();
    if (u === OTHER) F.unit2Other.focus();
    else if (u && !F.grams2.value) F.grams2.focus();
  });
  F.grams.addEventListener('input', follow);
  [F.kcal, F.protein].forEach(i => i.addEventListener('input', () => { dens = null; exact = false; }));
  [F.grams, F.kcal, F.protein, F.unitOther, F.grams2, F.unit2Other].forEach(i => i.addEventListener('input', () => { labels(); onChange?.(); }));
  labels();

  return {
    read() {
      const unit = unitName();
      if (F.unit.value === OTHER && !F.unitOther.value.trim()) return { error: 'اسم واحد را بنویس.' };
      const g = grams();
      const v = values();
      if (!(v.kcal >= 0)) return { error: 'کالری را وارد کنید.' };
      const u2 = unit2Name(), g2 = parseNum(F.grams2.value);
      if (F.unit2.value === OTHER && !u2) return { error: 'اسم واحد دوم را بنویس.' };
      if (u2 && u2 === unit) return { error: 'واحد دوم با واحد اول یکی است.' };
      if (u2 && !(g2 > 0)) return { error: `بنویس هر ${u2} چند گرم است.` };
      if (u2 && !(g > 0)) return { error: `برای واحد دوم، اول بنویس هر ${unit} چند گرم است.` };
      return { unit, grams: g > 0 ? g : null, kcal: v.kcal, protein: v.protein || 0, unit2: u2 || null, grams2: u2 ? g2 : null };
    },
    exact: () => (exact && dens) || null,
    // the unit and its weight as they stand, before calories are in
    picked: () => ({ unit: unitName(), grams: grams() }),
    set({ unit, grams: g, kcal, protein, unit2, grams2 }, { exact: ex = false } = {}) {
      if (unit2) {
        if (![...F.unit2.options].some(o => o.value === unit2)) F.unit2.add(new Option(unit2, unit2), F.unit2.options.length - 1);
        F.unit2.value = unit2;
        lastUnit2 = unit2;
        F.unit2.dispatchEvent(new Event('change'));
        if (grams2 > 0) F.grams2.value = fa(r1(grams2), 1);
      }
      if (unit) {
        if (![...F.unit.options].some(o => o.value === unit)) F.unit.add(new Option(unit, unit), F.unit.options.length - 1);
        F.unit.value = unit;
        lastUnit = unit;
        F.unit.dispatchEvent(new Event('change')); // repaint the picker; handler sees no change
      }
      if (!per100() && g > 0) F.grams.value = fa(r1(g), 1);
      if (per100()) F.grams.value = ''; // no stale weight waiting for the next unit
      show(kcal, protein);
      const w = per100() ? 1 : g;
      dens = w > 0 && kcal >= 0 ? { kcal: kcal / w, protein: (protein || 0) / w } : null;
      exact = ex && !!dens;
      labels(); onChange?.();
    },
  };
}

/* ---------------- amount (units or grams) ---------------- */

const UNIT_PRESETS = [0.5, 1, 1.5, 2, 3];
const GRAM_PRESETS = [50, 100, 150, 200, 300];

/*
  The amount: − , a box to type in, + , the unit it is in, and the usual amounts in one tap. Drawn from what it is given;
  its keys are q (by), mode (v), amt (v) and the field qty, each with `k` (which food).
  text: what stands in the box; at: the amount as a number (for the ready ones); modes: [[mode, name], …].
*/
export function amountEditor({ k, text, at, modes, mode, bad = false }) {
  const grams = mode === 'g', wide = modes.length > 2;
  return `<div class="qed${wide ? ' three' : ''}"><button type="button" class="key step" ${act('q', { k, by: -1 })} aria-label="کمتر">${ic.minus}</button><input inputmode="decimal" enterkeyhint="done" autocomplete="off" data-in="qty" data-k="${k}" aria-label="مقدار"${wrongFor(bad, 'qty')} placeholder="؟" value="${esc(text)}"><button type="button" class="key step" ${act('q', { k, by: 1 })} aria-label="بیشتر">${ic.plus}</button>${modes.length > 1
    ? `<div class="seg" role="group" aria-label="واحد">${modes.map(([m, l]) => `<button type="button" ${act('mode', { k, v: m })} aria-pressed="${m === mode}">${esc(l)}</button>`).join('')}</div>` : `<span class="c">${esc(modes[0][1])}</span>`}</div>${bad ? `<div class="bad">${err('این عدد ممکن نیست', 'qty')}</div>` : ''}
    <div class="chips eq am" role="group" aria-label="مقدارهای آماده">${(grams ? GRAM_PRESETS : UNIT_PRESETS).map(v => `<button type="button" class="chip" ${act('amt', { k, v })} aria-pressed="${at != null && Math.abs(at - v) < 0.005}">${grams ? fa(v) : qtyLabel(v)}</button>`).join('')}</div>`;
}
// one press of − or + from an amount (null: nothing yet)
export const stepped = (n, by, mode) => (mode === 'g' ? (n == null ? 100 : Math.max(5, Math.round((n + by * (n >= 100 ? 25 : 10)) / 5) * 5)) : n == null ? 1 : Math.max(0.25, n + by * 0.5));

/*
  The amount of one food by itself (an entry, a food typed in, a recipe). base() gives the food's current per-unit
  values; start is { qty, grams, unit2 } where grams says the amount is in grams and unit2 that it is in the
  food's second unit. Returns { get, refresh }: get() → { unit, qty, kcal, protein } ready for an entry, qty null while the box is empty.
*/
export function mountAmount(box, base, start, onChange) {
  // mode: 'u' the food's unit, 'u2' its second unit, 'g' grams; n holds the amount in each
  let mode = 'u', typed = null;
  const n = { u: 1, u2: 1, g: 100 };
  const b0 = base();
  if (start.unit2 && hasUnit2(b0)) { mode = 'u2'; n.u2 = start.qty; }
  else if (b0.unit === GRAM) { mode = 'g'; n.g = start.qty > 1 ? start.qty : 100; }
  else if (start.grams && hasGrams(b0)) { mode = 'g'; n.g = start.qty; }
  else n.u = start.grams ? 1 : start.qty || 1;

  const modes = b => [b.unit !== GRAM && 'u', hasUnit2(b) && 'u2', hasGrams(b) && 'g'].filter(Boolean);
  const name = (b, m) => (m === 'u' ? b.unit : m === 'u2' ? b.unit2 : GRAM);
  // grams in one of the mode's unit
  const gramsIn = (b, m) => (m === 'g' ? 1 : m === 'u2' ? Number(b.grams2) : Number(b.grams));
  const show = v => (mode === 'g' ? fa(Math.round(v)) : fa(v, 2));

  function get() {
    const b = base();
    // food units in one of the amount's unit
    const per = mode === 'u' ? 1 : gramsIn(b, mode) * perGram(b);
    const v = typed != null && !(parseNum(typed) > 0) ? null : n[mode];
    return { unit: name(b, mode), qty: v, kcal: b.kcal * per * (v || 0), protein: b.protein * per * (v || 0) };
  }
  function draw() {
    const b = base(), ms = modes(b);
    if (!ms.includes(mode)) { mode = ms[0]; if (mode === 'u') n.u = 1; }
    const a = get();
    paint(box, `${amountEditor({ k: 'one', text: typed ?? show(n[mode]), at: a.qty, modes: ms.map(m => [m, name(b, m)]), mode })}
      <p class="c sub2"><b class="live">${a.qty && !b.unknown ? fa(Math.round(a.kcal)) : '؟'}</b> کالری · <b class="live">${a.qty && !b.unknown ? fa(r1(a.protein), 1) : '؟'}</b> گرم پروتئین</p>`);
    onChange?.(a);
  }
  acts(box, {
    q: d => { n[mode] = stepped(get().qty, Number(d.by), mode); typed = null; draw(); const a = get(); say(`${amountText(a.qty, a.unit)}، ${fa(Math.round(a.kcal))} کالری`); },
    amt: d => { n[mode] = Number(d.v); typed = null; draw(); },
    mode: d => {
      if (d.v === mode) return;
      // the same amount, by weight, in the new unit
      const b = base(), grams = n[mode] * gramsIn(b, mode), to = d.v;
      n[to] = to === 'g' ? Math.max(5, Math.round(grams / 5) * 5) : Math.max(0.25, Math.round(grams / gramsIn(b, to) * 4) / 4);
      mode = to; typed = null;
      draw();
    },
  }, { qty: v => { typed = v; if (parseNum(v) > 0) n[mode] = parseNum(v); draw(); } });
  draw();
  return { get, refresh: draw };
}
