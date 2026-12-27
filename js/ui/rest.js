/*
  «این روزها» (in «من»): two questions about the days ahead, apart because they are two things.
  - What is logged: food every day, only the weight once a week (domain/weighOnly.js), nothing for a few days («مکث», domain/pause.js), and in
    maintenance «ثبت سبک» (domain/phase.js). One of them.
  - How much is eaten: the two-week diet break. It goes with any of the above.
  Also the three questions «امروز» asks about them: the offer of «فقط وزن» after an absence, the one small step back, and the weight that has been rising.
*/
import * as store from '../data/store.js';
import { awayDays, BACK_DAYS } from '../domain/lapse.js';
import { pauseOn, startPause, endPause, PAUSE_LENGTHS } from '../domain/pause.js';
import { canWeighOnly, weighOnlyChosen, weighOnlyOn, startWeighOnly, endWeighOnly, logFoodAWhile, weighDue, rising, dayName, dowOf, DAYS, FOOD_DAYS } from '../domain/weighOnly.js';
import { sortedWeights } from '../domain/stats.js';
import { phaseOn, effectiveTargets, maintenanceKcal } from '../domain/targets.js';
import { withPhase, lightOn } from '../domain/phase.js';
import { today, addDays, faDM } from '../lib/dates.js';
import { fa, kcal50 } from '../lib/fa.js';
import { sheet, toast, frame } from './dom.js';
import { act, acts, btn, chip, cta, paint, radio, tog } from './kit.js';
import { dismissed, dismiss } from './notices.js';
import { openMeasure } from './measure.js';
import { go as phaseGo } from './phase.js';

const save = fn => store.saveProfile(fn(store.profile()));
const sorted = () => sortedWeights(store.get().weights);

export const currentPause = () => pauseOn(store.profile()?.pauses, today());
export const weighOnlyNow = () => weighOnlyOn(store.profile(), today());
export const weighOnlyPicked = () => weighOnlyChosen(store.profile());

// what is on now, in a word or two: beside the date on «امروز» and on its row in «من»
export function restLine() {
  const p = store.profile(), t = today(), pause = currentPause(), ph = phaseOn(p, t);
  if (pause) return `مکث تا ${faDM(pause.to)}`;
  if (weighOnlyOn(p, t)) return 'فقط وزن';
  if (weighOnlyChosen(p)) return `ثبت غذا تا ${faDM(p.weighOnly.foodUntil)}`;
  if (ph === 'break') return `استراحت تا ${faDM(p.breakUntil)}`;
  if (ph === 'maintain') return lightOn(p, sorted(), t) ? 'نگهداری · ثبت سبک' : 'نگهداری';
  return '';
}

// the seven days of the week as small keys; one of them
export const days7 = (name, on, one = true) => `<div class="chips eq d7" role="${one ? 'radiogroup' : 'group'}" aria-label="${one ? 'روز' : 'روزها'}">${DAYS.map(([d, l]) => {
  const yes = one ? d === on : on.includes(d);
  return `<button type="button" class="chip" ${act(name, { v: d })} ${one ? `role="radio" aria-checked="${yes}"` : `aria-pressed="${yes}"`} aria-label="${l}">${l[0]}</button>`;
}).join('')}</div>`;

/*
  Back to logging food. The days with only a weigh-in are not an absence to be welcomed back from, so the offer does not come up again at once.
*/
function endOnly(p) {
  const since = absenceSince();
  if (since) dismiss('back', since);
  return endWeighOnly(p);
}

