/*
  The member's own words in TanAra's MCP server (MCP.md): the weekly review («مرور هفته»), «برگشت به مسیر» check-ins,
  motivations («انگیزه‌ها»), the family's week («خانواده»), and the reports they send the app's owner («گزارش و انتقاد»).
  The same rows the app writes (js/ui/review.js, checkin.js, motivation.js, family.js, feedback.js).
*/
import { reasonLabel } from '../../../js/domain/why.js';
import { PLOTS, totals as plotTotals, pieces, PIECES, board } from '../../../js/domain/family.js';
import { addDays, weekStart, faFull } from '../../../js/lib/dates.js';
import { uid, nowIso, fail, dayArg, READ, WRITE, SET, DELETE, DAY, ID } from './common.js';

const KINDS = { event: 'رویداد پیش رو', image: 'عکس الهام‌بخش', before: 'عکس قبل از خودم', quote: 'جمله‌ی انگیزشی' };
const PLOT_FA = { garden: 'باغ', farm: 'مزرعه', forest: 'جنگل', lake: 'دریاچه' };
const FEEDBACK_KIND = { bug: 'خرابی', gripe: 'انتقاد', idea: 'پیشنهاد' };
const FEEDBACK_A_DAY = 5;
const STATUS_FA = { new: 'تازه', seen: 'دیده شد', planned: 'در برنامه', done: 'انجام شد', declined: 'انجام نمی‌شود' };

