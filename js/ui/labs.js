/*
  «آزمایش خون» (a tile in «بیشتر», for everyone since 2026-11-17; LABS.md): the member types a sheet's
  numbers into a ready list of tests by group (since 2026-12-24; before that Hooshvareh read a PDF), or an
  assistant connected through the MCP adds the sheet. js/domain/labs.js checks the numbers. The tests are
  tiles by group, each with its newest value and the change since the time before; a tile opens
  the test's trend with the healthy range as a band. The original PDFs are behind the folder icon,
  to download or delete. The numbers can point to a condition the profile does not have: one card
  offers to add it.
*/
import * as store from '../data/store.js';
import { sheet, icon, toast, confirmBox, choose } from './dom.js';
import { fa, faDigits, esc } from '../lib/fa.js';
import { today, faDMY, faDM, jParts, fromJalali } from '../lib/dates.js';
import { GROUPS, TESTS, TEXT_FA, typedRows, unitsOf, toSaved, sheetsOf, latest, series, rangeOf, status, suggestions } from '../domain/labs.js';
import { CONDITIONS } from '../domain/targets.js';
import { recalcTargets } from './profile.js';
import { dateFields } from './motivation.js';

const MAX_PDF = 5 * 1024 * 1024;
const FOLDER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const UPLOAD = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M5 20h14"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
const DOC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4" stroke-linecap="round"/></svg>';
const ARROW = up => `<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="${up ? 'M6 2l4 6H2z' : 'M6 10l4-6H2z'}" fill="currentColor"/></svg>`;
const CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const CAL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>';
const CLIP = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.5-7.5"/></svg>';
const closeBtn = '<button class="icon-btn" data-close aria-label="بستن">' + icon.close + '</button>';
const sexOf = () => store.profile()?.sex;
// up to the test's decimals, or 2 (a lab prints 88.32 or 0.95; whole numbers stay whole)
const dec = k => TESTS[k]?.dec ?? 2;
// a value as shown: Persian digits, the test's decimals, «<» kept, a qualitative word in Persian
export function shown(k, x) {
  if (!x) return '';
  if (x.v != null) return `${x.q === '<' ? '<' : x.q === '>' ? '>' : ''}${fa(x.v, dec(k, x.v))}`;
  return esc(TEXT_FA[x.t] || x.t || '');
}
const unitOf = (k, u) => esc(TESTS[k] && !TESTS[k].text ? TESTS[k].u : u || '');
function rangeText(r) {
  const [lo, hi] = r;
  if (lo != null && hi != null) return `${fa(lo, 2)} تا ${fa(hi, 2)}`;
  if (lo != null) return `بالای ${fa(lo, 2)}`;
  if (hi != null) return `زیر ${fa(hi, 2)}`;
  return '';
}
const sheets = () => sheetsOf(store.get().ai_notes);

const open = new Set(); // groups whose in-range minor tests are shown
let suggestionCard = null;

export function openLabs() {
  sheet.open(body => {
    const draw = () => {
      const list = latest(sheets(), sexOf());
      body.innerHTML = `
        <div class="sheet-head"><button class="icon-btn" data-files aria-label="برگه‌ها">${FOLDER}</button><h2>آزمایش خون</h2>${closeBtn}</div>
        <button class="btn primary block" data-add>${icon.plus}افزودن آزمایش</button>
        ${suggest(list)}
        ${GROUPS.map(([g, name]) => group(g, name, list.filter(l => l.g === g))).join('')}`;
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelector('[data-files]').onclick = () => openFiles(draw);
      body.querySelector('[data-add]').onclick = () => openEntry(draw);
      body.querySelectorAll('[data-test]').forEach(b => b.onclick = () => openTest(b.dataset.test));
      body.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { open.add(b.dataset.more); draw(); });
      body.querySelector('[data-cond-yes]')?.addEventListener('click', () => {
        const p = store.profile();
        store.saveProfile({ ...p, conditions: [...new Set([...(p.conditions || []), suggestionCard.cond])] });
        recalcTargets();
        toast('به بیماری‌هایت اضافه شد');
        draw();
      });
      body.querySelector('[data-cond-no]')?.addEventListener('click', () => {
        const p = store.profile();
        store.saveProfile({ ...p, labNo: { ...(p.labNo || {}), [suggestionCard.cond]: sheets()[0]?.key } });
        draw();
      });
    };
    draw();
  }, { tall: true });
}

