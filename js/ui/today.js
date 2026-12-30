/*
  «امروز»: what is left of the day, and the meals. In order: the calories with their dial, the last seven days in a line, warnings, today's medicines, the weigh-in on its day, the
  meals, and one card (REDESIGN-2.md, sections 4, 11 and 12). The meal of this hour always shows without scrolling: on a small phone, or
  under warnings, the rest folds step by step to make room (fit).
*/
import * as store from '../data/store.js';
import { isTeen, proteinFor, bmiOf, UNDERWEIGHT_BMI } from '../domain/targets.js';
import { sortedWeights, logMarks, LOGDAY_KEY } from '../domain/stats.js';
import { underEating, rapidLoss, rapidLimit, slowPace, fastRisks, fastAllowed } from '../domain/safety.js';
import { nextWeigh, weighDue, weekChange, dayName, dowOf, WEEK_MAX } from '../domain/weighOnly.js';
import { lapse } from '../domain/phase.js';
import { shortName } from '../domain/combos.js';
import { TAG_SAYS } from '../domain/health.js';
import { planAvoid, ensureTags } from '../ai/foodTags.js';
import { fa, esc, faDigits, qtyLabel } from '../lib/fa.js';
import { today, addDays, diffDays, relLabel, faDM, weekStart } from '../lib/dates.js';
import { toast, confirmBox } from './dom.js';
import { ic, acts, act, go, paint, overSaid, sick, track, dial, cta } from './kit.js';
import { dayState } from './day.js';
import { amountLabel } from './units.js';
import { openEat } from './eat.js';
import { openMeal } from './meal.js';
import { recalcTargets } from './targets.js';
import { dismissed, dismiss } from './notices.js';
import { phaseNotes, openPhaseNote } from './phase.js';
import { motivationLine, openMotivationView } from './motivation.js';
import { tipToday, openTip } from './tip.js';
import { magLine } from './magazine.js';
import { greetFace, tellLine, bindGreet } from './mascot.js';
import { dosesNow, mark } from './doses.js';
import { due, openMeasure } from './measure.js';
import { weekLine, openWeek } from './week7.js';
import { weighOnlyNow, weighOnlyPicked, restLine, backAsk, riseAsk } from './rest.js';

let day = today();
export const setDay = d => { day = d; };
export const viewedDay = () => day;

// «چه خوردی؟» for a day; without a meal the one of this hour
export const logFood = (on = today(), meal = null) => openEat({ day: on, meal });

/* ---------------- the numbers ---------------- */

const num = x => (x.unit === 'وعده' ? qtyLabel(x.v) : fa(x.v, x.unit === 'گرم' && x.max < 20 ? 1 : 0));
const bars = xs => `<div class="bars">${xs.map(x => `<div><div class="kv"><span>${x.name}</span><span><b>${num(x)}</b> از ${fa(x.max)} ${x.unit}</span></div>${track(x.v, x.max, x.over)}</div>`).join('')}</div>`;
const cells = xs => `<div class="cells">${xs.map(x => `<div><span>${x.name}</span><b>${num(x)}<small> از ${fa(x.max)} ${x.unit}</small></b>${track(x.v, x.max, x.over)}</div>`).join('')}</div>`;
const leftOf = D => (D.left >= 0 ? `<b>${fa(D.left)}</b> کالری مانده` : `<b>${fa(-D.left)}</b> کالری بیشتر از هدف`);
const sumDial = D => `<section class="sum" aria-label="کالری و مواد">${dial(D.t.kcal - D.left, D.t.kcal, `<b>${fa(Math.abs(D.left))}</b><span>${D.left < 0 ? 'بیشتر از هدف' : 'کالری مانده'}</span>`)}${bars(D.nutrients)}</section>`;
function sumLine(D, nutrients) {
  const over = D.left < 0, t = D.t.kcal, eaten = t - D.left, all = Math.max(t, eaten);
  return `<section class="sumline" aria-label="کالری و مواد"><div class="big"><b>${fa(Math.abs(D.left))}</b><span>${over ? 'کالری بیشتر از هدف' : 'کالری مانده'}</span></div>
    <div class="track fat"><i class="lit" style="width:${Math.min(eaten, t) / all * 100}%"></i>${over ? `<i class="over" style="width:${-D.left / all * 100}%"></i>` : ''}</div>${nutrients ? cells(D.nutrients) : ''}</section>`;
}

