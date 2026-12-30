/*
  «انگیزه‌ها» in «من» ← «برای تو»: an event ahead with its countdown, a photo to look up to, a photo of before, a sentence. The page
  shows them all; one opens in a sheet (where the weight trend lands on the day of the event, how far they have come since the photo of
  before), and is changed or deleted from there. «امروز» shows one a day as a line (motivationLine).
*/
import * as store from '../data/store.js';
import { sortedWeights, projectWeight } from '../domain/stats.js';
import { fa, esc } from '../lib/fa.js';
import { today, addDays, diffDays, faDM, faDMY, jParts, fromJalali, J_MONTHS } from '../lib/dates.js';
import { sheet, toast, frame, confirmBox } from './dom.js';
import { ic, head, rk, act, acts, cta, btn, seg, fld, err, empty, paint } from './kit.js';

const KINDS = {
  event: { label: 'رویداد', long: 'رویداد پیش رو' },
  image: { label: 'عکس الهام', long: 'عکس الهام‌بخش' },
  before: { label: 'عکس قبل', long: 'عکس قبل از خودم' },
  quote: { label: 'جمله', long: 'جمله‌ی انگیزشی' },
};
const NEEDS_PHOTO = { image: true, before: true };

// What «امروز» goes through: upcoming events first (nearest first), then everything else, newest first.
// Events that have passed stay on their page but leave «امروز».
export function visible(list, t) {
  const events = list.filter(m => m.kind === 'event' && m.day && m.day >= t).sort((a, b) => (a.day < b.day ? -1 : 1));
  const rest = list.filter(m => m.kind !== 'event').sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return [...events, ...rest];
}

export const daysLeft = day => {
  const n = diffDays(day, today());
  return n < 0 ? 'گذشت' : n === 0 ? 'همین امروز!' : n === 1 ? 'فردا' : `${fa(n)} روز مانده`;
};

// One line about where the weight trend lands on the event day.
function projectionLine(day) {
  const p = store.profile();
  const sorted = sortedWeights(store.get().weights);
  const t = today();
  const n = diffDays(day, t);
  if (n < 1) return '';
  const pr = projectWeight(sorted, t, day);
  if (pr.base === null) return 'وزنت را ثبت کن تا ببینی آن روز کجا هستی.';
  if (pr.rate === null) return 'چند هفته وزن ثبت کن تا تخمین بزنم آن روز چند کیلو هستی.';
  if (n > 365) return '';
  const kg = Math.round(pr.kg * 2) / 2;
  const floorKg = p?.heightCm ? 18.5 * (p.heightCm / 100) ** 2 : 0;
  if (kg < floorKg) return 'با همین روند، تا آن روز خیلی جلو رفته‌ای.';
  const less = Math.round((pr.base - pr.kg) * 2) / 2;
  return pr.rate <= -0.05 && less >= 0.5
    ? `با همین روند، آن روز حدود <b>${fa(kg, 1)}</b> کیلو هستی؛ <b>${fa(less, 1)}</b> کیلو سبک‌تر از الان.`
    : `با روند فعلی، آن روز حدود <b>${fa(kg, 1)}</b> کیلو هستی. هنوز ${fa(n)} روز وقت داری روند را عوض کنی.`;
}

// For a "before" photo: how far you've come since the day it was taken.
function sinceLine(day) {
  const sorted = sortedWeights(store.get().weights);
  if (!day || sorted.length < 2) return '';
  let near = null;
  for (const w of sorted) if (Math.abs(diffDays(w.day, day)) <= 10 && (!near || Math.abs(diffDays(w.day, day)) < Math.abs(diffDays(near.day, day)))) near = w;
  const latest = sorted[sorted.length - 1];
  if (!near || near === latest || latest.day <= near.day) return '';
  const lost = Math.round((Number(near.kg) - Number(latest.kg)) * 2) / 2;
  return lost >= 0.5 ? `از آن روز <b>${fa(lost, 1)}</b> کیلو کم کرده‌ای.` : `آن روز ${fa(Number(near.kg), 1)} کیلو بودی.`;
}

