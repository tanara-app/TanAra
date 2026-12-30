/*
  «تحرک» on «بدن»: this week's minutes against the goal of the phase, and the minutes of a day to set. Moving more matters most once the
  weight is off (see ACTIVITY_GOAL in stats.js).
*/
import * as store from '../data/store.js';
import { activityWeek, ACTIVITY_GOAL } from '../domain/stats.js';
import { phaseOn } from '../domain/targets.js';
import { fa, parseNum, esc } from '../lib/fa.js';
import { today, addDays, weekStart, relLabel } from '../lib/dates.js';
import { sheet, toast, frame } from './dom.js';
import { ic, act, acts, paint, onLeave, cta, chip, kv, fat, pct, rk, safe, err, wrongFor } from './kit.js';
import { cheer } from './mascot.js';

const QUICK = [15, 30, 45, 60, 90], MAX = 1440;

/*
  What some conditions need before or during exercise (ACSM pre-participation screening, the
  MS Society on heat, gout flares).
*/
const MOVE_TIPS = {
  heart: 'با بیماری قلبی یا گرفتگی عروق، پیاده‌روی آرام را می‌توانی شروع کنی؛ برای ورزش تندتر از آن اول با پزشکت هماهنگ کن. اگر درد یا فشار قفسه‌ی سینه، تنگی نفس غیرعادی یا سرگیجه داشتی، همان لحظه دست نگه دار و به پزشک خبر بده.',
  ms: 'با ام‌اس، ورزش منظم به خستگی و قدرت کمک می‌کند. گرما علائم را موقتاً بدتر می‌کند: در هوای خنک یا ساعت خنک روز ورزش کن، آب همراهت باشد و هر وقت خسته شدی استراحت کن.',
  gout: 'در روزهای حمله‌ی نقرس به مفصل دردناک استراحت بده و بعد کم‌کم برگرد؛ موقع ورزش آب کافی بنوش.',
};
const moveTips = () => (store.profile()?.conditions || []).map(c => MOVE_TIPS[c]).filter(Boolean).map(x => safe('', x)).join('');
export const goalOn = day => ACTIVITY_GOAL[phaseOn(store.profile(), day)] || 150;

// tips: with what their conditions need, where the sheet that says it is not opened (deskBody.js)
export const openWhy = (day, tips = false) => sheet.open(el => {
  const g = goalOn(day);
  el.innerHTML = frame('چقدر تحرک خوب است؟', `<p class="txt">${phaseOn(store.profile(), day) === 'maintain'
    ? `در نگهداری هدف حدود ${fa(g)} دقیقه در هفته است: کسانی که وزن کم‌شده را سال‌ها نگه می‌دارند معمولاً زیاد تحرک دارند. لازم نیست یک‌جا باشد؛ چند تکه‌ی ده‌دقیقه‌ای هم حساب است.`
    : `دست‌کم ${fa(g)} دقیقه در هفته، توصیه‌ی سازمان جهانی بهداشت است. بیشتر از کالری‌سوزی، برای سلامت و نگه داشتن عضله و بعداً نگه داشتن وزن مهم است.`}</p>${tips ? moveTips() : ''}`);
});

export const minutesOf = day => Number(store.get().activity.find(a => a.day === day)?.minutes) || 0;
export function keepActivity(day, text, close = () => {}) {
  const n = text.trim() ? parseNum(text) : 0, was = minutesOf(day);
  if (!(n >= 0 && n <= MAX && Number.isInteger(n))) return false;
  store.setActivity(day, n);
  close();
  toast(n ? 'ثبت شد' : 'حذف شد', () => store.setActivity(day, was));
  if (n) cheer('activity');
  return true;
}

export function openActivity(on = today()) {
  let day = on, text = '';
  const had = () => minutesOf(day);
  const load = () => { text = had() ? fa(had()) : ''; };
  sheet.open(el => {
    const draw = () => {
      const t = today(), g = goalOn(day), n = parseNum(text), was = had(), ok = n >= 1 && n <= MAX && Number.isInteger(n);
      // empty where there was a number: that day's minutes go
      const wrong = text.trim() && !ok && (text.trim().length > 2 || document.activeElement?.dataset.in !== 'min'), ready = (ok && n !== was) || (!text.trim() && was > 0);
      const week = activityWeek(store.get().activity, weekStart(day)), now = week - was + (ok ? n : text.trim() ? was : 0);
      paint(el, frame('تحرک', `<div class="share">${kv(weekStart(day) === weekStart(t) ? 'این هفته' : 'آن هفته', `<b>${fa(now)}</b> از ${fa(g)} دقیقه`)}${fat(pct(now, g))}</div>
        ${moveTips()}
        <div class="stack ${wrong ? 'bad' : ''}" style="gap:8px"><input class="in big-in" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-in="min" aria-label="دقیقه‌ی تحرک"${wrongFor(wrong, 'min')} placeholder="دقیقه" value="${esc(text)}">${err(wrong ? 'تعداد دقیقه را درست وارد کن' : '', 'min')}</div>
        <div class="chips eq">${QUICK.map(q => chip(n === q, fa(q), `${act('q', { v: q })} aria-label="${fa(q)} دقیقه"`)).join('')}</div>`,
      cta(was ? 'ذخیره' : 'ثبت', act('save'), !ready),
      { sub: `<div class="dayp"><button class="mini" ${act('day', { by: -1 })} aria-label="روز قبل">${ic.r}</button><b>${relLabel(day)}</b><button class="mini" ${act('day', { by: 1 })} aria-label="روز بعد" ${day === t ? 'disabled' : ''}>${ic.l}</button></div>`, end: rk(ic.help, 'چقدر تحرک خوب است؟', act('why')) }));
    };
    const save = () => {
      keepActivity(day, text, () => sheet.close());
    };
    acts(el, {
      day: d => { day = addDays(day, Number(d.by)); if (day > today()) day = today(); load(); draw(); },
      q: d => { text = fa(Number(d.v)); draw(); },
      why: () => openWhy(day), save,
    }, { min: v => { text = v; draw(); } });
    onLeave(el, draw);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.in) { e.preventDefault(); if (!el.querySelector('[data-act=save]').disabled) save(); } });
    load();
    draw();
  }, { form: true });
}
