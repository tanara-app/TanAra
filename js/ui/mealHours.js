/*
  «ساعت وعده‌ها» (a sheet from «تنظیمات»; the owner chose «الف», the list, of three mockups, 2026-12-26): when the member
  usually eats each main meal. The turns of the day follow from them (domain/meals.js), and with them how the
  calories left are shared (SAHM.md). Saved as soon as the three are in the order of the day; until then the ones out
  of place are red and the last good hours stand.
*/
import * as store from '../data/store.js';
import { MEALS5, MAIN3, DEFAULT_MEAL_HOURS, mealHoursOf, misplaced } from '../domain/meals.js';
import { faDigits } from '../lib/fa.js';
import { sheet, toast, icon } from './dom.js';

const hours = () => mealHoursOf(store.profile()) || DEFAULT_MEAL_HOURS;
export const mealHoursLine = () => MAIN3.map(m => faDigits(hours()[m])).join(' · ');

export function openMealHours() {
  const draft = { ...hours() };
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>ساعت وعده‌ها</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <div class="card meal-hours">${MAIN3.map(m => `<div class="mh-row"><span>${MEALS5[m]}</span>
        <span class="dose-time"><label><b>${faDigits(draft[m])}</b><input type="time" data-m="${m}" value="${draft[m]}" aria-label="ساعت ${MEALS5[m]}"></label></span></div>`).join('')}</div>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelectorAll('[data-m]').forEach(i => {
      i.onclick = () => { try { i.showPicker?.(); } catch { /* the field itself opens */ } };
      i.oninput = () => { if (i.value) i.previousElementSibling.textContent = faDigits(i.value.slice(0, 5)); };
      i.onchange = () => {
        if (!i.value) { i.value = draft[i.dataset.m]; return; }
        draft[i.dataset.m] = i.value.slice(0, 5);
        const bad = misplaced(draft);
        body.querySelectorAll('[data-m]').forEach(x => x.closest('.dose-time').classList.toggle('bad', bad.includes(x.dataset.m)));
        if (!bad.length) store.saveProfile({ ...store.profile(), mealHours: { ...draft } });
        else toast('ساعت‌ها باید به ترتیب صبحانه، ناهار و شام باشند');
      };
    });
  });
}
