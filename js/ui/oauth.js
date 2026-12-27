/*
  The consent page of TanAra's MCP server (oauth.html, MCP.md). When an AI assistant (Claude, ChatGPT…) asks to
  connect to a member's account, Supabase Auth's OAuth server sends the member here with ?authorization_id=…:
  they sign in if they have to, see which app is asking and what it will be able to do, and allow it or not.
  The answer goes back to Supabase Auth, which sends them on to the app with a code (or a refusal).

  The look is the redesign's (REDESIGN-2.md); the words and the order are the owner's choice of 2026-12-01. Before signing in the app's
  name can't be shown (Supabase gives it only to a signed-in member), so sign-in comes first and the consent
  screen after it, never an approval without seeing the app's name.

  The app's supabase-js (2.45.4) has no auth.oauth methods, so the two calls are made here as they are in
  auth-js 2.120: GET /auth/v1/oauth/authorizations/<id> and POST …/<id>/consent with { action }.
  Not in the service worker's shell: this page and this file always come from the network.
*/
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { esc } from '../lib/fa.js';
import { ic, full, brand, dots, cta, btn, err, act, acts } from './kit.js';

const AUTH = `${SUPABASE_URL}/auth/v1`;
const root = document.getElementById('view');
const id = new URLSearchParams(location.search).get('authorization_id');
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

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

const OLD = 'این درخواست دیگر معتبر نیست. از خود برنامه دوباره وصل شو.';
const big = icon => `<div class="mark plate">${icon.replaceAll('"22"', '"44"').replaceAll('"20"', '"44"')}</div>`;
const denied = () => showMessage('وصل نشد. می‌توانی این صفحه را ببندی.');

// A short message instead of the page, with a button to try again when that can help.
function showMessage(text, retry = null) {
  root.innerHTML = full(`<div class="fill">${big(retry ? ic.wifi : ic.x)}<p class="txt">${esc(text)}</p>${retry ? `<div class="stack">${cta('دوباره', act('retry'))}</div>` : ''}</div>`);
  acts(root, { retry });
}

// Not signed in on this browser: the app's own sign-in (accounts are made in the dashboard; no sign-up).
function showLogin() {
  root.innerHTML = full(`<div class="fill">${brand}<p>یک برنامه می‌خواهد به حساب تن‌آرایت وصل شود</p>
    <form class="stack" novalidate>
      <label class="f"><span>ایمیل</span><input name="email" type="email" autocomplete="username" dir="ltr"></label>
      <label class="f"><span>رمز</span><input name="password" type="password" autocomplete="current-password" dir="ltr"></label>
      <div class="says"></div>${cta('ورود')}
    </form>${btn('نه', act('no'), 'flat')}</div>`, 'login');
  acts(root, { no: denied });
  const form = root.querySelector('form'), key = form.querySelector('button'), says = form.querySelector('.says');
  form.onsubmit = async e => {
    e.preventDefault();
    key.disabled = true; says.innerHTML = '';
    const { error } = await sb.auth.signInWithPassword({ email: form.elements.email.value.trim(), password: form.elements.password.value });
    key.disabled = false;
    if (error) says.innerHTML = err(/invalid/i.test(error.message) ? 'ایمیل یا رمز درست نیست.' : OFFLINE);
    else start();
  };
}

// Signed in: which app asks, what it will be able to do, and the answer.
function showConsent(details) {
  const name = String(details.client?.name || '').trim() || 'یک برنامه', host = hostOf(details.redirect_uri);
  const can = [[ic.search, 'ثبت‌ها، هدف‌ها و وزنت را می‌بیند'], [ic.pen, 'غذا، وزن و لیست خرید را ثبت می‌کند'], [ic.trash, 'با اجازه‌ی تو ثبت اشتباه را پاک می‌کند']];
  root.innerHTML = full(`<div class="fill"><div class="link2"><span class="plate">${ic.spark}</span><i></i><i></i><i></i><span class="plate"><b>تن‌آرا</b></span></div>
      <h1 class="who">اتصال <bdi>${esc(name)}</bdi> به تن‌آرا</h1>${host ? `<p class="mutd who"><bdi dir="ltr">${esc(host)}</bdi></p>` : ''}
      <div class="list can">${can.map(([icon, t]) => `<div class="lrow">${icon}<span class="grow">${t}</span></div>`).join('')}</div>
      ${details.user?.email ? `<p class="sub2 who">حساب <bdi dir="ltr">${esc(details.user.email)}</bdi></p>` : ''}<div class="says"></div></div>
    <div class="end-row">${btn('نه', act('no'))}${cta('اجازه بده', act('yes'))}</div>`);
  const says = root.querySelector('.says'), buttons = root.querySelectorAll('[data-act]');
  const decide = async action => {
    buttons.forEach(b => { b.disabled = true; });
    says.innerHTML = '';
    try {
      const r = await api('POST', `/oauth/authorizations/${encodeURIComponent(id)}/consent`, { action });
      if (!r.redirect_url) throw Object.assign(new Error('no redirect'), { status: 500 });
      go(r.redirect_url);
    } catch (e) {
      buttons.forEach(b => { b.disabled = false; });
      says.innerHTML = err(e.status === 0 ? OFFLINE : OLD);
    }
  };
  acts(root, { yes: () => decide('approve'), no: () => decide('deny') });
}

async function start() {
  // Inside another site's frame the buttons could be shown under something else (clickjacking). GitHub Pages
  // can't send X-Frame-Options and a <meta> frame-ancestors is ignored, so the page refuses here instead.
  if (window.top !== window.self) { showMessage('این صفحه را جدا باز کن.'); return; }
  if (!id) { showMessage('این پیوند کامل نیست.'); return; }
  root.innerHTML = full(`<div class="fill">${brand}${dots}</div>`, 'loading');
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { showLogin(); return; }
  let d;
  try {
    d = await api('GET', `/oauth/authorizations/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e.status === 0) showMessage(OFFLINE, start);
    else if (e.status === 401) { await sb.auth.signOut({ scope: 'local' }); showLogin(); }
    else showMessage(OLD);
    return;
  }
  // allowed before for the same access: Supabase answers with where to go on, no question needed
  if (!d.authorization_id && d.redirect_url) {
    try { go(d.redirect_url); } catch { showMessage(OLD); }
    return;
  }
  showConsent(d);
}

start();
