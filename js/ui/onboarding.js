/*
  The first questions: five short steps and the targets worked out from them. The questions speak with «تو»; the medical notes keep
  their own words, as they were reviewed.
*/
import * as store from '../data/store.js';
import { ACTIVITY, CONDITIONS, computeTargets, hasMedicalFlag } from '../domain/targets.js';
import { fa, kcal50, parseNum } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { toast } from './dom.js';
import { act, acts, btn, check, cta, err, fld, full, ic, kv, paint, radio, safe, seg, toTop } from './kit.js';

const SEX = [['male', 'مرد'], ['female', 'زن']];
// Asked of women (it needs an answer): in pregnancy and while breastfeeding the targets change (targets.js).
const PREGNANCY = [['no', 'هیچ‌کدام'], ['pregnant', 'باردارم'], ['breastfeeding', 'شیر می‌دهم']];
const ED = [['no', 'نه'], ['yes', 'بله'], ['unsure', 'مطمئن نیستم']];
// Potassium and phosphorus limits are asked only with reduced kidney function (the clinical review, 2026-11-20).
const FOR_KIDNEY = ['potassium', 'phosphorus'];

const within = (v, a, b) => v >= a && v <= b;
const group = (label, inner, bad = '') => `<div class="f${bad ? ' bad' : ''}"><span>${label}</span>${inner}${err(bad)}</div>`;

/*
  Each step: its question, what it shows, and what is still wrong: [the field, the words] or null. d: the answers; is(field): what is
  wrong with that field now, said right under it; text(field): what is typed in it.
*/
const STEPS = [
  {
    title: 'سلام! چند سؤال کوتاه', sub: 'برای اینکه هدف‌ها را درست حساب کنیم.',
    html: (d, is, text) => `${fld('سن', 'age', text('age'), { ph: 'مثلاً ۳۵', mode: 'numeric', bad: is('age') })}${group('جنس', seg('sex', SEX, d.sex, 'جنس'), is('sex'))}`,
    check: d => (!within(d.age, 16, 100) ? ['age', 'سن را بین ۱۶ تا ۱۰۰ وارد کن.'] : !d.sex ? ['sex', 'جنس را انتخاب کن.'] : null),
  },
  {
    title: 'قد و وزن', sub: 'عددها را تقریبی هم وارد کنی اشکالی ندارد.',
    html: (d, is, text) => fld('قد (سانتی‌متر)', 'heightCm', text('heightCm'), { ph: 'مثلاً ۱۷۵', mode: 'decimal', bad: is('heightCm') })
      + fld('وزن فعلی (کیلوگرم)', 'weightKg', text('weightKg'), { ph: 'مثلاً ۱۱۰', mode: 'decimal', bad: is('weightKg') })
      + fld('دور کمر (سانتی‌متر)', 'waistCm', text('waistCm'), { ph: 'اندازه در سطح ناف', mode: 'decimal', opt: 'اختیاری', bad: is('waistCm') }),
    check: d => (!within(d.heightCm, 120, 230) ? ['heightCm', 'قد را به سانتی‌متر وارد کن (مثلاً ۱۷۵).']
      : !within(d.weightKg, 35, 350) ? ['weightKg', 'وزن را به کیلوگرم وارد کن.']
        : d.waistCm && !within(d.waistCm, 40, 250) ? ['waistCm', 'دور کمر را به سانتی‌متر وارد کن یا خالی بگذار.'] : null),
  },
  {
    title: 'روزهایت چقدر پرتحرک است؟',
    html: (d, is) => `<div class="list" role="radiogroup" aria-label="فعالیت">${Object.entries(ACTIVITY).map(([k, a]) => radio(d.activity === k, a.label, act('activity', { v: k }), { s: a.hint })).join('')}</div>${err(is('activity'))}`,
    check: d => (!d.activity ? ['activity', 'سطح فعالیت را انتخاب کن.'] : null),
  },
  {
    title: 'سلامت', sub: 'این‌ها فقط برای این است که اگر لازم بود، پیشنهاد مشورت با پزشک بدهیم.',
    html: (d, is, text) => {
      const box = k => check(d.conditions.includes(k), CONDITIONS[k], act('cond', { v: k }));
      return `${d.sex === 'female' ? group('بارداری و شیردهی', seg('pregnancy', PREGNANCY, d.pregnancy, 'بارداری و شیردهی'), is('pregnancy')) : ''}
        <p class="txt">اگر هر کدام را داری تیک بزن.</p>
        <div class="list">${Object.keys(CONDITIONS).filter(k => !FOR_KIDNEY.includes(k)).map(k => box(k) + (k === 'kidney' && d.conditions.includes(k) ? `<div class="sublist">${FOR_KIDNEY.map(box).join('')}</div>` : '')).join('')}</div>
        <div class="list">${check(d.glucoseMeds, 'انسولین یا قرص پایین‌آورنده‌ی قند (مثل گلی‌بنکلامید یا گلیکلازید)', act('gluco'))}</div>
        ${fld('داروهایی که مصرف می‌کنی', 'medications', text('medications'), { ph: 'مثلاً متفورمین، لوزارتان…', opt: 'اختیاری', area: true })}`;
    },
    check: d => (d.sex === 'female' && !d.pregnancy ? ['pregnancy', 'بارداری و شیردهی را انتخاب کن.'] : null),
  },
  {
    title: 'یک سؤال دیگر', sub: 'سابقه‌ی اختلال خوردن (مثل پرخوری عصبی، بی‌اشتهایی یا بولیمیا) داری؟',
    html: (d, is) => `<div class="list" role="radiogroup" aria-label="سابقه‌ی اختلال خوردن">${ED.map(([k, l]) => radio(d.edHistory === k, l, act('edHistory', { v: k }))).join('')}</div>${err(is('edHistory'))}`,
    check: d => (!d.edHistory ? ['edHistory', 'یکی را انتخاب کن.'] : null),
  },
];

