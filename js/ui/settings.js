/*
  «تنظیمات» (in «من») and what lies under it: everything about the app rather than the person. «یادآورها» is in reminders.js,
  «ساعت وعده‌ها» in mealHours.js, «مصرف هوشواره» in usage.js.
*/
import * as store from '../data/store.js';
import { aiAvailable } from '../ai/hooshvareh.js';
import { earnedFinishes } from '../domain/rewards.js';
import { fa, esc } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { toast, confirmBox } from './dom.js';
import { act, acts, err, go, head, ic, paint, radio, row, seg, tog } from './kit.js';
import { getSession } from './account.js';
import { pickFiles } from './feedback.js';
import { BUDDIES } from './buddies.js';
import { canPick, buddyKey, setBuddy, buddyName, BUDDY_CHOICES, MODES, buddyMode, setBuddyMode } from './mascot.js';
import { hoursPage, mealHoursLine } from './mealHours.js';
import { remindPage, remindersOn } from './reminders.js';
import { PALETTES, THEMES, getTheme, setTheme, getPalette, setPalette, getFinish, setFinish } from './theme.js';
import { tipOn, setTipOn } from './tip.js';
import { usagePage } from './usage.js';

// «خودکار (مثل گوشی)» → «خودکار»
const modeName = t => t.label.split(' ')[0];

function settingsPage(root) {
  const st = store.syncStatus;
  paint(root, `${head('تنظیمات')}<div class="list one-col">${row(ic.bell, 'یادآورها', { v: remindersOn() ? 'روشن' : 'خاموش', a: go('remind') })}${row(ic.clock, 'ساعت وعده‌ها', { v: mealHoursLine(), a: go('hours') })}${row(ic.sun2, 'ظاهر', { v: `${PALETTES.find(x => x.value === getPalette()).label}، ${modeName(THEMES.find(x => x.value === getTheme()))}`, a: go('look') })}${row(ic.smile, 'همراه', { v: buddyMode() === 'off' ? 'خاموش' : buddyName(), a: go('buddy') })}${row(ic.me, 'حساب', { v: getSession().local ? 'آزمایشی محلی' : st.pending ? `${fa(st.pending)} تغییر در صف` : 'ذخیره‌شده', a: go('account') })}</div>`);
  acts(root);
}

/* ---------------- «ظاهر»: colour, light or dark, and the finishes earned in «جوایز» ---------------- */

const MODE_ICON = { auto: ic.half, light: ic.sun2, dark: ic.moon }, FIN_ICON = { parniyan: ic.cloth, shab: ic.stars };
function lookPage(root) {
  const fins = earnedFinishes(store.profile()?.rewards), fin = getFinish() || '', pal = getPalette();
  // one strip a choice: its name, what is chosen, and a key of three; the icons carry their names for a screen reader
  const strip = (name, title, xs, on) => `<div class="plate look"><span class="grow">${title}<small>${xs.find(x => x[0] === on)[1]}</small></span>${seg(name, xs.map(([v, t, icon]) => [v, `${icon}<span class="sr">${t}</span>`]), on, title)}</div>`;
  paint(root, `${head('ظاهر')}<div class="one-col stack">${strip('pal', 'رنگ', PALETTES.map(x => [x.value, x.label, `<i class="hue sw ${x.value}"></i>`]), pal)}${strip('mode', 'روشنایی', THEMES.map(t => [t.value, modeName(t), MODE_ICON[t.value]]), getTheme())}${fins.length ? strip('fin', 'پوسته', [['', 'ساده', ic.square], ...fins.map(f => [f.key, f.name, FIN_ICON[f.key]])], fins.some(f => f.key === fin) ? fin : '') : ''}</div>`);
  const set = fn => d => { fn(d.v); lookPage(root); };
  acts(root, { pal: set(setPalette), mode: set(setTheme), fin: set(v => setFinish(v || null)) });
}

/* ---------------- «همراه»: who speaks, how, and the tip of the day ---------------- */

