/*
  Hooshvareh client: talks to the `hooshvareh` Supabase Edge Function, which holds the
  Claude API key. Every request carries what its modes need (see context()): the profile, the
  targets and the food bank. When a mode needs more, add it here and to sections() in the
  function, and update HOOSHVAREH.md.
*/
import * as store from '../data/store.js';
import { SEED_FOODS } from '../data/seedFoods.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { effectiveTargets } from '../domain/targets.js';
import { today } from '../lib/dates.js';
import { tagsOf, TAGS_KEY } from '../domain/health.js';

const URL_ = `${SUPABASE_URL}/functions/v1/hooshvareh`;
const SEED_NAMES = new Set(SEED_FOODS.map(f => f.name));
let getToken = null; // async () => access token, or null when signed out / local mode
export function configureAI(fn) { getToken = fn; }
export const aiAvailable = () => !!getToken;
export const aiOnline = () => !!getToken && navigator.onLine !== false;
// The signed-in person's access token, for the app's other Edge Function (reminders).
export const authToken = async () => (getToken ? getToken() : null);

// Profile keys that only remember the app's own screens, not the person: they cost tokens with
// every request and say nothing about them («game» is the removed game's save, about 4,000
// characters). Everything else in the profile (the questionnaire, conditions, medications,
// planPrefs, reminders, targets) still goes.
const SCREEN_ONLY = ['game', 'toolsOrder', 'newsSeen', 'newsShown', 'beta', 'mode', 'planKcal', 'onboarded', 'kidneyAsked', 'glucoseMedsAsked', 'tipOff', 'rewardPlan', 'rewardsSeen'];
const profileForAI = p => (p ? Object.fromEntries(Object.entries(p).filter(([k]) => !SCREEN_ONLY.includes(k))) : p);

function context() {
  const s = store.get();
  const tagNote = s.ai_notes.find(n => n.key === TAGS_KEY)?.data || {};
  const recipeOf = f => s.ai_notes.find(n => n.kind === 'recipe' && n.data?.food_id === f.id)?.data || null;
  const p = store.profile();
  return {
    today: today(),
    profile: profileForAI(p),
    targets: p ? effectiveTargets(p) : null,
    // own: added by the person, not one of the app's starter foods
    // tags: what the food is for their medical conditions (js/domain/health.js), when known
    foods: s.foods.map(f => {
      const { id, name, category, unit, grams, kcal, protein, is_veg, created_at, unit2, grams2 } = f;
      const tags = tagsOf(f, tagNote, SEED_NAMES, recipeOf);
      return { id, name, category, unit, grams, kcal, protein, is_veg, created_at, ...(unit2 ? { unit2, grams2 } : {}), ...(SEED_NAMES.has(name) ? {} : { own: true }), ...(tags?.length ? { tags } : {}) };
    }),
  };
}

async function post(body) {
  if (!getToken) throw new Error('هوشواره فقط وقتی وارد حساب شده‌ای کار می‌کند.');
  if (navigator.onLine === false) throw new Error('برای هوشواره به اینترنت وصل شو.');
  const token = await getToken();
  if (!token) throw new Error('دوباره وارد شو.');
  let res;
  try {
    res = await fetch(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY },
      body: JSON.stringify({ ...body, ctx: context() }),
    });
  } catch { throw new Error('به هوشواره وصل نشد. اینترنت را بررسی کن.'); }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Error(j?.error && /[؀-ۿ]/.test(j.error) ? j.error : 'هوشواره جواب نداد؛ دوباره امتحان کن.');
  }
  return res;
}

// Modes: estimate, recipe, food_tags. Resolves to the result object.
export async function ask(mode, input = {}) {
  const res = await post({ mode, input });
  const j = await res.json();
  if (!j.result) throw new Error(j.error || 'هوشواره جواب نداد.');
  return j.result;
}

/* ---------------- shared bits for the screens ---------------- */

// Small, safe Markdown: **bold**, "- " bullets, numbered lines, paragraphs; "## " lines
// become subheadings only where asked (magazine articles).
export function md(text, { headings = false } = {}) {
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = [];
  let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const b = line.match(/^[-•*]\s+(.*)$/);
    const n = line.match(/^[\d۰-۹]+[.)]\s+(.*)$/);
    const h = headings && line.match(/^#+\s+(.*)$/);
    if (h) {
      close();
      out.push(`<h3>${inline(h[1])}</h3>`);
    } else if (b || n) {
      const want = b ? 'ul' : 'ol';
      if (list !== want) { close(); out.push(`<${want}>`); list = want; }
      out.push(`<li>${inline((b || n)[1])}</li>`);
    } else if (!line) {
      close();
    } else {
      close();
      out.push(`<p>${inline(line.replace(/^#+\s*/, ''))}</p>`);
    }
  }
  close();
  return out.join('');
}

export const sparkle = (size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>`;
