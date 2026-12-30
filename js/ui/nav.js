/*
  Pages, the bottom bar and the back button.

  A page's address is «#/name» or «#/name/what». Four of them are the rooms of the bar (today, body, me, and the kitchen's three:
  shop, recipes, bank); every other page lies under one of them (UP).

  history.state.d is how deep a page is: «امروز» is 0, a room 1, what is opened inside it 2 and more. Rooms don't pile up: going from
  one to another replaces it, so back from a room is «امروز» and back from «امروز» leaves the app. The back key in a page's header
  does the same as the phone's. A sheet has its own entry on top (dom.js), so back closes it first.
*/
import { sheet } from './dom.js';
import { wide } from './kit.js';

const UP = {
  goal: 'me', energy: 'goal',
  meds: 'body', medreport: 'meds', labs: 'body', lab: 'labs', labfiles: 'labs', history: 'body',
  recipe: 'recipes', packs: 'bank', newfoods: 'bank',
  info: 'me', settings: 'me', remind: 'settings', hours: 'settings', look: 'settings', buddy: 'settings', account: 'settings', usage: 'account',
  feedback: 'me', reports: 'feedback', family: 'me', rewards: 'me', reward: 'rewards', motives: 'me', mag: 'me', article: 'mag',
};
// `kitchen` itself is a page only on a computer, where its rooms stand side by side (desk.js)
const TAB = { today: 'today', body: 'body', kitchen: 'kitchen', shop: 'kitchen', recipes: 'kitchen', bank: 'kitchen', me: 'me' };
// addresses of the old design, still in notifications and shortcuts
const OLD = { progress: 'body', review: 'body', tools: 'me', profile: 'me', doses: 'meds' };

export const tabOf = name => { while (UP[name]) name = UP[name]; return TAB[name] || 'today'; };

export function parse(hash = location.hash) {
  const [, name = '', arg = ''] = /^#\/([a-z]*)(?:\/(.*))?$/.exec(hash) || [];
  const page = OLD[name] || name;
  let what = arg;
  try { what = decodeURIComponent(arg); } catch { /* as it is */ }
  return page in UP || page in TAB ? { name: page, arg: what } : { name: 'today', arg: '' };
}
const depth = () => history.state?.d || 0;
const put = (path, d, replace) => history[replace ? 'replaceState' : 'pushState']({ d }, '', `#/${path}`);

let coming = null; // the page a history.go of ours is on its way to
export const route = () => coming || parse();

let draw = () => {};
let room = 'shop'; // the kitchen opens where it was left
const seen = r => { if (TAB[r.name] === 'kitchen' && r.name !== 'kitchen') room = r.name; return r; };
const keepY = () => history.replaceState({ ...history.state, y: Math.round(scrollY) }, '');

// Opens a page over this one. From a sheet: the sheets close first.
export function go(path) {
  if (sheet.isOpen) { sheet.closeThen(() => go(path)); return; }
  if (path in TAB) { tab(path); return; }
  keepY();
  put(path, depth() + 1);
  draw(seen(parse()), 0);
}

// Another thing on the same page of a computer (a recipe beside the list): no step of its own for the back button.
export function swap(path) {
  if (sheet.isOpen) { sheet.closeThen(() => swap(path)); return; }
  put(path, depth(), true);
  draw(seen(parse()), 0, true);
}

// Goes to a room of the bar; on a computer, to any page of the menu.
export function tab(to) {
  if (sheet.isOpen) { sheet.closeThen(() => tab(to)); return; }
  if (to === 'kitchen' && !wide.matches) to = room;
  const d = depth(), now = route();
  if (now.name === to) { scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
  const target = to === 'today' ? 0 : 1;
  if (d > target) {
    // Draw now, not on the popstate: that comes a beat later, and on a phone that beat was the wait between the tap and the page.
    coming = { name: to, arg: '' };
    history.go(target - d);
  } else put(to, target, d === target);
  draw(seen({ name: to, arg: '' }), 0);
}

let leaving = 0; // one step at a time: a page that finds its thing gone may ask twice before the first lands
addEventListener('popstate', () => { leaving = 0; });
export function back() {
  if (depth()) { if (Date.now() - leaving > 400) { leaving = Date.now(); history.back(); } return; }
  const { name } = route();
  put(UP[name] || 'today', UP[name] ? 1 : 0, true);
  draw(seen(parse()), 0);
}

// `fn(route, y, same)` draws a page and puts it at the height it was left at; same: only a part of it is new (swap).
export function startNav(fn) {
  draw = fn;
  history.scrollRestoration = 'manual';
  // Opened straight on a page (a notification, a shortcut, a reload): what lies above it goes underneath, so back walks up.
  const at = parse();
  if (at.name !== 'today' && !history.state?.d) {
    const path = [];
    for (let n = UP[at.name]; n; n = UP[n]) path.unshift(n);
    put('today', 0, true);
    path.forEach((n, i) => put(n, i + 1));
    put(at.arg ? `${at.name}/${encodeURIComponent(at.arg)}` : at.name, path.length + 1);
  }
  seen(at);
  let shown = JSON.stringify(parse()), deep = depth();
  const drawn = draw;
  draw = (r, y, same) => { shown = JSON.stringify(r); drawn(r, y, same); };
  addEventListener('popstate', () => {
    if (coming) {
      const to = coming;
      coming = null;
      if (parse().name !== to.name) put(to.name, 1, true);
      deep = depth();
      return;
    }
    // an address put there from outside (a notification) has no depth of its own
    if (!history.state) history.replaceState({ d: parse().name === 'today' ? 0 : deep + 1 }, '');
    deep = depth();
    const r = parse();
    if (JSON.stringify(r) !== shown) draw(seen(r), history.state?.y || 0);
  });
}
