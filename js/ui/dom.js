// Small DOM helpers shared by the screens: the message at the bottom, the sheets, a list of choices, a question.
import { esc } from '../lib/fa.js';
import { ic, radio, act, acts, cta, btn, same } from './kit.js';

export const $ = (sel, root = document) => root.querySelector(sel);

/*
  A message above the bottom bar (above the buttons of a sheet when one is open). With `undo` it waits longer and carries
  «برگردان», which calls it.
*/
let toastTimer;
export function toast(msg, undo = null) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">برگردان</button>' : ''}`;
  const foot = stack.at(-1)?.el.querySelector('.sf');
  el.style.bottom = foot ? `${foot.offsetHeight + 10}px` : '';
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2400);
  if (undo) el.querySelector('button').onclick = () => { el.classList.remove('show'); undo(); };
}

/*
  Bottom sheet. open(build) gives build the sheet's body, which it fills with frame(…) from this file: a header, what is in the
  sheet, and the button(s) at its foot.

  Each open sheet owns a history entry, so the phone's back button closes the top sheet instead of leaving the screen. Closing
  from the UI pops those entries again (batched into one history.go). A sheet can also be dragged down by its header, or from
  anywhere once its content is scrolled to the top.

  form: true — something changed in it and it is closed without saving: a message says so and «برگردان» brings it back as it was.
  lost: () => text — the same, with its own words (null: nothing is lost).
  full: 'class' — over the whole screen instead (the camera, an alarm), with the same history and focus.
*/
const stack = [];
let owed = 0;      // history entries of sheets closed from the UI, not yet popped
let ignorePops = 0; // popstate events caused by our own history.go
let goTimer = null;
let afterPops = []; // waiting for our own history.go to land (see sheet.closeThen)

function settleHistory() {
  clearTimeout(goTimer);
  goTimer = setTimeout(() => {
    if (!owed) return;
    ignorePops++;
    history.go(-owed);
    owed = 0;
  }, 0);
}

window.addEventListener('popstate', () => {
  if (ignorePops) {
    if (!--ignorePops) { const run = afterPops; afterPops = []; run.forEach(f => f()); }
    return;
  }
  if (stack.length) close(stack.at(-1), { pop: false, byHand: true });
});
window.addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) close(stack.at(-1), { byHand: true }); });

// A tap that closes a sheet must not also press what lies under it.
let closedAt = -1e9;
window.addEventListener('click', e => {
  if (e.isTrusted && performance.now() - closedAt < 350 && !e.target.closest('#toast')) { e.stopPropagation(); e.preventDefault(); }
}, true);

// only the top one can be reached, by finger, keyboard or screen reader
function settleInert() {
  ['#view', '#nav'].forEach(s => $(s)?.toggleAttribute('inert', stack.length > 0));
  stack.forEach((c, i) => c.wrap.toggleAttribute('inert', i < stack.length - 1));
}

function attach(ctx) {
  ctx.ownsHistory = true;
  // a sheet opened right after others closed reuses one of their entries instead of pushing
  if (owed) owed--; else history.pushState({ ...history.state, sheet: true }, '');
  document.body.appendChild(ctx.wrap);
  stack.push(ctx);
  settleInert();
  requestAnimationFrame(() => ctx.wrap.classList.add('open'));
}

function close(ctx, { pop = true, byHand = false } = {}) {
  const i = stack.indexOf(ctx);
  if (i < 0) return;
  stack.splice(i, 1);
  if (pop && ctx.ownsHistory) { owed++; settleHistory(); }
  ctx.el.style.transform = '';
  ctx.el.style.transition = '';
  ctx.scrim.style.opacity = '';
  ctx.wrap.classList.remove('open');
  setTimeout(() => { if (!stack.includes(ctx)) ctx.wrap.remove(); }, 260);
  settleInert();
  closedAt = performance.now();
  const lost = byHand && ctx.lost?.();
  ctx.onClose?.();
  if (!stack.length) $('#toast').style.bottom = '';
  if (lost) toast(lost, () => attach(ctx));
  const from = ctx.opener, to = from?.el.isConnected ? from.el : from && same(stack.at(-1)?.el || $('#view'), from.data);
  to?.focus?.({ preventScroll: true });
}

