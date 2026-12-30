/* App-shell cache for تن‌آرا: makes the app installable and lets it open offline.
   The app's own code and pages (the non-picture files of SHELL) come straight from the phone's copy, so the
   app opens at once even on a slow or stuck connection (before 2026-11-19 they were network-first with no
   time limit: 86 requests on every open, and a connection that hung kept the screen blank). New versions
   come in the background: once the app has loaded it asks for a check ('refresh'); every code file is fetched
   again, and only when all of them arrived and something changed is the whole set put in the cache at once
   (never half a version), and the page is told ('updated'; app.js puts it on without interrupting anything).
   Pictures (.webp/.png) come from the cache and are refreshed behind it one by one. All of them skip the
   browser's HTTP cache (GitHub Pages sends max-age=600, which would hide a deploy for 10 min).
   GitHub's own network holds files that long too, and for a while after a deploy some of its servers still give the old ones
   (seen 2026-12-27: an old install kept the old app under the new CACHE name). So an install asks for every file with the new
   version's name behind it, which no server has a copy of yet, and a check in the background takes only files of one deploy, never
   one older than the phone's (`oneDeploy`).
   Pinned CDN files are cache-first; other own files (sounds, the game's extras) are network-first.
   Supabase API calls are never touched. Bump CACHE when the shell list changes.
   Every other cache is cleared on activate (including «tanara-vault», from the removed vault).
   Also shows the push reminders sent by the `remind` Edge Function (see ui/reminders.js). */
const CACHE = 'tanara-shell-v173';
const SHELL = [
  './', './index.html', './manifest.json', './css/app.css', './css/foryou.css', './css/kitchen.css', './css/me.css', './css/wide.css',
  './js/app.js', './js/config.js',
  './js/lib/dates.js', './js/lib/fa.js',
  './js/domain/barcode.js', './js/domain/combos.js', './js/domain/doses.js', './js/domain/energy.js', './js/domain/family.js', './js/domain/fit.js',
  './js/domain/foodMatch.js', './js/domain/health.js', './js/domain/labs.js', './js/domain/lapse.js', './js/domain/meals.js',
  './js/domain/nutrients.js', './js/domain/occasions.js', './js/domain/pattern.js', './js/domain/pause.js', './js/domain/phase.js',
  './js/domain/plan.js', './js/domain/portion.js', './js/domain/quality.js', './js/domain/recipe.js', './js/domain/rewards.js',
  './js/domain/safety.js', './js/domain/shopping.js', './js/domain/stats.js', './js/domain/targets.js', './js/domain/timing.js',
  './js/domain/tips.js', './js/domain/weighOnly.js',
  './js/data/articles.js', './js/data/combos.js', './js/data/nutrients.js', './js/data/seedFoods.js', './js/data/shop.js', './js/data/store.js',
  './js/data/supabaseRemote.js', './js/data/tips.js', './js/data/usual.js',
  './js/ai/foodTags.js', './js/ai/hooshvareh.js',
  './js/ui/account.js', './js/ui/activity.js', './js/ui/barcode.js', './js/ui/body.js', './js/ui/buddies.js', './js/ui/celebrate.js',
  './js/ui/day.js', './js/ui/desk.js', './js/ui/deskBody.js', './js/ui/deskToday.js', './js/ui/dom.js', './js/ui/doses.js', './js/ui/eat.js', './js/ui/family.js', './js/ui/feedback.js', './js/ui/foodBank.js',
  './js/ui/foodShare.js', './js/ui/foryou.js', './js/ui/goal.js', './js/ui/kit.js', './js/ui/kitchen.js', './js/ui/labs.js',
  './js/ui/logFood.js', './js/ui/login.js', './js/ui/magazine.js', './js/ui/mascot.js', './js/ui/me.js', './js/ui/meal.js', './js/ui/mealHours.js',
  './js/ui/measure.js', './js/ui/motivation.js', './js/ui/nav.js', './js/ui/notices.js', './js/ui/onboarding.js', './js/ui/packs.js',
  './js/ui/phase.js', './js/ui/pickTime.js', './js/ui/recipes.js', './js/ui/reminders.js', './js/ui/rest.js', './js/ui/rewards.js',
  './js/ui/settings.js', './js/ui/shopping.js', './js/ui/targets.js', './js/ui/theme.js', './js/ui/tip.js', './js/ui/today.js', './js/ui/ttArt.js',
  './js/ui/units.js', './js/ui/usage.js', './js/ui/week7.js',
  './games/tangatang/index.html', './games/tangatang/game.js',
  './favicon-32-v5.png', './icon-192-v5.png', './icon-512-v5.png', './icon-maskable-192-v5.png', './icon-maskable-512-v5.png',
  './apple-touch-icon-v5.png', './badge-96-v3.png', './notify-192-v3.png',
  './img/mascot/happy.webp', './img/mascot/surprised.webp', './img/mascot/proud.webp', './img/mascot/wink.webp', './img/mascot/calm.webp',
  './img/mascot/thinking.webp', './img/mascot/caring.webp', './img/mascot/excited.webp', './img/mascot/wave.webp', './img/mascot/hello.webp',
  './img/mascot/sleepy.webp', './img/mascot/party.webp', './img/mascot/wave-blink.webp', './img/mascot/happy-blink.webp',
  './img/mascot/calm-blink.webp', './img/mascot/hello-blink.webp',
];
// fastly.jsdelivr.net: the barcode reader's WebAssembly (pinned version), for phones without a built-in one
const VENDOR_HOSTS = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

