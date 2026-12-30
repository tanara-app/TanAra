/*
  «آزمایش خون» (in «بدن»; LABS.md): the member types a sheet's numbers into a ready list of tests by group (since 2026-12-24; before that
  Hooshvareh read a PDF), or an assistant connected through the MCP adds the sheet. js/domain/labs.js checks the numbers. Each test has a row
  with its newest value on its own scale and the change since the time before; a row opens the test's trend, with the healthy range
  as a band. The sheets themselves and their PDFs are behind the folder key. The numbers can point to a condition the profile does not
  have: one card offers to add it.
*/
import * as store from '../data/store.js';
import { sheet, toast, confirmBox, choose, frame } from './dom.js';
import { fa, faDigits, esc } from '../lib/fa.js';
import { today, diffDays, faDMY, faDM, jParts, fromJalali, J_MONTHS } from '../lib/dates.js';
import { ic, act, acts, go, head, rk, cta, btn, fld, sel, err, wrongFor, empty, paint, onLeave, chart, band } from './kit.js';
import { GROUPS, TESTS, TEXT_FA, typedRows, unitsOf, toSaved, sheetsOf, latest, series, rangeOf, status, suggestions } from '../domain/labs.js';
import { CONDITIONS } from '../domain/targets.js';
import { recalcTargets } from './targets.js';
import { back } from './nav.js';

const MAX_PDF = 5 * 1024 * 1024;
const sexOf = () => store.profile()?.sex;
const sheets = () => sheetsOf(store.get().ai_notes);
// the tests out of their range, then the rest, and the day of the newest sheet: for a computer (desk.js)
export const labList = () => { const l = latest(sheets(), sexOf()), out = x => x.status && x.status !== 'ok'; return { day: sheets()[0]?.day, all: l, out: l.filter(out) }; };
const redraw = () => window.dispatchEvent(new Event('tanara:redraw'));
// up to the test's decimals, or 2 (a lab prints 88.32 or 0.95; whole numbers stay whole)
const dec = k => TESTS[k]?.dec ?? 2;
// a value as shown: Persian digits, the test's decimals, «<» kept, a qualitative word in Persian
export function shown(k, x) {
  if (!x) return '';
  if (x.v != null) return `${x.q === '<' ? '<' : x.q === '>' ? '>' : ''}${fa(x.v, dec(k))}`;
  return TEXT_FA[x.t] || !x.t ? esc(TEXT_FA[x.t] || '') : `<bdi>${esc(x.t)}</bdi>`;
}
const unitOf = (k, u) => (TESTS[k]?.text ? '' : `<bdi dir="ltr">${esc(TESTS[k]?.u || u || '')}</bdi>`);
const rangeText = ([lo, hi]) => (lo != null && hi != null ? `${fa(lo, 2)} تا ${fa(hi, 2)}` : lo != null ? `بالای ${fa(lo, 2)}` : hi != null ? `زیر ${fa(hi, 2)}` : '');
export const OUT = { high: '▲ بالا', low: '▼ پایین' };
const rangeFor = l => rangeOf(l.k, sexOf(), l.last.row.lo != null || l.last.row.hi != null ? [l.last.row.lo, l.last.row.hi] : null)?.r;
// from where to where a value's own scale runs: the healthy part in the middle, with room on the open side
function scale([lo, hi], v) {
  const a = lo ?? 0, b = hi ?? Math.max(lo * 2, v), w = (b - a) * 0.5 || 1;
  return [Math.min(lo == null ? 0 : Math.max(0, a - w), v), Math.max(hi == null ? b : b + w, v)];
}
const bandOf = (r, v) => band(...scale(r, v), r[0], r[1], v);

/* ---------------- the tests, by group ---------------- */

let every = false; // the minor tests in their range are shown too

