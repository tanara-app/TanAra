/*
  The member's own settings in TanAra's MCP server (MCP.md): their details and health, the daily targets, the phase
  (losing, a diet break, maintenance), «مکث», reminders and the tip of the day, and «جوایز».

  Every change is the app's own change (js/ui/profile.js, phase.js, pause.js, reminders.js, rewards.js) with its
  rules held in code, not left to the assistant: a calorie target never under the safe floor, no goal weight in
  the underweight range, a break only while losing, and so on. The profile is one row the app sends whole, so it is
  written with writeProfile (common.js), which never overwrites a change made at the same moment.
*/
import { effectiveTargets, floorFor, ageOn, hasMedicalFlag, maintenanceKcal, correcting, rampKcal, phaseOn, kidney, kidneyLimit, ACTIVITY, CONDITIONS, RAMP_STEP } from '../../../js/domain/targets.js';
import { withPhase, BREAK_DAYS, CORRECT_DAYS } from '../../../js/domain/phase.js';
import { nextTargets } from '../../../js/domain/energy.js';
import { sortedWeights, rollingAvg, logMarks } from '../../../js/domain/stats.js';
import { pauseOn, startPause, endPause, pausedDays, PAUSE_MAX } from '../../../js/domain/pause.js';
import { canWeighOnly, weighOnlyChosen, startWeighOnly, endWeighOnly } from '../../../js/domain/weighOnly.js';
import { MAIN3, DEFAULT_MEAL_HOURS, mealHoursOf, mealHoursOk } from '../../../js/domain/meals.js';
import { REWARDS, rewardOf, progress, pick, activeKey, goalText, goalRules } from '../../../js/domain/rewards.js';
import { doseList, doseMarks, dayDoses, todayDoses, doseReport, putDose, stamp, KEY_RE, DOSES_MAX, TIMES_MAX } from '../../../js/domain/doses.js';
import { addDays, diffDays, range, faFull } from '../../../js/lib/dates.js';
import { r1, fail, uid, nowIso, clock, writeProfile, targetsOut, READ, WRITE, SET, DELETE, ID } from './common.js';

const PHASE_FA = { loss: 'کاهش وزن', maintain: 'نگهداری وزن', break: 'استراحت از رژیم' };
const fa = String;
export const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']; // as Date.getDay

// «دارو و مکمل» goes by the clock in the member's zone, not by the app's day that starts at 5
const doseNow = async (r, ctx) => { const c = clock((await r.profile())?.doses?.tz || await r.tz(), ctx.now || new Date()); return { day: c.cal, min: c.hour * 60 + c.minute }; };
const doseOut = d => ({ id: d.id, name: d.name, amount: d.amount, days: d.days.map(n => WEEK[n]), times: d.times.map(t => t.at), alarm: d.on });
const DOSE_ERR = {
  name: 'It needs a name.', days: 'It needs at least one weekday.', times: 'It needs at least one time, as HH:MM.',
  many_times: `At most ${TIMES_MAX} times a day.`, many: `The list is full (${DOSES_MAX}).`,
};

// The weight the targets are worked out at: the latest weigh-in (profile.js recalcTargets), or the 7-day average
// when going into maintenance (phase.js toMaintain).
async function weightNow(r, day, avg = false) {
  const s = sortedWeights(await r.weights()).filter(w => w.day <= day);
  if (!s.length) return null;
  const a = avg ? rollingAvg(s, day) : null;
  return r1(a ?? Number(s[s.length - 1].kg));
}

// New targets for the profile at a weight, from the measured energy use once there is enough log (energy.js).
async function workedOut(r, p, day, kg) {
  const [entries, weights, marks] = await Promise.all([r.entries(addDays(day, -70), day), r.weights(), r.notesOf('logday')]);
  return nextTargets(p, entries, weights, kg, day, logMarks(marks));
}
const targetsFrom = (old, t, kg, day) => ({ ...old, kcal: t.kcal, protein: t.protein, baseWeight: kg, computedAt: day, tdee: t.tdee, source: t.measured ? 'measured' : 'formula' });

