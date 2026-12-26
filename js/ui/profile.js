// Profile, as tiles: the two daily targets (a tap opens recalculating and setting them by hand), the
// phase, then two square tiles for the person's own details and their motivations. App settings (reminders, appearance, today's tip, the companion, support,
// data, account) live apart in «تنظیمات», a tall sheet opened by the gear in the header.
import { openPause, pauseLine } from './pause.js';
import { openMealHours, mealHoursLine } from './mealHours.js';
import { openWeighOnly, weighOnlyLine, weighOnlyOpen } from './weighOnly.js';
import * as store from '../data/store.js';
import { effectiveTargets, clampKcal, floorFor, hasMedicalFlag, ACTIVITY, CONDITIONS, correcting, rampKcal } from '../domain/targets.js';
import { sortedWeights, logMarks } from '../domain/stats.js';
import { nextTargets } from '../domain/energy.js';
import { fa, kcal50, parseNum, esc } from '../lib/fa.js';
import { today, faDMY } from '../lib/dates.js';
import { sheet, toast, confirmBox, choose, icon } from './dom.js';
import { fieldsHtml, readFields, bindChoices, validate, medicalNoteHtml, targetsHtml } from './onboarding.js';
import { openMotivationList } from './motivation.js';
import { phaseCard, bindPhase } from './phase.js';
import { remindersLine, bindReminders } from './reminders.js';
import { openUsage } from './usage.js';
import { aiAvailable } from '../ai/hooshvareh.js';
import { THEMES, PALETTES, getTheme, setTheme, getPalette, setPalette, shownMode, getFinish, setFinish } from './theme.js';
import { earnedFinishes } from '../domain/rewards.js';
import { MODES, buddyMode, setBuddyMode, BUDDY_CHOICES, buddyKey, setBuddy, buddyName, canPick } from './mascot.js';
import { tipOn, setTipOn } from './tip.js';

let session = { email: null, signOut: null, local: true };
export const setSession = s => { session = s; };

function latestWeight() {
  const w = sortedWeights(store.get().weights);
  return w.length ? Number(w[w.length - 1].kg) : null;
}

// Recompute from the latest logged weight — and from the measured energy use once the log
// is long enough for one (see energy.js). Manual overrides are cleared.
export function recalcTargets() {
  const p = store.profile();
  const s = store.get();
  const kg = latestWeight() ?? p.targets?.baseWeight;
  const { t } = nextTargets(p, s.entries, s.weights, kg, today(), logMarks(s.ai_notes));
  store.saveProfile({ ...p, targets: { kcal: t.kcal, protein: t.protein, baseWeight: kg, computedAt: today(), tdee: t.tdee, source: t.measured ? 'measured' : 'formula' } });
  return t;
}

// Line icons for the rows, drawn like the ones in dom.js.
const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  me: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  mots: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  voice: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M9 10.5h6"/>'),
  usage: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  tip: svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/>'),
  palette: svg('<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.3 0 1.8-.9 1.4-1.9-.5-1.2.3-2.3 1.6-2.3h1.8a3.7 3.7 0 0 0 3.7-3.7c0-5-3.8-9.1-8.5-9.1z"/><circle cx="8" cy="11" r="1.1" fill="currentColor"/><circle cx="11" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor"/>'),
  data: svg('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  report: svg('<path d="M5 21V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/>'),
  scale: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 10.5a5 5 0 0 1 8 0h-8ZM12 10.5l1.2-1.8"/>'),
  pause: svg('<rect x="6.5" y="5" width="3.5" height="14" rx="1.2"/><rect x="14" y="5" width="3.5" height="14" rx="1.2"/>'),
  account: svg('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'),
  // the companions' kind: a round face with big pointed ears
  buddy: svg('<circle cx="12" cy="13" r="6"/><path d="M6.6 11 2.5 7.5l5 1M17.4 11l4.1-3.5-5 1"/><circle cx="10" cy="12.5" r=".9" fill="currentColor"/><circle cx="14" cy="12.5" r=".9" fill="currentColor"/><path d="M10.6 15.4c.8.6 2 .6 2.8 0"/>'),
};
const COG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const appearanceLine = () => `${PALETTES.find(t => t.value === getPalette()).label} · ${THEMES.find(t => t.value === getTheme()).label}`;
const row = (attr, ic, title, sub) => `<button class="set-row" ${attr}><i class="set-ic">${ICON[ic]}</i><span class="grow"><b>${title}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span>${icon.chevL}</button>`;
const group = (title, rows) => `<h2 class="set-h">${title}</h2><section class="card set-list">${rows}</section>`;

