/*
  The parts every screen is built from (REDESIGN-2.md, sections 12 to 17): icons, page and sheet headers, rows, switches,
  fields, dials, the line chart. They only make HTML; what a tap does is in the screen, by data-act (see acts below).
  The look is in css/app.css: raised = you press it, pressed in = it holds a value, one light a screen.
*/
import { esc, fa } from '../lib/fa.js';

// a computer: the width css/wide.css starts at (index.html). There a page is laid out by desk.js
export const wide = typeof matchMedia === 'undefined' ? { matches: false } : matchMedia('(min-width: 1000px)');

export const I = (d, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ic = {
  clock2: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 15),
  sun2: I('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>'),
  half: I('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'),
  square: I('<rect x="5" y="5" width="14" height="14" rx="4"/>'),
  stars: I('<path d="M10 5.5c.7 4 2 5.3 6 6-4 .7-5.3 2-6 6-.7-4-2-5.3-6-6 4-.7 5.3-2 6-6zM18 4v4M16 6h4M18.5 16v3M17 17.5h3"/>'),
  smile: I('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c1.8 2 5.2 2 7 0M9 9.5v.1M15 9.5v.1"/>'),
  hist: I('<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>'),
  bowl: I('<path d="M3 11h18a9 9 0 0 1-5 8H8a9 9 0 0 1-5-8zM8 7c0-1.5 1.5-1.5 1.5-3M13 7c0-1.5 1.5-1.5 1.5-3"/>'),
  trash: I('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
  pen: I('<path d="M5 19h3L19 8l-3-3L5 16z"/>', 20),
  flame: I('<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.5 1.5 1 2 2 2.5C11 8 11 5.5 12 3z"/>'),
  goal: I('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>'),
  rest: I('<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>'),
  clock: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  home: I('<path d="M4 11.5 12 5l8 6.5V20H4z"/>'),
  fam: I('<circle cx="8.5" cy="9" r="3"/><circle cx="16.5" cy="10" r="2.3"/><path d="M3 19c.4-3.5 2.5-5 5.5-5s5 1.5 5.5 5M15.5 14.5c3 0 5 1.3 5.5 4.5"/>'),
  leaf: I('<path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l8-8"/>', 18),
  carton: I('<path d="M4 9h16v11H4zM3 9l3-5h12l3 5M12 9v4"/>'),
  help: I('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.8-1.1 1.7M12 16.6v.1"/>'),
  r: I('<path d="m9 5 7 7-7 7"/>'),
  l: I('<path d="m15 5-7 7 7 7"/>', 20),
  d: I('<path d="m5 9 7 7 7-7"/>', 18),
  x: I('<path d="M6 6l12 12M18 6 6 18"/>', 20),
  // «+ دارو» is read «افزودن دارو»; a key that has a name of its own keeps that
  plus: I('<path d="M12 5v14M5 12h14"/>').replace('aria-hidden="true"', 'role="img" aria-label="افزودن"'),
  minus: I('<path d="M5 12h14"/>'),
  check: I('<path d="m5 12 5 5 9-10"/>', 18),
  warn: I('<path d="M12 4 2.5 20h19z"/><path d="M12 10v5M12 17.6v.1"/>', 26),
  scale: I('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 9a5 5 0 0 1 7 0L12 12z"/>'),
  moon: I('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', 20),
  search: I('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  bar: I('<path d="M4 6v12M8 6v12M12 6v12M15 6v12M20 6v12"/>'),
  pill: I('<rect x="3" y="8.5" width="18" height="7" rx="3.5"/><path d="M12 8.5v7"/>'),
  run: I('<path d="M4 13h4l2-6 4 11 2-5h4"/>'),
  pot: I('<path d="M5 10h14v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM3 10h18M9 6V4M15 6V4"/>'),
  line: I('<path d="M4 19h16M5 14l4-4 4 3 6-7"/>'),
  me: I('<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-4 3.4-6 7-6s6.4 2 7 6"/>'),
  cart: I('<path d="M3 5h2.5l2 10h9.5l2-7H7"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16" cy="19" r="1.3"/>'),
  book: I('<path d="M5 5h10a4 4 0 0 1 4 4v10H9a4 4 0 0 1-4-4z"/><path d="M9 10h6"/>'),
  box: I('<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 5v15M12 5c-1-2.5-5-2-4 1 .5 1.5 4 2 4 3M12 5c1-2.5 5-2 4 1-.5 1.5-4 2-4 3"/>'),
  heart: I('<path d="M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20z"/>'),
  gear: I('<path d="M10.4 5.08L10.55 2.81L13.45 2.81L13.6 5.08L15.76 5.98L17.47 4.48L19.52 6.53L18.02 8.24L18.92 10.4L21.19 10.55L21.19 13.45L18.92 13.6L18.02 15.76L19.52 17.47L17.47 19.52L15.76 18.02L13.6 18.92L13.45 21.19L10.55 21.19L10.4 18.92L8.24 18.02L6.53 19.52L4.48 17.47L5.98 15.76L5.08 13.6L2.81 13.45L2.81 10.55L5.08 10.4L5.98 8.24L4.48 6.53L6.53 4.48L8.24 5.98z"/><circle cx="12" cy="12" r="2.9"/>'),
  pause: I('<path d="M9 5v14M15 5v14"/>'),
  say: I('<path d="M4 5h16v11H10l-4 4v-4H4z"/><path d="M12 8v3M12 13v.1"/>'),
  tube: I('<path d="M9 3v13a3 3 0 0 0 6 0V3M8 3h8M9 11h6"/>'),
  bell: I('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>'),
  bulb: I('<path d="M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0v1h-7z"/>'),
  warn2: I('<path d="M12 4 2.5 20h19z"/><path d="M12 10v5M12 17.6v.1"/>', 18),
  share: I('<path d="M12 15V4M8 7.5 12 4l4 3.5M5 12v7h14v-7"/>'),
  camera: I('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  file: I('<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>'),
  folder: I('<path d="M3 6h6l2 2.5h10V19H3z"/>'),
  down: I('<path d="M12 4v11M8 11.5l4 3.5 4-3.5M5 20h14"/>'),
  upl: I('<path d="M12 15V4M8 7.5 12 4l4 3.5M5 20h14"/>'),
  shield: I('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'),
  cloth: I('<path d="M3 7.5c3-3 6-3 9 0s6 3 9 0M3 12.5c3-3 6-3 9 0s6 3 9 0M3 17.5c3-3 6-3 9 0s6 3 9 0"/>'),
  wing: I('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5zM17 3v4M15 5h4"/>'),
  cubes: I('<path d="M4 13h7v7H4zM13 13h7v7h-7zM8.5 4h7v7h-7z"/>'),
  chef: I('<path d="M7 20h10v-6M7 20v-6M7 14a4 4 0 1 1 1.5-7.5A4 4 0 0 1 15.5 6.5 4 4 0 1 1 17 14M7 16.5h10"/>'),
  wifi: I('<path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.5a3 3 0 0 1 4 0M3 3l18 18"/>'),
  logout: I('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'),
  spark: I('<path d="M12 3c.8 5 3 7.2 8 8-5 .8-7.2 3-8 8-.8-5-3-7.2-8-8 5-.8 7.2-3 8-8z"/>', 20),
  photo: I('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M5 17l4.5-5 3.5 3.5 2-2 4 4"/><circle cx="15.5" cy="9.3" r="1.2"/>'),
  quote: I('<path d="M10 7c-3 1-4.5 3-4.5 6v4h5v-5H8M19 7c-3 1-4.5 3-4.5 6v4h5v-5H17"/>'),
  cal: I('<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v3.5M15.5 3.5v3.5"/>'),
  play: I('<path d="M8 5v14l11-7z"/>'),
  mag: I('<path d="M12 7c-2-1.5-5-2-8-1.5V18c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5.5C17 5 14 5.5 12 7zM12 7v12.5"/>'),
  lock: I('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
};

/* ---------------- what a tap does ---------------- */

/*
  acts(el, { save: (d, button, event) => … }, { name: (value, input) => … }): one listener for a whole page or sheet. A button says
  what it does with data-act (and carries its data in other data-*), a field its name with data-in. Set again at every drawing,
  so nothing piles up.
*/
export function acts(el, clicks = {}, inputs = {}) {
  el.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b || !el.contains(b) || b.disabled) return;
    clicks[b.dataset.act]?.(b.dataset, b, e);
    if (b.dataset.act === 'save') el.querySelector('[aria-invalid=true]')?.focus(); // not saved: to the field that is wrong
  };
  el.oninput = e => { const k = e.target.dataset?.in; if (k) inputs[k]?.(e.target.value, e.target); };
}

// the same button after a redraw: the one that carries the same data
export function same(root, data) {
  const keys = Object.keys(data);
  if (!['act', 'in', 'go', 'up', 'close'].some(k => k in data)) return null;
  return [...root.querySelectorAll('[data-act], [data-in], [data-go], [data-up], [data-close]')].find(x => keys.every(k => x.dataset[k] === data[k])) || null;
}

/*
  onLeave(el, fn): fn(field) once a field has been left by the person, to say what is wrong with it. A redraw takes the focused field out of the
  page too: that is not leaving it (it would draw again for ever). While a finger or the mouse is down it waits, so the button they
  left the field for is still there when the click comes.
*/
let painting = false, down = false;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { down = true; }, true);
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => setTimeout(() => { down = false; }, 0), true);
}
export function onLeave(el, fn) {
  el.addEventListener('focusout', e => {
    if (painting || !e.target.dataset?.in) return;
    const field = e.target, say = () => { if (down) setTimeout(say, 40); else if (el.isConnected) fn(field); };
    setTimeout(say, 0);
  });
}

