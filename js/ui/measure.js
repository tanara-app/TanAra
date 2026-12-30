/*
  The check-in: weight and waist, in one sheet with one button. The app says when each is due (domain/stats.js → measureDue): a row on
  «امروز» on the day of the weigh-in, and the button on «بدن». Any earlier day can be opened in the same sheet.
*/
import * as store from '../data/store.js';
import { measureDue, sortedWeights, waistSeries } from '../domain/stats.js';
import { fa, esc, parseNum } from '../lib/fa.js';
import { weighOnlyChosen, weighDue, nextWeigh } from '../domain/weighOnly.js';
import { today, addDays, diffDays, relLabel } from '../lib/dates.js';
import { toast, confirmBox, sheet, frame, say } from './dom.js';
import { ic, act, acts, cta, chip, err, wrongFor, rk, paint, onLeave } from './kit.js';
import { cheer } from './mascot.js';

export const KG = [35, 350], CM = [40, 250];

// Opens the check-in on today's form, from anywhere.
export const goMeasure = () => openMeasure(today());

export function due(on = today()) {
  const s = store.get(), p = store.profile();
  const d = measureDue(s.weights, s.waists, p, on, p?.reminders?.weigh?.every);
  if (!weighOnlyChosen(p)) return d;
  // «فقط وزن»: the weekday they picked, not so many days after the last
  const weigh = weighDue(p, s.weights, on);
  return { ...d, weigh, weighIn: weigh ? 0 : diffDays(nextWeigh(p, s.weights, on), on) };
}

const inDays = n => (n === 1 ? 'فردا' : `${fa(n)} روز دیگر`);
// what is due, or when the next ones are
export function measureLine() {
  const d = due();
  if (d.weigh && d.waist) return 'وقت اندازه‌گیری است';
  if (d.weigh) return `وقت وزن‌کشی است · دور کمر: ${inDays(d.waistIn)}`;
  if (d.waist) return `وقت اندازه‌گیری دور کمر است · وزن‌کشی: ${inDays(d.weighIn)}`;
  return `وزن‌کشی بعدی: ${inDays(d.weighIn)} · دور کمر: ${inDays(d.waistIn)}`;
}

/*
  The number on a scale that stays still: the grip goes to the number wanted and the line bends over it. RK pixels are a kilo; `c` is the
  kilo in the middle. It grows toward «+», which is on the left. A screen reader has the field above it, so all this is hidden from it.
*/
const RULW = 339, RK = 84, SPAN = 1.7;
const bend = (x, h) => `M-400 58H${x - 40}C${x - 22} 58 ${x - 19} ${58 - h} ${x} ${58 - h}S${x + 22} 58 ${x + 40} 58H400`;
const marks = c => {
  const a = Math.ceil((c - 2.4) * 10), t = Array.from({ length: 49 }, (_, i) => a + i), x = n => ((c - n / 10) * RK).toFixed(1);
  return t.map(n => `<path class="rt" d="M${x(n)} ${n % 5 ? 28 : 24}V${n % 10 ? 34 : 38}"/>`).join('') + t.filter(n => n % 5 === 0).map(n => `<text x="${x(n)}" y="17">${fa(n / 10, 1)}</text>`).join('');
};
const ruler = (v, c) => {
  const x = (c - v) * RK;
  return `<div class="ruler" data-ruler aria-hidden="true"><svg viewBox="-${RULW / 2} 0 ${RULW} 78" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="rl" gradientUnits="userSpaceOnUse" x1="-90" x2="90" y1="0" y2="0" gradientTransform="translate(${x.toFixed(1)} 0)"><stop offset="0" stop-color="var(--glow1)" stop-opacity=".25"/><stop offset=".5" stop-color="var(--glow1)"/><stop offset="1" stop-color="var(--glow1)" stop-opacity=".25"/></linearGradient></defs><g class="rs">${marks(c)}</g><path class="rb" d="${bend(x, 15)}"/></svg><i style="--x:${x.toFixed(1)}px"></i></div>`;
};
// at = { v, c } is moved in place; onMove(v) at every new number, onEnd() when the grip has come to rest
function dragRuler(el, ev, at, onMove, onEnd) {
  if (el.onpointermove) return;
  const box = el.getBoundingClientRect(), mid = box.left + box.width / 2, edge = box.width / 2 - 20;
  const grip = el.querySelector('i'), line = el.querySelector('.rb'), glow = el.querySelector('#rl'), scale = el.querySelector('.rs');
  let x = (at.c - at.v) * RK, h = 15, held = true, moved = false, fx, drawn = at.c;
  const off = Math.abs(ev.clientX - mid - x) < 34 ? ev.clientX - mid - x : 0;
  el.setPointerCapture(ev.pointerId);
  el.classList.add('held');
  const draw = () => {
    grip.style.setProperty('--x', `${x.toFixed(1)}px`);
    line.setAttribute('d', bend(x, h));
    glow.setAttribute('gradientTransform', `translate(${x.toFixed(1)} 0)`);
    if (at.c !== drawn) { drawn = at.c; scale.innerHTML = marks(at.c); }
  };
  const put = () => {
    const n = Math.min(KG[1], Math.max(KG[0], Math.round((at.c - x / RK) * 10) / 10));
    if (n !== at.v || !at.set) { at.v = n; at.set = true; onMove(n); }
  };
  // the grip runs to the finger and the line swells while it is held; at an end the scale itself moves on
  const step = () => {
    const want = held ? fx - mid - off : (at.c - at.v) * RK, to = Math.max(-edge, Math.min(edge, want));
    x += (to - x) * 0.45;
    h += ((held ? 19 : 15) - h) * 0.25;
    if (held && moved && Math.abs(want) > edge) at.c = Math.min(KG[1], Math.max(KG[0], at.c - Math.sign(want) * Math.min(0.03, (Math.abs(want) - edge) / 900)));
    if (held && moved) put();
    draw();
    if (held || Math.abs(x - to) > 0.3 || h > 15.3) requestAnimationFrame(step); else { el.onpointermove = null; if (el.isConnected) onEnd(); }
  };
  el.onpointermove = e => { if (!moved && Math.abs(e.clientX - ev.clientX) < 4) return; moved = true; fx = e.clientX; };
  el.onpointerup = el.onpointercancel = e => {
    // a tap on the scale brings the grip there
    if (e.type === 'pointerup' && !moved) { moved = true; x = Math.max(-edge, Math.min(edge, e.clientX - mid - off)); put(); }
    held = false;
    el.classList.remove('held');
    el.onpointerup = el.onpointercancel = null;
  };
  fx = mid + x + off;
  requestAnimationFrame(step);
}