export function renderProfile(root) {
  const s = store.get();
  const p = store.profile();
  const eff = effectiveTargets(p);
  const st = store.syncStatus;

  root.innerHTML = `
    <header class="page-head head-row"><h1>نمایه</h1><button class="icon-btn" data-settings aria-label="تنظیمات">${COG}</button></header>

    <button class="card targets-card" data-targets aria-label="هدف‌های روزانه">
      <h2 class="card-h">هدف‌های روزانه</h2>
      <div class="targets">
        <div class="tile big"><span>کالری</span><b>${kcal50(eff.kcal)}</b><small>${correcting(p) ? 'اصلاح کوتاه' : rampKcal(p) ? 'رو به نگهداری' : eff.phase !== 'loss' ? 'سطح نگهداری' : p.targets?.manualKcal ? 'دستی' : p.targets?.source === 'measured' ? 'از مصرف واقعی بدنت' : 'محاسبه‌شده'}</small></div>
        <div class="tile big"><span>${eff.proteinMax ? 'پروتئین (حداکثر، برای کلیه)' : 'پروتئین'}</span><b>${fa(eff.protein)}</b><small>گرم${p.targets?.manualProtein ? ' · دستی' : ''}</small></div>
      </div>
    </button>

    ${phaseCard()}

    <div class="me-grid">
      <button class="card me-tile" data-edit><i class="set-ic">${ICON.me}</i><b>اطلاعات من</b><small class="muted">${fa(p.age)} ساله · قد ${fa(p.heightCm, 1)}</small></button>
      <button class="card me-tile" data-mots><i class="set-ic">${ICON.mots}</i><b>انگیزه‌ها</b><small class="muted">${s.motivations.length ? `${fa(s.motivations.length)} مورد` : 'هنوز خالی'}</small></button>
    </div>`;

  root.querySelector('[data-targets]').onclick = () => openTargets(p);
  root.querySelector('[data-edit]').onclick = () => openEdit(p);
  root.querySelector('[data-mots]').onclick = () => openMotivationList();
  bindPhase(root);
  root.querySelector('[data-settings]').onclick = openSettings;
}

// «تنظیمات»: everything about the app rather than the person. Redrawn whenever a sheet opened
// from it closes, so a row's second line (reminders, appearance…) is never stale.
function openSettings() {
  sheet.open(body => {
    const draw = () => {
      const st = store.syncStatus;
      body.innerHTML = `
        <div class="sheet-head"><h2>تنظیمات</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
        ${group('عمومی', `
          ${row('data-reminders', 'bell', 'یادآورها', remindersLine())}
          ${row('data-meal-hours', 'clock', 'ساعت وعده‌ها', mealHoursLine())}
          ${row('data-pause', 'pause', 'مکث', pauseLine())}
          ${weighOnlyOpen() ? row('data-weigh-only', 'scale', 'فقط وزن', weighOnlyLine()) : ''}
          ${row('data-look', 'palette', 'ظاهر', appearanceLine())}
          ${row('data-tip', 'tip', 'نکته‌ی روز', tipOn() ? 'روشن' : 'خاموش')}`)}
        ${group('همراه', `
          ${canPick() ? row('data-buddy', 'buddy', 'شخصیت', buddyName()) : ''}
          ${row('data-mascot', 'voice', 'جمله‌ها و صدا', MODES.find(m => m.value === buddyMode()).label)}`)}
        ${aiAvailable() ? group('هوشواره', row('data-usage', 'usage', 'مصرف هوشواره', 'هزینه‌ی هر ماه')) : ''}
        ${group('حساب و داده‌ها', `
          ${row('data-data', 'data', 'داده‌ها و پشتیبان', 'خروجی و برگرداندن')}
          ${row('data-account', 'account', 'حساب', session.local ? 'حالت آزمایشی محلی' : `${esc(session.email || '')}${st.pending ? ` · ${fa(st.pending)} تغییر در صف` : ''}`)}`)}
        <p class="muted small center">تن‌آرا · نسخه‌ی ۱</p>`;
      body.querySelector('[data-close]').onclick = () => sheet.close();
      bindReminders(body);
      body.querySelector('[data-meal-hours]').onclick = openMealHours;
      body.querySelector('[data-pause]').onclick = () => openPause();
      body.querySelector('[data-weigh-only]')?.addEventListener('click', openWeighOnly);
      body.querySelector('[data-look]').onclick = openAppearance;
      body.querySelector('[data-tip]').onclick = async () => {
        const v = await choose('نکته‌ی روز', [{ value: 'on', label: 'روشن' }, { value: 'off', label: 'خاموش' }], tipOn() ? 'on' : 'off');
        if (v) setTipOn(v === 'on');
      };
      body.querySelector('[data-mascot]').onclick = async () => {
        const v = await choose('جمله‌ها و صدا', MODES, buddyMode());
        if (v) setBuddyMode(v);
      };
      // a companion earned in «جوایز» (PFEFFERDINGER.md)
      body.querySelector('[data-buddy]')?.addEventListener('click', async () => {
        const v = await choose('شخصیت', BUDDY_CHOICES, buddyKey());
        if (v) setBuddy(v);
      });
      body.querySelector('[data-usage]')?.addEventListener('click', openUsage);
      body.querySelector('[data-data]').onclick = openData;
      body.querySelector('[data-account]').onclick = openAccount;
    };
    draw();
    // a sheet opened from here has closed: redraw the lines under the rows
    const watch = new MutationObserver(muts => {
      if (!body.isConnected) return watch.disconnect();
      if (muts.some(m => [...m.removedNodes].some(n => n.classList?.contains('sheet-wrap')))) draw();
    });
    watch.observe(document.body, { childList: true });
  }, { tall: true });
}

