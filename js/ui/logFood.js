/*
  «غذای دلخواه»: a food that is not in the bank. One unit of it, how much was eaten, and whether the bank keeps it. From a barcode it
  comes filled in and is kept by default, with its barcode. Also «تخمین کالری با هوشواره», which the bank's own form shares.
*/
import * as store from '../data/store.js';
import { GRAM } from '../data/seedFoods.js';
import { esc, fa } from '../lib/fa.js';
import { sheet, toast, frame } from './dom.js';
import { act, acts, cta, check, err, dots, fld } from './kit.js';
import { unitFields, bindUnitFields, mountAmount, amountText } from './units.js';
import { ask, aiAvailable, sparkle } from '../ai/hooshvareh.js';
import { cheer } from './mascot.js';
import { scanBarcode, barcodeBox, fillFromBarcode } from './barcode.js';
import { mealChip, pickMeal } from './meal.js';

export const estimateBtn = () => (aiAvailable() ? '<div data-ai></div>' : '');

/*
  done: given when other foods wait on the plate: done(food, { qty, unit }) puts this one beside them instead of logging it.
*/
export function openCustom({ day, meal, meals, query = '', code = null, done = null, onSaved = null }) {
  let cur = meal, veg = false, keep = !!code, category = null, amount = null;
  sheet.open((el, ctx) => {
    el.innerHTML = frame('غذای دلخواه', `<form class="stack" novalidate>${fld('اسم غذا', 'name', code ? '' : query)}${code ? barcodeBox(code) : ''}${estimateBtn()}
        ${unitFields({ unit: 'پرس', grams: 300, kcal: '', protein: '' })}</form><div data-amount></div><div data-err></div>
        <div class="list">${check(veg, 'جزو وعده‌ی سبزی حساب شود', act('veg'))}${check(keep, 'به بانک غذا هم اضافه شود', act('keep'), { s: code ? 'دفعه‌ی بعد با همین بارکد می‌آید' : '' })}</div>`,
      cta(done ? 'ادامه' : 'ثبت', act('save')), { sub: mealChip(meals[cur]) });
    const form = el.querySelector('form'), F = form.elements, says = t => { el.querySelector('[data-err]').innerHTML = err(t); };
    const tick = (name, on) => { const b = el.querySelector(`[data-act=${name}]`); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); };
    // the forms of the bank read the tick from the form; here it is a row of its own
    const veg_ = { get checked() { return veg; }, set checked(v) { veg = v; tick('veg', v); } };
    const G = new Proxy(F, { get: (t, k) => (k === 'veg' ? veg_ : k === 'category' ? undefined : t[k]) });
    const units = bindUnitFields(form, F, () => { says(''); amount?.refresh(); });
    const base = () => { const r = units.read(); return r.error || !F.kcal.value.trim() ? { unit: F.unit.value === GRAM ? GRAM : units.picked().unit, grams: units.picked().grams || null, kcal: 0, protein: 0, unknown: true } : r; };
    amount = mountAmount(el.querySelector('[data-amount]'), base, { qty: 1, grams: false });
    bindEstimate(el, G, units);
    if (code) fillFromBarcode(el, G, units, code, f => { category = f.category; });
    const save = () => {
      const name = F.name.value.trim(), r = units.read(), a = amount.get();
      if (!name) { says('اسم غذا را بنویسید.'); F.name.focus(); return; }
      if (r.error) { says(r.error); return; }
      if (!a.qty) { says('بنویس چقدر خوردی.'); return; }
      const food_id = keep ? store.upsertFood({ name, ...r, is_veg: veg, category: category || (veg ? 'veg' : 'other'), barcode: code }).id : null;
      if (done) { sheet.close(); done({ id: food_id, name, ...r, is_veg: veg }, a); return; }
      const row = store.saveEntry({ day, meal: cur, food_id, name, ...a, is_veg: veg });
      cheer('entry');
      sheet.closeAll();
      onSaved?.();
      toast(`${name}، ${amountText(a.qty, a.unit)} ثبت شد`, () => store.deleteEntry(row.id));
    };
    form.onsubmit = e => { e.preventDefault(); save(); };
    acts(el, {
      veg: () => { veg_.checked = !veg; },
      keep: () => { keep = !keep; tick('keep', keep); },
      pickmeal: async () => { const v = await pickMeal(meals, cur); if (v) { cur = v; ctx.dirty = true; el.querySelector('.mealb').outerHTML = mealChip(meals[cur]); } },
      save,
    }, { name: () => says('') });
    if (!code) setTimeout(() => (query ? F.grams : F.name).focus({ preventScroll: true }), 60);
  }, { tall: true, form: true });
}

/*
  The barcode of a pack. One seen before gives its food of the bank (known); a new one opens «غذای دلخواه», filled in.
*/
export async function scanFood({ known, ...rest }) {
  const code = await scanBarcode();
  if (!code) return;
  const food = store.get().foods.find(f => f.barcode === code);
  if (food) known(food); else openCustom({ ...rest, code });
}

/*
  «تخمین با هوشواره»: fills unit, weight, calories, protein (and category / veg where the form has them) from the food's name.
  The chosen unit and its weight are sent along, and kept, when they were set on purpose (an existing food, a barcode, or changed
  by hand); numbers read off the pack stay, the estimate then only gives the weight of a unit when it is missing, and the category.
*/
export function bindEstimate(root, F, units, { keepUnit = false } = {}) {
  const box = root.querySelector('[data-ai]');
  if (!box) return;
  const unit0 = F.unit.value;
  const idle = (bad = '', note = '') => { box.innerHTML = `<button type="button" class="btn full" data-est>${sparkle(22)}تخمین کالری با هوشواره</button>${err(bad)}${note ? `<p class="sub2">${note}</p>` : ''}`; box.querySelector('button').onclick = run; };
  async function run() {
    const name = F.name.value.trim();
    if (!name) { idle('اول اسم غذا را بنویس'); F.name.focus(); return; }
    const cur = units.picked();
    const chosen = keepUnit || F.unit.value !== unit0;
    const unit = chosen ? cur.unit : '';
    const grams = chosen && cur.unit !== GRAM && cur.grams > 0 ? cur.grams : 0;
    const ex = units.exact();
    box.innerHTML = `<div class="row txt busy" role="status">${dots}هوشواره دارد حساب می‌کند…</div>`;
    try {
      const per100 = ex && { kcal: Math.round(ex.kcal * 100), protein: Math.round(ex.protein * 1000) / 10 };
      const r = await ask('estimate', { name, unit, grams, per100 });
      if (!box.isConnected) return;
      r.unit = unit || r.unit;
      const w = r.unit === GRAM ? 1 : r.grams;
      // the estimate's density, or the pack's, on the weight that was chosen
      const d = ex || (w > 0 && { kcal: r.kcal / w, protein: r.protein / w });
      r.grams = r.unit === GRAM ? 1 : grams || r.grams;
      if (d && r.grams > 0) { r.kcal = d.kcal * r.grams; r.protein = d.protein * r.grams; }
      units.set({ unit: r.unit, grams: r.grams, kcal: r.kcal, protein: r.protein }, { exact: !!ex });
      if (F.category && r.category) { F.category.value = r.category; F.category.dispatchEvent(new Event('change')); }
      F.veg.checked = !!r.is_veg;
      idle('', `برای هر ${esc(r.unit)}${r.grams && r.unit !== GRAM ? ` (حدود ${fa(Math.round(r.grams))} گرم)` : ''}: ${esc(r.note || '')}`);
    } catch (x) { if (box.isConnected) idle(x.message); }
  }
  idle();
}
