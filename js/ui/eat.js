/*
  Logging food, in two steps: «چه خوردی؟» and «چقدر؟» (REDESIGN-2.md; the amounts themselves are «سنجه», SAHM.md). Nothing here calls
  Hooshvareh or costs anything («غذای دلخواه» can, logFood.js).

  «چه خوردی؟»: a search with the barcode key in it, the foods they usually have in this meal, to tick, then a line of its packs (their own
  from packs.js and, while they have fewer than two, a few suggestions that suit their illnesses; domain/combos.js) and, once the share of
  the meal is used up, a line of the foods free to eat. Typing shows the foods of the bank instead; a tap on one goes straight to its amount. A food their illness keeps out (planAvoid, health.js) has a warning
  key that says why and offers two of the same kind instead.

  «چقدر؟»: each food at their own usual helping (learnedAmounts); one never logged before asks. Under it the share of the meal. «به اندازه‌ی سهم»
  takes the plate down to what the meal has left (fitUsual), as few foods as it can, with the amount before it struck through; the
  others are fitted again around one that is typed. Entries saved without it are marked `fit.plain`, so they stay out of how often the app's
  amounts are taken (SAHM.md). The carton key keeps the foods as a pack, or updates the pack they came from.

  On a computer both steps stand on «امروز» side by side (eatIn; deskToday.js, REDESIGN-2.md section 20): the foods in one place, the
  plate in another with what is already logged above it. Same state, same amounts, only drawn differently.
*/
import * as store from '../data/store.js';
import { baseMeal, frequentFoods, lastAmountFor } from '../domain/stats.js';
import { mealToLog, mealHoursOf } from '../domain/meals.js';
import { GRAM } from '../data/seedFoods.js';
import { norm, esc, fa, qtyLabel, parseNum } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { sheet, toast, confirmBox, choose, frame, say } from './dom.js';
import { ic, act, acts, cta, btn, paint, sick, overSaid, kv, empty } from './kit.js';
import { amountLabel, amountText, hasGrams, hasUnit2, amountEditor, stepped } from './units.js';
import { fitMark, usualCombos, roleOf, packKey, usualAmounts, learnedAmounts, isSweet, shareWith } from '../domain/portion.js';
import { fitUsual, SANJEH_VERSION } from '../domain/fit.js';
import { mealCombos, shortName, libKey, freeFoods } from '../domain/combos.js';
import { COMBOS } from '../data/combos.js';
import { packs, savePack, askPack, keepPack, deletePack, hideKey, hidden } from './packs.js';
import { planAvoid, foodNutr, foodTags } from '../ai/foodTags.js';
import { TAG_SAYS } from '../domain/health.js';
import { dayState, fastNow } from './day.js';
import { mealChip, pickMeal, openEntrySheet } from './meal.js';
import { openCustom, scanFood } from './logFood.js';
import { cheer } from './mascot.js';

const SUGGEST = 3;        // suggested packs shown while they have fewer than two of their own
const USUAL = 10;         // foods of this meal to tick
const RESULTS = 40;       // search results shown
const OVER = 15;          // calories over the share that still count as in it (fit.js)
// the unit each food was last shown in, so it comes back that way: { food id: 'u' | 'u2' | 'g' }
const UNIT_KEY = 'unit_pref';
const unitPrefs = () => store.note(UNIT_KEY)?.data || {};

// the packs of a meal: their own (a snack's packs serve both snacks), then suggestions
export function packsFor(day, meal) {
  const s = store.get();
  const byId = new Map(s.foods.map(f => [f.id, f]));
  const avoid = planAvoid();
  const own = packs().filter(p => p.meals.includes(baseMeal(meal)))
    .map(p => ({ key: `p:${p.id}`, name: p.name, foods: p.ids.map(id => byId.get(id)).filter(Boolean), pack: p, own: true }))
    .filter(p => p.foods.length);
  if (own.length >= 2) return own;
  const sug = mealCombos({
    meal: baseMeal(meal), foods: s.foods, starters: COMBOS, hidden: hidden(), avoid,
    usual: usualCombos(s.entries, s.foods, day, baseMeal(meal), { limit: 12 }),
    dislikes: store.profile()?.planPrefs?.dislikes || '',
  }).filter(c => c.kind !== 'own' && !own.some(o => packKey(o.foods.map(f => f.id)) === packKey(c.ids)))
    .slice(0, SUGGEST).map(c => ({ ...c, sug: true }));
  return [...own, ...sug];
}
// a suggested pack turned down
export const hidePack = c => hideKey(c.kind === 'starter' ? libKey(c.lib.id) : packKey(c.ids));

/*
  start: foods to begin with; the sheet opens on their amounts.
  making: true — the foods ticked become a pack instead of a meal (from the page of packs).
*/
let desk = null; // on a computer «امروز» takes the logging over, when it can (deskToday.js)
export const setDesk = fn => { desk = fn; };
export function openEat(o = {}) { if (o.making || !desk?.(o)) eating(o); }
// places: { plate, pick }, two elements of the page in place of a sheet
export const eatIn = (places, day, meal) => eating({ day, meal }, places);