function bindDrag(ctx) {
  const { el, scrim } = ctx;
  let y0 = null, x0 = 0, dy = 0, t0 = 0, dragging = false, fromHandle = false;
  const scrolled = () => (el.querySelector('.sb')?.scrollTop || 0) > 0;
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { y0 = null; return; }
    fromHandle = !!e.target.closest('.sh');
    if (!fromHandle && (scrolled() || e.target.closest('input, textarea, .ruler, .strip-x'))) { y0 = null; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; t0 = Date.now(); dragging = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (!dragging) {
      if (Math.abs(e.touches[0].clientX - x0) > Math.abs(d)) { y0 = null; return; }
      if (d < -6 || (!fromHandle && scrolled())) { y0 = null; return; }
      if (d < 8) return;
      dragging = true;
      el.style.transition = 'none';
      scrim.style.transition = 'none';
    }
    dy = Math.max(0, d);
    el.style.transform = `translateY(${dy}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - dy / el.offsetHeight));
    e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    if (!dragging) return;
    el.style.transition = '';
    scrim.style.transition = '';
    const fast = dy / Math.max(1, Date.now() - t0) > 0.5 && dy > 40;
    if (fast || dy > Math.min(140, el.offsetHeight * 0.3)) close(ctx, { byHand: true });
    else { el.style.transform = ''; scrim.style.opacity = ''; }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

export const sheet = {
  open(build, { tall = false, onClose = null, form = false, lost = null, full = null } = {}) {
    const wrap = document.createElement('div'), live = document.activeElement;
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="scrim"></div><div class="${full != null ? `fullp ${full}` : `sheet${tall ? ' tall' : ''}`}" role="dialog" aria-modal="true" tabindex="-1"></div>`;
    const ctx = { wrap, el: wrap.lastElementChild, scrim: wrap.querySelector('.scrim'), onClose, dirty: false, opener: live && live !== document.body ? { el: live, data: { ...live.dataset } } : null };
    ctx.lost = lost || (form ? () => (ctx.dirty ? 'ذخیره نشد' : null) : null);
    ctx.scrim.addEventListener('click', () => close(ctx, { byHand: true }));
    ctx.el.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) close(ctx, { byHand: true });
      else if (e.target.closest('[role=radio], [role=switch], [role=checkbox], [aria-pressed], .step, .xx')) ctx.dirty = true;
    });
    ctx.el.addEventListener('input', () => { ctx.dirty = true; });
    attach(ctx);
    if (full == null) bindDrag(ctx);
    // the content is often drawn again: its name for a screen reader and its <select>s follow
    const dress = () => { enhanceSelects(ctx.el); ctx.el.setAttribute('aria-label', ctx.el.querySelector('.sh h2, .ask p, h1')?.textContent || ''); };
    new MutationObserver(dress).observe(ctx.el, { childList: true, subtree: true });
    build(ctx.el, ctx);
    dress();
    ctx.el.focus({ preventScroll: true });
    return ctx;
  },
  close() { if (stack.length) close(stack.at(-1)); },
  // On navigation the history has already moved on, so the entries are just abandoned.
  closeAll({ history: h = true } = {}) {
    while (stack.length) {
      const ctx = stack.at(-1);
      if (!h) ctx.ownsHistory = false;
      close(ctx);
    }
  },
  /*
    Close every sheet, then fn — once the sheets' history entries are popped. Going to another
    page right after closeAll() lands there first, and the pending history.go(-n) then steps
    back to the sheet's entry, i.e. the page that was under the sheet.
  */
  closeThen(fn) {
    this.closeAll();
    if (owed || ignorePops) afterPops.push(fn); else fn();
  },
  get isOpen() { return stack.length > 0; },
};

/*
  What a sheet is made of. The key on the right closes it: an arrow when another sheet waits under it, a cross otherwise.
  sub: a line (or a button) under the name; end: one key on the left.
*/
export function frame(title, inner, foot = '', { sub = '', end = '' } = {}) {
  const under = stack.length > 1;
  return `<div class="sh"><button type="button" class="key round" data-close aria-label="${under ? 'برگشت' : 'بستن'}">${under ? ic.r : ic.x}</button><div class="mid"><h2>${title}</h2>${sub}</div>${end || '<span></span>'}</div><div class="sb stack">${inner}</div>${foot ? `<div class="sf">${foot}</div>` : ''}`;
}