function buddyPage(root) {
  paint(root, `${head('همراه')}<div class="one-col stack">${canPick() ? `<div class="faces" role="radiogroup" aria-label="شخصیت">${BUDDY_CHOICES.map(b => `<button class="plate tile" role="radio" aria-checked="${b.value === buddyKey()}" ${act('who', { v: b.value })}><img class="face" src="${BUDDIES[b.value].img}/happy.webp" alt="">${b.label}<span class="ck">${ic.check}</span></button>`).join('')}</div>` : ''}
    <h2 class="h">جمله‌ها و صدا</h2><div class="list" role="radiogroup" aria-label="جمله‌ها و صدا">${MODES.map(m => radio(m.value === buddyMode(), m.label, act('voice', { v: m.value }))).join('')}</div><div class="list">${tog(tipOn(), 'نکته‌ی روز', act('tip'))}</div></div>`);
  acts(root, {
    who: d => { setBuddy(d.v); buddyPage(root); },
    voice: d => { setBuddyMode(d.v); buddyPage(root); },
    tip: () => setTipOn(!tipOn()),
  });
}

/* ---------------- «حساب»: who is signed in, and the data as a file ---------------- */

let badFile = '';
function accountPage(root, arg, fresh) {
  if (fresh) badFile = '';
  const st = store.syncStatus, me = getSession();
  const who = me.local ? '<div class="lrow">' + ic.me + '<span class="grow">حالت آزمایشی محلی<small>داده‌ها فقط روی همین مرورگر است.</small></span></div>'
    : `<div class="lrow">${ic.me}<span class="grow"><bdi dir="ltr" class="mail">${esc(me.email || '')}</bdi><small>${st.pending ? `${fa(st.pending)} تغییر در صف ارسال به سرور` : 'همه چیز روی سرور ذخیره شده'}${st.error ? ` · ${esc(st.error)}` : ''}</small></span></div>`;
  paint(root, `${head('حساب')}<div class="one-col stack">${who}<div class="list">${aiAvailable() ? row(ic.spark, 'مصرف هوشواره', { a: go('usage') }) : ''}${row(ic.upl, 'گرفتن خروجی', { a: act('export') })}${row(ic.down, 'وارد کردن فایل', { a: act('import') })}${badFile ? `<div class="sublist">${err(badFile)}</div>` : ''}${row(ic.bowl, 'بازگرداندن غذاهای پیش‌فرض', { a: act('defaults') })}${me.local ? '' : row(ic.logout, 'خروج از حساب', { a: act('out') })}</div><p class="sub2 c">تن‌آرا · نسخه‌ی ۱</p></div>`);
  const bad = t => { badFile = t; accountPage(root); };
  acts(root, {
    export: doExport,
    import: () => pickFiles('application/json,.json', false, async ([file]) => {
      let obj;
      try { obj = JSON.parse(await file.text()); } catch { bad('فایل خوانده نشد'); return; }
      const wrong = store.validateImport(obj);
      if (wrong) { bad(wrong); return; }
      if (badFile) bad('');
      if (!(await confirmBox(`همه‌ی داده‌های فعلی با محتوای این فایل (${fa(obj.data.entries.length)} ثبت غذا، ${fa(obj.data.weights.length)} وزن) جایگزین می‌شود. ادامه می‌دهید؟`, 'جایگزین کن'))) return;
      store.importData(obj);
      toast('داده‌ها برگشت');
    }),
    defaults: () => { const n = store.restoreDefaultFoods(); toast(n ? `${fa(n)} غذا برگشت` : 'همه‌ی غذاهای پیش‌فرض در بانک هست'); },
    out: async () => {
      if (store.syncStatus.pending && !(await confirmBox('هنوز چند تغییر به سرور نرسیده و با خروج از دست می‌رود. خارج می‌شوید؟', 'خروج'))) return;
      me.signOut?.();
    },
  });
}

function doExport() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(store.exportData(), null, 1)], { type: 'application/json' }));
  a.download = `tanara-${today()}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('فایل خروجی ساخته شد');
}

export const pages = { settings: settingsPage, remind: remindPage, hours: hoursPage, look: lookPage, buddy: buddyPage, account: accountPage, usage: usagePage };
