/*
  «بدن»: what is measured, and what is recorded about the body (REDESIGN-2.md, 14). Weight and waist on its first page; medicine, blood
  tests and activity behind three tiles, each in its own module.
*/
import * as store from '../data/store.js';
import { sortedWeights, rate4w, trendLine, waistSeries, waistToHeight, WHTR_GOAL, activityWeek } from '../domain/stats.js';
import { rapidLoss, rapidLimit, slowPace, paceWord } from '../domain/safety.js';
import { phaseOn, isTeen } from '../domain/targets.js';
import { BAND_KG, maintainWeeks } from '../domain/phase.js';
import { sheetsOf } from '../domain/labs.js';
import { doseList } from '../domain/doses.js';
import { fa, signed } from '../lib/fa.js';
import { today, addDays, diffDays, weekStart, faDM, faDMY, faFull, jParts, fromJalali, J_MONTHS } from '../lib/dates.js';
import { ic, act, acts, go, head, rk, seg, cta, safe, empty, paint, chart } from './kit.js';
import { openMeasure } from './measure.js';
import { openActivity, goalOn } from './activity.js';
import { targetNews } from './goal.js';
import { medPages } from './doses.js';
import { labPages } from './labs.js';

let what = 'kg', range = '3m', all = false;
const RANGES = [['1m', '۱ ماه', 30], ['3m', '۳ ماه', 91], ['all', 'همه', null]];

// the months along the bottom, each where it begins; from three places on, only as many as fit
function months(from, to) {
  const span = diffDays(to, from) || 1, xs = [];
  for (let { y, m } = jParts(from), d = from; d <= to; m === 12 ? (y++, m = 1) : m++, d = fromJalali(y, m, 1)) if (d <= to) xs.push([diffDays(d, from) / span, J_MONTHS[m - 1]]);
  const every = Math.ceil(xs.length / 4), kept = xs.filter((_, i) => (xs.length - 1 - i) % every === 0).map(([t, s]) => [Math.min(0.95, Math.max(0.05, t)), s]);
  return kept.filter((x, i) => i === kept.length - 1 || kept[i + 1][0] - x[0] >= 0.17);
}
// the chart of a series [{ day, kg }]: the 7-day average as the line, the weigh-ins themselves as faint dots
export function trend(rows, { days = null, goal = null, band = null, avg = 7, label, none }) {
  const t = today(), from0 = days ? addDays(t, -days) : rows[0]?.day, seen = rows.filter(r => r.day >= from0);
  if (seen.length < 2) return `<div class="ghost">${none}</div>`;
  const from = seen[0].day, to = seen.at(-1).day, span = Math.max(1, diffDays(to, from)), x = d => diffDays(d, from) / span;
  const line = trendLine(rows, from, to, avg).map(a => [x(a.day), a.kg]), dots = avg > 1 ? seen.map(r => [x(r.day), Number(r.kg)]) : [];
  const vals = [...line, ...dots].map(p => p[1]).concat(goal ?? [], band ?? []), min = Math.min(...vals), max = Math.max(...vals), pad = Math.max(0.4, (max - min) * 0.06);
  let lo = Math.floor(min - pad), hi = Math.ceil(max + pad);
  // three equal steps in whole numbers
  while ((hi - lo) % 3) { if (hi - max > min - lo) lo--; else hi++; }
  return chart(line, { lo, hi, goal, band, dots, xs: months(from, to), label });
}

