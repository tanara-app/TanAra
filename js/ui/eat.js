/*
  The meal sheet of the rebuilt «امروز» (REDESIGN.md, step 2; beta `eat`). Opened from a meal card's «+»
  or «ثبت غذا». Nothing here calls Hooshvareh or costs anything (a photo goes through the log sheet).

  Home: a search (with the photo and barcode buttons inside it) and the packs of this meal as cards:
  their own (packs.js), and, while they have fewer than two, a few suggestions that suit their
  illnesses (combos they keep eating, then the app's starters; domain/combos.js). Typing shows the
  foods instead; a tap ticks one, several can be ticked, and «چقدر بخورم؟» goes to the amounts.
  A food their illness keeps out (planAvoid, health.js) has a dot; a tap on the dot says why and
  offers two foods of the same kind instead. A pack goes straight to the amounts.

  Amounts (fitUsual, version 4, from 2026-12-06): each food at their usual helping; only when the plate is
  over what the meal has left does the app cut, as few foods as it can, and a food it cut shows its usual
  amount struck through beside the new one in red (the user's mockup «الف», art/sahm/mockups.html). The
  pencil turns the amounts into boxes to type in; the others are fitted again around one typed. The bookmark keeps the foods as a pack (or updates the pack they came from).

  «ثبت» beside «چقدر بخورم؟» (from 2026-12-20, the user's mockup «الف», art/sahm/two-buttons.html): just logging what was
  eaten, with no app amounts. The amounts open as boxes at their usual helpings, nothing is fitted, cut or suggested, and the
  entries are marked `fit.plain`, so they stay out of how often the app's amounts are taken (SAHM.md).
*/
import * as store from '../data/store.js';
import { MEALS5, mealLabel, baseMeal, frequentFoods, lastAmountFor } from '../domain/stats.js';
import { meal5ForNow } from '../domain/meals.js';
import { GRAM } from '../data/seedFoods.js';
import { norm, esc, fa, qtyLabel, parseNum } from '../lib/fa.js';
import { mealForNow, today } from '../lib/dates.js';
import { sheet, toast, confirmBox, choose, icon } from './dom.js';
import { amountLabel, hasGrams, hasUnit2 } from './units.js';
import { fitMark, usualCombos, roleOf, packKey, usualAmounts, isSweet } from '../domain/portion.js';
import { fitPlate, fitUsual, FIT_V4 } from '../domain/fit.js';
import { mealCombos, shortName, libKey, freeFoods } from '../domain/combos.js';
import { COMBOS } from '../data/combos.js';
import { packs, savePack, askPackName, deletePack, hideKey, hidden } from './packs.js';
import { planAvoid, foodNutr, foodTags } from '../ai/foodTags.js';
import { TAG_SAYS } from '../domain/health.js';
import { openLogSheet } from './logFood.js';
import { aiAvailable } from '../ai/hooshvareh.js';
import { cameraIcon } from './photo.js';
import { barcodeIcon } from './barcode.js';
import { cheer } from './mascot.js';

const SUGGEST = 3;        // suggested packs shown while they have fewer than two of their own
const RESULTS = 40;       // search results shown
// the unit each food was last shown in (a tap on the unit), so it comes back that way: { food id: 'u' | 'u2' | 'g' }
const UNIT_KEY = 'unit_pref';
const unitPrefs = () => store.note(UNIT_KEY)?.data || {};

