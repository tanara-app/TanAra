/*
  «۷ روز اخیر» on «امروز» (the owner's choice, 2026-12-28; REDESIGN-2.md): one thin line under the dial, a small well for each of the last
  seven days with a light in it (red: past the target; no light: not logged in full) and the average beside the target. It opens the days.
*/
import * as store from '../data/store.js';
import { effectiveTargets } from '../domain/targets.js';
import { lastWeek, logMarks } from '../domain/stats.js';
import { dayName, dowOf } from '../domain/weighOnly.js';
import { fa } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { sheet, frame } from './dom.js';
import { act } from './kit.js';

// no red with a possible eating disorder, as on the meals (day.js)
const calm = () => ['yes', 'unsure'].includes(store.profile().edHistory);
const week = () => { const s = store.get(), p = store.profile(); return lastWeek(s.entries, logMarks(s.ai_notes), d => effectiveTargets(p, d), today()); };
const side = w => (w.diff > 0 ? 'بیشتر' : 'کمتر');

export function weekLine() {
  const w = week();
  if (!w) return '';
  const red = !calm(), say = w.diff ? `روزی <b>${fa(Math.abs(w.diff))}</b> ${side(w)}` : '<b>در حد هدف</b>';
  return `<button class="week7" ${act('week7')}><span>۷ روز اخیر<i class="sr">، </i></span><span class="lamps" aria-hidden="true">${w.days.map(d => `<i class="${d.full ? 'on' : ''} ${d.over && red ? 'over' : ''}"></i>`).join('')}</span><span>${say}</span></button>`;
}

export function openWeek() {
  const w = week();
  if (!w) return;
  const red = !calm(), top = Math.max(...w.days.map(d => Math.max(d.target, d.full ? d.kcal : 0))) * 1.04, h = v => `${(v / top * 100).toFixed(1)}%`;
  const col = d => {
    const base = Math.min(d.kcal, d.target), more = d.over ? d.kcal - d.target : 0, name = dayName(dowOf(d.day));
    return `<div><span class="sr">${name}، ${d.full ? `${fa(Math.round(d.kcal))} از ${fa(d.target)} کالری` : 'ناقص'}</span><span class="bar7" aria-hidden="true" style="--t:${h(d.target)}">${d.full ? `${more ? `<i class="${red ? 'over' : ''}" style="height:${h(more)}"></i>` : ''}<i style="height:${h(base)}"></i>` : ''}</span><small aria-hidden="true">${name[0]}</small><b aria-hidden="true">${d.full ? fa(Math.round(d.kcal)) : '–'}</b></div>`;
  };
  sheet.open(el => {
    el.innerHTML = frame('۷ روز اخیر', `<div class="big">${w.diff ? `<b>${fa(Math.abs(w.diff))}</b><span>کالری ${side(w)} از هدف، در روز</span>` : '<b>در حد هدف</b>'}</div>
      <div class="week7cols">${w.days.map(col).join('')}</div>
      <div class="cells"><div><span>میانگین</span><b>${fa(w.kcal)}<small> از ${fa(w.target)} کالری</small></b></div>${red ? `<div><span>در حد هدف</span><b>${fa(w.good)}<small> از ${fa(w.full)} روز کامل</small></b></div>` : ''}</div>`);
  });
}
