/*
  «هدف» (in «من») and what lies under it: how far there is to go or how the weight is being held, «کالری و پروتئین» with the measured
  energy use, and «اطلاعات من», which the targets are worked out from. The rules are in domain/phase.js, targets.js and energy.js; the
  questions that change the phase are in phase.js (go).
*/
import * as store from '../data/store.js';
import { ACTIVITY, CONDITIONS, clampKcal, computeTargets, correcting, effectiveTargets, floorFor, hasMedicalFlag, isTeen, maintenanceKcal, phaseOn, rampKcal, shouldSuggestRecalc, RAMP_STEP, UNDERWEIGHT_BMI } from '../domain/targets.js';
import { BAND_KG, goalProgress, maintainWeeks, zone } from '../domain/phase.js';
import { nextTargets, ENERGY } from '../domain/energy.js';
import { sortedWeights, rollingAvg, logMarks } from '../domain/stats.js';
import { weighOnlyChosen } from '../domain/weighOnly.js';
import { fa, kcal50, parseNum, esc } from '../lib/fa.js';
import { today, diffDays, faDM } from '../lib/dates.js';
import { sheet, toast, confirmBox, frame } from './dom.js';
import { act, acts, band, check, cta, empty, fld, go, head, ic, kv, paint, radio, ringDial, rk, row, safe, seg } from './kit.js';
import { phaseNotes, openPhaseNote, go as phaseGo } from './phase.js';
import { latestWeight, recalcTargets } from './targets.js';

const sorted = () => sortedWeights(store.get().weights);
const save = fn => store.saveProfile(fn(store.profile()));
// the weight now: the 7-day average, or the last weigh-in
const nowKg = () => { const w = sorted(); return rollingAvg(w, today()) ?? (w.length ? Number(w.at(-1).kg) : null); };
const UPDATED = 'هدف‌ها به‌روز شد';

/* ---------------- «هدف» ---------------- */

// where the day's calories come from, in a word or two
function kcalFrom(p, t) {
  if (correcting(p, t)) return 'اصلاح کوتاه';
  if (rampKcal(p, t)) return 'این هفته';
  if (phaseOn(p, t) !== 'loss' || effectiveTargets(p, t).hold) return 'سطح نگهداری';
  if (p.targets?.manualKcal) return 'تنظیم دستی';
  return p.targets?.source === 'measured' ? 'از مصرف واقعی بدنت' : 'محاسبه‌شده';
}

const ZONE = { green: 'در بازه', yellow: 'کمی بالاتر از بازه ▲', red: 'بالاتر از بازه ▲', low: 'پایین‌تر از بازه ▼' };
// how long the weight has been held: weeks for two months, then months
const held = w => (w < 1 ? 'هفته‌ی اول نگهداری.' : `${w < 9 ? `${fa(w)} هفته` : `${fa(Math.floor(w / 4.35))} ماه`} در نگهداری.`);

function keepPart(p, t) {
  const kg = Number(p.maintainFrom?.kg), z = zone(p, sorted(), t), climb = rampKcal(p, t);
  return `${kg > 0 ? `<section class="glass stack">${z ? `<div class="now-n"><b>${fa(z.avg, 1)}</b><span>میانگین ۷ روزه · <span class="${z.zone === 'green' ? '' : 'amb'}">${ZONE[z.zone]}</span></span></div>${band(kg - 3, kg + 3, kg - BAND_KG, kg + BAND_KG, z.avg)}` : ''}${kv('بازه', `<b>${fa(kg - BAND_KG, 1)}</b> تا <b>${fa(kg + BAND_KG, 1)}</b> کیلو`)}</section>` : ''}
    <p class="txt c mutd">${held(maintainWeeks(p, t) ?? 0)}${climb ? ` هدف هر هفته ${fa(RAMP_STEP)} کالری بالا می‌رود تا به ${kcal50(maintenanceKcal(p))} برسد.` : ''}${correcting(p, t) ? ` اصلاح کوتاه تا ${faDM(p.correctUntil)}.` : ''}</p>`;
}

