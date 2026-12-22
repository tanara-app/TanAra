// Entry point: auth → store → router.
import { openWhy } from './ui/why.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import * as store from './data/store.js';
import { createSupabaseRemote } from './data/supabaseRemote.js';
import { $, icon, sheet } from './ui/dom.js';
import { today, setFastingDay } from './lib/dates.js';
import { dayFromMidnight } from './domain/plan.js';
import { renderOnboarding } from './ui/onboarding.js';
import { renderToday, setDay } from './ui/today.js';
import { renderProgress, resetProgress } from './ui/progress.js';
import { renderProfile, setSession } from './ui/profile.js';
import { renderLogin } from './ui/login.js';
import { renderChat } from './ui/chat.js';
import { renderMagazine } from './ui/magazine.js';
import { renderTools } from './ui/tools.js';
import { configureAI, sparkle } from './ai/hooshvareh.js';
import { disable as disableReminders, resyncPush } from './ui/reminders.js';
import { applyTheme } from './ui/theme.js';
import { guardFinish, unseenRewards, openRewards } from './ui/rewards.js';
import { maybeCelebrate } from './ui/celebrate.js';
import { startFamily } from './ui/family.js';
import * as shop from './data/shop.js';

applyTheme();

const view = $('#view');
const nav = $('#nav');

const ROUTES = {
  today: { label: 'امروز', icon: icon.today, render: renderToday },
  progress: { label: 'پیشرفت', icon: icon.chart, render: renderProgress },
  ai: { label: 'هوشواره', icon: sparkle(24), render: renderChat },
  tools: { label: 'بیشتر', icon: icon.tools, render: renderTools },
  profile: { label: 'نمایه', icon: icon.user, render: renderProfile },
  // not in the bottom bar: opened from «بیشتر» (and the new-articles card on «امروز»)
  mag: { label: 'مجله', render: renderMagazine, under: 'tools' },

};

nav.innerHTML = Object.entries(ROUTES).filter(([, r]) => !r.under).map(([k, r]) => `<a href="#/${k}" data-route="${k}" aria-label="${r.label}">${r.icon}<span>${r.label}</span></a>`).join('');

// «مرور هفته» used to be a tab; old links land on «پیشرفت», where the past weeks open from.
if (location.hash === '#/review') history.replaceState(history.state, '', '#/progress');
// The new-reward notification links to «#/rewards»: «بیشتر», with «جوایز» open over it.
const takeRewardsLink = () => location.hash === '#/rewards' && (history.replaceState(history.state, '', '#/tools'), true);
let openRewardsNext = takeRewardsLink();
// The last push of an absence links to «#/why»: «امروز», with «چه شد؟» open over it (BAZGASHT.md phase 7).
const takeWhyLink = () => location.hash === '#/why' && (history.replaceState(history.state, '', '#/today'), true);
let openWhyNext = takeWhyLink();

// While history.back() is still on its way to امروز, the hash says the old tab.
let going = null;
const route = () => going || (location.hash.replace('#/', '') in ROUTES ? location.hash.replace('#/', '') : 'today');

/*
  Back button: tabs don't pile up in history. From «امروز» a tab is pushed (back returns to
  امروز); between other tabs it's replaced; back on امروز leaves the app. Sheets add their
  own entries on top (see sheet in dom.js), so back closes a sheet first.
*/
nav.addEventListener('click', e => {
  const a = e.target.closest('a[data-route]');
  if (!a) return;
  e.preventDefault();
  const to = a.dataset.route, from = route();
  if (to === from) return;
  if (from === 'today') { location.hash = `#/${to}`; history.replaceState({ tab: true }, ''); }
  else if (to === 'today' && history.state?.tab) { going = 'today'; history.back(); }
  else location.replace(`#/${to}`);
  // Draw now, not on the hashchange: that comes a beat later (history.back() goes through the
  // browser first), and on a phone that beat was the wait between the tap and the page.
  show();
});
// Opened straight on a tab (reload, shortcut): put امروز underneath so back goes there first.
if (route() !== 'today' && !history.state) {
  const h = location.hash;
  history.replaceState(null, '', '#/today');
  history.pushState({ tab: true }, '', h);
}

