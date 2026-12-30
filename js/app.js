// Entry point: auth → store → pages.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import * as store from './data/store.js';
import { createSupabaseRemote } from './data/supabaseRemote.js';
import { $, sheet } from './ui/dom.js';
import { ic, brand, dots, full, cta, act, toTop, wide } from './ui/kit.js';
import { startNav, route, tabOf, tab, go, back, swap } from './ui/nav.js';
import { DESK, drawMenu, markMenu, menu } from './ui/desk.js';
import { today, setFastingDay } from './lib/dates.js';
import { dayFromMidnight } from './domain/plan.js';
import { renderOnboarding } from './ui/onboarding.js';
import { pages as todayPages, setDay, viewedDay, logFood } from './ui/today.js';
import { pages as bodyPages } from './ui/body.js';
import { pages as kitchenPages } from './ui/kitchen.js';
import { pages as mePages, meNews } from './ui/me.js';
import { setSession } from './ui/account.js';
import { renderLogin } from './ui/login.js';
import { configureAI } from './ai/hooshvareh.js';
import { disable as disableReminders, resyncPush } from './ui/reminders.js';
import { applyTheme } from './ui/theme.js';
import { guardFinish } from './ui/rewards.js';
import { maybeCelebrate } from './ui/celebrate.js';
import { startDoses, syncDoseZone, takeFromPush } from './ui/doses.js';
import * as shop from './data/shop.js';

applyTheme();

const view = $('#view');
const nav = $('#nav');

// every page by its name in the address (nav.js): (root, what, fresh) draws it; fresh = just opened, not a redraw
const PAGES = { ...todayPages, ...bodyPages, ...kitchenPages, ...mePages, kitchen: kitchenPages.shop }; // on a computer DESK's (desk.js)

const PLUS = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const drawNav = () => { nav.innerHTML = [['today', 'امروز', ic.home], ['body', 'بدن', ic.line], null, ['kitchen', 'آشپزخانه', ic.pot], ['me', 'من', ic.me]]
  .map(n => (n ? `<button data-tab="${n[0]}"><span class="ni">${n[2]}</span>${n[1]}</button>` : `<button class="plus" data-plus aria-label="ثبت غذا"><span>${PLUS}</span></button>`)).join(''); if (wide.matches) drawMenu(nav); };
drawNav();
nav.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('plus' in b.dataset) { logFood(route().name === 'today' ? viewedDay() : today()); return; }
  if (b.dataset.menu) { menu(b.dataset.menu); return; }
  // on «امروز» already, looking at another day: back to today
  if (b.dataset.tab === 'today' && route().name === 'today' && viewedDay() !== today()) { setDay(today()); render(true); scrollTo(0, 0); return; }
  if (b.dataset.tab === 'today') setDay(today());
  tab(b.dataset.tab);
});
// the keys that open a page and the ones that go back, wherever they are drawn
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go], [data-up]');
  if (!b || b.disabled) return;
  if ('up' in b.dataset) back(); else if (wide.matches && b.closest('.d-list')) swap(b.dataset.go); else go(b.dataset.go);
});
document.addEventListener('touchstart', () => {}, { passive: true }); // without a touch listener iPhones show no pressed state
// the header gets its ground, and «امروز» what is left of the day, once the page is scrolled
addEventListener('scroll', () => document.body.classList.toggle('moved', scrollY > 4), { passive: true });

/*
  The alarm of «دارو» links to «#/doses» (its page), and its «خوردم» to «#/doses/<keys>»: those are marked, and the app opens on «امروز».
*/
const takeDoses = () => {
  const m = /^#\/doses\/(.+)$/.exec(location.hash);
  if (!m) return null;
  history.replaceState(history.state, '', '#/today');
  try { return decodeURIComponent(m[1]).split(','); } catch { return null; }
};
let taken = takeDoses();

