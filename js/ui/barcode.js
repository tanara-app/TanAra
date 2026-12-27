/*
  Scanning a packaged food's barcode, and filling a food form from it.

  The camera is read with the browser's BarcodeDetector (Android Chrome has one); where it
  is missing (iPhone) a ZXing WebAssembly polyfill is loaded from the CDN on first use.
  The product is looked up on Open Food Facts; when it isn't there (most Iranian brands
  aren't) they type the pack's numbers, or give a photo of the label to the assistant they
  connected (MCP): the app itself reads no photos (2026-12-24).
*/
import { validBarcode, offFood } from '../domain/barcode.js';
import { GRAM } from '../data/seedFoods.js';
import { esc, fa, faDigits } from '../lib/fa.js';
import { sheet } from './dom.js';
import { ic, err } from './kit.js';

const POLYFILL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.0.8/dist/es/ponyfill.js';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

let detector = null;
async function getDetector() {
  if (detector) return detector;
  let D = globalThis.BarcodeDetector;
  if (!D || !(await D.getSupportedFormats?.().catch(() => []))?.includes('ean_13')) D = (await import(POLYFILL)).BarcodeDetector;
  return (detector = new D({ formats: FORMATS }));
}

/*
  The camera over the whole screen. Resolves to the barcode's digits, or null when closed.
  The digits can also be typed (no camera, permission refused, a worn label).
*/
export function scanBarcode() {
  return new Promise(resolve => {
    let stream = null, done = false, timer = 0, code = null, box = null;
    const stop = () => { done = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); resolve(code); };
    const finish = c => { if (done) return; code = c; sheet.close(); };
    sheet.open(el => {
      box = el;
      el.innerHTML = `<div class="cam"><video playsinline muted autoplay></video></div><div class="scanh"><button type="button" class="key round" data-close aria-label="بستن">${ic.x}</button></div>
        <form class="scanf stack" novalidate><p class="txt c" data-say>بارکد را داخل کادر بگیر</p>
          <div class="row" style="gap:10px"><input class="in grow" name="code" inputmode="numeric" dir="ltr" autocomplete="off" aria-label="عددهای زیر بارکد" placeholder="عددهای زیر بارکد"><button class="cta" style="width:76px;min-height:52px">برو</button></div><div data-err></div></form>`;
      el.querySelector('form').onsubmit = e => {
        e.preventDefault();
        // Persian / Arabic digits too; kept as text, since a leading zero matters
        const c = e.target.elements.code.value.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
        if (validBarcode(c)) finish(c); else el.querySelector('[data-err]').innerHTML = err('این عدد بارکد درستی نیست');
      };
      el.querySelector('form').oninput = () => { el.querySelector('[data-err]').innerHTML = ''; };
    }, { full: 'scan', onClose: stop });
    const video = box.querySelector('video');

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        if (done) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream;
        await video.play().catch(() => {});
        const det = await getDetector();
        const tick = async () => {
          if (done) return;
          try {
            if (video.readyState >= 2) {
              const hit = (await det.detect(video)).find(b => validBarcode(b.rawValue));
              if (hit) { navigator.vibrate?.(60); return finish(hit.rawValue); }
            }
          } catch { /* a frame that can't be read: try the next one */ }
          timer = setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        if (done) return;
        box.querySelector('.cam').remove();
        box.querySelector('[data-say]').textContent = e?.name === 'NotAllowedError'
          ? 'اجازه‌ی دوربین داده نشد؛ عددهای زیر بارکد را بنویس'
          : 'دوربین باز نشد؛ عددهای زیر بارکد را بنویس';
        box.querySelector('input').focus();
      }
    })();
  });
}

// Open Food Facts: the product, or null when it isn't there. Throws when offline / unreachable.
export async function lookupBarcode(code) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_fa,generic_name,brands,nutriments,product_quantity,categories_tags`, { signal: ctl.signal });
    if (res.status === 404) return null;
    const j = await res.json();
    return j.status === 1 ? j.product : null;
  } finally { clearTimeout(t); }
}

// A note box under the name field of a food form that came from a barcode.
export const barcodeBox = code => `<div data-bc><p class="sub2">بارکد <bdi>${esc(faDigits(code))}</bdi> <span data-bc-msg>· دارم دنبالش می‌گردم…</span></p></div>`;

/*
  Looks the code up and fills the form (name if empty, unit, weight, kcal, protein, and
  category / veg where the form has them). When the product or its numbers aren't found,
  says what to do instead. onFill(food) hears every fill (a form
  without a category field can keep the product's category that way).
*/
export async function fillFromBarcode(root, F, units, code, onFill) {
  const box = root.querySelector('[data-bc]');
  const msg = box.querySelector('[data-bc-msg]');
  const fill = (f, src) => {
    if (!box.isConnected) return;
    if (f.name && !F.name.value.trim()) F.name.value = f.name;
    units.set({ unit: f.unit, grams: f.unit === GRAM ? 1 : f.grams, kcal: f.kcal, protein: f.protein }, { exact: true });
    if (F.category && f.category && f.category !== 'other') { F.category.value = f.category; F.category.dispatchEvent(new Event('change')); }
    if (f.is_veg) F.veg.checked = true;
    onFill?.(f);
    msg.textContent = `· ${src}: هر ۱۰۰ گرم ${fa(f.kcal100)} کالری، ${fa(f.protein100, 1)} گرم پروتئین. با برچسب بسته چک کن.`;
  };
  // not found: the numbers are on the pack; the assistant they connected (MCP) can read them off a photo
  const notFound = text => {
    msg.textContent = `· ${text} عددهای روی بسته را بنویس، یا عکس برچسب را به دستیار وصل‌شده‌ات بده.`;
  };

  let p;
  try { p = await lookupBarcode(code); } catch { return notFound('بانک جهانی محصولات در دسترس نبود.'); }
  const f = offFood(p);
  if (f) return fill(f, 'از Open Food Facts');
  if (p) {
    const named = offFood({ ...p, nutriments: { 'energy-kcal_100g': 0 } })?.name;
    if (named && !F.name.value.trim()) F.name.value = named;
  }
  notFound(p ? 'پیدا شد ولی کالری‌اش ثبت نشده.' : 'این محصول در بانک جهانی محصولات نیست.');
}
