/*
  «جوایز» in «من» ← «برای تو»: every reward of js/domain/rewards.js as one row (its dial, its goal, how far it is), and a page of its
  own: a picture, the days left with one mark a day, what is saving a run, picking it, trying it, and its rules behind «؟» (goalRules
  in domain/rewards.js), so everyone knows what counts (the owner's request, 2026-11-20). A finish is then worn from «ظاهر», a
  companion picked in «همراه» (settings), and the game is played from its own page here (the redesign, REDESIGN-2.md).
  Earned rewards are written down in profile.data.rewards the first time they are seen.
*/
import { pausedDays } from '../domain/pause.js';
import * as store from '../data/store.js';
import { sheet, toast, frame } from './dom.js';
import { ic, head, rk, go, act, acts, cta, btn, ringDial } from './kit.js';
import { fa } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { progress, goalText, goalRules, rewardOf, pick, activeKey, REWARDS } from '../domain/rewards.js';
import { getFinish, setFinish } from './theme.js';
import { ttArt } from './ttArt.js';
import { tasteLines, sayAloud, hush } from './mascot.js';

/*
  Trying a reward before it is earned (the owner's request, 2026-11-20): a finish is worn for two
  minutes, the game is played for two minutes, a companion says a few of its lines when tapped. The
  finish and the game can each be tried once a day on this device, so the trial never stands in for
  the reward; the companion as often as they like.
*/
const TRIAL_MS = 2 * 60 * 1000;
const TRIED = 'tanara:trial:day';        // { day, keys: [...] }: tried today
const WEARING = 'tanara:trial:finish';   // { key, until, prev }: a finish being tried, and the one to go back to
const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const writeJson = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { /* private mode */ } };
const triedToday = key => { const t = readJson(TRIED); return t?.day === today() && t.keys.includes(key); };
function markTried(key) {
  const t = readJson(TRIED);
  writeJson(TRIED, { day: today(), keys: [...(t?.day === today() ? t.keys : []), key] });
}

let wearTimer = 0;
function endWear(quiet = false) {
  const w = readJson(WEARING);
  clearTimeout(wearTimer);
  if (!w) return;
  writeJson(WEARING, null);
  if (getFinish() === w.key) setFinish(w.prev && store.profile()?.rewards?.[w.prev] ? w.prev : null);
  if (!quiet) toast(`امتحان ${rewardOf(w.key)?.name || ''} تمام شد`);
}
// true while a finish is being tried; its end is (re)scheduled
function watchWear(quiet = false) {
  const w = readJson(WEARING);
  clearTimeout(wearTimer);
  if (!w) return false;
  const left = w.until - Date.now();
  if (left <= 0) { endWear(quiet); return false; }
  wearTimer = setTimeout(() => endWear(), left);
  return true;
}
// a phone may sleep through the timer: look again when the app comes back
document.addEventListener('visibilitychange', () => { if (!document.hidden) watchWear(); });
function wear(key) {
  markTried(key);
  writeJson(WEARING, { key, until: Date.now() + TRIAL_MS, prev: readJson(WEARING)?.prev ?? getFinish() });
  setFinish(key);
  watchWear();
  toast(`${rewardOf(key).name} تا ۲ دقیقه روشن است`);
}

// A finish worn on a device whose member has not earned it (another account signed in) comes off,
// unless it is being tried (its two minutes are kept, also across a reload).
export function guardFinish() {
  if (watchWear(true)) return;
  const f = getFinish();
  if (f && !store.profile()?.rewards?.[f]) setFinish(null);
}

export const listNow = () => {
  const s = store.get();
  const p = store.profile();
  return progress({ entries: s.entries, notes: s.ai_notes, foods: s.foods, earned: p?.rewards, plan: p?.rewardPlan, paused: pausedDays(p?.pauses, today()) }, today());
};

// Rewards met but not written down yet are written down now (once), with a word about it.
function settle() {
  const p = store.profile();
  if (!p) return;
  const got = p.rewards || {};
  const fresh = listNow().filter(x => x.earned && !got[x.reward.key]);
  if (!fresh.length) return;
  // the reward being worked on is won: its turn ends today, and nothing counts until they pick the next
  const plan = fresh.some(x => x.reward.key === activeKey(p.rewardPlan)) ? pick(p.rewardPlan, null, today()) : p.rewardPlan;
  store.saveProfile({ ...p, rewards: { ...got, ...Object.fromEntries(fresh.map(x => [x.reward.key, today()])) }, rewardPlan: plan });
  toast(`${fresh.map(x => x.reward.name).join('، ')} باز شد`);
}

