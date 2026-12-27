/*
  The phase of the road: what changes it (go: losing, maintenance, the two-week diet break, a short correction, light logging) and what
  it has to say (goal reached, a break is due, where the weight sits in its band, light logging, a gap in weighing, months held), on
  «امروز» and in «هدف» (goal.js). The rules are in domain/phase.js.
*/
import * as store from '../data/store.js';
import { effectiveTargets, phaseOn, maintenanceKcal, rampKcal, correcting, RAMP_STEP, CORRECT_KCAL } from '../domain/targets.js';
import { goalReached, breakDue, zone, correctionDue, lightDue, lightOn, lapse, milestone, maintainWeeks, withPhase, BREAK_DAYS, REGAIN_KG, CORRECT_DAYS } from '../domain/phase.js';
import { nextTargets } from '../domain/energy.js';
import { sortedWeights, rollingAvg, logMarks } from '../domain/stats.js';
import { fa, kcal50 } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { sheet, toast, confirmBox, frame } from './dom.js';
import { act, acts, btn, cta } from './kit.js';
import { dismissed, dismiss } from './notices.js';
import { goMeasure } from './measure.js';

const weights = () => sortedWeights(store.get().weights);
// the weight to hold: the 7-day average, or the last weigh-in
function currentKg() {
  const w = weights();
  return rollingAvg(w, today()) ?? (w.length ? Number(w[w.length - 1].kg) : null);
}

const BREAK_NOTE = 'شواهد درباره‌ی این‌که استراحت، چربی‌سوزی را تندتر کند قطعی نیست؛ فایده‌ی اصلی‌اش این است که ادامه دادن یک رژیم طولانی را راحت‌تر می‌کند.';

// Going into maintenance: the targets are worked out again at today's weight (the stored
// figure may be from several kilos ago, and a lighter body uses less), and the climb starts
// from the target losing ended on. Manual settings stay.
function toMaintain(p, t) {
  const s = store.get();
  const now = currentKg();
  const kg = now !== null ? Math.round(now * 10) / 10 : p.targets?.baseWeight;
  const from = effectiveTargets(p, t).kcal;
  const { t: next } = nextTargets(p, s.entries, s.weights, kg, t, logMarks(s.ai_notes));
  const targets = { ...p.targets, kcal: next.kcal, protein: next.protein, baseWeight: kg, computedAt: t, tdee: next.tdee, source: next.measured ? 'measured' : 'formula' };
  return withPhase({ ...p, targets }, 'maintain', { day: t, kg, kcal: from });
}

