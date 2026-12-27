/*
  «غذاهای تازه‌ی خانواده» (under the bank), for the app's owner only: the foods members added to
  their own bank themselves (not the starting bank), newest first. For each one the owner can fix
  the name, category or numbers and send it to the members they pick, or keep it out («نه»).
  Members who already have a similar food (foodMatch.js) are shown it and are not ticked; a food
  every other member already has is not shown at all. Every decision is kept on the server
  (table food_share), so a food is offered once, and every decision can be taken back from
  «تأییدشده‌ها» / «ردشده‌ها» below the list. A member who joined after foods were shared gets
  them with one button. The copies reach each bank on its next pull. Everyone else sees nothing.
*/
import * as store from '../data/store.js';
import { SEED_FOODS, CATEGORIES, GRAM } from '../data/seedFoods.js';
import { fa, esc, parseNum } from '../lib/fa.js';
import { iso, faDM } from '../lib/dates.js';
import { sheet, toast, frame } from './dom.js';
import { ic, act, acts, paint, head, btn, cta, check, fld, err, empty, dots } from './kit.js';
import { categoryField, flag, num } from './recipes.js';
import { foodKey, similar, similarIn, missingFor, everyoneHas, groupSimilar } from '../domain/foodMatch.js';

const SEED = new Set(SEED_FOODS.map(f => foodKey(f.name)));

let admin = null; // true / false once the server answered; null: not yet (or offline)
let lastAsk = 0;
let counts = null; // { foods, members } waiting, once read
let asking = false;
let people = []; // every account: { id, name, joined, skip }

// the owner's row shows at once from what the server said last time, before it answers again
const remembered = () => { try { return localStorage.getItem(store.localKey('share-admin')) === '1'; } catch { return false; } };
export const shareAdmin = () => admin === true || (admin == null && remembered());
// how much waits for the owner: foods, and members who joined after some were shared
export const waiting = () => (counts ? counts.foods + counts.members : 0);

/*
  Is this the owner, and how much waits. Asked once per app session (their page reads it again itself),
  and, while the server can't be reached, at most once a minute.
*/
export function checkShare(onChange) {
  if (asking || admin != null || Date.now() - lastAsk < 60e3) return;
  asking = true;
  lastAsk = Date.now();
  (async () => {
    const was = [shareAdmin(), waiting()];
    admin = await store.isUsageAdmin();
    if (admin != null) try { localStorage.setItem(store.localKey('share-admin'), admin ? '1' : '0'); } catch { /* private mode */ }
    if (admin) await read();
    asking = false;
    if (was[0] !== shareAdmin() || was[1] !== waiting()) onChange?.();
  })();
}

let all = null; // every member's foods, as last read
async function read() {
  const [rows, ms] = await Promise.all([store.shareFoods(), store.shareMembers()]);
  if (!rows || !ms) return false;
  people = ms.map(m => ({ id: m.user_id, name: m.name, joined: m.joined, skip: m.skip || [] }));
  all = rows;
  counts = { foods: pending(all).length, members: newcomers(all).length };
  return true;
}

// Members who joined after foods were shared and are missing some of them.
const newcomers = rows => people.map(m => ({ m, miss: missingFor(m, rows) })).filter(x => x.miss.length);

// Added by a member themselves, not decided yet, and not already in every other bank; the same
// food added by several members is one group, under the first one added. Newest first.
const pending = rows => groupSimilar(rows
  .filter(f => !f.decided && !SEED.has(foodKey(f.name)) && !everyoneHas(f, rows, people.map(m => m.id)))
  .sort((a, b) => b.created_at.localeCompare(a.created_at)));

const bankOf = id => all.filter(f => f.user_id === id);
const when = t => (t ? faDM(iso(new Date(t))) : '');
// who has a copy of a shared food: [{ id, name, copy }]
const holders = food => all.filter(c => c.source === food.id && c.decision === 'copy').map(c => ({ id: c.user_id, name: c.member, copy: c }));
const decided = d => all.filter(f => f.decision === d).sort((a, b) => String(b.decided_at).localeCompare(String(a.decided_at)));
const kcalOf = f => `${fa(Math.round(f.kcal * (f.unit === GRAM ? 100 : 1)))} کالری`;
const unitOf = f => (f.unit === GRAM ? '۱۰۰ گرم' : esc(f.unit));
const failed = () => (navigator.onLine ? 'انجام نشد؛ دوباره امتحان کن' : 'اینترنت وصل نیست');

