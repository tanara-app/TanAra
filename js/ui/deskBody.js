/*
  «بدن» on a computer (REDESIGN-2.md, section 20): the chart, this week's activity, today's medicines, the tests out of range, and
  beside them the weigh-in itself with every earlier one under it. The numbers are body.js's, the writing measure.js's and activity.js's.
*/
import * as store from '../data/store.js';
import { sortedWeights, waistSeries, activityWeek } from '../domain/stats.js';
import { doseList } from '../domain/doses.js';
import { fa, esc, parseNum } from '../lib/fa.js';
import { today, addDays, weekStart, relLabel, faDM, faDMY, faFull, jParts } from '../lib/dates.js';
import { confirmBox, toast } from './dom.js';
import { ic, act, acts, go, paint, onLeave, err, wrongFor } from './kit.js';
import { figures, segWhat, segRange, show, measured } from './body.js';
import { KG, CM, due, how, keepMeasure } from './measure.js';
import { openActivity, openWhy, goalOn, minutesOf, keepActivity } from './activity.js';
import { labList, shown, OUT } from './labs.js';
import { openDoseForm } from './doses.js';
import { dosesOf, takeDose } from './today.js';

const ok = (t, [a, b]) => { const n = parseNum(t); return n >= a && n <= b; }, bad = (t, r) => t.trim() && !ok(t, r);
const LETTERS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
let day = null, kg = '', cm = '', was = '';  // the weigh-in being written
let moveDay = null, min = '', minWas = '';   // the day of the activity
let wants = '';                              // the field the menu asked for

const ib = (icon, label, a, off = false) => `<button class="d-ib r" ${a} aria-label="${label}"${off ? ' disabled' : ''}>${icon}</button>`;
function load(d) {
  const s = store.get(), w = s.weights.find(x => x.day === d), c = s.waists.find(x => x.day === d);
  day = d; kg = w ? fa(w.kg, 1) : ''; cm = c ? fa(c.cm, 1) : ''; was = `${kg}|${cm}`;
}
function loadMove(d) { moveDay = d; min = minutesOf(d) ? fa(minutesOf(d)) : ''; minWas = min; }
export const bodyField = name => { wants = name; };