/*
  The field being written in stays the very same element, and only what lies around it is new: another one in its place would cut
  the phone's keyboard off in the middle of a word. False when what is drawn has no such field in the same place.
*/
function around(el, live, html) {
  const box = document.createElement('div'), up = (n, top) => { const xs = []; for (; n !== top; n = n.parentNode) xs.unshift(n); return xs; };
  box.innerHTML = html;
  const next = same(box, live.dataset);
  if (!next) return false;
  const now = up(live, el), then = up(next, box), text = next.value;
  if (now.length !== then.length || now.some((n, i) => n.tagName !== then[i].tagName)) return false;
  now.forEach((n, i) => {
    const m = then[i];
    for (const { name } of [...n.attributes]) if (!m.hasAttribute(name)) n.removeAttribute(name);
    for (const { name, value } of [...m.attributes]) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
    while (n.previousSibling) n.previousSibling.remove();
    while (n.nextSibling) n.nextSibling.remove();
    while (m.previousSibling) n.parentNode.insertBefore(m.previousSibling, n.parentNode.firstChild);
    while (m.nextSibling) n.parentNode.append(m.nextSibling);
  });
  if (live.value !== text) live.value = text;
  return true;
}
// Where the keyboard and a screen reader go when what they were on is gone: the sheet itself, or the page's name.
export function toTop(root) {
  const to = root.closest('[role=dialog], [role=alertdialog]') || root.querySelector('h1');
  if (to?.matches('h1')) to.tabIndex = -1;
  to?.focus({ preventScroll: true });
}

