/*
  «سرزمین خانواده» in «من» ← «برای تو»: one floating land with four fenced plots (Persian garden, farm, northern forest,
  lakeside); each member picks a free plot once and grows it. Every PIECE_POINTS of their weekly habit scores, added up over all
  weeks (js/domain/family.js), opens the next of its 20 pieces; a plot never shrinks. The art is in
  img/land/ and where each piece stands in landArt.js.

  Tapping a plot zooms in on it, with whose it is, this week's score and its pieces. New pieces in this member's plot are a mark
  on its row in «من» (landNews), and pop in the next time the land is seen.

  This device sends its own weekly rows (this week and last, which late logging can still change) a
  few seconds after anything changes, and only when they changed. «من را نشان نده» takes them back
  from the server and stops sending.
*/
import * as store from '../data/store.js';
import { weekRow, board, totals, pieces, LOG_GOAL, PIECE_POINTS, PIECES, PLOTS } from '../domain/family.js';
import { LAND_W, LAND_H, SCALE, WIDTH, SPOT, PLOT_BOX, TAG, PLOT_NAME, pieceOrder } from './landArt.js';
import { fa, esc } from '../lib/fa.js';
import { today, addDays, weekStart } from '../lib/dates.js';
import { toast, sheet, frame, confirmBox } from './dom.js';
import { ic, head, rk, act, acts, btn, kv, fat, empty, dots, err } from './kit.js';

const SINCE = '2026-01-01'; // every week of the family land
let rows = null;       // everyone's weekly rows, or null until read
let plots = null;      // [{ user_id, name, me, plot }], or null until read
let failed = false;    // the last read didn't work (offline, or the server can't answer)
let reading = null;
let lastRead = 0;
let sendTimer = 0;
let zoom = null;       // the plot zoomed in on, or null for the whole land