function eating({ day = today(), meal = null, start = null, making = false }, places = null) {
  const D = () => dayState(day);
  let cur = meal || (D().fast ? fastNow() : day === today() ? mealToLog(mealHoursOf(store.profile())) : 'lunch');
  if (!D().meals[cur]) cur = fastNow(); // a pack's meal on a fasting day
  let view_ = 'pick';
  let query = '';
  let picked = [];          // the foods ticked (a typed-in one may have no id)
  let from = null;          // the pack the foods came from
  let edited = false;       // its foods changed since
  let kept = false;         // it was kept from this sheet: its key stays, lit
  let why = null;           // the food whose reason is open
  let fit = false;          // «به اندازه‌ی سهم»
  let was = null;           // before it: the amounts shown and the ones typed
  let open = null;          // the food whose amount is being changed
  let typed = null;         // what stands in its box while they type
  const locks = new Map();  // food → amount they set, in its own unit
  const shown = new Map();  // food → the unit it is shown in now: 'u', 'u2' or 'g'
  let off = null, saved = false;

  const avoidOf = () => planAvoid() || (() => null);
  const isPicked = f => picked.some(p => p === f || (p.id && p.id === f.id));
  const foodOf = id => store.get().foods.find(x => x.id === id);
  const listen = () => { off ||= store.subscribe(() => { if ((places?.plate || body).isConnected) draw(); }); };
  let body = null;

  const draw = () => { listen(); if (places) drawBoth(); else if (view_ === 'plate') drawPlate(); else drawPick(); };
  const find = q => (places ? places.pick.querySelector(q) || places.plate.querySelector(q) : body.querySelector(q));
  const tick = (f, on = !isPicked(f)) => {
    if (!f) return;
    if (on && !isPicked(f)) picked.push(f);
    if (!on) { picked = picked.filter(p => !(p === f || (p.id && p.id === f.id))); locks.delete(f); }
    if (from) edited = true;
  };
  const changeMeal = async () => { const v = await pickMeal(D().meals, cur); if (v) { cur = v; draw(); } };

  /* ---------------- «چه خوردی؟» ---------------- */

  const freqOf = limit => frequentFoods(store.get().entries, store.get().foods, day, cur, limit).map(x => x.food);
  const rank = () => new Map(freqOf(60).map((f, n) => [f.id, n]));
  // what they usually have in this meal; until they have logged it, the foods of the app's combos for it
  function usuals() {
    const mine = freqOf(USUAL);
    if (mine.length) return mine;
    const avoid = avoidOf(), names = new Set(COMBOS.filter(c => c.meals.includes(baseMeal(cur) === 'snack' ? 'snack' : cur)).flatMap(c => c.foods).map(norm));
    return store.get().foods.filter(f => names.has(norm(f.name)) && !avoid(f.id)).slice(0, USUAL);
  }
  function hits() {
    const q = norm(query.trim()), s = store.get(), freq = rank();
    // a word of the name starts with it («نان» finds «نان سنگک», not «یونانی»); anywhere only when nothing does
    const words = f => String(f.name).split(/[\s\u200c()\/،,-]+/).map(norm).filter(Boolean);
    let found = s.foods.filter(f => words(f).some(w => w.startsWith(q)) || norm(f.name).startsWith(q));
    if (!found.length) found = s.foods.filter(f => norm(f.name).includes(q));
    return found.sort((a, b) => (norm(a.name).indexOf(q) === 0 ? 0 : 1) - (norm(b.name).indexOf(q) === 0 ? 0 : 1)
      || (freq.get(a.id) ?? 999) - (freq.get(b.id) ?? 999) || a.name.localeCompare(b.name, 'fa')).slice(0, RESULTS);
  }
  // two of the same kind that are not marked, the ones they eat in this meal first
  const instead = f => {
    const avoid = avoidOf(), role = roleOf(f), freq = rank();
    return store.get().foods.filter(x => x.id !== f.id && roleOf(x) === role && !avoid(x.id))
      .sort((a, b) => (freq.get(a.id) ?? 999) - (freq.get(b.id) ?? 999) || a.name.localeCompare(b.name, 'fa')).slice(0, 2);
  };
  const straight = (icon, t, a, s = '') => `<button class="pickl" ${a}><span class="ico">${icon}</span><span class="grow">${t}${s ? `<small>${s}</small>` : ''}</span><span class="go">${ic.l}</span></button>`;
  const per = f => `${esc(f.unit === GRAM ? '۱۰۰ گرم' : f.unit)} · ${fa(Math.round(f.unit === GRAM ? f.kcal * 100 : f.kcal))} کالری`;
  function item(f, hit, avoid) {
    const on = isPicked(f), bad = f.id && avoid(f.id), opened = bad && why === f.id, name = esc(hit ? f.name : shortName(f.name));
    return `<div${opened ? ' class="wide"' : ''}><div class="row">${hit && !making ? straight(ic.plus, name, act('straight', { f: f.id }), per(f)) : `<button class="pickl grow ${on ? 'on' : ''}" role="checkbox" aria-checked="${on}" ${act('tick', { f: f.id || picked.indexOf(f) })}><span class="ck">${ic.check}</span><span class="grow">${name}</span></button>`}${bad ? `<button class="mini w" ${act('why', { f: f.id })} aria-expanded="${opened}" aria-label="${name} برای تو مناسب نیست، چرا؟">${ic.warn}</button>` : ''}</div>
      ${opened ? `<div class="alt"><p>${esc(shortName(f.name))} ${TAG_SAYS[bad]}. به‌جایش:</p><div class="chips">${instead(f).map(a => `<button class="chip" ${act('swap', { f: f.id, v: a.id })}>${esc(shortName(a.name))}</button>`).join('')}</div></div>` : ''}</div>`;
  }
  // one line of small keys that slides sideways: the packs, and the foods free to eat
  const sidel = (label, keys) => (keys.length ? `<div class="sidel" role="group" aria-label="${label}">${keys.join('')}</div>` : '');
  // what they usually have comes first, two to a line (the owner, 2026-12-27)
  // «هر وقت گرسنه شدی»: free to eat, once the share of the meal is used up
  const freeNow = st => (st.eaten < st.share ? [] : freeFoods(store.get().foods, store.get().entries, day, cur, { avoid: planAvoid() }).filter(f => !isPicked(f)));
  function drawPick() {
    view_ = 'pick';
    const q = query.trim(), avoid = avoidOf(), found = q ? hits() : null, st = D().standing(cur);
    const free = q || making ? [] : freeNow(st);
    const list = q || making ? [] : packsFor(day, cur), us = q ? [] : usuals();
    const rows = found || [...picked.filter(p => !us.some(f => f === p || f.id === p.id)), ...us].filter(f => !free.includes(f));
    const n = picked.length, slid = [...body.querySelectorAll('.sidel')].map(x => x.scrollLeft);
    paint(body, frame(making ? 'بسته‌ی تازه' : 'چه خوردی؟', `<div class="srch">${ic.search}<input type="search" data-in="q" autocomplete="off" enterkeyhint="search" aria-label="جست‌وجوی غذا" placeholder="جست‌وجو" value="${esc(query)}">${query
        ? `<button class="mini" ${act('clearq')} aria-label="پاک کردن">${ic.x}</button>` : making ? '' : `<button class="mini" ${act('scan')} aria-label="بارکد">${ic.bar}</button>`}</div>
      <div class="list${q ? '' : ' two'}">${rows.map(f => item(f, !!found, avoid)).join('')}${q && !making ? straight(ic.pen, `«${esc(q)}» را خودم می‌نویسم`, act('custom')) : ''}</div>
      ${sidel('بسته‌ها', list.map(c => { const b = c.foods.map(f => f.id && avoid(f.id)).find(Boolean); return `<button class="chip" ${act('pack', { k: c.key })}>${ic.carton}${esc(c.name)}${b ? sick(TAG_SAYS[b]) : ''}</button>`; }))}
      ${sidel('هر وقت گرسنه شدی', free.map(f => `<button class="chip" ${act('straight', { f: f.id })}>${ic.leaf}${esc(shortName(f.name))}</button>`))}`,
    making ? cta('ذخیره‌ی بسته', act('make'), packable().length < 2) : n && !q ? cta(`ادامه${n > 1 ? `، ${fa(n)} غذا` : ''}`, act('plate')) : '',
    { sub: mealChip(D().meals[cur] || '') }));
    body.querySelectorAll('.sidel').forEach((x, k) => { x.scrollLeft = slid[k] || 0; });
  }

  /* ---------------- «چقدر؟» ---------------- */

  // the units a food can be shown in: its own, its second one, grams; the second one only when half-steps of it can say the same amount
  // closely (½ بشقاب for one کفگیر of rice would be a quarter more)
  const u2Close = (f, qty) => {
    if (!hasUnit2(f) || !(qty > 0)) return false;
    const exact = qty * Number(f.grams) / Number(f.grams2), q = Math.max(0.5, Math.round(exact * 2) / 2);
    return Math.abs(q - exact) / exact <= 0.1;
  };
  const modesOf = (f, qty = null) => ['u', (qty == null ? hasUnit2(f) : u2Close(f, qty)) && 'u2', f.unit !== GRAM && hasGrams(f) && 'g'].filter(Boolean);
  const modeOf = (f, qty) => {
    if (f.unit === GRAM) return 'u';
    if (shown.has(f)) return shown.get(f);
    const ms = modesOf(f, qty), pref = f.id && unitPrefs()[f.id];
    if (pref && ms.includes(pref)) return pref;
    // never chosen: the way they logged it last time
    const last = f.id && store.get().entries.some(e => e.food_id === f.id) ? lastAmountFor(store.get().entries, f, cur) : null;
    const m = last?.grams ? 'g' : last?.unit2 ? 'u2' : 'u';
    return ms.includes(m) ? m : 'u';
  };
  // how many of the food's own unit one of the mode's is
  const unitsIn = (f, m) => (m === 'g' ? 1 / Number(f.grams) : m === 'u2' ? Number(f.grams2) / Number(f.grams) : 1);
  // the amount as shown, rounded to what can be measured in that unit, and in the food's own units; one they typed stays as they typed it
  const view = (f, qty, m = modeOf(f, qty), exact = locks.has(f)) => {
    const g = Number(f.grams);
    let q = qty, units = qty, unit = f.unit;
    if (m === 'g') { q = exact ? Math.round(qty * g) : Math.max(5, Math.round(qty * g / 5) * 5); units = q / g; unit = GRAM; }
    if (m === 'u2') { const x = qty * g / Number(f.grams2); q = exact ? Math.round(x * 100) / 100 : Math.max(0.5, Math.round(x * 2) / 2); units = q * unitsIn(f, 'u2'); unit = f.unit2; }
    return { m, q, unit, units, kcal: units * (Number(f.kcal) || 0), protein: units * (Number(f.protein) || 0) };
  };
  const amt = v => amountLabel(v.q, v.unit);
  // the most that can be typed: 3 kilos of it, or 50 of a unit without a weight (but for one that is a millilitre)
  const most = (f, m) => {
    const g = m === 'g' || f.unit === GRAM ? 1 : Number(m === 'u2' ? f.grams2 : f.grams);
    return g > 0 ? Math.max(50, 3000 / g) : /سی.?سی|میلی/.test(f.unit) ? 3000 : 50;
  };
  // what stands in the box of the open food is no amount: it is neither shown nor logged as one
  const nonsense = f => { if (f !== open || !typed?.trim()) return false; const n = parseNum(typed); return !(n > 0 && n <= most(f, shown.get(f))); };
  // what the mode is for the editor's ready amounts: grams for a food weighed in them too
  const edMode = (f, m) => (m === 'g' || f.unit === GRAM ? 'g' : m);

  function plate() {
    picked = picked.map(c => { const f = (c.id && foodOf(c.id)) || c; if (f === c) return c; for (const m of [locks, shown, was?.locks, was?.shown]) if (m?.has(c)) { m.set(f, m.get(c)); m.delete(c); } if (open === c) open = f; return f; });
    const s = store.get(), state = D(), b = state.budgetFor(cur), budget = Math.max(0, Math.round(b.kcal));
    const learned = learnedAmounts(s.entries, picked, day, { meal: cur });
    const opts = { proteinMax: b.proteinMax ?? null, proteinMin: b.proteinMin ?? null, usual: learned, carbMax: b.carbMax ?? null, carbsOf: f => foodNutr(f)?.c ?? 0, sodiumMax: b.sodiumMax ?? null, sodiumOf: f => foodNutr(f)?.na ?? 0, sweetOf: f => isSweet(f, foodTags(f)) };
    // what they are most likely to have now (learnedAmounts, version 6), the plate cut as little as it can be (fit.js; SAHM.md, the user's choice of 2026-12-06)
    const lockedNow = Object.fromEntries(picked.map((f, i) => [i, locks.get(f)]).filter(([, q]) => q != null));
    const app = fitUsual(picked, budget, {}, opts), r = fit && Object.keys(lockedNow).length ? fitUsual(picked, budget, lockedNow, opts) : app;
    // each at its usual helping, or as they typed it; one never logged before is asked, unless it has no calories
    const now = picked.map((f, i) => (nonsense(f) ? null : locks.get(f) ?? (fit ? r.items[i].qty : f.id && learned.has(f.id) || r.items[i].free ? r.items[i].usual : null)));
    return { state, b, budget, opts, app, r, now, views: picked.map((f, i) => (now[i] == null ? null : view(f, now[i]))) };
  }

  // the plate with its share, its nutrients and what is wrong with it
  function facts() {
    const { state, b, budget, app, r, now, views } = plate(), avoid = avoidOf(), had = state.itemsOf(cur), n = picked.length;
    const sum = (xs, k) => xs.reduce((a, x) => a + (Number(x?.[k]) || 0), 0), carbs = f => foodNutr(f)?.c ?? 0;
    const hadK = Math.round(sum(had, 'kcal')), kcal = Math.round(sum(views, 'kcal')), share = shareWith(state.standing(cur), budget), over = kcal + hadK > share + OVER;
    const hadC = b.carbMax == null ? 0 : had.reduce((a, e) => { const f = foodOf(e.food_id), g = f && (e.unit === GRAM ? Number(e.qty) / (Number(f.grams) || 1) : e.unit === f.unit2 ? Number(e.qty) * unitsIn(f, 'u2') : Number(e.qty)); return a + (f ? carbs(f) * g : 0); }, 0);
    const c = picked.reduce((a, f, i) => a + carbs(f) * (views[i]?.units || 0), hadC), cTop = b.carbMax == null ? null : b.carbMax + hadC, cOver = fit ? r.carbOver : cTop != null && c > cTop + 2;
    const hadP = sum(had, 'protein'), p = sum(views, 'protein') + hadP, pTop = b.proteinMax ?? null, pGoal = pTop ?? b.proteinMin ?? null, pOver = pTop != null && p - hadP > pTop + 0.5;
    const ask = now.findIndex(q => q == null);
    // the app's amount beside the one shown, when it is less
    const less = i => !app.items[i].free && (now[i] == null || view(picked[i], app.items[i].qty, views[i].m, false).units < views[i].units - 1e-6);
    const differs = fit || picked.some((f, i) => less(i));
    const ids = packable(), own = from?.own, same = from && !edited && own, canKeep = ids.length >= 2 && !same;
    const drop = fit && r.over && r.drop != null && n > 1 ? r.drop : null;
    const more = ask < 0 ? suggest(b, r, had) : [];
    return { state, b, budget, app, r, now, views, avoid, had, hadK, kcal, share, over, c, cTop, cOver, hadP, p, pGoal, pOver, ask, less, differs, own, same, canKeep, drop, more };
  }

  function drawPlate() {
    view_ = 'plate';
    if (!picked.length) { from = null; fit = false; was = null; return drawPick(); }
    const { state, app, views, avoid, hadK, kcal, share, over, c, cTop, cOver, hadP, p, pGoal, pOver, ask, less, differs, own, same, canKeep, drop, more } = facts();
    paint(body, frame('چقدر؟', `<div class="list">${picked.map((f, i) => {
        const v = views[i], bad = f.id && avoid(f.id), name = esc(shortName(f.name)), opened = open === f, w = fit && !locks.has(f) && was?.shown.get(f);
        const hint = w && w !== amt(v) ? `<s>${w}</s>` : !fit && less(i) ? `<small>سهم ${amt(view(f, app.items[i].qty, v?.m, false))}</small>` : '';
        const m = v?.m ?? modeOf(f, null), em = edMode(f, m), ms = f.unit === GRAM ? [['g', GRAM]] : [...new Set([...modesOf(f), m])].map(x => [x, x === 'u' ? f.unit : x === 'u2' ? f.unit2 : GRAM]);
        return `<div class="pl"><div class="row"><span class="grow">${name}${bad ? sick(TAG_SAYS[bad]) : ''}${hint}</span><button class="amt ${v ? '' : 'ask'}" ${act('exp', { i })} aria-expanded="${opened}" aria-label="مقدار ${name}${v ? `، ${amt(v)}` : ''}">${v ? amt(v) : 'چقدر؟'}</button></div>
          ${opened ? `${amountEditor({ k: i, text: typed ?? (v ? (v.unit === GRAM ? fa(Math.round(v.q)) : fa(v.q, 2)) : ''), at: v?.q ?? null, modes: ms, mode: em, bad: nonsense(f) && parseNum(typed) > 0 })}<button class="rm" ${act('rm', { i })}>${ic.trash}برداشتن</button>` : ''}</div>`;
      }).join('')}</div>
      <div class="chips"><button class="chip" ${act('back')}>${ic.plus}غذا</button>${more.map(f => `<button class="chip" ${act('addp', { f: f.id })}>${ic.plus}${esc(shortName(f.name))}</button>`).join('')}</div>`,
    `${kcal || share > 0 ? `<div class="share">${kv('<b>سهم وعده</b>', `<b>${fa(kcal + hadK)}</b>${share > 0 ? ` از ${fa(share)}` : ''} کالری${over ? overSaid : ''}`)}<div class="track fat">${over
        ? `<i class="lit" style="width:${share / (kcal + hadK) * 100}%"></i><i class="over" style="width:${100 - share / (kcal + hadK) * 100}%"></i>` : `<i class="lit" style="width:${share ? Math.min(100, (kcal + hadK) / share * 100) : 0}%"></i>`}</div>
        ${kv(`<span class="${pOver ? 'amb' : ''}">پروتئین <b>${fa(Math.round(p))}</b>${pGoal != null ? ` از ${fa(Math.round(pGoal + hadP))}` : ''} گرم${pOver ? ' ▲' : ''}</span>`, cTop != null ? `<span class="${cOver ? 'amb' : ''}">کربوهیدرات <b>${fa(Math.round(c))}</b> از ${fa(Math.round(cTop))}${cOver ? ' ▲' : ''}</span>` : '')}</div>` : ''}
      ${drop != null ? `<button class="chip" ${act('rm', { i: drop })}>بدون «${esc(shortName(picked[drop].name))}» جا می‌شود</button>` : ''}
      <div class="row">${differs ? btn(fit ? 'برگردان' : 'به اندازه‌ی سهم', `${act('fit')} aria-pressed="${fit}"`) : ''}${ask >= 0 ? btn(shortName(picked[ask].name).length > 14 ? 'چقدر؟' : `${esc(shortName(picked[ask].name))} چقدر؟`, act('ask', { i: ask }), 'grow') : `<button class="cta grow" ${act('save')}>ثبت</button>`}</div>`,
    { sub: `<small>${state.meals[cur] || ''}</small>`, end: canKeep || (same && kept) ? `<button class="key round ${same ? 'lit' : ''}" ${same ? '' : act('keep')} aria-pressed="${!!same}" aria-label="${own ? `ذخیره در بسته‌ی ${esc(from.name)}` : 'نگه داشتن به اسم یک بسته'}">${ic.carton}</button>` : '' }));
  }

  const toPlate = () => {
    view_ = 'plate'; query = ''; why = null; open = null; typed = null;
    const { now } = plate(), i = now.findIndex(q => q == null);
    if (i >= 0) open = picked[i];
    draw();
    if (!places) body.querySelector('.sb').scrollTop = 0;
  };
  // the unit food i is shown in
  const unitOn = i => plate().views[i]?.m ?? modeOf(picked[i], null);
  // the amount of food i, in that unit
  const setAmount = (i, n) => { const m = unitOn(i), f = picked[i]; shown.set(f, m); if (n > 0) locks.set(f, n * unitsIn(f, m)); else locks.delete(f); };

  // a pack holds foods of the bank only (one typed in has no id)
  const packable = () => [...new Set(picked.map(f => f.id).filter(Boolean))];

  /*
    What the plate could do with, one of each: a vegetable for a main meal without one, a protein-rich food when it is short of it, and with the kidney
    protein limit, when the plate stays under three quarters of its calories, a food that gives energy with little protein (the clinical
    review of 2026-11-20: a kidney diet needs its energy, KDIGO). Their conditions' foods are left out.
  */
  function suggest(b, r, had) {
    const avoid = avoidOf(), on = new Set(picked.map(f => f.id).filter(Boolean)), s = store.get(), freq = rank();
    // foods that belong to this meal: in the app's combos for it (an egg at breakfast, not a chicken breast)
    const fits = new Set(COMBOS.filter(c => c.meals.includes(baseMeal(cur) === 'snack' ? 'snack' : cur === 'snack2' ? 'lunch' : cur)).flatMap(c => c.foods).map(norm));
    // the one eaten in this meal first, then one of the app's combos for it, then `then`
    const best = (ok, then) => s.foods.filter(f => !on.has(f.id) && !avoid(f.id) && ok(f)).sort((a, z) => (freq.get(a.id) ?? 99) - (freq.get(z.id) ?? 99)
      || (fits.has(norm(z.name)) ? 1 : 0) - (fits.has(norm(a.name)) ? 1 : 0) || then(a, z))[0];
    const dense = f => (Number(f.protein) || 0) / Number(f.kcal), light = f => (Number(f.kcal) || 0) / (Number(f.grams) || 100);
    return [
      b.main && ![...picked, ...had].some(f => f.is_veg) && best(f => f.is_veg && roleOf(f) === 'veg', (a, z) => light(a) - light(z)),
      r.proteinShort && best(f => Number(f.kcal) > 0 && dense(f) * 4 >= 0.2 && roleOf(f) !== 'drink', (a, z) => dense(z) - dense(a)),
      b.proteinMax != null && b.kcal > 0 && r.total < 0.75 * Math.round(b.kcal) && best(f => Number(f.kcal) > 0 && dense(f) * 4 < 0.08 && !['drink', 'veg', 'fat', 'treat'].includes(roleOf(f)), (a, z) => dense(a) - dense(z)),
    ].filter(Boolean);
  }

  async function keep() {
    const ids = packable();
    if (from?.own) {
      const p = savePack({ ...from.pack, ids });
      from = { ...from, pack: p }; edited = false; kept = true;
      toast('بسته به‌روز شد');
      return draw();
    }
    const p = await keepPack({ name: from?.name, meal: cur, ids, from: from?.kind === 'starter' ? from.lib.id : null });
    if (!p) return;
    from = { key: `p:${p.id}`, name: p.name, pack: p, own: true }; edited = false; kept = true;
    toast('بسته ذخیره شد');
    draw();
  }

  function save() {
    const { b, budget, opts, app, now, views } = plate();
    if (now.some(q => q == null)) return;
    // the app's own answer for these foods, with nothing set by hand, in the unit each is logged in (SAHM.md, phase 1),
    // the usual amount it started from, and version 5's answer beside it, to compare the two on what is really eaten
    const old = fit ? fitUsual(picked, budget, {}, { ...opts, usual: usualAmounts(store.get().entries, store.get().foods, day, { meal: cur }) }) : null;
    const rows = picked.map((f, i) => {
      const v = views[i], s = view(f, app.items[i].qty, v.m, false), usual = view(f, app.items[i].usual, v.m, false).q, hand = locks.has(f);
      // their own amounts: only what was logged beside their usual helping
      const mark = fit ? fitMark({ v: SANJEH_VERSION, sug: s.q, sugKcal: s.kcal, qty: v.q, hand, budget, proteinMin: b.proteinMin ?? null, proteinMax: b.proteinMax ?? null, carbMax: b.carbMax ?? null, sodiumMax: b.sodiumMax ?? null, usual, sug2: view(f, old.items[i].qty, v.m, false).q })
        : fitMark({ v: SANJEH_VERSION, plain: true, sug: s.q, sugKcal: s.kcal, qty: v.q, hand, budget, usual });
      return store.saveEntry({ day, meal: cur, food_id: f.id || null, name: f.name, unit: v.unit, qty: v.q, kcal: v.kcal, protein: v.protein, is_veg: !!f.is_veg, fit: mark });
    });
    cheer('entry');
    const n = rows.length, text = from && !edited ? `${from.name} ثبت شد` : n > 1 ? `${fa(n)} غذا در ${D().meals[cur]} ثبت شد` : `${shortName(picked[0].name)}، ${amountText(views[0].q, views[0].unit)} ثبت شد`;
    saved = true;
    if (places) { picked = []; from = was = open = typed = null; edited = kept = fit = false; locks.clear(); shown.clear(); draw(); } else sheet.closeAll();
    toast(text, () => rows.forEach(e => store.deleteEntry(e.id)));
  }

  // holding a pack: their own is renamed or deleted, a suggestion is turned down
  async function packMenu(key) {
    const c = packsFor(day, cur).find(x => x.key === key);
    if (!c) return;
    const v = await choose(c.name, c.own ? [{ value: 'rename', label: 'تغییر اسم' }, { value: 'del', label: 'حذف بسته' }] : [{ value: 'hide', label: 'پیشنهاد نکن' }], null);
    if (v === 'rename') { const r = await askPack(c.name); if (r) savePack({ ...c.pack, name: r.name }); }
    if (v === 'del' && await confirmBox(`بسته‌ی «${esc(c.name)}» حذف شود؟`, 'حذف')) deletePack(c.pack);
    if (v === 'hide') hidePack(c);
  }

  // a food from the barcode or typed in: beside the others when some are ticked, or when the kidney's or the sugar's limit has to be seen first; else it is logged there and then
  const joins = (f, a = null) => { tick(f, true); const x = picked.find(p => p === f || (p.id && p.id === f.id)); if (a) { const m = a.unit === GRAM && f.unit !== GRAM ? 'g' : f.unit2 && a.unit === f.unit2 ? 'u2' : 'u'; shown.set(x, m); locks.set(x, a.qty * unitsIn(f, m)); } toPlate(); };
  const custom = extra => { const b = D().budgetFor(cur); return { day, meal: cur, meals: D().meals, query: query.trim(), onSaved: () => { saved = true; }, done: picked.length || b.proteinMax != null || b.carbMax != null ? joins : null, ...extra }; };

  const entryOf = id => store.get().entries.find(x => x.id === id);

  /* ---------------- both at once, on a computer ---------------- */

  const key = (icon, name, a, label) => `<button class="d-ib" ${act(name, a)} aria-label="${label}">${icon}</button>`;
  const steps = (name, k, v, inner) => `<span class="d-st"><button ${act(name, { ...k, by: -1 })} aria-label="${v} کمتر">${ic.minus}</button>${inner}<button ${act(name, { ...k, by: 1 })} aria-label="${v} بیشتر">${ic.plus.replace('role="img" aria-label="افزودن"', 'aria-hidden="true"')}</button></span>`;
  const num = (q, unit) => (unit === GRAM ? fa(Math.round(q)) : qtyLabel(q));
  function drawBoth() {
    if (!picked.length) { from = null; fit = false; was = null; }
    const { state, app, views, avoid, had, hadK, kcal, share: room, over: past, c, cTop, cOver, hadP, p, pGoal, pOver, ask, less, differs, own, same, canKeep, drop, more } = facts(), n = picked.length, st = state.standing(cur), all = kcal + hadK;
    // nothing on the plate: what is logged stands against the meal's own share, as in the list of the meals
    const share = n ? room : Math.round(st.share), over = n ? past : st.over;
    const logged = had.map(e => {
      const name = esc(shortName(e.name)), bad = e.food_id && avoid(e.food_id);
      return `<div class="d-ln d-had"><span class="d-in">${ic.check}</span><button class="grow d-nm" ${act('entry', { id: e.id })} aria-label="${name}، ویرایش">${name}${bad ? sick(TAG_SAYS[bad]) : ''}<small>${esc(e.unit)}</small></button>${steps('eq', { id: e.id }, name, `<b>${num(Number(e.qty), e.unit)}</b>`)}<span class="d-kc">${fa(Math.round(e.kcal))}<small> کالری</small></span>${key(ic.x, 'edel', { id: e.id }, `حذف ${name}`)}</div>`;
    }).join('');
    const rows = picked.map((f, i) => {
      const v = views[i], bad = f.id && avoid(f.id), name = esc(shortName(f.name)), opened = open === f, w = fit && !locks.has(f) && was?.shown.get(f);
      const m = v?.m ?? modeOf(f, null), ms = f.unit === GRAM ? [['g', GRAM]] : [...new Set([...modesOf(f), m])].map(x => [x, x === 'u' ? f.unit : x === 'u2' ? f.unit2 : GRAM]);
      const hint = w && w !== amt(v) ? ` · <s>${w}</s>` : !fit && less(i) ? ` · سهم ${amt(view(f, app.items[i].qty, v?.m, false))}` : '';
      return `<div class="d-row"><div class="d-ln"><span class="grow d-nm">${name}${bad ? sick(TAG_SAYS[bad]) : ''}<small>${esc(v?.unit ?? f.unit)}${hint}</small></span>${steps('q', { k: i }, name, `<button class="d-am ${v ? '' : 'ask'}" ${act('exp', { i })} aria-expanded="${opened}" aria-label="مقدار ${name}${v ? `، ${amt(v)}` : ''}">${v ? num(v.q, v.unit) : 'چقدر؟'}</button>`)}<span class="d-kc">${v ? `${fa(Math.round(v.kcal))}<small> کالری</small>` : ''}</span>${key(ic.x, 'rm', { i }, `برداشتن ${name}`)}</div>
        ${opened ? amountEditor({ k: i, text: typed ?? (v ? (v.unit === GRAM ? fa(Math.round(v.q)) : fa(v.q, 2)) : ''), at: v?.q ?? null, modes: ms, mode: edMode(f, m), bad: nonsense(f) && parseNum(typed) > 0 }) : ''}</div>`;
    }).join('');
    const max = Math.max(all, share) || 1, sides = share - all;
    places.plate.toggleAttribute('data-unsaved', n > 0);
    paint(places.plate, `<h2 class="d-t">${state.meals[cur] || ''}<span class="v">${!n && st.share > 0 ? `سهم <b>${fa(st.share)}</b>` : ''}</span></h2>
      <div class="d-sc">${logged}${rows}${!had.length && !n ? empty(ic.bowl) : ''}${n && more.length ? `<div class="chips">${more.map(f => `<button class="chip" ${act('addp', { f: f.id })}>${ic.plus}${esc(shortName(f.name))}</button>`).join('')}</div>` : ''}</div>
      <div class="d-ft">${all || n ? `<div class="share">${kv(`<b>${fa(all)}</b>${share > 0 ? ` از ${fa(share)}` : ''} کالری${over ? overSaid : ''}`, share > 0 ? (sides >= 0 ? `<b>${fa(sides)}</b> مانده` : `<b>${fa(-sides)}</b> بیشتر`) : '')}<div class="track">${over
        ? `<i class="lit" style="width:${share / max * 100}%"></i><i class="over" style="width:${100 - share / max * 100}%"></i>` : `<i class="lit" style="width:${share ? Math.min(100, all / share * 100) : 0}%"></i>`}</div>
        ${kv(`<span class="${pOver ? 'amb' : ''}">پروتئین <b>${fa(Math.round(p))}</b>${pGoal != null ? ` از ${fa(Math.round(pGoal + hadP))}` : ''} گرم${pOver ? ' ▲' : ''}</span>`, cTop != null ? `<span class="${cOver ? 'amb' : ''}">کربوهیدرات <b>${fa(Math.round(c))}</b> از ${fa(Math.round(cTop))}${cOver ? ' ▲' : ''}</span>` : '')}</div>` : ''}
      ${n && drop != null ? `<button class="chip" ${act('rm', { i: drop })}>بدون «${esc(shortName(picked[drop].name))}» جا می‌شود</button>` : ''}
      ${n ? `<div class="d-acts">${differs ? `<button class="d-bt" ${act('fit')} aria-pressed="${fit}">${fit ? 'برگردان' : 'به اندازه‌ی سهم'}</button>` : ''}${canKeep || (same && kept) ? `<button class="d-bt" ${same ? 'disabled' : act('keep')} aria-label="${own ? `ذخیره در بسته‌ی ${esc(from.name)}` : 'نگه داشتن به اسم یک بسته'}">${same ? ic.check : ic.carton}بسته</button>` : ''}${ask >= 0
        ? `<button class="d-bt grow" ${act('ask', { i: ask })}>${esc(shortName(picked[ask].name))} چقدر؟</button>` : `<button class="d-bt p grow" ${act('save')}>ثبت</button>`}</div>` : ''}</div>`);

    const q = query.trim(), found = q ? hits() : null, free = q ? [] : freeNow(st), us = q ? [] : usuals(), list = q ? [] : packsFor(day, cur);
    const foods = found || [...picked.filter(x => !us.some(f => f === x || f.id === x.id)), ...us].filter(f => !free.includes(f));
    paint(places.pick, `<div class="srch">${ic.search}<input type="search" data-in="q" autocomplete="off" enterkeyhint="search" aria-label="جست‌وجوی غذا" placeholder="جست‌وجو" value="${esc(query)}">${query
        ? `<button class="mini" ${act('clearq')} aria-label="پاک کردن">${ic.x}</button>` : `<button class="mini" ${act('scan')} aria-label="بارکد">${ic.bar}</button>`}</div>
      <div class="d-sc"><div class="list">${foods.map(f => item(f, !!found, avoid)).join('')}${q ? straight(ic.pen, `«${esc(q)}» را خودم می‌نویسم`, act('custom')) : ''}</div>
      ${list.length ? `<h2>بسته‌ها</h2><div class="list">${list.map(x => { const b = x.foods.map(f => f.id && avoid(f.id)).find(Boolean); return `<button class="pickl" ${act('pack', { k: x.key })}><span class="ico">${ic.carton}</span><span class="grow">${esc(x.name)}${b ? sick(TAG_SAYS[b]) : ''}</span></button>`; }).join('')}</div>` : ''}
      ${free.length ? `<h2>هر وقت گرسنه شدی</h2><div class="list">${free.map(f => `<button class="pickl" ${act('straight', { f: f.id })}><span class="ico">${ic.leaf}</span><span class="grow">${esc(shortName(f.name))}</span></button>`).join('')}</div>` : ''}</div>`);
  }

  let heldAt = 0;
  // everything a tap, a hold or a key does, on the sheet or on each of the two places of a computer
  const wire = el => {
    // with a keyboard, Enter takes the first food found
    if (places) el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.in === 'q' && query.trim()) { e.preventDefault(); e.stopImmediatePropagation(); el.querySelector('.pickl:is([data-act=straight], [data-act=tick])')?.click(); find('[data-in=q]')?.focus({ preventScroll: true }); } });
    let timer = null;
    el.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-act=pack]');
      if (b) timer = setTimeout(() => { heldAt = performance.now(); packMenu(b.dataset.k); }, 500);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(t => el.addEventListener(t, e => { if (t !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 3) clearTimeout(timer); }));
    // the menu key and the right button of a mouse do the same; under a finger the hold has already done it
    el.addEventListener('contextmenu', e => { const b = e.target.closest('[data-act=pack]'); if (!b) return; e.preventDefault(); clearTimeout(timer); if (e.pointerType !== 'touch') packMenu(b.dataset.k); });
    el.addEventListener('focusin', e => { if (e.target.matches('[data-in=qty]') && typed == null) e.target.select(); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); } });
    acts(el, {
      pickmeal: changeMeal,
      clearq: () => { query = ''; why = null; draw(); find('[data-in=q]').focus({ preventScroll: true }); },
      scan: () => scanFood({ known: f => joins(f), ...custom() }),
      tick: d => { const f = foodOf(d.f) || picked[Number(d.f)]; tick(f); if (places) { typed = null; open = isPicked(f) && plate().now[picked.indexOf(f)] == null ? f : null; } draw(); },
      straight: d => { tick(foodOf(d.f), true); toPlate(); if (places) find('[data-in=q]')?.focus({ preventScroll: true }); },
      pack: d => {
        if (performance.now() - heldAt < 1200) return;
        const c = packsFor(day, cur).find(x => x.key === d.k);
        if (!c) return;
        edited = picked.length > 0;
        c.foods.forEach(f => { if (!isPicked(f)) picked.push(f); });
        from = c;
        toPlate();
      },
      why: d => { why = why === d.f ? null : d.f; draw(); },
      swap: d => { tick(foodOf(d.f), false); tick(foodOf(d.v), true); why = null; if (query.trim() && !making) toPlate(); else draw(); },
      custom: () => openCustom(custom()),
      plate: toPlate,
      make: async () => {
        const ids = packable(), p = ids.length > 1 && await keepPack({ meal: cur, ids });
        if (!p) return;
        saved = true;
        sheet.close();
        toast(p.was ? 'بسته به‌روز شد' : 'بسته ساخته شد');
      },
      back: () => { view_ = 'pick'; open = null; draw(); },
      exp: d => { const f = picked[Number(d.i)]; open = open === f ? null : f; typed = null; draw(); },
      ask: d => { const f = picked[Number(d.i)]; if (open !== f) { open = f; typed = null; draw(); } find('[data-in=qty]')?.focus(); },
      q: d => { const i = Number(d.k); typed = null; const v = plate().views[i]; setAmount(i, stepped(v?.q ?? null, Number(d.by), edMode(picked[i], unitOn(i)))); draw(); const x = plate().views[i]; if (x?.q) say(amountText(x.q, x.unit)); },
      amt: d => { typed = null; setAmount(Number(d.k), Number(d.v)); draw(); },
      // another unit: only how it is shown (and remembered for this food), never the amount
      mode: d => {
        const f = picked[Number(d.k)], m = f.unit === GRAM ? 'u' : d.v;
        shown.set(f, m); typed = null;
        if (f.id) store.saveNote({ key: UNIT_KEY, kind: UNIT_KEY, data: { ...unitPrefs(), [f.id]: m } });
        draw();
      },
      rm: d => { const f = picked[Number(d.i)]; picked = picked.filter(x => x !== f); locks.delete(f); if (from) edited = true; open = null; typed = null; if (!picked.length) { view_ = 'pick'; from = null; } draw(); },
      addp: d => { tick(foodOf(d.f), true); draw(); },
      fit: () => {
        if (fit) { locks.clear(); was.locks.forEach((q, f) => locks.set(f, q)); was = null; fit = false; }
        else { const { views } = plate(); was = { locks: new Map(locks), shown: new Map(picked.map((f, i) => [f, views[i] && amt(views[i])])) }; locks.clear(); fit = true; }
        open = null; typed = null;
        draw();
      },
      keep, save,
      // a computer shows what is logged above the plate, to correct in place
      entry: d => { const e = entryOf(d.id); if (e) openEntrySheet(e); },
      eq: d => {
        const e = entryOf(d.id), q0 = Number(e?.qty);
        if (!(q0 > 0)) return;
        const q = stepped(q0, Number(d.by), e.unit === GRAM ? 'g' : 'u');
        if (q === q0) return;
        store.saveEntry({ ...e, qty: q, kcal: e.kcal / q0 * q, protein: e.protein / q0 * q });
        say(amountText(q, e.unit));
      },
      edel: d => { const e = entryOf(d.id); if (!e) return; const was_ = { ...e }; store.deleteEntry(e.id); toast(`${shortName(e.name)} حذف شد`, () => store.saveEntry(was_)); },
    }, {
      q: v => { query = v; draw(); if (v.trim()) say(`${fa(el.querySelectorAll('.pickl').length)} غذا`); },
      // any amount, in the unit shown (Persian digits and «٫» are fine)
      qty: (v, input) => { const i = Number(input.dataset.k), m = unitOn(i), f = picked[i]; shown.set(f, m); typed = v; if (v.trim() && !nonsense(f)) locks.set(f, parseNum(v) * unitsIn(f, m)); else locks.delete(f); draw(); },
    });
  };
  if (places) {
    Object.values(places).forEach(wire);
    draw();
    return { draw, count: () => picked.length, search: () => find('[data-in=q]')?.focus({ preventScroll: true }), add: xs => { xs.forEach(f => tick(f, true)); toPlate(); } };
  }
  sheet.open(el => {
    body = el;
    wire(el);
    if (start?.length) { picked = [...start]; toPlate(); } else draw();
  }, { tall: true, onClose: () => { off?.(); off = null; }, lost: () => (saved || !picked.length ? null : picked.length > 1 ? `${fa(picked.length)} غذا ثبت نشد` : `${shortName(picked[0].name)} ثبت نشد`) });
}