/*
  Keyboard: --app-h / --app-top follow the visible area (above the on-screen keyboard), and
  body.kb is set while it's open so the tab bar steps aside.
*/
let fullH = window.innerHeight;
function trackViewport() {
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  fullH = Math.max(fullH, window.innerHeight);
  const root = document.documentElement.style;
  root.setProperty('--app-h', `${Math.round(h)}px`);
  root.setProperty('--app-top', `${Math.round(vv ? vv.offsetTop : 0)}px`);
  const typing = document.activeElement?.matches?.('input, textarea, [contenteditable]');
  document.body.classList.toggle('kb', !!typing && h < fullH * 0.8);
}
window.visualViewport?.addEventListener('resize', trackViewport);
window.visualViewport?.addEventListener('scroll', trackViewport);
window.addEventListener('resize', trackViewport);
window.addEventListener('orientationchange', () => { fullH = 0; setTimeout(trackViewport, 300); });
document.addEventListener('focusin', () => setTimeout(trackViewport, 50));
document.addEventListener('focusout', () => setTimeout(trackViewport, 50));
trackViewport();

// one moment of motion: when a page opens the light runs along its dial and grooves to today's numbers
let wakeTimer = 0;
function wake() {
  document.body.classList.add('wake');
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => document.body.classList.remove('wake'), 1300);
}