/* ---------------- warnings and safety questions, word for word ---------------- */

// what a fasting day asks of some illnesses
function fastNotes(conditions) {
  const has = c => conditions.includes(c), out = [];
  if (has('diabetes')) out.push('با دیابت، روزه گرفتن و مقدار داروها را حتماً با پزشکت هماهنگ کن؛ اگر قندت افت کرد یا حالت بد شد روزه را بشکن.');
  if (has('kidney')) out.push('با کم شدن کارکرد کلیه، روزه گرفتن (و کم‌آبی‌اش) را حتماً با پزشکت هماهنگ کن.');
  if (has('stones') || has('gout')) out.push(`با ${has('gout') ? 'نقرس' : 'سنگ کلیه'}، کم‌آبیِ روزه خطر ${has('gout') ? 'حمله‌ی نقرس' : 'سنگ'} را بیشتر می‌کند: روزه گرفتن را با پزشکت هماهنگ کن و از افطار تا سحر آب زیاد بنوش.`);
  return out.map(text => ({ text, keep: true }));
}

// { key, mark, title, text, keep (stays), asks: [[label, act, value], …] }
function noticesOf(D, wo) {
  const s = store.get(), p = store.profile(), t = D.t, out = [];
  if (D.fast) out.push(...fastNotes(p.conditions || []));
  if (!D.isToday) return out; // the rest is about now
  const ue = underEating(s.entries, t.floor, today(), logMarks(s.ai_notes));
  if (ue && !wo && !dismissed('under', ue.days[0])) out.push({ key: 'under', mark: ue.days[0], title: 'چند روز است کم خورده‌اید', text: `سه روز گذشته کالری‌تان از حداقل ایمن (${fa(t.floor)}) کمتر بوده. کم‌خوری زیاد معمولاً نتیجه‌ی برعکس دارد؛ بدن خسته می‌شود و ادامه دادن سخت‌تر. کمی بیشتر خوردن کاملاً اشکالی ندارد.` });
  const rl = rapidLoss(s.weights, p.startDate, today(), rapidLimit(isTeen(p), p.conditions, slowPace(p)));
  if (rl && !dismissed('rapid', weekStart(today()))) out.push({ key: 'rapid', mark: weekStart(today()), title: 'سرعت کاهش وزن زیاد است', text: `سه هفته‌ی پشت‌سرهم بیشتر از ${fa(rl.perWeek, 1)} کیلو در هفته کم کرده‌اید. لطفاً با پزشک‌تان مشورت کنید.` });
  // safety holds (targets.js): no deficit in pregnancy or underweight, a gentle one while breastfeeding
  if (t.hold === 'pregnant' && !dismissed('hold', 'pregnant')) out.push({ key: 'hold', mark: 'pregnant', title: 'در بارداری کالری کم نمی‌شود', text: 'هدف روزانه همان مصرف بدن است. افزایش وزن بارداری را با پزشک یا ماما دنبال کن.' });
  if (t.hold === 'underweight' && !dismissed('hold', 'underweight')) out.push({ key: 'hold', mark: 'underweight', title: 'وزنت کمتر از حد سالم است', text: 'برای همین کالری کم نمی‌شود و هدف همان مصرف بدن است. لطفاً با پزشک مشورت کن.' });
  // insulin or a sugar-lowering pill: a deficit can bring the sugar too low
  if (p.glucoseMeds && !dismissed('glucose', '1')) out.push({ key: 'glucose', mark: '1', title: 'با انسولین یا قرص قند', text: 'کم کردن کالری ممکن است قندت را پایین بیاورد. مقدار دارو را با پزشکت تنظیم کن و نشانه‌های افت قند را بشناس: لرزش، عرق سرد، گرسنگی ناگهانی، گیجی.' });
  // asked once of members who joined before these questions; no answer stands out, so a hurried tap is not led to «نه»
  if (p.sex === 'female' && !p.pregnancy) out.push({ keep: true, title: 'باردار هستی یا شیر می‌دهی؟', text: 'در این دو حالت هدف کالری فرق می‌کند.', asks: [['هیچ‌کدام', 'preg', 'no'], ['باردارم', 'preg', 'pregnant'], ['شیر می‌دهم', 'preg', 'breastfeeding']] });
  if (!p.glucoseMedsAsked && (p.conditions || []).some(c => c === 'diabetes' || c === 'prediabetes')) out.push({ keep: true, title: 'انسولین یا قرص پایین‌آورنده‌ی قند مصرف می‌کنی؟', text: 'مثل گلی‌بنکلامید یا گلیکلازید.', asks: [['نه', 'glucose', 'no'], ['بله', 'glucose', 'yes']] });
  // «بیماری کلیه» used to be one choice; it became two that the diet treats very differently
  if ((p.conditions || []).includes('kidney') && !p.kidneyAsked) out.push({ keep: true, title: 'مشکل کلیه‌تان کدام است؟', text: '«بیماری کلیه» را تیک زده بودید. حالا دو گزینه است، چون رژیم هر کدام فرق دارد: با سنگ کلیه پروتئین کافی لازم است و آب زیاد، ولی با کم شدن کارکرد کلیه (به تشخیص پزشک) پروتئین باید محدود شود.', asks: [['فقط سنگ کلیه', 'kidney', 'stones'], ['کارکرد کلیه‌ام کم شده', 'kidney', 'kidney'], ['هر دو', 'kidney', 'both']] });
  return out;
}
const warnHtml = w => `<section class="warn" role="${w.asks ? 'group' : 'note'}" ${w.keep ? '' : 'data-ok'} aria-label="${esc(w.title || 'یادداشت پزشکی')}">${ic.warn}<div>${w.title ? `<strong>${w.title}</strong>` : ''}<p>${w.text}</p></div>${w.asks
  ? `<div class="acts">${w.asks.map(([l, a, v]) => `<button class="key txt" ${act(a, { v })}>${l}</button>`).join('')}</div>`
  : w.keep ? '' : `<button class="key txt ok" ${act('okay', { k: w.key, m: w.mark })}>باشه</button>`}</section>`;

