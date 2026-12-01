// TanAra's MCP server (supabase/functions/mcp, MCP.md): the protocol and every tool, against an in-memory
// database that answers the same six calls as db.js does over Supabase.
import { suite, test, eq, ok } from './harness.js';
import { handleMessage, handleBody, PROTOCOL_VERSIONS } from '../supabase/functions/mcp/server.js';
import { TOOLS, callTool, clock } from '../supabase/functions/mcp/tools.js';

const clone = x => JSON.parse(JSON.stringify(x));

function fakeDb(tables, rpcs = {}) {
  const rows = t => (tables[t] ||= []);
  const match = (r, o = {}) => Object.entries(o.eq || {}).every(([k, v]) => r[k] === v)
    && Object.entries(o.gte || {}).every(([k, v]) => r[k] >= v) && Object.entries(o.lte || {}).every(([k, v]) => r[k] <= v);
  const keysOf = c => c.split(',').filter(k => k !== 'user_id'); // one member: user_id is always theirs
  return {
    async select(t, o = {}) {
      let out = rows(t).filter(r => match(r, o));
      if (o.order) out = [...out].sort((a, b) => (a[o.order[0]] < b[o.order[0]] ? -1 : a[o.order[0]] > b[o.order[0]] ? 1 : 0) * (o.order[1] === false ? -1 : 1));
      return clone(o.limit ? out.slice(0, o.limit) : out);
    },
    async upsert(t, list, onConflict) {
      for (const row of list) {
        const ks = keysOf(onConflict);
        const old = rows(t).find(r => ks.every(k => r[k] === row[k]));
        if (old) Object.assign(old, clone(row)); else rows(t).push({ user_id: 'me', ...clone(row) });
      }
      return clone(list);
    },
    async insert(t, list) { list.forEach(r => rows(t).push({ user_id: 'me', ...clone(r) })); return clone(list); },
    async update(t, e, patch) { const hit = rows(t).filter(r => match(r, { eq: e })); hit.forEach(r => Object.assign(r, patch)); return clone(hit); },
    async remove(t, e) { const hit = rows(t).filter(r => match(r, { eq: e })); tables[t] = rows(t).filter(r => !hit.includes(r)); return clone(hit); },
    async rpc(name, args) { return rpcs[name](args); },
  };
}

const PROFILE = {
  onboarded: true, sex: 'female', age: 30, heightCm: 165, activity: 'light', startDate: '2026-10-01', goalKg: 65,
  targets: { kcal: 1800, protein: 100, baseWeight: 80, tdee: 2300 }, reminders: { tz: 'Asia/Tehran' }, conditions: ['bp'],
};
const FOODS = [
  { id: 'rice', name: 'برنج', category: 'grain', unit: 'کفگیر', grams: 80, kcal: 100, protein: 2, is_veg: false, created_at: '2026-10-01T00:00:00Z' },
  { id: 'bread', name: 'نان سنگک', category: 'grain', unit: 'کف‌دست', grams: 40, kcal: 110, protein: 4, is_veg: false, unit2: 'نان کامل', grams2: 400, created_at: '2026-10-01T00:00:01Z' },
  { id: 'cheese', name: 'پنیر', category: 'dairy', unit: 'گرم', grams: 1, kcal: 2.5, protein: 0.2, is_veg: false, created_at: '2026-10-01T00:00:02Z' },
  { id: 'salad', name: 'سالاد شیرازی', category: 'veg', unit: 'کاسه', grams: null, kcal: 40, protein: 1, is_veg: true, created_at: '2026-10-01T00:00:03Z' },
  { id: 'apple', name: 'سیب', category: 'fruit', unit: 'عدد', grams: 150, kcal: 80, protein: 0.4, is_veg: false, created_at: '2026-10-01T00:00:04Z' },
];
// 2026-12-01 12:00 in Tehran (08:30 UTC), a Tuesday
const NOON = new Date('2026-12-01T08:30:00Z');