// the app's code and pages: everything of SHELL but the pictures, each kept under its address without a query
const isPicture = u => /\.(webp|png)$/.test(u);
const CODE = SHELL.filter(u => !isPicture(u)).map(u => new URL(u, self.location).href);
const CODE_SET = new Set(CODE);
const refetch = u => fetch(new Request(u, { cache: 'no-cache' }));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(async u => {
    const key = new URL(u, self.location).href, res = await fetch(new Request(`${key}?v=${CACHE}`, { cache: 'reload' }));
    if (!res.ok) throw new Error(`${res.status} ${u}`);
    // a plain copy, so that the page never sees the address with the query
    const headers = {};
    for (const h of ['content-type', 'last-modified']) if (res.headers.get(h)) headers[h] = res.headers.get(h);
    await c.put(key, new Response(await res.blob(), { headers }));
  }))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (VENDOR_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  if (url.origin !== self.location.origin) return;

  const key = url.origin + url.pathname;
  if (CODE_SET.has(key)) {
    e.respondWith(caches.match(key, { ignoreVary: true }).then(hit => hit || refetch(key).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    })).catch(() => (req.mode === 'navigate' ? caches.match(new URL('./index.html', self.location).href) : Response.error())));
    return;
  }

  if (isPicture(url.pathname)) {
    const fresh = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    });
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }));
    return;
  }

  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  // offline: the cached copy; only a page load falls back to the app shell (a script or
  // stylesheet that isn't cached must fail, not be answered with HTML)
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});

/* ---------------- a new version, in the background ---------------- */

const same = (a, b) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

// GitHub Pages stamps all files of a deploy within seconds of each other. The files of a dev server have their own times: not checked.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(self.location.hostname);
const stamp = res => Date.parse(res?.headers.get('last-modified') || '') || 0;
const oneDeploy = (got, had) => {
  if (LOCAL) return true;
  const at = got.map(stamp);
  return Math.max(...at) - Math.min(...at) < 5 * 60e3 && Math.min(...at) >= Math.max(0, ...had.map(stamp)) - 5 * 60e3;
};

// Fetches every code file again; true when a new version was put in the cache (all of it or nothing).
async function update() {
  const got = await Promise.all(CODE.map(u => refetch(u).then(res => { if (!res.ok) throw new Error(`${res.status} ${u}`); return res; })));
  const cache = await caches.open(CACHE), had = await Promise.all(CODE.map(u => cache.match(u, { ignoreVary: true })));
  if (!oneDeploy(got, had)) return false; // asked again next time
  let changed = false;
  for (let i = 0; i < CODE.length && !changed; i++) {
    const old = had[i];
    changed = !old || !same(await old.arrayBuffer(), await got[i].clone().arrayBuffer());
  }
  if (!changed) return false;
  await Promise.all(got.map((res, i) => cache.put(CODE[i], res)));
  return true;
}

let checking = null, checkedAt = 0;
self.addEventListener('message', e => {
  if (e.data !== 'refresh' || checking || Date.now() - checkedAt < 10e3) return; // not twice in a row (load and coming back)
  checkedAt = Date.now();
  checking = update()
    .then(changed => changed && self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage('updated'))))
    .catch(() => { checkedAt = 0; }) // offline or a file missing: the version on the phone stays, asked again next time
    .finally(() => { checking = null; });
  e.waitUntil(checking);
});

/* ---------------- reminders ---------------- */

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { /* an empty push still has to show something */ }
  if (d.ring) { e.waitUntil(ring(d)); return; }
  // both pictures are the simplified mark of the app icon (art/mark.svg), not the icon itself: the owner's choice, 2026-12-27.
  // badge is the small status-bar one: Android keeps only its alpha channel, so it has to be a transparent white
  // silhouette (an opaque picture shows up as a plain white square). An iPhone always shows the app icon.
  e.waitUntil(self.registration.showNotification(d.title || 'تن‌آرا', {
    body: d.body || '', tag: d.tag || 'tanara', icon: './notify-192-v3.png', badge: './badge-96-v3.png',
    dir: 'rtl', lang: 'fa', data: { url: d.url || './' },
  }));
});

/*
  The alarm of «دارو و مکمل»: one notification that sounds and shakes again every few seconds, for about half a
  minute, until it is touched, swiped away or answered in the app (a web app cannot ring like a phone call; the
  server sends it again later, see `remind`). With the app on screen it stays silent: the app rings itself.
*/
const RING_TIMES = 8, RING_GAP = 3500;
async function ring(d) {
  const opts = {
    body: d.body || '', tag: 'dose', icon: './notify-192-v3.png', badge: './badge-96-v3.png', dir: 'rtl', lang: 'fa',
    requireInteraction: true, actions: [{ action: 'took', title: 'خوردم' }], data: { url: './#/doses', took: d.took || [] },
  };
  const title = d.title || 'تن‌آرا';
  for (let i = 0; i < RING_TIMES; i++) {
    const open = (await self.clients.matchAll({ type: 'window' })).filter(c => c.visibilityState === 'visible');
    if (open.length) {
      if (!i) await self.registration.showNotification(title, { ...opts, silent: true });
      open.forEach(c => c.postMessage('dose'));
      return;
    }
    if (i && !(await self.registration.getNotifications({ tag: 'dose' })).length) return;
    await self.registration.showNotification(title, { ...opts, renotify: true, vibrate: [600, 200, 600, 200, 600] });
    await new Promise(done => setTimeout(done, RING_GAP));
  }
}

// Tapping a reminder opens the app on the screen it is about (or brings the open app there).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const { url: to = './', took } = e.notification.data || {};
  // «خوردم» on the alarm: the app opens and marks it
  const url = new URL(e.action === 'took' && took?.length ? `./#/doses/${encodeURIComponent(took.join(','))}` : to, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow(url);
    return open.focus().then(c => c.navigate(url)).catch(() => {});
  }));
});