const fact = (t, v, s = '') => `<div><small>${t}</small><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
const ltr = s => (/^[−±+-]/.test(s) ? `<bdi dir="ltr">${s}</bdi>` : s);

// the numbers and the chart of «وزن» or «کمر», for the page here and for the one on a computer (deskBody.js)
export const show = { what: v => { what = v; }, range: v => { range = v; } };
export const segWhat = () => seg('what', [['kg', 'وزن'], ['cm', 'کمر']], what, 'نمودار', 'sm'), segRange = () => seg('range', RANGES, range, 'بازه‌ی نمودار');
export function figures() {
  const s = store.get(), p = store.profile(), t = today(), ws = sortedWeights(s.weights), cs = waistSeries(s.waists, p).map(w => ({ day: w.day, kg: w.cm })), kg = what === 'kg', xs = kg ? ws : cs, first = xs[0], last = xs.at(-1);
  const phase = phaseOn(p, t), keep = phase === 'maintain' && Number(p.maintainFrom?.kg) > 0 ? Number(p.maintainFrom.kg) : null, goal = kg && !keep && Number(p.goalKg) > 0 ? Number(p.goalKg) : null, days = RANGES.find(r => r[0] === range)[2];
  const change = first && first !== last ? ltr(signed(last.kg - first.kg)) : '—', rapid = rapidLoss(s.weights, p.startDate, t, rapidLimit(isTeen(p, t), p.conditions, slowPace(p)));
  let facts;
  if (kg) {
    const rate = rate4w(ws, t), word = paceWord(rate, p, t);
    const pace = fact(`هر هفته${word ? ` · ${word}` : ''}`, rate === null ? '—' : ltr(signed(rate)));
    facts = keep ? fact('بازه', `${fa(keep - BAND_KG, 1)} تا ${fa(keep + BAND_KG, 1)}`) + fact('نگهداری', maintainWeeks(p, t) >= 4 ? `${fa(Math.floor(maintainWeeks(p, t) / 4.35))} ماه` : `${fa(maintainWeeks(p, t))} هفته`) + pace
      : fact('از شروع', change) + pace + fact('تا هدف', goal && last ? fa(Math.max(0, last.kg - goal), 1) : '—');
  } else {
    const r = last ? waistToHeight(last.kg, p.heightCm) : null;
    facts = fact('از شروع', change) + fact(`کمر به قد${r && r < WHTR_GOAL ? ' · سالم' : ''}`, r ? fa(r, 2) : '—', r && r >= WHTR_GOAL ? `هدف زیر ${fa(WHTR_GOAL, 1)}` : '');
  }
  // on a month the goal is far off the paper; the scale of the longer ones reaches down to it
  const draw = kg ? trend(ws, { days, goal: range === '1m' ? null : goal, band: keep ? [keep - BAND_KG, keep + BAND_KG] : null, none: 'برای دیدن نمودار، دست‌کم دو روز وزن ثبت کن.', label: `نمودار وزن${last ? `، حالا ${fa(last.kg, 1)} کیلو` : ''}${goal ? `، هدف ${fa(goal, 1)}` : ''}` })
    : trend(cs, { days, avg: 1, none: 'برای دیدن نمودار، دست‌کم دو بار دور کمر را ثبت کن.', label: `نمودار دور کمر${last ? `، حالا ${fa(last.kg, 1)} سانتی‌متر` : ''}` });
  return { last, kg, facts, draw, news: targetNews(p, t),
    warn: rapid ? safe('سرعت کاهش وزن زیاد است', `سه هفته‌ی پشت‌سرهم بیشتر از ${fa(rapid.perWeek, 1)} کیلو در هفته کم کرده‌اید. لطفاً با پزشک‌تان مشورت کنید.`) : '' };
}

function body(view) {
  const s = store.get(), p = store.profile(), t = today(), { last, kg, facts, draw, news: newT, warn } = figures(), act7 = activityWeek(s.activity, weekStart(t)), meds = doseList(p).filter(m => m.on).length, lab = sheetsOf(s.ai_notes)[0];
  const tile = (icon, title, v, a) => `<button class="plate tile vt" ${a}>${icon}<span>${title}${v ? `<b>${v}</b>` : ''}</span></button>`;
  paint(view, `${head('بدن', { back: false, end: rk(ic.hist, 'ثبت‌های قبلی', go('history')) })}<div class="cols"><div class="stack">${warn}<section class="glass" aria-label="نمودار">
      <div class="row"><div class="now-n grow"><b>${last ? fa(last.kg, 1) : '—'}</b><span>${kg ? 'کیلو' : 'سانت'}</span></div>${segWhat()}</div>
      ${draw}${segRange()}<div class="facts">${facts}</div></section>
    ${cta('ثبت وزن و کمر', act('weigh'))}${newT ? `<button class="plate linkrow" ${go('energy')}>${ic.flame}<b class="grow">هدف کالری تازه<small>${newT}</small></b><span class="go">${ic.l}</span></button>` : ''}</div>
    <div class="tiles t3">${tile(ic.run, 'تحرک', `${fa(act7)} از ${fa(goalOn(t))} دقیقه`, act('move'))}${tile(ic.pill, 'دارو', meds ? `${fa(meds)} دارو` : '', go('meds'))}${tile(ic.tube, 'آزمایش', lab ? faDM(lab.day) : '', go('labs'))}</div></div>`);
  acts(view, {
    what: d => { what = d.v; body(view); },
    range: d => { range = d.v; body(view); },
    weigh: () => openMeasure(),
    move: () => openActivity(),
  });
}

// one line for each day something was measured on, to correct or delete
export function measured() {
  const s = store.get(), days = new Map();
  for (const w of s.weights) days.set(w.day, { kg: w.kg });
  for (const w of s.waists) days.set(w.day, { ...days.get(w.day), cm: w.cm });
  return [...days].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}
function history(view, arg, fresh) {
  if (fresh) all = false;
  const xs = measured(), shown = all ? xs : xs.slice(0, 14), y = jParts(today()).y;
  paint(view, `${head('ثبت‌های قبلی')}${xs.length ? `<div class="one-col stack"><div class="hist rec"><div class="hh"><span>روز</span><span>وزن</span><span>کمر</span><span></span></div>${shown.map(([d, v]) => `<button class="lrow" ${act('day', { d })} aria-label="${faFull(d)}${v.kg ? `، وزن ${fa(v.kg, 1)}` : ''}${v.cm ? `، کمر ${fa(v.cm, 1)}` : ''}"><span>${jParts(d).y === y ? faDM(d) : faDMY(d)}</span><b>${v.kg ? fa(v.kg, 1) : '—'}</b><span>${v.cm ? fa(v.cm, 1) : '—'}</span></button>`).join('')}</div>${xs.length > shown.length ? `<button class="btn full" ${act('all')}>نمایش همه (${fa(xs.length)})</button>` : ''}</div>` : empty(ic.scale, 'هنوز چیزی ثبت نشده')}`);
  acts(view, { day: d => openMeasure(d.d), all: () => { all = true; history(view); } });
}

export const pages = { body, history, ...medPages, ...labPages };