function member(extra = {}) {
  const tables = {
    profile: [{ user_id: 'me', data: clone(PROFILE) }],
    foods: clone(FOODS),
    entries: [
      { id: 'e1', day: '2026-12-01', meal: 'breakfast', food_id: 'bread', name: 'نان سنگک', unit: 'کف‌دست', qty: 2, kcal: 220, protein: 8, is_veg: false, created_at: '2026-12-01T04:00:00Z' },
      { id: 'e2', day: '2026-12-01', meal: 'breakfast', food_id: 'cheese', name: 'پنیر', unit: 'گرم', qty: 30, kcal: 75, protein: 6, is_veg: false, created_at: '2026-12-01T04:00:01Z' },
      { id: 'e3', day: '2026-11-30', meal: 'lunch', food_id: null, name: 'کباب کوبیده', unit: 'سیخ', qty: 2, kcal: 500, protein: 30, is_veg: false, created_at: '2026-11-30T10:00:00Z' },
      { id: 'e4', day: '2026-11-30', meal: 'dinner', food_id: 'salad', name: 'سالاد شیرازی', unit: 'کاسه', qty: 1, kcal: 40, protein: 1, is_veg: true, created_at: '2026-11-30T16:00:00Z' },
    ],
    weights: [{ id: 'w1', day: '2026-11-10', kg: 80, created_at: 'x' }, { id: 'w2', day: '2026-11-24', kg: 79, created_at: 'x' }, { id: 'w3', day: '2026-11-30', kg: 78.6, created_at: 'x' }],
    waists: [],
    activity: [{ id: 'a1', day: '2026-11-30', minutes: 30, created_at: 'x' }],
    ai_notes: [],
    family_shop: [{ id: 's1', user_id: 'other', name: 'ماست', amount: '', food_id: null, done: false, at: 'x' }],
    magazine: [{ week: '2026-11-28', status: 'ready', data: { title: 'خواب و وزن', summary: 'کوتاه', body: 'متن', key_points: ['a'], try_this: 'b', evidence: 'c', sources: [] } }],
    ...extra,
  };
  const db = fakeDb(tables, { family_shop_list: () => tables.family_shop.map(i => ({ ...i, who: i.user_id === 'me' ? 'من' : 'مامان', me: i.user_id === 'me' })) });
  return { tables, ctx: { db, now: NOON } };
}
const call = async (name, args, ctx) => callTool(name, args, ctx);

suite('mcp protocol', () => {
  test('initialize answers the version the client asked for, or the newest', async () => {
    const a = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, {});
    eq(a.result.protocolVersion, '2025-06-18');
    ok(a.result.capabilities.tools, 'offers tools');
    eq(a.result.serverInfo.name, 'tanara');
    eq(a.result.serverInfo.title, 'TanAra', 'the name assistants show (the user\'s choice, 2026-12-01)');
    ok(a.result.instructions.includes('floor_kcal'), 'the safety rules go to every assistant');
    const b = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, {});
    eq(b.result.protocolVersion, PROTOCOL_VERSIONS[0]);
  });

  test('notifications get no answer; unknown methods an error; a batch only its requests', async () => {
    eq(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, {}), null);
    eq((await handleMessage({ jsonrpc: '2.0', id: 3, method: 'nope' }, {})).error.code, -32601);
    eq((await handleMessage({ id: 3, method: 'ping' }, {})).error.code, -32600);
    eq(await handleBody([{ jsonrpc: '2.0', method: 'notifications/initialized' }], {}), null);
    const out = await handleBody([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }], {});
    eq(out, [{ jsonrpc: '2.0', id: 'a', result: {} }]);
  });

  test('every tool is described fully and once', async () => {
    const { result } = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, {});
    eq(result.tools.length, TOOLS.length);
    eq(new Set(result.tools.map(t => t.name)).size, TOOLS.length);
    for (const t of result.tools) {
      ok(/^[a-z_]+$/.test(t.name), `${t.name}: snake_case`);
      ok(t.title && t.description.length > 40, `${t.name}: title and description`);
      eq(t.inputSchema.type, 'object', t.name);
      ok(typeof t.annotations.readOnlyHint === 'boolean' && typeof t.annotations.destructiveHint === 'boolean', `${t.name}: annotations`);
      ok(!('run' in t), `${t.name}: no code in the list`);
    }
    ok(result.tools.filter(t => t.annotations.destructiveHint).every(t => t.name.startsWith('delete_')), 'only deletions are destructive');
  });

  test('a tool call answers JSON text and structured content; a mistake comes back as a tool error', async () => {
    const { ctx } = member();
    const a = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_day', arguments: { day: '2026-12-01' } } }, ctx);
    eq(JSON.parse(a.result.content[0].text), a.result.structuredContent);
    ok(!a.result.isError);
    const b = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_day', arguments: { day: '2026-12-09' } } }, ctx);
    ok(b.result.isError && /after the member's today/.test(b.result.content[0].text), 'a future day');
    const c = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope', arguments: {} } }, ctx);
    eq(c.error.code, -32602);
  });

  test('a database failure is a tool error, not a crash', async () => {
    const broken = { db: { select: async () => { throw new Error('down'); } }, now: NOON };
    const a = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_day', arguments: {} } }, broken);
    ok(a.result.isError);
  });

  test('the logs get short strings and an error\'s kind, never its text', async () => {
    const lines = [];
    const { ctx } = member();
    ctx.log = x => lines.push(x);
    await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 'x'.repeat(500), clientInfo: { name: 'y'.repeat(500), version: 7 } } }, ctx);
    eq([lines[0].asked.length, lines[0].app.length, lines[0].app_version], [64, 64, null]);
    await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'save_food', arguments: { name: 'برنج', unit: 'کفگیر', kcal: 90 } } }, ctx);
    eq(lines[1].error, 'refused');
    await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'log_food', arguments: { items: [{ qty: 1, unit: 'پیمانه‌ی مامان' }], meal: 'x' } } }, ctx);
    eq(lines[2].error, 'arguments');
    const fails = msg => ({ db: { select: async () => { throw new Error(msg); } }, now: NOON, log: x => lines.push(x) });
    await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_day', arguments: {} } }, fails('23505 duplicate key: Key (name)=(سالاد شیرازی) already exists'));
    await handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_day', arguments: {} } }, fails('fetch failed: سالاد'));
    eq([lines[3].error, lines[4].error], ['23505', 'database']);
    ok(!JSON.stringify(lines).includes('برنج') && !JSON.stringify(lines).includes('سالاد') && !JSON.stringify(lines).includes('مامان'), 'no member words in any line');
  });

  test('arguments are checked against the schema', async () => {
    const { ctx } = member();
    eq((await call('get_day', { dya: 'x' }, ctx)).error, 'arguments.dya is not a known argument');
    eq((await call('log_weight', { kg: '80' }, ctx)).error, 'arguments.kg must be a number');
    eq((await call('log_weight', {}, ctx)).error, 'arguments.kg is required');
    eq((await call('log_food', { items: [{ qty: 1, food_id: 'rice' }], meal: 'brunch' }, ctx)).error, 'arguments.meal must be one of breakfast, snack1, lunch, snack2, dinner');
    eq((await call('log_activity', { minutes: 2.5 }, ctx)).error, 'arguments.minutes must be a whole number');
  });
});