function losePart(p, t) {
  const w = sorted(), g = goalProgress(p, w, t), brk = phaseOn(p, t) === 'break';
  const rest = brk ? `<p class="txt c">روز ${fa(diffDays(t, p.breakFrom) + 1)} از ${fa(diffDays(p.breakUntil, p.breakFrom) + 1)} استراحت، تا ${faDM(p.breakUntil)}</p>` : '';
  if (!(Number(p.goalKg) > 0)) return `${empty(ic.goal, '', cta('تعیین وزن هدف', act('goal')))}${rest}`;
  if (!g) return rest;
  const all = Math.max(0, Number(w[0].kg) - p.goalKg);
  return `<div class="ringbox">${ringDial(g.done, g.left > 0 ? `<b>${fa(g.left, 1)}</b><span>کیلو مانده</span>` : `<b>${fa(p.goalKg, 1)}</b><span>رسیده‌ای</span>`, 'mid2', all * 2)}</div>${rest}`;
}

// said elsewhere: praise and a missing weigh-in on «امروز», light logging in «این روزها»
const NOT_HERE = ['milestone', 'lapse', 'light'];

function goalPage(root) {
  const p = store.profile(), t = today(), keep = phaseOn(p, t) === 'maintain', eff = effectiveTargets(p, t), notes = phaseNotes({ weighOnly: weighOnlyChosen(p) }).filter(n => !NOT_HERE.includes(n.kind));
  paint(root, `${head('هدف')}<div class="one-col stack">${seg('phase', [['loss', 'کاهش وزن'], ['maintain', 'نگهداری']], keep ? 'maintain' : 'loss', 'مرحله')}
    ${keep ? keepPart(p, t) : losePart(p, t)}
    <div class="list">${notes.map((n, i) => row(ic.bell, n.title, { a: act('note', { i }) })).join('')}
      ${keep || !p.goalKg ? '' : row(ic.scale, 'وزن هدف', { v: `<b>${fa(p.goalKg, 1)}</b> کیلو`, a: act('goal') })}
      ${row(ic.flame, 'کالری و پروتئین', { s: kcalFrom(p, t), v: `<b>${kcal50(eff.kcal)}</b> کالری · <b>${fa(eff.protein)}</b> گرم`, a: go('energy'), cls: 'two' })}
      ${correcting(p, t) ? row(ic.cal, 'پایان اصلاح', { a: act('endCorrect') }) : ''}</div></div>`);
  acts(root, {
    phase: d => { if ((d.v === 'maintain') !== keep) phaseGo(d.v); },
    note: d => openPhaseNote(notes[Number(d.i)]),
    goal: openGoal,
    endCorrect: () => phaseGo('endCorrect'),
  });
}

export function openGoal() {
  const p = store.profile(), now = nowKg(), bmi25 = Math.round(25 * (p.heightCm / 100) ** 2);
  // A teen gets step-by-step goals from their own weight: adult BMI cut-offs don't fit their age.
  const kgNow = now ?? Number(p.targets?.baseWeight), steps = isTeen(p) && kgNow > 0 ? [0.95, 0.9].map(f => Math.round(kgNow * f)) : null;
  const floor = UNDERWEIGHT_BMI * (p.heightCm / 100) ** 2; // under this BMI is underweight
  const hint = steps
    ? `چون زیر ۱۸ سالی، هدف را مرحله‌به‌مرحله بگذار: قدم اول حدود ۵٪ وزن الانت (${fa(steps[0])} کیلو) و بعد ۱۰٪ (${fa(steps[1])} کیلو). وقتی به هر قدم رسیدی، قدم بعدی را می‌گذاری. عددهای نمایه‌ی توده‌ی بدنی بزرگسال برای سن تو معیار مناسبی نیستند.`
    : `وقتی میانگین ۷ روزه‌ی وزنت به این عدد برسد، تن‌آرا پیشنهاد می‌دهد به مرحله‌ی نگهداری بروی. برای قد تو، وزن با نمایه‌ی توده‌ی بدنی ۲۵ حدود ${fa(bmi25)} کیلو است؛ هدف می‌تواند بالاتر از آن و مرحله‌به‌مرحله باشد.`;
  const wrong = kg => (!(kg >= 35 && kg <= 350) ? 'وزن هدف را به کیلوگرم وارد کن.'
    : kg < floor ? `برای قد تو، کمتر از ${fa(Math.ceil(floor))} کیلو کم‌وزنی حساب می‌شود؛ هدف پایین‌تر از آن تنظیم نمی‌شود.`
    : now !== null && kg > now + 0.05 && phaseOn(p) === 'loss' ? 'وزن هدف باید کمتر از وزن الانت باشد.' : '');
  let v = p.goalKg ? fa(p.goalKg, 1) : '';
  // the goal can be put back from the message
  const put = (kg, msg) => {
    const before = p.goalKg ?? null;
    save(q => ({ ...q, goalKg: kg }));
    sheet.close();
    toast(msg, before ? () => save(q => ({ ...q, goalKg: before })) : null);
  };
  sheet.open(el => {
    const draw = () => {
      const bad = v.trim() ? wrong(parseNum(v)) : '';
      // the first digit of a number is not wrong yet
      paint(el, frame('وزن هدف', `${fld('می‌خواهی به چه وزنی برسی؟ (کیلوگرم)', 'kg', v, { mode: 'decimal', ph: `مثلاً ${fa(steps ? steps[0] : bmi25)}`, bad: v.trim().length > 1 ? bad : '' })}<p class="sub2">${hint}</p>`,
        cta('ذخیره', act('save'), !v.trim() || !!bad), { end: p.goalKg ? rk(ic.trash, 'برداشتن وزن هدف', act('clear')) : '' }));
    };
    acts(el, {
      save: () => put(Math.round(parseNum(v) * 10) / 10, 'وزن هدف ذخیره شد'),
      clear: () => put(null, 'وزن هدف برداشته شد'),
    }, { kg: x => { v = x; draw(); } });
    draw();
  }, { form: true });
}

