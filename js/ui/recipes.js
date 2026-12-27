/*
  «رسپی‌ها», the second room of the kitchen: their own home dishes as ingredients by weight. The app adds the pot up
  (js/domain/recipe.js) and a saved recipe can be a food of the bank, so the calories of one کفگیر are those of *their* pot.

  Hooshvareh's part: estimating one ingredient in the form (mode `estimate`).

  A recipe is an ai_note with key `recipe:<id>`; data.food_id links it to its food in the bank.
*/
import * as store from '../data/store.js';
import { CATEGORIES, UNITS, GRAM } from '../data/seedFoods.js';
import { recipeFrom, recipeItems, recipeTotals, perUnit, recipeFood } from '../domain/recipe.js';
import { fa, esc, parseNum } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { mealToLog, mealHoursOf } from '../domain/meals.js';
import { sheet, toast, confirmBox, frame } from './dom.js';
import { ic, act, acts, paint, head, rk, row, go, cta, btn, fld, kv, check, err, empty, overSaid } from './kit.js';
import { back } from './nav.js';
import { cheer } from './mascot.js';
import { mountAmount } from './units.js';
import { dayState, fastNow } from './day.js';
import { mealChip, pickMeal } from './meal.js';
import { ask, aiAvailable } from '../ai/hooshvareh.js';
import { pickForShopping } from './shopping.js';

const OTHER = '__other';
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
const bankFood = r => (r?.food_id && store.get().foods.find(f => f.id === r.food_id)) || null;

export const recipes = () => store.get().ai_notes.filter(n => n.kind === 'recipe' && n.data?.items?.length)
  .map(n => n.data).sort((a, b) => a.name.localeCompare(b.name, 'fa'));

// Saves a recipe; with toBank its bank food is created or brought up to date. Returns it as saved.
export function saveRecipe(r, { toBank = !!bankFood(r) } = {}) {
  const linked = bankFood(r);
  const food = toBank ? store.upsertFood({ ...(linked || {}), ...recipeFood(r) }) : linked;
  const data = {
    id: r.id || newId(), name: r.name, items: r.items, steps: r.steps || [], unit: r.unit, servings: r.servings,
    cookedGrams: r.cookedGrams || null, category: r.category, is_veg: !!r.is_veg, note: r.note || '', minutes: r.minutes || null, food_id: food ? food.id : null,
  };
  store.saveNote({ key: `recipe:${data.id}`, kind: 'recipe', text: data.name, data });
  return data;
}

