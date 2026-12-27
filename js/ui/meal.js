/*
  One meal of a day: what is logged in it, one more food, and an entry's own sheet (its amount, its meal, what one unit of the food is).
*/
import * as store from '../data/store.js';
import { GRAM } from '../data/seedFoods.js';
import { shortName } from '../domain/combos.js';
import { TAG_SAYS } from '../domain/health.js';
import { planAvoid } from '../ai/foodTags.js';
import { fa, esc } from '../lib/fa.js';
import { sheet, toast, frame, choose } from './dom.js';
import { ic, act, acts, cta, rk, check, sick, err, overSaid } from './kit.js';
import { dayState } from './day.js';
import { amountLabel, unitFields, bindUnitFields, mountAmount } from './units.js';
import { openEat } from './eat.js';

// the meal a sheet is about, as a small key under its name, and the list it opens
export const mealChip = (label, a = act('pickmeal')) => `<button type="button" class="mealb" ${a}>${label}${ic.d}</button>`;
export const pickMeal = (meals, cur) => choose('کدام وعده؟', Object.entries(meals).map(([value, label]) => ({ value, label })), cur);

export function openMeal(day, meal) {
  let off = null;
  sheet.open((el, ctx) => {
    const draw = () => {
      const D = dayState(day), xs = D.itemsOf(meal), st = D.standing(meal), avoid = planAvoid();
      if (!xs.length) { sheet.close(ctx); return; }
      const html = frame(D.meals[meal] || '', `<div class="list">${xs.map(e => {
        const bad = e.food_id && avoid?.(e.food_id);
        return `<button class="lrow" ${act('entry', { id: e.id })}><span class="grow">${esc(shortName(e.name))}${bad ? sick(TAG_SAYS[bad]) : ''}<small>${amountLabel(Number(e.qty), e.unit)}</small></span><span class="val"><b>${fa(Math.round(e.kcal))}</b></span><span class="go">${ic.l}</span></button>`;
      }).join('')}</div>`, cta(`${ic.plus}غذا`, act('add')), { sub: `<small ${st.much ? `class="much" style="--k:${st.much}"` : ''}>${fa(st.eaten)} از ${fa(st.share)} کالری${st.much ? overSaid : ''}</small>` });
      if (el.innerHTML !== html) el.innerHTML = html;
    };
    acts(el, {
      entry: d => { const e = store.get().entries.find(x => x.id === d.id); if (e) openEntrySheet(e); },
      add: () => openEat({ day, meal }),
    });
    off = store.subscribe(draw);
    draw();
  }, { onClose: () => off?.() });
}

/*
  An entry: how much (in units or grams), which meal, and the values of one unit. When it came from the bank, a correction of
  those can also be written back to it.
*/
export function openEntrySheet(entry) {
  const food = entry.food_id ? store.get().foods.find(f => f.id === entry.food_id) : null;
  const q0 = Number(entry.qty) || 1, labels = dayState(entry.day).meals;
  // per-unit values: from the food if still linked, else derived from the entry itself
  let per = food
    ? { unit: food.unit, grams: food.grams, kcal: food.kcal, protein: food.protein, unit2: food.unit2, grams2: food.grams2 }
    : { unit: entry.unit || 'پرس', grams: entry.unit === GRAM ? 1 : null, kcal: entry.kcal / q0, protein: entry.protein / q0 };
  let meal = entry.meal, picking = false, amount = null;

  sheet.open((el, ctx) => {
    const list = () => {
      el.querySelector('[data-list]').innerHTML = `<button class="lrow" ${act('meals')} aria-expanded="${picking}">${ic.clock}<span class="grow">${labels[meal] || ''}</span><span class="go cv">${ic.d}</span></button>${picking
        ? `<div class="chips under">${Object.entries(labels).filter(([k]) => k !== meal).map(([k, l]) => `<button class="chip" ${act('to', { v: k })}>${l}</button>`).join('')}</div>` : ''}
        <button class="lrow" ${act('def')}>${ic.pen}<span class="grow">تعریف غذا<small>واحد، گرم، کالری</small></span><span class="go">${ic.l}</span></button>`;
    };
    el.innerHTML = frame(esc(shortName(entry.name)), '<div data-amount></div><div class="list" data-list></div>', cta('ذخیره', act('save')), { end: rk(ic.trash, 'حذف', act('del')) });
    list();
    const start = entry.unit === GRAM && per.unit !== GRAM ? { qty: q0, grams: true } : { qty: q0, grams: false, unit2: !!per.unit2 && entry.unit === per.unit2 };
    amount = mountAmount(el.querySelector('[data-amount]'), () => per, start, a => { el.querySelector('[data-act=save]').disabled = !a.qty; });
    const put = () => store.saveEntry({ ...entry, meal, ...amount.get() });
    acts(el, {
      meals: () => { picking = !picking; list(); },
      to: d => { meal = d.v; ctx.dirty = true; picking = false; list(); },
      def: () => openDefinition(per, food, (r, fix) => {
        per = r;
        amount.refresh();
        // no amount in the box: nothing to save the entry with yet
        if (!amount.get().qty) { ctx.dirty = true; if (fix) toast('بانک غذا اصلاح شد'); return; }
        put();
        toast(fix ? 'ذخیره شد؛ بانک غذا هم اصلاح شد' : 'ذخیره شد');
      }),
      save: () => {
        if (!amount.get().qty) return;
        const was = { ...entry };
        put();
        sheet.close();
        toast('ذخیره شد', () => store.saveEntry(was));
      },
      del: () => {
        store.deleteEntry(entry.id);
        sheet.close();
        toast(`${shortName(entry.name)} حذف شد`, () => store.saveEntry({ ...entry }));
      },
    });
  }, { form: true });
}

// what one unit of the food is: its name, weight and calories
function openDefinition(per, food, done) {
  let fix = true;
  sheet.open(el => {
    el.innerHTML = frame('تعریف غذا', `<form class="stack" novalidate>${unitFields(per, { second: !!per.unit2 })}</form><div data-err></div>${food ? `<div class="list">${check(fix, 'اصلاح در بانک غذا هم ذخیره شود', act('fix'))}</div>` : ''}`, cta('ذخیره', act('save')));
    const form = el.querySelector('form'), units = bindUnitFields(form, form.elements, () => { el.querySelector('[data-err]').innerHTML = ''; });
    const changed = r => ['unit', 'grams', 'kcal', 'protein', 'unit2', 'grams2'].some(k =>
      (typeof r[k] === 'number' ? Math.abs(r[k] - (Number(food[k]) || 0)) > 1e-6 : (r[k] ?? null) !== (food[k] ?? null)));
    const save = () => {
      const r = units.read();
      if (r.error) { el.querySelector('[data-err]').innerHTML = err(r.error); return; }
      const write = !!food && fix && changed(r);
      if (write) store.upsertFood({ ...food, ...r });
      sheet.close();
      done(r, write);
    };
    form.onsubmit = e => { e.preventDefault(); save(); };
    acts(el, { save, fix: (d, b) => { fix = !fix; b.classList.toggle('on', fix); b.setAttribute('aria-checked', fix); } });
  }, { form: true });
}