/* ---------------- medicines: one row, the next one to take; the count opens the rest in place ---------------- */

let dopen = false, held = null, pop = null, poppedAt = 0, popped = null, order = null, holdTimer = 0; // held: the one just ticked, kept in sight while its message shows
const doseBtn = d => {
  const took = d.state === 'took';
  return `<button class="pick ${took ? 'on' : ''} ${pop === d.key ? 'pop' : ''}" role="checkbox" aria-checked="${took}" ${act('dose', { k: d.key })}><span class="ck">${ic.check}</span><span class="grow">${esc(d.name)}<small>${d.amount ? `${esc(d.amount)} · ` : ''}${esc(faDigits(d.at))}${d.late ? `<em>${ic.clock2}گذشته</em>` : d.state === 'skip' ? ' · این بار نه' : ''}</small></span></button>`;
};
function meds() {
  const D = dosesNow(), n = D.filter(d => d.state === 'took').length;
  if (!D.length) return '';
  const next = D.find(d => d.key === held) || D.find(d => d.state !== 'took' && d.state !== 'skip') || (D.length === 1 ? D[0] : null);
  const first = next ? doseBtn(next) : `<div class="pick on"><span class="ck">${ic.check}</span><span class="grow">داروهای امروز</span></div>`;
  const open = dopen && D.length > 1;
  // while the list is open every one keeps its place, whatever is ticked
  order = open ? order || D.map(d => d.key) : null;
  if (open) D.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return `<section class="plate meds ${open ? 'open' : ''}" aria-label="داروهای امروز"><div class="row">${open ? '<b class="grow ttl">داروهای امروز</b>' : `<div class="grow">${first}</div>`}${D.length > 1 ? `<button class="cnt" ${act('dopen')} aria-expanded="${open}" aria-label="همه‌ی داروهای امروز، ${fa(n)} از ${fa(D.length)} خورده">${fa(n)} از ${fa(D.length)}<span class="cv">${ic.d}</span></button>` : ''}</div>${open ? D.map(doseBtn).join('') : ''}</section>`;
}
// all of them at once, for a computer
const dosesOf = () => { const D = dosesNow(); return D.length ? { n: D.filter(d => d.state === 'took').length, of: D.length, html: D.map(doseBtn).join('') } : null; };
export function takeDose(key) {
  if (popped === key && Date.now() - poppedAt < 700) return; // a second tap of the same finger
  poppedAt = Date.now(); popped = key;
  const d = dosesNow().find(x => x.key === key);
  if (!d) return;
  if (d.state === 'took') { held = null; store.deleteNote(key); return; }
  const was = store.note(key)?.data;
  held = pop = key;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { held = null; dispatchEvent(new Event('tanara:redraw')); }, 5000);
  mark(key, 'took');
  setTimeout(() => { pop = null; }, 300);
  toast(`${d.name} خورده شد`, () => { held = null; if (was?.state) mark(key, was.state, was.until || null); else store.deleteNote(key); });
}

