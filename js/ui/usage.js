/*
  «مصرف هوشواره»: what the AI has cost, from the token counts the Edge Function saves after
  every call (table ai_usage). The dollar figures are an estimate from the list prices below;
  the real bill is in the Anthropic console.
  Everyone sees their own usage. The app's owner (usage_members.admin in the database) also gets
  «همه‌ی اعضا»: every member's usage with their name, all billed to the owner's API key.
*/
import * as store from '../data/store.js';
import { fa, esc } from '../lib/fa.js';
import { act, acts, dots, empty, head, ic, paint, seg, track } from './kit.js';
import { iso, jParts, fromJalali, J_MONTHS } from '../lib/dates.js';

// Claude Sonnet 5.5, US dollars per million tokens (cache write: the 5-minute rate), and per web search.
// Change these when the model or its prices change.
const PRICE = { input: 2, cache_read: 0.1, cache_write: 2.5, output: 10, search: 0.01 };
// modes that run on another model: «خواندن آزمایش» reads a lab PDF twice with Claude Opus 5.5
const MODE_PRICE = { lab: { input: 4, cache_read: 0.2, cache_write: 5, output: 20, search: 0 } };
const MODES = {
  chat: 'گفت‌وگو', magazine: 'مجله', plan: 'چیدن رژیم', plan_option: 'گزینه‌ی دیگر رژیم', plan_swap: 'جایگزین در رژیم', food_tags: 'برچسب سلامت غذاها', tip: 'نکته‌ی امروز',
  review: 'تحلیل هفته', progress: 'تحلیل روند', maintain: 'مرور ماهانه‌ی نگهداری', checkin: 'برگشت به مسیر', occasion: 'برنامه‌ی مناسبت', estimate: 'تخمین غذا', photo: 'عکس غذا', label: 'برچسب بسته', recipe: 'رسپی', shop: 'لیست خرید', quote: 'جمله‌ی انگیزشی', title: 'اسم گفت‌وگو', lab: 'خواندن آزمایش',
};
const cost = r => { const P = MODE_PRICE[r.mode] || PRICE; return (r.input * P.input + r.cache_read * P.cache_read + r.cache_write * P.cache_write + r.output * P.output) / 1e6 + r.searches * P.search; };
const usdNum = x => fa(x < 0.995 ? Math.round(x * 100) / 100 : Math.round(x * 10) / 10, 2);
const usd = x => `<b>${usdNum(x)}</b> دلار`;

/*
  Month by month (owner's idea, 2026-11-24): this Jalali month on top (so far, and where it is heading), then every month, newest
  first, each opening to its kinds of work (or, in «همه‌ی اعضا», its members, each opening to theirs). Every row is kept on the
  server, so old months stay here.
*/
const monthOf = at => { const j = jParts(iso(new Date(at))); return { key: j.y * 100 + j.m, y: j.y, m: j.m }; };
const monthName = (y, m) => `${J_MONTHS[m - 1]} ${fa(y, 0).replace(/٬/g, '')}`;
const monthDays = (y, m) => (m <= 6 ? 31 : m <= 11 ? 30 : fromJalali(y, 12, 30) ? 30 : 29);
function byMonth(rows) {
  const map = new Map();
  for (const r of rows) {
    const { key, y, m } = monthOf(r.at);
    const g = map.get(key) || { key, y, m, rows: [] };
    g.rows.push(r);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.key - a.key);
}

const sum = list => list.reduce((s, r) => s + cost(r), 0);
const again = () => dispatchEvent(new Event('tanara:redraw'));

let mine;         // this member's rows; undefined until read, null when they could not be
let admin = false;
let all;          // everyone's rows, read the first time the owner opens «همه‌ی اعضا»
let who = 'me';
let open = null;  // the open rows; null until the newest month is opened for them