/* ---------------- «کالری و پروتئین» ---------------- */

const HOLD = {
  pregnant: 'در بارداری کالری کم نمی‌شود؛ هدف همان مصرف بدن است. افزایش وزن بارداری را با پزشک یا ماما دنبال کنید.',
  underweight: 'وزن‌تان برای قدتان کمتر از حد سالم است، برای همین کالری کم نمی‌شود. لطفاً با پزشک مشورت کنید.',
};
const NURSING = `در شیردهی کسری کمتر است و هدف از ${fa(1800)} پایین‌تر نمی‌رود.`;

let howOpen = false;
// how the target came out, from the weight it was worked out at
function howPart(p) {
  const base = Number(p.targets?.baseWeight), measured = p.targets?.source === 'measured';
  if (!(base > 0)) return '';
  const c = computeTargets({ ...p, weightKg: base, measuredTdee: measured ? p.targets.tdee : 0 });
  return `<div><button class="lrow" ${act('how')} aria-expanded="${howOpen}"><span class="grow">چطور حساب شد؟</span><span class="go cv">${ic.d}</span></button>${howOpen ? `<div class="sublist stack tight">${c.teen ? '' : kv('سوخت‌وساز پایه', `<b>${kcal50(c.bmr)}</b>`)}${kv(measured ? 'مصرف واقعی بدن' : 'مصرف روزانه با فعالیت', `<b>${kcal50(c.tdee)}</b>`)}${kv('کسری روزانه', `<b>${fa(c.deficit)}</b>`)}${kv('وزن مرجع برای پروتئین', `<b>${fa(c.refWeight, 1)}</b> کیلو`)}${[
    c.teen && `چون هنوز زیر ۱۸ سال هستی، مصرف بدن با فرمول مخصوص نوجوان‌ها حساب شده که انرژی لازم برای رشد را هم در نظر می‌گیرد، و حداقل ایمن کالری هم برای تو بالاتر است (${fa(c.floor)}).`,
    c.nursing && NURSING,
    c.hitFloor && `عدد محاسبه‌شده از حداقل ایمن (${fa(c.floor)}) کمتر بود، برای همین روی حداقل ایمن گذاشته شد.`,
  ].filter(Boolean).map(x => `<p class="sub2">${x}</p>`).join('')}</div>` : ''}</div>`;
}

// a new target only when the change is bigger than the measurement's own error (one SD) and 100
function farOff(p, next, m) {
  const step = Math.max(100, m.range / 2), target = Number(p.targets?.manualKcal) || p.targets?.kcal;
  return Math.abs(next.kcal - target) >= step || Math.abs(next.tdee - maintenanceKcal(p)) >= step;
}
// why another calorie target waits on «کالری و پروتئین», for the line on «بدن»; '' when none does
export function targetNews(p, t) {
  const s = store.get(), kg = latestWeight();
  if (!p?.startDate || !kg) return '';
  const { t: next, m } = nextTargets(p, s.entries, s.weights, kg, t, logMarks(s.ai_notes));
  if (m.ready && farOff(p, next, m)) return 'از مصرف واقعی بدنت';
  return shouldSuggestRecalc(p, kg) ? `${fa(Math.floor(p.targets.baseWeight - kg))} کیلو کم کرده‌ای` : '';
}

