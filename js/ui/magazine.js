/*
  «مجله» (#/mag, a tile in «بیشتر»): a fixed set of articles, the same for every member, shipped with
  the app (js/data/articles.js). No AI call and no server since 2026-12-22: until then an Edge Function
  wrote one a week through the API. The only thing kept per member is which ones they opened: a small
  note of kind 'mag' under 'mag:<article id>' in ai_notes, so it follows them to their other devices.
  A new set shows one card on «امروز» until they open the magazine or swipe the card away.
*/
import * as store from '../data/store.js';
import { ARTICLES, CATS, EVIDENCE, SET } from '../data/articles.js';
import { md } from '../ai/hooshvareh.js';
import { fa, esc } from '../lib/fa.js';
import { sheet, icon } from './dom.js';
import { dismissed, dismiss } from './notices.js';

const noteKey = id => `mag:${id}`;
const isRead = a => !!store.note(noteKey(a.id));
const meta = a => `${CATS[a.category]} · ${fa(a.minutes)} دقیقه`;

/* ---------------- Today: a new set ---------------- */

// the first article of the newest set they have not opened: { id, title } or null
export const magLine = () => ARTICLES.find(a => a.added === SET && !isRead(a)) || null;

export function magCard() {
  const set = ARTICLES.filter(a => a.added === SET);
  if (dismissed('mag', SET) || set.some(isRead)) return '';
  return `<button class="card mag-teaser" data-mag-open>
    <small class="mag-meta">مجله</small>
    <b>${fa(set.length)} مقاله‌ی تازه</b>
  </button>`;
}

export function bindMag(root) {
  const card = root.querySelector('[data-mag-open]');
  if (!card) return;
  card.addEventListener('click', e => {
    if (card.dataset.swiped) { e.preventDefault(); return; }
    location.hash = '#/mag';
  });
  bindSwipeAway(card, () => dismiss('mag', SET));
}

// Drag the teaser to the right and it slides off and fades.
function bindSwipeAway(el, onGone) {
  let x0 = null, y0 = 0, dx = 0, t0 = 0, dragging = false;
  el.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button > 0) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; t0 = Date.now(); dragging = false;
  });
  el.addEventListener('pointermove', e => {
    if (x0 === null) return;
    const d = e.clientX - x0;
    if (!dragging) {
      if (Math.abs(e.clientY - y0) > Math.abs(d) && Math.abs(e.clientY - y0) > 8) { x0 = null; return; }
      if (d < 8) return;
      dragging = true;
      el.setPointerCapture(e.pointerId);
      el.style.transition = 'none';
    }
    dx = Math.max(0, d);
    el.style.transform = `translateX(${dx}px)`;
    el.style.opacity = String(Math.max(0, 1 - dx / el.offsetWidth));
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null;
    if (!dragging) return;
    el.dataset.swiped = '1';
    setTimeout(() => delete el.dataset.swiped, 50);
    el.style.transition = '';
    const fast = dx / Math.max(1, Date.now() - t0) > 0.5 && dx > 40;
    if (!fast && dx < el.offsetWidth * 0.35) { el.style.transform = ''; el.style.opacity = ''; return; }
    onGone();
    el.style.transform = `translateX(${el.offsetWidth}px)`;
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    setTimeout(() => {
      el.style.transition = 'height .22s ease, margin .22s ease, padding .22s ease';
      el.style.height = `${el.offsetHeight}px`;
      el.style.overflow = 'hidden';
      requestAnimationFrame(() => { el.style.height = '0'; el.style.margin = '0'; el.style.paddingBlock = '0'; });
      setTimeout(() => el.remove(), 240);
    }, 220);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

/* ---------------- the page ---------------- */

export function renderMagazine(root) {
  dismiss('mag', SET);
  root.innerHTML = `
    <header class="page-head mag-head">
      <button class="link small mag-back" data-back>${icon.chevR} بیشتر</button>
      <h1>مجله</h1>
    </header>
    ${ARTICLES.map(a => `<button class="card mag-item${isRead(a) ? '' : ' unread'}" data-open="${a.id}">
      <small class="mag-meta">${meta(a)}</small>
      <b>${esc(a.title)}</b>
      ${isRead(a) ? '' : `<span class="muted small">${esc(a.summary)}</span>`}
    </button>`).join('')}`;
  root.querySelector('[data-back]').onclick = () => location.replace('#/tools');
  root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openArticle(ARTICLES.find(a => a.id === b.dataset.open)));
}

function openArticle(a) {
  if (!isRead(a)) store.saveNote({ key: noteKey(a.id), kind: 'mag', text: a.title, data: { read: true } });
  sheet.open(body => {
    body.innerHTML = `
      <div class="sheet-head"><h2>مجله</h2><button class="icon-btn" data-close aria-label="بستن">${icon.close}</button></div>
      <article class="mag-article">
        <small class="mag-meta">${meta(a)} · <span class="mag-ev ${a.evidence}">${EVIDENCE[a.evidence]}</span></small>
        <h2>${esc(a.title)}</h2>
        <p class="mag-lede">${esc(a.summary)}</p>
        <div class="ai-text mag-body">${md(a.body, { headings: true })}</div>
        <div class="mag-points"><b>خلاصه در سه خط</b><ul>${a.key_points.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>
        <div class="mag-points"><b>این هفته امتحان کن</b><p>${esc(a.try_this)}</p></div>
        <div class="mag-sources">
          <b>منابع</b>
          <ol>${a.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" dir="auto">${esc(s.title)}</a><small class="muted" dir="auto">${esc(s.publisher)}</small></li>`).join('')}</ol>
          <p class="muted small">این مقاله با هوش مصنوعی و از روی همین منابع نوشته شده است؛ جای توصیه‌ی پزشک یا متخصص تغذیه را نمی‌گیرد.</p>
        </div>
      </article>`;
    body.querySelector('[data-close]').onclick = () => sheet.close();
  }, { tall: true });
}
