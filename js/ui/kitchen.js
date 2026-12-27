/*
  «آشپزخانه»: three rooms side by side, «خرید» (shopping.js), «رسپی‌ها» (recipes.js) and «بانک غذا» (foodBank.js); it opens on the one it was
  left at (nav.js). Under the bank: «بسته‌ها», here, and «غذاهای تازه‌ی خانواده» (foodShare.js), for the app's owner.
*/
import * as store from '../data/store.js';
import { esc, fa } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { GRAM } from '../data/seedFoods.js';
import { baseMeal } from '../domain/stats.js';
import { mealToLog, mealHoursOf } from '../domain/meals.js';
import { learnedAmounts } from '../domain/portion.js';
import { shortName } from '../domain/combos.js';
import { TAG_SAYS } from '../domain/health.js';
import { planAvoid } from '../ai/foodTags.js';
import { sheet, toast, confirmBox, frame } from './dom.js';
import { ic, act, acts, paint, head, rk, row, go, cta, btn, safe, empty } from './kit.js';
import { amountLabel } from './units.js';
import { packs, savePack, deletePack, askPackName } from './packs.js';
import { packsFor, hidePack, openEat } from './eat.js';
import { dayState } from './day.js';
import { shopPage } from './shopping.js';
import { recipesPage, recipePage } from './recipes.js';
import { bankPage } from './foodBank.js';
import { newFoodsPage } from './foodShare.js';

const ROOMS = [['shop', 'خرید'], ['recipes', 'رسپی‌ها'], ['bank', 'بانک غذا']];
const header = on => (end = '') => `${head('آشپزخانه', { back: false, end })}<div class="seg wide rooms" role="group" aria-label="بخش‌های آشپزخانه">${ROOMS.map(([k, t]) => `<button ${go(k)} aria-pressed="${k === on}">${t}</button>`).join('')}</div>`;

/* ---------------- «بسته‌ها» ---------------- */

const DAY = ['breakfast', 'lunch', 'snack', 'dinner'];
// every pack of theirs, in the order of the day, and one suggestion for each meal
function allPacks() {
  const byId = new Map(store.get().foods.map(f => [f.id, f]));
  const own = packs().map(p => ({ key: `p:${p.id}`, name: p.name, foods: p.ids.map(id => byId.get(id)).filter(Boolean), pack: p, own: true, meal: p.meal }))
    .filter(p => p.foods.length).sort((a, b) => DAY.indexOf(baseMeal(a.meal)) - DAY.indexOf(baseMeal(b.meal)));
  const seen = new Set(), sug = [];
  for (const meal of Object.keys(dayState(today()).meals)) {
    const c = seen.has(baseMeal(meal)) ? null : packsFor(today(), meal).find(x => x.sug && !sug.some(y => y.key === x.key));
    seen.add(baseMeal(meal));
    if (c) sug.push({ ...c, meal });
  }
  return { own, sug };
}
const badIn = c => { const avoid = planAvoid() || (() => null); return c.foods.map(f => [f, f.id && avoid(f.id)]).filter(x => x[1]); };

function packsPage(root) {
  const { own, sug } = allPacks();
  const line = c => {
    const names = c.foods.map(f => shortName(f.name)), s = names.every(n => c.name.includes(n)) ? '' : esc(names.join('، ')), a = act('pack', { k: c.key });
    return badIn(c).length ? `<div class="pair own"><button class="lrow" ${a}><span class="grow">${esc(c.name)}${s ? `<small>${s}</small>` : ''}</span></button><button class="mini w" ${act('why', { k: c.key })} aria-label="چیزی دارد که برای بیماری‌تان خوب نیست">${ic.warn}</button></div>` : row('', esc(c.name), { s, a });
  };
  const add = cta(`${ic.plus}بسته`, act('make'));
  paint(root, `${head('بسته‌ها')}<div class="one-col stack">${own.length ? `${add}<div class="list">${own.map(line).join('')}</div>` : empty(ic.carton, '', add)}${
    sug.length ? `<h2 class="h">پیشنهاد</h2><div class="list">${sug.map(line).join('')}</div>` : ''}</div>`);
  const at = k => [...own, ...sug].find(c => c.key === k);
  acts(root, {
    make: () => openEat({ making: true, meal: mealToLog(mealHoursOf(store.profile())) }),
    pack: d => { const c = at(d.k); if (c) openPack(c); },
    why: d => {
      const c = at(d.k);
      if (c) sheet.open(el => { el.innerHTML = frame(esc(c.name), safe('چیزی دارد که برای بیماری‌تان خوب نیست', badIn(c).map(([f, t]) => `${esc(shortName(f.name))}: ${TAG_SAYS[t]}`).join('<br>'))); });
    },
  });
}

// What a pack holds, each food at their usual amount.
function openPack(c) {
  const usual = learnedAmounts(store.get().entries, c.foods, today(), { meal: c.meal });
  sheet.open(el => {
    const draw = name => {
      el.innerHTML = frame(esc(name), `<div class="list">${c.foods.map(f => {
        const q = usual.get(f.id) ?? (f.unit === GRAM ? 100 : 1);
        return `<div class="lrow"><span class="grow">${esc(shortName(f.name))}<small>${amountLabel(q, f.unit)}</small></span><span class="val"><b>${fa(Math.round(f.kcal * q))}</b> کالری</span></div>`;
      }).join('')}</div>`, c.own ? btn('تغییر اسم', act('name'), 'full') : `<div class="end-row">${btn('پیشنهاد نکن', act('hide'))}${cta('نگه دار', act('keep'))}</div>`, { end: c.own ? rk(ic.trash, 'حذف بسته', act('del')) : '' });
    };
    draw(c.name);
    acts(el, {
      name: async () => {
        const name = await askPackName(c.name);
        if (!name || name === c.name) return;
        const was = c.pack;
        c.pack = savePack({ ...was, name });
        c.name = name;
        if (el.isConnected) draw(name);
        toast('ذخیره شد', () => { savePack(was); c.pack = was; c.name = was.name; if (el.isConnected) draw(was.name); });
      },
      del: async () => {
        if (!await confirmBox(`بسته‌ی «${esc(c.name)}» حذف شود؟`, 'حذف')) return;
        deletePack(c.pack.id);
        sheet.close();
        toast('بسته حذف شد');
      },
      hide: () => { hidePack(c); sheet.close(); toast('دیگر پیشنهاد نمی‌شود'); },
      keep: async () => {
        const name = await askPackName(c.name);
        if (!name) return;
        const p = savePack({ name, meal: c.meal, ids: c.foods.map(f => f.id), from: c.kind === 'starter' ? c.lib.id : null });
        sheet.close();
        toast('بسته ساخته شد', () => deletePack(p.id));
      },
    });
  });
}

export const pages = {
  shop: (root, arg, fresh) => shopPage(root, { header: header('shop'), fresh }),
  recipes: root => recipesPage(root, { header: header('recipes') }),
  recipe: recipePage,
  bank: (root, arg, fresh) => bankPage(root, { header: header('bank'), fresh }),
  packs: packsPage,
  newfoods: newFoodsPage,
};
