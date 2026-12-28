/*
  «وضعیت خانواده» in «من» ← «برای تو» (js/domain/family.js): a card for each member with the pulse of their last seven days, the way
  a heartbeat is drawn (the owner's choice of three, 2026-12-28; the dials before it were rejected). A card opens the member's
  last four weeks, a line a week.

  The others come from the server (family_status, days only), kept on this device so the page opens at once; this member's own
  row is always from the device itself.
*/
import * as store from '../data/store.js';
import { ownRow, view, word, order, sinceDay, WEEKS } from '../domain/family.js';
import { DAYS } from '../domain/weighOnly.js';
import { fa, esc } from '../lib/fa.js';
import { today, diffDays } from '../lib/dates.js';
import { sheet, frame } from './dom.js';
import { ic, head, rk, act, acts, btn, dots, empty, paint, tog } from './kit.js';

const FRESH_MS = 60000;
let rows = null, of = null; // the rows, and whose copy they are
let failed = false, reading = false, lastRead = 0;

const key = () => store.localKey('family-status');
function kept() {
  if (of !== key()) {
    of = key(); lastRead = 0; failed = false;
    try { rows = JSON.parse(localStorage.getItem(of) || 'null'); } catch { rows = null; }
  }
  return rows;
}
async function read(force = false) {
  kept();
  if (!store.canPush() || reading || (!force && Date.now() - lastRead < FRESH_MS)) return;
  reading = true;
  const whose = of, data = await store.familyStatus(sinceDay(today()), today());
  reading = false;
  if (whose !== key()) return; // another account signed in meanwhile
  lastRead = Date.now(); failed = !data;
  if (data) { rows = data; try { localStorage.setItem(whose, JSON.stringify(data)); } catch { /* private mode */ } }
  dispatchEvent(new Event('tanara:redraw'));
}

function members() {
  const t = today(), all = kept(), own = ownRow(store.get(), store.profile(), t), mine = all?.find(r => r.me);
  if (!all && store.canPush()) return null;
  return order([{ user_id: 'me', ...mine, ...own, name: 'تو' }, ...(all || []).filter(r => !r.me)]).map(r => view(r, t));
}
const activeNow = list => list.filter(m => m.gap === 0).length;

// the lights on the tile in «من»: one for each member, on for whoever is active today
export function familyLamps() {
  read();
  const list = members();
  return list && list.length > 1 ? `<span class="lamps" role="img" aria-label="امروز ${fa(activeNow(list))} از ${fa(list.length)} نفر فعال">${list.map(m => `<i class="${m.gap === 0 ? 'on' : ''}"></i>`).join('')}</span>` : '';
}

/* ---------------- a member's pulse ---------------- */

// A line of days, the oldest at the right: a beat for an active day, a taller one when there was activity, flat for a day with
// nothing. Today's is in the accent. The line always has room for seven days; days still to come are left empty.
const W = 300 / 7, MID = 32;
function pulse(days) {
  const t = today();
  return `<svg class="ecg" viewBox="0 0 300 58" preserveAspectRatio="none" aria-hidden="true">${days.map((d, i) => {
    const r = 300 - i * W, h = d.move ? 27 : 15, x = n => n.toFixed(1);
    return d.on ? `<path class="on${d.day === t ? ' last' : ''}" d="M${x(r)} ${MID}H${x(r - W / 2 + 11)}l-3.5 -5l-3.5 5l-4 ${-h}l-5 ${x(h * 1.55)}l-4 ${x(-h * .55)}H${x(r - W)}"/>`
      : `<path d="M${x(r - 3)} ${MID}H${x(r - W + 3)}"/>`;
  }).join('')}</svg>`;
}
const letters = days => { const t = today(), from = sinceDay(t); return `<div class="ecgdays" aria-hidden="true">${days.map(d => (d === t ? '<b>امروز</b>' : `<span>${DAYS[diffDays(d, from) % 7][1][0]}</span>`)).join('')}</div>`; };

function cardOf(m) {
  const w = word(m, fa), did = [m.today.food && 'غذا', m.today.move && 'تحرک'].filter(Boolean).join(' و ');
  return `<button class="plate fam" ${act('who', { id: m.user_id })} aria-label="${esc(m.name)}، ${w}${did ? `، امروز ${did}` : ''}، ${fa(m.week.filter(d => d.on).length)} روز از هفت روز">
    <span class="famtop"><b>${esc(m.name)}</b><span class="${m.gap === 0 ? 'now' : ''}">${w}</span></span>${pulse(m.week)}</button>`;
}

/* ---------------- the page ---------------- */

export function familyPage(root, arg, fresh) {
  if (fresh || !kept()) read();
  const list = members(), hidden = !!store.profile()?.statusHidden;
  paint(root, `${head('وضعیت خانواده', { end: rk(ic.gear, 'چه کسی من را ببیند؟', act('show')) })}${
    !list ? (failed ? empty(ic.fam, 'الان در دسترس نیست.', btn('دوباره', act('again'), 'full')) : dots)
      : `<div class="fams">${letters(list[0].week.map(d => d.day))}${list.map(cardOf).join('')}</div>${hidden ? '<p class="sub2 c">بقیه تو را نمی‌بینند.</p>' : ''}`}`);
  acts(root, {
    who: d => openMember(d.id),
    show: openShow,
    again: () => { failed = false; familyPage(root, arg, false); read(true); },
  });
}

// the last four weeks of one member: a line a week, Saturday to Friday, the newest at the bottom
function openMember(id) {
  const m = members()?.find(x => x.user_id === id);
  if (!m) return;
  const weeks = Array.from({ length: WEEKS }, (_, i) => m.cells.slice(i * 7, i * 7 + 7));
  const label = (w, i) => `${i === WEEKS - 1 ? 'این هفته' : `${fa(WEEKS - 1 - i)} هفته پیش`}: ${fa(w.filter(d => d.on).length)} روز فعال، ${fa(w.filter(d => d.move).length)} روز تحرک`;
  sheet.open(el => {
    el.innerHTML = frame(esc(m.name), `<section class="glass ecg4"><div class="ecgdays" aria-hidden="true">${DAYS.map(([, l]) => `<span>${l[0]}</span>`).join('')}</div>${weeks.map((w, i) => `<div role="img" aria-label="${label(w, i)}">${pulse(w)}</div>`).join('')}</section>
      <div class="facts"><div><small>روز فعال</small><b>${fa(m.count)}</b></div><div><small>روز تحرک</small><b>${fa(m.moves)}</b></div><div><small>پشت سر هم</small><b>${fa(m.run)}</b></div></div>`,
      '', { sub: `<small>${word(m, fa)}</small>` });
  });
}

function openShow() {
  sheet.open(el => {
    const draw = () => paint(el, frame('چه کسی من را ببیند؟', `<div class="list">${tog(!store.profile()?.statusHidden, 'خانواده وضعیت من را ببیند', act('hide'))}</div><p class="sub2">فقط روزهایی دیده می‌شود که چیزی ثبت کرده‌ای، این‌که غذا بوده یا تحرک، و این‌که در «مکث» هستی. چه خورده‌ای، کالری و وزن دیده نمی‌شود.</p>`));
    acts(el, { hide: () => {
      const { statusHidden, ...p } = store.profile();
      store.saveProfile(statusHidden ? p : { ...p, statusHidden: true });
      draw();
    } });
    draw();
  });
}
