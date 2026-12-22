/*
  «فقط وزن» (domain/weighOnly.js; BAZGASHT.md, 2026-12-22): the weight on «امروز» in place of calories and meals.
  The owner's choice of three mockups: the chart of «الف» with the weigh-in of «ج» (− and + on the screen itself).

  - offerCard: back after three days or more away, in place of the welcome-back card: a weekday, and yes or no.
  - weighOnlyView: the screen itself; on the chosen day the weigh-in stands above the chart.
  - openWeighOnly: the sheet to start it, change the day or go back to logging food («تنظیمات», «وزن بعدی»).
*/
import * as store from '../data/store.js';
import { canWeighOnly, weighOnlyChosen, weighOnlyOn, startWeighOnly, endWeighOnly, logFoodAWhile, weighDue, nextWeigh, weekChange, rising, dayName, dowOf, DAYS, FOOD_DAYS, WEEK_MAX } from '../domain/weighOnly.js';
import { sortedWeights } from '../domain/stats.js';
import { phaseOn, effectiveTargets } from '../domain/targets.js';
import { today, addDays, diffDays, faDM } from '../lib/dates.js';
import { fa, parseNum } from '../lib/fa.js';
import { sheet, toast, icon } from './dom.js';
import { dismissed, dismiss } from './notices.js';
import { openMeasure } from './measure.js';
import { cheer } from './mascot.js';
import { absenceSince } from './back.js';

const SPAN = 91;      // days of the chart
const GOAL_NEAR = 8;  // a goal further than this under the chart is not drawn: it would press the line flat
const save = fn => store.saveProfile(fn(store.profile()));
const sorted = () => sortedWeights(store.get().weights);
const signed = n => { const r = Math.round(n * 10) / 10; return `<span dir="ltr">${r > 0 ? '+' : r < 0 ? '−' : ''}${fa(Math.abs(r), 1)}</span>`; };

export const weighOnlyNow = () => weighOnlyOn(store.profile(), today());
export const weighOnlyPicked = () => weighOnlyChosen(store.profile());
export const weighOnlyLine = () => { const p = store.profile(); return weighOnlyChosen(p) ? `هر ${dayName(p.weighOnly.dow)}` : 'خاموش'; };
export const weighOnlyOpen = () => weighOnlyChosen(store.profile()) || canWeighOnly(store.profile(), today());

/* ---------------- choosing it ---------------- */

// the offer in plain words, and a yes that names the day picked (the letters alone say little)
const ASK = 'می‌خواهی فعلاً به‌جای ثبت غذا، فقط هفته‌ای یک بار وزنت را ثبت کنی؟';
const yes = dow => `بله، هر ${dayName(dow)}`;
const dayRow = dow => `<div class="wo-days" role="group" aria-label="روز وزن">${DAYS.map(([d, l]) => `<button type="button" data-wo-dow="${d}" aria-label="${l}" aria-pressed="${d === dow}">${l[0]}</button>`).join('')}</div>`;
function bindDays(root, onPick) {
  root.querySelectorAll('[data-wo-dow]').forEach(b => b.onclick = () => {
    root.querySelectorAll('[data-wo-dow]').forEach(x => x.setAttribute('aria-pressed', x === b));
    onPick(Number(b.dataset.woDow));
  });
}

// `since`: the day the absence began after (back.js); dismissed with the welcome-back card
export function offerCard(since) {
  if (!since || !canWeighOnly(store.profile(), today()) || weighOnlyChosen(store.profile()) || dismissed('back', since)) return '';
  return `<section class="card back-card" data-wo-offer="${since}">
    <div class="back-h"><b>${ASK}</b><button class="icon-btn" data-wo-no aria-label="بستن">${icon.close}</button></div>
    <small class="muted">کدام روز؟</small>
    ${dayRow(dowOf(today()))}
    <div class="row gap"><button class="btn primary grow" data-wo-yes>${yes(dowOf(today()))}</button><button class="btn" data-wo-no>نه، مثل قبل</button></div>
  </section>`;
}
export function bindOffer(root) {
  const card = root.querySelector('[data-wo-offer]');
  if (!card) return;
  let dow = dowOf(today());
  bindDays(card, d => { dow = d; card.querySelector('[data-wo-yes]').textContent = yes(d); });
  card.querySelector('[data-wo-yes]').onclick = () => save(p => startWeighOnly(p, today(), dow));
  card.querySelectorAll('[data-wo-no]').forEach(b => b.onclick = () => { dismiss('back', card.dataset.woOffer); card.remove(); });
}

// Back to logging food. The days with only a weigh-in are not an absence to be welcomed back from, so the
// offer does not come up again at once.
function end() {
  const since = absenceSince();
  if (since) dismiss('back', since);
  save(endWeighOnly);
  scrollTo(0, 0);
}