// One condition at a time; «نه» is remembered until a newer sheet.
function suggest(list) {
  const p = store.profile();
  const newest = sheets()[0]?.key;
  const s = suggestions(list, p).find(x => p?.labNo?.[x.cond] !== newest);
  suggestionCard = s || null;
  if (!s) return '';
  const names = s.keys.map(k => TESTS[k].fa);
  const label = CONDITIONS[s.cond].replace(/\s*\(.*\)$/, '');
  return `<div class="lb-ask"><p>${esc(names.join(' و '))} بیرون از محدوده${names.length > 1 ? '‌اند' : ' است'}. «${esc(label)}» را به بیماری‌هایت اضافه کنم؟</p>
    <div class="acts"><button class="btn sm primary" data-cond-yes>اضافه کن</button><button class="btn sm" data-cond-no>نه</button></div></div>`;
}

// The group's main tests, and any out of range, as tiles; the rest behind «n آزمایش دیگر».
function group(g, name, items) {
  if (!items.length) return '';
  const showAll = open.has(g) || g === 'other';
  const shownItems = items.filter(l => showAll || TESTS[l.k]?.main || (l.status && l.status !== 'ok'));
  const hidden = items.length - shownItems.length;
  return `<div class="lb-sec">${name}</div>
    <div class="lb-grid">${shownItems.map(tile).join('')}</div>
    ${hidden ? `<button class="lb-more" data-more="${g}">${fa(hidden)} آزمایش دیگر ${CHEV}</button>` : ''}`;
}

function tile(l) {
  const off = l.status === 'high' || l.status === 'low';
  let d = '';
  if (l.before) {
    if (l.last.v != null && l.before.v != null) {
      const diff = Math.round((l.last.v - l.before.v) * 10 ** dec(l.k, l.last.v)) / 10 ** dec(l.k, l.last.v);
      d = diff === 0 ? 'بدون تغییر' : `${ARROW(diff > 0)} ${fa(Math.abs(diff), dec(l.k, l.last.v))}`;
    } else d = `قبلاً ${shown(l.k, l.before)}`;
  }
  return `<button class="lb-tile${off ? ' off' : ''}" data-test="${esc(l.id)}">
    <span class="t">${esc(l.name)}</span>
    <span class="v"><b>${shown(l.k, l.last)}</b><small>${unitOf(l.k, l.u)}</small></span>
    <span class="d">${d || faDM(l.last.day)}</span>
  </button>`;
}

/* ---------- one test over time ---------- */

function openTest(id) {
  const all = sheets();
  const item = latest(all, sexOf()).find(l => l.id === id);
  if (!item) return;
  const pts = series(all, id);
  const last = item.last;
  const range = rangeOf(item.k, sexOf(), last.row.lo != null || last.row.hi != null ? [last.row.lo, last.row.hi] : null);
  const off = item.status === 'high' || item.status === 'low';
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><span></span><h2>${esc(item.name)}</h2>${closeBtn}</div>
      <div class="lb-big${off ? ' off' : ''}"><div class="num"><b>${shown(item.k, last)}</b><small>${unitOf(item.k, item.u)}</small></div>
        ${range && rangeText(range.r) ? `<div>محدوده‌ی سالم: ${rangeText(range.r)}</div>` : ''}</div>
      ${pts.filter(p => p.v != null).length >= 2 ? `<div class="lb-chart">${chart(item.k, pts.filter(p => p.v != null), range?.r)}</div>` : ''}
      <div class="lb-list">${pts.slice().reverse().map(p => {
        const s = all.find(x => x.key === p.sheet);
        const pOff = ['high', 'low'].includes(status({ ...p.row, v: p.v, t: p.t }, sexOf()));
        return `<div class="lb-hrow"><div><b>${faDMY(p.day)}</b><span>${p.prev ? `از برگه‌ی ${faDMY(s.day)}` : esc(s?.lab || '')}</span></div>
          <span class="lb-val${pOff ? ' off' : ''}"><b>${shown(item.k, p)}</b></span>
          ${!p.prev && s?.file ? `<button class="icon-btn" data-dl="${esc(s.key)}" aria-label="دانلود برگه">${DOWN}</button>` : '<span></span>'}</div>`;
      }).join('')}</div>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => download(all.find(x => x.key === b.dataset.dl)));
  }, { tall: true });
}