function labRow(l) {
  const r = rangeFor(l), v = l.last.v, had = l.before, d = had?.v != null && v != null ? Math.round((v - had.v) * 10 ** dec(l.k)) / 10 ** dec(l.k) : null;
  const since = d ? `<bdi dir="ltr" role="img" aria-label="${fa(Math.abs(d), dec(l.k))} ${d > 0 ? 'بیشتر' : 'کمتر'} از قبل">${d > 0 ? '+' : '−'}${fa(Math.abs(d), dec(l.k))}</bdi>` : d === null && had ? `قبلاً ${shown(l.k, had)}` : '';
  return `<button class="labr" ${go(`lab/${encodeURIComponent(l.id)}`)}><span class="row"><span class="grow">${esc(l.name)}${OUT[l.status] ? `<em>${v == null ? '▲' : OUT[l.status]}</em>` : ''}</span><span class="val"><b>${shown(l.k, l.last)}</b> ${unitOf(l.k, l.u)}</span><span class="go">${ic.l}</span></span>${r && v != null ? bandOf(r, v) : ''}<small>${faDM(l.last.day)}${since ? ` · ${since}` : ''}</small></button>`;
}
// One condition at a time; «نه» is remembered until a newer sheet.
function suggested(list) {
  const p = store.profile(), newest = sheets()[0]?.key;
  return suggestions(list, p).find(x => p?.labNo?.[x.cond] !== newest) || null;
}

function labs(view, arg, fresh) {
  if (fresh) every = false;
  const list = latest(sheets(), sexOf()), s = suggested(list), names = s?.keys.map(k => TESTS[k].fa) || [];
  const seen = list.filter(l => every || l.g === 'other' || TESTS[l.k]?.main || (l.status && l.status !== 'ok')), rest = list.length - seen.length;
  const group = ([g, name]) => { const xs = seen.filter(l => l.g === g); return xs.length ? `<section class="stack"><h2 class="h">${name}</h2><div class="list rec">${xs.map(labRow).join('')}</div></section>` : ''; };
  paint(view, `${head('آزمایش خون', { end: list.length ? rk(ic.folder, 'برگه‌ها', go('labfiles')) : '' })}<div class="stack">${!list.length ? empty(ic.tube, '', cta('افزودن آزمایش', act('add')))
    : `${s ? `<section class="warn" role="group">${ic.warn}<div><p>${esc(names.join(' و '))} بیرون از محدوده${names.length > 1 ? '‌اند' : ' است'}. «${esc(CONDITIONS[s.cond].replace(/\s*\(.*\)$/, ''))}» را به بیماری‌هایت اضافه کنم؟</p></div><div class="acts"><button class="key txt" ${act('no')}>نه</button><button class="key txt" ${act('yes')}>اضافه کن</button></div></section>` : ''}
    ${cta(`${ic.plus}آزمایش`, act('add'))}<div class="cols lab2">${GROUPS.map(group).join('')}</div>${rest ? btn(`${fa(rest)} آزمایش دیگر`, act('more'), 'full') : ''}`}</div>`);
  acts(view, {
    add: openEntry,
    more: () => { every = true; labs(view); },
    yes: () => {
      const p = store.profile();
      store.saveProfile({ ...p, conditions: [...new Set([...(p.conditions || []), s.cond])] });
      recalcTargets();
      toast('به بیماری‌هایت اضافه شد');
    },
    no: () => { const p = store.profile(); store.saveProfile({ ...p, labNo: { ...(p.labNo || {}), [s.cond]: sheets()[0]?.key } }); },
  });
}

/* ---------------- one test over time ---------------- */

