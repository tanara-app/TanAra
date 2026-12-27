// «نکته‌ی امروز» on «امروز»: one tip a day from the fixed list (TIPS.md → js/data/tips.js), the same
// for the whole family (js/domain/tips.js), with no AI and nothing to wait for. Its title is a line on «امروز»
// (today.js) that opens the text. Whoever doesn't want it turns it off in «تنظیمات» (profile.tipOff).
import * as store from '../data/store.js';
import { TIPS } from '../data/tips.js';
import { tipOfDay } from '../domain/tips.js';
import { today } from '../lib/dates.js';
import { esc } from '../lib/fa.js';
import { sheet, frame } from './dom.js';

export const tipOn = () => !store.profile()?.tipOff;
export const setTipOn = on => store.saveProfile({ ...store.profile(), tipOff: !on });

export const tipToday = () => (tipOn() && tipOfDay(TIPS, store.profile(), today())) || null;
export const openTip = t => sheet.open(el => { el.innerHTML = frame('نکته‌ی امروز', `<h3 class="tt">${esc(t.title)}</h3><p class="txt">${esc(t.body)}</p>`); });