// Time runs left → right as in the weight chart; the healthy range is a band, a point out of it amber.
function chart(k, pts, r) {
  const W = 340, H = 170, L = 38, R = 18, T = 14, B = 26, IN = 14;
  const vals = pts.map(p => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  // the band's edges are in view too, so a value below a «above 40» range shows how far it is
  if (r) for (const b of r) if (b != null) { lo = Math.min(lo, b); hi = Math.max(hi, b); }
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1;
  lo -= pad; hi += pad;
  const t0 = Date.parse(pts[0].day), t1 = Date.parse(pts[pts.length - 1].day), span = t1 - t0 || 1;
  const x = d => L + IN + (Date.parse(d) - t0) / span * (W - L - R - 2 * IN);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const band = r ? (() => { const top = y(r[1] ?? hi), bot = y(r[0] ?? lo); return `<rect x="${L}" y="${top}" width="${W - L - R}" height="${Math.max(0, bot - top)}" rx="4" class="lb-band"/>`; })() : '';
  // labels where they mean something: the band's edges, the lowest and the highest value
  const marks = [];
  for (const v of [...(r || []), Math.min(...vals), Math.max(...vals)]) {
    if (v != null && v >= lo && v <= hi && marks.every(m => Math.abs(y(m) - y(v)) >= 14)) marks.push(v);
  }
  const ticks = marks.map(v => `<text x="${L - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${fa(v, dec(k))}</text>`).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const offAt = p => ['high', 'low'].includes(status({ ...p.row, v: p.v, t: p.t }, sexOf()));
  const labels = (pts.length > 2 ? [pts[0], pts[pts.length - 1]] : pts).map(p => `<text x="${x(p.day)}" y="${H - 6}" class="ax" text-anchor="middle">${faDM(p.day)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" dir="ltr" role="img" aria-label="روند">${band}${ticks}<path d="${line}" class="lb-line"/>${pts.map(p => `<circle cx="${x(p.day)}" cy="${y(p.v)}" r="5" class="lb-dot${offAt(p) ? ' off' : ''}"/>`).join('')}${labels}</svg>`;
}

/* ---------- the sheets themselves ---------- */

function openFiles(redraw) {
  sheet.open(body => {
    const draw = () => {
      const all = sheets();
      body.innerHTML = `<div class="sheet-head"><span></span><h2>برگه‌ها</h2>${closeBtn}</div>
        ${all.length ? `<div class="lb-list">${all.map(s => `<div class="lb-file"><i class="lb-doc">${DOC}</i>
          <div><b>${faDMY(s.day)}</b><span>${esc([s.lab, `${fa(s.rows.length)} آزمایش`].filter(Boolean).join('، '))}</span></div>
          ${s.file ? `<button class="icon-btn" data-dl="${esc(s.key)}" aria-label="دانلود">${DOWN}</button>` : `<button class="icon-btn" data-up="${esc(s.key)}" aria-label="افزودن فایل PDF">${UPLOAD}</button>`}
          <button class="icon-btn" data-del="${esc(s.key)}" aria-label="پاک کردن">${icon.trash}</button></div>`).join('')}</div>` : '<p class="muted center">هنوز برگه‌ای نیست.</p>'}`;
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => download(all.find(x => x.key === b.dataset.dl)));
      // a sheet added without its PDF can get it later
      body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => choosePdf(async f => {
        b.disabled = true;
        try {
          await store.addLabPdf(b.dataset.up, f);
          toast('فایل کنار برگه ماند');
        } catch (e) { toast(e.message); }
        if (b.isConnected) draw();
      }));
      body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!await confirmBox('این برگه و عددهایش پاک شود؟', 'پاک کن')) return;
        store.deleteLabSheet(b.dataset.del);
        draw(); redraw();
      });
    };
    draw();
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

/* ---------- adding a sheet ---------- */

function choosePdf(use) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/pdf,.pdf';
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return toast('این فایل PDF نیست.');
    if (f.size > MAX_PDF) return toast('فایل بزرگ‌تر از ۵ مگابایت است.');
    use(f);
  };
  input.click();
}