/* ---------------- weight, on its day ---------------- */

const weighRow = d => {
  const gap = lapse(sortedWeights(store.get().weights), today(), store.profile()?.reminders?.weigh?.every);
  return `<button class="plate linkrow" ${act('weigh')}>${ic.scale}<b class="grow">${d.waist ? 'وزن و کمر امروز' : 'وزن امروز'}${gap ? `<small>${fa(gap.days)} روز است ثبت نشده</small>` : ''}</b><span class="go">${ic.l}</span></button>`;
};

/* ---------------- the meals ---------------- */

// what was eaten stands under the meal: its names on «امروز», every food with its amount on another day
const badMark = (e, avoid) => { const bad = e.food_id && avoid?.(e.food_id); return bad ? sick(TAG_SAYS[bad]) : ''; };
const eatLine = (xs, avoid) => `<small class="eat">${xs.map(e => esc(shortName(e.name)) + badMark(e, avoid)).join('، ')}</small>`;
const eatList = (xs, avoid) => `<span class="eats">${xs.map(e => `<span class="kv"><span>${esc(shortName(e.name))}${badMark(e, avoid)} <small>${amountLabel(Number(e.qty), e.unit)}</small></span><span>${fa(Math.round(e.kcal))}</span></span>`).join('')}</span>`;
function mealRow(D, k, avoid) {
  const xs = D.itemsOf(k), st = D.standing(k), now = D.isToday && k === D.now;
  const kc = xs.length ? `<b>${fa(st.eaten)}</b>${D.left <= 0 && !st.over ? '' : ` <small>از ${fa(st.share)}</small>`}<i class="sr"> کالری</i>${st.much ? overSaid : ''}`
    : st.passed || (!D.isToday && !xs.length) ? '' : st.share > 0 ? `<small>سهم ${fa(st.share)}<i class="sr"> کالری</i></small>` : `<small class="fr">${ic.leaf}سبک</small>`;
  return `<button class="mrow ${now ? 'now' : ''} ${st.much ? 'much' : ''}" ${st.much ? `style="--k:${st.much}"` : ''} ${act('meal', { m: k })}><span class="grow">${D.meals[k]}</span><span class="kc">${kc}</span>${now && !xs.length ? '<span class="doit">ثبت</span>' : `<span class="go">${ic.l}</span>`}${!xs.length ? '' : D.isToday ? eatLine(xs, avoid) : eatList(xs, avoid)}</button>`;
}
function fullRow(D) {
  if (!D.list.length) return '';
  const name = D.isToday ? 'ثبت امروز' : `ثبت ${relLabel(D.day)}`, said = D.said !== undefined;
  return `<div class="mrow day"><span class="grow">${name}</span><div class="seg" role="group" aria-label="${name}">${[[true, 'کامل'], [false, 'ناقص']].map(([v, l]) => `<button ${act('full', { v })} aria-pressed="${said && D.full === v}" class="${!said && D.full === v ? 'guess' : ''}">${l}</button>`).join('')}</div></div>`;
}
// a day of Ramadan that is over: whether it was a fast is said here, today's is the moon at the top
const fastRow = D => (D.ramadan && !D.isToday ? `<button class="mrow" role="switch" aria-checked="${D.fast}" ${act('fast')}><span class="grow">روزه</span><span class="tog"></span></button>` : '');

/* ---------------- one card ---------------- */