export function deskBody(root, arg, fresh) {
  const t = today();
  if (fresh || !root.querySelector('.d-bd')) {
    root.innerHTML = '<div class="d-main"><div data-top></div><div class="d-body d-bd"><section class="d-wl d-big" data-big aria-label="نمودار"></section><section class="d-pn d-pg d-we" data-we></section><section class="d-pn d-mv" data-mv></section><section class="d-pn d-pg d-md" data-md></section><section class="d-pn d-pg" data-lb></section></div></div>';
    load(t); loadMove(t);
  }
  // changed somewhere else (an undo, another device) while nothing is typed here
  if (`${kg}|${cm}` === was) load(day);
  if (min === minWas) loadMove(moveDay);
  const at = n => root.querySelector(`[data-${n}]`), again = () => deskBody(root, '', false), p = store.profile(), s = store.get();

  const f = figures();
  paint(at('top'), `<header class="head d-hd"><div class="mid"><h1>بدن</h1></div><span class="grow"></span>${f.news ? `<button class="d-bt" ${go('energy')}>${ic.flame}هدف کالری تازه: ${f.news}</button>` : ''}</header>${f.warn ? `<div class="d-warns">${f.warn}</div>` : ''}`);
  paint(at('big'), `<div class="d-facts"><div class="now-n"><b>${f.last ? fa(f.last.kg, 1) : '—'}</b><span>${f.kg ? 'کیلو' : 'سانت'}</span></div>${f.facts}</div><div class="d-plot"><div class="row">${segWhat()}<span class="grow"></span>${segRange()}</div>${f.draw}</div>`);
  acts(at('big'), { what: d => { show.what(d.v); again(); }, range: d => { show.range(d.v); again(); } });

  /* ---------- the weigh-in, and all before it ---------- */
  const ws = sortedWeights(s.weights), lastKg = Number(ws.filter(w => w.day < day).at(-1)?.kg ?? ws.at(-1)?.kg ?? p?.targets?.baseWeight) || 70, lastCm = waistSeries(s.waists, p).at(-1)?.cm ?? null;
  const drawWe = () => {
    const d = day === t ? due(t) : null, typing = document.activeElement?.dataset.in;
    // half a number is not wrong yet
    const wrong = (v, r, name) => bad(v, r) && (v.trim().length > 1 || typing !== name), e1 = wrong(kg, KG, 'kg') ? 'وزن را به کیلوگرم درست وارد کن' : '', e2 = wrong(cm, CM, 'cm') ? 'دور کمر را به سانتی‌متر درست وارد کن' : '';
    const ready = `${kg}|${cm}` !== was && !bad(kg, KG) && !bad(cm, CM), y = jParts(t).y;
    const num = (name, label, v, ph, e, due_) => `<div class="${e ? 'bad' : ''}"><span class="d-lb">${label}${due_ ? '<i class="dot"><span class="sr">، وقتش است</span></i>' : ''}</span><span class="d-st big"><button ${act('by', { f: name, by: -0.1 })} aria-label="${label} کمتر">${ic.minus}</button><input inputmode="decimal" autocomplete="off" data-in="${name}" aria-label="${label}"${wrongFor(e, name)} placeholder="${ph}" value="${esc(v)}"><button ${act('by', { f: name, by: 0.1 })} aria-label="${label} بیشتر">${ic.plus}</button></span></div>`;
    paint(at('we'), `<h2>وزن و کمر<span class="v">${ib(ic.r, 'روز قبل', act('day', { by: -1 }))}<b>${relLabel(day)}</b>${ib(ic.l, 'روز بعد', act('day', { by: 1 }), day >= t)}${ib(ic.help, 'چطور اندازه بگیرم؟', act('how'))}</span></h2>
      <div class="d-form"><div class="d-two">${num('kg', 'وزن، کیلو', kg, fa(lastKg, 1), e1, d?.weigh)}${num('cm', 'کمر، سانت', cm, lastCm ? fa(lastCm, 1) : '', e2, d?.waist)}</div>${err(e1, 'kg')}${err(e2, 'cm')}
      <button class="d-bt p" ${act('save')} ${ready ? '' : 'disabled'}>${was === '|' ? 'ثبت' : 'ذخیره'}</button></div>
      <div class="d-hs h0"><span>روز</span><span>وزن</span><span>کمر</span></div><div class="d-sc">${measured().map(([d1, v]) => `<div class="d-hs ${d1 === day ? 'on' : ''}"><button ${act('pick', { d: d1 })} aria-label="${faFull(d1)}، ویرایش"><span>${jParts(d1).y === y ? faDM(d1) : faDMY(d1)}</span><b>${v.kg ? fa(v.kg, 1) : '—'}</b><span>${v.cm ? fa(v.cm, 1) : '—'}</span></button><button class="d-ib" ${act('del', { d: d1 })} aria-label="حذف ${faFull(d1)}">${ic.x}</button></div>`).join('')}</div>`);
  };
  const save = () => { if (`${kg}|${cm}` === was || bad(kg, KG) || bad(cm, CM)) return; const k = kg.trim(), c = cm.trim(); was = `${kg}|${cm}`; keepMeasure(day, k, c); load(day); again(); };
  acts(at('we'), {
    how, save,
    day: d => { const n = addDays(day, Number(d.by)); if (n <= t) { load(n); again(); } },
    pick: d => { load(d.d); again(); at('we').querySelector('[data-in=kg]').focus(); },
    by: d => {
      const isKg = d.f === 'kg', r = isKg ? KG : CM, from = ok(isKg ? kg : cm, r) ? parseNum(isKg ? kg : cm) : isKg ? lastKg : lastCm ?? 90, v = fa(Math.min(r[1], Math.max(r[0], Math.round((from + Number(d.by)) * 10) / 10)), 1);
      if (isKg) kg = v; else cm = v;
      drawWe();
    },
    del: async d => {
      if (!await confirmBox(`وزن و دور کمرِ ${relLabel(d.d)} حذف شود؟`, 'حذف')) return;
      const x = store.get(), w = x.weights.find(y => y.day === d.d), c = x.waists.find(y => y.day === d.d);
      if (w) store.deleteWeight(d.d);
      if (c) store.deleteWaist(d.d);
      if (d.d === day) load(day);
      again();
      toast('ثبت این روز حذف شد');
    },
  }, { kg: v => { kg = v; drawWe(); }, cm: v => { cm = v; drawWe(); } });
  drawWe();

  /* ---------- activity: the week, and the minutes of a day of it ---------- */
  const drawMv = () => {
    const from = weekStart(t), days = LETTERS.map((_, i) => addDays(from, i)), all = days.map(minutesOf), top = Math.max(60, ...all), sum = activityWeek(s.activity, from), n = parseNum(min), okMin = min !== minWas && (!min.trim() || (n >= 1 && n <= 1440 && Number.isInteger(n)));
    const inWeek = moveDay >= from;
    paint(at('mv'), `<h2>تحرک<span class="v"><b>${fa(sum)}</b> از ${fa(goalOn(t))}<span class="d-far"> دقیقه</span>${ib(ic.help, 'چقدر تحرک خوب است؟', act('why'))}${ib(ic.cal, 'یک روز دیگر', act('sheet'))}</span></h2>
      <div class="d-wk">${days.map((d, i) => `<button ${act('pick', { d })} ${d > t ? 'disabled' : ''} aria-pressed="${d === moveDay}" aria-label="${faFull(d)}، ${fa(all[i])} دقیقه"><span><i style="height:${all[i] / top * 100}%"></i></span>${LETTERS[i]}</button>`).join('')}</div>
      <div class="d-min"><span class="grow">${inWeek ? relLabel(moveDay) : faDM(moveDay)}</span><input inputmode="numeric" autocomplete="off" data-in="min" aria-label="دقیقه‌ی تحرک" placeholder="دقیقه" value="${esc(min)}"><button class="d-bt p" ${act('save')} ${okMin ? '' : 'disabled'}>ثبت</button></div>`);
  };
  const saveMv = () => { if (min !== minWas && keepActivity(moveDay, min)) { loadMove(moveDay); again(); } };
  acts(at('mv'), { pick: d => { loadMove(d.d); drawMv(); at('mv').querySelector('[data-in=min]').focus(); }, why: () => openWhy(moveDay, true), sheet: () => openActivity(), save: saveMv }, { min: v => { min = v; drawMv(); } });
  drawMv();

  /* ---------- medicines and tests ---------- */
  const m = dosesOf(), has = doseList(p).length;
  paint(at('md'), `<h2><button ${go('meds')}>دارو</button><span class="v">${m ? `<span><b>${fa(m.n)}</b> از ${fa(m.of)}</span>` : ''}${ib(ic.plus, 'افزودن دارو یا مکمل', act('add'))}</span></h2><div class="d-sc d-meds">${m ? m.html : `<p class="d-none">${has ? 'برای امروز چیزی نیست' : 'هنوز چیزی اضافه نشده'}</p>`}</div>`);
  acts(at('md'), { add: () => openDoseForm(), dose: d => takeDose(d.k) });
  const lb = labList(), list = [...lb.out, ...lb.all.filter(x => !lb.out.includes(x))].slice(0, 12);
  paint(at('lb'), `<h2><button ${go('labs')}>آزمایش</button><span class="v">${lb.day ? faDM(lb.day) : ''}</span></h2><div class="d-sc">${list.map(l => `<button class="d-ln" ${go(`lab/${encodeURIComponent(l.id)}`)}><span class="grow">${esc(l.name)}${OUT[l.status] ? ` <em>${OUT[l.status]}</em>` : ''}</span><b>${shown(l.k, l.last)}</b></button>`).join('') || '<p class="d-none">هنوز چیزی اضافه نشده</p>'}</div>`);

  for (const [box, redraw, go1] of [[at('we'), drawWe, save], [at('mv'), drawMv, saveMv]]) {
    box.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-in]')) { e.preventDefault(); go1(); } };
    if (!box.leaves) { box.leaves = true; box.addEventListener('focusin', e => { if (e.target.matches('[data-in]') && !e.target.entered) { e.target.entered = true; e.target.select(); } }); onLeave(box, () => { if (bad(kg, KG) || bad(cm, CM)) redraw(); }); }
  }
  if (wants) { const w = wants; wants = ''; setTimeout(() => root.querySelector(`[data-in=${w}]`)?.focus(), 0); }
}