// What is being typed survives the sheet closing by accident; «ثبت» clears it.
let draft = null;
const freshDraft = () => ({ day: today(), lab: '', file: null, vals: {}, units: {}, open: new Set() });

/*
  A ready list of tests by group (design 1 of three, 2026-12-24): only the ones on the sheet get a
  number; the less common ones are behind «n آزمایش دیگر». A unit in green can be tapped for the
  other one labs print. The clip keeps the sheet's PDF beside the numbers.
*/
function openEntry(redraw) {
  draft ||= freshDraft();
  const d = draft;
  const entry = k => ({ k, value: d.vals[k] || '', unit: d.units[k] ?? unitsOf(k)[0] });
  const filled = () => Object.keys(TESTS).filter(k => (d.vals[k] || '').trim());
  let saving = false;
  sheet.open(body => {
    const row = k => {
      const t = TESTS[k];
      const u = unitsOf(k), hide = !t.main && !d.vals[k] && !d.open.has(t.g);
      return `<label class="lb-erow" data-k="${k}"${hide ? ' hidden' : ''}><span class="n">${esc(t.fa)}<em hidden>این عدد ممکن نیست</em></span>
        ${t.text ? `<button type="button" class="lb-in" data-text aria-label="${esc(t.fa)}">${esc(TEXT_FA[d.vals[k]] || d.vals[k] || '')}</button><span></span>`
        : `<input class="lb-in" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${esc(d.vals[k] || '')}">
          ${u.length > 1 ? `<button type="button" class="lb-unit" data-unit>${esc(d.units[k] ?? u[0])}</button>` : `<small class="lb-unit">${esc(u[0])}</small>`}`}</label>`;
    };
    body.innerHTML = `
      <div class="sheet-head"><button class="icon-btn" data-clip>${CLIP}</button><h2>آزمایش تازه</h2>${closeBtn}</div>
      <div class="lb-when"><button type="button" data-day></button><input data-lab placeholder="آزمایشگاه" aria-label="آزمایشگاه" maxlength="80" autocomplete="off" value="${esc(d.lab)}"></div>
      ${GROUPS.filter(([g]) => g !== 'other').map(([g, name]) => {
        const ks = Object.keys(TESTS).filter(k => TESTS[k].g === g);
        const n = ks.filter(k => !TESTS[k].main && !d.vals[k]).length;
        return `<div class="lb-sec">${name}</div><div class="lb-list">${ks.sort((a, b) => !!TESTS[b].main - !!TESTS[a].main).map(row).join('')}</div>
          ${n && !d.open.has(g) ? `<button type="button" class="lb-more" data-more="${g}">${fa(n)} آزمایش دیگر ${CHEV}</button>` : ''}`;
      }).join('')}
      <div class="lb-foot"><button class="btn primary block big" data-save></button></div>`;
    const rowEl = k => body.querySelector(`[data-k="${k}"]`);
    const btn = body.querySelector('[data-save]');
    const paint = () => {
      const n = filled().length;
      btn.textContent = saving ? 'در حال ثبت…' : n ? `ثبت ${fa(n)} آزمایش` : 'ثبت';
      btn.disabled = !n || saving;
      body.querySelector('[data-day]').innerHTML = `${CAL}<span>${faDMY(d.day)}</span>`;
      const clip = body.querySelector('[data-clip]');
      clip.classList.toggle('lb-has', !!d.file);
      clip.setAttribute('aria-label', d.file ? 'فایل برگه: هست' : 'افزودن فایل PDF برگه');
    };
    // amber when out of the healthy range, a word under the name when impossible
    const judge = k => {
      const [r] = typedRows([entry(k)]);
      const el = rowEl(k);
      el.classList.toggle('bad', !!r?.bad);
      el.querySelector('em').hidden = !r?.bad;
      el.classList.toggle('off', !!r && !r.bad && ['high', 'low'].includes(status(r, sexOf())));
    };
    filled().forEach(judge);
    paint();
    body.querySelector('[data-close]').onclick = () => sheet.close();
    body.querySelector('[data-lab]').oninput = e => { d.lab = e.target.value; };
    body.querySelector('[data-day]').onclick = async () => { const day = await pickDay(d.day); if (day) { d.day = day; paint(); } };
    body.querySelector('[data-clip]').onclick = async () => {
      if (d.file && await choose(d.file.name, [{ value: 'keep', label: 'بماند' }, { value: 'drop', label: 'برداشتن فایل' }], 'keep') !== 'drop') return;
      if (d.file) { d.file = null; paint(); return; }
      choosePdf(f => { d.file = f; paint(); });
    };
    body.querySelectorAll('[data-more]').forEach(b => b.onclick = () => {
      d.open.add(b.dataset.more);
      body.querySelectorAll('.lb-erow[hidden]').forEach(el => { if (TESTS[el.dataset.k].g === b.dataset.more) el.hidden = false; });
      b.remove();
    });
    body.querySelectorAll('.lb-erow').forEach(el => {
      const k = el.dataset.k;
      const input = el.querySelector('input');
      if (input) {
        input.oninput = () => { d.vals[k] = input.value; el.classList.remove('bad', 'off'); el.querySelector('em').hidden = true; paint(); };
        input.onchange = () => { input.value = d.vals[k] = faDigits(input.value.trim()).replace(/^([۰-۹]+)\/([۰-۹]+)$/, '$1٫$2'); judge(k); };
        input.onkeydown = e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const all = [...body.querySelectorAll('.lb-erow:not([hidden]) input')];
          const next = all[all.indexOf(input) + 1];
          next ? next.focus() : input.blur();
        };
      }
      el.querySelector('[data-unit]')?.addEventListener('click', e => {
        e.preventDefault();
        const u = unitsOf(k);
        d.units[k] = u[(u.indexOf(d.units[k] ?? u[0]) + 1) % u.length];
        e.currentTarget.textContent = d.units[k];
        judge(k);
      });
      el.querySelector('[data-text]')?.addEventListener('click', async e => {
        e.preventDefault();
        const b = e.currentTarget;
        const v = await choose(TESTS[k].fa, [{ value: '', label: '-' }, ...['neg', 'trace', '+', '++', '+++', '++++'].map(x => ({ value: x, label: TEXT_FA[x] || x }))], d.vals[k] || '');
        if (v === null) return;
        d.vals[k] = v;
        b.textContent = TEXT_FA[v] || v;
        judge(k); paint();
      });
    });
    btn.onclick = async () => {
      const rows = typedRows(filled().map(entry));
      const bad = rows.filter(r => r.bad);
      if (bad.length) {
        bad.forEach(r => judge(r.k));
        rowEl(bad[0].k).scrollIntoView({ block: 'center' });
        return toast(`${TESTS[bad[0].k].fa}: این عدد ممکن نیست`);
      }
      const odd = rows.filter(r => r.why);
      if (odd.length && !await confirmBox(`${odd.map(r => esc(TESTS[r.k].fa)).join('، ')} با هم جور نیستند. درست نوشته‌ای؟`, 'بله، ثبت کن', 'نگاه می‌کنم')) return;
      saving = true; paint();
      const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const data = toSaved({ day: d.day, lab: d.lab.trim() }, rows);
      try {
        if (d.file) data.file = await store.uploadLabPdf(id, d.file);
      } catch (e) { saving = false; if (body.isConnected) paint(); return toast(e.message); }
      store.saveNote({ key: `lab:${id}`, kind: 'lab', data });
      draft = null;
      if (body.isConnected) sheet.close();
      toast('آزمایش ثبت شد');
      redraw();
    };
  }, { tall: true });
}

// The day the blood was taken; resolves to null when dismissed.
function pickDay(day) {
  return new Promise(resolve => {
    sheet.open(body => {
      const y = jParts(today()).y;
      body.innerHTML = `<div class="sheet-head"><span></span><h2>تاریخ آزمایش</h2>${closeBtn}</div>
        <form class="stack">${dateFields(day, Array.from({ length: 10 }, (_, i) => y - 9 + i))}<button class="btn primary block">تأیید</button></form>`;
      body.querySelector('[data-close]').onclick = () => sheet.close();
      body.querySelector('form').onsubmit = e => {
        e.preventDefault();
        const F = e.target.elements;
        const v = fromJalali(Number(F.jy.value), Number(F.jm.value), Number(F.jd.value));
        if (!v) return toast('این تاریخ در تقویم وجود ندارد.');
        if (v > today()) return toast('این تاریخ هنوز نیامده.');
        resolve(v);
        sheet.close();
      };
    }, { onClose: () => resolve(null) });
  });
}