export async function go(action) {
  const p = store.profile();
  const t = today();
  const kcal = kcal50(maintenanceKcal(p));
  if (action === 'maintain') {
    const next = toMaintain(p, t);
    const full = kcal50(maintenanceKcal(next));
    const climb = rampKcal(next, t);
    if (!(await confirmBox(climb
      ? `سطح نگهداری‌ات با وزن امروز حدود ${full} کالری است. هدف یک‌دفعه به آن نمی‌پرد: از ${kcal50(climb)} شروع می‌شود و هر هفته ${fa(RAMP_STEP)} کالری بالا می‌رود تا برسد. یکی دو کیلوی اول روزهای اول معمولاً آب است، نه چربی. هر وقت خواستی می‌توانی به کاهش وزن برگردی.`
      : `از امروز هدف کالری‌ات روی سطح نگهداری (${full}) می‌رود تا وزنت ثابت بماند. هر وقت خواستی می‌توانی به کاهش وزن برگردی.`, 'برو روی نگهداری'))) return;
    store.saveProfile(next);
    toast('مرحله‌ی نگهداری شروع شد');
  } else if (action === 'loss') {
    if (!(await confirmBox(`هدف کالری‌ات به ${kcal50(effectiveTargets(withPhase(p, 'loss', { day: t }), t).kcal)} برمی‌گردد (مصرف روزانه منهای ۵۰۰).`, 'برگرد به کاهش وزن'))) return;
    store.saveProfile(withPhase(p, 'loss', { day: t }));
    toast('برگشتی به کاهش وزن');
  } else if (action === 'break') {
    if (!(await confirmBox(`${fa(BREAK_DAYS)} روز در سطح نگهداری (${kcal} کالری) می‌خوری و بعد خودکار به کاهش وزن برمی‌گردی. ${BREAK_NOTE}`, 'شروع استراحت'))) return;
    store.saveProfile(withPhase(p, 'break', { day: t }));
    toast('استراحت دوهفته‌ای شروع شد');
  } else if (action === 'endBreak') {
    if (!(await confirmBox('استراحت همین حالا تمام شود و هدف کالری به کاهش وزن برگردد؟', 'تمام کن'))) return;
    store.saveProfile(withPhase(p, 'endBreak', { day: t }));
    toast('استراحت تمام شد');
  } else if (action === 'correct') {
    const c = withPhase(p, 'correct', { day: t });
    if (!(await confirmBox(`${fa(CORRECT_DAYS)} روز هدف کالری ${kcal50(effectiveTargets(c, t).kcal)} می‌شود (${fa(CORRECT_KCAL)} کمتر از نگهداری) تا وزن به بازه‌اش برگردد. بعد خودکار به نگهداری برمی‌گردد.`, 'شروع اصلاح'))) return;
    store.saveProfile(c);
    toast('اصلاح دوهفته‌ای شروع شد');
  } else if (action === 'endCorrect') {
    if (!(await confirmBox('اصلاح همین حالا تمام شود و هدف به سطح نگهداری برگردد؟', 'تمام کن'))) return;
    store.saveProfile(withPhase(p, 'endCorrect', { day: t }));
    toast('اصلاح تمام شد');
  } else if (action === 'light') {
    if (!(await confirmBox('از این به بعد لازم نیست هر روز غذا ثبت کنی؛ چند روز در هفته کافی است و یادآور شبانه‌ی ثبت غذا فقط وقتی می‌آید که وزنت از بازه بالاتر برود. وزن‌کشی منظم را نگه دار: حالا آن است که خبر می‌دهد. اگر وزنت از بازه بیرون برود، ثبت کامل خودش برمی‌گردد.', 'ثبت سبک'))) return;
    store.saveProfile(withPhase(p, 'light', { day: t }));
    toast('ثبت سبک روشن شد');
  } else if (action === 'full') {
    store.saveProfile(withPhase(p, 'full', { day: t }));
    toast('ثبت کامل برگشت');
  } else if (action === 'raise') {
    // losing in maintenance: the level is set too low
    const tdee = Math.round(maintenanceKcal(p) + RAMP_STEP);
    if (!(await confirmBox(`در نگهداری وزنت دارد پایین می‌رود؛ یعنی سطح نگهداری کمی پایین تنظیم شده. ${fa(RAMP_STEP)} کالری بالاتر برود (${kcal50(tdee)})؟`, 'بالا ببر'))) return;
    store.saveProfile({ ...p, targets: { ...p.targets, tdee, computedAt: t } });
    toast('سطح نگهداری بالا رفت');
  }
}

export const toMaintenance = () => go('maintain');

/* ---------------- what the phase asks for ---------------- */

