/*
  «من»: the person's own plan (goal, these days, about them), what is there for them (rewards, the family's land, motivations, the
  magazine) and the way to say something is wrong. The settings are behind the gear. Every page of this room, for app.js.
*/
import * as store from '../data/store.js';
import { phaseOn } from '../domain/targets.js';
import { fa } from '../lib/fa.js';
import { today } from '../lib/dates.js';
import { act, acts, go, head, ic, paint, rk, row } from './kit.js';
import { openRest, restLine } from './rest.js';
import { unseenRewards, phoenixNow } from './rewards.js';
import { landNews } from './family.js';
import { pages as goalPages } from './goal.js';
import { pages as settingsPages } from './settings.js';
import { feedbackPage, reportsPage } from './feedback.js';
import { pages as forYou } from './foryou.js';

const tile = (icon, name, path, news = '') => `<button class="plate tile" ${go(path)}>${icon}<span>${name}${news ? `<small>${news}</small>` : ''}</span></button>`;

function mePage(root) {
  const p = store.profile(), keep = phaseOn(p, today()) === 'maintain';
  // the phase has its own row, so «این روزها» says only what is logged and any rest
  const now = restLine().replace(/^نگهداری( · )?/, '') || 'هر روز غذا';
  const back = phoenixNow();
  paint(root, `${head('من', { back: false, end: rk(ic.gear, 'تنظیمات', go('settings')) })}<div class="cols"><section class="stack"><h2 class="h">برنامه‌ی من</h2><div class="plate plan">${row(ic.goal, 'هدف', { v: keep ? '<b>نگهداری</b>' : p.goalKg ? `<b>${fa(p.goalKg, 1)}</b> کیلو` : '', a: go('goal') })}${row(ic.rest, 'این روزها', { v: `<b>${now}</b>`, a: act('rest') })}${row(ic.me, 'اطلاعات من', { a: go('info') })}</div></section>
    <section class="stack"><h2 class="h">برای تو</h2><div class="tiles">${tile(ic.box, 'جوایز', 'rewards', back ? `ققنوس: ${fa(back.left)} روز مانده` : unseenRewards().length ? 'تازه' : '')}${tile(ic.land, 'سرزمین خانواده', 'land', landNews() ? 'تازه' : '')}${tile(ic.heart, 'انگیزه‌ها', 'motives')}${tile(ic.mag, 'مجله', 'mag')}</div><button class="linkrow quiet own" ${go('feedback')}>${ic.say}<span class="grow">گزارش و انتقاد</span><span class="go">${ic.l}</span></button></section></div>`);
  acts(root, { rest: openRest });
}

// something in this room waits for them: the dot on its button in the bar
export const meNews = () => unseenRewards().length > 0 || landNews() || !!phoenixNow();

export const pages = { me: mePage, ...goalPages, ...settingsPages, feedback: feedbackPage, reports: reportsPage, ...forYou };
