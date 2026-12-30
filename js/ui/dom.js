// Small DOM helpers shared by the screens: the message at the bottom, the sheets, a list of choices, a question.
import { esc } from '../lib/fa.js';
import { ic, radio, act, acts, cta, btn, same, toTop } from './kit.js';

export const $ = (sel, root = document) => root.querySelector(sel);

/*
  A message above the bottom bar (above the buttons of a sheet when one is open). With `undo` it waits longer and carries
  «برگردان», which calls it, and stays as long as the keyboard or a screen reader is on it.
*/
let toastTimer;
export function toast(msg, undo = null) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">برگردان</button>' : ''}`;
  const top = stack.at(-1), foot = top?.el.querySelector('.sf');
  // over the foot of the sheet; on a computer the sheet is a window with room under it
  el.style.bottom = foot ? `${top.wrap.offsetHeight - top.el.offsetTop - top.el.offsetHeight + foot.offsetHeight + 10}px` : '';
  el.classList.add('show');
  clearTimeout(toastTimer);
  const leave = ms => { toastTimer = setTimeout(() => (el.matches(':focus-within') ? leave(1500) : el.classList.remove('show')), ms); };
  leave(undo ? 7000 : 2400);
  if (undo) el.querySelector('button').onclick = () => { el.classList.remove('show'); undo(); };
}

// Said to a screen reader only: a number that a key has changed, how many were found. The last one counts.
let sayTimer;
export function say(text) {
  const el = $('#say');
  clearTimeout(sayTimer);
  el.textContent = '';
  sayTimer = setTimeout(() => { el.textContent = text; }, 350);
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
window.addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length && !alarm()) close(stack.at(-1), { byHand: true }); });

// A tap that closes a sheet must not also press what lies under it.
let closedAt = -1e9;
window.addEventListener('click', e => {
  if (e.isTrusted && performance.now() - closedAt < 350 && !e.target.closest('#toast')) { e.stopPropagation(); e.preventDefault(); }
}, true);

/*
  Only the top one can be reached, by finger, keyboard or screen reader; under the alarm of a medicine (doses.js), nothing else. `inert` does
  it, not aria-modal: that would shut the message with its «برگردان» out too.
*/
const alarm = () => $('.alarm');
export function settleInert() {
  const ring = !!alarm();
  ['#view', '#nav'].forEach(s => $(s)?.toggleAttribute('inert', ring || stack.length > 0));
  stack.forEach((c, i) => c.wrap.toggleAttribute('inert', ring || i < stack.length - 1));
}

function attach(ctx) {
  ctx.ownsHistory = true;
  // a sheet opened right after others closed reuses one of their entries instead of pushing
  if (owed) owed--; else history.pushState({ ...history.state, sheet: true }, '');
  $('#toast').classList.remove('show'); // it would lie over what this sheet says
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
  if (lost) toast(lost, () => { attach(ctx); ctx.el.focus({ preventScroll: true }); });
  const from = ctx.opener, under = stack.at(-1)?.el || $('#view');
  if (!from || i < stack.length) return; // it lay under another: the keyboard stays there
  const to = from.el.isConnected ? from.el : same(under, from.data);
  if (to && !to.disabled) to.focus({ preventScroll: true }); else toTop(under);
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
    wrap.innerHTML = `<div class="scrim"></div><div class="${full != null ? `fullp ${full}` : `sheet${tall ? ' tall' : ''}`}" role="dialog" tabindex="-1"></div>`;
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
  // the one on top, or one of them
  close(ctx = stack.at(-1)) { if (ctx) close(ctx); },
  has: ctx => stack.includes(ctx),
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
    const draw = () => {
      const now = el.selectedOptions[0]?.textContent || '';
      if (name) key.setAttribute('aria-label', `${name}، ${now}`);
      key.innerHTML = `<span>${esc(now)}</span>${ic.d}`;
    };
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
      el.innerHTML = frame(esc(title), `<div class="list" role="radiogroup" aria-label="${esc(title)}">${options.map((o, i) => radio(o.value === current, esc(o.label), act('pick', { i }), { s: o.hint ? esc(o.hint) : '' })).join('')}</div>`);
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