/*
  «مصرف واقعی بدن»: once a few weeks are logged, how much the body uses is measured from the log itself (energy.js) instead of the
  formula. Shows what is still missing until then, and offers the new target when it is far enough from the one in use.
*/
function measuredPart(p, t) {
  const s = store.get(), kg = latestWeight();
  if (!p.startDate || !kg) return '';
  const { t: next, m } = nextTargets(p, s.entries, s.weights, kg, t, logMarks(s.ai_notes)), title = '<h2 class="h">مصرف واقعی بدن</h2>';
  if (!m.ready) {
    const need = [m.needDays ? `${fa(m.needDays)} روز ثبت کامل` : null, m.needWeighs ? `${fa(m.needWeighs)} وزن‌کشی` : null].filter(Boolean);
    const part = Math.min(0.95, (Math.min(1, m.days / ENERGY.MIN_DAYS) + Math.min(1, m.weighs / m.minWeighs)) / 2);
    return `<section class="stack">${title}<div class="ringbox">${ringDial(part, `<b>${fa(Math.round(part * 100))}<small>٪</small></b><span>تا اندازه‌گیری</span>`, 'mid2', 50)}</div><p class="txt c">${need.length ? `هنوز لازم است: ${need.join(' و ')}` : 'وزن‌کشی‌ها باید دست‌کم دو هفته را پوشش بدهند'}</p></section>`;
  }
  const loss = phaseOn(p, t) === 'loss', differs = farOff(p, next, m);
  const moving = Math.abs(m.perWeek) < 0.05 ? 'وزنت تقریباً ثابت مانده' : `هفته‌ای ${fa(Math.abs(m.perWeek), 2)} کیلو ${m.perWeek < 0 ? 'کم' : 'اضافه'} کرده‌ای`;
  const far = Math.max(500, m.range * 1.5);
  return `<section class="stack">${title}<section class="glass stack"><div class="now-n"><b>${kcal50(m.tdee)}</b><span>کالری در روز</span></div>${band(m.tdee - far, m.tdee + far, m.tdee - m.range, m.tdee + m.range, m.tdee)}${kv('خطای اندازه‌گیری', `<b>± ${kcal50(m.range)}</b>`)}${kv('حدس فرمول', `<b>${kcal50(next.formulaTdee)}</b>`)}</section>
    <p class="txt">در ${fa(m.days)} روزِ کامل ثبت‌شده‌ی ${fa(Math.round((diffDays(m.to, m.from) + 1) / 7))} هفته‌ی اخیر، میانگین ${kcal50(m.intake)} کالری خورده‌ای و ${moving}.</p>
    ${m.clamped ? '<p class="sub2">عدد خام خیلی از فرمول دور بود (معمولاً یعنی بعضی خوراکی‌ها ثبت نشده)، برای همین حداکثر ۳۰٪ فاصله از فرمول در نظر گرفته شد.</p>' : ''}
    ${differs ? `<div class="plate newt"><small>${!loss ? 'سطح نگهداری پیشنهادی' : next.hold ? 'هدف پیشنهادی (مصرف واقعی)' : `هدف پیشنهادی (مصرف واقعی منهای ${fa(next.deficit)})`}</small><div class="now-n"><b>${kcal50(loss ? next.kcal : next.tdee)}</b><span>کالری${loss && next.hitFloor ? ' (حداقل ایمن)' : ''}</span></div></div>${cta('همین را هدف کن', act('apply'))}${p.targets?.manualKcal ? '<p class="sub2 c">هدف دستی‌ات با این کار پاک می‌شود.</p>' : ''}`
      : '<p class="txt">هدف فعلی‌ات با مصرف واقعی بدنت می‌خواند.</p>'}</section>`;
}

