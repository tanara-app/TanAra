/*
  «بسته‌ها»: foods eaten together, saved by the member from the meal sheet (eat.js) or the page of packs (kitchen.js); the meal
  sheet shows them in each of their meals. A pack holds foods only, no amounts. Stored in ai_notes: `pack:<id>` (kind
  'pack') and `pack_hide` (combos the member turned down).
*/
import * as store from '../data/store.js';
import { MEALS } from '../domain/meals.js';
import { PACK_MEALS, packMeals, mergePacks, samePack } from '../domain/combos.js';
import { sheet, frame } from './dom.js';
import { act, acts, chip, cta, fld } from './kit.js';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export const packs = () => mergePacks(store.get().ai_notes.filter(n => n.kind === 'pack' && n.data?.ids?.length).map(n => n.data));
export const hidden = () => store.note('pack_hide')?.data?.keys || [];

const drop = id => { if (store.note(`pack:${id}`)) store.deleteNote(`pack:${id}`); };
// `from`: the starter combo (data/combos.js) this one was made from, which it then replaces
export function savePack(p) {
  const meals = packMeals(p);
  const data = { id: p.id || newId(), name: p.name, meal: meals[0], meals, ids: [...p.ids], ...(p.from ? { from: p.from } : {}) };
  store.saveNote({ key: `pack:${data.id}`, kind: 'pack', text: data.name, data });
  (p.also || []).forEach(drop);
  return data;
}
export const deletePack = p => [p.id, ...(p.also || [])].forEach(drop);
// a turned-down combo: its foods' key, or `lib:<id>` for a starter one
export const hideKey = key => store.saveNote({ key: 'pack_hide', kind: 'pack_hide', data: { keys: [...new Set([...hidden(), key])] } });

// The meals of a pack, to tap; `meals`: those it has.
export const mealChips = meals => `<div class="chips eq" role="group" aria-label="وعده‌ها">${PACK_MEALS.map(m => chip(meals.includes(m), MEALS[m], act('meal', { v: m }))).join('')}</div>`;
// that meal added, or taken out
export const flipMeal = (meals, m) => packMeals({ meals: meals.includes(m) ? meals.filter(x => x !== m) : [...meals, m] });

// A pack's name and, with `meals`, its meals. Resolves to { name, meals }, or null when closed.
export function askPack(name = '', meals = null) {
  return new Promise(resolve => {
    sheet.open(el => {
      const input = () => el.querySelector('input'), ready = () => { el.querySelector('.cta').disabled = !input().value.trim() || meals?.length === 0; };
      const save = () => { const v = input().value.trim(); if (!v) return input().focus(); if (meals?.length === 0) return; resolve({ name: v, meals }); sheet.close(); };
      el.innerHTML = frame(meals ? 'بسته' : 'اسم بسته', `${fld('اسم', 'name', name, { ph: 'مثلاً ناهار اداره', max: 40, a: 'enterkeyhint="done"' })}${meals ? mealChips(meals) : ''}`, cta('ذخیره', act('save'), !name));
      acts(el, {
        save,
        meal: (d, b) => { meals = meals.includes(d.v) ? meals.filter(m => m !== d.v) : [...meals, d.v]; b.setAttribute('aria-pressed', meals.includes(d.v)); ready(); },
      }, { name: ready });
      el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); save(); } };
      setTimeout(() => { input().focus(); input().select(); }, 60);
    }, { onClose: () => resolve(null) });
  });
}

/*
  Foods kept as a pack, its name and meals asked. The same foods never make a second one: the pack that has them already
  opens with this meal added. Resolves to the pack, with `was`: what it was before, or null for a new one; null when closed.
*/
export async function keepPack({ name = '', meal, ids, from = null }) {
  const was = samePack(packs(), ids);
  const v = await askPack(was?.name || name, packMeals({ meals: [...(was?.meals || []), meal] }));
  return v && { ...savePack({ ...(was || { ids, from }), ...v, ...(was && !was.from && from ? { from } : {}) }), was };
}
