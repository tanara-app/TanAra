/*
  Reminders: push notifications to log food (evening) and to weigh in (morning), sent by the
  `remind` Edge Function even when the app is closed. The times and switches live in the
  profile (they follow the account); the subscription belongs to this browser and is stored
  in push_subs. The texts are fixed, so a reminder costs nothing in AI use.
*/
import * as store from '../data/store.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { authToken } from '../ai/hooshvareh.js';
import { esc, fa, faDigits } from '../lib/fa.js';
import { toast, choose } from './dom.js';
import { act, acts, btn, cta, err, head, paint, row, tog } from './kit.js';
import { pickTime } from './pickTime.js';
import { weighOnlyChosen, dayName } from '../domain/weighOnly.js';
import { iso } from '../lib/dates.js';
import { dayEnds, logTimeFor, autoTime } from '../domain/timing.js';

const URL_ = `${SUPABASE_URL}/functions/v1/remind`;
const DEFAULTS = { log: { on: true, at: '21:00' }, weigh: { on: true, at: '08:00', every: 7 } };
const LOG_TIMES = ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00'];
const EVERY = [[1, 'هر روز'], [3, 'هر ۳ روز'], [7, 'هر هفته'], [14, 'هر دو هفته']];

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const settings = () => {
  const r = store.profile()?.reminders || {};
  return { log: { ...DEFAULTS.log, ...r.log }, weigh: { ...DEFAULTS.weigh, ...r.weigh }, tz: r.tz || null, on: !!store.profile()?.reminders };
};
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tehran'; } catch { return 'Asia/Tehran'; } };
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));

async function subscription() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Whether this browser gets pushes («دارو و مکمل» asks too).
export const pushHere = async () => !!(await subscription()) && Notification.permission === 'granted';

// Turns reminders on for this browser. Throws with a message fit for the user.
export async function enable() {
  if (!supported()) throw new Error('این مرورگر اعلان نمی‌فرستد. روی آیفون باید تن‌آرا را اول به صفحه‌ی اصلی اضافه کنی و از همان‌جا بازش کنی.');
  if (!store.canPush()) throw new Error('یادآورها فقط وقتی وارد حساب شده‌ای کار می‌کنند.');
  if (navigator.onLine === false) throw new Error('برای روشن کردن یادآور به اینترنت وصل شو.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('اجازه‌ی اعلان داده نشد. از تنظیمات مرورگر یا گوشی، اعلان‌های تن‌آرا را مجاز کن.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch(URL_, { headers: { apikey: SUPABASE_KEY } }).then(r => r.json()).catch(() => null);
    if (!res?.key) throw new Error('به سرور یادآور وصل نشد؛ دوباره امتحان کن.');
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(res.key) }); }
    catch { throw new Error('این دستگاه اشتراک اعلان را قبول نکرد.'); }
  }
  const { error } = await store.savePush({ endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')) });
  if (error) throw new Error('اشتراک این دستگاه ذخیره نشد؛ دوباره امتحان کن.');
  try { localStorage.removeItem(OFF()); } catch { /* private mode */ }
}

/*
  Each time the app opens: this device's subscription goes to the server again, so one the push
  service renewed, or one the server dropped after a refusal, is current again (a push
  the service took but never showed, owner's report 2026-11-22). If the browser lost it but still
  allows notifications, and reminders are on and were not switched off on this device, a new one is
  made without asking. Silent: nothing is shown if any of it fails.
*/
const OFF = () => store.localKey('push-off');
export async function resyncPush() {
  try {
    if (!supported() || !store.canPush() || !(settings().on || store.profile()?.doses?.list?.length) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      if (localStorage.getItem(OFF()) === '1') return;
      const res = await fetch(URL_, { headers: { apikey: SUPABASE_KEY } }).then(r => r.json());
      if (!res?.key) return;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(res.key) });
    }
    await store.savePush({ endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')) });
  } catch { /* offline, or the browser said no: «یادآورها» still shows the way */ }
}

// Also run on sign-out, so this device stops getting the reminders of whoever signed out.
export async function disable() {
  const sub = await subscription();
  if (!sub) return;
  // the browser's subscription goes even if the server can't be reached: a dead endpoint
  // left in push_subs only gets a refusal from the push service
  try { await store.removePush(sub.endpoint); } finally { await sub.unsubscribe().catch(() => {}); }
}

// Sends a test notification to this person's devices. Resolves to how many accepted it.
async function test() {
  const token = await authToken();
  if (!token) throw new Error('دوباره وارد شو.');
  const res = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ test: true }) })
    .then(r => r.json()).catch(() => null);
  if (!res || res.error) throw new Error(res?.error || 'یادآور آزمایشی فرستاده نشد.');
  return res;
}

function save(patch) {
  const cur = settings();
  store.saveProfile({ ...store.profile(), reminders: { log: cur.log, weigh: cur.weigh, ...patch, tz: tz() } });
}

/* ---------------- the evening reminder's time (BAZGASHT.md phase 8, domain/timing.js) ---------------- */

// the moment of an entry in this device's zone: its calendar day and minute
const localAt = s => { const d = new Date(s); return { day: iso(d), min: d.getHours() * 60 + d.getMinutes() }; };
// the time the evening reminder goes: their habit's (if they never set one) or their own
const logTime = log => logTimeFor(log, dayEnds(store.get().entries, localAt));

/* ---------------- «یادآورها» (in «تنظیمات») ---------------- */

