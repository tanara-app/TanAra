/*
  «بسته‌ها»: foods eaten together, saved by the member from the meal sheet (eat.js), which shows them
  among the meal's combos. A pack holds foods only, no amounts. Stored in ai_notes: `pack:<id>` (kind
  'pack') and `pack_hide` (combos the member turned down).
*/
import * as store from '../data/store.js';
import { esc } from '../lib/fa.js';
import { sheet, icon } from './dom.js';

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
    let done = false;
    sheet.open(body => {
      body.innerHTML = `
        <div class="sheet-head"><span></span><h2>اسم بسته</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
        <form class="stack" novalidate>
          <input class="pack-name" name="name" maxlength="40" value="${esc(name)}" aria-label="اسم بسته">
          <button class="btn primary block big">ذخیره</button>
        </form>`;
      const input = body.querySelector('input');
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelector('form').onsubmit = e => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) return input.focus();
        done = true; resolve(v); sheet.close();
      };
      input.focus();
      input.select();
    }, { onClose: () => { if (!done) resolve(null); } });
  });
}