const line = (icon, text, a) => `<button class="linkrow quiet" ${a}>${icon}<span class="grow">${text}</span><span class="go">${ic.l}</span></button>`;
let asked = null; // what the card opens
/*
  What asks something of them first: back after an absence, then the phase. Otherwise one thing a day in turn: the tip, a motivation, an article they
  have not read; when today's has nothing to say, the next one speaks.
*/
function oneCard() {
  asked = weighOnlyNow() ? riseAsk() : backAsk(() => logFood());
  if (asked) return line(ic.scale, asked.title, act('ask'));
  const n = phaseNotes({ weighOnly: weighOnlyPicked() }).find(x => x.kind !== 'lapse');
  if (n) { asked = { open: () => openPhaseNote(n) }; return line(ic.goal, n.title, act('ask')); }
  if (weighOnlyNow()) return '';
  const turn = diffDays(today(), '2026-01-01');
  const kinds = [
    () => { const t = tipToday(); if (t) asked = { open: () => openTip(t) }; return t && line(ic.bulb, esc(t.title), act('ask')); },
    () => { const m = motivationLine(Math.floor(turn / kinds.length)); if (m) asked = { open: () => openMotivationView(m.id) }; return m && line(ic.heart, esc(m.text), act('ask')); },
    () => { const a = magLine(); return a && line(ic.mag, esc(a.title), go(`article/${a.id}`)); },
  ];
  for (let i = 0; i < kinds.length; i++) { const html = kinds[(turn + i) % kinds.length](); if (html) return html; }
  return '';
}

/* ---------------- the page ---------------- */

// how much is folded: the line of the last seven days goes (1.5) before anything of today's shrinks
const LEVELS = [0, 1, 1.5, 2, 3, 4, 5];
let level = 0, levelFor = '', past = false, sub = ['', ''], tagging = false;

function head(D, wo) {
  const st = D.isToday ? (D.fast ? 'روزه' : restLine()) : D.fast ? 'روزه' : '', date = D.isToday || relLabel(day) !== faDM(day) ? faDM(day) : '';
  sub = [[date, st].filter(Boolean).join(' · '), wo ? '' : leftOf(D)];
  const end = !D.isToday ? `<button class="key round" ${act('day', { by: 1 })} aria-label="روز بعد">${ic.l}</button>`
    : D.ramadan ? `<button class="key round ${D.fast ? 'lit' : ''}" ${act('fast')} aria-label="امروز روزه‌ام" aria-pressed="${D.fast}">${ic.moon}</button>`
    : greetFace() || `<button class="key round" disabled aria-label="روز بعد">${ic.l}</button>`;
  return `<header class="head"><button class="key round" ${act('day', { by: -1 })} aria-label="روز قبل">${ic.r}</button><div class="mid"><h1>${relLabel(day)}</h1><small class="sub">${subNow()}</small>${D.isToday && !D.ramadan ? tellLine() : ''}</div>${end}</header>`;
}
// once the calories are scrolled away, what is left of them stands by the day's name
const subNow = () => (scrollY > 90 && sub[1] ? sub[1] : sub[0]);
addEventListener('scroll', () => { const el = document.querySelector('#view .head .sub'); if (el && el.innerHTML !== subNow()) el.innerHTML = subNow(); }, { passive: true });

function normal(D, P, lv) {
  if (!D.isToday) return `<div class="cols"><div class="stack">${sumDial(D)}${P.warns}</div><div class="stack"><div class="meals">${Object.keys(D.meals).map(k => mealRow(D, k, P.avoid)).join('')}${fastRow(D)}${fullRow(D)}</div></div></div>`;
  // what makes room for the meal of this hour; the warnings and the medicines never do
  const keys = Object.keys(D.meals), i = Math.max(0, keys.indexOf(D.now)), before = keys.slice(0, i), after = keys.slice(i + 1), cur = mealRow(D, keys[i], P.avoid);
  const eaten = before.flatMap(D.itemsOf), fold = before.length > 1 && lv >= 1;
  const early = (fold ? `<button class="mrow" ${act('past')} aria-expanded="${past}"><span class="grow">${fa(before.length)} وعده‌ی قبلی</span><span class="kc"><b>${fa(before.reduce((a, k) => a + D.standing(k).eaten, 0))}</b></span><span class="go cv">${ic.d}</span>${!past && eaten.length ? eatLine(eaten, P.avoid) : ''}</button>` : '')
    + (!fold || past ? before.map(k => mealRow(D, k, P.avoid)).join('') : '');
  const late = after.map(k => mealRow(D, k, P.avoid)).join('') + fullRow(D);
  const list = lv >= 5 && P.weigh ? `<div class="meals">${cur}</div>${P.weigh}<div class="meals">${early}${late}</div>` : `<div class="meals">${lv >= 4 ? cur + early : early + cur}${late}</div>`;
  return `<div class="cols"><div class="stack">${lv >= 2 ? sumLine(D, lv < 3) : sumDial(D)}${lv < 1.5 ? P.week : ''}${P.warns}${P.meds}${lv >= 5 ? '' : P.weigh}</div><div class="stack">${list}${lv >= 3 ? `<section aria-label="مواد غذایی">${cells(D.nutrients)}</section>` : ''}${P.card}</div></div>`;
}