suite('mcp time', () => {
  test('the app\'s day starts at 5 am in the member\'s time zone', async () => {
    eq(clock('Asia/Tehran', new Date('2026-12-01T00:30:00Z')), { cal: '2026-12-01', hour: 4, minute: 0 });
    const early = member().ctx;
    early.now = new Date('2026-12-01T00:30:00Z'); // 04:00 in Tehran: still the 30th
    eq((await call('get_day', {}, early)).result.day, '2026-11-30');
    const later = member().ctx;
    later.now = new Date('2026-12-01T02:00:00Z'); // 05:30
    eq((await call('get_day', {}, later)).result.day, '2026-12-01');
  });

  test('days can be given in Jalali, as today or yesterday', async () => {
    const { ctx } = member();
    eq((await call('get_day', { day: '1405-09-10' }, ctx)).result.day, '2026-12-01');
    eq((await call('get_day', { day: '۱۴۰۵/۰۹/۰۹' }, ctx)).result.day, '2026-11-30');
    eq((await call('get_day', { day: 'yesterday' }, ctx)).result.day, '2026-11-30');
    ok(/not a day/.test((await call('get_day', { day: 'Tuesday' }, ctx)).error));
  });
});

suite('mcp reading', () => {
  test('get_day: the meals, totals and what is left, by the app\'s targets', async () => {
    const { ctx } = member();
    const d = (await call('get_day', { day: '2026-12-01' }, ctx)).result;
    eq(d.targets.kcal, 1800);
    eq(d.eaten, { kcal: 295, protein: 14 });
    eq(d.remaining, { kcal: 1505, protein: 86 });
    eq(d.meals.breakfast.items.map(e => e.id), ['e1', 'e2']);
    eq(d.meals.breakfast.items[0].logged_at, '2026-12-01 07:30');
    eq(d.complete, false);
    ok(d.day_fa.includes('آذر'));
  });

  test('get_days: per day and the average of the full days', async () => {
    const { ctx } = member();
    const r = (await call('get_days', { from: '2026-11-29', to: '2026-12-01' }, ctx)).result;
    eq(r.days.map(d => d.kcal), [0, 540, 295]);
    eq(r.days[1].complete, true);
    eq(r.days[1].veg_fruit_servings, 1);
    eq(r.complete_days, 1);
    eq(r.average_of_complete_days.kcal, 540);
    ok(/120 days/.test((await call('get_days', { from: '2026-01-01', to: '2026-12-01' }, ctx)).error));
  });

  test('get_overview: targets, safety flags, trend and the tip', async () => {
    const { ctx } = member();
    const o = (await call('get_overview', {}, ctx)).result;
    eq(o.now.day, '2026-12-01');
    eq(o.now.meal_now, 'lunch');
    eq(o.targets.floor_kcal, 1200);
    eq(o.profile.conditions, [{ key: 'bp', label: 'فشار خون' }]);
    eq(o.profile.eating_disorder_history, false);
    eq(o.weight.latest, { day: '2026-11-30', kg: 78.6 });
    eq(o.activity_this_week.minutes, 30);
    ok(o.tip_of_the_day?.title, 'a tip');
    const fresh = member({ profile: [{ user_id: 'me', data: {} }] }).ctx;
    eq((await call('get_overview', {}, fresh)).result.onboarded, false);
  });

  test('search_foods: exact and starting matches first, with per-100 g numbers', async () => {
    const { ctx } = member();
    const r = (await call('search_foods', { query: 'نان' }, ctx)).result;
    eq(r.foods.map(f => f.id), ['bread']);
    eq(r.foods[0].kcal_per_100g, 275);
    eq(r.foods[0].unit2, 'نان کامل');
    eq((await call('search_foods', { category: 'dairy' }, ctx)).result.foods.map(f => f.id), ['cheese']);
  });

  test('get_body: the trend of «پیشرفت»', async () => {
    const { ctx } = member();
    const b = (await call('get_body', {}, ctx)).result;
    eq(b.weight.avg7_kg, 78.6); // only 11-30 is in the 7 days to 12-01
    eq(b.weight.change_since_first_kg, -1.4);
    ok(b.weight.pace_kg_per_week_4w < 0, 'losing');
    eq(b.goal_weight_kg, 65);
    eq(b.activity.weeks[0].minutes, 30);
  });

  test('shopping list and magazine', async () => {
    const { ctx } = member();
    eq((await call('get_shopping_list', {}, ctx)).result.items, [{ id: 's1', name: 'ماست', amount: '', for: 'مامان', mine: false, bought: false }]);
    eq((await call('get_articles', {}, ctx)).result.articles[0].title, 'خواب و وزن');
    eq((await call('get_articles', { week: '2026-11-28' }, ctx)).result.body, 'متن');
    ok((await call('get_articles', { week: '2026-01-03' }, ctx)).error);
  });
});