let started = false;
let entered = false; // past the first questions
let relaid = false; // the window grew into the layout of a computer, or out of it
function render(fresh = false) {
  if (!started) return;
  if (!store.profile()?.onboarded) {
    entered = false;
    nav.hidden = true;
    view.classList.remove('desk');
    renderOnboarding(view, () => { render(true); scrollTo(0, 0); });
    return;
  }
  if (!entered) { entered = true; fresh = true; view.innerHTML = ''; }
  if (relaid) { relaid = false; fresh = true; view.innerHTML = ''; drawNav(); }
  nav.hidden = false;
  guardFinish();
  const { name, arg } = route(), on = tabOf(name);
  nav.querySelectorAll('[data-tab]').forEach(b => (b.dataset.tab === on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  // a new reward, or a run that can still come back: a dot on «من», where they are
  const me = nav.querySelector('[data-tab=me] .ni'), news = meNews();
  if (news !== !!me.querySelector('.dot')) {
    me.innerHTML = `${ic.me}${news ? '<i class="dot"></i>' : ''}`;
    if (news) me.parentNode.setAttribute('aria-label', 'من، چیز تازه‌ای هست'); else me.parentNode.removeAttribute('aria-label');
  }
  if (fresh) { view.onclick = view.oninput = null; wake(); }
  if (wide.matches) markMenu(nav, on);
  view.classList.toggle('desk', wide.matches);
  (wide.matches ? DESK : PAGES)[name](view, arg, fresh);
  if (taken) { const keys = taken; taken = null; takeFromPush(keys); }
  maybeCelebrate();
}

// Don't redraw under someone's fingers: if a field in the page has focus, wait until they leave it.
let pending = false;
const isField = el => el && view.contains(el) && el.matches('input, textarea, select');
function requestRender() {
  newDay();
  if (!store.profile()?.onboarded && view.querySelector('.onb')) return; // the questions keep their own state
  if (isField(document.activeElement)) { pending = true; return; }
  render();
}
view.addEventListener('focusout', e => {
  if (pending && !isField(e.relatedTarget)) { pending = false; setTimeout(render, 0); }
});

startNav((r, y, same) => {
  if (!started) return;
  sheet.closeAll({ history: false });
  render(true);
  scrollTo(0, y);
  // a screen reader starts at the name of the new page
  if (!same) toTop(view);
  document.title = [view.querySelector('h1')?.textContent, 'تن‌آرا'].filter(Boolean).join(' · ');
  document.body.classList.toggle('moved', scrollY > 4);
});
// the notification of an open app only changes the address
addEventListener('hashchange', () => { const keys = takeDoses(); if (keys && started) { taken = keys; render(); } });
store.subscribe(requestRender);
wide.addEventListener('change', () => { relaid = true; requestRender(); });
addEventListener('tanara:redraw', requestRender);
shop.onChange(requestRender);

async function start(ns, remote) {
  store.init(ns, remote);
  // «امروز» picked its day before their notes were here (a fasting night starts the day at midnight)
  lastDay = today(); setDay(lastDay);
  if (remote && !store.profile()) {
    // nothing cached on this device yet — fetch first so we don't show the questionnaire by mistake
    view.innerHTML = full(`<div class="fill">${brand}${dots}</div>`, 'loading');
    await store.pull();
  }
  started = true;
  render(true);
  startDoses();
  if (remote) {
    store.pull().then(() => { syncDoseZone(); return resyncPush(); }).catch(() => {});
    shop.refresh();
    window.addEventListener('online', () => { store.pull(); shop.refresh(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { store.pull(); shop.refresh(); } });
  }
}

// The app's day starts at 5 am, or at midnight on a fasting day (lib/dates.js).
setFastingDay(day => dayFromMidnight(store.get().ai_notes, day));

// Day rollover: if the app stays open past the start of a new day, "today" moves on; also the moment it is come back to.
let lastDay = today();
function newDay() {
  const d = today();
  if (d === lastDay) return false;
  lastDay = d; setDay(d);
  return true;
}
const rollOver = () => { if (started && newDay()) requestRender(); };
setInterval(rollOver, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rollOver(); });
addEventListener('focus', rollOver);

/*
  ?local in the URL runs the whole app against this browser only, with no server —
  for trying things out without touching real data.
*/
const params = new URLSearchParams(location.search);
if (params.has('local')) {
  setSession({ local: true });
  start('local', null);
} else if (!window.supabase) {
  view.innerHTML = full(`<div class="fill"><div class="mark plate">${ic.wifi.replaceAll('"22"', '"44"')}</div><h1>اتصال برقرار نشد</h1><p class="mutd">اینترنت را بررسی کن و دوباره امتحان کن.</p><div class="stack">${cta('دوباره', act('again'))}</div></div>`);
  view.querySelector('[data-act=again]').onclick = () => location.reload();
} else {
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  let currentId; // undefined until the first auth event, then a user id or null
  const onSession = session => {
    const user = session?.user || null;
    if (currentId !== undefined && (user?.id ?? null) === currentId) return;
    // the session ended some other way (expired, signed out in another tab): start clean, so
    // nothing held in memory carries over to whoever signs in next (the local copy is per account)
    if (currentId && !user) { location.reload(); return; }
    currentId = user?.id ?? null;
    if (!user) {
      configureAI(null);
      started = false;
      nav.hidden = true;
      renderLogin(view, sb);
      return;
    }
    configureAI(async () => (await sb.auth.getSession()).data.session?.access_token || null);
    setSession({
      local: false,
      email: user.email,
      // Nothing of this person stays behind for whoever signs in next on this device: their
      // reminders stop here, the local copy goes, and a reload drops everything held in memory.
      signOut: async () => {
        await disableReminders().catch(() => {});
        store.clearLocal();
        await sb.auth.signOut();
        location.hash = '#/today';
        location.reload();
      },
    });
    start(user.id, createSupabaseRemote(sb));
  };
  // supabase-js advises against awaiting its calls inside this callback, so defer.
  sb.auth.onAuthStateChange((_e, session) => setTimeout(() => onSession(session), 0));
}

// Service worker: makes the app installable and lets it open without internet.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW register failed', e));

  /*
    The app opens from the phone's copy; the service worker looks for a new version once the app has loaded
    and whenever they come back to it. A new version is put on (a reload) only when that interrupts nothing:
    at once if they haven't touched the app yet, else the next time they come back to it, never with a sheet
    open or something typed and not sent.
  */
  const askUpdate = () => navigator.serviceWorker.controller?.postMessage('refresh');
  let touched = false, updated = false;
  const touch = () => { touched = true; };
  addEventListener('pointerdown', touch, { capture: true, once: true });
  addEventListener('keydown', touch, { capture: true, once: true });
  const busy = () => document.querySelector('.sheet-wrap, .party, .scan, .alarm, [data-unsaved]')
    || document.activeElement?.matches?.('input, textarea, select')
    || [...view.querySelectorAll('input, textarea')].some(x => x.value && (x.matches('textarea') || x.value !== x.defaultValue));
  const putOn = () => { if (updated && !busy()) location.reload(); };
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data !== 'updated') return;
    updated = true;
    if (!touched) putOn();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (updated) putOn(); else askUpdate();
  });
  if (document.readyState === 'complete') askUpdate(); else addEventListener('load', askUpdate);
}