export const JOURNAL = [
  {
    name: 'get_journal',
    title: 'Weekly reviews, check-ins and motivations',
    description: 'What the member wrote down in the app: their weekly reviews («مرور هفته»: what went well, what was hard, the goal for next week), their «برگشت به مسیر» check-ins (what got in the way, the steps chosen, how it went), the reasons they gave for being away («چه شد؟»), and their motivations («انگیزه‌ها»: an event ahead, a sentence, photos). Good for a weekly talk or when they lose heart.',
    inputSchema: {
      type: 'object',
      properties: {
        weeks: { type: 'integer', minimum: 1, maximum: 52, description: 'How many weekly reviews, newest first (default 8).' },
        photo_links: { type: 'boolean', description: 'Also 10-minute links to the motivation photos (default false).' },
      },
      additionalProperties: false,
    },
    annotations: READ,
    async run(r, a, ctx) {
      const { day } = await r.today();
      const [reviews, mots, checkins, whys] = await Promise.all([
        ctx.db.select('reviews', { order: ['week_start', false], limit: a.weeks || 8 }),
        ctx.db.select('motivations', { order: ['created_at', false] }),
        r.notesOf('checkin'), r.notesOf('why'),
      ]);
      const link = async m => (a.photo_links && m.image_path && !String(m.image_path).startsWith('data:') && ctx.db.fileUrl
        ? ctx.db.fileUrl('motivation', m.image_path, 600).catch(() => null) : null);
      return {
        today: day,
        weekly_reviews: reviews.map(x => ({ week_starts: x.week_start, went_well: x.good || '', was_hard: x.hard || '', goal_next_week: x.next_goal || '' })),
        checkins: checkins.filter(n => n.data).sort((x, y) => (x.key < y.key ? 1 : -1)).slice(0, 6).map(n => ({
          day: n.key.replace(/^checkin:/, ''), what_got_in_the_way: n.data.cause || '', steps: n.data.steps || [],
          first_step: n.data.first_step || '', goal: n.data.goal || '', ...(n.data.outcome ? { how_it_went: n.data.outcome } : {}),
          ...(n.data.said ? { they_said: n.data.said } : {}),
        })),
        away_reasons: whys.filter(n => n.data?.reason).map(n => ({ day: n.data.day || null, reason: reasonLabel(n.data.reason) || n.text })),
        motivations: await Promise.all(mots.map(async m => {
          const url = await link(m);
          return {
            id: m.id, kind: m.kind, kind_label: KINDS[m.kind] || m.kind, title: m.title || '', note: m.note || '',
            ...(m.day ? { day: m.day, ...(m.kind === 'event' ? { days_left: Math.round((Date.parse(m.day) - Date.parse(day)) / 864e5) } : {}) } : {}),
            ...(m.image_path ? { has_photo: true } : {}), ...(url ? { photo_link_10_minutes: url } : {}),
          };
        })),
      };
    },
  },
  {
    name: 'save_weekly_review',
    title: 'Write the weekly review',
    description: 'Writes the member\'s «مرور هفته» for a week (any day of it; weeks start on Saturday): what went well, what was hard, and one small goal for next week, in their words. Only the parts given change.',
    inputSchema: {
      type: 'object',
      properties: {
        week: { ...DAY, description: 'Any day of the week; omit for this week.' },
        went_well: { type: 'string', maxLength: 1000 }, was_hard: { type: 'string', maxLength: 1000 },
        goal_next_week: { type: 'string', maxLength: 300 },
      },
      additionalProperties: false,
    },
    annotations: SET,
    async run(r, a, ctx) {
      if (a.went_well === undefined && a.was_hard === undefined && a.goal_next_week === undefined) fail('Give went_well, was_hard or goal_next_week.');
      const week = weekStart(await dayArg(r, a.week));
      const [old] = await ctx.db.select('reviews', { eq: { week_start: week } });
      const row = {
        week_start: week,
        good: (a.went_well ?? old?.good ?? '').trim(), hard: (a.was_hard ?? old?.hard ?? '').trim(), next_goal: (a.goal_next_week ?? old?.next_goal ?? '').trim(),
        updated_at: nowIso(ctx),
      };
      await ctx.db.upsert('reviews', [row], 'user_id,week_start');
      return { saved: { week_starts: week, went_well: row.good, was_hard: row.hard, goal_next_week: row.next_goal } };
    },
  },
  {
    name: 'save_motivation',
    title: 'Add or change a motivation',
    description: 'Adds to the member\'s «انگیزه‌ها», which the app shows on «امروز»: an `event` ahead (a wedding, a trip: its title and day, which may be in the future) or a `quote` (a sentence that keeps them going, in `title`). With `id`: changes the words of one (photos are added in the app).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' }, kind: { type: 'string', enum: ['event', 'quote'] },
        title: { type: 'string', maxLength: 200 }, note: { type: 'string', maxLength: 500 },
        day: { ...DAY, description: 'The event\'s day (may be ahead).' },
      },
      additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const old = a.id ? (await ctx.db.select('motivations', { eq: { id: a.id } }))[0] : null;
      if (a.id && !old) fail(`No motivation with id ${a.id}; use get_journal.`);
      const kind = old?.kind || a.kind;
      if (!kind) fail('Give kind: event or quote.');
      if (a.kind && old && a.kind !== old.kind) fail('The kind of a motivation cannot change; add a new one.');
      const title = (a.title ?? old?.title ?? '').trim();
      const day = a.day !== undefined ? await dayArg(r, a.day, { future: true }) : old?.day || null;
      if (kind === 'event' && (!title || !day)) fail('An event needs its title and day.');
      if (kind === 'quote' && !title) fail('A quote needs its sentence in title.');
      const at = nowIso(ctx);
      const row = {
        id: old?.id || uid(), kind, title, note: kind === 'event' || old ? (a.note ?? old?.note ?? '').trim() : '', day,
        image_path: old?.image_path || null, created_at: old?.created_at || at, updated_at: at,
      };
      await ctx.db.upsert('motivations', [row], 'id');
      return { [old ? 'changed' : 'added']: { id: row.id, kind, kind_label: KINDS[kind], title: row.title, note: row.note, ...(day ? { day, day_fa: faFull(day) } : {}) } };
    },
  },
  {
    name: 'delete_motivation',
    title: 'Delete a motivation',
    description: 'Deletes one of the member\'s motivations (its id from get_journal), with its photo if it has one. Ask first.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      const [m] = await ctx.db.select('motivations', { eq: { id: a.id } });
      if (!m) fail(`No motivation with id ${a.id}.`);
      await ctx.db.remove('motivations', { id: a.id });
      if (m.image_path && !String(m.image_path).startsWith('data:') && ctx.db.removeFile) await ctx.db.removeFile('motivation', m.image_path).catch(() => {});
      return { deleted: { id: m.id, kind: m.kind, title: m.title || '' } };
    },
  },
  {
    name: 'get_family',
    title: 'The family\'s week (خانواده)',
    description: 'The app\'s «خانواده»: the family members who joined it, each week\'s score (days of logging out of 5, minutes of activity against the goal) for the last four weeks, and their plots of the family land («سرزمین خانواده»), which grow with the scores. Each member\'s row is sent by the app on their phone, so this week\'s may be behind.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      const { day } = await r.today();
      const since = addDays(weekStart(day), -21);
      // every week, as the app's family land counts them all (js/ui/family.js SINCE)
      const [all, plots] = await Promise.all([
        ctx.db.rpc('family_board', { since: '2026-01-01' }).then(x => x || []),
        ctx.db.rpc('family_plots').then(x => x || []).catch(() => []),
      ]);
      const rows = all.filter(x => x.week >= since);
      const weeks = [...new Set(rows.map(x => x.week))].sort().reverse();
      const sum = plotTotals(all);
      return {
        weeks: weeks.map(w => ({
          week_starts: w,
          members: board(rows, w).map(x => ({ name: x.name, me: !!x.me, score: x.score, log_days: x.log_days, activity_minutes: x.move_min, activity_goal: x.move_goal })),
        })),
        land: plots.map(x => ({ name: x.name, me: !!x.me, plot: PLOT_FA[x.plot] || x.plot, pieces_open: pieces(sum[x.user_id]).open, of: PIECES })),
        ...(plots.some(x => x.me) ? {} : { my_plot: `not chosen yet (in the app: ${PLOTS.map(k => PLOT_FA[k]).join('، ')})` }),
      };
    },
  },
  {
    name: 'send_feedback',
    title: 'Report a problem or an idea to the app\'s owner',
    description: 'Sends the app\'s owner a report from the member, like the «گزارش و انتقاد» tile: `bug` (something broken), `gripe` (something they dislike) or `idea`. Write it in the member\'s words (Persian), with what they did and what happened. Photos are sent from the app. Ask before sending.',
    inputSchema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['bug', 'gripe', 'idea'] }, body: { type: 'string', minLength: 1, maxLength: 4000 } },
      required: ['kind', 'body'], additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      // an assistant in a loop must not flood the owner: at most FEEDBACK_A_DAY reports in 24 hours from here
      const since = new Date((ctx.now || new Date()).getTime() - 864e5).toISOString();
      const recent = await ctx.db.select('feedback', { cols: 'id,created_at', gte: { created_at: since } });
      if (recent.length >= FEEDBACK_A_DAY) fail(`${recent.length} reports were sent in the last 24 hours; that is the most from here. More can be sent from the app.`);
      const id = uid();
      await ctx.db.insert('feedback', [{ id, kind: a.kind, body: a.body.trim(), context: { via: 'mcp', ...(ctx.client ? { client: String(ctx.client).slice(0, 64) } : {}) } }]);
      return { sent: { id, kind: FEEDBACK_KIND[a.kind] } };
    },
  },
  {
    name: 'get_feedback',
    title: 'The member\'s reports and their answers',
    description: 'The reports the member sent the app\'s owner (newest first), each with what became of it (new, seen, planned, done, declined) and the owner\'s answer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      const rows = await ctx.db.select('feedback', { cols: 'id,kind,body,status,answer,created_at', order: ['created_at', false], limit: 30 });
      return { reports: rows.map(x => ({ id: x.id, kind: FEEDBACK_KIND[x.kind] || x.kind, body: x.body, status: STATUS_FA[x.status] || x.status, ...(x.answer ? { answer: x.answer } : {}), sent: String(x.created_at || '').slice(0, 10) })) };
    },
  },
];
