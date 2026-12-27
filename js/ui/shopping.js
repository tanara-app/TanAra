/*
  «خرید», the first room of the kitchen: what the family has to buy. One list for everyone (js/data/shop.js): each item says who
  wants it, anyone can tick what they bought, and only the one who added a waiting item can change it or take it off. Items also
  arrive from a recipe's ingredients and from the assistant a member connected (MCP).
*/
import * as store from '../data/store.js';
import * as shop from '../data/shop.js';
import { toBuy, bought, shopAdd, shopText } from '../domain/shopping.js';
import { esc, norm } from '../lib/fa.js';
import { sheet, toast, frame } from './dom.js';
import { ic, act, acts, paint, rk, cta, btn, check, fld, empty } from './kit.js';

/*
  What was taken off waits until «برگردان» can no longer be pressed, because it can't be put back afterwards: an item someone else
  had bought would come back under this member's name.
*/
let off = null; // { ids, timer }
function settle() {
  if (!off) return;
  const { ids, timer } = off;
  off = null;
  clearTimeout(timer);
  shop.list().filter(i => ids.has(i.id) && (i.me || i.done)).forEach(i => shop.remove(i.id));
}
addEventListener('pagehide', settle);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settle(); });

// the family's list, the newest first
export const shopping = () => shop.list().filter(i => !off?.ids.has(i.id)).reverse();

function takeOff(items, says, draw) {
  settle();
  const mine = off = { ids: new Set(items.map(i => i.id)), timer: setTimeout(settle, 5400) };
  draw();
  toast(says, () => { if (off === mine) { clearTimeout(mine.timer); off = null; draw(); } });
}

/*
  Adds [{ name, amount, food_id }] for this member; what is already waiting is skipped. Returns the function that takes it all back,
  or null when nothing changed.
*/
function addToShopping(incoming) {
  settle();
  const all = shop.list(), had = new Set(all.map(i => i.id)), undo = [];
  // someone else's waiting item keeps its amount: only the one who added it changes it
  const rows = shopAdd(all, incoming, store.get().foods).filter(r => {
    const old = r.id && all.find(i => i.id === r.id);
    return !old || old.done || old.me;
  });
  for (const r of rows) {
    const old = r.id && { ...all.find(i => i.id === r.id) };
    if (!old) shop.add(r);
    else if (!old.done || old.me) {
      shop.change(old.id, old.done ? { amount: r.amount, done: false, at: r.at } : { amount: r.amount });
      undo.push(() => shop.change(old.id, { amount: old.amount, done: old.done, at: old.at }));
    } else { shop.remove(old.id); shop.add({ ...r, food_id: null }); } // bought earlier for someone else: now it's for this member
  }
  const made = shop.list().filter(i => i.me && !had.has(i.id)).map(i => i.id);
  return rows.length ? () => { undo.forEach(f => f()); made.forEach(shop.remove); } : null;
}

/* ---------------- the page ---------------- */

let q = '', amount = '';  // what is being typed; it stays when they look at another room
let picked = null;        // { id, name } of the bank food chosen from the hints, until the name changes

async function share() {
  const text = `لیست خرید\n${shopText(shopping())}`;
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('لیست کپی شد'); }
  } catch { /* the share sheet was dismissed */ }
}