// the packs of a meal: their own (a snack's packs serve both snacks), then suggestions
function packsFor(day, meal) {
  const s = store.get();
  const byId = new Map(s.foods.map(f => [f.id, f]));
  const avoid = planAvoid();
  const own = packs().filter(p => baseMeal(p.meal) === baseMeal(meal))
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

// `start`: foods to begin with (a free food tapped on a meal card); the sheet opens on their amounts
export function openEat({ day = today(), meal = null, budgetFor, start = null }) {
  let cur = meal || (day === today() ? meal5ForNow(mealForNow()) : 'lunch');
  // a fasting day has only سحری, افطار and شام: the one for this hour
  const dayMeals = budgetFor(cur).meals;
  if (dayMeals && !dayMeals[cur]) { const h = new Date().getHours(); cur = h < 12 ? 'breakfast' : h < 20 ? 'snack2' : 'dinner'; }
  let view_ = 'home';
  let query = '';
  let picked = [];          // the foods ticked (a typed-in one may have no id)
  let from = null;          // the pack the foods came from
  let edited = false;       // its foods changed since
  let why = null;           // the food whose «why» line is open
  let editing = false;      // the pencil: amounts can be changed and foods taken off
  let making = false;       // «+ بسته»: the foods ticked become a new pack instead of a meal
  let plain = false;        // «ثبت»: their own amounts, no app suggestion
  const locks = new Map();  // food → amount set by a tap, in its own unit
  const shown = new Map();  // food → the unit it is shown in now: 'u', 'u2' or 'g'
  let unsub = null;

  const left = () => Math.max(0, Math.round(budgetFor(cur).kcal));
  // the meal's name as the today screen calls it (سحری and افطار on a fasting day)
  const labelOf = m => budgetFor(m).label || mealLabel(m);
  const avoidOf = () => planAvoid() || (() => null);
  const isPicked = f => picked.some(p => p === f || (p.id && p.id === f.id));

  sheet.open(body => {
    unsub = store.subscribe(() => { if (body.isConnected && view_ === 'plate') drawPlate(); });

    const pickMeal = async () => {
      const v = await choose('وعده', Object.entries(budgetFor(cur).meals || MEALS5).map(([value, label]) => ({ value, label })), cur);
      if (!v || v === cur) return;
      cur = v;
      view_ === 'plate' ? drawPlate() : drawHome();
    };

    /* ----- home: search and packs ----- */
    function drawHome() {
      view_ = 'home';
      body.innerHTML = `
        <div class="sheet-head">
          <button class="icon-btn" data-close aria-label="بستن">${icon.close}</button>
          <button type="button" class="eat-title" data-pick-meal aria-label="وعده‌ی دیگر"><h2>${labelOf(cur)}</h2><small>${fa(left())} کالری</small></button>
          <span></span>
        </div>
        <label class="eat-search${query ? ' on' : ''}">
          ${icon.search}
          <input type="search" placeholder="${making ? 'خوراکی‌های بسته' : 'جست‌وجو'}" value="${esc(query)}" autocomplete="off" aria-label="جست‌وجوی خوراکی">
          ${query ? `<button type="button" class="eat-sbtn" data-clear aria-label="پاک کردن">${icon.close}</button>` : `
          <button type="button" class="eat-sbtn" data-via="scan" aria-label="بارکد">${barcodeIcon}</button>
          ${aiAvailable() ? `<button type="button" class="eat-sbtn" data-via="photo" aria-label="عکس">${cameraIcon}</button>` : ''}`}
        </label>
        <div class="eat-main"></div>
        ${!picked.length ? '' : making ? `<button type="button" class="eat-bar making" data-make ${packable().length < 2 ? 'disabled' : ''}>
          ${icon.bookmark}<b>ذخیره‌ی بسته</b><span>${picked.map(f => esc(shortName(f.name))).join('، ')}</span></button>`
          : `<div class="eat-bars"><p>${picked.map(f => esc(shortName(f.name))).join('، ')}</p>
          <button type="button" class="eat-bar" data-amounts><b>چقدر بخورم؟</b></button><button type="button" class="eat-bar plain" data-plain><b>ثبت</b></button></div>`}`;
      const input = body.querySelector('input');
      const main = body.querySelector('.eat-main');
      drawMain(main);
      input.addEventListener('input', () => {
        const had = !!query;
        query = input.value;
        // the clear button and the scan / photo buttons swap only when the search empties or fills
        if (had !== !!query) { drawHome(); const i = body.querySelector('input'); i.focus(); i.setSelectionRange(query.length, query.length); return; }
        drawMain(main);
      });
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelector('[data-pick-meal]').onclick = pickMeal;
      body.querySelector('[data-clear]')?.addEventListener('click', () => { query = ''; why = null; drawHome(); });
      body.querySelector('[data-amounts]')?.addEventListener('click', () => { plain = false; drawPlate(); });
      body.querySelector('[data-plain]')?.addEventListener('click', () => { plain = true; editing = false; drawPlate(); });
      body.querySelector('[data-make]')?.addEventListener('click', makePack);
      body.querySelectorAll('[data-via]').forEach(b => b.onclick = e => {
        e.preventDefault();
        openLogSheet({ day, meal: cur, via: b.dataset.via, onPick: f => { tick(f, true); drawHome(); } });
      });
      main.addEventListener('click', onMain);
      bindHold(main);
    }

    function drawMain(main) {
      if (query) return drawResults(main);
      const list = packsFor(day, cur);
      const avoid = avoidOf();
      // «هر وقت گرسنه شدی»: free to eat, whatever is left of the meal
      const free = freeFoods(store.get().foods, store.get().entries, day, cur, { avoid: planAvoid() });
      main.innerHTML = `
        <div class="eat-packs">
          ${list.map(c => `
            <button type="button" class="eat-pack${c.sug ? ' sug' : ''}" data-pack="${esc(c.key)}">
              <b>${esc(c.name)}${c.foods.some(f => f.id && avoid(f.id)) ? '<i class="sick-dot" aria-label="چیزی دارد که برای بیماری‌تان خوب نیست"></i>' : ''}</b>
              <small>${c.foods.map(f => esc(shortName(f.name))).join('، ')}</small>
            </button>`).join('')}
          <button type="button" class="eat-pack new" data-new-pack>${icon.plus}<span>بسته</span></button>
        </div>
        ${free.length ? `<p class="eat-lh">${icon.leaf}<span>آزاد</span></p>
        <div class="eat-free">${free.map(f => `<button type="button" class="eat-chip${isPicked(f) ? ' on' : ''}" data-food="${f.id}" aria-pressed="${isPicked(f)}">${isPicked(f) ? icon.check : icon.leaf}<span>${esc(shortName(f.name))}</span></button>`).join('')}</div>` : ''}`;
    }

    function drawResults(main) {
      const s = store.get();
      const q = norm(query);
      const freq = new Map(frequentFoods(s.entries, s.foods, day, cur, 60).map((x, n) => [x.food.id, n]));
      // a word of the name starts with it («نان» finds «نان سنگک», not «یونانی»); anywhere only when nothing does
      const words = f => String(f.name).split(/[\s\u200c()\/،,-]+/).map(norm).filter(Boolean);
      const atStart = f => words(f).some(w => w.startsWith(q)) || norm(f.name).startsWith(q);
      let found = s.foods.filter(atStart);
      if (!found.length) found = s.foods.filter(f => norm(f.name).includes(q));
      const hits = found
        .sort((a, b) => (norm(a.name).indexOf(q) === 0 ? 0 : 1) - (norm(b.name).indexOf(q) === 0 ? 0 : 1)
          || (freq.get(a.id) ?? 999) - (freq.get(b.id) ?? 999) || a.name.localeCompare(b.name, 'fa'))
        .slice(0, RESULTS);
      const avoid = avoidOf();
      main.innerHTML = hits.length ? `<div class="eat-results">${hits.map(f => {
        const bad = avoid(f.id);
        const on = isPicked(f);
        return `<div class="eat-hit${on ? ' on' : ''}">
          <button type="button" class="eat-row" data-food="${f.id}" aria-pressed="${on}">
            <span class="eat-ck">${on ? icon.check : ''}</span>
            <span class="eat-tx"><b>${esc(f.name)}</b><small>${esc(f.unit)} · ${fa(Math.round(f.unit === GRAM ? f.kcal * 100 : f.kcal))} کالری${f.unit === GRAM ? ' در ۱۰۰ گرم' : ''}</small></span>
          </button>
          ${bad ? `<button type="button" class="eat-why" data-why="${f.id}" aria-label="چرا؟" aria-expanded="${why === f.id}"><i class="sick-dot"></i></button>` : ''}
          ${bad && why === f.id ? whyLine(f, bad) : ''}
        </div>`;
      }).join('')}</div>`
        : `<div class="empty"><button class="link" data-type-in>«${esc(query)}» را دستی بنویس</button></div>`;
    }

    // why a food is marked, and two of the same kind that are not
    function whyLine(f, tag) {
      const s = store.get();
      const avoid = avoidOf();
      const role = roleOf(f);
      const freq = new Map(frequentFoods(s.entries, s.foods, day, cur, 60).map((x, n) => [x.food.id, n]));
      const alts = s.foods.filter(x => x.id !== f.id && roleOf(x) === role && !avoid(x.id))
        .sort((a, b) => (freq.get(a.id) ?? 999) - (freq.get(b.id) ?? 999) || a.name.localeCompare(b.name, 'fa')).slice(0, 2);
      return `<div class="eat-whyline"><span>${esc(shortName(f.name))} ${TAG_SAYS[tag]}.</span>
        ${alts.map(a => `<button type="button" class="eat-alt" data-alt="${a.id}" data-for="${f.id}">${esc(shortName(a.name))}</button>`).join('')}</div>`;
    }

    function tick(f, on = !isPicked(f)) {
      if (!f) return;
      if (on && !isPicked(f)) picked.push(f);
      if (!on) picked = picked.filter(p => !(p === f || (p.id && p.id === f.id)));
      if (from) edited = true;
    }

    function onMain(e) {
      const s = store.get();
      if (held) return;
      const alt = e.target.closest('[data-alt]');
      if (alt) {
        tick(s.foods.find(x => x.id === alt.dataset.for), false);
        tick(s.foods.find(x => x.id === alt.dataset.alt), true);
        why = null;
        return drawHome();
      }
      const w = e.target.closest('[data-why]');
      if (w) { why = why === w.dataset.why ? null : w.dataset.why; return drawResults(body.querySelector('.eat-main')); }
      const r = e.target.closest('[data-food]');
      if (r) { tick(s.foods.find(x => x.id === r.dataset.food)); return drawHome(); }
      const p = e.target.closest('[data-pack]');
      if (p) {
        const c = packsFor(day, cur).find(x => x.key === p.dataset.pack);
        if (!c) return;
        picked = [...c.foods]; from = c; edited = false;
        locks.clear(); shown.clear(); editing = false;
        return drawPlate();
      }
      // «+ بسته»: tick two or more foods (search or the free ones), then «ذخیره‌ی بسته» names it
      if (e.target.closest('[data-new-pack]')) { making = true; from = null; drawHome(); body.querySelector('input').focus(); return; }
      if (e.target.closest('[data-type-in]')) openLogSheet({ day, meal: cur, via: 'custom', query, onPick: f => { tick(f, true); drawHome(); } });
    }

    // holding a pack: their own is renamed or deleted, a suggestion is turned down
    let held = false;
    function bindHold(main) {
      let timer = null;
      main.addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-pack]');
        if (!b) return;
        held = false;
        timer = setTimeout(() => { held = true; packMenu(b.dataset.pack); }, 500);
      });
      const stop = () => clearTimeout(timer);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => main.addEventListener(t, stop));
      main.addEventListener('contextmenu', e => { if (e.target.closest('[data-pack]')) e.preventDefault(); });
      main.addEventListener('click', () => setTimeout(() => { held = false; }, 0), true);
    }
    async function packMenu(key) {
      const c = packsFor(day, cur).find(x => x.key === key);
      if (!c) return;
      if (c.own) {
        const v = await choose(c.name, [{ value: 'rename', label: 'تغییر اسم' }, { value: 'del', label: 'حذف بسته' }], null);
        if (v === 'rename') { const name = await askPackName(c.name); if (name) savePack({ ...c.pack, name }); }
        if (v === 'del' && await confirmBox(`بسته‌ی «${esc(c.name)}» حذف شود؟`, 'حذف')) deletePack(c.pack.id);
      } else {
        const v = await choose(c.name, [{ value: 'hide', label: 'پیشنهاد نکن' }], null);
        if (v === 'hide') hideKey(c.kind === 'starter' ? libKey(c.lib.id) : packKey(c.ids));
      }
      if (view_ === 'home') drawHome();
    }

    /* ----- amounts: the app's answer first; the pencil to change it ----- */
    // the units a food can be shown in, in the order a tap goes through them: its own, grams, its second one
    // («۱ کفگیر» → «۱۲۰ گرم» → …); the second unit only when half-steps of it can say the same amount
    // closely (½ بشقاب for one کفگیر of rice would be a quarter more)
    const u2Close = (f, qty) => {
      if (!hasUnit2(f) || !(qty > 0)) return false;
      const exact = qty * Number(f.grams) / Number(f.grams2);
      const q = Math.max(0.5, Math.round(exact * 2) / 2);
      return Math.abs(q - exact) / exact <= 0.1;
    };
    const modesOf = (f, qty = null) => ['u', f.unit !== GRAM && hasGrams(f) && 'g', (qty == null ? hasUnit2(f) : u2Close(f, qty)) && 'u2'].filter(Boolean);
    const modeOf = (f, qty) => {
      const ms = modesOf(f, qty);
      if (shown.has(f) && ms.includes(shown.get(f))) return shown.get(f);
      const pref = f.id && unitPrefs()[f.id];
      if (pref && ms.includes(pref)) return pref;
      // never chosen: the way they logged it last time
      const last = f.id && store.get().entries.some(e => e.food_id === f.id) ? lastAmountFor(store.get().entries, f, cur) : null;
      const m = last?.grams ? 'g' : last?.unit2 ? 'u2' : 'u';
      return ms.includes(m) ? m : 'u';
    };
    // the amount as shown, rounded to what can be measured in that unit, and in the food's own units
    // `m`, `exact`: given for the app's own suggestion in the unit shown (fitMark at «ثبت»)
    const view = (f, it, m = modeOf(f, it.qty), exact = locks.has(f)) => {
      const g = Number(f.grams);
      let q = it.qty, units = it.qty, unit = f.unit;
      // the app's amount rounds to what can be measured; one they typed stays as they typed it
      if (m === 'g') { q = exact ? Math.round(it.qty * g) : Math.max(5, Math.round(it.qty * g / 5) * 5); units = q / g; unit = GRAM; }
      if (m === 'u2') { const x = it.qty * g / Number(f.grams2); q = exact ? Math.round(x * 100) / 100 : Math.max(0.5, Math.round(x * 2) / 2); units = q * Number(f.grams2) / g; unit = f.unit2; }
      const toUnits = n => (m === 'g' ? n / g : m === 'u2' ? n * Number(f.grams2) / g : n);
      return { m, q, unit, units, toUnits, kcal: units * (Number(f.kcal) || 0), protein: units * (Number(f.protein) || 0) };
    };
    const amountText = (q, unit) => (unit === GRAM ? fa(q) : qtyLabel(q));

    function drawPlate() {
      view_ = 'plate';
      picked = picked.map(c => (c.id && store.get().foods.find(f => f.id === c.id)) || c);
      for (const k of [...locks.keys()]) if (!picked.includes(k)) locks.delete(k);
      if (!picked.length) { from = null; editing = false; return drawHome(); }
      const b = budgetFor(cur);
      const budget = Math.max(0, Math.round(b.kcal));
      const opts = { proteinMax: b.proteinMax ?? null, proteinMin: b.proteinMin ?? null, usual: usualAmounts(store.get().entries, store.get().foods, day, { meal: cur }), carbMax: b.carbMax ?? null, carbsOf: f => foodNutr(f)?.c ?? 0, sodiumMax: b.sodiumMax ?? null, sodiumOf: f => foodNutr(f)?.na ?? 0, sweetOf: f => isSweet(f, foodTags(f)) };
      // the amounts: version 4, their usual plate cut as little as it can be (fit.js; SAHM.md, the user's choice of 2026-12-06)
      const fitted = fitUsual(picked, budget, Object.fromEntries(picked.map((f, i) => [i, locks.get(f)]).filter(([, q]) => q != null)), opts);
      // «ثبت»: each food at its usual helping, or as they typed it; nothing fitted around it
      const r = plain ? { ...fitted, items: fitted.items.map((it, i) => ({ ...it, qty: locks.get(picked[i]) ?? it.usual, cut: false })), over: 0, drop: null, proteinShort: false, carbOver: false } : fitted;
      const typing = editing || plain;
      const views = picked.map((f, i) => view(f, r.items[i]));
      const total = views.reduce((t, v) => t + v.kcal, 0);
      const protein = views.reduce((t, v) => t + v.protein, 0);
      const avoid = avoidOf();
      const ids = [...new Set(picked.map(f => f.id).filter(Boolean))];
      const own = from?.own;
      const canKeep = ids.length >= 2 && (!own || edited);
      body.innerHTML = `
        <div class="sheet-head">
          <button class="icon-btn" data-back aria-label="برگشت">${icon.chevR}</button>
          <button type="button" class="eat-title" data-pick-meal aria-label="وعده‌ی دیگر"><h2>${labelOf(cur)}</h2>${from ? `<small>${esc(from.name)}</small>` : ''}</button>
          ${ids.length >= 2 ? `<button class="icon-btn" data-keep ${canKeep ? '' : 'disabled'} aria-label="${own ? 'به‌روز کردن بسته' : 'ذخیره به‌عنوان بسته'}">${own ? icon.bookmarkOn : icon.bookmark}</button>` : '<span></span>'}
        </div>
        <div class="eat-answer${typing ? ' editing' : ''}">${picked.map((f, i) => {
          const it = r.items[i];
          const v = views[i];
          const bad = f.id && avoid(f.id);
          const more = modesOf(f, it.qty).length > 1;
          // a food the app cut: its usual amount, in the unit shown, struck through beside the new one
          const was = it.cut && !locks.has(f) ? view(f, { qty: it.usual }, v.m, false) : null;
          const wasText = was && amountText(was.q, was.unit) !== amountText(v.q, v.unit) ? amountText(was.q, was.unit) : null;
          return `<div class="eat-line${locks.has(f) ? ' hand' : ''}${wasText ? ' cut' : ''}">
            <div class="eat-ltop">
              ${typing ? `<button type="button" class="eat-x" data-drop="${i}" aria-label="برداشتن ${esc(f.name)}">${icon.close}</button>` : ''}
              <div class="eat-lname"><b>${esc(shortName(f.name))}${bad ? '<i class="sick-dot"></i>' : ''}</b><small>${it.free ? 'کالری ندارد' : `${fa(Math.round(v.kcal))} کالری`}</small></div>
              ${typing
                // the pencil turns the amount into a box to type in, in the unit under it (a tap on the unit: another one)
                ? `<label class="eat-q typing"><input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-type="${i}" value="${amountText(v.q, v.unit)}" aria-label="مقدار ${esc(shortName(f.name))} به ${esc(v.unit)}">
                    ${more ? `<button type="button" class="eat-qu" data-unit="${i}" aria-label="واحد دیگر">${esc(v.unit)}${icon.swap}</button>` : `<small>${esc(v.unit)}</small>`}</label>`
                : `<button type="button" class="eat-q" ${more ? `data-unit="${i}"` : 'disabled'} aria-label="${esc(amountLabel(v.q, v.unit))}${wasText ? `، به‌جای ${esc(amountLabel(was.q, was.unit))}` : ''}${more ? '، واحد دیگر' : ''}">
                    <span class="eat-num">${wasText ? `<s>${wasText}</s>` : ''}<b>${amountText(v.q, v.unit)}</b></span><small>${esc(v.unit)}${more ? icon.swap : ''}</small>
                  </button>`}
            </div>
          </div>`;
        }).join('')}</div>
        ${plain ? `<div class="eat-total"><span><b>${fa(Math.round(total))}</b> کالری · <b>${fa(Math.round(protein))}</b> گرم پروتئین</span>
          ${locks.size ? `<button type="button" class="icon-btn sm" data-reset aria-label="مقدارهای همیشگی">${icon.undo}</button>` : ''}</div>` : `
        <div class="eat-total"><span><b>${fa(Math.round(total))}</b>${budget ? ` از ${fa(budget)}` : ''} کالری · <b class="${r.proteinShort || (b.proteinMax != null && protein > b.proteinMax + 0.5) ? 'short' : ''}">${fa(Math.round(protein))}</b>${b.proteinMin ? ` از ${fa(b.proteinMin)}` : b.proteinMax != null ? ` از ${fa(b.proteinMax)}` : ''} گرم پروتئین</span>
          ${editing && locks.size ? `<button type="button" class="icon-btn sm" data-reset aria-label="مقدارهای اپ">${icon.undo}</button>` : ''}</div>
        ${b.carbMax != null ? `<div class="eat-total eat-carb"><span><b class="${r.carbOver ? 'short' : ''}">${fa(Math.round(r.carbs))}</b> از ${fa(b.carbMax)} گرم کربوهیدرات</span></div>` : ''}
        ${suggestRow(b, r)}`}
        ${r.over ? `<p class="small warn-text eat-over">${fa(r.over)} کالری بیشتر${r.drop != null && picked.length > 1 ? `؛ بدون «${esc(shortName(picked[r.drop].name))}» جا می‌شود` : ''}</p>` : ''}
        ${typing ? `<button type="button" class="eat-more" data-more>${icon.plus} خوراکی دیگر</button>` : ''}
        <div class="eat-savebar">
          <button class="btn primary big grow" data-save>${picked.length > 1 ? `ثبت ${fa(picked.length)} مورد` : 'ثبت'}</button>
          ${plain ? '' : `<button type="button" class="eat-edit${editing ? ' on' : ''}" data-edit aria-label="${editing ? 'تمام' : 'تغییر مقدارها'}" aria-pressed="${editing}">${editing ? icon.check : icon.edit}</button>`}
        </div>`;

      // back from a pack leaves it behind (its foods are not left ticked under «چقدر بخورم؟»); back
      // from foods they ticked themselves keeps the ticks, to add or take away one
      body.querySelector('[data-back]').onclick = () => {
        editing = false;
        if (plain) { plain = false; locks.clear(); }
        if (from) { picked = []; from = null; edited = false; locks.clear(); shown.clear(); }
        drawHome();
      };
      body.querySelectorAll('[data-addp]').forEach(x => x.onclick = () => {
        const f = store.get().foods.find(y => y.id === x.dataset.addp);
        if (f) { picked.push(f); if (from) edited = true; drawPlate(); }
      });
      body.querySelector('[data-pick-meal]').onclick = pickMeal;
      body.querySelector('[data-edit]')?.addEventListener('click', () => { editing = !editing; drawPlate(); });
      body.querySelector('[data-more]')?.addEventListener('click', () => { query = ''; editing = false; plain = false; drawHome(); body.querySelector('input').focus(); });
      body.querySelector('[data-reset]')?.addEventListener('click', () => { locks.clear(); drawPlate(); });
      body.querySelector('[data-keep]')?.addEventListener('click', keep);
      // another unit: only how it is shown (and remembered for this food), never the amount
      body.querySelectorAll('[data-unit]').forEach(x => x.onclick = () => {
        const i = Number(x.dataset.unit);
        const f = picked[i];
        const qty = r.items[i].qty;
        const ms = modesOf(f, qty);
        const next = ms[(ms.indexOf(modeOf(f, qty)) + 1) % ms.length];
        shown.set(f, next);
        if (f.id) store.saveNote({ key: UNIT_KEY, kind: UNIT_KEY, data: { ...unitPrefs(), [f.id]: next } });
        drawPlate();
      });
      body.querySelectorAll('[data-drop]').forEach(x => x.onclick = () => { picked.splice(Number(x.dataset.drop), 1); if (from) edited = true; drawPlate(); });
      // any amount, in the unit shown (Persian digits and «٫» are fine); nothing happens on a blank or a 0
      body.querySelectorAll('[data-type]').forEach(x => {
        const apply = () => {
          const i = Number(x.dataset.type);
          const n = parseNum(x.value);
          const most = views[i].unit === GRAM ? 3000 : 50;
          if (!(n > 0) || n > most || Math.abs(n - views[i].q) < 1e-6) return;
          locks.set(picked[i], views[i].toUnits(n));
          drawPlate();
        };
        // a tap empties the box (the amount stays there faintly), so what they type replaces it; left
        // empty, the amount comes back
        x.addEventListener('focus', () => { if (x.value) { x.placeholder = x.value; x.value = ''; } });
        x.addEventListener('blur', () => { if (!x.value.trim()) x.value = x.placeholder; });
        x.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); x.blur(); } });
        x.addEventListener('change', apply);
      });
      body.querySelector('[data-save]').onclick = () => {
        // the app's own answer for these foods, with nothing set by hand, in the unit each is logged in (SAHM.md, phase 1),
        // the usual amount it started from, and version 2's answer (fitPlate) beside it, to compare the two on what is really eaten
        const app = locks.size || plain ? fitUsual(picked, budget, {}, opts) : r;
        const old = plain ? null : fitPlate(picked, budget, {}, opts);
        picked.forEach((f, i) => {
          const v = views[i];
          const s = view(f, app.items[i], v.m, false);
          // «ثبت»: no suggestion was shown; only what was logged beside their usual helping
          const fit = plain ? fitMark({ v: FIT_V4, plain: true, sug: s.q, sugKcal: s.kcal, qty: v.q, hand: locks.has(f), budget, usual: view(f, { qty: app.items[i].usual }, v.m, false).q }) : fitMark({ v: FIT_V4, sug: s.q, sugKcal: s.kcal, qty: v.q, hand: locks.has(f), budget, proteinMin: b.proteinMin ?? null, proteinMax: b.proteinMax ?? null, carbMax: b.carbMax ?? null, sodiumMax: b.sodiumMax ?? null,
            usual: view(f, { qty: app.items[i].usual }, v.m, false).q, sug2: view(f, old.items[i], v.m, false).q });
          store.saveEntry({ day, meal: cur, food_id: f.id || null, name: f.name, unit: v.unit, qty: v.q, kcal: v.kcal, protein: v.protein, is_veg: !!f.is_veg, fit });
        });
        cheer('entry');
        const n = picked.length;
        const name = from && !edited ? from.name : null;
        const first = picked[0].name;
        sheet.close();
        toast(name ? `${name} ثبت شد` : n > 1 ? `${fa(n)} مورد ثبت شد` : `${first} ثبت شد`);
      };
    }

    // a pack holds foods of the bank only (one typed in has no id)
    const packable = () => [...new Set(picked.map(f => f.id).filter(Boolean))];
    async function makePack() {
      const ids = packable();
      if (ids.length < 2) return;
      const name = await askPackName('');
      if (!name) return;
      savePack({ name, meal: cur, ids });
      making = false; picked = []; query = ''; why = null;
      toast('بسته ذخیره شد');
      drawHome();
    }

    /*
      A main meal short of its protein with no protein-rich food on the plate: two to add, the ones
      they eat in this meal first, then the starter foods they would have at home, protein-richest first.
    */
    function proteinRow() {
      const s = store.get();
      const avoid = avoidOf();
      const on = new Set(picked.map(f => f.id).filter(Boolean));
      const rich = f => Number(f.kcal) > 0 && (Number(f.protein) || 0) * 4 / Number(f.kcal) >= 0.2;
      return byMeal(s.foods.filter(f => rich(f) && !on.has(f.id) && !avoid(f.id) && roleOf(f) !== 'drink'),
        (a, b) => (Number(b.protein) / Number(b.kcal)) - (Number(a.protein) / Number(a.kcal)));
    }
    /*
      A main meal with no vegetable on the plate: two to add (a leaf on them), the ones they have with
      this meal first, then the starter ones of its combos, the lightest first (a plain salad before one
      with mayonnaise).
    */
    function vegRow() {
      const s = store.get();
      const avoid = avoidOf();
      const light = f => (Number(f.kcal) || 0) / (Number(f.grams) || 100);
      return byMeal(s.foods.filter(f => f.is_veg && !avoid(f.id) && roleOf(f) === 'veg'), (a, b) => light(a) - light(b));
    }
    // the first two of `foods`: the ones eaten in this meal first, then the ones of the app's combos for it, then `then`
    function byMeal(foods, then) {
      const s = store.get();
      const freq = new Map(frequentFoods(s.entries, s.foods, day, cur, 60).map((x, n) => [x.food.id, n]));
      // foods that belong to this meal: in the app's combos for it (an egg at breakfast, not a chicken breast)
      const fits = new Set(COMBOS.filter(c => c.meals.includes(baseMeal(cur) === 'snack' ? 'snack' : cur === 'snack2' ? 'lunch' : cur)).flatMap(c => c.foods).map(norm));
      return foods.sort((a, b) => (freq.get(a.id) ?? 99) - (freq.get(b.id) ?? 99)
        || (fits.has(norm(b.name)) ? 1 : 0) - (fits.has(norm(a.name)) ? 1 : 0)
        || then(a, b)).slice(0, 2);
    }
    /*
      With the kidney protein limit, a plate that stays under three quarters of its calories because the
      protein ran out: two foods that give energy with little protein (under 8% of their calories), the
      ones they eat in this meal first, then the most energy for their protein (the clinical review of
      2026-11-20: a kidney diet needs its energy, KDIGO). Their conditions' foods are left out (avoidOf).
    */
    function lowProteinRow() {
      const s = store.get();
      const avoid = avoidOf();
      const on = new Set(picked.map(f => f.id).filter(Boolean));
      const lean = f => Number(f.kcal) > 0 && (Number(f.protein) || 0) * 4 / Number(f.kcal) < 0.08;
      // foods eaten as food: not a drink, a vegetable (too little energy), oil, a spread or a sweet
      return byMeal(s.foods.filter(f => lean(f) && !on.has(f.id) && !avoid(f.id) && !['drink', 'veg', 'fat', 'treat'].includes(roleOf(f))),
        (a, b) => (Number(a.protein) || 0) / Number(a.kcal) - (Number(b.protein) || 0) / Number(b.kcal));
    }
    // the plate's suggestions in one row: vegetables (main meals without one), then protein (short of it), or
    // with the kidney limit, low-protein energy (far under the meal's calories)
    function suggestRow(b, r) {
      const veg = b.main && !picked.some(f => f.is_veg) ? vegRow() : [];
      const prot = r.proteinShort ? proteinRow() : [];
      const kcal = Math.round(b.kcal);
      const low = b.proteinMax != null && kcal > 0 && r.total < 0.75 * kcal ? lowProteinRow() : [];
      const chip = (f, ic) => `<button type="button" class="eat-chip" data-addp="${f.id}">${ic}<span>${esc(shortName(f.name))}</span></button>`;
      return veg.length || prot.length || low.length ? `<div class="eat-suggest">${veg.map(f => chip(f, icon.leaf)).join('')}${[...prot, ...low].map(f => chip(f, icon.plus)).join('')}</div>` : '';
    }

    async function keep() {
      const ids = [...new Set(picked.map(f => f.id).filter(Boolean))];
      if (from?.own) {
        const p = savePack({ ...from.pack, ids });
        from = { ...from, pack: p };
        edited = false;
        toast('بسته به‌روز شد');
        return drawPlate();
      }
      const name = await askPackName(from?.name || '');
      if (!name) return;
      const p = savePack({ name, meal: cur, ids, from: from?.kind === 'starter' ? from.lib.id : null });
      from = { key: `p:${p.id}`, name, pack: p, own: true };
      edited = false;
      toast('بسته ذخیره شد');
      drawPlate();
    }

    if (start?.length) { picked = [...start]; drawPlate(); } else drawHome();
  }, { tall: true, onClose: () => unsub?.() });
}