// One line for «امروز», another of theirs each day: { id, text } or null.
export function motivationLine(n) {
  const v = visible(store.get().motivations || [], today());
  if (!v.length) return null;
  const m = v[n % v.length], name = m.title || KINDS[m.kind].long;
  return { id: m.id, text: m.kind === 'event' ? `${name}، ${daysLeft(m.day)}` : name };
}

/* ---------------- photos ---------------- */

const img = (path, cls = '') => {
  const url = store.imageUrl(path);
  return `<img class="${cls}" data-img="${esc(path)}" ${url ? `src="${esc(url)}"` : ''} alt="" decoding="async">`;
};
// Fill in photos whose signed URL wasn't cached yet, without redrawing the page.
function hydrateImages(root) {
  const paths = [...new Set([...root.querySelectorAll('img[data-img]:not([src])')].map(i => i.dataset.img))];
  if (!paths.length) return;
  store.loadImageUrls(paths).then(() => {
    document.querySelectorAll('img[data-img]:not([src])').forEach(i => {
      const u = store.imageUrl(i.dataset.img);
      if (u) i.src = u;
    });
  });
}

// Shrink photos before upload: phone cameras produce 4–12 MB files.
export async function shrink(file, max = 1280) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.82));
}

/* ---------------- the page ---------------- */

const mark = icon => icon.replace('<svg', '<svg class="k"');
function tile(m) {
  const photo = m.image_path ? img(m.image_path, 'bg') : '', name = esc(m.title || (m.kind === 'quote' ? '' : KINDS[m.kind].long));
  const box = (icon, inner) => `<button class="memo ${photo ? 'photo' : 'plate'}" ${act('open', { id: m.id })}>${photo}${mark(icon)}${inner}</button>`;
  if (m.kind === 'event') {
    const n = diffDays(m.day, today());
    return box(ic.cal, n > 1 ? `<span class="days">${fa(n)}</span><b>روز تا ${name}</b><small>${faDM(m.day)}</small>`
      : `<b>${name}</b><small>${n < 0 ? `${faDM(m.day)} · گذشت` : daysLeft(m.day)}</small>`);
  }
  if (m.kind === 'quote') return box(ic.quote, `<b>${name}</b>`);
  const since = m.kind === 'before' ? sinceLine(m.day) || (m.day ? faDMY(m.day) : '') : '';
  return box(ic.photo, `<b>${name}</b>${since ? `<small>${since}</small>` : ''}`);
}
export function motivesPage(r) {
  const t = today(), all = store.get().motivations || [];
  // upcoming events (nearest first), then the rest (newest first), then past events
  const list = [...visible(all, t), ...all.filter(m => m.kind === 'event' && !(m.day >= t)).sort((a, b) => (a.day < b.day ? 1 : -1))];
  const add = cta(`${ic.plus}انگیزه`, act('add'));
  r.innerHTML = `${head('انگیزه‌ها')}<div class="stack">${list.length ? `${add}<div class="cols">${list.map(tile).join('')}</div>`
    : empty(ic.heart, 'یک رویداد پیش رو (مثل یک عروسی)، عکس بدنی که دوست داری، عکسی از خودت یا یک جمله. در «امروز» هم می‌بینی‌اش.', add)}</div>`;
  hydrateImages(r);
  acts(r, { add: () => openEditor(), open: d => openMotivationView(d.id) });
}

/* ---------------- one of them ---------------- */