export function openWeighOnly() {
  sheet.open(body => {
    const on = weighOnlyChosen(store.profile());
    let dow = on ? store.profile().weighOnly.dow : dowOf(today());
    body.innerHTML = `
      <div class="sheet-head"><h2>فقط وزن</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      ${on ? '' : `<p>${ASK}</p>`}
      ${dayRow(dow)}
      ${on ? '<button class="btn block" data-wo-end>برگشت به ثبت غذا</button>' : `<button class="btn primary block" data-wo-start>${yes(dow)}</button>`}`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    bindDays(body, d => {
      dow = d;
      if (!on) body.querySelector('[data-wo-start]').textContent = yes(d);
      if (on) save(p => ({ ...p, weighOnly: { ...p.weighOnly, dow } }));
    });
    body.querySelector('[data-wo-start]')?.addEventListener('click', () => { sheet.close(); save(p => startWeighOnly(p, today(), dow)); });
    body.querySelector('[data-wo-end]')?.addEventListener('click', () => { sheet.close(); end(); });
  });
}

// While food is logged for a few days: until when, and the way to the sheet.
export function foodPill() {
  const p = store.profile();
  if (!weighOnlyChosen(p) || weighOnlyOn(p, today())) return '';
  return `<button type="button" class="pill pause-pill" data-wo-sheet><span>ثبت غذا تا <b>${faDM(p.weighOnly.foodUntil)}</b></span></button>`;
}

/* ---------------- «امروز» ---------------- */