// «ظاهر»: the colour theme as swatches (drawn in the mode on screen) and light/dark as one switch.
function openAppearance() {
  sheet.open(body => {
    const draw = () => {
      const pal = getPalette(), mode = getTheme(), on = shownMode();
      // finishes earned in «جوایز» (none: no row); «ساده» is the app without one
      const fins = earnedFinishes(store.profile()?.rewards), fin = getFinish();
      body.innerHTML = `
        <div class="sheet-head"><h2>ظاهر</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
        <div class="stack">
          <div class="look-list" role="radiogroup" aria-label="تم رنگی">${PALETTES.map(x => {
            const [bg, a, b] = x.sw[on];
            return `<button type="button" class="look${x.value === pal ? ' on' : ''}" role="radio" aria-checked="${x.value === pal}" data-pal="${x.value}">
              <span class="look-sw" style="background:${bg}"><i style="background:${a}"></i><i style="background:${b}"></i></span>
              <span class="grow"><b>${x.label}</b><small class="muted">${x.hint}</small></span>
              ${x.value === pal ? icon.check : ''}
            </button>`;
          }).join('')}</div>
          ${fins.length ? `<div class="field"><span class="muted small">پوسته</span>
            <div class="seg" data-fin><button type="button" data-v="" class="${fin ? '' : 'on'}">ساده</button>${fins.map(f => `<button type="button" data-v="${f.key}" class="${fin === f.key ? 'on' : ''}">${f.name}</button>`).join('')}</div>
          </div>` : ''}
          <div class="field"><span class="muted small">روشن یا تیره</span>
            <div class="seg" data-mode>${THEMES.map(t => `<button type="button" data-v="${t.value}" class="${t.value === mode ? 'on' : ''}">${t.value === 'auto' ? 'خودکار' : t.label}</button>`).join('')}</div>
          </div>
        </div>`;
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelectorAll('[data-pal]').forEach(b => b.onclick = () => { setPalette(b.dataset.pal); draw(); });
      body.querySelectorAll('[data-mode] button').forEach(b => b.onclick = () => { setTheme(b.dataset.v); draw(); });
      body.querySelectorAll('[data-fin] button').forEach(b => b.onclick = () => { setFinish(b.dataset.v || null); draw(); });
    };
    draw();
  });
}

function openData() {
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>داده‌ها و پشتیبان</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <div class="stack">
        <p class="muted small">یک فایل از همه‌ی داده‌ها بگیر و جایی نگه دار. با وارد کردن همان فایل، همه چیز برمی‌گردد.</p>
        <button class="btn block" data-export>گرفتن خروجی</button>
        <label class="btn block file-btn">وارد کردن فایل<input type="file" accept="application/json,.json" hidden data-import></label>
        <button class="btn block" data-defaults>بازگرداندن غذاهای پیش‌فرض</button>
      </div>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelector('[data-export]').onclick = doExport;
    body.querySelector('[data-import]').onchange = async e => { if (await doImport(e.target)) sheet.close(); };
    body.querySelector('[data-defaults]').onclick = () => {
      const n = store.restoreDefaultFoods();
      toast(n ? `${fa(n)} غذا برگشت` : 'همه‌ی غذاهای پیش‌فرض در بانک هست');
    };
  });
}

function openAccount() {
  const st = store.syncStatus;
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>حساب</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <div class="stack">
        ${session.local
          ? '<p class="muted small">حالت آزمایشی محلی — داده‌ها فقط روی همین مرورگر است.</p>'
          : `<p>${esc(session.email || '')}</p>
             <p class="muted small">${st.pending ? `${fa(st.pending)} تغییر در صف ارسال به سرور` : 'همه چیز روی سرور ذخیره شده'}${st.error ? ` · ${esc(st.error)}` : ''}</p>
             <button class="btn block" data-signout>خروج از حساب</button>`}
      </div>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelector('[data-signout]')?.addEventListener('click', async () => {
      if (store.syncStatus.pending && !(await confirmBox('هنوز چند تغییر به سرور نرسیده و با خروج از دست می‌رود. خارج می‌شوید؟', 'خروج'))) return;
      sheet.closeAll();
      session.signOut?.();
    });
  });
}