const DOCTOR = safe('قبل از شروع، با پزشک‌تان مشورت کنید', 'چون به یکی از سؤال‌های سلامت جواب «بله» داده‌اید، بهتر است پزشک‌تان در جریان کم‌کردن کالری باشد؛ مخصوصاً اگر دارو مصرف می‌کنید. می‌توانید همین حالا هم از اپ استفاده کنید.');

// The targets: the number, what holds it where it is, and how it was worked out behind a tap.
function result(d, t, open) {
  const notes = [
    t.teen && `چون هنوز زیر ۱۸ سال هستی، مصرف بدن با فرمول مخصوص نوجوان‌ها حساب شده که انرژی لازم برای رشد را هم در نظر می‌گیرد، و حداقل ایمن کالری هم برای تو بالاتر است (${fa(t.floor)}).`,
    t.nursing && `در شیردهی کسری کمتر است و هدف از ${fa(1800)} پایین‌تر نمی‌رود.`,
    t.hitFloor && `عدد محاسبه‌شده از حداقل ایمن (${fa(t.floor)}) کمتر بود، برای همین روی حداقل ایمن گذاشته شد.`,
  ].filter(Boolean);
  const how = `${t.teen ? '' : kv('سوخت‌وساز پایه', `<b>${kcal50(t.bmr)}</b>`)}${kv('مصرف روزانه با فعالیت', `<b>${kcal50(t.tdee)}</b>`)}${kv('کسری روزانه', `<b>${fa(t.deficit ?? 500)}</b>`)}${kv('وزن مرجع برای پروتئین', `<b>${fa(t.refWeight, 1)}</b> کیلو`)}`;
  return `<h1>هدف‌های تو</h1>${t.hold === 'underweight' ? safe('', 'وزن‌تان برای قدتان کمتر از حد سالم است، برای همین کالری کم نمی‌شود. لطفاً با پزشک مشورت کنید.') : ''}${
    t.hold === 'pregnant' ? safe('', 'در بارداری کالری کم نمی‌شود؛ هدف همان مصرف بدن است. افزایش وزن بارداری را با پزشک یا ماما دنبال کنید.') : ''}${hasMedicalFlag(d) ? DOCTOR : ''}
    <div class="dial mid2 solo"><div class="knob"><b>${kcal50(t.kcal)}</b><span>کالری در روز</span></div></div>
    <div class="facts"><div><small>${t.proteinMax ? 'حداکثر پروتئین، برای کلیه' : 'پروتئین روزانه'}</small><b>${fa(t.protein)}</b><small>گرم</small></div></div>
    ${notes.map(n => `<p class="txt">${n}</p>`).join('')}
    <div class="list"><div><button class="lrow" ${act('how')} aria-expanded="${open}"><span class="grow">چطور حساب شد؟</span><span class="go cv">${ic.d}</span></button>${open ? `<div class="sublist stack how">${how}</div>` : ''}</div></div>
    <p class="sub2">همه‌ی این عددها تخمینی‌اند و کالری‌ها به نزدیک‌ترین ۵۰ گرد شده‌اند.</p>`;
}

