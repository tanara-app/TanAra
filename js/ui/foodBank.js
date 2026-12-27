/*
  «بانک غذا», the third room of the kitchen: search, add, correct and delete the foods they log from. Above the list, until something is
  searched, the way to «بسته‌ها» and, for the app's owner, to «غذاهای تازه‌ی خانواده» (foodShare.js).
*/
import * as store from '../data/store.js';
import { GRAM } from '../data/seedFoods.js';
import { norm, esc, fa, faDigits } from '../lib/fa.js';
import { sheet, toast, confirmBox, frame, say } from './dom.js';
import { ic, act, acts, paint, rk, row, go, cta, check, fld, err } from './kit.js';
import { bindEstimate, estimateBtn } from './logFood.js';
import { unitFields, bindUnitFields } from './units.js';
import { recipes, categoryField, flag } from './recipes.js';
import { packs } from './packs.js';
import { scanBarcode, barcodeBox, fillFromBarcode } from './barcode.js';
import { shareAdmin, checkShare, waiting } from './foodShare.js';

let query = '';

const line = (f, cooked) => {
  const k = f.unit === GRAM ? 100 : 1;
  return row('', esc(f.name), {
    s: `هر ${f.unit === GRAM ? '۱۰۰ گرم' : esc(f.unit)} ${fa(Math.round(f.kcal * k))} کالری · ${fa(f.protein * k, 1)} گرم پروتئین${cooked.has(f.id) ? ' · از رسپی' : ''}`,
    a: act('food', { id: f.id }),
  });
};

