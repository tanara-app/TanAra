/*
  «امروز» on a computer (REDESIGN-2.md, section 20; the owner chose this layout, «ب», on 2026-12-30): the day at the right, the chosen
  meal in the middle with its amounts, the foods to pick from and the medicines at the left. What is said and what a key does is
  today.js's; the logging is eat.js's, drawn here in two places instead of a sheet.
*/
import { today, relLabel, faDM } from '../lib/dates.js';
import { fa } from '../lib/fa.js';
import { ic, act, acts, dial, paint, overSaid, wide } from './kit.js';
import { sheet } from './dom.js';
import { route, tab } from './nav.js';
import { eatIn, setDesk } from './eat.js';
import { restLine, weighOnlyNow } from './rest.js';
import { greetFace, tellLine } from './mascot.js';
import { parts, clicks, holdChanged, dayDrawn, bars, weightOnly, fastRow, fullRow, dosesOf, viewedDay, setDay } from './today.js';

let meal = null;           // the one in the middle
let toSearch = false;      // «ثبت غذا» was pressed: the keyboard goes to the search
const eats = new Map();    // «day|meal» → its two places and what was picked in them, kept until logged

function eatOf(day, m) {
  const k = `${day}|${m}`;
  if (!eats.has(k)) {
    const [plate, pick] = ['d-pg d-plate', 'd-pg d-pick'].map(c => Object.assign(document.createElement('div'), { className: c }));
    eats.set(k, { plate, pick, ...eatIn({ plate, pick }, day, m) });
  }
  return eats.get(k);
}

// «ثبت غذا», from anywhere: the meal it is for, with the search ready
setDesk(({ day = today(), meal: m = null, start = null }) => {
  if (!wide.matches || (day === today() && weighOnlyNow())) return false;
  setDay(day);
  meal = m;
  toSearch = true;
  if (start?.length) sheet.closeThen(() => { eatOf(day, m || parts().D.now).add([...start]); });
  if (route().name === 'today') sheet.closeThen(() => dispatchEvent(new Event('tanara:redraw'))); else tab('today');
  return true;
});

function header(D, wo, P) {
  const st = D.isToday && !D.fast ? restLine() : D.fast ? 'روزه' : '', date = D.isToday || relLabel(D.day) !== faDM(D.day) ? faDM(D.day) : '';
  const full = fullRow(D).replace(/^<div class="mrow day"/, '<div class="d-full"');
  return `<header class="head d-hd">${D.isToday ? greetFace() : ''}<div class="mid"><h1>${relLabel(D.day)}</h1><small>${[date, st].filter(Boolean).join(' · ')}</small>${D.isToday ? tellLine() : ''}</div><span class="grow"></span>
    ${P.week}${wo ? '' : full}${(D.isToday && D.ramadan) || fastRow(D) ? `<button class="d-bt" ${act('fast')} aria-pressed="${D.fast}">${ic.moon}روزه</button>` : ''}
    <span class="d-days"><button class="d-ib r" ${act('day', { by: -1 })} aria-label="روز قبل">${ic.r}</button><button class="d-ib r" ${act('day', { by: 1 })} aria-label="روز بعد" ${D.isToday ? 'disabled' : ''}>${ic.l}</button></span></header>${P.warns ? `<div class="d-warns">${P.warns}</div>` : ''}`;
}

function side(D, P) {
  const rows = Object.keys(D.meals).map(k => {
    const xs = D.itemsOf(k), st = D.standing(k), n = eats.get(`${D.day}|${k}`)?.count();
    const v = xs.length ? `<b>${fa(st.eaten)}</b>${D.left <= 0 && !st.over ? '' : ` از ${fa(st.share)}`}<i class="sr"> کالری</i>${st.much ? overSaid : ''}` : st.passed || !D.isToday ? '' : st.share > 0 ? `سهم ${fa(st.share)}<i class="sr"> کالری</i>` : 'سبک';
    return `<button class="d-ml ${st.much ? 'much' : ''}" ${st.much ? `style="--k:${st.much}"` : ''} ${act('meal', { m: k })} ${k === meal ? 'aria-current="true"' : ''}><span class="grow">${D.meals[k]}${n && k !== meal ? '<i class="dot"><span class="sr">، ثبت‌نشده دارد</span></i>' : ''}</span><span class="v">${v}</span></button>`;
  }).join('');
  return `${dial(D.t.kcal - D.left, D.t.kcal, `<b>${fa(Math.abs(D.left))}</b><span>${D.left < 0 ? 'بیشتر از هدف' : 'کالری مانده'}</span>`)}${bars(D.nutrients)}<div class="d-meals">${rows}</div>${P.weigh}${P.card}`;
}

export function deskToday(root, arg, fresh) {
  if (holdChanged()) return;
  const { D, wo, P } = parts();
  if (fresh && !toSearch) meal = null;
  if (!D.meals[meal]) meal = D.now;
  if (!D.meals[meal]) meal = Object.keys(D.meals)[0];
  if (fresh || !root.querySelector('.d-main') || !!root.querySelector('.d-wo') !== wo) {
    root.innerHTML = `<div class="d-main ${wo ? 'd-wo' : 'd-today'}"><div data-top></div>${wo ? '<div class="d-body" data-all></div>' : '<div class="d-body d-tb"><section class="d-pg d-day" data-side aria-label="روز"></section><section class="d-wl" data-plate></section><div class="d-left"><section data-pick></section><section data-meds></section></div></div>'}</div>`;
  }
  const at = n => root.querySelector(`[data-${n}]`), all = clicks(D, again => deskToday(root, '', !!again)), on = el => acts(el, { ...all, meal: b => { meal = b.m; deskToday(root, '', false); } });
  paint(at('top'), header(D, wo, P)); on(at('top'));
  if (wo) { paint(at('all'), weightOnly(D, P)); acts(at('all'), all); dayDrawn(root); return; }
  paint(at('side'), side(D, P)); on(at('side'));
  const e = eatOf(viewedDay(), meal), meds = D.isToday && dosesOf();
  if (at('plate').firstChild !== e.plate) { at('plate').replaceChildren(e.plate); at('pick').replaceChildren(e.pick); }
  e.draw();
  at('meds').hidden = !meds;
  paint(at('meds'), meds ? `<h2>دارو<span class="v"><b>${fa(meds.n)}</b> از ${fa(meds.of)}</span></h2><div class="d-sc">${meds.html}</div>` : ''); on(at('meds'));
  dayDrawn(root);
  if (toSearch) { toSearch = false; setTimeout(e.search, 0); }
}
