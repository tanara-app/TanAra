// «گزارش و انتقاد» (in «من»): a bug, a complaint or an idea, with up to 4 photos, straight to the server (table `feedback`). The Claudes working on the app read them and show the new ones to
// the person who decides what changes (FEEDBACK.md); the status and any answer come back here.
import * as store from '../data/store.js';
import { fa, esc } from '../lib/fa.js';
import { today, iso, faDM, faDMY, jParts } from '../lib/dates.js';
import { toast } from './dom.js';
import { act, acts, cta, dots, empty, fld, go, head, ic, paint, rk, seg } from './kit.js';
import { shrink } from './motivation.js';
import { getTheme, getPalette } from './theme.js';

const MAX = 4;
const KINDS = {
  bug: { label: 'خرابی', field: 'چه اتفاقی افتاد؟', ph: 'مثلاً: در «ثبت غذا» روی «ذخیره» زدم و چیزی ثبت نشد' },
  gripe: { label: 'انتقاد', field: 'از چه چیزی راضی نیستی؟', ph: 'مثلاً: پیدا کردن غذا در بانک غذا سخت است' },
  idea: { label: 'پیشنهاد', field: 'چه چیزی اضافه یا عوض شود؟', ph: 'مثلاً: کاش می‌شد آب خوردن را هم ثبت کرد' },
};
const STATUS = { new: 'رسید', seen: 'دیده شد', planned: 'در برنامه', done: 'انجام شد', declined: 'فعلاً نه' };

// A file picker with nothing on the page: a redraw while it is open would take a field in the page away, and its files with it.
let picker = null;
export function pickFiles(accept, multiple, then) {
  picker = Object.assign(document.createElement('input'), { type: 'file', accept, multiple });
  picker.onchange = () => { const files = [...picker.files]; if (files.length) then(files); };
  picker.click();
}

// the report being written stays while they look at the old ones
let draft = { kind: 'bug', body: '', shots: [] }; // shots: [{ blob, url }]
let sending = false, sent = false, preparing = 0, problem = ''; // preparing: photos still being shrunk

export function feedbackPage(root, arg, fresh) {
  if (fresh) { sent = false; problem = ''; }
  const again = () => dispatchEvent(new Event('tanara:redraw')), draw = () => feedbackPage(root);
  const local = !store.canPush(), k = KINDS[draft.kind], top = head('گزارش و انتقاد', { end: rk(ic.hist, 'گزارش‌های قبلی من', go('reports')) });
  paint(root, `${top}<div class="one-col stack">${sent ? empty(ic.check, 'گزارش رسید؛ ممنون!') : `${seg('kind', Object.entries(KINDS).map(([v, x]) => [v, x.label]), draft.kind, 'نوع')}${fld(k.field, 'body', draft.body, { area: true, ph: k.ph, max: 4000, bad: problem })}
    <div class="shots">${draft.shots.map((s, i) => `<div class="shotp"><img src="${s.url}" alt=""><button class="mini" ${act('drop', { i })} aria-label="برداشتن عکس">${ic.x}</button></div>`).join('')}${draft.shots.length < MAX ? `<button class="plate shotp" ${act('add')} aria-label="افزودن عکس یا اسکرین‌شات، تا ${fa(MAX)} تا">${ic.camera}</button>` : ''}</div>
    <p class="sub2">${local ? 'در حالت آزمایشی محلی گزارش فرستاده نمی‌شود؛ اول وارد حساب شو.' : 'مدل مرورگر و اندازه‌ی صفحه‌ی گوشی هم همراه گزارش می‌رود.'}</p>${cta(sending ? 'در حال فرستادن…' : 'فرستادن', act('send'), local || sending)}`}</div>`);
  const say = t => { problem = t; draw(); };
  acts(root, {
    kind: d => { draft.kind = d.v; draw(); },
    drop: d => { const [s] = draft.shots.splice(Number(d.i), 1); URL.revokeObjectURL(s.url); draw(); },
    add: () => pickFiles('image/*', true, async files => {
      preparing++;
      for (const f of files.slice(0, MAX - draft.shots.length)) {
        // 1600 px keeps the small text of a screenshot readable
        try { const blob = await shrink(f, 1600); if (draft.shots.length < MAX) draft.shots.push({ blob, url: URL.createObjectURL(blob) }); }
        catch { toast('یکی از عکس‌ها باز نشد'); }
      }
      preparing--;
      if (!preparing) problem = '';
      again();
    }),
    send: async () => {
      if (sending || local) return;
      const text = draft.body.trim();
      if (text.length < 3) { say('چند کلمه بنویس که چه شده.'); return; }
      if (preparing) { say('یک لحظه صبر کن تا عکس آماده شود.'); return; }
      sending = true; say('');
      const { error } = await store.sendFeedback({ kind: draft.kind, body: text, context: context() }, draft.shots.map(s => s.blob)).catch(x => ({ error: x }));
      sending = false;
      if (error) problem = navigator.onLine ? 'فرستاده نشد؛ دوباره امتحان کن.' : 'اینترنت وصل نیست؛ وقتی وصل شد دوباره بفرست.';
      else {
        draft.shots.forEach(s => URL.revokeObjectURL(s.url));
        draft = { kind: 'bug', body: '', shots: [] };
        sent = true;
      }
      again();
    },
  }, { body: v => { draft.body = v; if (problem) say(''); } });
}

let list; // the old reports: undefined until read, null when they could not be
export function reportsPage(root, arg, fresh) {
  if (fresh) {
    list = store.canPush() ? undefined : [];
    if (!list) store.myFeedback().catch(x => ({ error: x })).then(({ data, error }) => { list = error ? null : data; dispatchEvent(new Event('tanara:redraw')); });
  }
  const year = d => jParts(d).y, when = at => { const d = iso(new Date(at)); return year(d) === year(today()) ? faDM(d) : faDMY(d); };
  paint(root, `${head('گزارش‌های قبلی')}<div class="one-col stack">${list === undefined ? dots : list === null ? empty(ic.wifi, 'فهرست گزارش‌ها باز نشد.') : !list.length ? empty(ic.say, 'هنوز گزارشی نفرستاده‌ای.')
    : list.map(r => `<section class="plate wait"><div class="kv"><span>${KINDS[r.kind]?.label || ''} · ${when(r.created_at)}${r.images.length ? ` · ${fa(r.images.length)} عکس` : ''}</span><b>${STATUS[r.status] || ''}</b></div><p class="txt said">${esc(r.body)}</p>${r.answer ? `<p class="txt said"><b>جواب:</b> ${esc(r.answer)}</p>` : ''}</section>`).join('')}</div>`);
  acts(root);
}

function context() {
  const p = store.profile() || {};
  return {
    day: today(),
    ua: navigator.userAgent,
    screen: `${innerWidth}x${innerHeight}`,
    standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    theme: getTheme(),
    palette: getPalette(),
    phase: p.phase || null,
    online: navigator.onLine,
  };
}
