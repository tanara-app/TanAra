/*
  The app on a computer (REDESIGN-2.md, section 20; the owner's choice «ب», 2026-12-30): every page rearranged for a wide window, with
  what a phone keeps one page deeper standing beside it. No feature of its own: the pages of the phone are drawn into places of one
  window (lay), and only the rooms that needed another arrangement are written again: deskToday.js, deskBody.js and here the kitchen
  and «من». Which one a page uses is in DESK, the menu in drawMenu; the look is css/wide.css.
*/
import * as store from '../data/store.js';
import { GRAM } from '../data/seedFoods.js';
import { norm, esc, fa } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { say } from './dom.js';
import { ic, act, acts, go, head, keepScroll, paint, ringDial, row } from './kit.js';
import { pages as bodyPages } from './body.js';
import { pages as kitchenPages } from './kitchen.js';
import { pages as mePages } from './me.js';
import { deskToday } from './deskToday.js';
import { deskBody, bodyField } from './deskBody.js';
import { openFoodForm } from './foodBank.js';
import { recipes } from './recipes.js';
import { shareAdmin, checkShare, waiting } from './foodShare.js';
import { labList } from './labs.js';
import { doseList } from '../domain/doses.js';
import { listNow, LOOK } from './rewards.js';
import { visible, daysLeft, openMotivationView, openEditor } from './motivation.js';
import { openRest, restLine } from './rest.js';
import { route, tab } from './nav.js';

const P = { ...bodyPages, ...kitchenPages, ...mePages };

/*
  lay(root, key, html, places): `html` has an element [data-p] for each place, `places` says what stands in it: [draw, arg]. A place is
  drawn afresh only when something else comes to stand there, so a list keeps its scroll while what it opens changes.
*/
function lay(root, key, html, places) {
  if (root.firstElementChild?.dataset.lay !== key) { root.innerHTML = html; root.firstElementChild.dataset.lay = key; }
  const els = [...root.querySelectorAll('[data-p]')];
  places.forEach(([draw, arg = ''], i) => {
    const el = els[i], fresh = el.drawn !== draw || el.what !== arg;
    el.drawn = draw; el.what = arg;
    if (fresh) { el.onclick = el.oninput = null; el.innerHTML = ''; draw(el, arg, true); } else keepScroll(el, () => draw(el, arg, false));
  });
}
const place = (cls = 'd-pn') => `<section class="d-pg ${cls}" data-p></section>`;
const main = (inner, top = '') => `<div class="d-main">${top}${inner}</div>`;