export function shopPage(root, { header, fresh }) {
  const all = shopping(), need = toBuy(all), got = bought(all), draw = () => { if (root.querySelector('[data-shop]')) shopPage(root, { header }); };
  if (fresh || !root.querySelector('[data-shop]')) {
    root.innerHTML = `<div data-head></div><div class="one-col stack" data-shop><form class="addrow" novalidate><input class="in" data-in="buy" enterkeyhint="done" autocomplete="off" placeholder="چه چیزی باید بخری؟" aria-label="چه چیزی باید بخری؟"><input class="in" data-in="much" enterkeyhint="done" autocomplete="off" placeholder="مقدار" aria-label="مقدار"><button class="key step" aria-label="اضافه کن">${ic.plus}</button></form><div class="chips" data-hints></div><div class="stack" data-list></div></div>`;
    const form = root.querySelector('form');
    form.querySelector('[data-in=buy]').value = q;
    form.querySelector('[data-in=much]').value = amount;
    form.onsubmit = e => { e.preventDefault(); add(); };
    // the + must not take the focus from the field, or the keyboard would close between items
    form.querySelector('button').addEventListener('mousedown', e => e.preventDefault());
  }
  const $ = s => root.querySelector(s), nameIn = $('[data-in=buy]'), muchIn = $('[data-in=much]');
  paint($('[data-head]'), header(need.length ? rk(ic.share, 'فرستادن لیست', act('share')) : ''));

  // while typing: foods of the bank with that name
  const hints = () => {
    const t = norm(q), have = new Set(toBuy(shopping()).map(i => norm(i.name)));
    const hits = t.length < 2 ? [] : store.get().foods.filter(f => norm(f.name).includes(t) && norm(f.name) !== t && !have.has(norm(f.name)))
      .sort((a, b) => norm(a.name).indexOf(t) - norm(b.name).indexOf(t) || a.name.length - b.name.length).slice(0, 5);
    const box = $('[data-hints]');
    box.hidden = !hits.length;
    box.innerHTML = hits.map(f => `<button type="button" class="chip" ${act('hint', { id: f.id })}>${esc(f.name)}</button>`).join('');
  };
  const add = () => {
    const name = q.trim();
    if (!name) { nameIn.focus(); return; }
    const back = addToShopping([{ name, amount, food_id: picked?.id }]);
    toast(back ? `${name} به لیست اضافه شد` : 'در لیست هست', back);
    q = amount = nameIn.value = muchIn.value = '';
    picked = null;
    draw();
    nameIn.focus({ preventScroll: true }); // the next item can be typed straight away
  };

  const line = i => {
    const n = esc(i.name), more = [i.amount && esc(i.amount), !i.me && i.who && `برای ${esc(i.who)}`].filter(Boolean).join(' · ');
    return `<div class="pair">${check(i.done, i.done ? `<span class="done-t">${n}</span>` : n, act('tick', { id: i.id }), { s: more })}${
      i.me && !i.done ? `<button class="mini" ${act('edit', { id: i.id })} aria-label="ویرایش ${n}">${ic.pen}</button>` : ''}${
      i.me || i.done ? `<button class="mini" ${act('off', { id: i.id })} aria-label="برداشتن ${n}">${ic.x}</button>` : ''}</div>`;
  };
  paint($('[data-list]'), !all.length
    ? empty(ic.cart, 'این لیست مال همه‌ی خانواده است: هر چیزی را که می‌خواهی یا تمام شده این‌جا بنویس تا هر کس خرید می‌رود ببیند و بداند برای کیست.')
    : `<div class="list">${need.map(line).join('') || '<p class="txt c mutd none">همه خریده شده.</p>'}</div>${got.length ? `<h2 class="h">خریده‌شده</h2><div class="list">${got.map(line).join('')}</div>${btn('حذف خریده‌ها', act('clear'), 'full')}` : ''}`);
  hints();

  const at = d => shopping().find(i => i.id === d.id);
  acts(root, {
    share,
    // a hint only fills the name: the amount is typed next, then + adds it
    hint: d => {
      const f = store.get().foods.find(x => x.id === d.id);
      if (!f) return;
      picked = { id: f.id, name: f.name };
      q = nameIn.value = f.name;
      hints();
      muchIn.focus();
    },
    tick: d => {
      const i = at(d);
      if (!i) return;
      const done = !i.done, { id, name } = i;
      shop.change(id, { done });
      draw();
      toast(done ? `${name} خریده شد` : 'به لیست برگشت', () => { shop.change(id, { done: !done }); draw(); });
    },
    edit: d => { const i = at(d); if (i) openEdit(i, draw); },
    off: d => { const i = at(d); if (i) takeOff([i], `${i.name} برداشته شد`, draw); },
    clear: () => takeOff(bought(shopping()), 'خریده‌ها حذف شد', draw),
  }, {
    buy: v => { q = v; if (picked && norm(v) !== norm(picked.name)) picked = null; hints(); },
    much: v => { amount = v; },
  });
  if (fresh) shop.refresh(); // what the others added or bought since this device last looked
}

function openEdit(i, draw) {
  const was = { name: i.name, amount: i.amount || '', food_id: i.food_id ?? null };
  sheet.open(el => {
    el.innerHTML = frame('ویرایش', `<form class="stack" novalidate>${fld('چه چیزی باید بخری؟', 'name', was.name, { a: 'enterkeyhint="done"' })}${fld('مقدار', 'amount', was.amount, { a: 'enterkeyhint="done"' })}<button hidden></button></form>`, cta('ذخیره', act('save')));
    const form = el.querySelector('form'), F = form.elements;
    const save = () => {
      const name = F.name.value.trim(), much = F.amount.value.trim();
      if (!name) return;
      sheet.close();
      if (name === was.name && much === was.amount) return;
      shop.change(i.id, name === was.name ? { amount: much } : { name, amount: much, food_id: null });
      draw();
      toast('ذخیره شد', () => { shop.change(i.id, was); draw(); });
    };
    form.onsubmit = e => { e.preventDefault(); save(); };
    acts(el, { save }, { name: v => { el.querySelector('.cta').disabled = !v.trim(); } });
  }, { form: true });
}

/*
  A recipe's ingredients that could go on the list, each with a tick: [{ name, amount, food_id }]. What is already waiting is left out.
*/
export function pickForShopping(title, items) {
  const have = new Set(toBuy(shopping()).map(i => norm(i.name)));
  const rows = (items || []).filter(i => String(i?.name || '').trim() && !have.has(norm(i.name))), on = new Set();
  if (!rows.length) { toast('همه‌ی این‌ها در لیست خرید هست'); return; }
  sheet.open(el => {
    const draw = () => paint(el, frame(esc(title), `<p class="sub2">هر چه را در خانه نداری تیک بزن. وزن‌ها برای کل قابلمه است.</p><div class="list">${rows.map((i, n) => check(on.has(n), esc(i.name), act('tick', { n }), { s: esc(i.amount || '') })).join('')}</div>`, cta('به لیست خرید اضافه کن', act('add'), !on.size)));
    acts(el, {
      tick: d => { const n = Number(d.n); if (!on.delete(n)) on.add(n); draw(); },
      add: () => {
        const back = addToShopping([...on].sort((a, b) => a - b).map(n => rows[n]));
        sheet.close();
        toast(back ? 'به لیست خرید اضافه شد' : 'در لیست هست', back);
      },
    });
    draw();
  }, { tall: rows.length > 6 });
}