// The weigh-ins of the last SPAN days (or the last two, when older), against time; the goal as a dashed line.
function chart(list, goal, t) {
  let pts = list.filter(w => w.day > addDays(t, -SPAN));
  if (pts.length < 2) pts = list.slice(-2);
  const W = 320, H = 190, L = 34, R = 16, T = 12, B = 30;
  const kg = pts.map(p => Number(p.kg));
  let lo = Math.min(...kg), hi = Math.max(...kg);
  const showGoal = goal && goal <= hi + 1 && goal >= lo - GOAL_NEAR;
  if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  lo = Math.floor(lo - 0.5); hi = Math.ceil(hi + 0.5);
  const end = pts.at(-1).day, span = Math.max(1, diffDays(end, pts[0].day)), one = pts.length === 1;
  const x = d => (one ? (L + W - R) / 2 : L + diffDays(d, pts[0].day) / span * (W - L - R)), y = k => T + (hi - k) / (hi - lo) * (H - T - B);
  const step = Math.max(1, Math.ceil((hi - lo) / 4));
  const ticks = []; for (let k = hi; k >= lo; k -= step) if (!showGoal || Math.abs(y(k) - y(goal)) > 18) ticks.push(k);
  const line = pts.map(p => `${x(p.day).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const many = pts.length > 20;
  const date = d => `\u2067${faDM(d)}\u2069`; // the chart runs left to right, its dates don't
  return `<svg class="wo-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="نمودار وزن">
    ${ticks.map(k => `<line x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}" class="grid"/><text x="${L - 8}" y="${y(k) + 4}" text-anchor="end">${fa(k)}</text>`).join('')}
    ${showGoal ? `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${L - 8}" y="${y(goal) + 4}" text-anchor="end" class="goal-t">${fa(goal, 1)}</text>` : ''}
    ${one ? '' : `<polygon points="${x(pts[0].day)},${H - B} ${line} ${x(end)},${H - B}" class="area"/><polyline points="${line}" class="line"/>`}
    ${pts.map((p, i) => (i === pts.length - 1 ? `<circle cx="${x(p.day)}" cy="${y(p.kg)}" r="6" class="last"/>` : many ? '' : `<circle cx="${x(p.day)}" cy="${y(p.kg)}" r="3.5" class="dot"/>`)).join('')}
    ${one ? `<text x="${x(end)}" y="${H - 8}" text-anchor="middle">${date(end)}</text>` : `<text x="${L}" y="${H - 8}" text-anchor="start">${date(pts[0].day)}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${date(end)}</text>`}
  </svg>`;
}

function stepCard(list) {
  const from = Number(list.at(-1)?.kg || store.profile()?.targets?.baseWeight) || null;
  return `<section class="card wo-step" data-wo-step>
    <b>وزن امروز</b>
    <div class="wo-set">
      <button type="button" data-wo-by="-0.1" aria-label="کمتر">${icon.minus}</button>
      <input inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="وزن امروز، کیلو" value="${from ? fa(from, 1) : ''}">
      <button type="button" data-wo-by="0.1" aria-label="بیشتر">${icon.plus}</button>
    </div>
    <button class="btn primary block" data-wo-save>ثبت</button>
  </section>`;
}

// The screen under the day's name; today.js draws the day's meals below it when something was logged.
export function weighOnlyView() {
  const t = today(), p = store.profile(), list = sorted().filter(w => w.day <= t);
  const due = weighDue(p, list, t);
  const c = weekChange(list, t);
  const losing = phaseOn(p, t) === 'loss', goal = losing && Number(p.goalKg) > 0 ? Number(p.goalKg) : null;
  const up = rising(list, t);
  const rise = up && !due && !effectiveTargets(p, t).hold && !dismissed('rise', up) ? `<section class="card back-card" data-wo-rise="${up}">
    <b>دو هفته است وزنت بالا رفته</b>
    <div class="row gap"><button class="btn primary grow" data-wo-food>${fa(FOOD_DAYS)} روز غذا ثبت کنم</button><button class="btn" data-wo-later>فعلاً نه</button></div>
  </section>` : '';
  const facts = c ? [
    list.length > 1 ? ['از شروع', signed(Number(c.now.kg) - Number(list[0].kg))] : null,
    goal ? ['تا هدف', fa(Math.max(0, Number(c.now.kg) - goal), 1)] : null,
  ].filter(Boolean) : [];
  // the next weigh-in stands with the other facts; a tap changes the day
  const next = due ? '' : `<button type="button" data-wo-sheet><small>وزن بعدی</small><b>${dayName(p.weighOnly.dow)}</b></button>`;
  const diff = c?.prev ? `<span class="wo-diff${c.diff > 0.04 ? ' up' : ''}">${signed(c.diff)} ${diffDays(c.now.day, c.prev.day) <= WEEK_MAX && diffDays(t, c.now.day) < 7 ? 'این هفته' : `از ${faDM(c.prev.day)}`}</span>` : '';
  return `${rise}${due ? stepCard(list) : ''}
    ${c ? `<section class="card">
      <div class="wo-top"><button type="button" class="wo-now" data-wo-measure aria-label="ثبت وزن و کمر"><b>${fa(c.now.kg, 1)}</b><span>کیلو</span></button>${diff}</div>
      ${chart(list, goal, t)}
      ${facts.length || next ? `<div class="wo-facts">${facts.map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}${next}</div>` : ''}
    </section>` : ''}`;
}

// Under the screen, as the two tiles of «پیشرفت»: a single meal without leaving «فقط وزن», and the way back to
// logging food, always in sight.
const line = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BOWL = line('<path d="M4 12.5h16a8 8 0 0 1-16 0z"/><path d="M12 3.5v5.5M9.2 6.2h5.6"/>');
const RETURN = line('<path d="M15 14.5l5-5-5-5"/><path d="M20 9.5H9.5a5.25 5.25 0 0 0 0 10.5H13"/>');
export const weighOnlyFoot = () => `<div class="prog-acts">
    <button class="prog-act" data-log><i>${BOWL}</i><b>ثبت یک وعده</b><small>فقط همین بار</small></button>
    <button class="prog-act" data-wo-back><i>${RETURN}</i><b>برگشت به ثبت غذا</b><small>هر روز، مثل قبل</small></button>
  </div>`;

export function bindWeighOnly(root) {
  root.querySelector('[data-wo-back]')?.addEventListener('click', end);
  root.querySelector('[data-wo-measure]')?.addEventListener('click', () => openMeasure());
  root.querySelectorAll('[data-wo-sheet]').forEach(b => b.onclick = openWeighOnly);
  const rise = root.querySelector('[data-wo-rise]');
  if (rise) {
    const seen = () => dismiss('rise', rise.dataset.woRise);
    rise.querySelector('[data-wo-food]').onclick = () => { seen(); save(p => logFoodAWhile(p, today())); };
    rise.querySelector('[data-wo-later]').onclick = () => { seen(); rise.remove(); };
  }
  const card = root.querySelector('[data-wo-step]');
  if (!card) return;
  const input = card.querySelector('input');
  // a tap moves it by 100 grams; held down it runs on, faster after a second
  card.querySelectorAll('[data-wo-by]').forEach(b => {
    let timer = 0;
    const move = () => { const n = parseNum(input.value); if (n > 0) input.value = fa(Math.round((n + Number(b.dataset.woBy)) * 10) / 10, 1); };
    const stop = () => clearTimeout(timer);
    b.addEventListener('pointerdown', () => {
      stop();
      let n = 0;
      const run = () => { move(); timer = setTimeout(run, ++n > 8 ? 45 : 110); };
      timer = setTimeout(run, 400);
    });
    for (const e of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(e, stop);
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', move);
  });
  const done = () => {
    const kg = parseNum(input.value);
    if (!(kg >= 35 && kg <= 350)) return toast('وزن را به کیلوگرم درست وارد کن');
    input.blur();
    store.setWeight(today(), kg);
    cheer('measure');
  };
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
  card.querySelector('[data-wo-save]').onclick = done;
}