function lab(view, id) {
  const all = sheets(), item = latest(all, sexOf()).find(l => l.id === decodeURIComponent(id || ''));
  if (!item) { back(); return; }
  const pts = series(all, item.id), nums = pts.filter(p => p.v != null), last = item.last, r = rangeFor(item), out = OUT[item.status];
  const gap = pts.some(p => !p.prev && all.find(x => x.key === p.sheet)?.file) ? '<span style="width:44px"></span>' : '';
  const rows = pts.slice().reverse().map(p => {
    const s = all.find(x => x.key === p.sheet), off = OUT[status({ ...p.row, v: p.v, t: p.t }, sexOf())];
    return `<div class="lrow"><span class="grow">${faDMY(p.day)}<small>${p.prev ? `از برگه‌ی ${faDM(s.day)}` : esc(s?.lab || '')}</small></span><span class="val${p.v == null ? ' long' : ''}"><b class="${off ? 'amb' : ''}">${shown(item.k, p)}</b></span>${!p.prev && s?.file ? `<button class="mini" ${act('down', { k: s.key })} aria-label="دانلود برگه‌ی ${faDMY(p.day)}">${ic.down}</button>` : gap}</div>`;
  }).join('');
  let plot = '';
  if (nums.length >= 2) {
    // the band's edges are in view too, so a value below a «above 40» range shows how far it is
    const vals = nums.map(p => p.v), edges = (r || []).filter(v => v != null), lo0 = Math.min(...vals, ...edges), hi0 = Math.max(...vals, ...edges), pad = (hi0 - lo0) * 0.12 || Math.abs(hi0) * 0.1 || 1;
    const raw = (hi0 - lo0 + 2 * pad) / 3, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * unit).find(x => x >= raw), lo = Math.max(0, Math.floor((lo0 - pad) / step) * step), hi = lo + step * 3 >= hi0 ? lo + step * 3 : lo + step * 3 * 1.5;
    const span = diffDays(nums.at(-1).day, nums[0].day) || 1, x = d => diffDays(d, nums[0].day) / span, ends = nums.length > 2 && x(nums[1].day) > 0.28 && x(nums[1].day) < 0.72 ? [0, 1, nums.length - 1] : [0, nums.length - 1];
    plot = chart(nums.map(p => [x(p.day), p.v]), { lo, hi, band: r ? [Math.max(r[0] ?? lo, lo), Math.min(r[1] ?? hi, hi)] : null, xs: [...new Set(ends)].map(i => [Math.min(0.92, Math.max(0.08, x(nums[i].day))), faDM(nums[i].day)]), label: `روند ${item.name}، از ${fa(nums[0].v, dec(item.k))} به ${fa(last.v, dec(item.k))}${r ? `، محدوده‌ی سالم ${rangeText(r)}` : ''}` });
  }
  paint(view, `${head(esc(item.name))}${last.v == null ? `<div class="list one-col">${rows}</div>` : `<div class="cols"><section class="glass"><div class="now-n"><b>${shown(item.k, last)}</b><span>${unitOf(item.k, item.u)}</span>${out ? `<span class="amb">${out}</span>` : ''}</div>${plot || (r ? `<div style="padding:18px 4px 14px">${bandOf(r, last.v)}</div>` : '')}${r && rangeText(r) ? `<p class="c sub2">محدوده‌ی سالم: ${rangeText(r)}</p>` : ''}</section><div class="list">${rows}</div></div>`}`);
  acts(view, { down: d => download(all.find(x => x.key === d.k)) });
}

/* ---------------- the sheets themselves ---------------- */

function labfiles(view) {
  const all = sheets();
  paint(view, `${head('برگه‌ها')}${all.length ? `<div class="list one-col">${all.map(s => `<div class="lrow">${ic.file}<span class="grow">${faDMY(s.day)}<small>${esc([s.lab, `${fa(s.rows.length)} آزمایش`].filter(Boolean).join('، '))}</small></span>${s.file
    ? `<button class="mini" ${act('down', { k: s.key })} aria-label="دانلود برگه‌ی ${faDMY(s.day)}">${ic.down}</button>` : `<button class="mini" ${act('up', { k: s.key })} aria-label="افزودن فایل PDF به برگه‌ی ${faDMY(s.day)}">${ic.upl}</button>`}<button class="mini" ${act('del', { k: s.key })} aria-label="حذف برگه‌ی ${faDMY(s.day)}">${ic.trash}</button></div>`).join('')}</div>` : empty(ic.file, 'هنوز برگه‌ای نیست.')}`);
  acts(view, {
    down: d => download(all.find(x => x.key === d.k)),
    // a sheet added without its PDF can get it later
    up: (d, b) => choosePdf(async f => {
      b.disabled = true;
      try { await store.addLabPdf(d.k, f); toast('فایل کنار برگه ماند'); } catch (e) { toast(e.message); }
      redraw();
    }, toast),
    del: async d => { if (await confirmBox('این برگه و عددهایش پاک شود؟', 'حذف')) { store.deleteLabSheet(d.k); toast('برگه حذف شد'); } },
  });
}

async function download(s) {
  if (!s?.file) return;
  const name = `آزمایش-${s.day}.pdf`;
  try {
    const url = await store.labFileUrl(s.file, name);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch { toast('دانلود نشد؛ اینترنت را بررسی کن.'); }
}

/* ---------------- adding a sheet ---------------- */

function choosePdf(use, no) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/pdf,.pdf';
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return no('این فایل PDF نیست.');
    if (f.size > MAX_PDF) return no('فایل بزرگ‌تر از ۵ مگابایت است.');
    use(f);
  };
  input.click();
}

