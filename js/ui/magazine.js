/*
  «مجله» in «من» ← «برای تو»: a fixed set of articles, the same for every member, shipped with
  the app (js/data/articles.js). No AI call and no server since 2026-12-22: until then an Edge Function
  wrote one a week through the API. The only thing kept per member is which ones they opened: a small
  note of kind 'mag' under 'mag:<article id>' in ai_notes, so it follows them to their other devices.
  «امروز» offers the first article of the newest set they have not opened (magLine).
*/
import * as store from '../data/store.js';
import { ARTICLES, CATS, EVIDENCE, SET } from '../data/articles.js';
import { md } from '../ai/hooshvareh.js';
import { fa, esc } from '../lib/fa.js';
import { ic, head, go } from './kit.js';

const noteKey = id => `mag:${id}`;
const isRead = a => !!store.note(noteKey(a.id));
const meta = a => `${CATS[a.category]} · ${fa(a.minutes)} دقیقه`;

// the first article of the newest set they have not opened: { id, title } or null
export const magLine = () => ARTICLES.find(a => a.added === SET && !isRead(a)) || null;

export function magPage(r) {
  r.innerHTML = `${head('مجله')}<div class="list one-col rec">${ARTICLES.map(a => {
    const was = isRead(a);
    return `<button class="lrow art${was ? '' : ' unread'}" ${go(`article/${a.id}`)}><span class="grow"><small>${meta(a)}${was ? '' : '<span class="unseen"> · نخوانده</span>'}</small>${was ? esc(a.title) : `<b>${esc(a.title)}</b><small>${esc(a.summary)}</small>`}</span><span class="go">${ic.l}</span></button>`;
  }).join('')}</div>`;
}

export function articlePage(r, id, fresh) {
  const a = ARTICLES.find(x => x.id === id);
  if (!a) { magPage(r); return; }
  if (!fresh && r.querySelector('.read')) return; // nothing in it changes while it is read
  r.innerHTML = `${head('مجله')}<article class="read one-col"><p class="sub2">${meta(a)} · ${EVIDENCE[a.evidence]}</p><h2>${esc(a.title)}</h2><p class="lede">${esc(a.summary)}</p>${md(a.body, { headings: true })}
    <div class="box gist"><h3>خلاصه در سه خط</h3><ul>${a.key_points.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div><h3>این هفته امتحان کن</h3><p>${esc(a.try_this)}</p>
    <h3>منابع</h3><ol class="src">${a.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><bdi dir="ltr">${esc(s.title)}</bdi></a><small><bdi dir="ltr">${esc(s.publisher)}</bdi></small></li>`).join('')}</ol>
    <p class="sub2 by">این مقاله با هوش مصنوعی و از روی همین منابع نوشته شده است؛ جای توصیه‌ی پزشک یا متخصص تغذیه را نمی‌گیرد.</p></article>`;
  if (!isRead(a)) store.saveNote({ key: noteKey(a.id), kind: 'mag', text: a.title, data: { read: true } });
}