/* ---------------- the page ---------------- */

const redraw = () => dispatchEvent(new Event('tanara:redraw'));
let state = 'load';     // 'load', 'off' (it could not be read) or 'ok'
let busy = false;       // a decision is on its way
const open = new Set(); // which of «تأییدشده‌ها» / «ردشده‌ها» is unfolded

async function load() {
  state = all ? 'ok' : 'load';
  const ok = await read();
  state = ok ? 'ok' : 'off';
  redraw();
}
// After any change on the server: the list again, and this phone's own bank, since the
// owner may have got a copy, lost one, or had their food corrected.
const changed = () => { load(); store.pull(); };
// one decision: run() → { error } or its answer; says(answer) → the message, and how to take it back
async function decide(run, says, undo = null) {
  if (busy) return;
  busy = true;
  redraw();
  const r = await run();
  busy = false;
  if (r.error) { toast(failed()); redraw(); return; }
  toast(says(r), undo);
  changed();
}
// several foods, one after another; stops at the first that fails
const each = async (ids, fn) => { for (const id of ids) { const r = await fn(id); if (r.error) return r; } return {}; };

export function newFoodsPage(root, arg, fresh) {
  const top = head('غذاهای تازه');
  if (!shareAdmin()) {
    root.innerHTML = `${top}${empty(ic.bowl, 'غذای تازه‌ای منتظر تأیید نیست.')}`;
    acts(root);
    checkShare(() => { if (admin) load(); });
    return;
  }
  if (fresh) load();
  if (state !== 'ok') {
    paint(root, `${top}<div class="one-col stack">${state === 'load' ? dots : empty(ic.wifi, 'فهرست باز نشد؛ اینترنت را نگاه کن.', btn('دوباره', act('again'), 'full'))}</div>`);
    acts(root, { again: () => { all = null; load(); redraw(); } });
    return;
  }
  const list = pending(all), off = busy ? ' disabled' : '';
  const like = f => people.filter(m => m.id !== f.user_id).map(m => ({ m, x: similarIn(f, bankOf(m.id))[0] })).filter(x => x.x).map(({ m, x }) => ` · مثل «${esc(x.name)}» ${esc(m.name)}`).join('');
  const fold = (k, title, xs, line) => (xs.length ? `<div><button class="lrow" ${act('fold', { k })} aria-expanded="${open.has(k)}"><span class="grow">${title} (${fa(xs.length)})</span><span class="go cv">${ic.d}</span></button>${open.has(k) ? xs.map(line).join('') : ''}</div>` : '');
  paint(root, `${top}<div class="one-col stack">${newcomers(all).map(({ m }) => `<section class="plate newm"><div class="lrow">${ic.me}<span class="grow">${esc(m.name)} تازه آمده</span></div><button class="chip" ${act('give', { id: m.id })}${off}>بانک خانواده را بده</button></section>`).join('')}${
    list.map(({ food: f }) => `<section class="plate wait"><b>${esc(f.name)}</b><small>${unitOf(f)} · ${kcalOf(f)} · ${CATEGORIES[f.category] || 'سایر'}${f.from_recipe ? ' · از رسپی خودش' : ''}${f.barcode ? ' · بارکد دارد' : ''}</small><small>از ${esc(f.member)} · ${when(f.created_at)}${like(f)}</small>
      <div class="end-row"><button class="btn" ${act('no', { id: f.id })}${off}>نه</button><button class="btn" ${act('ok', { id: f.id })}${off}>برای همه…</button></div></section>`).join('') || empty(ic.bowl, 'غذای تازه‌ای منتظر تأیید نیست.')}
    <div class="list">${fold('shared', 'تأییدشده‌ها', decided('shared'), f => { const n = holders(f).length; return `<button class="lrow" ${act('undo', { id: f.id })}><span class="grow">${esc(f.name)}<small>${n ? `در بانک ${fa(n)} نفر` : 'در بانک کس دیگری نیست'}</small></span><span class="go">${ic.l}</span></button>`; })}${
      fold('declined', 'ردشده‌ها', decided('declined'), f => `<div class="lrow"><span class="grow">${esc(f.name)}</span><button class="chip" ${act('reopen', { id: f.id })}${off}>دوباره بررسی</button></div>`)}</div></div>`);
  const at = d => all.find(f => f.id === d.id);
  acts(root, {
    fold: d => { if (!open.delete(d.k)) open.add(d.k); redraw(); },
    give: d => {
      const m = people.find(x => x.id === d.id);
      if (m) decide(() => store.shareCatchUp(m.id, missingFor(m, all).map(f => f.id)), r => `${fa(r.made)} غذا به بانک ${m.name} رفت`);
    },
    no: d => {
      const f = at(d);
      if (!f) return;
      // the whole group: the same food added by others is kept out with it
      const ids = [f.id, ...(pending(all).find(g => g.food.id === f.id)?.also || []).map(x => x.id)];
      decide(() => each(ids, id => store.shareDecide(id, false)), () => `${f.name} رد شد`,
        () => decide(() => each(ids, id => store.shareUndo(id, null)), () => 'دوباره منتظر تأیید است'));
    },
    reopen: d => {
      const f = at(d);
      if (!f) return;
      // the same food kept out with it from other banks comes back too
      const ids = all.filter(x => x.decision === 'declined' && (x.id === f.id || similar(x, f))).map(x => x.id);
      decide(() => each(ids, id => store.shareUndo(id, null)), () => 'به فهرست انتظار برگشت');
    },
    ok: d => { const f = at(d); if (f) openSend(f); },
    undo: d => { const f = at(d); if (f) openRevoke(f); },
  });
}