export const how = () => sheet.open(el => {
  el.innerHTML = frame('چطور اندازه بگیرم؟', '<p class="txt"><b>وزن:</b> صبح، ناشتا و بعد از دستشویی، تا عددها با هم قابل‌مقایسه باشند.</p><p class="txt"><b>دور کمر:</b> با متر نواری روی ناف و بدون تو دادن شکم. وقتی وزن چند هفته ثابت می‌ماند، دور کمر نشان می‌دهد بدنت هنوز دارد عوض می‌شود.</p>');
});

// Writes the two numbers of a day as they were typed; one that was emptied takes its value away. `close`: a sheet goes before the word.
export function keepMeasure(day, k, c, close = () => {}) {
  const s = store.get(), t = today(), exW = s.weights.find(w => w.day === day), exC = s.waists.find(w => w.day === day);
  const waistLeft = day === t && !c && !exC && due(t).waist, before = [exW, exC].map(x => x && { ...x });
  if (k) store.setWeight(day, parseNum(k)); else if (exW) store.deleteWeight(day);
  if (c) store.setWaist(day, parseNum(c)); else if (exC) store.deleteWaist(day);
  if (k || c) cheer('measure');
  close();
  toast(!k && !c ? 'ثبت این روز حذف شد' : waistLeft ? 'وزن ثبت شد؛ دور کمر هنوز مانده' : 'ثبت شد', () => {
    if (before[0]) store.setWeight(day, Number(before[0].kg)); else store.deleteWeight(day);
    if (before[1]) store.setWaist(day, Number(before[1].cm)); else store.deleteWaist(day);
  });
}