export function usagePage(root, arg, fresh) {
  const since = new Date(0).toISOString();
  if (fresh) {
    mine = all = undefined; who = 'me'; open = null;
    Promise.all([store.aiUsage(since), store.isUsageAdmin()]).catch(() => [null, false]).then(([rows, boss]) => { mine = rows || null; admin = !!boss; again(); });
  }
  const rows = who === 'all' ? all : mine;
  paint(root, `${head('مصرف هوشواره')}<div class="one-col stack">${admin ? seg('who', [['me', 'خودم'], ['all', 'همه‌ی اعضا']], who, 'مصرف') : ''}${rows === undefined ? dots : rows === null ? empty(ic.wifi, 'مصرف خوانده نشد. اینترنت را بررسی کن.') : !rows.length ? empty(ic.spark, 'هنوز مصرفی ثبت نشده. از این به بعد هر بار که هوشواره کاری بکند، این‌جا حساب می‌شود.') : months(rows, who === 'all')}</div>`);
  acts(root, {
    who: d => {
      who = d.v; open = null;
      if (who === 'all' && !all) { all = undefined; store.aiUsageAll(since).catch(() => null).then(x => { all = x || null; again(); }); }
      usagePage(root);
    },
    fold: d => { if (open.has(d.k)) open.delete(d.k); else open.add(d.k); usagePage(root); },
  });
}

// a line with what it cost and a bar of its part of the whole; k: it opens
const line = (name, n, x, part, k = '') => {
  const body = `<span class="kv"><span>${name}${n ? ` <small>${n}</small>` : ''}</span><span>${usd(x)}</span></span>${track(Math.max(2, part * 100), 100)}`;
  return k ? `<button class="meter" ${act('fold', { k })} aria-expanded="${open.has(k)}">${body}</button>` : `<div class="meter">${body}</div>`;
};

// This month so far, and where it is heading (in its first two days, last month instead).
function facts(cur, prev) {
  const now = jParts(iso(new Date())), total = sum(cur?.rows || []), name = J_MONTHS[now.m - 1];
  const one = (label, x) => `<div><small>${label}</small><b>${usdNum(x)}</b><small>دلار</small></div>`;
  return `<div class="facts box">${one(`${name} تا امروز`, total)}${now.d < 3 && prev ? one(J_MONTHS[prev.m - 1], sum(prev.rows)) : one(`آخر ${name} حدود`, total / now.d * monthDays(now.y, now.m))}</div>`;
}

const groups = (rows, by) => {
  const map = new Map();
  for (const r of rows) map.set(r[by], [...(map.get(r[by]) || []), r]);
  return [...map].map(([key, list]) => ({ key, list, cost: sum(list) })).sort((a, b) => b.cost - a.cost);
};
// the kinds of work, or the members (each opens to their kinds of work), biggest first
const modes = rows => { const total = sum(rows) || 1; return groups(rows, 'mode').map(g => line(esc(MODES[g.key] || g.key), `${fa(g.list.length)} بار`, g.cost, g.cost / total)).join(''); };
const members = (rows, month) => {
  const total = sum(rows) || 1;
  return groups(rows, 'user_id').map(g => {
    const k = `${month}:${g.key}`;
    return line(esc(g.list[0].name), `${fa(g.list.length)} بار`, g.cost, g.cost / total, k) + (open.has(k) ? `<div class="under">${modes(g.list)}</div>` : '');
  }).join('');
};

function months(rows, everyone) {
  const now = jParts(iso(new Date())), list = byMonth(rows), cur = list[0].key === now.y * 100 + now.m ? list[0] : null;
  open ||= new Set([String(list[0].key)]);
  return `${facts(cur, cur ? list[1] : list[0])}<div class="list">${list.map(g => {
    const k = String(g.key), on = open.has(k);
    return `<div><button class="lrow" ${act('fold', { k })} aria-expanded="${on}"><span class="grow kv"><span>${g.y === now.y ? J_MONTHS[g.m - 1] : monthName(g.y, g.m)}</span><span>${usd(sum(g.rows))}</span></span><span class="go cv">${ic.d}</span></button>${on ? `<div class="sublist">${everyone ? members(g.rows, k) : modes(g.rows)}</div>` : ''}</div>`;
  }).join('')}</div><p class="sub2">عددها تخمینی‌اند (از روی تعداد توکن و قیمت رسمی مدل)؛ صورت‌حساب واقعی در کنسول Anthropic است.</p>`;
}