// «هدف‌های روزانه»: when they were last worked out, and the two ways to change them.
function openTargets(p) {
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>هدف‌های روزانه</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <p class="muted small">آخرین محاسبه با وزن ${fa(p.targets?.baseWeight, 1)} کیلو${p.targets?.computedAt ? `، ${faDMY(p.targets.computedAt)}` : ''}.</p>
      <div class="row gap mt">
        <button class="btn grow" data-recalc>محاسبه‌ی دوباره</button>
        <button class="btn grow" data-manual>تنظیم دستی</button>
      </div>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelector('[data-recalc]').onclick = async () => {
      const msg = p.targets?.manualKcal || p.targets?.manualProtein
        ? 'هدف‌ها با آخرین وزن دوباره حساب شوند؟ تنظیم دستی پاک می‌شود.' : 'هدف‌ها با آخرین وزن دوباره حساب شوند؟';
      if (await confirmBox(msg, 'حساب کن')) { recalcTargets(); sheet.close(); toast('هدف‌ها به‌روز شد'); }
    };
    body.querySelector('[data-manual]').onclick = () => { sheet.close(); openManual(p); };
  });
}

function openManual(p) {
  const floor = floorFor(p);
  const eff = effectiveTargets(p);
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>تنظیم دستی هدف</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <form class="stack" novalidate>
        <label class="field"><span>کالری روزانه</span><input name="kcal" inputmode="numeric" value="${fa(eff.kcal)}"></label>
        <p class="muted small">کمتر از ${fa(floor)} کالری تنظیم نمی‌شود؛ این حداقل ایمن است.</p>
        <label class="field"><span>پروتئین روزانه (گرم)</span><input name="protein" inputmode="numeric" value="${fa(eff.protein)}"></label>
        <button class="btn primary block big">ذخیره</button>
      </form>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const F = e.target.elements;
      const k = parseNum(F.kcal.value);
      const pr = parseNum(F.protein.value);
      if (!(k > 0) || !(pr > 0)) return toast('عددها را درست وارد کنید');
      const kcal = clampKcal(p, k);
      store.saveProfile({ ...p, targets: { ...p.targets, manualKcal: kcal, manualProtein: Math.round(pr) } });
      sheet.close();
      toast(kcal > k ? `روی حداقل ایمن (${fa(kcal)}) گذاشته شد` : 'ذخیره شد');
    };
  });
}

function openEdit(p) {
  const d = structuredClone(p);
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>ویرایش اطلاعات</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <form class="stack" novalidate>
        ${fieldsHtml.basics(d)}
        ${fieldsHtml.body(d, false, false)}
        <h3 class="list-h">فعالیت</h3>${fieldsHtml.activity(d)}
        <h3 class="list-h">سلامت</h3>${fieldsHtml.health(d)}
        ${fieldsHtml.ed(d)}
        <p class="err" hidden></p>
        <button class="btn primary block big">ذخیره و محاسبه‌ی دوباره</button>
      </form>`;
    const form = body.querySelector('form');
    bindChoices(form, d);
    body.querySelector('[data-close]').onclick = () => sheet.close();
    form.onsubmit = e => {
      e.preventDefault();
      readFields(form, d);
      const err = validate(d, false);
      if (err) { const el = form.querySelector('.err'); el.textContent = err; el.hidden = false; return; }
      const { weightKg, ...clean } = d;
      // the health list they just saw has «سنگ کلیه» apart from reduced kidney function
      store.saveProfile({ ...clean, kidneyAsked: true, glucoseMedsAsked: true, pregnancy: clean.sex === 'female' ? clean.pregnancy || 'no' : null });
      const t = recalcTargets();
      sheet.close();
      if (hasMedicalFlag(clean) && !hasMedicalFlag(p)) {
        sheet.open(b => {
          b.innerHTML = `${medicalNoteHtml()}${targetsHtml(t)}<button class="btn primary block" data-ok>باشه</button>`;
          b.querySelector('[data-ok]').onclick = () => sheet.close();
        });
      } else toast('ذخیره شد');
    };
  }, { tall: true });
}

function doExport() {
  const data = store.exportData();
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tanara-${today()}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('فایل خروجی ساخته شد');
}

async function doImport(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { return toast('فایل خوانده نشد'); }
  const err = store.validateImport(obj);
  if (err) return toast(err);
  const n = obj.data.entries.length;
  if (!(await confirmBox(`همه‌ی داده‌های فعلی با محتوای این فایل (${fa(n)} ثبت غذا، ${fa(obj.data.weights.length)} وزن) جایگزین می‌شود. ادامه می‌دهید؟`, 'جایگزین کن'))) return;
  store.importData(obj);
  toast('داده‌ها برگشت');
  return true;
}
