/*
  The consent page of TanAra's MCP server (oauth.html, MCP.md). When an AI assistant (Claude, ChatGPT…) asks to
  connect to a member's account, Supabase Auth's OAuth server sends the member here with ?authorization_id=…:
  they sign in if they have to, see which app is asking and what it will be able to do, and allow it or not.
  The answer goes back to Supabase Auth, which sends them on to the app with a code (or a refusal).

  The look is the user's choice of 2026-12-01 (mockup 2 in art/mcp/consent.html). Before signing in the app's
  name can't be shown (Supabase gives it only to a signed-in member), so sign-in comes first and the consent
  screen after it, never an approval without seeing the app's name.

  The app's supabase-js (2.45.4) has no auth.oauth methods, so the two calls are made here as they are in
  auth-js 2.120: GET /auth/v1/oauth/authorizations/<id> and POST …/<id>/consent with { action }.
  Not in the service worker's shell: this page and this file always come from the network.
*/
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { esc } from '../lib/fa.js';

const AUTH = `${SUPABASE_URL}/auth/v1`;
const root = document.getElementById('view');
const id = new URLSearchParams(location.search).get('authorization_id');
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const SPARK = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>';
const EYE = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const PEN = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>';
const BIN = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';

const OFFLINE = 'اتصال برقرار نشد. اینترنت را بررسی کن.';

// Where Supabase says to go on: the client's registered address. Never a script address; other schemes stay
// allowed, as some desktop MCP clients come back on their own (e.g. cursor://).
function go(url) {
  let u;
  try { u = new URL(url, location.href); } catch { throw Object.assign(new Error('bad redirect'), { status: 500 }); }
  if (['javascript:', 'data:', 'vbscript:', 'file:', 'blob:'].includes(u.protocol)) throw Object.assign(new Error('bad redirect'), { status: 500 });
  location.assign(u.href);
}
// The host the answer goes back to, under the app's name: a name is whatever the app registered itself as.
const hostOf = uri => { try { const u = new URL(uri); return u.host || u.protocol.replace(':', ''); } catch { return ''; } };

