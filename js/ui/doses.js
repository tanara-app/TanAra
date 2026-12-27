/*
  «دارو و مکمل» (a tile of «بیشتر»): what a member takes again and again, and the alarm that rings for it.

  - App open: a full-screen alarm with a sound, until answered (startDoses checks every few seconds).
  - App closed: a push from `remind` at the minute, which the service worker sounds again and again for about
    half a minute (sw.js, `ring`), and again after 5, 10, 20 and 30 minutes until it is answered. A web page cannot
    take over a locked screen as the phone's own alarm does; this is as near as the web comes.
  When each one is due is in domain/doses.js.
*/
import * as store from '../data/store.js';
import { esc, faDigits, fa } from '../lib/fa.js';
import { iso, addDays, weekStart, range, jParts, fromJalali, J_MONTHS, faFull } from '../lib/dates.js';
import { sheet, toast, icon, confirmBox } from './dom.js';
import { enable, pushHere } from './reminders.js';
import {
  doseList, doseMarks, todayDoses, overdue, ringing, putDose, doseReport, firstDay, later, stamp, daysText,
  EVERY_DAY, WEEK_ORDER, DAY_FA, TIMES_MAX, SNOOZE_MIN, KEY_RE,
} from '../domain/doses.js';

const now = () => { const d = new Date(); return { day: iso(d), min: d.getHours() * 60 + d.getMinutes() }; };
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tehran'; } catch { return 'Asia/Tehran'; } };
const list = () => doseList(store.profile());
const marks = () => doseMarks(store.get().ai_notes);
const saveList = l => store.saveProfile({ ...store.profile(), doses: { tz: tz(), list: l } });
const bell = size => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/></svg>`;

const CAL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4M9 15l2 2 4-4"/></svg>';

// today's doses in the order they matter: late, still to come, «این بار نه», taken
export function dosesNow() {
  const l = list(), m = marks(), t = now(), late = new Set(overdue(l, m, t).map(o => o.key)), rank = o => (late.has(o.key) ? 0 : o.state === 'took' ? 3 : o.state === 'skip' ? 2 : 1);
  return todayDoses(l, m, t).map(o => ({ ...o, late: late.has(o.key) })).sort((a, b) => rank(a) - rank(b));
}
export const dosesDue = () => overdue(list(), marks(), now()).length;

export function mark(key, state, until = null) {
  store.saveNote({ key, kind: 'dose', data: { state, at: new Date().toISOString(), ...(until ? { until } : {}) } });
  hush();
}
// The notification of what was just answered here goes too.
function hush() {
  navigator.serviceWorker?.getRegistration().then(r => r?.getNotifications({ tag: 'dose' })).then(l => l?.forEach(n => n.close())).catch(() => {});
}

/* ---------------- the sound ---------------- */

let sound = null;
function startSound() {
  stopSound();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = AC ? new AC() : null;
  // a page opened without a touch may not play yet: the first touch anywhere starts it
  const wake = () => ctx?.resume().catch(() => {});
  document.addEventListener('pointerdown', wake);
  wake();
  const beep = () => {
    try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([500, 200, 500]); } catch { /* not allowed */ }
    if (ctx?.state !== 'running') return;
    [0, .18, .36, .54].forEach((at, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = 'triangle';
      o.frequency.value = i % 2 ? 1175 : 880;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(.7, t + .015);
      g.gain.exponentialRampToValueAtTime(.001, t + .17);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + .18);
    });
  };
  const first = setTimeout(beep, 60);
  const timer = setInterval(beep, 1400);
  const end = setTimeout(() => stopSound(), 120e3); // nobody there: quiet after two minutes, the screen stays
  sound = () => { clearTimeout(first); clearInterval(timer); clearTimeout(end); document.removeEventListener('pointerdown', wake); ctx?.close().catch(() => {}); try { navigator.vibrate?.(0); } catch { /* not allowed */ } };
}
function stopSound() { sound?.(); sound = null; }

/* ---------------- the alarm ---------------- */

let screen = null; // { el, sig }
function closeRing() { stopSound(); screen?.el.remove(); screen = null; }

function drawRing(items) {
  const sig = items.map(o => o.key).join();
  if (screen?.sig === sig) return;
  const fresh = !screen || items.some(o => !screen.sig.includes(o.key));
  if (!screen) {
    screen = { el: document.createElement('div') };
    screen.el.className = 'dose-ring';
    screen.el.setAttribute('role', 'alertdialog');
    screen.el.setAttribute('aria-modal', 'true');
    screen.el.setAttribute('aria-label', 'زنگ دارو و مکمل');
    document.body.appendChild(screen.el);
  }
  screen.sig = sig;
  const many = items.length > 1;
  screen.el.innerHTML = `
    <div class="dr-top"><span class="dr-bell">${bell(44)}</span><b class="dr-time">${faDigits(items[0].at)}</b></div>
    <div class="dr-items">${items.map((o, i) => `
      <div class="dr-item"><div><b>${esc(o.name)}</b>${o.amount ? `<span>${esc(o.amount)}</span>` : ''}</div>
        ${many ? `<button class="dose-tick" data-one="${i}" aria-label="${esc(o.name)} را خوردم">${icon.check}</button>` : ''}</div>`).join('')}</div>
    <div class="dr-acts">
      <button class="btn primary big block" data-took>${many ? 'همه را خوردم' : 'خوردم'}</button>
      <button class="btn big block" data-snooze>${fa(SNOOZE_MIN)} دقیقه‌ی دیگر</button>
      <button class="btn ghost block" data-skip>این بار نه</button>
    </div>`;
  const answer = (chosen, state, until) => {
    chosen.forEach(o => mark(o.key, state, until));
    check();
  };
  const q = s => screen.el.querySelector(s);
  q('[data-took]').onclick = () => answer(items, 'took');
  q('[data-snooze]').onclick = () => answer(items, 'snooze', stamp(later(now(), SNOOZE_MIN)));
  q('[data-skip]').onclick = () => answer(items, 'skip');
  screen.el.querySelectorAll('[data-one]').forEach(b => { b.onclick = () => answer([items[Number(b.dataset.one)]], 'took'); });
  if (fresh) { startSound(); q('[data-took]').focus({ preventScroll: true }); }
}

function check() {
  // behind another app or a locked screen the push rings, not this page
  if (document.visibilityState !== 'visible') { stopSound(); return; }
  const due = store.profile()?.onboarded ? ringing(list(), marks(), now()) : [];
  if (due.length) drawRing(due); else if (screen) closeRing();
}

let started = false;
export function startDoses() {
  if (started) return;
  started = true;
  store.subscribe(check);
  setInterval(check, 5000);
  document.addEventListener('visibilitychange', check);
  // a push came while the app is open: fetch first, so what was answered on another device does not ring here
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'dose') store.pull().finally(check); });
  check();
}
// The alarm is told in the member's own time: after a trip the server learns the new zone.
export function syncDoseZone() {
  const d = store.profile()?.doses;
  if (d?.list?.length && d.tz !== tz()) saveList(d.list);
}

// «خوردم» on the notification opens the app with the keys of what it was about.
export function takeFromPush(keys) {
  const good = keys.filter(k => KEY_RE.test(k));
  if (!good.length) return;
  good.forEach(k => mark(k, 'took'));
  toast('ثبت شد');
}

/* ---------------- the sheet ---------------- */

export function openDoses() {
  let off = null;
  sheet.open(body => {
    let here = null; // whether this device gets pushes: null until known
    const draw = () => {
      if (!body.isConnected && off) return;
      const l = list(), t = now(), today = todayDoses(l, marks(), t);
      body.innerHTML = `
        <div class="sheet-head"><button class="icon-btn" data-add aria-label="افزودن">${icon.plus}</button><h2>دارو و مکمل</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
        ${l.length && here === false ? `<div class="note dose-off"><strong>زنگ روی این گوشی خاموش است</strong><button class="btn primary sm" data-push>روشن کن</button></div>` : ''}
        ${!l.length ? `<div class="dose-empty">${bell(40)}<button class="btn primary" data-add>افزودن دارو یا مکمل</button></div>` : `
          ${today.length ? `<h3 class="list-h">امروز</h3><div class="dose-list">${today.map(o => `
            <div class="dose-row${o.state === 'took' ? ' done' : ''}">
              <b class="dose-at">${faDigits(o.at)}</b>
              <div class="dose-what"><b>${esc(o.name)}</b>${o.amount || o.state === 'skip' ? `<small>${o.state === 'skip' ? 'این بار نه' : esc(o.amount)}</small>` : ''}</div>
              <button class="dose-tick${o.state === 'took' ? ' on' : ''}" data-key="${esc(o.key)}" aria-pressed="${o.state === 'took'}" aria-label="${esc(o.name)}، ${faDigits(o.at)}، خوردم">${icon.check}</button>
            </div>`).join('')}</div>` : ''}
          <h3 class="list-h">برنامه</h3><div class="dose-list">${l.map(d => `
            <button class="dose-row dose-plan${d.on ? '' : ' off'}" data-edit="${esc(d.id)}">
              <div class="dose-what"><b>${esc(d.name)}</b><small>${d.on ? `${daysText(d.days)} · ${d.times.map(x => faDigits(x.at)).join('، ')}` : 'خاموش'}</small></div>${icon.chevL}
            </button>`).join('')}</div>
          <button class="btn block" data-report>${CAL} گزارش</button>`}`;
      body.querySelector('[data-report]')?.addEventListener('click', () => openReport());
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelectorAll('[data-add]').forEach(b => { b.onclick = () => openDoseForm(null, draw); });
      body.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => openDoseForm(list().find(d => d.id === b.dataset.edit), draw); });
      body.querySelectorAll('[data-key]').forEach(b => { b.onclick = () => (b.classList.contains('on') ? store.deleteNote(b.dataset.key) : mark(b.dataset.key, 'took')); });
      body.querySelector('[data-push]')?.addEventListener('click', async e => {
        e.currentTarget.disabled = true;
        try { await enable(); here = true; toast('زنگ روی این گوشی روشن شد'); } catch (err) { toast(err.message); }
        draw();
      });
    };
    off = store.subscribe(draw);
    draw();
    if (store.canPush()) pushHere().then(v => { here = v; draw(); }).catch(() => {});
  }, { tall: true, onClose: () => off?.() });
}

const ERR = { name: 'اسمش را بنویس', days: 'دست‌کم یک روز را انتخاب کن', times: 'یک ساعت اضافه کن', many_times: 'ساعت‌ها زیاد است', many: 'فهرست پر است' };

function openDoseForm(d, done) {
  let days = [...(d?.days || EVERY_DAY)], times = d ? d.times.map(t => t.at) : ['08:00'], on = d?.on ?? true;
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>${d ? esc(d.name) : 'داروی تازه'}</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <label class="field"><span>اسم</span><input name="name" maxlength="60" autocomplete="off" placeholder="مثلاً کراتین" value="${esc(d?.name || '')}"></label>
      <label class="field"><span>مقدار</span><input name="amount" maxlength="40" autocomplete="off" placeholder="مثلاً ۵ گرم" value="${esc(d?.amount || '')}"></label>
      <div class="field"><span>روزها</span><div class="dose-days">${WEEK_ORDER.map(n => `<button type="button" data-day="${n}" aria-label="${DAY_FA[n]}">${DAY_FA[n][0]}</button>`).join('')}</div></div>
      <div class="field"><span>ساعت</span><div class="dose-times"></div></div>
      ${d ? `<label class="check"><input type="checkbox" name="on" ${on ? 'checked' : ''}><span>روشن</span></label>` : ''}
      <button class="btn primary block" data-save>ذخیره</button>
      ${d ? '<button class="btn danger-ghost block" data-del>حذف</button>' : ''}`;
    const q = s => body.querySelector(s);
    const paintDays = () => body.querySelectorAll('[data-day]').forEach(b => {
      const yes = days.includes(Number(b.dataset.day));
      b.classList.toggle('on', yes);
      b.setAttribute('aria-pressed', yes);
    });
    // the phone's own clock picker, under a chip with Persian digits
    const paintTimes = () => {
      const box = q('.dose-times');
      box.innerHTML = times.map((t, i) => `<span class="dose-time"><label><b>${faDigits(t)}</b><input type="time" data-t="${i}" value="${t}" aria-label="ساعت ${fa(i + 1)}"></label>${times.length > 1 ? `<button type="button" data-rm="${i}" aria-label="حذف ساعت ${faDigits(t)}">${icon.close}</button>` : ''}</span>`).join('')
        + (times.length < TIMES_MAX ? `<button type="button" class="dose-more" data-more aria-label="یک ساعت دیگر">${icon.plus}</button>` : '');
      box.querySelectorAll('[data-t]').forEach(i => {
        i.onclick = () => { try { i.showPicker?.(); } catch { /* the field itself opens */ } };
        i.onchange = () => { if (i.value) times[Number(i.dataset.t)] = i.value.slice(0, 5); };
        i.oninput = () => { if (i.value) i.previousElementSibling.textContent = faDigits(i.value.slice(0, 5)); };
      });
      box.querySelectorAll('[data-rm]').forEach(b => { b.onclick = () => { times.splice(Number(b.dataset.rm), 1); paintTimes(); }; });
      box.querySelector('[data-more]')?.addEventListener('click', () => {
        // eight hours after the last one, or the first free hour
        const h = Number(times[times.length - 1].slice(0, 2));
        const next = [8, ...Array(24).keys()].map(k => `${String((h + k) % 24).padStart(2, '0')}:00`).find(x => !times.includes(x));
        times.push(next);
        paintTimes();
      });
    };
    paintDays();
    paintTimes();
    q('[data-close]').onclick = () => sheet.close();
    body.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => {
      const n = Number(b.dataset.day);
      days = days.includes(n) ? days.filter(x => x !== n) : [...days, n];
      paintDays();
    }; });
    q('[name=on]')?.addEventListener('change', e => { on = e.target.checked; });
    q('[data-save]').onclick = () => {
      const id = d?.id || Math.random().toString(36).slice(2, 10);
      try { saveList(putDose(list(), { id, name: q('[name=name]').value, amount: q('[name=amount]').value, days, times, on }, now())); }
      catch (e) { toast(ERR[e.code] || 'ذخیره نشد'); return; }
      sheet.close();
      done();
    };
    q('[data-del]')?.addEventListener('click', async () => {
      if (!await confirmBox(`«${esc(d.name)}» با گزارشش حذف شود؟`, 'حذف')) return;
      saveList(list().filter(x => x.id !== d.id));
      sheet.close();
      done();
    });
  });
}