export function renderOnboarding(root, onDone) {
  const d = { conditions: [], medications: '', glucoseMeds: false };
  const typed = {}; // the fields as they were typed, also what is not a number
  let step = 0, bad = null, open = false;

  function draw(stay = true) {
    const y = stay ? root.querySelector('.fullp')?.scrollTop || 0 : 0, s = STEPS[step], last = !s;
    const is = k => (bad?.[0] === k ? bad[1] : ''), text = k => typed[k] || '';
    const back = step ? btn('قبلی', act('back')) : '';
    paint(root, full(last ? `${result(d, computeTargets(d), open)}<div class="end-row">${back}${cta('شروع کنیم', act('start'))}</div>`
      : `<div class="steps5" role="img" aria-label="قدم ${fa(step + 1)} از ${fa(STEPS.length)}">${STEPS.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
        <div class="ask-h"><h1>${s.title}</h1>${s.sub ? `<p class="mutd">${s.sub}</p>` : ''}</div>
        <form id="onb" class="stack" novalidate>${s.html(d, is, text)}</form>
        <div class="end-row">${back}${cta(step === STEPS.length - 1 ? 'دیدن هدف‌ها' : 'بعدی', 'type="submit" form="onb"')}</div>`, 'start onb'));
    const page = root.querySelector('.fullp');
    page.scrollTop = y;
    root.querySelector('form')?.addEventListener('submit', e => { e.preventDefault(); next(); });
  }
  const move = to => { step = to; bad = null; root.innerHTML = ''; draw(false); toTop(root); };
  function next() {
    for (const k of ['age', 'heightCm', 'weightKg', 'waistCm']) { const n = parseNum(typed[k]); d[k] = Number.isNaN(n) ? null : n; }
    d.medications = (typed.medications || '').trim();
    bad = STEPS[step].check(d);
    if (!bad) { move(step + 1); return; }
    draw();
    const el = root.querySelector('.err');
    el?.scrollIntoView({ block: 'center' });
    el?.closest('.f')?.querySelector('input')?.focus({ preventScroll: true });
  }
  function start() {
    const t = computeTargets(d), day = today();
    store.saveProfile({
      sex: d.sex, age: d.age, heightCm: d.heightCm, waistCm: d.waistCm || null,
      activity: d.activity, conditions: d.conditions, medications: d.medications, edHistory: d.edHistory,
      glucoseMeds: !!d.glucoseMeds, glucoseMedsAsked: true, pregnancy: d.sex === 'female' ? d.pregnancy || 'no' : null,
      startDate: day, onboarded: true, kidneyAsked: true,
      targets: { kcal: t.kcal, protein: t.protein, baseWeight: d.weightKg, computedAt: day, tdee: t.tdee, source: 'formula' },
    });
    store.setWeight(day, d.weightKg);
    // foods shared with everyone may already be here; the starter foods still belong in the bank
    store.restoreDefaultFoods();
    toast('آماده‌ست!');
    root.onclick = root.oninput = null;
    onDone();
  }

  const pick = k => b => { d[k] = b.v; if (bad?.[0] === k) bad = null; draw(); };
  const type = k => v => { typed[k] = v; };
  acts(root, {
    sex: b => { if (b.v !== 'female') delete d.pregnancy; pick('sex')(b); }, activity: pick('activity'), pregnancy: pick('pregnancy'), edHistory: pick('edHistory'),
    cond: ({ v }) => {
      const on = d.conditions.includes(v);
      // the limits of potassium and phosphorus go with the kidneys
      d.conditions = on ? d.conditions.filter(k => k !== v && !(v === 'kidney' && FOR_KIDNEY.includes(k))) : [...d.conditions, v];
      draw();
    },
    gluco: () => { d.glucoseMeds = !d.glucoseMeds; draw(); },
    how: () => { open = !open; draw(); },
    back: () => move(step - 1),
    start,
  }, { age: type('age'), heightCm: type('heightCm'), weightKg: type('weightKg'), waistCm: type('waistCm'), medications: type('medications') });
  draw(false);
}
