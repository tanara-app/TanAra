/*
  An hour of the day, by keys: pickTime('08:00') → '08:30', or null when left. The minutes go by five, and stay as they are until touched.
*/
import { fa } from '../lib/fa.js';
import { sheet, frame, say } from './dom.js';
import { ic, act, acts, paint, cta } from './kit.js';

export const pickTime = (value = '08:00', title = 'ساعت') => new Promise(resolve => {
  let [h, m] = value.split(':').map(Number), done = null;
  const two = n => String(n).padStart(2, '0'), z = n => fa(n).padStart(2, '۰');
  const col = (k, v, l) => `<div class="tcol"><button class="key step" ${act('by', { k, by: 1 })} aria-label="${l} بیشتر">${ic.plus}</button><b>${z(v)}</b><button class="key step" ${act('by', { k, by: -1 })} aria-label="${l} کمتر">${ic.minus}</button></div>`;
  sheet.open(el => {
    const draw = () => paint(el, frame(title, `<div class="timep" dir="ltr">${col('h', h, 'ساعت')}<b>:</b>${col('m', m, 'دقیقه')}</div>`, cta('تأیید', act('ok'))));
    acts(el, {
      by: d => {
        const by = Number(d.by);
        if (d.k === 'h') h = (h + by + 24) % 24; else m = (by > 0 ? Math.floor(m / 5) * 5 + 5 : Math.ceil(m / 5) * 5 - 5 + 60) % 60;
        draw();
        say(`${two(h)}:${two(m)}`);
      },
      ok: () => { done = `${two(h)}:${two(m)}`; sheet.close(); },
    });
    draw();
  }, { onClose: () => resolve(done) });
});