// on a computer the part of a page under its header scrolls by itself (desk.js): it comes back to where it was
export function keepScroll(el, draw) {
  if (!el.matches('.d-pg')) { draw(); return; }
  const at = [...el.children].map(c => c.scrollTop);
  draw();
  at.forEach((y, i) => { if (y && el.children[i]) el.children[i].scrollTop = y; });
}

// Draws again without taking the finger's place away: the scroll of a sheet, the focused button or field and its cursor.
export function paint(el, html) {
  const live = el !== document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
  if (live?.matches('input, textarea') && around(el, live, html)) return;
  const at = live && { data: { ...live.dataset }, sel: live.matches('input:not([type=time]):not([type=date]), textarea') ? [live.selectionStart, live.selectionEnd] : null };
  const y = el.querySelector('.sb')?.scrollTop || 0;
  painting = true;
  keepScroll(el, () => { el.innerHTML = html; });
  painting = false;
  const sb = el.querySelector('.sb');
  if (sb && y) sb.scrollTop = y;
  if (!at) return;
  const next = same(el, at.data);
  if (!next || next.disabled) { toTop(el); return; }
  next.focus({ preventScroll: true });
  if (at.sel) try { next.setSelectionRange(...at.sel); } catch { /* a number field has no cursor to set */ }
}

/* ---------------- pages ---------------- */