/*
  Keyboard: --app-h / --app-top follow the visible area (above the on-screen keyboard), and
  body.kb is set while it's open so the tab bar steps aside — the chat composer then sits
  right on the keyboard, like a messenger.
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

let started = false;
let shown = null; // tab on screen, so the hashchange after a tap doesn't draw it a second time
function render() {
  if (!started) return;
  const p = store.profile();
  if (!p?.onboarded) {
    shown = null;
    nav.hidden = true;
    document.body.classList.remove('chat-mode');
    view.classList.remove('chat-view');
    renderOnboarding(view, () => { location.hash = '#/today'; render(); });
    return;
  }
  nav.hidden = false;
  guardFinish();
  const r = route();
  document.body.classList.toggle('chat-mode', r === 'ai');
  view.classList.toggle('chat-view', r === 'ai');
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.route === (ROUTES[r].under || r)));
  // a reward they have not seen yet: a dot on «بیشتر», where «جوایز» is
  nav.querySelector('a[data-route="tools"]')?.classList.toggle('news', unseenRewards().length > 0);
  shown = r;
  ROUTES[r].render(view);
  if (openRewardsNext) { openRewardsNext = false; openRewards(); }
  if (openWhyNext) { openWhyNext = false; openWhy(); }
  maybeCelebrate();
}

// Don't redraw under someone's fingers: if a field in the page has focus, wait until they leave it.
let pending = false;
const isField = el => el && view.contains(el) && el.matches('input, textarea, select');
function requestRender() {
  if (!store.profile()?.onboarded && view.querySelector('.onb')) return; // questionnaire keeps its own state
  // the chat screen only redraws its message list, so typing there is never disturbed
  if (route() === 'ai' && view.querySelector('.chat-bar')) { render(); return; }
  if (isField(document.activeElement)) { pending = true; return; }
  render();
}
view.addEventListener('focusout', e => {
  if (pending && !isField(e.relatedTarget)) { pending = false; setTimeout(render, 0); }
});

function show() { sheet.closeAll({ history: false }); resetProgress(); render(); window.scrollTo(0, 0); }
window.addEventListener('hashchange', () => {
  going = null;
  if (takeRewardsLink()) { openRewardsNext = true; if (route() === shown) render(); }
  if (takeWhyLink()) { openWhyNext = true; if (route() === shown) render(); }
  if (route() !== shown) show();
});
store.subscribe(requestRender);
shop.onChange(requestRender);

async function start(ns, remote) {
  store.init(ns, remote);
  // «امروز» picked its day before their notes were here (a fasting night starts the day at midnight)
  lastDay = today(); setDay(lastDay);
  if (remote && !store.profile()) {
    // nothing cached on this device yet — fetch first so we don't show the questionnaire by mistake
    view.innerHTML = '<div class="loading">در حال بارگذاری…</div>';
    await store.pull();
  }
  started = true;
  render();
  if (remote) {
    store.pull().then(resyncPush, () => {});
    startFamily();
    shop.refresh();
    window.addEventListener('online', () => { store.pull(); shop.refresh(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { store.pull(); shop.refresh(); } });
  }
}

// The app's day starts at 5 am, or at midnight on a fasting day (lib/dates.js).
setFastingDay(day => dayFromMidnight(store.get().ai_notes, day));

// Day rollover: if the app stays open past the start of a new day, "today" moves on.
let lastDay = today();
setInterval(() => {
  const d = today();
  if (d !== lastDay) { lastDay = d; setDay(d); requestRender(); }
}, 60000);

/*
  ?local in the URL runs the whole app against this browser only, with no server —
  for trying things out without touching real data.
*/
const params = new URLSearchParams(location.search);
if (params.has('local')) {
  setSession({ local: true });
  start('local', null);
} else if (!window.supabase) {
  view.innerHTML = '<div class="onb"><h1>اتصال برقرار نشد</h1><p class="muted">اینترنت را بررسی کنید و صفحه را دوباره باز کنید.</p><button class="btn primary block" onclick="location.reload()">دوباره</button></div>';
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
      document.body.classList.remove('chat-mode');
      view.classList.remove('chat-view');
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
  const busy = () => document.querySelector('.sheet-wrap, .party')
    || document.activeElement?.matches?.('input, textarea, select')
    || [...view.querySelectorAll('input, textarea')].some(x => x.value && x.value !== x.defaultValue);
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