/* ---------------- the report ---------------- */

// A month at a time: taken and missed, a calendar, and the doses of the day picked. Only to read: ticking is in the
// list of «امروز» (the owner, 2026-12-25). One item of the list below opens as its own sheet, on the same month.
function openReport(only = null, at = jParts(now().day)) {
  let { y, m } = at, day = now().day, off = null;
  const step = n => { m += n; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } };
  sheet.open(body => {
    const draw = () => {
      const t = now(), all = list(), one = all.find(d => d.id === only);
      const l = one ? [one] : all, mk = marks();
      const first = fromJalali(y, m, 1), next = m === 12 ? fromJalali(y + 1, 1, 1) : fromJalali(y, m + 1, 1);
      const days = range(first, addDays(next, -1));
      const r = doseReport(l, mk, days, t), start = firstDay(all) || t.day;
      // how a day went, as the shape and the word of its cell
      const cell = d => {
        const x = r.days.get(d) || [], took = x.filter(o => o.is === 'took').length, missed = x.filter(o => o.is === 'missed').length;
        // a full circle is «all taken»: a day with something still open waits
        if (!missed && took < x.length) return ['', 'هنوز مانده'];
        if (!x.length) return ['', 'بی‌برنامه'];
        return !missed ? ['took', 'خوردم'] : !took ? ['missed', 'نخوردم'] : ['some', `${fa(took)} خورده، ${fa(missed)} نخورده`];
      };
      const picked = r.days.get(day);
      const rows = !one && all.length > 1 ? all.map(d => ({ d, r: doseReport([d], mk, days, t) })).filter(x => x.r.took + x.r.missed) : [];
      body.innerHTML = `
        <div class="sheet-head"><h2>${one ? esc(one.name) : 'گزارش'}</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
        <div class="dose-month"><button class="icon-btn" data-step="-1" aria-label="ماه قبل" ${first <= start ? 'disabled' : ''}>${icon.chevR}</button>
          <b>${J_MONTHS[m - 1]} ${faDigits(y)}</b>
          <button class="icon-btn" data-step="1" aria-label="ماه بعد" ${next > t.day ? 'disabled' : ''}>${icon.chevL}</button></div>
        <div class="dose-sum"><div class="took"><i></i><b>${fa(r.took)}</b><span>خوردم</span></div><div class="missed"><i></i><b>${fa(r.missed)}</b><span>نخوردم</span></div></div>
        <div class="dose-cal"><div class="dose-week" aria-hidden="true">${WEEK_ORDER.map(n => `<small>${DAY_FA[n][0]}</small>`).join('')}</div><div class="dose-dates">${range(weekStart(first), addDays(first, -1)).map(() => '<span></span>').join('')}${days.map(d => {
          const [c, word] = cell(d);
          return `<button class="${c}${d === day ? ' on' : ''}" data-d="${d}" ${d > t.day ? 'disabled' : ''} aria-label="${faFull(d)}، ${word}">${fa(jParts(d).d)}</button>`;
        }).join('')}</div></div>
        ${picked ? `<h3 class="list-h">${faFull(day)}</h3>${picked.length ? `<div class="dose-list">${picked.map(o => `
          <div class="dose-row">
            <b class="dose-at">${faDigits(o.at)}</b>
            <div class="dose-what"><b>${esc(o.name)}</b></div>
            <span class="dose-is ${o.is}">${o.is === 'took' ? 'خوردم' : o.is === 'missed' ? 'نخوردم' : 'هنوز مانده'}</span>
          </div>`).join('')}</div>` : '<p class="muted small center">بی‌برنامه</p>'}` : ''}
        ${rows.length ? `<h3 class="list-h">${J_MONTHS[m - 1]}، هر کدام</h3><div class="dose-list">${rows.map(({ d, r: x }) => `
          <button class="dose-row dose-plan" data-only="${esc(d.id)}"><div class="dose-what"><b>${esc(d.name)}</b>
            <small>${fa(x.took)} بار خوردم · ${fa(x.missed)} بار نخوردم</small>
            <span class="dose-bar"><i style="width:${Math.round(x.took / (x.took + x.missed) * 100)}%"></i></span></div>${icon.chevL}</button>`).join('')}</div>` : ''}`;
      const q = s => body.querySelectorAll(s);
      body.querySelector('[data-close]').onclick = () => sheet.close();
      q('[data-only]').forEach(b => { b.onclick = () => openReport(b.dataset.only, { y, m }); });
      q('[data-step]').forEach(b => { b.onclick = () => { step(Number(b.dataset.step)); draw(); }; });
      q('[data-d]').forEach(b => { b.onclick = () => { day = b.dataset.d; draw(); }; });
    };
    off = store.subscribe(draw);
    draw();
  }, { tall: true, onClose: () => off?.() });
}
