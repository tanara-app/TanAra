/*
  «وضعیت خانواده» in «من» ← «برای تو» (js/domain/family.js): a dial for each member. Its groove has seven lights, one for each of
  the last seven days, the way «۷ روز اخیر» runs on «امروز»; only today's is in the accent. In the opening of the groove two small
  wells: food and activity, lit once there is some today. Four members sit around a hub that says how many are active today.
  A dial opens the member's last four weeks.

  The others come from the server (family_status, days only), kept on this device so the page opens at once; this member's own
  row is always from the device itself.
*/
import * as store from '../data/store.js';
import { ownRow, view, word, order, sinceDay } from '../domain/family.js';
import { DAYS } from '../domain/weighOnly.js';
import { fa, esc } from '../lib/fa.js';
import { today, faFull } from '../lib/dates.js';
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

/* ---------------- a member's dial ---------------- */

// Seven lights on a groove open at the bottom, the oldest at the right, today at the left end
const OPEN = 96, GAP = 13, R = 68, LONG = (360 - OPEN - GAP * 6) / 7;
const pt = a => { const r = a * Math.PI / 180; return `${(80 + R * Math.sin(r)).toFixed(2)} ${(80 - R * Math.cos(r)).toFixed(2)}`; };
const light = i => { const a = 180 - OPEN / 2 - i * (LONG + GAP); return `M${pt(a)}A${R} ${R} 0 0 0 ${pt(a - LONG)}`; };

function dialOf(m) {
  const w = word(m, fa), did = [m.today.food && 'غذا', m.today.move && 'تحرک'].filter(Boolean).join(' و ');
  return `<button class="fam${m.gap === 0 ? ' now' : ''}" ${act('who', { id: m.user_id })} aria-label="${esc(m.name)}، ${w}${did ? `، امروز ${did}` : ''}، ${fa(m.week.filter(d => d.on).length)} روز از هفت روز">
    <span class="dial"><svg viewBox="0 0 160 160" aria-hidden="true">${m.week.map((d, i) => `<path class="${d.on ? (i === 6 ? 'on last' : 'on') : ''}" d="${light(i)}"/>`).join('')}</svg><span class="knob"><b class="${m.name.length > 7 ? 'long' : ''}">${esc(m.name)}</b><span>${w}</span></span></span>
    <span class="did" aria-hidden="true"><i class="${m.today.food ? 'on' : ''}">${ic.bowl}</i><i class="${m.today.move ? 'on' : ''}">${ic.run}</i></span></button>`;
}

/* ---------------- the page ---------------- */

export function familyPage(root, arg, fresh) {
  if (fresh || !kept()) read();
  const list = members(), hidden = !!store.profile()?.statusHidden, n = list && activeNow(list), hub = list?.length === 4;
  paint(root, `${head('وضعیت خانواده', { sub: list && !hub && list.length > 1 ? `امروز ${fa(n)} از ${fa(list.length)} نفر فعال` : '', end: rk(ic.gear, 'چه کسی من را ببیند؟', act('show')) })}${
    !list ? (failed ? empty(ic.fam, 'الان در دسترس نیست.', btn('دوباره', act('again'), 'full')) : dots)
      : `<div class="fams${hub ? ' four' : ''}">${list.map(dialOf).join('')}${hub ? `<div class="hub"><b>${fa(n)}<small> از ${fa(4)}</small></b><span>امروز</span></div>` : ''}</div>${hidden ? '<p class="sub2 c">بقیه تو را نمی‌بینند.</p>' : ''}`}`);
  acts(root, {
    who: d => openMember(d.id),
    show: openShow,
    again: () => { failed = false; familyPage(root, arg, false); read(true); },
  });
}

// the last four weeks of one member, a light a day; the mark of activity is on the days that had it
function openMember(id) {
  const m = members()?.find(x => x.user_id === id);
  if (!m) return;
  const t = today(), blank = (7 - m.cells.length % 7) % 7;
  const cell = c => `<i class="${c.on ? 'on' : ''}${c.day === t ? ' now' : ''}" role="img" aria-label="${faFull(c.day)}، ${c.on ? 'فعال' : 'بی‌ثبت'}${c.move ? '، تحرک' : ''}">${c.move ? ic.run : ''}</i>`;
  sheet.open(el => {
    el.innerHTML = frame(esc(m.name), `<section class="glass"><div class="fcal">${DAYS.map(([, l]) => `<span aria-hidden="true">${l[0]}</span>`).join('')}${m.cells.map(cell).join('')}${'<i class="fut" aria-hidden="true"></i>'.repeat(blank)}</div></section>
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