suite('mcp writing', () => {
  test('log_food: bank foods take their numbers from the bank, in any of their units', async () => {
    const { ctx, tables } = member();
    const r = (await call('log_food', { meal: 'lunch', items: [
      { food_id: 'rice', qty: 2 },
      { food_id: 'bread', qty: 0.25, unit: 'نان کامل', kcal: 9999 },
      { food_id: 'cheese', qty: 40, unit: 'گرم' },
    ] }, ctx)).result;
    eq(r.logged.map(e => [e.name, e.unit, e.kcal]), [['برنج', 'کفگیر', 200], ['نان سنگک', 'نان کامل', 275], ['پنیر', 'گرم', 100]]);
    eq(r.day, '2026-12-01');
    eq(r.day_totals.eaten.kcal, 295 + 575);
    eq(tables.entries.length, 7);
    ok(tables.entries.every(e => e.id && e.created_at), 'rows like the app\'s');
  });

  test('log_food: a food not in the bank needs its calories; the meal follows the hour', async () => {
    const { ctx } = member();
    ok(/give its calories/.test((await call('log_food', { items: [{ name: 'قرمه‌سبزی', qty: 1, unit: 'پرس' }] }, ctx)).error));
    const r = (await call('log_food', { items: [{ name: 'قرمه‌سبزی', qty: 1, unit: 'پرس', kcal: 450, protein: 22.34 }] }, ctx)).result;
    eq(r.meal, 'lunch');
    eq(r.logged[0].protein, 22.3);
    eq(r.logged[0].food_id, null);
    ok(/no food with id/.test((await call('log_food', { items: [{ food_id: 'nope', qty: 1 }] }, ctx)).error));
    ok(/is measured in/.test((await call('log_food', { items: [{ food_id: 'rice', qty: 1, unit: 'بشقاب' }] }, ctx)).error));
    ok(/cannot be logged in grams/.test((await call('log_food', { items: [{ food_id: 'salad', qty: 100, unit: 'گرم' }] }, ctx)).error));
    ok(/after the member's today/.test((await call('log_food', { day: '2026-12-02', items: [{ food_id: 'rice', qty: 1 }] }, ctx)).error));
  });

  test('update_entry: a new amount moves calories in proportion', async () => {
    const { ctx, tables } = member();
    const r = (await call('update_entry', { id: 'e2', qty: 60 }, ctx)).result;
    eq([r.after.qty, r.after.kcal, r.after.protein], [60, 150, 12]);
    const c = (await call('update_entry', { id: 'e3', qty: 1 }, ctx)).result;
    eq([c.after.kcal, c.after.protein], [250, 15]);
    eq((await call('update_entry', { id: 'e3', meal: 'dinner', day: '2026-11-29' }, ctx)).result.after.day, '2026-11-29');
    ok(/new unit/.test((await call('update_entry', { id: 'e3', unit: 'پرس' }, ctx)).error));
    ok(!('user_id' in tables.entries.find(e => e.id === 'e3')) || tables.entries.find(e => e.id === 'e3').user_id === 'me');
    ok(/No entry/.test((await call('update_entry', { id: 'zzz', qty: 1 }, ctx)).error));
  });

  test('delete_entry', async () => {
    const { ctx, tables } = member();
    eq((await call('delete_entry', { id: 'e1' }, ctx)).result.deleted.name, 'نان سنگک');
    eq(tables.entries.some(e => e.id === 'e1'), false);
    ok((await call('delete_entry', { id: 'e1' }, ctx)).error);
  });

  test('log_weight: one a day, the trend comes back', async () => {
    const { ctx, tables } = member();
    const r = (await call('log_weight', { kg: 78.24 }, ctx)).result;
    eq(r.recorded, { day: '2026-12-01', kg: 78.2 });
    const again = (await call('log_weight', { kg: 78.4 }, ctx)).result;
    eq(again.replaced_kg, 78.2);
    eq(tables.weights.filter(w => w.day === '2026-12-01').length, 1);
    eq((await call('delete_measurement', { kind: 'weight', day: 'today' }, ctx)).result.deleted.value, 78.4);
    ok((await call('delete_measurement', { kind: 'waist', day: 'today' }, ctx)).error);
  });

  test('log_activity: adds by default, sets, and 0 removes', async () => {
    const { ctx, tables } = member();
    eq((await call('log_activity', { minutes: 20, day: '2026-11-30' }, ctx)).result.minutes_that_day, 50);
    eq((await call('log_activity', { minutes: 45, day: '2026-11-30', mode: 'set' }, ctx)).result.week.minutes, 45);
    await call('log_activity', { minutes: 0, day: '2026-11-30', mode: 'set' }, ctx);
    eq(tables.activity.length, 0);
  });

  test('set_day_complete writes the app\'s own mark', async () => {
    const { ctx, tables } = member();
    await call('set_day_complete', { day: '2026-11-30', complete: false }, ctx);
    eq(tables.ai_notes[0].key, 'logday:2026-11-30');
    eq(tables.ai_notes[0].data, { full: false });
    eq((await call('get_day', { day: '2026-11-30' }, ctx)).result.complete, false);
  });

  test('save_food: a new food, no second copy, and a correction', async () => {
    const { ctx, tables } = member();
    const r = (await call('save_food', { name: 'ماست یونانی', unit: 'گرم', kcal: 0.97, protein: 0.09, category: 'dairy' }, ctx)).result;
    eq(r.added.grams_per_unit, 1);
    ok(/already in the bank/.test((await call('save_food', { name: 'برنج', unit: 'کفگیر', kcal: 90 }, ctx)).error));
    ok(/needs `kcal`/.test((await call('save_food', { name: 'چیز', unit: 'عدد' }, ctx)).error));
    const c = (await call('save_food', { id: 'rice', kcal: 110 }, ctx)).result;
    eq([c.before.kcal_per_unit, c.corrected.kcal_per_unit, c.corrected.grams_per_unit], [100, 110, 80]);
    eq(tables.foods.length, 6);
  });

  test('shopping: add (linked to the bank by name) and tick', async () => {
    const { ctx, tables } = member();
    const r = (await call('add_to_shopping_list', { items: [{ name: 'برنج', amount: '۲ کیلو' }, { name: 'نمک' }] }, ctx)).result;
    eq(r.added.length, 2);
    eq(tables.family_shop.find(i => i.name === 'برنج').food_id, 'rice');
    eq((await call('mark_shopping_bought', { ids: ['s1', 'zz'] }, ctx)).result.not_found, ['zz']);
    eq(tables.family_shop.find(i => i.id === 's1').done, true);
  });
});