export function openRest() {
  let off = null;
  sheet.open(el => {
    const draw = () => {
      const p = store.profile(), t = today(), keep = phaseOn(p, t) === 'maintain', brk = phaseOn(p, t) === 'break', pause = currentPause();
      const only = weighOnlyChosen(p), light = keep && !!p.lightLog, on = pause ? 'pause' : only ? 'only' : light ? 'light' : 'food';
      const opts = [
        ['food', 'هر روز غذا', ''],
        keep && ['light', 'ثبت سبک', 'چند روز در هفته غذا، وزن مثل همیشه'],
        (only || canWeighOnly(p, t)) && ['only', 'فقط وزن', p.weighOnly?.foodUntil >= t ? `ثبت غذا تا ${faDM(p.weighOnly.foodUntil)}` : 'هفته‌ای یک بار، بدون غذا'],
        ['pause', 'مکث', 'چند روز هیچ‌چیز؛ رشته‌ی جایزه نمی‌شکند'],
      ].filter(Boolean);
      const under = k => (k === 'only' ? `<div class="under">${days7('dow', p.weighOnly.dow)}</div>`
        : k === 'pause' ? `<div class="under chips eq">${PAUSE_LENGTHS.map(([n, l]) => chip(pause.to === addDays(t, n - 1), l, act('len', { n }))).join('')}</div>` : '');
      paint(el, frame('این روزها', `<h3 class="h">چه چیزی ثبت می‌کنی؟</h3><div class="list" role="radiogroup" aria-label="چه چیزی ثبت می‌کنی؟">${opts.map(([k, l, s]) => radio(k === on, l, act('log', { v: k }), { s }) + (k === on ? under(k) : '')).join('')}</div>
        ${keep ? '' : `<h3 class="h">چقدر می‌خوری؟</h3><div class="list">${tog(brk, 'استراحت دوهفته‌ای', act('brk'), { s: brk ? `${kcal50(maintenanceKcal(p))} کالری تا ${faDM(p.breakUntil)}` : 'کالری بیشتر، ثبت مثل همیشه' })}</div>`}`));
    };
    // one of the ways of logging: the others end
    const choose = async v => {
      const p = store.profile(), t = today();
      if (v === 'light') { if (!p.lightLog) await phaseGo('light'); if (!store.profile().lightLog) return; }
      save(q => {
        let n = { ...q };
        if (v !== 'pause' && pauseOn(q.pauses, t)) n.pauses = endPause(q.pauses, t);
        if (v !== 'only' && v !== 'pause' && weighOnlyChosen(q)) n = endOnly(n);
        if (v === 'food' && n.lightLog) n = withPhase(n, 'full', { day: t });
        if (v === 'only' && !weighOnlyChosen(q)) n = startWeighOnly(n, t, dowOf(t));
        if (v === 'pause' && !pauseOn(q.pauses, t)) n.pauses = startPause(q.pauses, t, 3);
        return n;
      });
      if (v === 'pause') toast(`مکث تا ${faDM(currentPause().to)}`);
    };
    acts(el, {
      log: d => choose(d.v),
      dow: d => save(p => ({ ...p, weighOnly: { ...p.weighOnly, dow: Number(d.v) } })),
      len: d => { save(p => ({ ...p, pauses: startPause(p.pauses, today(), Number(d.n)) })); toast(`مکث تا ${faDM(currentPause().to)}`); },
      brk: () => phaseGo(phaseOn(store.profile(), today()) === 'break' ? 'endBreak' : 'break'),
    });
    off = store.subscribe(() => { if (el.isConnected) draw(); });
    draw();
  }, { onClose: () => off?.() });
}

/* ---------------- what «امروز» asks ---------------- */

const edCare = p => ['yes', 'unsure'].includes(p?.edHistory);

// The day the absence began after (its last active day), or null when they are not away (three days or more with nothing recorded, BAZGASHT.md).
export function absenceSince() {
  const t = today();
  if (pauseOn(store.profile()?.pauses, t)) return null; // they said they would be away
  const gap = awayDays(store.get(), t);
  return gap !== null && gap >= BACK_DAYS ? addDays(t, -gap) : null;
}

// After an absence: «فقط وزن» is offered, or where it does not suit them one small step. { title, open } or null.
export function backAsk(logFood) {
  const p = store.profile(), since = absenceSince();
  if (!since || weighOnlyChosen(p) || dismissed('back', since)) return null;
  return canWeighOnly(p, today()) ? { title: 'فعلاً فقط وزن؟', open: () => openOffer(since) } : { title: 'از همین امروز', open: () => openBack(since, logFood) };
}

function openOffer(since) {
  let dow = dowOf(today());
  sheet.open(el => {
    const draw = () => paint(el, frame('فقط وزن؟', `<p class="txt">می‌خواهی فعلاً به‌جای ثبت غذا، فقط هفته‌ای یک بار وزنت را ثبت کنی؟</p><div class="f"><span>کدام روز؟</span>${days7('dow', dow)}</div>`,
      `<div class="end-row">${btn('نه، مثل قبل', act('no'))}${cta(`بله، هر ${dayName(dow)}`, act('yes'))}</div>`));
    acts(el, {
      dow: d => { dow = Number(d.v); draw(); },
      no: () => { dismiss('back', since); sheet.close(); },
      yes: () => { sheet.close(); save(p => startWeighOnly(p, today(), dow)); toast('از حالا فقط وزن'); },
    });
    draw();
  });
}

function openBack(since, logFood) {
  const weigh = !edCare(store.profile());
  sheet.open(el => {
    el.innerHTML = frame('از همین امروز', '', `${cta('ثبت یک وعده', act('meal'))}${weigh ? btn('فقط وزن', act('weigh'), 'full') : ''}${btn('بعداً', act('no'), 'full flat')}`);
    acts(el, {
      meal: () => { sheet.close(); logFood(); },
      weigh: () => { sheet.close(); openMeasure(); },
      no: () => { dismiss('back', since); sheet.close(); },
    });
  });
}

// «فقط وزن», and the weight has gone up two weeks in a row: a few days of logging food are offered
export function riseAsk() {
  const p = store.profile(), t = today(), list = sorted().filter(w => w.day <= t), up = rising(list, t);
  if (!up || weighDue(p, list, t) || effectiveTargets(p, t).hold || dismissed('rise', up)) return null;
  return { title: 'دو هفته است وزنت بالا رفته', open: () => sheet.open(el => {
    el.innerHTML = frame('دو هفته است وزنت بالا رفته', '', `<div class="end-row">${btn('فعلاً نه', act('no'))}${cta(`${fa(FOOD_DAYS)} روز غذا ثبت کنم`, act('yes'))}</div>`);
    acts(el, {
      no: () => { dismiss('rise', up); sheet.close(); },
      yes: () => { dismiss('rise', up); sheet.close(); save(q => logFoodAWhile(q, today())); toast(`ثبت غذا تا ${faDM(store.profile().weighOnly.foodUntil)}`); },
    });
  }) };
}