const signed = n => { const r = Math.round(n * 10) / 10; return `<bdi dir="ltr">${r > 0 ? '+' : r < 0 ? '−' : ''}${fa(Math.abs(r), 1)}</bdi>`; };
// «فقط وزن»: the weight in place of the calories, and the meals only when something was logged
function weightOnly(D, P) {
  const t = today(), p = store.profile(), list = sortedWeights(store.get().weights).filter(w => w.day <= t), c = weekChange(list, t), isDue = weighDue(p, list, t);
  const diff = c?.prev ? `${signed(c.diff)} ${diffDays(c.now.day, c.prev.day) <= WEEK_MAX && diffDays(t, c.now.day) < 7 ? 'این هفته' : `از ${faDM(c.prev.day)}`}` : '';
  const text = isDue ? 'امروز روز وزن است' : [diff, `وزن بعدی: ${dayName(dowOf(nextWeigh(p, list, t)))}`].filter(Boolean).join(' · ');
  return `<div class="cols"><div class="stack">${P.warns}<section class="wbig">${c ? `<button class="dial big-dial" ${act('weigh')} aria-label="${fa(c.now.kg, 1)} کیلو، وزن و کمر"><span class="knob"><b>${fa(c.now.kg, 1)}</b><span>کیلو</span></span></button>` : ''}<p>${text}</p>${isDue ? cta('ثبت وزن', act('weigh')) : ''}</section></div>
    <div class="stack">${P.meds}${D.list.length ? `<div class="meals">${Object.keys(D.meals).filter(k => D.itemsOf(k).length).map(k => mealRow(D, k, P.avoid)).join('')}</div>` : ''}${P.card}</div></div>`;
}

// the smallest fold at which the meal of this hour ends above the bar. Worked out when the page opens or its room changes, not at every
// redraw: nothing jumps under a finger
function fit(root, draw, key, fresh) {
  if (!fresh && key === levelFor) { draw(LEVELS[level]); return; }
  levelFor = key;
  for (level = 0; ; level++) {
    draw(LEVELS[level]);
    const now = root.querySelector('.mrow.now'), bar = document.querySelector('#nav');
    if (!now || level === LEVELS.length - 1 || now.getBoundingClientRect().bottom + scrollY <= bar.getBoundingClientRect().top - 4) return;
  }
}

// The targets had to be worked out again: the store draws the page once more.
export function holdChanged() {
  const p = store.profile();
  /*
    The underweight hold goes by the weight the targets were set at: when the latest weight crosses the line either way (with half a
    point to spare on the way up), they are worked out again.
  */
  const lastKg = sortedWeights(store.get().weights).at(-1)?.kg;
  if (lastKg && p.targets?.baseWeight && Number(p.heightCm) > 0) {
    const was = bmiOf(Number(p.targets.baseWeight), Number(p.heightCm)), now = bmiOf(Number(lastKg), Number(p.heightCm));
    if ((was >= UNDERWEIGHT_BMI && now < UNDERWEIGHT_BMI) || (was < UNDERWEIGHT_BMI && now >= UNDERWEIGHT_BMI + 0.5)) { recalcTargets(); return true; }
  }
  return false;
}
// everything «امروز» says of its day; deskToday.js lays the same out for a computer
export function parts() {
  const D = dayState(day), wo = D.isToday && weighOnlyNow(), notices = noticesOf(D, wo), d = D.isToday && !wo ? due() : null;
  return { D, wo, notices, P: {
    warns: notices.map(warnHtml).join(''),
    meds: D.isToday ? meds() : '',
    weigh: d?.weigh ? weighRow(d) : '',
    week: D.isToday && !wo ? weekLine() : '',
    card: D.isToday ? oneCard() : '',
    avoid: planAvoid(),
  } };
}
export function dayDrawn(root) {
  if (viewedDay() === today()) bindGreet(root);
  // a food of their own not tagged yet (or changed): its health tags come in the background; saving them redraws the page through the
  // store. Quiet when no condition of theirs needs tags, offline, or failing.
  if (!tagging) { tagging = true; ensureTags().finally(() => { tagging = false; }); }
}
export { bars, leftOf, weightOnly, fastRow, fullRow, dosesOf };