function energyPage(root) {
  const p = store.profile(), t = today(), eff = effectiveTargets(p, t), g = p.targets || {}, kg = latestWeight();
  const facts = `<div class="facts box"><div><small>کالری روزانه</small><b>${kcal50(eff.kcal)}</b></div><div><small>${eff.proteinMax ? 'حداکثر پروتئین، برای کلیه' : 'پروتئین روزانه'}</small><b>${fa(eff.protein)} <small class="unit">گرم</small></b></div></div>`;
  const from = eff.manual ? 'تنظیم دستی' : g.baseWeight ? `آخرین محاسبه با وزن ${fa(g.baseWeight, 1)} کیلو${g.computedAt ? `، ${faDM(g.computedAt)}` : ''}.` : '';
  paint(root, `${head('کالری و پروتئین', { end: rk(ic.help, 'مصرف بدن چطور حساب می‌شود؟', act('why')) })}<div class="cols"><section class="stack">${facts}${from ? `<p class="sub2 c">${from}</p>` : ''}
    ${eff.hold ? safe('', HOLD[eff.hold]) : ''}
    <div class="list">${row(ic.flame, 'محاسبه‌ی دوباره', { s: shouldSuggestRecalc(p, kg) ? `${fa(Math.floor(g.baseWeight - kg))} کیلو کم کرده‌ای از آخرین محاسبه` : '', a: act('recalc') })}${row(ic.pen, 'تنظیم دستی', { a: act('manual') })}</div>
    ${eff.manual || phaseOn(p, t) === 'maintain' ? '' : howPart(p)}</section>${measuredPart(p, t)}</div>`);
  acts(root, {
    why: () => sheet.open(el => { el.innerHTML = frame('چطور حساب می‌شود؟', '<p class="txt">فرمول فقط یک حدس است و برای یک نفر می‌تواند چند صد کالری خطا داشته باشد. بعد از چهار تا شش هفته، تن‌آرا مصرف واقعی بدنت را از روی چیزی که خورده‌ای (روزهایی با دست‌کم دو وعده‌ی ثبت‌شده) و روند وزنت حساب می‌کند. هفته‌ای یک وزن‌کشی برایش کافی است.</p>'); }),
    how: () => { howOpen = !howOpen; energyPage(root); },
    recalc: async () => { if (await confirmBox(`هدف‌ها با آخرین وزن دوباره حساب شوند؟${eff.manual ? ' تنظیم دستی پاک می‌شود.' : ''}`, 'حساب کن')) { recalcTargets(); toast(UPDATED); } },
    manual: openManual,
    apply: async () => { if (await confirmBox(`هدف کالری از روی مصرف واقعی بدنت دوباره حساب شود؟${eff.manual ? ' هدف دستی‌ات با این کار پاک می‌شود.' : ''}`, 'حساب کن')) { recalcTargets(); toast(UPDATED); } },
  });
}

function openManual() {
  const p = store.profile(), floor = floorFor(p), eff = effectiveTargets(p);
  let k = fa(eff.kcal), g = fa(eff.protein), said = false;
  sheet.open(el => {
    const draw = () => {
      const kn = parseNum(k), gn = parseNum(g), low = kn > 0 && kn < floor;
      paint(el, frame('تنظیم دستی', `${fld('کالری روزانه', 'k', k, { mode: 'numeric' })}<p class="sub2 ${low ? 'amb' : ''}">کمتر از ${fa(floor)} کالری تنظیم نمی‌شود؛ این حداقل ایمن است.</p>${fld(`${eff.proteinMax ? 'حداکثر پروتئین' : 'پروتئین'} روزانه (گرم)`, 'g', g, { mode: 'numeric', bad: said && !(kn > 0 && gn > 0) ? 'عددها را درست وارد کنید' : '' })}`, cta('ذخیره', act('save'))));
    };
    acts(el, {
      save: () => {
        const kn = parseNum(k), gn = parseNum(g);
        if (!(kn > 0) || !(gn > 0)) { said = true; draw(); return; }
        const kcal = clampKcal(p, kn);
        save(q => ({ ...q, targets: { ...q.targets, manualKcal: kcal, manualProtein: Math.round(gn) } }));
        sheet.close();
        toast(kcal > kn ? `روی حداقل ایمن (${fa(kcal)}) گذاشته شد` : 'ذخیره شد');
      },
    }, { k: x => { k = x; draw(); }, g: x => { g = x; draw(); } });
    draw();
  }, { form: true });
}

/* ---------------- «اطلاعات من» ---------------- */