export function bankPage(root, { header, fresh }) {
  if (fresh) query = '';
  if (fresh || !root.querySelector('[data-bank]')) {
    root.innerHTML = `${header()}<div class="one-col stack" data-bank><div class="srch">${ic.search}<input type="search" data-in="q" autocomplete="off" enterkeyhint="search" aria-label="جست‌وجو در بانک غذا" placeholder="جست‌وجو"><button class="mini" ${act('clear')} aria-label="پاک کردن" hidden>${ic.x}</button></div>${cta(`${ic.plus}غذا`, act('new'))}<div class="stack" data-list></div></div>`;
  }
  const input = root.querySelector('[data-in=q]');
  const list = () => {
    const q = norm(query), cooked = new Set(recipes().map(r => r.food_id)), n = waiting();
    const foods = store.get().foods.filter(f => !q || norm(f.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    root.querySelector('[data-act=clear]').hidden = !query;
    paint(root.querySelector('[data-list]'), `${q ? '' : `<div class="list">${row(ic.carton, 'بسته‌ها', { v: packs().length ? `<b>${fa(packs().length)}</b>` : '', a: go('packs') })}${
      shareAdmin() ? row(ic.fam, 'غذاهای تازه‌ی خانواده', { v: n ? `<b>${fa(n)}</b>` : '', a: go('newfoods') }) : ''}</div>`}${
      foods.length ? `<div class="list rec">${foods.map(f => line(f, cooked)).join('')}</div>` : '<p class="txt c mutd none">چیزی پیدا نشد.</p>'}`);
  };
  list();
  acts(root, {
    clear: () => { query = input.value = ''; list(); input.focus({ preventScroll: true }); },
    new: () => openFoodForm(),
    food: d => { const f = store.get().foods.find(x => x.id === d.id); if (f) openFoodForm(f); },
  }, { q: v => { query = v; list(); if (v.trim()) say(`${fa(root.querySelectorAll('[data-list] [data-act=food]').length)} غذا`); } });
  checkShare(() => dispatchEvent(new Event('tanara:redraw')));
}

/* ---------------- a new food, or a correction ---------------- */

export function openFoodForm(food = null) {
  const f = food || { name: '', unit: 'کفگیر', grams: 120, kcal: '', protein: '', category: 'other', is_veg: false };
  let barcode = f.barcode || null, veg = !!f.is_veg;
  sheet.open(el => {
    el.innerHTML = frame(food ? 'ویرایش غذا' : 'غذای تازه', `<form class="stack" novalidate>${fld('اسم', 'name', f.name)}
        <button type="button" class="btn full" ${act('scan')}>${ic.bar}<span data-sl></span></button><div data-slot ${barcode ? '' : 'hidden'}>${barcode ? `<p class="sub2">بارکد <bdi>${esc(faDigits(barcode))}</bdi></p>` : ''}</div>${estimateBtn()}
        ${unitFields(f, { second: true })}${categoryField(f.category)}<button hidden></button></form><div data-err></div>
        <div class="list">${check(veg, 'جزو وعده‌ی سبزی حساب شود', act('veg'))}</div>`,
      cta('ذخیره', act('save')), { end: food ? rk(ic.trash, 'حذف از بانک غذا', act('del')) : '' });
    const form = el.querySelector('form'), F = form.elements, slot = el.querySelector('[data-slot]');
    // the category stands beside the second unit while there is none, and under it (and its name) otherwise
    F.unit2.closest('.two2').append(form.querySelector('[data-other2]'), form.querySelector('[data-cat]'));
    const label = on => { el.querySelector('[data-sl]').textContent = on ? 'عوض کردن بارکد' : food ? 'وصل کردن بارکد بسته' : 'پر کردن با بارکد بسته'; };
    label(!!barcode);
    const says = t => { const e = el.querySelector('[data-err]'); e.innerHTML = err(t); if (t) e.scrollIntoView({ block: 'center' }); };
    // the estimate and the barcode read the tick from the form; here it is a row of its own
    const veg_ = { get checked() { return veg; }, set checked(v) { veg = v; const b = el.querySelector('[data-act=veg]'); b.classList.toggle('on', v); b.setAttribute('aria-checked', v); } };
    const G = new Proxy(F, { get: (t, k) => (k === 'veg' ? veg_ : t[k]) });
    const units = bindUnitFields(form, F, () => says(''));
    bindEstimate(el, G, units, { keepUnit: !!food });
    // A new food is filled in from the product; an existing one only gets the barcode, so
    // numbers already corrected by hand stay as they are.
    const scan = async () => {
      const code = await scanBarcode();
      if (!code || !form.isConnected) return;
      const other = store.get().foods.find(x => x.barcode === code && x.id !== food?.id);
      slot.hidden = false;
      label(true);
      if (other) { slot.innerHTML = `<p class="sub2">این بارکد مال «${esc(other.name)}» است</p>`; return; }
      barcode = code;
      if (food) { slot.innerHTML = `<p class="sub2">بارکد <bdi>${esc(faDigits(code))}</bdi></p>`; return; }
      slot.innerHTML = barcodeBox(code);
      fillFromBarcode(el, G, units, code);
    };
    const save = () => {
      const name = F.name.value.trim(), r = units.read();
      if (!name) { flag(F.name, 'اسم را بنویسید.'); return; }
      if (r.error) { says(r.error); return; }
      const was = food && { ...food }, made = store.upsertFood({ ...(food || {}), name, ...r, category: F.category.value, is_veg: veg, barcode });
      sheet.close();
      toast('ذخیره شد', () => (was ? store.upsertFood(was) : store.deleteFood(made.id)));
    };
    form.onsubmit = e => { e.preventDefault(); save(); };
    acts(el, {
      scan, save,
      veg: () => { veg_.checked = !veg; },
      del: async () => {
        if (!await confirmBox(`«${esc(food.name)}» از بانک غذا حذف شود؟ ثبت‌های قبلی دست نمی‌خورند.`, 'حذف')) return;
        store.deleteFood(food.id);
        sheet.close();
        toast('از بانک غذا حذف شد');
      },
    });
    if (!food) setTimeout(() => F.name.focus({ preventScroll: true }), 60);
  }, { tall: true, form: true });
}