export function openMotivationView(id) {
  let off = () => {};
  sheet.open(el => {
    const draw = () => {
      const m = store.get().motivations.find(x => x.id === id);
      if (!m) return;
      const photo = m.image_path ? img(m.image_path, 'mot-full') : '', name = esc(m.title || ''), n = m.day ? diffDays(m.day, today()) : null;
      const extra = m.kind === 'event' ? projectionLine(m.day) : m.kind === 'before' ? sinceLine(m.day) : '';
      const top = m.kind === 'quote' ? `<p class="qt">${name}</p>`
        : m.kind === 'event' ? `<div class="now-n mid-n">${n > 1 ? `<b>${fa(n)}</b><span>روز تا ${name}</span>` : `<b>${daysLeft(m.day)}</b>`}</div><p class="sub2 c">${n > 1 ? '' : `${name} · `}${faDMY(m.day)}</p>`
          : `${name ? `<h3 class="c">${name}</h3>` : ''}${m.kind === 'before' && m.day ? `<p class="sub2 c">${faDMY(m.day)}</p>` : ''}`;
      paint(el, frame(m.kind === 'event' && m.day < today() ? KINDS.event.label : KINDS[m.kind].long, `${photo}${top}${extra ? `<p class="txt">${extra}</p>` : ''}${m.note ? `<p class="txt mutd">${esc(m.note)}</p>` : ''}`, '', { end: rk(ic.pen, 'ویرایش', act('edit')) }));
      hydrateImages(el);
      acts(el, { edit: () => openEditor(m) });
    };
    draw();
    off = store.subscribe(draw); // changed in the sheet above it
  }, { onClose: () => off() });
}

/* ---------------- a new one, or changing one ---------------- */