/* ---------------- «برای همه»: the food as it will go out, and who gets it ---------------- */

function openSend(food) {
  const k = food.unit === GRAM ? 100 : 1, show = x => num(Math.round(Number(x) * k * 10) / 10, 1);
  const start = { name: food.name, category: food.category, kcal: show(food.kcal), protein: show(food.protein) };
  const others = people.filter(m => m.id !== food.user_id), on = new Set(), touched = new Set(); // ticks changed by hand stay when the name changes
  sheet.open(el => {
    el.innerHTML = frame('برای همه', `<form class="stack" novalidate>${fld('اسم', 'name', start.name)}${categoryField(food.category)}<div class="two2">${fld(`کالری هر ${unitOf(food)}`, 'kcal', start.kcal, { mode: 'decimal' })}${fld('پروتئین (گرم)', 'protein', start.protein, { mode: 'decimal' })}</div><button hidden></button></form>
      <p class="sub2">از بانک ${esc(food.member)}. اگر چیزی را درست کنی، در بانک خودش هم درست می‌شود.${food.from_recipe ? ' این غذا از رسپی خودش ساخته شده؛ کالری هر واحدش به دیگ همان رسپی بستگی دارد.' : ''}</p>
      <h3 class="h">به بانک چه کسانی برود</h3><div class="list" data-who></div><div data-err></div>`, cta('', act('send')));
    const form = el.querySelector('form'), F = form.elements, key = el.querySelector('[data-act=send]');
    const says = t => { const e = el.querySelector('[data-err]'); e.innerHTML = err(t); if (t) e.scrollIntoView({ block: 'center' }); };
    // «دارد: …» and the ticks follow the name as it is typed
    const draw = () => {
      const name = F.name.value.trim() || food.name;
      paint(el.querySelector('[data-who]'), others.map(m => {
        const x = similarIn({ ...food, name }, bankOf(m.id))[0];
        if (!touched.has(m.id)) { if (x) on.delete(m.id); else on.add(m.id); }
        return check(on.has(m.id), esc(m.name), act('to', { id: m.id }), { s: x ? `دارد: «${esc(x.name)}» (هر ${unitOf(x)} ${kcalOf(x)})` : '' });
      }).join('') || '<p class="sub2">عضو دیگری نیست.</p>');
      key.textContent = on.size ? `اضافه به بانک ${fa(on.size)} نفر` : 'فقط تأیید (به بانک کسی نرود)';
    };
    const send = async () => {
      if (key.disabled) return;
      const name = F.name.value.trim();
      if (!name) { flag(F.name, 'اسم را بنویس.'); return; }
      // only what was changed goes out: a number shown rounded and left alone stays exact
      const fields = {};
      if (name !== start.name) fields.name = name;
      if (F.category.value !== start.category) fields.category = F.category.value;
      for (const x of ['kcal', 'protein']) {
        const v = F[x].value.trim();
        if (v === start[x]) continue;
        const n = parseNum(v || '0');
        if (!(n >= 0)) { flag(F[x], 'عدد بنویس.'); return; }
        fields[x] = +(n / k).toFixed(4);
      }
      says('');
      key.disabled = true;
      key.textContent = 'در حال فرستادن…';
      const r = await store.shareDecide(food.id, true, fields, [...on]);
      if (r.error) {
        key.disabled = false;
        draw();
        says(/already/.test(r.error.message || '') ? 'این غذا قبلاً تأیید شده.' : navigator.onLine ? 'فرستاده نشد؛ دوباره امتحان کن.' : 'اینترنت وصل نیست.');
        return;
      }
      if (el.isConnected) sheet.close();
      toast(r.made ? `${name} به بانک ${fa(r.made)} نفر رفت` : `${name} تأیید شد`);
      changed();
    };
    form.onsubmit = e => { e.preventDefault(); send(); };
    acts(el, { send, to: d => { touched.add(d.id); if (!on.delete(d.id)) on.add(d.id); draw(); } }, { name: draw });
    draw();
  }, { tall: true, form: true });
}