const targetsNow = (p, day) => {
  const t = effectiveTargets(p, day);
  return { ...targetsOut(t), ...(correcting(p, day) ? { correction: true } : rampKcal(p, day) ? { climbing_to_maintenance: true } : {}) };
};

export const ACCOUNT = [
  {
    name: 'update_profile',
    title: 'Change the member\'s details',
    description: `Changes the member's details as «اطلاعات من» and «وزن هدف» in the app do: goal weight, activity level, height, age, sex, medical conditions, insulin or a sugar-lowering pill, pregnancy or breastfeeding, and a history of eating disorder. Only what the member asked to change, after they confirm. As in the app, a change to their body, activity, conditions or pregnancy works the daily targets out again (from the latest weigh-in), which clears targets set by hand. A goal weight cannot be in the underweight range for their height, nor above their weight while losing. Conditions (keys): ${Object.entries(CONDITIONS).map(([k, l]) => `${k} (${l})`).join(', ')}. «stones» is kidney stones; «kidney» is reduced kidney function without dialysis, diagnosed by a doctor. Other medicines are not kept here but in «دارو و مکمل» (save_dose).`,
    inputSchema: {
      type: 'object',
      properties: {
        goal_weight_kg: { type: 'number', minimum: 35, maximum: 350 },
        clear_goal_weight: { type: 'boolean', description: 'Remove the goal weight.' },
        activity_level: { type: 'string', enum: Object.keys(ACTIVITY), description: Object.entries(ACTIVITY).map(([k, a]) => `${k}: ${a.label} (${a.hint})`).join('; ') },
        height_cm: { type: 'number', minimum: 120, maximum: 230 },
        age: { type: 'integer', minimum: 16, maximum: 100, description: 'Their age now.' },
        sex: { type: 'string', enum: ['male', 'female'] },
        add_conditions: { type: 'array', maxItems: 20, items: { type: 'string', enum: Object.keys(CONDITIONS) } },
        remove_conditions: { type: 'array', maxItems: 20, items: { type: 'string', enum: Object.keys(CONDITIONS) } },
        glucose_lowering_medication: { type: 'boolean', description: 'Insulin or a sugar-lowering pill (e.g. glibenclamide, gliclazide).' },
        pregnancy: { type: 'string', enum: ['no', 'pregnant', 'breastfeeding'], description: 'Women only.' },
        eating_disorder_history: { type: 'string', enum: ['no', 'yes', 'unsure'] },
      },
      additionalProperties: false,
    },
    annotations: SET,
    safety: true,
    async run(r, a, ctx) {
      if (!Object.keys(a).length) fail('Nothing to change.');
      const { day } = await r.today();
      const kgNow = await weightNow(r, day, true);
      const before = await r.profile();
      let recalc = false;
      const next = await writeProfile(ctx, r, p => {
        const h = Number(a.height_cm ?? p.heightCm);
        if (a.goal_weight_kg !== undefined) {
          const low = 18.5 * (h / 100) ** 2;
          if (a.goal_weight_kg < low) fail(`For their height, under ${Math.ceil(low)} kg is underweight; the app does not set a goal below it.`);
          if (kgNow !== null && a.goal_weight_kg > kgNow + 0.05 && phaseOn(p, day) === 'loss') fail(`While losing weight the goal must be below their weight now (${kgNow} kg).`);
          p.goalKg = r1(a.goal_weight_kg);
        }
        if (a.clear_goal_weight) p.goalKg = null;
        const body = ['activity_level', 'height_cm', 'age', 'sex', 'add_conditions', 'remove_conditions', 'pregnancy'].some(k => a[k] !== undefined);
        if (a.activity_level) p.activity = a.activity_level;
        if (a.height_cm !== undefined) p.heightCm = r1(a.height_cm);
        // the app keeps the age given at sign-up and counts the years since (targets.js ageOn)
        if (a.age !== undefined) p.age = a.age - (p.startDate ? Math.floor(Math.max(0, diffDays(day, p.startDate)) / 365.25) : 0);
        if (a.sex) p.sex = a.sex;
        if (a.add_conditions || a.remove_conditions) {
          const set = new Set(p.conditions || []);
          (a.add_conditions || []).forEach(c => set.add(c));
          (a.remove_conditions || []).forEach(c => set.delete(c));
          p.conditions = Object.keys(CONDITIONS).filter(c => set.has(c));
          p.kidneyAsked = true;
        }
        if (a.glucose_lowering_medication !== undefined) { p.glucoseMeds = a.glucose_lowering_medication; p.glucoseMedsAsked = true; }
        if (a.pregnancy !== undefined) {
          if (p.sex !== 'female' && a.pregnancy !== 'no') fail('Pregnancy and breastfeeding are asked of women only.');
          p.pregnancy = a.pregnancy;
        }
        if (p.sex !== 'female') p.pregnancy = null;
        if (a.eating_disorder_history) p.edHistory = a.eating_disorder_history;
        recalc = body;
        return p;
      });
      let done = next, measured = null;
      if (recalc) {
        const kg = (await weightNow(r, day)) ?? Number(next.targets?.baseWeight);
        if (!(kg > 0)) fail('There is no weight to work the targets out from; log a weigh-in first.');
        const { t, m } = await workedOut(r, next, day, kg);
        measured = m.ready ? { tdee: m.tdee, plus_minus: m.range } : null;
        done = await writeProfile(ctx, r, p => ({ ...p, targets: targetsFrom({}, t, kg, day) }));
      }
      const changed = Object.fromEntries(Object.keys(a).map(k => [k, a[k]]));
      return {
        changed,
        targets: targetsNow(done, day),
        ...(recalc ? { targets_worked_out_again: true, ...(measured ? { from_measured_energy_use: measured } : {}), ...(before?.targets?.manualKcal || before?.targets?.manualProtein ? { targets_set_by_hand_cleared: true } : {}) } : {}),
        ...(hasMedicalFlag(done) && !hasMedicalFlag(before || {}) ? { tell_the_member: 'With a medical condition, a sugar-lowering medicine, pregnancy or breastfeeding, the targets are a start: they should check them with their doctor.' } : {}),
      };
    },
  },
  {
    name: 'set_targets',
    title: 'Work out or set the daily targets',
    description: 'The daily calorie and protein targets, as «هدف‌های روزانه» in the app: `recalculate` works them out again from the latest weigh-in (and from what their body really used, once the log is long enough), clearing any set by hand; `manual` sets them by hand (calories never go under the safe floor: a lower figure is raised to it, as in the app; with reduced kidney function protein never above its limit); `clear_manual` goes back to the worked-out ones. In pregnancy or when underweight the app keeps calories at what the body uses whatever is set. Only when the member asks.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['recalculate', 'manual', 'clear_manual'] },
        kcal: { type: 'integer', minimum: 800, maximum: 6000, description: 'For manual.' },
        protein: { type: 'integer', minimum: 10, maximum: 400, description: 'Grams, for manual.' },
      },
      required: ['action'], additionalProperties: false,
    },
    annotations: SET,
    safety: true,
    async run(r, a, ctx) {
      const { day } = await r.today();
      const before = targetsNow(await r.profile() || {}, day);
      let extra = {};
      if (a.action === 'manual') {
        if (a.kcal === undefined && a.protein === undefined) fail('Give kcal, protein or both.');
        await writeProfile(ctx, r, p => {
          const t = effectiveTargets(p, day);
          const floor = floorFor(p, day);
          // with reduced kidney function protein is a limit worked out from their height (targets.js); an assistant
          // does not raise it (the member can, in the app, with a figure from their doctor)
          const limit = kidney(p) && Number(p.heightCm) > 0 ? kidneyLimit(p.heightCm, p.targets?.baseWeight) : 0;
          if (limit && a.protein > limit) fail(`With reduced kidney function protein is a limit of ${limit} g a day; it is not set higher from here. If their doctor gave another figure, they set it in the app themselves.`);
          const kcal = a.kcal !== undefined ? Math.max(floor, Math.round(a.kcal)) : Number(p.targets?.manualKcal) || t.kcal;
          if (a.kcal !== undefined && kcal > a.kcal) extra = { raised_to_floor: floor };
          return { ...p, targets: { ...p.targets, manualKcal: kcal, manualProtein: a.protein !== undefined ? Math.round(a.protein) : Number(p.targets?.manualProtein) || t.protein } };
        });
      } else if (a.action === 'clear_manual') {
        await writeProfile(ctx, r, p => {
          if (!p.targets?.manualKcal && !p.targets?.manualProtein) return null;
          const { manualKcal, manualProtein, ...rest } = p.targets;
          return { ...p, targets: rest };
        });
      } else {
        const p = await r.profile();
        const kg = (await weightNow(r, day)) ?? Number(p?.targets?.baseWeight);
        if (!(kg > 0)) fail('There is no weight to work the targets out from; log a weigh-in first.');
        const { t, m } = await workedOut(r, p, day, kg);
        await writeProfile(ctx, r, q => ({ ...q, targets: targetsFrom({}, t, kg, day) }));
        extra = { from_weight_kg: kg, maintenance_kcal: t.tdee, ...(m.ready ? { from_measured_energy_use: { tdee: m.tdee, plus_minus: m.range } } : { formula: 'the measured energy use needs a longer log: it was worked out with the formula' }) };
      }
      return { before, after: targetsNow(await r.profile(), day), ...extra };
    },
  },
  {
    name: 'change_phase',
    title: 'Change the phase',
    description: `Moves the member between the app's phases, as the phase card in «نمایه» does, with the app's own numbers: \`maintain\` starts maintenance (targets worked out again at their weight now; the calorie target climbs ${RAMP_STEP} a week from where losing ended), \`loss\` goes back to losing from maintenance, \`break\` a ${BREAK_DAYS}-day diet break at maintenance while losing (then back to losing by itself), \`end_break\`, \`correct\` a ${CORRECT_DAYS}-day correction a little under maintenance when the weight crept above its band, \`end_correct\`, \`light_logging_on\` / \`light_logging_off\` (in maintenance, logging only some days), and \`raise_maintenance\` (${RAMP_STEP} kcal more when they keep losing in maintenance). Explain what changes and ask the member before calling it.`,
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string', enum: ['maintain', 'loss', 'break', 'end_break', 'correct', 'end_correct', 'light_logging_on', 'light_logging_off', 'raise_maintenance'] } },
      required: ['action'], additionalProperties: false,
    },
    annotations: SET,
    safety: true,
    async run(r, a, ctx) {
      const { day } = await r.today();
      const p0 = await r.profile();
      if (!p0?.onboarded) fail('The member has not finished the questionnaire in the app yet.');
      const was = phaseOn(p0, day);
      const before = { phase: was, ...targetsNow(p0, day) };
      const need = (ok, why) => { if (!ok) fail(why); };
      if (a.action === 'maintain') {
        need(was !== 'maintain', 'They are already in maintenance.');
        const kg = (await weightNow(r, day, true)) ?? Number(p0.targets?.baseWeight);
        const { t } = await workedOut(r, p0, day, kg);
        const from = effectiveTargets(p0, day).kcal;
        await writeProfile(ctx, r, p => withPhase({ ...p, targets: targetsFrom(p.targets, t, kg, day) }, 'maintain', { day, kg, kcal: from }));
      } else {
        await writeProfile(ctx, r, p => {
          const now = phaseOn(p, day);
          switch (a.action) {
            case 'loss': need(now === 'maintain', now === 'break' ? 'They are on a diet break: use end_break.' : 'They are already losing weight.'); return withPhase(p, 'loss', { day });
            case 'break': need(now === 'loss', now === 'break' ? 'A break is already on.' : 'A diet break is only while losing weight.'); return withPhase(p, 'break', { day });
            case 'end_break': need(now === 'break', 'There is no diet break going on.'); return withPhase(p, 'endBreak', { day });
            case 'correct': need(now === 'maintain' && !correcting(p, day), now !== 'maintain' ? 'A correction is only in maintenance.' : 'A correction is already on.'); return withPhase(p, 'correct', { day });
            case 'end_correct': need(correcting(p, day), 'There is no correction going on.'); return withPhase(p, 'endCorrect', { day });
            case 'light_logging_on': need(now === 'maintain', 'Light logging is only in maintenance.'); return p.lightLog ? null : withPhase(p, 'light', { day });
            case 'light_logging_off': return p.lightLog ? withPhase(p, 'full', { day }) : null;
            case 'raise_maintenance': need(now === 'maintain', 'Only in maintenance.'); return { ...p, targets: { ...p.targets, tdee: Math.round(maintenanceKcal(p) + RAMP_STEP), computedAt: day } };
            default: return null;
          }
        });
      }
      const p = await r.profile();
      const now = phaseOn(p, day);
      return {
        before, after: { phase: now, label: PHASE_FA[now], ...targetsNow(p, day) },
        ...(now === 'break' ? { break_until: p.breakUntil } : {}), ...(correcting(p, day) ? { correction_until: p.correctUntil } : {}),
        ...(rampKcal(p, day) ? { maintenance_kcal: Math.round(maintenanceKcal(p)), climbs_per_week: RAMP_STEP } : {}),
      };
    },
  },
  {
    name: 'set_pause',
    title: 'Start or end a pause (مکث)',
    description: `«مکث»: the member will be away a few days (travel, illness, guests, a rest). From today, for 1 to ${PAUSE_MAX} days: no log or weigh-in reminders, no pushes of an absence, and a run of full days towards a reward does not break. \`end\` ends the pause going on.`,
    inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: PAUSE_MAX }, end: { type: 'boolean' } }, additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      if (!a.end === (a.days === undefined)) fail('Give `days` to start a pause, or `end: true` to end one.');
      const { day } = await r.today();
      const p = await writeProfile(ctx, r, q => {
        if (a.end) { if (!pauseOn(q.pauses, day)) fail('There is no pause going on.'); return { ...q, pauses: endPause(q.pauses, day) }; }
        return { ...q, pauses: startPause(q.pauses, day, a.days) };
      });
      const on = pauseOn(p.pauses, day);
      return on ? { paused: { from: on.from, to: on.to } } : { paused: false, ended: day };
    },
  },
  {
    name: 'update_settings',
    title: 'Change reminders, meal hours, the tip of the day and who sees them',
    description: 'Changes the member\'s settings: the evening reminder to log food (on or off, its time, or `auto` to follow the hour they usually finish eating), the weigh-in reminder (on or off, its time, every 1, 3, 7 or 14 days), the tip of the day on «امروز», the hours of their meals («ساعت وعده‌ها»: when they usually eat breakfast, lunch and dinner; from an hour before a meal the empty ones before it keep nothing back, so its calories grow; change them when the member says their meals have moved), and «فقط وزن» (weigh_only: instead of logging food, one weigh-in a week on a weekday they pick: «امروز» shows only the weight and the only reminder is on that day; `off` goes back to logging food), and whether the rest of the family sees this member in «وضعیت خانواده» (family_sees_me; only on their own word). Reminders need the app\'s permission on the phone: if they were never turned on, they are turned on in the app, not here.',
    inputSchema: {
      type: 'object',
      properties: {
        log_reminder: { type: 'boolean' }, log_reminder_at: { type: 'string', pattern: '^(auto|([01]\\d|2[0-3]):[0-5]\\d)$', description: 'HH:MM, or auto.' },
        weigh_reminder: { type: 'boolean' }, weigh_reminder_at: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
        weigh_every_days: { type: 'integer', enum: [1, 3, 7, 14] },
        tip_of_the_day: { type: 'boolean' },
        meal_hours: {
          type: 'object', additionalProperties: false,
          properties: Object.fromEntries(MAIN3.map(m => [m, { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }])),
          description: 'HH:MM for the meals that change; the others stay. In the order of the app\'s day, which starts at 05:00 (a dinner at 01:00 is after a lunch at 19:00).',
        },
        weigh_only: { type: 'string', enum: [...WEEK, 'off'], description: 'The weekday of the weekly weigh-in, or off.' },
        family_sees_me: { type: 'boolean', description: 'Whether the family sees on which days this member was active.' },
      },
      additionalProperties: false,
    },
    annotations: SET,
    async run(r, a, ctx) {
      if (!Object.keys(a).length) fail('Nothing to change.');
      const { day } = await r.today();
      const rem = ['log_reminder', 'log_reminder_at', 'weigh_reminder', 'weigh_reminder_at', 'weigh_every_days'].some(k => a[k] !== undefined);
      const p = await writeProfile(ctx, r, q => {
        const next = { ...q };
        if (rem) {
          if (!q.reminders) fail('Reminders were never turned on: they are turned on in the app (Settings ← Reminders), which asks the phone for permission.');
          const log = { on: true, at: '21:00', ...q.reminders.log }, weigh = { on: true, at: '08:00', every: 7, ...q.reminders.weigh };
          if (a.log_reminder !== undefined) log.on = a.log_reminder;
          if (a.log_reminder_at === 'auto') log.auto = true;
          else if (a.log_reminder_at) { log.at = a.log_reminder_at; log.auto = false; }
          if (a.weigh_reminder !== undefined) weigh.on = a.weigh_reminder;
          if (a.weigh_reminder_at) weigh.at = a.weigh_reminder_at;
          if (a.weigh_every_days) weigh.every = a.weigh_every_days;
          next.reminders = { ...q.reminders, log, weigh };
        }
        if (a.tip_of_the_day !== undefined) next.tipOff = !a.tip_of_the_day;
        if (a.family_sees_me === true) delete next.statusHidden;
        if (a.family_sees_me === false) next.statusHidden = true;
        if (a.meal_hours) {
          if (!Object.keys(a.meal_hours).length) fail('meal_hours is empty: give breakfast, lunch or dinner.');
          next.mealHours = { ...(mealHoursOf(q) || DEFAULT_MEAL_HOURS), ...a.meal_hours };
          if (!mealHoursOk(next.mealHours)) fail(`The meals must be in order, breakfast, lunch, dinner; this would make them ${MAIN3.map(m => next.mealHours[m]).join(', ')}.`);
        }
        if (a.weigh_only === 'off') return endWeighOnly(next);
        if (a.weigh_only) {
          if (!canWeighOnly(next, day)) fail('«فقط وزن» is not for this member: not with a possible eating-disorder history, in pregnancy or for a teen.');
          return startWeighOnly(next, day, WEEK.indexOf(a.weigh_only));
        }
        return next;
      });
      return {
        reminders: p.reminders ? { log: p.reminders.log || null, weigh: p.reminders.weigh || null } : 'off',
        weigh_only: weighOnlyChosen(p) ? WEEK[p.weighOnly.dow] : 'off',
        tip_of_the_day: !p.tipOff,
        meal_hours: mealHoursOf(p) || 'not set (the app\'s usual hours)',
        family_sees_me: !p.statusHidden,
      };
    },
  },
  {
    name: 'get_doses',
    title: 'Medicines and supplements (دارو و مکمل)',
    description: 'The member\'s «دارو و مکمل»: what they take again and again (medicines, whey, creatine), with its amount, weekdays, times and whether its alarm is on; and today\'s doses with their key and state (open, took, skip or snooze).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      const [p, notes, now] = await Promise.all([r.profile(), r.notesOf('dose'), doseNow(r, ctx)]);
      const list = doseList(p);
      return {
        now: stamp(now), items: list.map(doseOut),
        today: todayDoses(list, doseMarks(notes), now).map(o => ({ key: o.key, day: o.day, at: o.at, name: o.name, amount: o.amount, state: o.state || 'open' })),
      };
    },
  },
  {
    name: 'get_dose_report',
    title: 'Report of medicines and supplements',
    description: 'Which days the member took what is on their «دارو و مکمل» and which they did not, as the app\'s «گزارش» counts it: totals and missed doses for each item, and each day\'s doses, for the last `days_back` days (30 by default). A dose left unanswered, or answered «این بار نه» (left_out), counts as missed; it may only have been left unmarked, so never scold and never tell them to make up a missed dose: that is for their doctor or pharmacist.',
    inputSchema: { type: 'object', properties: { days_back: { type: 'integer', minimum: 1, maximum: 120 }, id: { ...ID, description: 'Only this item (id from get_doses).' } }, additionalProperties: false },
    annotations: READ,
    async run(r, a, ctx) {
      const [p, notes, now] = await Promise.all([r.profile(), r.notesOf('dose'), doseNow(r, ctx)]);
      const list = doseList(p).filter(d => !a.id || d.id === a.id);
      if (a.id && !list.length) fail(`Nothing with id ${a.id} in «دارو و مکمل».`);
      const marks = doseMarks(notes), from = addDays(now.day, 1 - (a.days_back || 30)), days = range(from, now.day);
      return {
        from, to: now.day,
        items: list.map(d => { const x = doseReport([d], marks, days, now); return { id: d.id, name: d.name, took: x.took, missed: x.missed }; }),
        days: [...doseReport(list, marks, days, now).days].filter(([, l]) => l.length)
          .map(([day, l]) => ({ day, day_fa: faFull(day), doses: l.map(o => ({ key: o.key, name: o.name, at: o.at, result: o.is, ...(o.state === 'skip' ? { left_out: true } : {}) })) })),
      };
    },
  },
  {
    name: 'save_dose',
    title: 'Add or change a medicine or supplement',
    description: 'Adds something the member takes again and again to «دارو و مکمل», or changes it (with its id from get_doses), and the app rings at each time. Only what the member (or their doctor) decided: never suggest a medicine, a supplement, an amount or a time yourself. The alarm needs notifications allowed on the phone, which is done in the app: «بیشتر» ← «دارو و مکمل». It adds no calories to the day; food such as whey is logged with log_food as well.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { ...ID, description: 'To change one. Omit to add.' },
        name: { type: 'string', minLength: 1, maxLength: 60 }, amount: { type: 'string', maxLength: 40, description: 'As they say it, e.g. «۱ قرص», «۵ گرم».' },
        days: { type: 'array', minItems: 1, maxItems: 7, items: { type: 'string', enum: WEEK }, description: 'Omit for every day.' },
        times: { type: 'array', minItems: 1, maxItems: TIMES_MAX, items: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }, description: 'HH:MM, in their own time. Needed for a new one.' },
        alarm: { type: 'boolean', description: 'false turns it off: kept in the list, but with no doses and no alarm until turned on again.' },
      },
      additionalProperties: false,
    },
    annotations: WRITE,
    async run(r, a, ctx) {
      const now = await doseNow(r, ctx), tz = await r.tz(), id = a.id || uid();
      const p = await writeProfile(ctx, r, q => {
        const list = doseList(q);
        if (a.id && !list.some(d => d.id === a.id)) fail(`Nothing with id ${a.id} in «دارو و مکمل».`);
        try {
          return { ...q, doses: { tz: q.doses?.tz || tz, list: putDose(list, { id, name: a.name, amount: a.amount, days: a.days?.map(d => WEEK.indexOf(d)), times: a.times, on: a.alarm }, now) } };
        } catch (e) { return fail(DOSE_ERR[e.code] || String(e.message)); }
      });
      return { [a.id ? 'changed' : 'added']: doseOut(doseList(p).find(d => d.id === id)) };
    },
  },
  {
    name: 'mark_dose',
    title: 'Mark a dose taken',
    description: 'Marks one dose as taken (took), left out this time (skip), or open again, by its key from get_doses. A dose marked took or skip stops ringing. Only when the member says so.',
    inputSchema: { type: 'object', properties: { key: { type: 'string', maxLength: 120 }, state: { type: 'string', enum: ['took', 'skip', 'open'], description: 'Default took.' } }, required: ['key'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const [p, now] = await Promise.all([r.profile(), doseNow(r, ctx)]);
      const day = a.key.slice(5, 15), state = a.state || 'took';
      if (!KEY_RE.test(a.key) || day > now.day || !dayDoses(doseList(p), doseMarks(await r.notesOf('dose')), day).some(o => o.key === a.key)) fail('No such dose: use a key from get_doses.');
      if (state === 'open') await ctx.db.remove('ai_notes', { key: a.key });
      else await ctx.db.upsert('ai_notes', [{ key: a.key, kind: 'dose', text: '', data: { state, at: nowIso(ctx) }, created_at: nowIso(ctx) }], 'user_id,key');
      return { key: a.key, state };
    },
  },
  {
    name: 'delete_dose',
    title: 'Delete a medicine or supplement',
    description: 'Takes one item off «دارو و مکمل» with its alarm and its report (id from get_doses). To stop it and keep the report, use save_dose with alarm false. Ask the member first.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    annotations: DELETE,
    async run(r, a, ctx) {
      let gone;
      await writeProfile(ctx, r, q => {
        gone = doseList(q).find(d => d.id === a.id);
        if (!gone) fail(`Nothing with id ${a.id} in «دارو و مکمل».`);
        return { ...q, doses: { ...q.doses, list: doseList(q).filter(d => d.id !== a.id) } };
      });
      return { deleted: doseOut(gone) };
    },
  },
  {
    name: 'get_rewards',
    title: 'Rewards (جوایز)',
    description: 'The app\'s «جوایز»: things a member earns by keeping a habit (full days of logging in a row or in all, days with five servings of vegetables and fruit, days with a dish from their own recipes). Only the reward they picked counts, from the day they picked it. Each with its goal, how far they are, whether it is earned, and for the one being worked on its rules in plain words (and for a run, its «امان» and «ققنوس»).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async run(r) {
      const [p, now] = await Promise.all([r.profile(), r.today()]);
      const day = now.day;
      const plan = p?.rewardPlan || [];
      const from = [...plan.map(t => t.from), ...REWARDS.map(x => x.since)].sort()[0] || day;
      const [entries, foods, logday, recipes] = await Promise.all([r.entries(from < day ? from : day, day), r.foods(), r.notesOf('logday'), r.notesOf('recipe')]);
      const list = progress({ entries, notes: [...logday, ...recipes], foods, earned: p?.rewards || {}, plan, paused: pausedDays(p?.pauses, day) }, day, REWARDS.filter(x => x.since <= day));
      return {
        working_on: activeKey(plan),
        rewards: list.map(x => ({
          key: x.reward.key, name: x.reward.name, what: x.reward.about, goal: goalText(x.reward, fa),
          progress: { now: x.now, of: x.of }, earned: x.earned, ...(p?.rewards?.[x.reward.key] ? { earned_on: p.rewards[x.reward.key] } : {}),
          ...(x.active ? { working_on: true, rules: goalRules(x.reward, fa) } : {}),
          ...(x.active && x.reward.goal.type === 'fullRun' ? { amans: x.amans, ...(x.phoenix ? { phoenix: x.phoenix } : {}) } : {}),
        })),
      };
    },
  },
  {
    name: 'choose_reward',
    title: 'Pick the reward to work towards',
    description: 'Picks the reward the member works towards (keys from get_rewards). Only one counts at a time, from today; the one they leave keeps its days for when they come back to it.',
    inputSchema: { type: 'object', properties: { key: { type: 'string', enum: REWARDS.map(x => x.key) } }, required: ['key'], additionalProperties: false },
    annotations: SET,
    async run(r, a, ctx) {
      const { day } = await r.today();
      const rw = rewardOf(a.key);
      if (rw.since > day) fail(`«${rw.name}» is not out yet.`);
      const p = await writeProfile(ctx, r, q => {
        if (q.rewards?.[a.key]) fail(`«${rw.name}» is already theirs.`);
        if (activeKey(q.rewardPlan) === a.key) return null;
        return { ...q, rewardPlan: pick(q.rewardPlan, a.key, day), rewardsSeen: [...new Set([...(q.rewardsSeen || []), a.key])] };
      });
      return { working_on: { key: rw.key, name: rw.name, goal: goalText(rw, fa) }, since: (p.rewardPlan || []).find(t => t.key === a.key && !t.to)?.from || day };
    },
  },
];
