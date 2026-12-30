/*
  «دارو و مکمل» (from «بدن»): what a member takes again and again, and the alarm that rings for it.

  - App open: a full-screen alarm with a sound, until answered (startDoses checks every few seconds).
  - App closed: a push from `remind` at the minute, which the service worker sounds again and again for about
    half a minute (sw.js, `ring`), and again after 5, 10, 20 and 30 minutes until it is answered. A web page cannot
    take over a locked screen as the phone's own alarm does; this is as near as the web comes.
  When each one is due is in domain/doses.js.
*/
import * as store from '../data/store.js';
import { esc, faDigits, fa } from '../lib/fa.js';
import { iso, addDays, weekStart, range, jParts, fromJalali, J_MONTHS, faDM, faFull } from '../lib/dates.js';
import { sheet, toast, frame, confirmBox, settleInert } from './dom.js';
import { ic, act, acts, go, paint, head, rk, row, empty, cta, btn, fld, err, check as tickRow, tog } from './kit.js';
import { back } from './nav.js';
import { pickTime } from './pickTime.js';
import { days7 } from './rest.js';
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

let ring = null; // { el, sig, off }: off = the ones they took the tick from («همین ۲ را خوردم»)
function closeRing() {
  stopSound();
  if (!ring) return;
  const { el, from } = ring;
  el.remove();
  ring = null;
  settleInert();
  if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true });
}

function drawRing(items) {
  const sig = items.map(o => o.key).join();
  if (ring?.sig === sig) return;
  const fresh = !ring || items.some(o => !ring.sig.includes(o.key));
  if (!ring) {
    ring = { el: document.createElement('div'), on: new Set(), from: document.activeElement };
    ring.el.className = 'fullp alarm';
    ring.el.setAttribute('role', 'alertdialog');
    ring.el.setAttribute('aria-label', 'زنگ دارو و مکمل');
    document.body.appendChild(ring.el);
    settleInert();
  }
  ring.sig = sig;
  const el = ring.el, many = items.length > 1;
  // several at once: all of them with one touch, or only the ones ticked
  const draw = () => {
    const n = items.filter(o => ring.on.has(o.key)).length;
    paint(el, `<div class="fill"><b class="at">${esc(faDigits(items[0].at))}</b>${many ? `<div class="list">${items.map(o => tickRow(ring.on.has(o.key), esc(o.name), act('one', { k: o.key }), { s: esc(o.amount || '') })).join('')}</div>` : `<h1>${esc(items[0].name)}</h1>${items[0].amount ? `<p class="mutd">${esc(items[0].amount)}</p>` : ''}`}
      <div class="ring-w"><button class="take" ${act('took')}>${ic.check}${many ? (n && n < items.length ? `همین ${fa(n)} را خوردم` : 'همه را خوردم') : 'خوردم'}</button></div></div>
      <div class="end-row">${btn('این بار نه', act('skip'))}${btn(`${fa(SNOOZE_MIN)} دقیقه‌ی دیگر`, act('snooze'))}</div>`);
  };
  const some = () => { const xs = items.filter(o => ring.on.has(o.key)); return xs.length ? xs : items; };
  const answer = (chosen, state, until) => { chosen.forEach(o => mark(o.key, state, until)); check(); };
  acts(el, {
    one: d => { if (!ring.on.delete(d.k)) ring.on.add(d.k); draw(); },
    took: () => answer(some(), 'took'),
    snooze: () => answer(items, 'snooze', stamp(later(now(), SNOOZE_MIN))),
    skip: () => answer(items, 'skip'),
  });
  draw();
  if (fresh) { startSound(); el.querySelector('.take').focus({ preventScroll: true }); }
}