const weeks = (t = today()) => { const ws = weekStart(t); return { ws, prev: addDays(ws, -7) }; };
const hidden = () => !!store.profile()?.familyHidden;
const mem = {
  get(k) { try { return localStorage.getItem(store.localKey(`family:${k}`)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(store.localKey(`family:${k}`), v); } catch { /* private mode */ } },
};

function myRows(t = today()) {
  const s = store.get();
  const p = store.profile();
  const { ws, prev } = weeks(t);
  const data = { entries: s.entries, activity: s.activity, notes: s.ai_notes, profile: p };
  return [weekRow(data, prev), weekRow(data, ws, t)];
}

/* ---------------- sending this member's rows ---------------- */

async function send() {
  if (!store.canPush() || !store.profile()?.onboarded) return;
  if (hidden()) {
    if (mem.get('sent') === 'left') return;
    const r = await store.familyLeave();
    if (!r.error) { mem.set('sent', 'left'); read(true); }
    return;
  }
  const mine = myRows();
  const key = JSON.stringify(mine);
  if (mem.get('sent') === key) return;
  const r = await store.familySave(mine);
  if (r.error) return;
  mem.set('sent', key);
  read(true);
}
const sendSoon = () => { clearTimeout(sendTimer); sendTimer = setTimeout(send, 4000); };

/* ---------------- reading everyone's rows and plots ---------------- */

function read(force = false) {
  if (!store.canPush()) return Promise.resolve();
  if (reading) return reading;
  if (!force && Date.now() - lastRead < 60000) return Promise.resolve();
  reading = Promise.all([store.familyBoard(SINCE), store.familyPlots()]).then(([data, ps]) => {
    lastRead = Date.now();
    failed = !data || !ps;
    if (data) rows = data;
    if (ps) plots = ps;
    reading = null;
    dispatchEvent(new Event('tanara:redraw')); // the page, and the mark on its row in «من»
  });
  return reading;
}

// Called once the app has a signed-in member: read now, send after every change, read again on return.
export function startFamily() {
  if (!store.canPush()) return;
  store.subscribe(sendSoon);
  sendSoon();
  read(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') read(); });
}

/* ---------------- who has which plot, and how far it has grown ---------------- */

function members() {
  const local = !store.canPush();
  const rs = local ? myRows().map(r => ({ ...r, user_id: 'me' })) : rows;
  const ps = local ? (store.profile()?.familyPlot ? [{ user_id: 'me', name: 'تو', me: true, plot: store.profile().familyPlot }] : []) : plots;
  if (!rs || !ps) return null;
  const tot = totals(rs);
  const week = Object.fromEntries(board(rs, weeks().ws).map(r => [r.user_id, r.score]));
  return ps.map(m => ({ ...m, total: tot[m.user_id] || 0, ...pieces(tot[m.user_id]), week: week[m.user_id] ?? 0 }));
}

// new pieces in my plot, not seen yet
export function landNews() {
  const mine = members()?.find(m => m.me);
  return !!mine && mine.open > Number(mem.get(`seen:${mine.plot}`) ?? mine.open);
}

/* ---------------- the page ---------------- */

const at = (v, total) => `${(v / total * 100).toFixed(2)}%`;

function piecesHtml(list) {
  let html = '';
  for (const m of list) {
    const seen = Number(mem.get(`seen:${m.plot}`) ?? m.open);
    Object.entries(SPOT).filter(([k]) => k.startsWith(m.plot + '-') && pieceOrder(k) < m.open)
      .forEach(([k, [x, y, s = 1]]) => {
        const w = WIDTH[k] * SCALE[m.plot] * s, spot = `left:${at(x, LAND_W)};top:${at(y, LAND_H)};`;
        html += `<i class="under-piece" style="${spot}width:${at(w * .85, LAND_W)};height:${at(w * .24, LAND_H)}"></i>`
          + `<img class="piece${pieceOrder(k) >= seen ? ' new' : ''}" src="img/land/obj/${k}.webp" alt="" loading="lazy" style="${spot}width:${at(w, LAND_W)};z-index:${y}">`;
      });
  }
  return html;
}
// a plot to press: whose it is and this week, or its name while nobody has it (and «انتخاب کن» to one who has none)
function plotHtml(plot, m, free) {
  const [x0, y0, x1, y1] = PLOT_BOX[plot], name = PLOT_NAME[plot];
  const box = `style="left:${at(x0, LAND_W)};top:${at(y0 + 40, LAND_H)};width:${at(x1 - x0, LAND_W)};height:${at(y1 - y0 - 40, LAND_H)}"`;
  if (!m && !free) return `<div class="plot" ${box}><span>${name}</span></div>`;
  const who = m && (m.me ? 'تو' : esc(m.name));
  return `<button class="plot${m?.me ? ' me' : ''}" ${box} ${act(m ? 'zoom' : 'take', { v: plot })} aria-label="${m ? `${name}، ${who}، این هفته ${fa(m.week)} درصد` : `انتخاب ${name}`}"><span>${m ? `${who} · ${fa(m.week)}٪` : 'انتخاب کن'}</span></button>`;
}
function view(plot) {
  if (!plot) return 'none';
  const [x0, y0, x1, y1] = PLOT_BOX[plot], s = Math.min(LAND_W / (x1 - x0), LAND_H / (y1 - y0));
  return `scale(${s.toFixed(3)}) translate(${at(LAND_W / (2 * s) - (x0 + x1) / 2, LAND_W)}, ${at(LAND_H / (2 * s) - (y0 + y1) / 2, LAND_H)})`;
}

export function landPage(r, arg, fresh, from = undefined) {
  if (fresh) zoom = null;
  if (fresh || !rows) read();
  const list = members(), top = head('سرزمین خانواده', { end: rk(ic.help, 'سرزمین چطور رشد می‌کند؟', act('how')) });
  const mine = list?.find(m => m.me), z = zoom && list?.find(m => m.plot === zoom);
  if (!list) r.innerHTML = `${top}${failed ? empty(ic.land, 'الان در دسترس نیست.', btn('دوباره', act('again'), 'full')) : dots}`;
  else {
    r.innerHTML = `${top}<div class="cols"><div class="landv"><div class="land" style="transform:${view(from === undefined ? z?.plot : from)}"><img src="img/land/base-land.webp" alt="سرزمین خانواده با چهار قطعه">${piecesHtml(list)}</div>${
      z ? '' : PLOTS.map(p => plotHtml(p, list.find(m => m.plot === p), !mine)).join('')}</div>${
      z ? `<section class="stack"><div class="row"><b class="grow whose">${PLOT_NAME[z.plot]}<small class="sub2"> · ${z.me ? 'تو' : esc(z.name)}</small></b>${btn('همه‌ی سرزمین', act('zoom'))}</div>${kv('این هفته', `<b>${fa(z.week)}</b>٪`)}${fat(z.week)}${kv('تکه‌ها', `<b>${fa(z.open)}</b> از ${fa(PIECES)}`)}${z.next ? `<p class="sub2">${fa(z.next)} امتیاز تا تکه‌ی بعد</p>` : ''}</section>`
        : mine ? '' : '<p class="txt c">روی یک قطعه‌ی خالی بزن تا مال تو شود.</p>'}</div>`;
    // glide from where the view was to where it is going
    if (from !== undefined) requestAnimationFrame(() => requestAnimationFrame(() => { const l = r.querySelector('.land'); if (l) l.style.transform = view(zoom); }));
    list.forEach(m => mem.set(`seen:${m.plot}`, String(m.open))); // the pieces that just popped in are seen now
  }
  acts(r, {
    how: openHow,
    again: () => { failed = false; landPage(r, arg, false); read(true); },
    zoom: d => { const was = zoom; zoom = d.v || null; landPage(r, arg, false, was); },
    take: d => take(d.v),
  });
}

// what it grows from, and the way out of being shown
function openHow() {
  sheet.open(el => {
    const line = (icon, t, s) => `<div class="lrow">${icon}<span class="grow">${t}</span><span class="val">${s}</span></div>`;
    el.innerHTML = frame('سرزمین چطور رشد می‌کند؟', `<div class="list tight">${line(ic.bowl, 'ثبت غذا', `${fa(LOG_GOAL)} روز در هفته`)}${line(ic.run, 'تحرک', 'هدف هفتگی خودت')}</div><p class="txt">هر ${fa(PIECE_POINTS)} امتیاز یک تکه‌ی تازه در قطعه‌ات باز می‌کند. قطعه هیچ‌وقت کوچک نمی‌شود. وزن و کالری دیده نمی‌شود.</p>`,
      !store.canPush() ? '' : btn(hidden() ? 'من را هم نشان بده' : 'من را نشان نده', act('show'), 'full'));
    acts(el, { show: () => { setHidden(!hidden()); sheet.close(); } });
  });
}
function setHidden(on) {
  const { familyHidden, ...p } = store.profile();
  store.saveProfile(on ? { ...p, familyHidden: true } : p);
  mem.set('sent', '');
  send();
  toast(on ? 'دیگر در سرزمین نیستی' : 'دوباره در سرزمینی');
}

async function take(plot) {
  const name = PLOT_NAME[plot];
  if (!(await confirmBox(`«${name}» قطعه‌ی تو شود؟ بعداً عوض نمی‌شود.`, 'مال من'))) return;
  const local = !store.canPush();
  if (local) store.saveProfile({ ...store.profile(), familyPlot: plot });
  const { error } = local ? {} : await store.familyChoose(plot);
  if (error?.code === '23505') sheet.open(el => { el.innerHTML = frame(name, err('این قطعه را کس دیگری برداشته'), btn('باشه', 'data-close', 'full')); });
  else toast(error ? 'الان نشد؛ دوباره امتحان کن' : `${name} مال تو شد`);
  if (!local) await read(true);
}