/*
  What the phase has to say now, the most important first: [{ kind, mark, title, text, yes: [label, action], no }]. «امروز» shows the first as one
  line, «هدف» those that are about the goal itself; a tap opens it (openPhaseNote). weighOnly: in «فقط وزن» only what is about the weight, nothing that asks for logging. kind + mark: how it is put away (notices.js); without a mark it stays until it is dealt with.
*/
export function phaseNotes({ weighOnly = false } = {}) {
  const p = store.profile(), t = today(), w = weights(), out = [];
  const reached = goalReached(p, w, t);
  if (reached) out.push({ kind: 'reached', title: 'به وزن هدفت رسیدی', yes: ['برو روی نگهداری', 'maintain'],
    text: `میانگین ۷ روزه‌ی وزنت ${fa(reached.avg, 1)} کیلو است؛ هدفت ${fa(p.goalKg, 1)} بود. حالا مهم‌ترین کار نگه داشتن همین وزن است: هدف کالری را روی سطح نگهداری بگذار.` });
  const due = breakDue(p, t), mark = due ? `${due.since}:${Math.floor(due.weeks / 4)}` : '';
  if (due && !weighOnly && !reached && !dismissed('break', mark)) out.push({ kind: 'break', mark, title: `${fa(due.weeks)} هفته است پشت‌سرهم در کسری کالری هستی`, yes: ['استراحت دوهفته‌ای', 'break'], no: 'فعلاً نه',
    text: `اگر خسته شده‌ای، یک استراحت دوهفته‌ای در سطح نگهداری می‌تواند ادامه دادن را راحت‌تر کند. ${BREAK_NOTE} اختیاری است.` });
  const z = zone(p, w, t);
  if (z?.zone === 'red') out.push({ kind: 'red', title: 'وزنت دارد برمی‌گردد', yes: ['برگشت به کاهش وزن', 'loss'],
    text: `میانگین ۷ روزه‌ات ${fa(z.gain, 1)} کیلو بالاتر از وزنی است که نگهداری را با آن شروع کردی (بیشتر از ${fa(REGAIN_KG)} کیلو). زود جلویش را گرفتن خیلی راحت‌تر از بعداً است.` });
  const cd = correctionDue(p, w, t);
  if (cd && !weighOnly && !dismissed('correct', t)) out.push({ kind: 'correct', mark: t, title: 'وزنت کمی بالاتر از بازه است', yes: ['اصلاح دوهفته‌ای', 'correct'], no: 'امروز نه',
    text: `میانگین ۷ روزه‌ات ${fa(cd.avg, 1)} کیلو است؛ بازه‌ات تا ${fa(cd.hi, 1)}. حالا که فاصله کم است، دو هفته با ${fa(CORRECT_KCAL)} کالری کمتر برش می‌گرداند.` });
  if (z?.zone === 'low' && !weighOnly && !correcting(p, t) && !dismissed('low', t)) out.push({ kind: 'low', mark: t, title: 'در نگهداری وزنت دارد کم می‌شود', yes: [`${fa(RAMP_STEP)} کالری بالاتر`, 'raise'], no: 'امروز نه',
    text: `میانگین ۷ روزه‌ات ${fa(-z.gain, 1)} کیلو زیر وزنی است که نگهش می‌داری. اگر عمدی نیست، سطح نگهداری‌ات کمی پایین است.` });
  if (p.lightLog && !weighOnly && phaseOn(p, t) === 'maintain' && !lightOn(p, w, t)) out.push({ kind: 'full', title: 'ثبت کامل برگشت',
    text: 'تا وزنت به بازه برگردد، هر روز همه‌ی وعده‌ها را ثبت کن؛ بعد خودش دوباره سبک می‌شود.' });
  if (!weighOnly && lightDue(p, w, t) && !dismissed('light', p.maintainFrom.day)) out.push({ kind: 'light', mark: p.maintainFrom.day, title: `${fa(maintainWeeks(p, t))} هفته است وزنت را در بازه نگه داشته‌ای`, yes: ['ثبت سبک', 'light'], no: 'نه، کامل ثبت می‌کنم',
    text: 'اگر ثبت هر روزه خسته‌ات کرده، می‌توانی ثبت غذا را سبک کنی و فقط وزن‌کشی منظم را نگه داری. اگر وزن از بازه بیرون برود، ثبت کامل خودش برمی‌گردد.' });
  const ms = milestone(p, w, t);
  if (ms && !dismissed('milestone', `${p.maintainFrom.day}:${ms.months}`)) out.push({ kind: 'milestone', mark: `${p.maintainFrom.day}:${ms.months}`, no: 'ممنون', title: `${ms.months >= 12 && ms.months % 12 === 0 ? `${fa(ms.months / 12)} سال` : `${fa(ms.months)} ماه`} است وزنت را نگه داشته‌ای`,
    text: 'کم کردن وزن نصف راه است؛ نگه داشتنش همان نصف سخت‌تر است، و تو داری انجامش می‌دهی.' });
  const gap = lapse(w, t, p.reminders?.weigh?.every);
  if (gap && !weighOnly && !dismissed('lapse', gap.last)) out.push({ kind: 'lapse', mark: gap.last, title: `${fa(gap.days)} روز است وزن ثبت نشده`, yes: ['ثبت وزن', 'weigh'], no: 'بعداً',
    text: `${phaseOn(p, t) === 'maintain' ? 'برگشت وزن معمولاً با کنار گذاشتن ترازو شروع می‌شود، نه با یک وعده‌ی زیاد. ' : ''}یک وزن‌کشی صبح، ناشتا، کافی است تا دوباره بدانی کجایی؛ عددش هر چه باشد، بی‌خبری بدتر است.` });
  return out;
}

export function openPhaseNote(n) {
  sheet.open(el => {
    const away = n.no ? (n.yes ? btn(n.no, act('no')) : cta(n.no, act('no'))) : '';
    el.innerHTML = frame(n.title, `<p class="txt">${n.text}</p>`, n.yes || away ? `<div class="end-row">${away}${n.yes ? cta(n.yes[0], act('yes')) : ''}</div>` : '');
    acts(el, {
      no: () => { dismiss(n.kind, n.mark); sheet.close(); },
      yes: () => { sheet.close(); if (n.yes[1] === 'weigh') goMeasure(); else go(n.yes[1]); },
    });
  });
}