// What is being typed survives the sheet closing by accident; «ثبت» clears it.
let draft = null;
const freshDraft = () => ({ day: today(), lab: '', file: null, vals: {}, units: {}, open: false });
const WORDS = [{ value: '', label: '-' }, ...['neg', 'trace', '+', '++', '+++', '++++'].map(x => ({ value: x, label: TEXT_FA[x] || x }))];

/*
  A ready list of tests (design 1 of three, 2026-12-24): only the ones on the sheet get a number. The common ones first; «n آزمایش دیگر» opens
  all of them, by group. A unit with a key around it can be tapped for the other one labs print. The key on top keeps the sheet's PDF beside
  the numbers.
*/
function openEntry() {
  // an empty one starts again, on today's date
  if (!draft || !(draft.file || draft.lab || Object.values(draft.vals).some(Boolean))) draft = freshDraft();
  const d = draft, wrong = new Set();
  let saving = false, fileErr = '';
  const entry = k => ({ k, value: d.vals[k] || '', unit: d.units[k] ?? unitsOf(k)[0] });
  const filled = () => Object.keys(TESTS).filter(k => (d.vals[k] || '').trim());
  sheet.open((el, ctx) => {
    const line = k => {
      const t = TESTS[k], u = unitsOf(k), unit = d.units[k] ?? u[0], [r] = (d.vals[k] || '').trim() ? typedRows([entry(k)]) : [];
      const bad = r?.bad && wrong.has(k), out = r && !r.bad ? OUT[status(r, sexOf())] : '';
      return `<div class="${bad ? 'bad' : ''}"><label for="lf-${k}">${esc(t.fa)}${out && !t.text ? `<em>${out}</em>` : ''}</label>${t.text
        ? `<button type="button" class="sel wide2" id="lf-${k}" aria-label="${esc(t.fa)}، ${esc(TEXT_FA[d.vals[k]] || d.vals[k] || 'خالی')}" ${act('word', { k })}><span>${esc(TEXT_FA[d.vals[k]] || d.vals[k] || '-')}</span>${ic.d}</button>`
        : `<input class="in" id="lf-${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" data-in="val" data-k="${k}"${wrongFor(bad, k)} value="${esc(d.vals[k] || '')}">${u.length > 1 ? `<button type="button" class="chip" ${act('unit', { k })} aria-label="واحد ${esc(t.fa)}، ${esc(unit)}"><bdi dir="ltr">${esc(unit)}</bdi></button>` : `<small><bdi dir="ltr">${esc(unit)}</bdi></small>`}`}${bad ? err('این عدد ممکن نیست', k) : ''}</div>`;
    };
    const draw = () => {
      const n = filled().length, keys = Object.keys(TESTS), first = keys.filter(k => TESTS[k].main || (d.vals[k] || '').trim());
      paint(el, frame('آزمایش تازه', `<div class="two2">${sel('تاریخ', faDM(d.day), act('day'))}${fld('آزمایشگاه', 'lab', d.lab, { max: 80 })}</div>${err(fileErr)}
        ${d.open ? GROUPS.filter(([g]) => g !== 'other').map(([g, name]) => `<h3 class="h">${name}</h3><div class="labf">${keys.filter(k => TESTS[k].g === g).sort((a, b) => !!TESTS[b].main - !!TESTS[a].main).map(line).join('')}</div>`).join('')
          : `<div class="labf">${first.map(line).join('')}</div>${btn(`${fa(keys.length - first.length)} آزمایش دیگر`, act('more'), 'full')}`}`, cta(saving ? 'در حال ثبت…' : n ? `ثبت ${fa(n)} آزمایش` : 'ثبت', act('save'), !n || saving), { end: rk(d.file ? ic.file : ic.upl, d.file ? 'فایل برگه: هست' : 'افزودن فایل PDF برگه', act('pdf')) }));
    };
    const toBad = k => { const x = el.querySelector(`#lf-${k}`); x?.scrollIntoView({ block: 'center' }); x?.focus({ preventScroll: true }); };
    acts(el, {
      day: async () => { const v = await pickDay(d.day); if (v) { d.day = v; ctx.dirty = true; draw(); } },
      pdf: async () => {
        fileErr = '';
        if (!d.file) return choosePdf(f => { d.file = f; ctx.dirty = true; draw(); }, t => { fileErr = t; draw(); });
        if (await confirmBox(`<bdi dir="ltr">${esc(d.file.name)}</bdi>`, 'برداشتن فایل', 'بماند')) { d.file = null; draw(); }
      },
      more: () => { d.open = true; draw(); },
      unit: ({ k }) => { const u = unitsOf(k); d.units[k] = u[(u.indexOf(d.units[k] ?? u[0]) + 1) % u.length]; draw(); },
      word: async ({ k }) => { const v = await choose(TESTS[k].fa, WORDS, d.vals[k] || ''); if (v !== null) { d.vals[k] = v; draw(); } },
      save: async () => {
        const rows = typedRows(filled().map(entry)), bad = rows.filter(r => r.bad), odd = rows.filter(r => r.why);
        if (bad.length) { bad.forEach(r => wrong.add(r.k)); draw(); toBad(bad[0].k); return; }
        if (odd.length && !await confirmBox(`${odd.map(r => esc(TESTS[r.k].fa)).join('، ')} با هم جور نیستند. درست نوشته‌ای؟`, 'بله، ثبت کن', 'نگاه می‌کنم')) return;
        saving = true; draw();
        const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), data = toSaved({ day: d.day, lab: d.lab.trim() }, rows);
        try { if (d.file) data.file = await store.uploadLabPdf(id, d.file); } catch (e) { saving = false; if (el.isConnected) draw(); toast(e.message); return; }
        // closed meanwhile, and told «ذخیره نشد»: the draft waits
        if (!sheet.has(ctx)) { saving = false; draw(); return; }
        store.saveNote({ key: `lab:${id}`, kind: 'lab', data });
        draft = null;
        sheet.close(ctx);
        toast('آزمایش ثبت شد');
      },
    }, { lab: v => { d.lab = v; }, val: (v, x) => { d.vals[x.dataset.k] = v; wrong.delete(x.dataset.k); draw(); } });
    // the number as it is read back, once its field is left: Persian digits, «5/9» as 5.9
    onLeave(el, x => {
      const k = x.dataset.k;
      if (x.dataset.in !== 'val' || !d.vals[k]) return;
      d.vals[k] = faDigits(d.vals[k].trim()).replace(/^([۰-۹]+)\/([۰-۹]+)$/, '$1٫$2');
      wrong.add(k);
      draw();
    });
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.target.dataset.in !== 'val') return;
      e.preventDefault();
      const all = [...el.querySelectorAll('[data-in=val]')], next = all[all.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    });
    draw();
  }, { tall: true, form: true });
}