const SEX = { male: 'مرد', female: 'زن' };
const PREG = [['no', 'هیچ‌کدام'], ['pregnant', 'باردارم'], ['breastfeeding', 'شیر می‌دهم']];
const ED = [['no', 'نه'], ['yes', 'بله'], ['unsure', 'مطمئن نیستم']];
const DOC = 'چون به یکی از سؤال‌های سلامت جواب «بله» داده‌اید، بهتر است پزشک‌تان در جریان کم‌کردن کالری باشد؛ مخصوصاً اگر دارو مصرف می‌کنید. می‌توانید همین حالا هم از اپ استفاده کنید.';
// asked only with reduced kidney function (the clinical review, 2026-11-20)
const WITH_KIDNEY = ['potassium', 'phosphorus'];
const PROFILE_CTA = 'ذخیره و محاسبه‌ی دوباره';
const manualGoes = p => (p.targets?.manualKcal || p.targets?.manualProtein ? '<p class="sub2">تنظیم دستی پاک می‌شود.</p>' : '');

function infoPage(root) {
  const p = store.profile(), preg = p.sex === 'female' && PREG.find(x => x[0] === p.pregnancy && x[0] !== 'no');
  const ill = [...(p.conditions || []).map(c => CONDITIONS[c]), p.glucoseMeds ? 'داروی قند' : null, (p.medications || '').trim() || null].filter(Boolean);
  paint(root, `${head('اطلاعات من')}<div class="list one-col info">${row(ic.me, 'سن، جنس، قد', { s: [`${fa(p.age)} ساله`, SEX[p.sex], `${fa(p.heightCm, 1)} سانتی‌متر`, preg?.[1]].filter(Boolean).join(' · '), a: act('about') })}
    ${row(ic.run, 'فعالیت', { s: ACTIVITY[p.activity]?.label || '', a: act('level') })}
    ${row(ic.heart, 'بیماری و دارو', { s: ill.length ? esc(ill.join('، ')) : 'هیچ‌کدام', a: act('health') })}
    ${row(ic.help, 'سابقه‌ی اختلال خوردن', { s: ED.find(x => x[0] === p.edHistory)?.[1] || '', a: act('eat') })}</div>`);
  acts(root, { about: openAbout, level: openLevel, health: openHealth, eat: openEat });
}

/*
  Saved: the targets are worked out again (again: false leaves them), and when an answer newly calls for a doctor, or the targets now
  hold back because of pregnancy, breastfeeding or low weight, that is said with the new targets.
*/
function saved(before, patch, again = true) {
  const was = effectiveTargets(before);
  save(q => ({ ...q, ...patch }));
  if (again) recalcTargets();
  sheet.close();
  const p = store.profile(), eff = effectiveTargets(p), doctor = hasMedicalFlag(p) && !hasMedicalFlag(before);
  const why = eff.hold && eff.hold !== was.hold ? HOLD[eff.hold] : eff.nursing && !was.nursing ? NURSING : '';
  if (!doctor && !why) { toast(again ? UPDATED : 'ذخیره شد'); return; }
  sheet.open(el => {
    el.innerHTML = frame(again ? 'هدف‌های تازه' : 'مشورت با پزشک', `${doctor ? safe('قبل از شروع، با پزشک‌تان مشورت کنید', DOC) : ''}${again ? `<div class="facts box"><div><small>کالری روزانه</small><b>${kcal50(eff.kcal)}</b></div><div><small>${eff.proteinMax ? 'حداکثر پروتئین، برای کلیه' : 'پروتئین روزانه'}</small><b>${fa(eff.protein)} <small class="unit">گرم</small></b></div></div>` : ''}${why ? safe('', why) : ''}`, cta('باشه', 'data-close'));
  });
}