export function openMeasure(on = today()) {
  let day = on, kg = '', cm = '', at = null, exW = null, exC = null, last = null, lastCm = null, was = '';
  // the numbers of a day, as they stand; the scale starts at the last weigh-in
  const load = () => {
    const s = store.get(), p = store.profile(), ws = sortedWeights(s.weights);
    exW = s.weights.find(w => w.day === day) || null;
    exC = s.waists.find(w => w.day === day) || null;
    last = Number(ws.filter(w => w.day < day).at(-1)?.kg ?? ws.at(-1)?.kg ?? p?.targets?.baseWeight) || 70;
    lastCm = waistSeries(s.waists, p).at(-1)?.cm ?? null;
    kg = exW ? fa(exW.kg, 1) : '';
    cm = exC ? fa(exC.cm, 1) : '';
    was = `${kg}|${cm}`;
    const v = exW ? Number(exW.kg) : last;
    at = { v, c: v, set: !!exW };
  };
  const ok = (t, [a, b]) => { const n = parseNum(t); return n >= a && n <= b; };
  const bad = (t, r) => t.trim() && !ok(t, r);
  // half a number («8» of «85») is not wrong yet: it is said once the field is left, or when it is long enough
  const wrong = (t, r, name) => (bad(t, r) && (t.trim().length > 1 || document.activeElement?.dataset.in !== name));
  const ready = () => `${kg}|${cm}` !== was && !bad(kg, KG) && !bad(cm, CM);
  sheet.open((el, ctx) => {
    const draw = () => {
      const t = today(), isToday = day === t, d = isToday ? due(t) : null, same = !exW && at.set && kg === fa(last, 1);
      const e1 = wrong(kg, KG, 'kg') ? 'وزن را به کیلوگرم درست وارد کن' : '', e2 = wrong(cm, CM, 'cm') ? 'دور کمر را به سانتی‌متر درست وارد کن' : '';
      paint(el, frame('وزن و کمر', `<div class="weigh stack"><div class="row"><h3 class="grow">وزن، کیلو</h3>${exW ? '' : chip(same, `${same ? ic.check : ''}همان ${fa(last, 1)}`, act('same'))}</div>
          <div class="${e1 ? 'bad' : ''}"><div class="set"><button class="key step" ${act('by', { by: -0.1 })} aria-label="۱۰۰ گرم کمتر">${ic.minus}</button><input inputmode="decimal" enterkeyhint="done" data-in="kg" autocomplete="off" aria-label="وزن، کیلو"${wrongFor(e1, 'kg')} placeholder="${fa(last, 1)}" value="${esc(kg)}"><button class="key step" ${act('by', { by: 0.1 })} aria-label="۱۰۰ گرم بیشتر">${ic.plus}</button></div>${err(e1, 'kg')}</div>${ruler(at.v, at.c)}</div>
        <label class="weigh stack ${e2 ? 'bad' : ''}"><h3>کمر، سانتی‌متر${d?.waist ? '' : ' · اختیاری'}</h3><div class="set one"><input inputmode="decimal" enterkeyhint="done" data-in="cm" autocomplete="off"${wrongFor(e2, 'cm')} placeholder="${lastCm ? fa(lastCm, 1) : ''}" value="${esc(cm)}"></div>${err(e2, 'cm')}</label>
        ${isToday && !(exW && exC) ? `<p class="sub2 c">${measureLine()}</p>` : ''}`,
      cta(exW || exC ? 'ذخیره' : 'ثبت', act('save'), !ready()),
      { sub: `<div class="dayp"><button class="mini" ${act('day', { by: -1 })} aria-label="روز قبل">${ic.r}</button><b>${relLabel(day)}</b><button class="mini" ${act('day', { by: 1 })} aria-label="روز بعد" ${isToday ? 'disabled' : ''}>${ic.l}</button></div>`,
        end: exW || exC ? rk(ic.trash, 'حذف ثبت این روز', act('del')) : rk(ic.help, 'چطور اندازه بگیرم؟', act('how')) }));
      const r = el.querySelector('[data-ruler]');
      r.onpointerdown = e => dragRuler(r, e, at, v => {
        kg = fa(v, 1);
        ctx.dirty = true;
        el.querySelector('[data-in=kg]').value = kg;
        el.querySelector('[data-act=save]').disabled = !ready();
      }, draw);
    };
    // typed or stepped: the grip follows, and the scale only when the number is off it
    const follow = () => {
      if (!ok(kg, KG)) return;
      at.v = parseNum(kg);
      at.set = true;
      if (Math.abs(at.v - at.c) > SPAN) at.c = at.v - Math.sign(at.v - at.c) * SPAN;
    };
    const save = () => {
      if (!ready()) return;
      keepMeasure(day, kg.trim(), cm.trim(), () => sheet.close());
    };
    acts(el, {
      by: d => {
        const n = (ok(kg, KG) ? parseNum(kg) : last) + Number(d.by);
        kg = fa(Math.min(KG[1], Math.max(KG[0], Math.round(n * 10) / 10)), 1);
        follow();
        draw();
        say(`${kg} کیلو`);
      },
      same: () => { kg = kg === fa(last, 1) ? '' : fa(last, 1); if (kg) follow(); else at.set = false; draw(); },
      day: d => { day = addDays(day, Number(d.by)); load(); draw(); },
      how,
      del: async () => {
        if (!await confirmBox(`وزن و دور کمرِ ${relLabel(day)} حذف شود؟`, 'حذف')) return;
        if (exW) store.deleteWeight(day);
        if (exC) store.deleteWaist(day);
        sheet.close();
        toast('ثبت این روز حذف شد');
      },
      save,
    }, { kg: v => { kg = v; follow(); draw(); }, cm: v => { cm = v; draw(); } });
    // the number that stands there is chosen when the field is entered, so what is typed takes its place
    el.addEventListener('focusin', e => { if (e.target.matches('[data-in]') && !e.target.entered) { e.target.entered = true; e.target.select(); } });
    onLeave(el, () => { if (bad(kg, KG) || bad(cm, CM)) draw(); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-in]')) { e.preventDefault(); save(); } });
    load();
    draw();
  }, { form: true });
}