// the switches and times as they stand: with notifications allowed for «دارو و مکمل» only, these two were never turned on
function shown(sub) {
  const s = settings();
  if (sub && !s.on) { s.log.on = false; s.weigh.on = false; }
  return s;
}

// for the row in «تنظیمات»: whether this device gets any of the two
export function remindersOn() {
  const s = settings();
  return s.on && (s.log.on || s.weigh.on) && supported() && Notification.permission === 'granted';
}

let sub; // this browser's subscription: undefined until asked, null when there is none
let busy = false;
let problem = '';

function deviceCard() {
  const denied = supported() && Notification.permission === 'denied';
  if (sub) return `<div class="list">${tog(true, 'این دستگاه اعلان می‌گیرد', act('off'))}</div>`;
  return `<section class="plate wait"><b>این دستگاه هنوز اعلان نمی‌گیرد</b><p class="sub2">${denied ? 'اعلان‌های تن‌آرا در این مرورگر بسته شده. از تنظیمات مرورگر یا گوشی بازش کن و دوباره همین‌جا بیا.' : !supported() ? 'این مرورگر اعلان نمی‌فرستد. روی آیفون باید تن‌آرا را اول به صفحه‌ی اصلی اضافه کنی و از همان‌جا بازش کنی.' : 'هر گوشی یا مرورگر باید یک بار اجازه بدهد.'}</p>${err(problem)}${cta('روشن کن', act('on'), busy || denied || !supported())}</section>`;
}

export function remindPage(root, arg, fresh) {
  const again = () => dispatchEvent(new Event('tanara:redraw'));
  if (fresh) {
    problem = '';
    subscription().catch(() => null).then(x => { if (sub !== x) { sub = x; again(); } });
  }
  if (sub === undefined) { paint(root, head('یادآورها')); return; }
  const s = shown(sub), p = store.profile(), wo = weighOnlyChosen(p), dim = sub ? '' : 'dim';
  const every = EVERY.find(e => e[0] === Number(s.weigh.every))?.[1] || `هر ${fa(s.weigh.every)} روز`;
  const auto = `خودکار (${esc(faDigits(logTime({ auto: true })))})`;
  paint(root, `${head('یادآورها')}<div class="one-col stack">${deviceCard()}
    ${wo ? '' : `<div class="list ${dim}">${tog(s.log.on, 'ثبت غذا', act('log'), { s: 'فقط اگر تا آن ساعت کمتر از دو وعده ثبت شده باشد' })}${s.log.on ? row('', 'ساعت', { v: `<b>${autoTime(s.log) ? auto : esc(faDigits(s.log.at))}</b>`, a: act('logAt') }) : ''}</div>`}
    <div class="list ${dim}">${tog(s.weigh.on, 'وزن و دور کمر', act('weigh'), { s: wo ? `هر ${dayName(p.weighOnly.dow)}` : 'فقط اگر در این فاصله وزنی ثبت نشده باشد' })}${s.weigh.on ? `${wo ? '' : row('', 'وزن‌کشی', { v: `<b>${every}</b>`, a: act('every') })}${row('', 'ساعت', { v: `<b>${esc(faDigits(s.weigh.at))}</b>`, a: act('weighAt') })}` : ''}</div>
    ${sub ? btn('یک اعلان آزمایشی بفرست', `${act('test')}${busy ? ' disabled' : ''}`, 'full') : ''}</div>`);
  // both go together, so what was only shown as off is saved as off
  const put = patch => save({ log: s.log, weigh: s.weigh, ...patch });
  const run = async (fn, ok) => {
    if (busy) return;
    busy = true; problem = ''; again();
    try { const r = await fn(); toast(ok(r)); } catch (e) { if (sub) toast(e.message); else problem = e.message; }
    sub = await subscription().catch(() => null);
    busy = false; again();
  };
  acts(root, {
    on: () => run(async () => { await enable(); if (!settings().on) save({}); }, () => 'یادآورها روی این دستگاه روشن شد'),
    off: () => run(async () => {
      await disable();
      try { localStorage.setItem(OFF(), '1'); } catch { /* private mode */ }
    }, () => 'روی این دستگاه خاموش شد'),
    test: () => run(test, r => (r.ok ? 'فرستاده شد؛ باید تا چند لحظه‌ی دیگر برسد' : 'سرویس اعلان این دستگاه آن را قبول نکرد')),
    log: () => put({ log: { ...s.log, on: !s.log.on, auto: autoTime(s.log) } }),
    weigh: () => put({ weigh: { ...s.weigh, on: !s.weigh.on } }),
    // «خودکار»: the time follows their habit (domain/timing.js); a time picked here is theirs from then on
    logAt: async () => {
      const own = autoTime(s.log) ? null : s.log.at, list = own && !LOG_TIMES.includes(own) ? [...LOG_TIMES, own].sort() : LOG_TIMES;
      const v = await choose('ساعت', [{ value: 'auto', label: auto }, ...list.map(t => ({ value: t, label: faDigits(t) }))], own || 'auto');
      if (v) put({ log: { ...s.log, at: v === 'auto' ? s.log.at : v, auto: v === 'auto' } });
    },
    every: async () => { const v = await choose('وزن‌کشی', EVERY.map(([value, label]) => ({ value, label })), Number(s.weigh.every)); if (v) put({ weigh: { ...s.weigh, every: v } }); },
    weighAt: async () => { const at = await pickTime(s.weigh.at); if (at) put({ weigh: { ...s.weigh, at } }); },
  });
}