// The day the blood was taken; resolves to null when dismissed.
function pickDay(day) {
  return new Promise(resolve => {
    let got = null, { y, m, d } = jParts(day);
    const y1 = jParts(today()).y, opts = (xs, on) => xs.map(([v, t]) => `<option value="${v}" ${v === on ? 'selected' : ''}>${t}</option>`).join(''), n = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    sheet.open(el => {
      el.innerHTML = frame('تاریخ آزمایش', `<div class="two3"><label class="f"><span>روز</span><select name="d">${opts(n(1, 31).map(x => [x, fa(x)]), d)}</select></label><label class="f"><span>ماه</span><select name="m">${opts(J_MONTHS.map((x, i) => [i + 1, x]), m)}</select></label><label class="f"><span>سال</span><select name="y">${opts(n(y1 - 9, y1).reverse().map(x => [x, faDigits(x)]), y)}</select></label></div><div data-err></div>`, cta('تأیید', act('ok')));
      const read = () => {
        const v = n => Number(el.querySelector(`[name=${n}]`).value);
        got = fromJalali(v('y'), v('m'), v('d'));
        const bad = !got ? 'این تاریخ در تقویم وجود ندارد.' : got > today() ? 'این تاریخ هنوز نیامده.' : '';
        el.querySelector('[data-err]').innerHTML = err(bad);
        el.querySelector('.cta').disabled = !!bad;
        if (bad) got = null;
        return got;
      };
      el.addEventListener('change', read);
      acts(el, { ok: () => { if (read()) { resolve(got); sheet.close(); } } });
    }, { onClose: () => resolve(null) });
  });
}

export const labPages = { labs, lab, labfiles };