const pickOne = (label, name, options, value) => `<label class="f"><span>${label}</span><select name="${name}" aria-label="${label}">${options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
function dateFields(day, years) {
  const j = jParts(day);
  if (!years.includes(j.y)) years = [...years, j.y].sort();
  return `<div class="two3 date3">${pickOne('روز', 'jd', Array.from({ length: 31 }, (_, i) => [i + 1, fa(i + 1)]), j.d)}${pickOne('ماه', 'jm', J_MONTHS.map((n, i) => [i + 1, n]), j.m)}${pickOne('سال', 'jy', years.map(y => [y, fa(y).replace(/٬/g, '')]), j.y)}</div>`;
}

export function openEditor(old = null) {
  const d = old ? { ...old } : { kind: 'event', title: '', note: '', day: null, image_path: null };
  let blob = null, preview = null; // a newly picked photo, not uploaded yet
  let noPhoto = false, bad = '', busy = false;

  sheet.open((el, ctx) => {
    const val = n => el.querySelector(`[name=${n}]`)?.value;
    // what is in the fields now; false: a day the calendar does not have
    const read = () => {
      d.title = val('title') ?? d.title;
      d.note = val('note') ?? d.note;
      if (val('jy') === undefined) return true;
      const day = fromJalali(Number(val('jy')), Number(val('jm')), Number(val('jd')));
      if (day) d.day = day;
      return !!day;
    };
    const photoField = () => {
      const has = !!blob || (!noPhoto && !!d.image_path), need = NEEDS_PHOTO[d.kind];
      return `<div class="f${bad === 'photo' ? ' bad' : ''}"><span>عکس${need ? '' : ' · اختیاری'}</span><div class="row photo-in"><label class="plate shotp wide1 grow">${
        blob ? `<img src="${preview}" alt="">` : has ? img(d.image_path) : ic.photo}<input type="file" accept="image/*" class="unseen" data-file aria-label="${has ? 'عوض کردن عکس' : 'انتخاب عکس'}"></label>${
        has && !need ? '<button type="button" class="chip" data-act="nophoto">بدون عکس</button>' : ''}</div>${bad === 'photo' ? err('یک عکس انتخاب کن.') : ''}</div>`;
    };
    const draw = () => {
      const t = today(), cy = jParts(t).y, k = d.kind, title = d.title || '';
      const date = k === 'event' || k === 'before' ? `${dateFields(d.day || (k === 'event' ? addDays(t, 30) : t), k === 'event' ? [cy, cy + 1, cy + 2] : [cy - 3, cy - 2, cy - 1, cy])}${bad.startsWith('این تاریخ') || bad.startsWith('تاریخ') ? err(bad) : ''}` : '';
      paint(el, frame(old ? 'ویرایش انگیزه' : 'انگیزه‌ی تازه', `${old ? '' : seg('kind', Object.entries(KINDS).map(([v, x]) => [v, x.label]), k, 'نوع')}${
        k === 'event' ? `${fld('چه رویدادی؟', 'title', title, { ph: 'مثلاً عروسی پسرخاله', bad: bad === 'title' ? 'بنویس چه رویدادی است.' : '' })}${date}${photoField()}${fld('چرا برایت مهم است؟', 'note', d.note || '', { ph: 'مثلاً می‌خواهم کت‌وشلوار سایز کوچک‌تر بپوشم', opt: 'اختیاری', area: true })}`
          : k === 'quote' ? fld('جمله', 'title', title, { ph: 'مثلاً: می‌خواهم با بچه‌ها فوتبال بازی کنم و کم نیاورم', area: true, bad: bad === 'title' ? 'جمله را بنویس.' : '' })
            : `${photoField()}${fld('عنوان', 'title', title, { ph: k === 'before' ? 'مثلاً شروع راه' : 'مثلاً بدنی که می‌خواهم', opt: 'اختیاری' })}${date}`}${
        bad.startsWith('up:') ? err(esc(bad.slice(3))) : ''}`,
      cta(busy ? 'در حال آپلود عکس…' : 'ذخیره', act('save'), busy), { end: old ? rk(ic.trash, 'حذف', act('del')) : '' }));
      hydrateImages(el);
      el.querySelector('[data-file]')?.addEventListener('change', async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        read();
        try {
          blob = await shrink(f);
          if (preview) URL.revokeObjectURL(preview);
          preview = URL.createObjectURL(blob);
          noPhoto = false; bad = '';
          draw();
        } catch { toast('این عکس باز نشد؛ عکس دیگری انتخاب کن'); }
      });
    };
    const fail = what => { bad = what; draw(); el.querySelector('.err')?.scrollIntoView({ block: 'center' }); };
    acts(el, {
      kind: b => { if (b.v === d.kind) return; read(); d.kind = b.v; d.day = null; bad = ''; draw(); },
      nophoto: () => { read(); blob = null; preview = null; noPhoto = true; draw(); },
      del: async () => {
        if (!(await confirmBox('این انگیزه حذف شود؟', 'حذف'))) return;
        store.deleteMotivation(d.id);
        sheet.closeAll();
        toast('حذف شد');
      },
      save: async () => {
        const real = read();
        bad = '';
        d.title = (d.title || '').trim(); d.note = (d.note || '').trim();
        if ((d.kind === 'event' || d.kind === 'quote') && !d.title) return fail('title');
        if (d.kind === 'event' || d.kind === 'before') {
          if (!real) return fail('این تاریخ در تقویم وجود ندارد.');
          if (d.kind === 'event' && d.day < today() && d.day !== old?.day) return fail('این تاریخ گذشته است.');
          if (d.kind === 'before' && d.day > today()) return fail('تاریخ عکس نمی‌تواند در آینده باشد.');
        } else d.day = null;
        if (NEEDS_PHOTO[d.kind] && !blob && (noPhoto || !d.image_path)) return fail('photo');
        let path = d.kind === 'quote' || noPhoto ? null : d.image_path;
        if (blob && d.kind !== 'quote') {
          busy = true; draw();
          try { path = await store.uploadImage(blob); } catch (x) { busy = false; return fail(`up:${x.message}`); }
          // closed meanwhile, and told «ذخیره نشد»: it waits as it was for «برگردان»
          if (!sheet.has(ctx)) { busy = false; d.image_path = path; blob = null; draw(); return; }
        }
        if (preview) URL.revokeObjectURL(preview);
        store.saveMotivation({ ...d, note: d.kind === 'event' ? d.note : '', image_path: path });
        sheet.close(ctx);
        toast('ذخیره شد');
      },
    });
    draw();
  }, { tall: true, form: true });
}