function openAbout() {
  const p = store.profile(), d = { age: fa(p.age), h: fa(p.heightCm, 1), sex: p.sex, preg: p.pregnancy || 'no' };
  let said = false;
  sheet.open(el => {
    const wrong = () => { const a = parseNum(d.age), h = parseNum(d.h); return !(a >= 16 && a <= 100) ? ['age', 'سن را بین ۱۶ تا ۱۰۰ وارد کنید.'] : !(h >= 120 && h <= 230) ? ['h', 'قد را به سانتی‌متر وارد کنید (مثلاً ۱۷۵).'] : null; };
    const draw = () => {
      const w = said ? wrong() : null;
      paint(el, frame('سن، جنس، قد', `<div class="two2 top">${fld('سن', 'age', d.age, { mode: 'numeric', bad: w?.[0] === 'age' ? w[1] : '' })}${fld('قد (سانتی‌متر)', 'h', d.h, { mode: 'decimal', bad: w?.[0] === 'h' ? w[1] : '' })}</div>
        ${seg('sex', Object.entries(SEX), d.sex, 'جنس')}${d.sex === 'female' ? `<div class="f"><span>بارداری و شیردهی</span>${seg('preg', PREG, d.preg, 'بارداری و شیردهی', 'wide three')}</div>` : ''}${manualGoes(p)}`, cta(PROFILE_CTA, act('save'))));
    };
    acts(el, {
      sex: b => { d.sex = b.v; draw(); },
      preg: b => { d.preg = b.v; draw(); },
      save: () => { if (wrong()) { said = true; draw(); return; } saved(p, { age: parseNum(d.age), heightCm: parseNum(d.h), sex: d.sex, pregnancy: d.sex === 'female' ? d.preg : null }); },
    }, { age: x => { d.age = x; if (said) draw(); }, h: x => { d.h = x; if (said) draw(); } });
    draw();
  }, { form: true });
}

function openLevel() {
  const p = store.profile();
  let on = p.activity;
  sheet.open(el => {
    const draw = () => paint(el, frame('فعالیت', `<div class="list" role="radiogroup" aria-label="فعالیت">${Object.entries(ACTIVITY).map(([k, a]) => radio(k === on, a.label, act('pick', { v: k }), { s: a.hint })).join('')}</div>${manualGoes(p)}`, cta(PROFILE_CTA, act('save'))));
    acts(el, { pick: d => { on = d.v; draw(); }, save: () => saved(p, { activity: on }) });
    draw();
  }, { form: true });
}

function openHealth() {
  const p = store.profile(), d = { c: new Set(p.conditions || []), glu: !!p.glucoseMeds, med: p.medications || '' };
  const flip = k => { if (d.c.has(k)) d.c.delete(k); else d.c.add(k); if (!d.c.has('kidney')) WITH_KIDNEY.forEach(x => d.c.delete(x)); };
  sheet.open(el => {
    const one = k => check(d.c.has(k), CONDITIONS[k], act('c', { v: k }));
    const draw = () => paint(el, frame('بیماری و دارو', `<div class="list">${Object.keys(CONDITIONS).filter(k => !WITH_KIDNEY.includes(k)).map(k => one(k) + (k === 'kidney' && d.c.has(k) ? `<div class="sublist">${WITH_KIDNEY.map(one).join('')}</div>` : '')).join('')}</div>
      <div class="list">${check(d.glu, 'انسولین یا قرص پایین‌آورنده‌ی قند (مثل گلی‌بنکلامید یا گلیکلازید)', act('glu'))}</div>${fld('داروهایی که مصرف می‌کنید', 'med', d.med, { area: true, opt: 'اختیاری', ph: 'مثلاً متفورمین، لوزارتان…' })}${manualGoes(p)}`, cta(PROFILE_CTA, act('save'))));
    acts(el, {
      c: b => { flip(b.v); draw(); },
      glu: () => { d.glu = !d.glu; draw(); },
      // the list they just saw has «سنگ کلیه» apart from reduced kidney function, and asks about the medicines for sugar
      save: () => saved(p, { conditions: Object.keys(CONDITIONS).filter(k => d.c.has(k)), glucoseMeds: d.glu, medications: d.med.trim(), kidneyAsked: true, glucoseMedsAsked: true }),
    }, { med: x => { d.med = x; } });
    draw();
  }, { tall: true, form: true });
}

function openEat() {
  const p = store.profile();
  let on = p.edHistory;
  sheet.open(el => {
    const draw = () => paint(el, frame('یک سؤال', `<p class="txt">سابقه‌ی اختلال خوردن (مثل پرخوری عصبی، بی‌اشتهایی یا بولیمیا) دارید؟</p><div class="list" role="radiogroup" aria-label="سابقه‌ی اختلال خوردن">${ED.map(([k, l]) => radio(k === on, l, act('pick', { v: k }))).join('')}</div>`, cta('ذخیره', act('save'), !on)));
    acts(el, { pick: d => { on = d.v; draw(); }, save: () => saved(p, { edHistory: on }, false) });
    draw();
  }, { form: true });
}

export const pages = { goal: goalPage, energy: energyPage, info: infoPage };