async function api(method, path, body) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw Object.assign(new Error('no session'), { status: 401 });
  let res;
  try {
    res = await fetch(`${AUTH}${path}`, {
      method,
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw Object.assign(new Error('offline'), { status: 0 }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.msg || data.message || res.statusText), { status: res.status });
  return data;
}

// A short message instead of the page, with a button to try again when that can help.
export function showMessage(text, retry = null) {
  root.innerHTML = `
    <div class="consent">
      <div class="brand center consent-brand">تن‌آرا</div>
      <p class="consent-title">${esc(text)}</p>
      ${retry ? '<button class="btn primary block big" data-retry>دوباره</button>' : ''}
    </div>`;
  if (retry) root.querySelector('[data-retry]').onclick = retry;
}

// Not signed in on this browser: the app's own sign-in (accounts are made in the dashboard; no sign-up).
export function showLogin() {
  root.innerHTML = `
    <div class="consent">
      <div class="brand center consent-brand">تن‌آرا</div>
      <p class="consent-title">یک برنامه می‌خواهد به حساب تن‌آرایت وصل شود</p>
      <form class="consent-form" novalidate>
        <label class="field"><span>ایمیل</span><input name="email" type="email" autocomplete="username" dir="ltr"></label>
        <label class="field"><span>رمز</span><input name="password" type="password" autocomplete="current-password" dir="ltr"></label>
        <p class="err" hidden></p>
        <div class="grow"></div>
        <div class="consent-actions">
          <button class="btn primary block big">ورود</button>
          <button type="button" class="btn ghost block" data-no>نه</button>
        </div>
      </form>
    </div>`;
  const form = root.querySelector('form');
  const err = form.querySelector('.err');
  form.querySelector('[data-no]').onclick = () => showMessage('وصل نشد. می‌توانی این صفحه را ببندی.');
  form.onsubmit = async e => {
    e.preventDefault();
    const F = form.elements;
    const btn = form.querySelector('button:not([type=button])');
    btn.disabled = true; err.hidden = true;
    const { error } = await sb.auth.signInWithPassword({ email: F.email.value.trim(), password: F.password.value });
    btn.disabled = false;
    if (error) {
      err.textContent = /invalid/i.test(error.message) ? 'ایمیل یا رمز درست نیست.' : OFFLINE;
      err.hidden = false;
      return;
    }
    start();
  };
}

// Signed in: which app asks, what it will be able to do, and the answer.
export function showConsent(details) {
  const name = String(details.client?.name || '').trim() || 'یک برنامه';
  root.innerHTML = `
    <div class="consent">
      <div class="consent-pair">
        <img src="icon-192-v2.png" alt="تن‌آرا">
        <span class="dots"></span>
        <span class="ai">${SPARK}</span>
      </div>
      <div>
        <h1 class="consent-title">اتصال <bdi>${esc(name)}</bdi> به تن‌آرا</h1>
        ${hostOf(details.redirect_uri) ? `<p class="consent-host" dir="ltr">${esc(hostOf(details.redirect_uri))}</p>` : ''}
      </div>
      <div class="card consent-list">
        <div class="li">${EYE}<span>ثبت‌ها، هدف‌ها و وزنت را می‌بیند</span></div>
        <div class="li">${PEN}<span>غذا، وزن و لیست خرید را ثبت می‌کند</span></div>
        <div class="li">${BIN}<span>با اجازه‌ی تو ثبت اشتباه را پاک می‌کند</span></div>
      </div>
      <div class="grow"></div>
      ${details.user?.email ? `<p class="consent-who">حساب <bdi dir="ltr">${esc(details.user.email)}</bdi></p>` : ''}
      <p class="err center" hidden></p>
      <div class="consent-actions">
        <button class="btn primary block big" data-yes>اجازه بده</button>
        <button class="btn ghost block" data-no>نه</button>
      </div>
    </div>`;
  const err = root.querySelector('.err');
  const buttons = root.querySelectorAll('[data-yes], [data-no]');
  const decide = async action => {
    buttons.forEach(b => { b.disabled = true; });
    err.hidden = true;
    try {
      const r = await api('POST', `/oauth/authorizations/${encodeURIComponent(id)}/consent`, { action });
      if (!r.redirect_url) throw Object.assign(new Error('no redirect'), { status: 500 });
      go(r.redirect_url);
    } catch (e) {
      buttons.forEach(b => { b.disabled = false; });
      err.textContent = e.status === 0 ? OFFLINE : 'این درخواست دیگر معتبر نیست. از خود برنامه دوباره وصل شو.';
      err.hidden = false;
    }
  };
  root.querySelector('[data-yes]').onclick = () => decide('approve');
  root.querySelector('[data-no]').onclick = () => decide('deny');
}

async function start() {
  // Inside another site's frame the buttons could be shown under something else (clickjacking). GitHub Pages
  // can't send X-Frame-Options and a <meta> frame-ancestors is ignored, so the page refuses here instead.
  if (window.top !== window.self) { showMessage('این صفحه را جدا باز کن.'); return; }
  if (!id) { showMessage('این پیوند کامل نیست.'); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { showLogin(); return; }
  let d;
  try {
    d = await api('GET', `/oauth/authorizations/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e.status === 0) showMessage(OFFLINE, start);
    else if (e.status === 401) { await sb.auth.signOut({ scope: 'local' }); showLogin(); }
    else showMessage('این درخواست دیگر معتبر نیست. از خود برنامه دوباره وصل شو.');
    return;
  }
  // allowed before for the same access: Supabase answers with where to go on, no question needed
  if (!d.authorization_id && d.redirect_url) {
    try { go(d.redirect_url); } catch { showMessage('این درخواست دیگر معتبر نیست. از خود برنامه دوباره وصل شو.'); }
    return;
  }
  showConsent(d);
}

start();