function check() {
  // behind another app or a locked screen the push rings, not this page
  if (document.visibilityState !== 'visible') { stopSound(); return; }
  const due = store.profile()?.onboarded ? ringing(list(), marks(), now()) : [];
  if (due.length) drawRing(due); else if (ring) closeRing();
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

/* ---------------- «دارو و مکمل»: the list ---------------- */

let here = null; // whether this device gets pushes: null until known
const redraw = () => window.dispatchEvent(new Event('tanara:redraw'));

function meds(view, arg, fresh) {
  const l = list(), when = d => (d.on ? `${daysText(d.days)} · ${d.times.map(x => esc(faDigits(x.at))).join('، ')}` : 'خاموش');
  // asked again until known: the first medicine is added after the page has opened
  if ((fresh || here === null) && l.length && store.canPush()) pushHere().then(v => { if (v !== here) { here = v; redraw(); } }).catch(() => {});
  paint(view, `${head('دارو و مکمل', { end: l.length ? rk(ic.cal, 'گزارش', go('medreport')) : '' })}<div class="one-col stack">${!l.length ? empty(ic.pill, '', cta('افزودن دارو یا مکمل', act('edit'))) : `${here === false
    ? `<section class="plate"><div class="lrow">${ic.bell}<span class="grow">زنگ روی این دستگاه خاموش است</span><button class="chip" ${act('push')}>روشن کن</button></div></section>` : ''}
    ${cta(`${ic.plus}دارو`, act('edit'))}<div class="list">${l.map(d => row(d.on ? ic.pill : ic.pause, esc(d.name), { s: when(d), a: act('edit', { id: d.id }), cls: d.on ? '' : 'off' })).join('')}</div>`}</div>`);
  acts(view, {
    edit: d => openDoseForm(d.id ? list().find(x => x.id === d.id) : null),
    push: async (d, b) => {
      b.disabled = true;
      try { await enable(); here = true; toast('زنگ روی این دستگاه روشن شد'); } catch (e) { toast(e.message); }
      redraw();
    },
  });
}

/* ---------------- one of them ---------------- */

const ERR = { name: 'اسمش را بنویس', days: 'دست‌کم یک روز را انتخاب کن', times: 'یک ساعت اضافه کن', many_times: 'ساعت‌ها زیاد است', many: 'فهرست پر است' };

export function openDoseForm(d = null) {
  let name = d?.name || '', amount = d?.amount || '', days = [...(d?.days || EVERY_DAY)], times = d ? d.times.map(t => t.at) : ['08:00'], on = d?.on ?? true, left = false;
  sheet.open((el, ctx) => {
    const draw = () => paint(el, frame(d ? esc(d.name) : 'داروی تازه', `${fld('اسم', 'name', name, { ph: 'مثلاً کراتین', max: 60, bad: left && !name.trim() ? ERR.name : '' })}${fld('مقدار', 'amount', amount, { ph: 'مثلاً ۵ گرم', max: 40 })}
      <div class="f"><span>روزها</span>${days7('day', days, false)}${err(days.length ? '' : ERR.days)}</div>
      <div class="f"><span>ساعت</span><div class="chips">${times.map((t, i) => `<span class="chip two"><button type="button" ${act('time', { i })} aria-label="ساعت ${esc(faDigits(t))}، تغییر">${esc(faDigits(t))}</button>${times.length > 1 ? `<button type="button" class="xx" ${act('drop', { i })} aria-label="برداشتن ${esc(faDigits(t))}">${ic.x}</button>` : ''}</span>`).join('')}${times.length < TIMES_MAX ? `<button type="button" class="chip" ${act('more')} aria-label="یک ساعت دیگر">${ic.plus}</button>` : ''}</div></div>
      ${d ? `<div class="list">${tog(on, 'روشن', act('on'))}</div>` : ''}`, cta('ذخیره', act('save'), !name.trim() || !days.length), { end: d ? rk(ic.trash, 'حذف', act('del')) : '' }));
    acts(el, {
      day: x => { const n = Number(x.v); days = days.includes(n) ? days.filter(y => y !== n) : [...days, n]; draw(); },
      time: async x => { const i = Number(x.i), t = await pickTime(times[i]); if (t) { ctx.dirty = true; times[i] = t; times = [...new Set(times)].sort(); draw(); } },
      drop: x => { times.splice(Number(x.i), 1); draw(); },
      more: () => {
        ctx.dirty = true;
        // eight hours after the last one, or the first free hour
        const h = Number(times[times.length - 1].slice(0, 2));
        times.push([8, ...Array(24).keys()].map(k => `${String((h + k) % 24).padStart(2, '0')}:00`).find(x => !times.includes(x)));
        draw();
      },
      on: () => { on = !on; draw(); },
      save: () => {
        const id = d?.id || Math.random().toString(36).slice(2, 10);
        try { saveList(putDose(list(), { id, name, amount, days, times, on }, now())); } catch (e) { toast(ERR[e.code] || 'ذخیره نشد'); return; }
        sheet.close();
        toast('ذخیره شد');
      },
      del: async () => {
        if (!await confirmBox(`«${esc(d.name)}» با گزارشش حذف شود؟`, 'حذف')) return;
        saveList(list().filter(x => x.id !== d.id));
        sheet.close();
        toast('حذف شد');
      },
    }, { name: v => { name = v; left = left || !!v; draw(); }, amount: v => { amount = v; } });
    draw();
  }, { tall: true, form: true });
}

/* ---------------- the report ---------------- */

// A month at a time: a calendar with how each day went, taken and missed, and the doses of the day picked. Only to read: ticking is
// on «امروز» (the owner, 2026-12-25). medreport/<id>: one of them alone, on the same month.
let at = null, picked = null;
function report(view, only, fresh) {
  const t = now(), all = list(), one = all.find(d => d.id === only);
  if (only && !one) { back(); return; }
  // from the list of all to one of them and back, the month and the day stay
  if (!at || (fresh && !one && !fromOne)) { at = jParts(t.day); picked = t.day; }
  fromOne = !!one;
  const { y, m } = at, l = one ? [one] : all, mk = marks(), first = fromJalali(y, m, 1), next = m === 12 ? fromJalali(y + 1, 1, 1) : fromJalali(y, m + 1, 1), days = range(first, addDays(next, -1));
  const r = doseReport(l, mk, days, t), start = firstDay(all) || t.day;
  // how a day went, as the shape and the word of its cell; a day with something still open waits
  const cell = d => {
    const x = r.days.get(d) || [], took = x.filter(o => o.is === 'took').length, missed = x.filter(o => o.is === 'missed').length;
    if (!x.length) return ['fut', d > t.day ? '' : 'بی‌برنامه'];
    if (!missed && took < x.length) return ['part', 'هنوز مانده'];
    return !missed ? ['all', 'خوردم'] : !took ? ['miss', 'نخوردم'] : ['part', `${fa(took)} خورده، ${fa(missed)} نخورده`];
  };
  if (!r.days.get(picked)?.length) picked = days.filter(d => r.days.get(d)?.length).at(-1) || null;
  const rows = picked ? r.days.get(picked) : [], each = !one && all.length > 1 ? all.map(d => ({ d, r: doseReport([d], mk, days, t) })).filter(x => x.r.took + x.r.missed) : [];
  const SAY = { took: 'خوردم', missed: 'نخوردم', open: 'مانده' };
  paint(view, `${head(one ? esc(one.name) : 'گزارش')}<div class="cols"><section class="stack">
    <div class="monthn"><button class="key round flat" aria-label="ماه قبل" ${act('month', { by: -1 })} ${first <= start ? 'disabled' : ''}>${ic.r}</button><b>${J_MONTHS[m - 1]} ${esc(faDigits(y))}</b><button class="key round flat" aria-label="ماه بعد" ${act('month', { by: 1 })} ${next > t.day ? 'disabled' : ''}>${ic.l}</button></div>
    <div class="calg" role="group" aria-label="روزهای ماه">${WEEK_ORDER.map(n => `<span class="wd" aria-hidden="true">${DAY_FA[n][0]}</span>`).join('')}${range(weekStart(first), addDays(first, -1)).map(() => '<span></span>').join('')}${days.map(d => { const [c, word] = cell(d); return `<button class="${c}" ${c === 'fut' ? 'disabled' : ''} ${act('pick', { d })} aria-pressed="${d === picked}" aria-label="${faFull(d)}${word ? `، ${word}` : ''}">${fa(jParts(d).d)}</button>`; }).join('')}</div>
    <div class="facts"><div><small>خوردم</small><b>${fa(r.took)}</b></div><div><small>نخوردم</small><b>${fa(r.missed)}</b></div></div></section>
    <section class="stack">${picked ? `<h2 class="h">${faDM(picked)}</h2><div class="list">${rows.map(o => `<div class="lrow ${o.is === 'took' ? 'on' : ''}"><span class="ck ${o.is === 'missed' ? 'no' : ''}">${o.is === 'missed' ? ic.x : ic.check}</span><span class="grow">${esc(o.name)}<small>${esc(faDigits(o.at))}</small></span><span class="val">${SAY[o.is]}</span></div>`).join('')}</div>` : ''}
    ${each.length ? `<h2 class="h">هر کدام در این ماه</h2><div class="list rec">${each.map(({ d, r: x }) => `<button class="lrow" ${go(`medreport/${d.id}`)}><span class="grow"><span class="kv"><span>${esc(d.name)}</span><span><b>${fa(x.took)}</b> از ${fa(x.took + x.missed)}</span></span><span class="track"><i style="width:${x.took / (x.took + x.missed) * 100}%"></i></span></span><span class="go">${ic.l}</span></button>`).join('')}</div>` : ''}</section></div>`);
  acts(view, {
    month: d => { let { y, m } = at; m += Number(d.by); if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } at = { y, m }; report(view, only); },
    pick: d => { picked = d.d; report(view, only); },
  });
}
let fromOne = false;

export const medPages = { meds, medreport: report };