/*
  Telling members a reward is new (the owner's request, 2026-11-20): until a member has seen a reward
  (opened «جوایز», or its page), it is new to them. Then there is a dot on «من» (app.js), a number on «جوایز» there and, once, a
  notification (the `remind` function). The keys they have seen: profile.data.rewardsSeen.
*/
const released = () => REWARDS.filter(r => r.since <= today());
export const unseenRewards = () => {
  const seen = store.profile()?.rewardsSeen || [];
  return released().filter(r => !seen.includes(r.key));
};
// a broken run that a few full days in a row still bring back («ققنوس»), or null
export const phoenixNow = () => listNow().find(x => x.active && !x.earned && x.phoenix)?.phoenix || null;
function markSeen(keys) {
  const p = store.profile();
  if (!p) return;
  const seen = p.rewardsSeen || [], add = keys.filter(k => !seen.includes(k));
  if (add.length) store.saveProfile({ ...p, rewardsSeen: [...seen, ...add] });
}

// what each reward shows: its icon in the list, a line under its picture, and where it is once earned
export const LOOK = {
  parniyan: { icon: ic.cloth, line: 'یک لباس تازه برای همه‌ی رنگ‌های اپ.' },
  shab: { icon: ic.wing, line: 'آسمان شب و ماه و ستاره، روی هر رنگی.' },
  tangatang: { icon: ic.cubes, line: 'بلوکی‌ها توی کهکشان گم شده‌اند. جایشان بده، ببرشان خانه.', feats: '۵ حالت بازی · بی‌پایان · بدون عجله', credit: 'Mattia Fortunati · js13kGames 2021' },
  pfeffer: { icon: ic.chef, line: 'آشپز کوچولوی زبان‌دراز، به جای هایمردینگر.' },
};
const WHERE = { finish: 'در «تنظیمات» ← «ظاهر»', buddy: 'در «تنظیمات» ← «همراه»' };
const ON = ' · در حال انجام';

/* ---------------- the list ---------------- */

function line({ reward: r, earned, now, of, active }) {
  return `<button class="lrow rewr${active && !earned ? ' plate' : ''}" ${go(`reward/${r.key}`)}><span class="tinyd">${ringDial(earned ? 0.9999 : now / of, earned ? ic.check : LOOK[r.key]?.icon || ic.box, 'tiny')}</span><span class="grow"><b>${r.name}</b><small>${goalText(r, fa)}</small>${
    earned ? '<small>مال توست</small>' : `<small><b>${fa(now)}</b> از ${fa(of)}${active ? ON : ''}</small>`}</span><span class="go">${ic.l}</span></button>`;
}
export function rewardsPage(r, arg, fresh) {
  if (fresh) { markSeen(released().map(x => x.key)); settle(); }
  const list = listNow();
  // nothing counts until one is picked: say so while one is still ahead
  const waiting = !list.some(x => x.active) && list.some(x => !x.earned);
  r.innerHTML = `${head('جوایز')}<div class="one-col stack">${waiting ? '<p class="txt c">یک جایزه را انتخاب کن تا روزهایش شمرده شود.</p>' : ''}<div class="list gap">${list.map(line).join('')}</div></div>`;
}

/* ---------------- one reward ---------------- */

