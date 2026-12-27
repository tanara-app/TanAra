/*
  «ساعت وعده‌ها» (in «تنظیمات»): when the member usually eats each main meal. The turns of the day follow from them (domain/meals.js),
  and with them how the calories left are shared (SAHM.md). Saved as soon as the three are in the order of the day; until then the ones
  out of place are marked and the last good hours stand.
*/
import * as store from '../data/store.js';
import { MEALS5, MAIN3, DEFAULT_MEAL_HOURS, mealHoursOf, misplaced } from '../domain/meals.js';
import { esc, faDigits } from '../lib/fa.js';
import { act, acts, err, head, paint, row } from './kit.js';
import { pickTime } from './pickTime.js';

const hours = () => mealHoursOf(store.profile()) || DEFAULT_MEAL_HOURS;
export const mealHoursLine = () => MAIN3.map(m => esc(faDigits(hours()[m]))).join('، ');

let draft = null; // hours not in order yet
export function hoursPage(root, arg, fresh) {
  if (fresh) draft = null;
  const now = draft || hours(), bad = misplaced(now);
  paint(root, `${head('ساعت وعده‌ها')}<div class="one-col stack"><div class="list">${MAIN3.map(m => row('', MEALS5[m], { v: `<b class="${bad.includes(m) ? 'amb' : ''}">${bad.includes(m) ? '▲ ' : ''}${esc(faDigits(now[m]))}</b>`, a: act('time', { m }) })).join('')}</div>${bad.length ? err('ساعت‌ها باید به ترتیب صبحانه، ناهار و شام باشند') : ''}</div>`);
  acts(root, {
    time: async d => {
      const at = await pickTime(now[d.m], MEALS5[d.m]);
      if (!at) return;
      const next = { ...now, [d.m]: at }, ok = !misplaced(next).length;
      draft = ok ? null : next;
      if (ok) store.saveProfile({ ...store.profile(), mealHours: next });
      else hoursPage(root);
    },
  });
}
