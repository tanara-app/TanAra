/*
  The day the goal weight is reached deserves more than a note: a full screen with confetti, what
  it took in their own numbers, and Heimerdinger celebrating. Once per goal, kept in the profile
  (goalCelebrated) so another device doesn't repeat it; a new goal can be celebrated again. Not
  with a possible eating-disorder history (see celebrationDue): a party about the scale is the
  last thing that helps. The quiet note on «امروز» and the step to maintenance stay as they were.
*/
import * as store from '../data/store.js';
import { celebrationDue } from '../domain/phase.js';
import { sortedWeights } from '../domain/stats.js';
import { today, diffDays } from '../lib/dates.js';
import { fa } from '../lib/fa.js';
import { sheet } from './dom.js';
import { act, acts, btn, cta, ringDial } from './kit.js';
import { face, mascotOn, celebrateSound } from './mascot.js';
import { toMaintenance } from './phase.js';

// Silver paper and the light of the colour they use. Lying still for whoever asked their phone for less motion …
const PAPER = ['#e4e8eb', 'var(--glow1)', '#8b939c', 'var(--ico)'];
const still = () => `<svg class="conf" viewBox="0 0 375 420" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => {
  const x = 8 + (i * 73) % 352, y = 12 + (i * 131) % 286;
  return `<rect x="${x}" y="${y}" width="${5 + i % 3 * 2}" height="${9 + i % 4}" rx="2" transform="rotate(${i * 47} ${x} ${y})" fill="${PAPER[i % 4]}" opacity="${0.45 + i % 3 * 0.2}"/>`;
}).join('')}</svg>`;
// … and falling for a few seconds for the rest. Plain canvas, so it needs nothing from outside.
function confetti(canvas) {
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  const COLORS = PAPER.map(c => (c.startsWith('var') ? css.getPropertyValue(c.slice(4, -1)).trim() || '#e4e8eb' : c));
  const size = () => {
    const r = window.devicePixelRatio || 1;
    canvas.width = innerWidth * r; canvas.height = innerHeight * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
  };
  size();
  const bits = Array.from({ length: 130 }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.9,
    w: 6 + Math.random() * 6, h: 9 + Math.random() * 7,
    fall: 1.6 + Math.random() * 2.6, sway: Math.random() * 6.28, spin: Math.random() * 6.28, turn: 0.04 + Math.random() * 0.12,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }));
  const end = Date.now() + 5500;
  (function frame() {
    if (!canvas.isConnected) return;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const going = Date.now() < end;
    let left = false;
    for (const b of bits) {
      b.y += b.fall; b.sway += 0.03; b.spin += b.turn;
      if (b.y > innerHeight + 20) { if (!going) continue; b.y = -20; b.x = Math.random() * innerWidth; }
      left = true;
      ctx.save();
      ctx.translate(b.x + Math.sin(b.sway) * 18, b.y);
      ctx.rotate(b.spin);
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2 * Math.abs(Math.cos(b.spin)), b.w, b.h * Math.abs(Math.cos(b.spin)));
      ctx.restore();
    }
    if (left) requestAnimationFrame(frame); else canvas.remove();
  })();
}

function show(p, reached) {
  const s = store.get();
  const t = today();
  const first = sortedWeights(s.weights)[0];
  const lost = Number(first.kg) - reached.avg;
  const days = diffDays(t, first.day);
  const logged = new Set(s.entries.map(e => e.day)).size;
  const calm = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
  const fact = (n, d, t) => (n > 0 ? `<div><b>${fa(n, d)}</b><small>${t}</small></div>` : '');
  sheet.open(el => {
    el.innerHTML = `<div class="fill">${calm ? still() : '<canvas class="conf falls" aria-hidden="true"></canvas>'}
        <div>${ringDial(0.9999, mascotOn() ? `<img src="${face('party')}" alt="" width="150" height="150">` : `<b>${fa(p.goalKg, 1)}</b><span>کیلو</span>`, 'mid2 pt', 60)}</div>
        <h1>رسیدی!</h1>
        <p class="txt">وزن هدفت ${fa(p.goalKg, 1)} کیلو بود و الان میانگین وزنت ${fa(reached.avg, 1)} کیلو است.</p>
        <div class="facts wide1">${fact(lost, 1, 'کیلو کمتر')}${fact(days, 0, 'روز راه')}${fact(logged, 0, 'روز ثبت')}</div>
        <p class="sub2">این کار خودت بود؛ روز به روز و وعده به وعده. حالا مرحله‌ی بعد نگه داشتن همین وزن است.</p></div>
      <div class="stack">${cta('برویم سراغ نگه داشتنش', act('keep'))}${btn('فعلاً فقط جشن بگیریم', 'data-close', 'flat')}</div>`;
    acts(el, { keep: () => sheet.closeThen(toMaintenance) });
    if (!calm) confetti(el.querySelector('canvas'));
  }, { full: 'party' });
  celebrateSound();
}

// Called after every draw. It waits for a form to close, since the weigh-in that gets them there
// is usually saved from one; a typed field holds it back until the next draw.
let timer = 0;
export function maybeCelebrate() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const p = store.profile();
    const reached = p && celebrationDue(p, sortedWeights(store.get().weights), today());
    if (!reached || sheet.isOpen || document.body.classList.contains('kb')) return;
    store.saveProfile({ ...p, goalCelebrated: Number(p.goalKg) });
    show(p, reached);
  }, 1000);
}