const attr = a => (a ? ` ${a}` : '');
// a page's header: its name between the back key and one key of its own. data-up goes back (app.js)
export const head = (title, { sub = '', end = '', back = true } = {}) => `<header class="head">${back ? `<button class="key round" data-up aria-label="برگشت">${ic.r}</button>` : '<span></span>'}<div class="mid"><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${end || '<span></span>'}</header>`;
export const rk = (icon, label, a = '') => `<button class="key round" aria-label="${label}"${attr(a)}>${icon}</button>`;
export const go = path => `data-go="${esc(path)}"`;
export const act = (name, data = {}) => `data-act="${name}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}`;

/* ---------------- rows ---------------- */

const small = s => (s ? `<small>${s}</small>` : '');
export const row = (icon, title, { s = '', v = '', a = '', cls = '' } = {}) => `<button class="lrow strip ${cls}"${attr(a)}>${icon || ''}<span class="grow">${title}${small(s)}</span>${v ? `<span class="val">${v}</span>` : ''}<span class="go">${ic.l}</span></button>`;
export const check = (on, title, a, { s = '' } = {}) => `<button class="lrow ${on ? 'on' : ''}" role="checkbox" aria-checked="${!!on}"${attr(a)}><span class="ck">${ic.check}</span><span class="grow">${title}${small(s)}</span></button>`;
export const radio = (on, title, a, { s = '' } = {}) => `<button class="lrow ${on ? 'on' : ''}" role="radio" aria-checked="${!!on}"${attr(a)}><span class="ck">${ic.check}</span><span class="grow">${title}${small(s)}</span></button>`;
export const tog = (on, title, a, { s = '' } = {}) => `<button class="lrow" role="switch" aria-checked="${!!on}"${attr(a)}><span class="grow">${title}${small(s)}</span><span class="tog"></span></button>`;
// xs: [[value, label], …]; the button carries data-act="<name>" data-v="<value>"
export const seg = (name, xs, on, label, cls = 'wide') => `<div class="seg ${cls}" role="group" aria-label="${label}">${xs.map(([v, t]) => `<button type="button" data-act="${name}" data-v="${v}" aria-pressed="${v === on}">${t}</button>`).join('')}</div>`;
export const chip = (on, t, a, cls = '') => `<button type="button" class="chip ${cls}" aria-pressed="${!!on}"${attr(a)}>${t}</button>`;
export const kv = (a, b) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`;

/* ---------------- fields and messages ---------------- */

// plain text only: a message can carry a unit or a name somebody typed
// id: the field it is about says so (see wrongFor)
export const err = (t, id = '') => (t ? `<p class="err" role="alert"${id ? ` id="e-${id}"` : ''}>${ic.warn}<span>${esc(t)}</span></p>` : '');
export const wrongFor = (bad, id) => (bad ? ` aria-invalid="true" aria-describedby="e-${id}"` : '');
export const fld = (label, name, value = '', { ph = '', mode = 'text', area = false, opt = '', bad = '', cls = '', max = '', a = '' } = {}) => `<label class="f ${bad ? 'bad' : ''} ${cls}"><span>${label}${opt ? ` · ${opt}` : ''}</span>${area
  ? `<textarea data-in="${name}" name="${name}" placeholder="${ph}"${max ? ` maxlength="${max}"` : ''}${wrongFor(bad, name)}${attr(a)}>${esc(value)}</textarea>`
  : `<input data-in="${name}" name="${name}" inputmode="${mode}" autocomplete="off" placeholder="${ph}" value="${esc(value)}"${max ? ` maxlength="${max}"` : ''}${wrongFor(bad, name)}${attr(a)}>`}${err(bad, name)}</label>`;
export const sel = (label, value, a = '') => `<div class="f"><span>${label}</span><button type="button" class="sel" aria-label="${label}، ${value}"${attr(a)}><span>${value}</span>${ic.d}</button></div>`;
export const cta = (t, a = '', off = false) => `<button class="cta"${attr(a)}${off ? ' disabled' : ''}>${t}</button>`;
export const btn = (t, a = '', cls = '') => `<button class="btn ${cls}"${attr(a)}>${t}</button>`;
export const safe = (title, text) => `<section class="warn" role="note">${ic.warn}<div>${title ? `<strong>${title}</strong>` : ''}<p>${text}</p></div></section>`;
export const empty = (icon, text = '', button = '') => `<div class="empty"><span class="mark">${icon}</span>${text ? `<p>${text}</p>` : ''}${button}</div>`;
export const sick = says => `<i class="sick" role="img" aria-label="${esc(says)}">${ic.warn2}</i>`;
// past the share: the eye gets it from the red light or the striped end of the line, a screen reader from this
export const overSaid = '<i class="sr">، بیشتر از سهم</i>';

export const brand = '<div class="mark plate"><b style="font-size:26px">تن‌آرا</b></div>';
export const dots = '<div class="dots" role="status" aria-label="در حال بارگذاری"><i></i><i></i><i></i></div>';
// a screen outside the bar: opening, signing in, the first questions
export const full = (inner, cls = '') => `<section class="fullp ${cls}">${inner}</section>`;

/* ---------------- grooves, dials, the chart ---------------- */

export const pct = (a, b) => Math.min(100, b ? a / b * 100 : a ? 100 : 0);
export const track = (v, max, over = false) => `<div class="track"><i class="${over ? 'over' : ''}" style="width:${pct(v, max)}%"></i></div>`;
export const fat = (p, inner = '') => `<div class="track fat"><i class="lit" style="width:${p}%"></i>${inner}</div>`;

const at = (f, r) => { const a = (f - 0.25) * 2 * Math.PI; return [80 + r * Math.cos(a), 80 + r * Math.sin(a)]; };
const arc = (f, r) => { const g = Math.min(f, 0.9999), [x, y] = at(g, r); return `M80 ${80 - r}A${r} ${r} 0 ${g > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`; };
let ids = 0; // gradients need their own names on a page
const glow = (id, x, y) => `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="80" y1="10" x2="${x}" y2="${y}"><stop offset="0" stop-color="var(--glow2)"/><stop offset="1" stop-color="var(--glow1)"/></linearGradient></defs>`;

// the marble at the tip: polished silver in every colour, lit from the top left like everything else, a hair narrower than its groove
const MARBLE = `<defs><radialGradient id="mb" cx=".35" cy=".28" r=".78"><stop offset="0" stop-color="#fff"/><stop offset=".2" stop-color="#e4e8eb"/><stop offset=".5" stop-color="#98a0a9"/><stop offset=".78" stop-color="#474d55"/><stop offset="1" stop-color="#212428"/></radialGradient><radialGradient id="mb-lo" cx=".7" cy=".84" r=".34"><stop offset="0" stop-color="#e8ebee" stop-opacity=".75"/><stop offset="1" stop-color="#e8ebee" stop-opacity="0"/></radialGradient></defs>`;
const BALL = '<circle class="mb-in" r="9.7"/><ellipse class="mb-sh" cx="1.8" cy="3" rx="8.4" ry="8"/><circle r="8.7" fill="url(#mb)"/><circle r="8.7" fill="url(#mb-lo)"/><ellipse class="mb-hi" cx="-2.9" cy="-3.7" rx="2.7" ry="1.7" transform="rotate(-40 -2.9 -3.7)"/>';
// the calorie dial: a groove with the light of what is eaten, around a raised knob with what is left. The marble lives only here
export function dial(eaten, target, inner) {
  const over = eaten > target, f = target ? Math.min(1, eaten / target) : 0, o = target ? Math.min(1, (eaten - target) / target) : 0;
  const [x, y] = over ? [80, 150] : at(f, 70), turn = (over ? 1 + o : f) * 360;
  return `<div class="dial"><svg viewBox="0 0 160 160" aria-hidden="true">${glow('lt', x.toFixed(1), y.toFixed(1))}${f > 0 ? `<path class="lit-arc" pathLength="100" d="${arc(f, 70)}"/>${over ? `<path class="more" d="${arc(o, 70)}"/>` : ''}` : ''}</svg>
    <div class="knob">${inner}</div><svg class="mb" viewBox="0 0 160 160" aria-hidden="true">${MARBLE}<g class="roll" style="--turn:${turn.toFixed(1)}deg"><g transform="translate(80 10)"><g class="keep">${BALL}</g></g></g></svg></div>`;
}
// a dial for any share of a whole: marks around the knob, lit up to now. n = how many marks (a day each, half a kilo each)
export function ringDial(f, inner, cls = '', n = 0) {
  f = Math.max(0, Math.min(1, f || 0));
  const id = `rd${++ids}`, m = n >= 1 ? Math.min(Math.max(4, Math.round(n)), 60) : 50, dash = `${(2.4 * m / 439.8).toFixed(4)} ${(1 - 2.4 * m / 439.8).toFixed(4)}`, lit = Math.round(f * m) / m, [x, y] = at(f, 70);
  return `<div class="dial ${cls}"><svg viewBox="0 0 160 160" aria-hidden="true">${glow(id, x.toFixed(1), f > 0.98 ? 150 : y.toFixed(1))}${cls === 'tiny'
    ? (f > 0 ? `<path class="lit-arc" style="stroke:url(#${id})" pathLength="100" d="${arc(f, 70)}"/>` : '')
    : `<path class="tk" pathLength="${m}" stroke-dasharray="${dash}" d="${arc(1, 70)}"/>${lit > 0 ? `<path class="tk on" style="stroke:url(#${id})" pathLength="${(lit * m).toFixed(3)}" stroke-dasharray="${dash}" d="${arc(lit, 70)}"/>` : ''}`}</svg><div class="knob">${inner}</div></div>`;
}

/*
  The line of a chart, left to right like any chart, in the light of the accent; a point of light marks the last value.
  pts: [[t, v], …] with t from 0 to 1 along the time shown; dots: the same, drawn faint; xs: [[t, label], …]; goal and band across.
*/
export function chart(pts, { lo, hi, goal = null, band = null, dots = [], xs = [], label = '' }) {
  const W = 300, H = 172, x = t => (t * W).toFixed(1), y = v => H - (v - lo) / (hi - lo) * H, step = (hi - lo) / 3, id = `ch${++ids}`;
  const d = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t)} ${y(v).toFixed(1)}`).join(''), end = pts.at(-1), grid = [0, 1, 2, 3].map(i => lo + step * i);
  const near = v => goal !== null && Math.abs(y(v) - y(goal)) <= 30, frac = step % 1 ? 1 : 0, here = goal !== null && goal >= lo && goal <= hi;
  return `<div class="chart" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="${W}" y1="0" y2="0"><stop offset="0" stop-color="var(--glow2)"/><stop offset=".7" stop-color="var(--glow1)"/></linearGradient><linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--glow1)" stop-opacity=".3"/><stop offset="1" stop-color="var(--glow1)" stop-opacity="0"/></linearGradient></defs>
    ${band ? `<rect x="0" width="${W}" y="${y(band[1]).toFixed(1)}" height="${Math.max(0, y(band[0]) - y(band[1])).toFixed(1)}" class="hb"/>` : ''}${grid.map(v => `<path class="g" d="M0 ${y(v).toFixed(1)}H${W}"/>`).join('')}
    ${pts.length > 1 ? `<path class="un" style="fill:url(#${id}a)" d="${d}L${x(end[0])} ${H}L${x(pts[0][0])} ${H}Z"/>` : ''}${here ? `<path class="goal" d="M0 ${y(goal).toFixed(1)}H${W}"/>` : ''}${pts.length > 1 ? `<path class="ln" pathLength="100" style="stroke:url(#${id})" d="${d}"/>` : ''}${dots.map(([t, v]) => `<path class="d" d="M${x(t)} ${y(v).toFixed(1)}h.01"/>`).join('')}</svg>
    ${grid.filter(v => !here || !near(v)).map(v => `<span class="y" style="top:${(y(v) / H * 100).toFixed(1)}%">${fa(v, frac)}</span>`).join('')}${here ? `<span class="y on" style="top:${(y(goal) / H * 100).toFixed(1)}%"><b>${fa(goal, 1)}</b></span>` : ''}${xs.map(([t, s]) => `<span class="x" style="left:${(t * 100).toFixed(1)}%">${s}</span>`).join('')}<i class="pt" style="left:${(end[0] * 100).toFixed(1)}%;top:${(y(end[1]) / H * 100).toFixed(1)}%"></i></div>`;
}
// a value on its own scale: the grey part is the healthy range (or the range asked for), the needle is now
export function band(min, max, lo, hi, v) {
  const p = x => Math.max(0, Math.min(100, (x - min) / (max - min) * 100)), a = p(lo ?? min), b = p(hi ?? max);
  return `<div class="band" aria-hidden="true"><i style="left:calc(9px + (100% - 18px) * ${a / 100});width:calc((100% - 18px) * ${(b - a) / 100})"></i><b style="left:calc(9px + (100% - 18px) * ${p(v) / 100})"></b></div>`;
}