// a list and what is open of it: the row of the open one is pressed in
const listed = (draw, on) => {
  const fn = (el, arg, fresh) => { draw(el, arg, fresh); const mark = () => el.querySelectorAll('[data-go]').forEach(b => { if (b.dataset.go === fn.on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); mark(); el.after1 ||= (el.addEventListener('click', () => setTimeout(() => mark(), 0)), true); };
  fn.on = on;
  return fn;
};
const LISTS = {};
function split(root, name, on, detail, cls = '') {
  const l = LISTS[name] ||= listed(P[name]);
  l.on = on;
  lay(root, `split:${name}${detail ? '' : ':alone'}`, main(`<div class="d-body d-split ${cls}">${place('d-pn d-list')}${detail ? place('d-wl d-open') : ''}</div>`), detail ? [[l], detail] : [[l]]);
}
const enc = (page, id) => `${page}/${encodeURIComponent(id)}`;

/* ---------------- the kitchen ---------------- */

let query = '', wants = '';
function bank(el, arg, fresh) {
  if (fresh) { query = ''; el.innerHTML = `<header class="head"><div class="mid"><h1>بانک غذا</h1></div></header><div class="d-tool"><div class="srch">${ic.search}<input type="search" data-in="q" autocomplete="off" aria-label="جست‌وجو در بانک غذا" placeholder="جست‌وجو"><button class="mini" ${act('clear')} aria-label="پاک کردن" hidden>${ic.x}</button></div><span data-new></span><button class="d-bt p" ${act('new')}>${ic.plus}غذا</button></div><div class="d-tr h0" aria-hidden="true"><span>غذا</span><span>واحد</span><span>کالری</span><span>پروتئین</span></div><div class="d-sc" data-rows></div>`; }
  const input = el.querySelector('[data-in=q]');
  const list = () => {
    const q = norm(query), cooked = new Set(recipes().map(r => r.food_id)), n = waiting(), box = el.querySelector('[data-rows]');
    const foods = store.get().foods.filter(f => !q || norm(f.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    el.querySelector('[data-act=clear]').hidden = !query;
    el.querySelector('[data-new]').innerHTML = shareAdmin() ? `<button class="d-bt" ${go('newfoods')} aria-label="غذاهای تازه‌ی خانواده">${ic.fam}${n ? `<b>${fa(n)}</b>` : ''}</button>` : '';
    const y = box.scrollTop;
    paint(box, foods.map(f => {
      const k = f.unit === GRAM ? 100 : 1, unit = f.unit === GRAM ? '۱۰۰ گرم' : esc(f.unit), kcal = fa(Math.round(f.kcal * k)), pr = fa(f.protein * k, 1);
      return `<button class="d-tr" ${act('food', { id: f.id })} aria-label="${esc(f.name)}، هر ${unit} ${kcal} کالری، ${pr} گرم پروتئین"><span>${esc(f.name)}${cooked.has(f.id) ? `<i class="d-ck">${ic.book}</i>` : ''}</span><span>${unit}</span><b>${kcal}</b><span>${pr}</span></button>`;
    }).join('') || '<p class="d-none">چیزی پیدا نشد.</p>');
    box.scrollTop = arg === query ? y : 0;
    arg = query;
  };
  arg = query;
  list();
  acts(el, {
    clear: () => { query = input.value = ''; list(); input.focus(); },
    new: () => openFoodForm(),
    food: d => { const f = store.get().foods.find(x => x.id === d.id); if (f) openFoodForm(f); },
  }, { q: v => { query = v; list(); if (v.trim()) say(`${fa(el.querySelectorAll('[data-act=food]').length)} غذا`); } });
  if (fresh) checkShare(() => dispatchEvent(new Event('tanara:redraw')));
}
function kitchen(root) {
  lay(root, 'kitchen', main(`<div class="d-body d-kt">${place()}<div class="d-col">${place('d-pn d-small')}${place('d-pn d-small d-packs')}</div>${place('d-wl d-small d-shop')}</div>`, '<header class="head d-hd"><div class="mid"><h1>آشپزخانه</h1></div></header>'),
    [[bank], [P.recipes], [P.packs], [P.shop]]);
  if (wants) { const w = wants; wants = ''; setTimeout(() => root.querySelector(`[data-in=${w}]`)?.focus(), 0); }
}

/* ---------------- «من» ---------------- */

const plan = el => {
  const now = restLine().replace(/^نگهداری( · )?/, '') || 'هر روز غذا';
  paint(el, `<div class="list">${row('', 'این روزها', { v: `<b>${now}</b>`, a: act('rest') })}${row('', 'اطلاعات من', { a: go('info') })}</div>`);
  acts(el, { rest: openRest });
};
const prizes = el => {
  const on = listNow(), now = on.find(x => x.active && !x.earned);
  paint(el, `<h2><button ${go('rewards')}>جوایز</button><span class="v">${now ? `${now.reward.name}، <b>${fa(now.of - now.now)}</b> روز مانده` : ''}</span></h2><div class="d-rw">${on.map(({ reward: r, earned, now: n, of }) => `<button class="d-ln" ${go(enc('reward', r.key))}><span class="tinyd">${ringDial(earned ? 0.9999 : n / of, earned ? ic.check : LOOK[r.key]?.icon || ic.box, 'tiny')}</span><span class="grow">${r.name}<small>${earned ? 'مال توست' : `${fa(n)} از ${fa(of)}`}</small></span></button>`).join('')}</div>`);
};
const motives = el => {
  const list = visible(store.get().motivations || [], today());
  paint(el, `<h2><button ${go('motives')}>انگیزه‌ها</button><span class="v"><button class="d-ib r" ${act('add')} aria-label="افزودن انگیزه">${ic.plus}</button></span></h2><div class="d-sc">${list.map(m => `<button class="d-ln" ${act('open', { id: m.id })}>${ic.heart}<span class="grow">${esc(m.title || '') || 'عکس'}${m.kind === 'event' ? `<small>${daysLeft(m.day)}</small>` : ''}</span></button>`).join('') || '<p class="d-none">هنوز چیزی اضافه نشده</p>'}</div>`);
  acts(el, { add: () => openEditor(), open: d => openMotivationView(d.id) });
};
function me(root) {
  lay(root, 'me', main(`<div class="d-body d-me"><div class="d-col">${place('d-wl d-goal')}${place('d-wl d-plan')}</div><div class="d-col d-c2">${place()}${place('d-pn d-fam')}</div><div class="d-col d-c3">${place('d-pn d-small')}${place()}</div></div>`,
    `<header class="head d-hd"><div class="mid"><h1>من</h1></div><span class="grow"></span><button class="d-bt" ${go('feedback')}>${ic.say}گزارش و انتقاد</button></header>`),
  [[P.goal], [plan], [prizes], [P.family], [P.mag], [motives]]);
}

/* ---------------- every page ---------------- */

const alone = (name, cls = '') => (root, arg) => lay(root, `one:${name}`, main(`<div class="d-body ${cls}">${place(`d-pn d-one d-${name}`)}</div>`), [[P[name], arg]]);
const three = root => lay(root, 'goal', main(`<div class="d-body d-three">${place('d-wl d-goal')}${place()}${place()}</div>`), [[P.goal], [P.energy], [P.info]]);
const labs = (root, arg) => {
  const { all, out } = labList(), id = all.find(l => l.id === arg)?.id ?? (out[0] || all[0])?.id;
  if (id == null) split(root, 'labs', ''); else split(root, 'labs', enc('lab', id), [P.lab, id], 'd-labs');
};
const meds = (root, arg) => { if (doseList(store.profile()).length) split(root, 'meds', '', [P.medreport, arg], 'd-meds2'); else split(root, 'meds', ''); };
const recipe = (root, arg) => { const all = recipes(), id = (all.find(r => r.id === arg) || all[0])?.id; if (id == null) split(root, 'recipes', ''); else split(root, 'recipes', enc('recipe', id), [P.recipe, id]); };
const reward = (root, arg) => { const all = listNow(), x = all.find(r => r.reward.key === arg) || all.find(r => r.active && !r.earned) || all[0]; split(root, 'rewards', enc('reward', x.reward.key), [P.reward, x.reward.key]); };
const setting = name => root => split(root, 'settings', name === 'usage' ? 'account' : name, [P[name]], name === 'usage' ? 'd-deep' : '');
const says = root => lay(root, 'says', main(`<div class="d-body d-two2">${place()}${place()}</div>`), [[P.feedback], [P.reports]]);

export const DESK = {
  today: deskToday, body: deskBody, history: deskBody, kitchen, shop: kitchen, bank: kitchen, me,
  recipes: recipe, recipe, packs: alone('packs'), newfoods: alone('newfoods'),
  labs, lab: labs, labfiles: root => split(root, 'labs', 'labfiles', [P.labfiles], 'd-labs'), meds, medreport: meds,
  goal: three, energy: three, info: three, rewards: reward, reward, family: alone('family'), motives: alone('motives'),
  mag: alone('mag'), article: (root, arg) => split(root, 'mag', enc('article', arg), [P.article, arg], 'd-article'),
  settings: setting('remind'), feedback: says, reports: says,
  ...Object.fromEntries(['remind', 'hours', 'look', 'buddy', 'account', 'usage'].map(n => [n, setting(n)])),
};

/* ---------------- the menu ---------------- */

// a room and what is in it; «name:field» is the room itself with the keyboard on that field
const SUB = {
  body: [['body:kg', 'وزن و کمر'], ['body:min', 'تحرک'], ['meds', 'دارو'], ['labs', 'آزمایش']],
  kitchen: [['kitchen:buy', 'خرید'], ['recipes', 'رسپی‌ها'], ['kitchen:q', 'بانک غذا'], ['packs', 'بسته‌ها']],
  me: [['goal', 'هدف'], ['rewards', 'جوایز'], ['family', 'خانواده'], ['motives', 'انگیزه‌ها'], ['mag', 'مجله']],
};
const UNDER = { recipe: 'recipes', newfoods: 'kitchen', lab: 'labs', labfiles: 'labs', medreport: 'meds', energy: 'goal', info: 'goal', reward: 'rewards', article: 'mag', remind: 'settings', hours: 'settings', look: 'settings', buddy: 'settings', account: 'settings', usage: 'settings', shop: 'kitchen', bank: 'kitchen', history: 'body' };

export const drawMenu = nav => nav.querySelectorAll('[data-tab]').forEach(b => { b.insertAdjacentHTML('afterend', (SUB[b.dataset.tab] || []).map(([k, t]) => `<button class="sub" data-menu="${k}" data-in-room="${b.dataset.tab}">${t}</button>`).join('')); })
  || nav.insertAdjacentHTML('beforeend', `<button class="set" data-menu="settings"><span class="ni">${ic.gear}</span>تنظیمات</button>`);

// the room that is open shows what is in it; the open one of those is pressed in, else the room
export function markMenu(nav, room) {
  const { name } = route(), at = UNDER[name] || name, on = nav.querySelector(`[data-menu="${at}"]`);
  nav.querySelectorAll('[data-in-room]').forEach(b => { b.hidden = b.dataset.inRoom !== room || at === 'settings'; });
  nav.querySelectorAll('[data-tab], [data-menu]').forEach(b => (b === (on || nav.querySelector(`[data-tab=${room}]`)) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}
export function menu(to) {
  const [name, field] = to.split(':');
  if (!field) { tab(name); return; }
  if (name === 'body') bodyField(field); else wants = field;
  document.activeElement?.blur();                 // a page with a field in use is not redrawn
  if (route().name === name) dispatchEvent(new Event('tanara:redraw')); else tab(name);
}