// A message under one field of a form, gone once something is typed in it.
export function flag(input, text) {
  const f = input.closest('.f'), old = f.querySelector('.err');
  old?.remove();
  f.classList.add('bad');
  f.insertAdjacentHTML('beforeend', err(text, input.name));
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', `e-${input.name}`);
  input.addEventListener('input', () => { f.classList.remove('bad'); f.querySelector('.err')?.remove(); ['aria-invalid', 'aria-describedby'].forEach(a => input.removeAttribute(a)); }, { once: true });
  input.focus({ preventScroll: true });
  f.scrollIntoView({ block: 'center' });
}
// a number as it stands in a field: without the thousands mark, which parseNum does not read back
export const num = (v, digits = 0) => (v === '' || v == null || !Number.isFinite(Number(v)) ? '' : fa(Number(v), digits).replaceAll('٬', ''));
// the <select> of the categories; it is dressed as a key (enhanceSelects)
export const categoryField = cur => `<label class="f" data-cat><span>دسته</span><select name="category">${Object.entries(CATEGORIES).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const per = r => { const u = perUnit(r); return `${fa(u.kcal)} کالری · ${fa(u.protein, 1)} گرم پروتئین`; };

/* ---------------- the room and one recipe ---------------- */

export function recipesPage(root, { header }) {
  const list = recipes(), add = cta(`${ic.plus}رسپی`, act('new'));
  paint(root, `${header()}<div class="one-col stack">${!list.length ? empty(ic.book, 'هنوز رسپی‌ای نداری.', add)
    : `${add}<div class="list rec">${list.map(r => row('', esc(r.name), { s: `هر ${esc(r.unit)} ${per(r)}`, a: go(`recipe/${encodeURIComponent(r.id)}`) })).join('')}</div>`}</div>`);
  acts(root, { new: () => openRecipeForm() });
}

export function recipePage(root, id, fresh) {
  const r = recipes().find(x => x.id === id);
  if (!r) {
    // just deleted: the page stays as it was until it is left
    if (fresh) { root.innerHTML = `${head('رسپی')}${empty(ic.book, 'این رسپی دیگر نیست.')}`; acts(root); }
    return;
  }
  const u = perUnit(r);
  paint(root, `${head(esc(r.name), { end: rk(ic.pen, 'ویرایش', act('edit')) })}<div class="cols"><section class="stack"><div class="now-n mid1"><b>${fa(u.kcal)}</b><span>کالری · ${fa(u.protein, 1)} گرم پروتئین</span></div>
      <p class="sub2 c">هر ${esc(r.unit)}${u.grams ? ` · ${fa(Math.round(u.grams))} گرم` : ''}${r.minutes ? ` · ${fa(r.minutes)} دقیقه` : ''}</p>${cta('پختم', act('cooked'))}${bankFood(r) ? '' : btn('افزودن به بانک غذا', act('bank'), 'full')}
      <div class="row"><h2 class="h grow flat">مواد</h2>${rk(ic.cart, 'چه چیزی باید بخری؟', act('shop'))}</div><div class="list items">${r.items.map(i => kv(esc(i.name), `<b>${fa(Math.round(i.grams))}</b> گرم`)).join('')}</div></section>
    ${r.steps?.length ? `<section class="stack"><h2 class="h">روش پخت</h2><ol class="steps">${r.steps.map(s => `<li><span>${esc(s)}</span></li>`).join('')}</ol></section>` : ''}</div>`);
  acts(root, {
    edit: () => openRecipeForm(r),
    cooked: () => openCooked(r),
    shop: () => pickForShopping(`مواد ${r.name}`, r.items.map(i => ({ name: i.name, amount: `${fa(Math.round(i.grams))} گرم`, food_id: i.food_id }))),
    bank: () => { saveRecipe(r, { toBank: true }); toast('به بانک غذا رفت'); },
  });
}

/* ---------------- «پختم»: log a serving, optionally with the weighed pot ---------------- */

function openCooked(r) {
  const D = dayState(today());
  let meal = D.fast ? fastNow() : mealToLog(mealHoursOf(store.profile()));
  sheet.open((el, ctx) => {
    el.innerHTML = frame('چقدر خوردی؟', `<div data-amount></div><div class="share" data-share></div>${fld('وزن کل غذای پخته (گرم)', 'cooked', num(r.cookedGrams), { ph: 'منهای وزن خود قابلمه', opt: 'اختیاری', mode: 'numeric' })}`, cta('ثبت', act('save')), { sub: mealChip(D.meals[meal]) });
    const input = el.querySelector('[name=cooked]');
    const cooked = () => { const n = parseNum(input.value); return n > 0 ? Math.round(n) : null; };
    // what the meal has with this in it, of its share
    const share = a => {
      const st = D.standing(meal), all = Math.round(st.eaten + a.kcal), over = st.share > 0 && all > st.share;
      el.querySelector('[data-share]').innerHTML = `${kv('<b>سهم وعده</b>', `<b>${fa(all)}</b>${st.share > 0 ? ` از ${fa(st.share)}` : ''} کالری${over ? overSaid : ''}`)}<div class="track fat">${over
        ? `<i class="lit" style="width:${st.share / all * 100}%"></i><i class="over" style="width:${100 - st.share / all * 100}%"></i>` : `<i class="lit" style="width:${st.share > 0 ? all / st.share * 100 : 0}%"></i>`}</div>`;
      el.querySelector('[data-act=save]').disabled = !a.qty;
    };
    const amount = mountAmount(el.querySelector('[data-amount]'), () => perUnit({ ...r, cookedGrams: cooked() }), { qty: 1, grams: false }, share);
    acts(el, {
      pickmeal: async () => { const v = await pickMeal(D.meals, meal); if (v) { meal = v; ctx.dirty = true; el.querySelector('.mealb').outerHTML = mealChip(D.meals[meal]); amount.refresh(); } },
      save: () => {
        if (!amount.get().qty) return;
        const now = recipes().find(x => x.id === r.id) || r, saved = cooked() !== (now.cookedGrams || null) ? saveRecipe({ ...now, cookedGrams: cooked() }) : now;
        const e = store.saveEntry({ day: today(), meal, food_id: bankFood(saved)?.id || null, name: r.name, ...amount.get(), is_veg: r.is_veg });
        cheer('entry');
        sheet.close();
        toast(`${r.name} ثبت شد`, () => store.deleteEntry(e.id));
      },
    }, { cooked: () => amount.refresh() });
  }, { form: true });
}

/* ---------------- the form: write or correct a recipe by hand ---------------- */

const blank = () => ({ name: '', grams: '', kcal100: '', protein100: '', food_id: null });

export function openRecipeForm(recipe = null) {
  const r = recipe || { name: '', items: [], steps: [], unit: 'کفگیر', servings: '', cookedGrams: null, category: 'stew', is_veg: false, note: '' };
  // the rows as typed; read back through recipeItems on save
  const rows = r.items.length ? r.items.map(i => ({ ...i })) : [blank()];
  const units = UNITS.filter(u => u !== GRAM);
  if (!units.includes(r.unit)) units.push(r.unit);
  let veg = !!r.is_veg, bank = !recipe || !!bankFood(recipe);

  sheet.open((el, ctx) => {
    el.innerHTML = frame(recipe ? 'ویرایش رسپی' : 'رسپی تازه', `<form class="stack" novalidate>${fld('اسم غذا', 'name', r.name)}
        <h3 class="h">مواد، برای کل قابلمه (وزن خام، روغن یادت نرود)</h3><div class="stack" data-rows></div><div><button type="button" class="chip" ${act('more')}>${ic.plus}ماده</button></div><div data-err></div>
        <div class="two2"><label class="f"><span>با چه واحدی می‌کشی؟</span><select name="unit">${units.map(u => `<option value="${esc(u)}" ${u === r.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}<option value="${OTHER}">واحد دیگر…</option></select></label>${fld('<span data-sl></span>', 'servings', num(r.servings, 1), { mode: 'decimal' })}</div>
        <div data-other hidden>${fld('اسم واحد', 'unitOther', '', { ph: 'مثلاً قاشق چای‌خوری' })}</div>
        <p class="txt" data-sum></p>${fld('وزن کل غذای پخته (گرم)', 'cooked', num(r.cookedGrams), { ph: 'منهای وزن خود قابلمه', opt: 'اختیاری', mode: 'numeric' })}
        ${fld('روش پخت، هر مرحله در یک خط', 'steps', (r.steps || []).join('\n'), { opt: 'اختیاری', area: true })}${categoryField(r.category)}</form>
        <div class="list">${check(veg, 'جزو وعده‌ی سبزی حساب شود', act('veg'))}${check(bank, 'در بانک غذا هم باشد', act('bank'))}</div>`,
      cta('ذخیره', act('save')), { end: recipe ? rk(ic.trash, 'حذف', act('del')) : '' });
    const form = el.querySelector('form'), F = form.elements, box = el.querySelector('[data-rows]');
    const unit = () => (F.unit.value === OTHER ? F.unitOther.value.trim() : F.unit.value);

    // a linked ingredient keeps the numbers shown in its row (they may have been corrected)
    const read = () => {
      const items = rows.flatMap(x => recipeItems([{ ...x, grams: parseNum(x.grams), kcal100: parseNum(x.kcal100), protein100: parseNum(x.protein100) || 0 }]).map(i => ({ ...i, food_id: x.food_id || null })));
      const now = recipeFrom({
        name: F.name.value || '-', unit: unit(), servings: parseNum(F.servings.value), cookedGrams: parseNum(F.cooked.value),
        category: F.category.value, is_veg: veg, note: r.note, minutes: r.minutes, steps: F.steps.value.split('\n'), items,
      });
      return now && { ...now, items };
    };
    const sum = () => {
      const now = read(), u = now && perUnit(now);
      el.querySelector('[data-other]').hidden = F.unit.value !== OTHER;
      el.querySelector('[data-sl]').textContent = `کل قابلمه چند ${unit() || 'واحد'}؟`;
      el.querySelector('[data-err]').innerHTML = '';
      el.querySelector('[data-sum]').innerHTML = now
        ? `کل قابلمه <b>${fa(recipeTotals(now).kcal)}</b> کالری${parseNum(F.servings.value) > 0 ? ` · هر ${esc(now.unit)} <b>${fa(u.kcal)}</b> کالری و <b>${fa(u.protein, 1)}</b> گرم پروتئین` : ''}`
        : 'مواد را با وزن بنویس تا حساب شود';
    };
    const cell = (n, k, label, digits) => fld(label, 'ing', num(parseNum(rows[n][k]), digits), { mode: 'decimal', a: `data-n="${n}" data-k="${k}"` });
    const drawRows = () => {
      paint(box, rows.map((x, n) => `<section class="plate wait"><div class="row"><input class="in grow" data-in="ing" data-n="${n}" data-k="name" autocomplete="off" aria-label="ماده" placeholder="ماده" value="${esc(x.name)}">${
        aiAvailable() ? `<button type="button" class="mini" ${act('est', { n })} aria-label="تخمین با هوشواره" ${x.busy ? 'disabled' : ''}>${ic.spark}</button>` : ''}<button type="button" class="mini" ${act('rm', { n })} aria-label="برداشتن ماده">${ic.x}</button></div>
        <div class="two3">${cell(n, 'grams', 'گرم', 1)}${cell(n, 'kcal100', 'کالری در ۱۰۰ گرم', 0)}${cell(n, 'protein100', 'پروتئین در ۱۰۰', 1)}</div></section>`).join(''));
      sum();
    };

    async function estimate(n) {
      const x = rows[n], name = String(x.name || '').trim();
      if (!name) { toast('اول اسم ماده را بنویس'); box.querySelector(`[data-k=name][data-n="${n}"]`).focus(); return; }
      x.busy = true;
      drawRows();
      toast('هوشواره دارد حساب می‌کند…');
      try {
        // «تخمین غذا» for a weighed food answers per gram
        const a = await ask('estimate', { name: `${name} (ماده‌ی خام برای آشپزی)`, unit: GRAM });
        if (String(x.name).trim() === name) Object.assign(x, { kcal100: Math.round(a.kcal * 100), protein100: Math.round(a.protein * 1000) / 10, food_id: null });
      } catch (e) { if (box.isConnected) toast(e.message); }
      delete x.busy;
      if (box.isConnected) drawRows();
    }
    const save = () => {
      const now = read(), typed = rows.filter(x => String(x.name || '').trim() || String(x.grams || '').trim());
      if (!F.name.value.trim()) { flag(F.name, 'اسم غذا را بنویس.'); return; }
      if (!now || now.items.length < typed.length) {
        const e = el.querySelector('[data-err]');
        e.innerHTML = err('هر ماده اسم، وزن (گرم) و کالری در ۱۰۰ گرم می‌خواهد.');
        e.scrollIntoView({ block: 'center' });
        return;
      }
      if (!unit()) { flag(F.unitOther, 'اسم واحد را بنویس.'); return; }
      if (!(parseNum(F.servings.value) > 0)) { flag(F.servings, `بنویس کل قابلمه چند ${esc(unit())} می‌شود.`); return; }
      saveRecipe({ ...now, id: recipe?.id, food_id: recipe?.food_id }, { toBank: bank });
      sheet.close();
      toast('رسپی ذخیره شد');
    };
    const tick = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-checked', on); };
    form.onsubmit = e => e.preventDefault(); // the keyboard's «برو» in a long form saves nothing by accident
    F.unit.addEventListener('change', () => { sum(); if (F.unit.value === OTHER) F.unitOther.focus(); });
    acts(el, {
      more: () => { ctx.dirty = true; rows.push(blank()); drawRows(); box.lastElementChild.querySelector('input').focus(); },
      rm: d => { ctx.dirty = true; rows.splice(Number(d.n), 1); if (!rows.length) rows.push(blank()); drawRows(); },
      est: d => estimate(Number(d.n)),
      veg: (d, b) => { veg = !veg; tick(b, veg); },
      bank: (d, b) => { bank = !bank; tick(b, bank); },
      del: async () => {
        if (!await confirmBox(`رسپی «${esc(recipe.name)}» حذف شود؟${bankFood(recipe) ? ' غذایش در بانک غذا می‌ماند.' : ''}`, 'حذف')) return;
        sheet.closeThen(() => { store.deleteNote(`recipe:${recipe.id}`); back(); toast('رسپی حذف شد'); });
      },
      save,
    }, {
      ing: (v, input) => {
        const x = rows[Number(input.dataset.n)], k = input.dataset.k;
        x[k] = v;
        if (k !== 'grams') x.food_id = null; // no longer the bank's food as it stands
        sum();
      },
      servings: sum, cooked: sum, unitOther: sum,
    });
    drawRows();
    if (!recipe) setTimeout(() => F.name.focus({ preventScroll: true }), 60);
  }, { tall: true, form: true });
}
