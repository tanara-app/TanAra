/*
  «بسته‌ها»: foods eaten together, saved by the member from the meal sheet (eat.js), which shows them
  among the meal's combos. A pack holds foods only, no amounts. Stored in ai_notes: `pack:<id>` (kind
  'pack') and `pack_hide` (combos the member turned down).
*/
import * as store from '../data/store.js';
import { sheet, frame } from './dom.js';
import { act, acts, cta, fld } from './kit.js';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export const packs = () => store.get().ai_notes.filter(n => n.kind === 'pack' && n.data?.ids?.length).map(n => n.data);
export const hidden = () => store.note('pack_hide')?.data?.keys || [];

// `from`: the starter combo (data/combos.js) this one was made from, which it then replaces
export function savePack(p) {
  const data = { id: p.id || newId(), name: p.name, meal: p.meal, ids: [...p.ids], ...(p.from ? { from: p.from } : {}) };
  store.saveNote({ key: `pack:${data.id}`, kind: 'pack', text: data.name, data });
  return data;
}
export const deletePack = id => store.deleteNote(`pack:${id}`);
// a turned-down combo: its foods' key, or `lib:<id>` for a starter one
export const hideKey = key => store.saveNote({ key: 'pack_hide', kind: 'pack_hide', data: { keys: [...new Set([...hidden(), key])] } });

// A name for a pack. Resolves to the name, or null when closed.
export function askPackName(name = '') {
  return new Promise(resolve => {
    sheet.open(el => {
      const save = () => { const v = el.querySelector('input').value.trim(); if (!v) return el.querySelector('input').focus(); resolve(v); sheet.close(); };
      el.innerHTML = frame('اسم بسته', fld('اسم', 'name', name, { ph: 'مثلاً ناهار اداره', max: 40, a: 'enterkeyhint="done"' }), cta('ذخیره', act('save'), !name));
      acts(el, { save }, { name: v => { el.querySelector('.cta').disabled = !v.trim(); } });
      el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); save(); } };
      const input = el.querySelector('input');
      setTimeout(() => { input.focus(); input.select(); }, 60);
    }, { onClose: () => resolve(null) });
  });
}