// Takes a shared food back from the members ticked (all of them at first).
function openRevoke(food) {
  const hs = holders(food), on = new Set(hs.map(h => h.id));
  let sending = false, bad = '';
  sheet.open(el => {
    const draw = () => paint(el, frame(`برگرداندن «${esc(food.name)}»`, `${hs.length ? `<div class="list">${hs.map(h => check(on.has(h.id), esc(h.name), act('from', { id: h.id }), { s: h.copy.name !== food.name ? `با اسم «${esc(h.copy.name)}»` : '' })).join('')}</div>` : ''}
      <p class="sub2">${hs.length ? 'غذا از بانک کسانی که تیک دارند برداشته می‌شود، حتی اگر خودشان عوضش کرده باشند. وعده‌هایی که قبلاً با آن ثبت شده دست نمی‌خورند. ' : ''}نسخه‌ی اصلی در بانک ${esc(food.member)} می‌ماند. ${hs.length ? 'اگر از بانک همه برداشته شود، غذا دوباره به فهرست انتظار برمی‌گردد.' : 'غذا دوباره به فهرست انتظار برمی‌گردد.'}</p>${err(bad)}`,
    btn(!hs.length ? 'برگرداندن به فهرست انتظار' : on.size === hs.length ? 'برگرداندن از بانک همه' : on.size ? `برگرداندن از بانک ${fa(on.size)} نفر` : 'کسی تیک ندارد', `${act('go')}${sending || (hs.length && !on.size) ? ' disabled' : ''}`, 'full')));
    acts(el, {
      from: d => { if (!on.delete(d.id)) on.add(d.id); draw(); },
      go: async () => {
        sending = true; bad = '';
        draw();
        const r = await store.shareUndo(food.id, on.size === hs.length ? null : [...on]);
        sending = false;
        if (r.error) { bad = failed(); if (el.isConnected) draw(); return; }
        if (el.isConnected) sheet.close();
        toast(r.gone ? `از بانک ${fa(r.gone)} نفر برداشته شد` : 'به فهرست انتظار برگشت');
        changed();
      },
    });
    draw();
  });
}