/*
  A <select> stays in the form (hidden) and keeps the value; a key shows the choice and opens the list in a sheet.
  Setting .value from code should be followed by a 'change' event so the key updates.
*/
export function enhanceSelects(root) {
  root.querySelectorAll('select:not([data-enh])').forEach(el => {
    el.dataset.enh = '1';
    el.hidden = true;
    const name = el.getAttribute('aria-label') || el.closest('.f')?.querySelector(':scope > span')?.textContent || '';
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'sel';
    if (name) key.setAttribute('aria-label', name);
    const draw = () => { key.innerHTML = `<span>${esc(el.selectedOptions[0]?.textContent || '')}</span>${ic.d}`; };
    draw();
    el.after(key);
    el.addEventListener('change', draw);
    key.addEventListener('click', e => {
      e.preventDefault();
      choose(name, [...el.options].map(o => ({ value: o.value, label: o.textContent })), el.value).then(v => {
        if (v === null || v === el.value) return;
        el.value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  });
}

// A list of options in a sheet. Resolves to the chosen value, or null when dismissed.
export function choose(title, options, current) {
  return new Promise(resolve => {
    sheet.open(el => {
      el.innerHTML = frame(esc(title), `<div class="list" role="radiogroup">${options.map((o, i) => radio(o.value === current, esc(o.label), act('pick', { i }), { s: o.hint ? esc(o.hint) : '' })).join('')}</div>`);
      acts(el, { pick: d => { resolve(options[Number(d.i)].value); sheet.close(); } });
      requestAnimationFrame(() => el.querySelector('.lrow.on')?.scrollIntoView({ block: 'center' }));
    }, { onClose: () => resolve(null) });
  });
}

// A question with one answer that does it and one that does not. Resolves to true or false.
export function confirmBox(message, ok = 'بله', cancel = 'انصراف') {
  return new Promise(resolve => {
    sheet.open(el => {
      el.innerHTML = `<div class="sb stack ask"><p class="txt">${message}</p></div><div class="sf"><div class="end-row">${btn(cancel, act('no'))}${cta(ok, act('yes'))}</div></div>`;
      acts(el, { yes: () => { resolve(true); sheet.close(); }, no: () => sheet.close() });
    }, { onClose: () => resolve(false) });
  });
}

// the «بیشتر» tiles (and the new-reward card): line icons like the bottom bar's
const line = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const toolIcon = {
  shop: line('<path d="M4 9h16l-1.4 9.2a2 2 0 0 1-2 1.8H7.4a2 2 0 0 1-2-1.8z"/><path d="M8.5 9l2.5-5M15.5 9L13 4M9.5 13v3M14.5 13v3"/>'),
  bank: line('<path d="M12 8c-1.5-1.4-6-2-7.3 1.8C3.4 14 6.6 20 9.3 20c1.2 0 1.6-.7 2.7-.7s1.5.7 2.7.7c2.7 0 5.9-6 4.6-10.2C18 6 13.5 6.6 12 8z"/><path d="M12 8c0-2.5 1-4 3-4.5"/>'),
  recipes: line('<path d="M7 14.5a4 4 0 0 1-.8-7.9 6 6 0 0 1 11.6 0 4 4 0 0 1-.8 7.9V19a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19z"/><path d="M7 16.5h10"/>'),
  mag: line('<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>'),
  share: line('<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M12 3v6M9 6h6"/>'),
  rewards: line('<rect x="3.5" y="8" width="17" height="4" rx="1.2"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-7M12 8v12.5"/><path d="M12 8C8 8 6.5 3.5 9 3.5S12 8 12 8zm0 0c4 0 5.5-4.5 3-4.5S12 8 12 8z"/>'),
  labs: line('<path d="M7.5 3.5h7M8.5 3.5v13a2.5 2.5 0 0 0 5 0v-13M8.5 11h5"/><path d="M18.5 12.5s-2.5 2.8-2.5 4.6a2.5 2.5 0 0 0 5 0c0-1.8-2.5-4.6-2.5-4.6z"/>'),
  tangatang: line('<path d="M4 4h5v11h5v5H4z"/><rect x="14" y="8" width="6" height="6" rx=".8"/>'),
  doses: line('<rect x="2.6" y="8.2" width="18.8" height="7.6" rx="3.8" transform="rotate(-45 12 12)"/><path d="M9.3 9.3l5.4 5.4"/>'),
  feedback: line('<path d="M6 4.5h12a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5h-7L7 21v-3.5H6A2.5 2.5 0 0 1 3.5 15V7A2.5 2.5 0 0 1 6 4.5z"/><path d="M12 8v3.5M12 14.5v.01"/>'),
};

export const icon = {
  chevR: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  today: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="M5 15l4-4 4 3 6-7"/></svg>',
  tools: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
  book: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/></svg>',
  week: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l7-7"/></svg>',
  chevD: '<svg class="chev-d" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  bookmarkOn: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  history: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3 4v4.5h4.5"/><path d="M12 8v4l3 2"/></svg>',
  compose: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  swap: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8"/></svg>',
  cart: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
};
