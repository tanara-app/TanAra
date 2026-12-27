// Appearance = a named colour theme (palette) × a mode (auto follows the phone, or light/dark).
// Every palette has a light and a dark version (css/app.css: [data-palette] × [data-theme]); the panel itself is the same
// smoky grey in all of them, only the light in it changes.
// Both are kept on this device only (not per account), so they survive sign-out.
// index.html and oauth.html apply them before first paint with an inline script; keep it in step with this file.
const KEY = 'tanara:theme';     // mode: 'light' | 'dark' | missing = auto
const PKEY = 'tanara:palette';  // palette: 'nana' | 'kashi' | missing = انار (since the redesign; before it, missing was نعنا)
// finish: a look laid over any palette, earned in «جوایز» (js/domain/rewards.js, kind 'finish'), worn from «ظاهر»
const FKEY = 'tanara:finish';
import { REWARDS } from '../domain/rewards.js';

const mq = matchMedia('(prefers-color-scheme: light)');

export const THEMES = [
  { value: 'auto', label: 'خودکار (مثل گوشی)' },
  { value: 'light', label: 'روشن' },
  { value: 'dark', label: 'تیره' },
];

export const PALETTES = [
  { value: 'anar', label: 'انار' },
  { value: 'nana', label: 'نعنا' },
  { value: 'kashi', label: 'کاشی' },
];

// light or dark right now (auto resolved)
export const shownMode = () => (getTheme() === 'auto' ? (mq.matches ? 'light' : 'dark') : getTheme());

function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } }

export function getTheme() {
  const t = read(KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
}

export function getPalette() {
  const p = read(PKEY);
  return p === 'nana' || p === 'kashi' ? p : 'anar';
}

export const getFinish = () => { const f = read(FKEY); return f && REWARDS.some(r => r.kind === 'finish' && r.key === f) ? f : null; };
export function setFinish(f) { write(FKEY, f); applyTheme(); }

export function applyTheme() {
  const p = getPalette(), on = shownMode();
  const html = document.documentElement;
  html.dataset.theme = on;
  if (getFinish()) html.dataset.finish = getFinish(); else delete html.dataset.finish;
  html.dataset.palette = p;
  // the phone's own bar takes the colour of the top of the panel
  const top = getComputedStyle(html).getPropertyValue('--p1').trim();
  if (top) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
    ?.setAttribute('content', on === 'light' ? 'default' : 'black-translucent');
}

export function setTheme(t) { write(KEY, t === 'auto' ? null : t); applyTheme(); }
export function setPalette(p) { write(PKEY, p === 'anar' ? null : p); applyTheme(); }

mq.addEventListener('change', () => { if (getTheme() === 'auto') applyTheme(); });