// a finish as it looks, the companion herself, the blocks of the game
function poster(r) {
  const say = `<p data-say>${LOOK[r.key]?.line || r.about}</p>`;
  if (r.kind === 'finish') return `<div class="poster" data-fin="${r.key}"><i></i>${say}</div>`;
  if (r.kind === 'buddy') return `<div class="poster flat"><button class="buddy" ${act('taste')} aria-label="صدایش را بشنو"><img src="img/${r.key}/wave.webp" alt="" width="150" height="150"></button>${say}</div>`;
  return `<div class="poster flat cubes">${ttArt()}${say}</div>`;
}
// a run's mercies (BAZGASHT.md phase 5): «امان» covers a missed day, «ققنوس» brings a broken run back
function mercies(x) {
  const rows = [
    x.phoenix && `${ic.flame}<span class="grow">ققنوس: <b>${fa(x.phoenix.left)}</b> روز کامل دیگر، رشته‌ی ${fa(x.phoenix.run)} روزه برمی‌گردد</span>`,
    x.amans && `${ic.shield}<span class="grow"><b>${fa(x.amans)}</b> امان</span>`,
  ].filter(Boolean);
  return rows.length ? `<div class="list">${rows.map(t => `<div class="lrow">${t}</div>`).join('')}</div>` : '';
}
function tryKey(r) {
  if (r.kind === 'buddy') return btn(`${ic.play}صدایش را بشنو`, act('taste'), 'full');
  if (triedToday(r.key)) return btn(`${ic.check}امتحان امروز انجام شد`, 'disabled', 'full');
  return r.kind === 'game' ? btn(`${ic.play}۲ دقیقه بازی کن`, act('try'), 'full') : btn('۲ دقیقه امتحانش کن', act('try'), 'full');
}
let said = 0; // which of the companion's lines comes next
export function rewardPage(root, key, fresh) {
  const r = rewardOf(key);
  if (!r) { rewardsPage(root, '', fresh); return; }
  if (fresh) { said = 0; markSeen([key]); settle(); }
  const x = listNow().find(y => y.reward.key === key), look = LOOK[key] || {};
  const won = `<p class="txt c">مال توست${WHERE[r.kind] ? ` · ${WHERE[r.kind]}` : ''}</p>${r.kind === 'game' ? cta(`${ic.play}بازی کن`, act('play')) : ''}`;
  const ahead = `<div class="left">${ringDial(x.now / x.of, `<b>${fa(x.of - x.now)}</b><span>روز مانده</span>`, 'mid2', x.of)}</div><p class="txt c">${goalText(r, fa)}${x.active ? ON : ''}</p>${
    x.active ? mercies(x) : cta('انتخابش کن', act('pick'))}${tryKey(r)}`;
  root.innerHTML = `${head(r.name, { sub: r.about, end: rk(ic.help, 'قانون‌ها', act('rules')) })}<div class="cols"><section class="stack">${poster(r)}</section><section class="stack">${
    x.earned ? `${won}${r.kind === 'buddy' ? tryKey(r) : ''}` : ahead}${look.feats ? `<p class="sub2 c">${look.feats}</p>` : ''}${look.credit ? `<p class="sub2 c"><bdi dir="ltr">${look.credit}</bdi></p>` : ''}</section></div>`;
  acts(root, {
    rules: () => openRules(r),
    /*
      One reward at a time (the owner's rule, 2026-11-20, domain/rewards.js): picking one starts its count today; the one picked
      before keeps its days for when they come back to it.
    */
    pick: () => {
      const p = store.profile();
      store.saveProfile({ ...p, rewardPlan: pick(p.rewardPlan, key, today()) });
      toast(`${r.name} انتخاب شد`);
    },
    play: () => openGame(r),
    try: () => {
      if (r.kind === 'finish') wear(key); else { markTried(key); openGame(r, { trial: true }); }
      dispatchEvent(new Event('tanara:redraw'));
    },
    taste: () => taste(root, r),
  });
}
// each tap (on the button or on her) says the next line, with its face, under her picture
function taste(root, r) {
  const lines = tasteLines(r.key), l = lines[said++ % lines.length], img = root.querySelector('.buddy img');
  sayAloud(r.key, l.file);
  addEventListener('popstate', hush, { once: true }); // leaving the page ends it
  root.querySelector('[data-say]').textContent = l.text;
  img.src = l.src;
  img.classList.remove('talk');
  void img.offsetWidth; // restart the hop
  img.classList.add('talk');
}

// The rules follow progress() exactly (domain/rewards.js).
const openRules = r => sheet.open(el => {
  el.innerHTML = frame('قانون‌ها', `<ul class="rules">${goalRules(r, fa).map(t => `<li>${t}</li>`).join('')}</ul>`);
}, { tall: true });

/* ---------------- the game ---------------- */

// The game itself, over the whole screen; closing it removes the frame and its sound with it.
// A trial (before it is earned) lasts two minutes, counted down in the head.
function openGame(r, { trial = false } = {}) {
  let tick = 0;
  sheet.open(el => {
    el.innerHTML = `<div class="gamebar"><button class="key round" data-close aria-label="بستن">${ic.x}</button><h1>${r.name}</h1><b role="timer"></b></div>
      <iframe src="games/${r.key}/index.html" title="${r.name}" allow="autoplay"></iframe>`;
    if (!trial) return;
    const end = Date.now() + TRIAL_MS, clock = el.querySelector('[role=timer]');
    const draw = () => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      clock.textContent = `${fa(Math.floor(s / 60))}:${fa(Math.floor((s % 60) / 10))}${fa(s % 10)}`;
      if (!s) { clearInterval(tick); sheet.close(); toast('۲ دقیقه‌ی امتحان تمام شد'); }
    };
    draw();
    tick = setInterval(draw, 1000);
  }, { full: 'game', onClose: () => clearInterval(tick) });
}