function render(root, _, fresh) {
  if (holdChanged()) return;
  if (fresh) { past = false; dopen = false; }
  const { D, wo, notices, P } = parts();
  const draw = lv => { root.dataset.lv = lv; paint(root, head(D, wo) + (wo ? weightOnly(D, P) : normal(D, P, lv))); };
  if (wo || !D.isToday) { levelFor = ''; draw(0); } else fit(root, draw, [innerWidth, innerHeight, D.now, notices.length, !!P.meds, !!P.weigh, !!P.week].join('|'), fresh);

  acts(root, clicks(D, again => { render(root, '', !!again); if (again) scrollTo(0, 0); }));
  dayDrawn(root);
}

// what every key of the page does; redraw(true): as if just opened
export function clicks(D, redraw) {
  return {
    day: b => { day = addDays(day, Number(b.by)); if (day > today()) day = today(); redraw(true); },
    // with a high-risk condition (IDF-DAR) the fast waits for their doctor's OK, asked once a Ramadan (safety.js)
    fast: async () => {
      const pr = store.profile(), risks = fastRisks(pr);
      if (!D.fast && risks.length && !fastAllowed(pr, day)) {
        if (!await confirmBox(`روزه با ${risks.join(' و ')} خطر دارد. فقط اگر پزشکت اجازه داده روشنش کن.`, 'پزشکم اجازه داده', 'انصراف')) return;
        store.saveProfile({ ...store.profile(), fastOK: day });
      }
      // kept with the day's note under 'pick:<day>' (plan.js fastSaid)
      const cur = store.note(`pick:${day}`);
      store.saveNote({ key: `pick:${day}`, kind: 'pick', text: '', data: { ...(cur?.data || {}), fast: !D.fast } });
      toast(!D.fast ? (D.isToday ? 'امروز روزه‌ای' : 'روزه ثبت شد') : 'روزه برداشته شد');
    },
    okay: b => dismiss(b.k, b.m),
    // the answers change the targets: worked out again at once
    preg: b => { store.saveProfile({ ...store.profile(), pregnancy: b.v }); recalcTargets(); },
    glucose: b => store.saveProfile({ ...store.profile(), glucoseMeds: b.v === 'yes', glucoseMedsAsked: true }),
    kidney: b => {
      const pr = store.profile(), rest = (pr.conditions || []).filter(c => c !== 'kidney' && c !== 'stones');
      const conditions = [...rest, ...(b.v === 'both' ? ['kidney', 'stones'] : [b.v])];
      // the protein goes with the choice (unless they set it by hand): a limit only with reduced function
      const next = { ...pr, conditions, kidneyAsked: true };
      if (pr.targets && !pr.targets.manualProtein && Number(pr.heightCm) > 0) next.targets = { ...pr.targets, protein: proteinFor(next) };
      store.saveProfile(next);
    },
    dose: b => takeDose(b.k),
    dopen: () => { dopen = !dopen; redraw(); },
    weigh: () => openMeasure(),
    week7: () => openWeek(),
    past: () => { past = !past; redraw(); },
    meal: b => { if (D.itemsOf(b.m).length) openMeal(day, b.m); else logFood(day, b.m); },
    // the app guesses from the meals whether the day is fully logged (dashed) until they say
    full: b => { const v = b.v === 'true'; if (D.said !== v) store.saveNote({ key: LOGDAY_KEY(day), kind: 'logday', data: { full: v } }); },
    ask: () => asked?.open(),
  };
}

export const pages = { today: render };
