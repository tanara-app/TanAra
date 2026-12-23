// Hooshvareh outside the chat: a plan for an occasion coming up.
// Each result is saved as an ai_note, so it syncs and the chat knows what was said.
import * as store from '../data/store.js';
import { ask, aiAvailable, md, sparkle } from '../ai/hooshvareh.js';
import { today, faDM } from '../lib/dates.js';
import { esc, fa } from '../lib/fa.js';
import { toast } from './dom.js';
import { upcoming } from '../domain/occasions.js';
import { dismissed, dismiss } from './notices.js';

const busy = new Set();   // note keys being generated right now

async function generate(key, kind, mode, input, toNote, refresh) {
  if (busy.has(key)) return;
  busy.add(key);
  refresh();
  try {
    const r = await ask(mode, input);
    store.saveNote({ key, kind, ...toNote(r) });
  } catch (e) {
    toast(e.message);
  } finally {
    busy.delete(key);
    refresh();
  }
}

const head = title => `<div class="ai-card-h"><span class="ai-mark">${sparkle(16)}</span><b>${title}</b></div>`;
const thinking = text => `<p class="muted small ai-wait"><span class="typing"><i></i><i></i><i></i></span> ${text}</p>`;

/* ---------------- Today: an occasion coming up ---------------- */

export function occasionCard() {
  if (!aiAvailable()) return '';
  const o = upcoming(today(), store.get().motivations)[0];
  if (!o || dismissed('occasion', o.key)) return '';
  const key = `occasion:${o.key}`;
  const n = store.note(key);
  const when = o.inDays === 0 ? 'امروز است' : o.inDays === 1 ? 'فردا است' : `${fa(o.inDays)} روز دیگر است (${faDM(o.day)})`;
  return `<section class="card ai-card" data-occasion="${esc(o.key)}">
    ${head(`${esc(o.name)} ${when}`)}
    ${busy.has(key) ? thinking('دارم برایش برنامه می‌چینم…')
      : n ? `<div class="ai-text">${md(n.text)}</div><button class="link small" data-occ-done>باشه</button>`
      : `<p class="muted small">مهمانی‌ها و مناسبت‌ها جایی‌اند که برنامه بیشتر از همه به هم می‌خورد. با چند جمله‌ی «اگر این شد، این کار را می‌کنم» از قبل آماده باش.</p>
        <div class="row gap"><button class="btn sm" data-occ-plan>برنامه‌ی هوشواره</button><button class="btn ghost sm" data-occ-done>لازم نیست</button></div>`}
  </section>`;
}

export function bindOccasion(root, refresh) {
  const card = root.querySelector('[data-occasion]');
  if (!card) return;
  const o = upcoming(today(), store.get().motivations).find(x => x.key === card.dataset.occasion);
  card.querySelector('[data-occ-plan]')?.addEventListener('click', () =>
    generate(`occasion:${o.key}`, 'occasion', 'occasion', { name: o.name, day: o.day, inDays: o.inDays, days: o.days }, r => ({ text: r.text }), refresh));
  card.querySelector('[data-occ-done]')?.addEventListener('click', () => { dismiss('occasion', o.key); card.remove(); });
}
