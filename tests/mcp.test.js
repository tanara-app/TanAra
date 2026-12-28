// TanAra's MCP server (supabase/functions/mcp, MCP.md): the protocol and every tool, against an in-memory
// database that answers the same six calls as db.js does over Supabase.
import { ARTICLES } from '../js/data/articles.js';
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
      return clone(list.map(r => ({ user_id: 'me', ...r })));
    },
    async insert(t, list) { list.forEach(r => rows(t).push({ user_id: 'me', ...clone(r) })); return clone(list); },
    async update(t, e, patch) { const hit = rows(t).filter(r => match(r, { eq: e })); hit.forEach(r => Object.assign(r, patch)); return clone(hit); },
    async remove(t, e) { const hit = rows(t).filter(r => match(r, { eq: e })); tables[t] = rows(t).filter(r => !hit.includes(r)); return clone(hit); },
    async rpc(name, args) { return rpcs[name](args); },
    async fileUrl(bucket, path, seconds) { return `https://files.test/${bucket}/${path}?for=${seconds}`; },
    async uploadUrl(bucket, path) { return `https://files.test/put/${bucket}/${path}`; },
    async fileStart(bucket, path) { return tables.sent?.[`${bucket}/${path}`] ?? null; },
    async removeFile(bucket, path) { delete tables.sent?.[`${bucket}/${path}`]; (tables.removed_files ||= []).push(`${bucket}/${path}`); },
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

function member(extra = {}, rpcs = {}) {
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
    ...extra,
  };
  const db = fakeDb(tables, { family_shop_list: () => tables.family_shop.map(i => ({ ...i, who: i.user_id === 'me' ? 'من' : 'مامان', me: i.user_id === 'me' })), ...rpcs });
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
    const list = (await call('get_articles', {}, ctx)).result.articles;
    eq(list.length, ARTICLES.length);
    eq((await call('get_articles', { id: list[0].id }, ctx)).result.body, ARTICLES[0].body);
    ok((await call('get_articles', { id: 'nope' }, ctx)).error);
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

suite('mcp kitchen', () => {
  test('get_meal_budgets: every meal\'s part of the day and its room now', async () => {
    const { ctx } = member();
    const b = (await call('get_meal_budgets', { day: '2026-12-01' }, ctx)).result;
    eq(b.meals.map(m => m.meal), ['breakfast', 'snack1', 'lunch', 'snack2', 'dinner']);
    eq(b.eaten_kcal, 295);
    eq(b.remaining_kcal, 1505);
    eq(b.meals[0].eaten_kcal, 295);
    const pct = b.meals.reduce((s, m) => s + m.part_of_day_pct, 0);
    ok(pct >= 98 && pct <= 102, `parts add up to the day (${pct})`);
    ok(b.meals.find(m => m.meal === 'lunch').room_kcal > 300, 'lunch has room');
    eq(b.shares_from, 'the app\'s usual shares');
    ok(b.member_safety && b.member_safety.floor_kcal === 1200, 'safety flags travel with the numbers');
    // late in the evening the empty meals before dinner keep nothing back
    const late = member();
    late.ctx.now = new Date('2026-12-01T18:30:00Z');
    const n = (await call('get_meal_budgets', { day: '2026-12-01' }, late.ctx)).result;
    eq(n.meals.filter(m => m.passed).map(m => m.meal), ['snack1', 'lunch', 'snack2']);
    eq(n.meals.find(m => m.meal === 'dinner').room_kcal, n.remaining_kcal);
    // before dinner's hour too, with the afternoon snack still open (2026-12-26)
    late.ctx.now = new Date('2026-12-01T14:30:00Z');
    const a = (await call('get_meal_budgets', { day: '2026-12-01' }, late.ctx)).result;
    eq(a.meals.filter(m => m.passed).map(m => m.meal), ['snack1', 'lunch']);
    eq(a.meals.find(m => m.meal === 'dinner').room_kcal, a.remaining_kcal);
  });

  test('suggest_portions: the usual plate, fitted to the meal, and amounts the member fixed', async () => {
    const { ctx } = member();
    const r = (await call('suggest_portions', { meal: 'lunch', foods: [{ food_id: 'rice' }, { food_id: 'cheese' }] }, ctx)).result;
    eq(r.meal, 'lunch');
    eq(r.items.map(i => i.food_id), ['rice', 'cheese']);
    ok(r.items.every(i => i.qty > 0 && i.kcal > 0), 'an amount for each');
    ok(r.total.kcal <= r.room_kcal + 5, `fits the room (${r.total.kcal} of ${r.room_kcal})`);
    eq(r.items[0].grams, Math.round(r.items[0].qty * 80));
    const fixed = (await call('suggest_portions', { meal: 'lunch', foods: [{ food_id: 'rice', qty: 160, unit: 'گرم' }, { food_id: 'cheese' }] }, ctx)).result;
    eq([fixed.items[0].qty, fixed.items[0].fixed_by_member], [2, true]);
    ok(/food_id or a recipe_id/.test((await call('suggest_portions', { foods: [{ food_id: 'rice', recipe_id: 'x' }] }, ctx)).error));
    ok(/is measured in/.test((await call('suggest_portions', { foods: [{ food_id: 'rice', qty: 1, unit: 'بشقاب' }] }, ctx)).error));
    ok(/no food with id/.test((await call('suggest_portions', { foods: [{ food_id: 'nope' }] }, ctx)).error));
  });

  test('save_recipe: the pot\'s numbers per serving, kept in the bank, logged and deleted', async () => {
    const { ctx, tables } = member();
    const s = (await call('save_recipe', {
      name: 'عدس‌پلو', unit: 'پرس', servings: 4, steps: ['عدس را بپز', 'با برنج دم کن'],
      ingredients: [{ name: 'برنج', grams: 400, food_id: 'rice' }, { name: 'عدس', grams: 200, kcal_per_100g: 116, protein_per_100g: 9 }],
    }, ctx)).result;
    eq(s.saved.name, 'عدس‌پلو');
    eq(s.saved.pot.kcal, 500 + 232);
    eq(s.saved.kcal_per_unit, 183);
    ok(s.bank_food && tables.foods.some(f => f.id === s.bank_food.id && f.unit === 'پرس'), 'kept in the bank');
    const id = s.saved.id;
    eq((await call('get_recipes', {}, ctx)).result.recipes.map(x => x.id), [id]);
    ok(/already saved/.test((await call('save_recipe', { name: 'عدس‌پلو', ingredients: [{ name: 'برنج', grams: 100, food_id: 'rice' }] }, ctx)).error));
    ok(/give kcal_per_100g/.test((await call('save_recipe', { name: 'آش', ingredients: [{ name: 'رشته', grams: 100 }] }, ctx)).error));
    const logged = (await call('log_food', { meal: 'dinner', items: [{ recipe_id: id, qty: 1 }] }, ctx)).result.logged[0];
    eq([logged.name, logged.unit, logged.kcal, logged.food_id], ['عدس‌پلو', 'پرس', 183, s.bank_food.id]);
    const ch = (await call('save_recipe', { id, name: 'عدس‌پلو', servings: 6, ingredients: [{ name: 'برنج', grams: 400, food_id: 'rice' }, { name: 'عدس', grams: 200, kcal_per_100g: 116, protein_per_100g: 9 }] }, ctx)).result;
    eq([ch.changed.id, ch.changed.kcal_per_unit, ch.bank_food.id], [id, 122, s.bank_food.id]);
    eq(tables.foods.filter(f => f.name === 'عدس‌پلو').length, 1);
    eq((await call('delete_recipe', { id }, ctx)).result.bank_food_kept, s.bank_food.id);
    eq((await call('get_recipes', {}, ctx)).result.recipes.length, 0);
  });

  test('save_recipe without the bank: logged by recipe_id with no food link', async () => {
    const { ctx, tables } = member();
    const s = (await call('save_recipe', { name: 'املت', add_to_bank: false, ingredients: [{ name: 'تخم‌مرغ', grams: 100, kcal_per_100g: 155, protein_per_100g: 13 }] }, ctx)).result;
    eq(s.bank_food, undefined);
    eq(tables.foods.length, 5);
    const e = (await call('log_food', { items: [{ recipe_id: s.saved.id, qty: 1 }] }, ctx)).result.logged[0];
    eq([e.name, e.kcal, e.food_id], ['املت', 155, null]);
    ok(/already a food in the bank/.test((await call('save_recipe', { name: 'پنیر', ingredients: [{ name: 'شیر', grams: 100, kcal_per_100g: 60 }] }, ctx)).error));
  });

  test('packs: save, list by meal and delete', async () => {
    const { ctx } = member();
    const s = (await call('save_pack', { name: 'صبحانه‌ی همیشگی', meals: ['breakfast'], food_ids: ['bread', 'cheese', 'bread'] }, ctx)).result;
    eq(s.saved.foods, ['نان سنگک', 'پنیر']);
    eq((await call('get_packs', { meal: 'breakfast' }, ctx)).result.packs[0].foods.map(f => f.food_id), ['bread', 'cheese']);
    eq((await call('get_packs', { meal: 'dinner' }, ctx)).result.count, 0);
    ok(/No food with id/.test((await call('save_pack', { name: 'x', meals: ['lunch'], food_ids: ['rice', 'nope'] }, ctx)).error));
    // the same foods for another meal: the one pack gets it
    const again = (await call('save_pack', { name: 'عصرانه', meals: ['snack'], food_ids: ['cheese', 'bread'] }, ctx)).result.saved;
    eq([again.id, again.name, again.meals], [s.saved.id, 'صبحانه‌ی همیشگی', ['breakfast', 'snack']]);
    eq((await call('get_packs', { meal: 'snack2' }, ctx)).result.count, 1);
    eq((await call('save_pack', { id: again.id, name: again.name, meals: ['dinner'], food_ids: ['bread', 'cheese'] }, ctx)).result.saved.meals, ['dinner']);
    await call('delete_pack', { id: s.saved.id }, ctx);
    eq((await call('get_packs', {}, ctx)).result.count, 0);
  });

  test('delete_food: gone from the bank, past entries and recipes keep going', async () => {
    const { ctx, tables } = member();
    const s = (await call('save_recipe', { name: 'سالاد میوه', ingredients: [{ name: 'سیب', grams: 300, food_id: 'apple' }] }, ctx)).result;
    eq((await call('delete_food', { id: s.bank_food.id }, ctx)).result.deleted.name, 'سالاد میوه');
    eq(tables.ai_notes.find(n => n.key === `recipe:${s.saved.id}`).data.food_id, null);
    await call('delete_food', { id: 'bread' }, ctx);
    ok(!tables.foods.some(f => f.id === 'bread') && tables.entries.some(e => e.food_id === 'bread'), 'entries keep their numbers');
    ok((await call('delete_food', { id: 'bread' }, ctx)).error);
  });

  test('delete_shopping_items: one\'s own items or bought ones, never someone else\'s still needed', async () => {
    const { ctx, tables } = member();
    ok(/added by مامان/.test((await call('delete_shopping_items', { ids: ['s1'] }, ctx)).error));
    const mine = (await call('add_to_shopping_list', { items: [{ name: 'نمک' }] }, ctx)).result.added[0];
    await call('mark_shopping_bought', { ids: ['s1'] }, ctx);
    const r = (await call('delete_shopping_items', { ids: [mine.id, 's1', 'zz'] }, ctx)).result;
    eq(r.removed.length, 2);
    eq(r.kept, [{ id: 'zz', why: 'not on the list' }]);
    eq(tables.family_shop.length, 0);
  });
});

suite('mcp health', () => {
  const SHEET = {
    day: '1405-09-01', previous_day: '1405-06-01', lab: 'آزمایشگاه نمونه', rows: [
      { key: 'fbs', name: 'FBS', value: '126', unit: 'mg/dl', range: '70-100', previous: '110' },
      { key: 'hba1c', name: 'HbA1c', value: '6.8', unit: '%', range: '4-5.6' },
      { key: 'fbs', name: 'Glucose', value: '120', unit: 'mg/dl' },
      { key: 'ldl', name: 'LDL', value: '9999', unit: 'mg/dl' },
      { key: 'other', name: 'Homocysteine', value: '12', unit: 'µmol/L', range: '5-15' },
    ],
  };

  test('save_lab_sheet: checked as the app checks, the impossible left out', async () => {
    const { ctx, tables } = member();
    const s = (await call('save_lab_sheet', SHEET, ctx)).result;
    eq(s.saved.day, '2026-11-22');
    eq(s.saved.tests, 3);
    eq(s.not_saved.map(x => x.name), ['LDL']);
    eq(s.left_out_twice, ['Glucose']);
    const n = tables.ai_notes.find(x => x.kind === 'lab');
    eq(n.key, `lab:${s.saved.id}`);
    eq(n.data.rows.find(x => x.k === 'fbs').v, 126);
    ok(/must be before day/.test((await call('save_lab_sheet', { ...SHEET, previous_day: '2026-12-01' }, ctx)).error));
    ok(/None of the results/.test((await call('save_lab_sheet', { day: '2026-11-22', rows: [{ key: 'ldl', name: 'LDL', value: '9999', unit: 'mg/dl' }] }, ctx)).error));
  });

  test('attach_lab_pdf: a link first, kept only once a real PDF arrived', async () => {
    const { ctx, tables } = member();
    eq((await call('save_lab_sheet', SHEET, ctx)).result.pdf, undefined, 'no link unless there is a PDF');
    const s = (await call('save_lab_sheet', { ...SHEET, has_pdf: true }, ctx)).result;
    const id = s.saved.id, at = `labs/me/${id}.pdf`;
    const file = () => tables.ai_notes.find(n => n.key === `lab:${id}`).data.file;
    eq(s.pdf.upload_link, `https://files.test/put/${at}`);
    const first = (await call('attach_lab_pdf', { sheet_id: id }, ctx)).result;
    eq([first.attached, first.upload_link, file()], [false, s.pdf.upload_link, undefined]);
    tables.sent = { [at]: 'JVBERi0xLjQK' };
    const wrong = (await call('attach_lab_pdf', { sheet_id: id }, ctx)).result;
    ok(!wrong.attached && /not a PDF/.test(wrong.problem) && wrong.upload_link);
    eq([tables.sent[at], file()], [undefined, undefined]);
    tables.sent[at] = '%PDF-1.4 …';
    eq((await call('attach_lab_pdf', { sheet_id: id }, ctx)).result.attached, true);
    eq(file(), `me/${id}.pdf`);
    eq(tables.ai_notes.find(n => n.key === `lab:${id}`).data.rows.length, 3, 'the numbers stay');
    eq((await call('attach_lab_pdf', { sheet_id: id }, ctx)).result.already, true);
    ok(/No lab sheet/.test((await call('attach_lab_pdf', { sheet_id: 'x' }, ctx)).error));
    ctx.db.uploadUrl = async () => { throw new Error('storage down'); };
    const saved = (await call('save_lab_sheet', { ...SHEET, has_pdf: true }, ctx)).result;
    ok(saved.saved.id && saved.pdf.failed, 'the numbers are saved even without a link');
  });

  test('get_labs: the latest of each test, a test over time, one sheet; delete takes its PDF too', async () => {
    const { ctx, tables } = member();
    const id = (await call('save_lab_sheet', SHEET, ctx)).result.saved.id;
    const all = (await call('get_labs', {}, ctx)).result;
    eq(all.sheets.map(x => x.id), [id]);
    const fbs = all.latest.find(x => x.key === 'fbs');
    eq([fbs.value, fbs.status, fbs.before, fbs.before_day], ['126', 'high', '110', '2026-08-23']);
    ok(all.conditions_the_numbers_point_to?.some(x => x.key === 'diabetes'), 'a hint to raise with the doctor');
    eq((await call('get_labs', { test: 'hba1c' }, ctx)).result.values, [{ day: '2026-11-22', value: '6.8' }]);
    ok(/No results/.test((await call('get_labs', { test: 'tsh' }, ctx)).error));
    tables.ai_notes[0].data.file = 'me/lab.pdf';
    const one = (await call('get_labs', { sheet_id: id }, ctx)).result;
    eq(one.rows.length, 3);
    eq(one.pdf_link_10_minutes, undefined, 'a link that anyone can open only when asked for');
    eq((await call('get_labs', { sheet_id: id, pdf_link: true }, ctx)).result.pdf_link_10_minutes, 'https://files.test/labs/me/lab.pdf?for=600');
    eq((await call('delete_lab_sheet', { id }, ctx)).result.deleted.tests, 3);
    eq(tables.removed_files, ['labs/me/lab.pdf', `labs/me/${id}.pdf`]);
    eq((await call('get_labs', {}, ctx)).result.sheets, []);
  });
});

suite('mcp account', () => {
  test('update_profile: the goal weight is held to the app\'s rules', async () => {
    const { ctx, tables } = member();
    ok(/underweight/.test((await call('update_profile', { goal_weight_kg: 45 }, ctx)).error));
    ok(/below their weight now/.test((await call('update_profile', { goal_weight_kg: 85 }, ctx)).error));
    const r = (await call('update_profile', { goal_weight_kg: 62 }, ctx)).result;
    eq(r.changed, { goal_weight_kg: 62 });
    eq(r.targets_worked_out_again, undefined);
    eq(tables.profile[0].data.goalKg, 62);
    ok(r.member_safety, 'safety flags');
  });

  test('update_profile: a new condition works the targets out again and clears hand-set ones', async () => {
    const { ctx, tables } = member();
    tables.profile[0].data.targets.manualKcal = 1500;
    const r = (await call('update_profile', { add_conditions: ['diabetes'], remove_conditions: ['bp'] }, ctx)).result;
    eq(tables.profile[0].data.conditions, ['diabetes']);
    eq(tables.profile[0].data.kidneyAsked, true);
    eq([r.targets_worked_out_again, r.targets_set_by_hand_cleared], [true, true]);
    eq(tables.profile[0].data.targets.manualKcal, undefined);
    eq(tables.profile[0].data.targets.baseWeight, 78.6);
    ok(r.tell_the_member === undefined || /doctor/.test(r.tell_the_member));
    ok((await call('update_profile', { medications: 'x' }, ctx)).error, 'the free text of medicines is gone (2026-12-27)');
    ok(/women only/.test((await call('update_profile', { sex: 'male', pregnancy: 'pregnant' }, ctx)).error));
    eq(tables.profile[0].data.sex, 'female', 'a refused change writes nothing');
  });

  test('set_targets: with kidney disease protein stays a limit, even by hand', async () => {
    const { ctx, tables } = member();
    tables.profile[0].data.conditions = ['kidney'];
    const day = (await call('get_day', {}, ctx)).result;
    ok(day.member_safety.protein_is_limit, 'the limit is in every answer');
    ok(/is a limit of \d+ g/.test((await call('set_targets', { action: 'manual', protein: 150 }, ctx)).error));
    eq(tables.profile[0].data.targets.manualProtein, undefined, 'nothing written');
    await call('set_targets', { action: 'manual', protein: 40 }, ctx);
    ok((await call('get_day', {}, ctx)).result.member_safety.protein_is_limit, 'still a limit when set by hand');
  });

  test('set_targets: by hand never under the floor; back to worked out', async () => {
    const { ctx, tables } = member();
    const m = (await call('set_targets', { action: 'manual', kcal: 900, protein: 90 }, ctx)).result;
    eq(m.raised_to_floor, 1200);
    eq([m.after.kcal, m.after.protein], [1200, 90]);
    eq((await call('get_overview', {}, ctx)).result.targets.kcal, 1200);
    const c = (await call('set_targets', { action: 'clear_manual' }, ctx)).result;
    eq(c.after.kcal, 1800);
    const re = (await call('set_targets', { action: 'recalculate' }, ctx)).result;
    eq(re.from_weight_kg, 78.6);
    eq(tables.profile[0].data.targets.computedAt, '2026-12-01');
    ok(re.after.kcal >= 1200, 'never under the floor');
  });

  test('change_phase: a break while losing, then maintenance and its options', async () => {
    const { ctx, tables } = member();
    ok(/already losing/.test((await call('change_phase', { action: 'loss' }, ctx)).error));
    const b = (await call('change_phase', { action: 'break' }, ctx)).result;
    eq([b.before.phase, b.after.phase], ['loss', 'break']);
    ok(b.break_until > '2026-12-01', 'the break has an end');
    ok(/already on/.test((await call('change_phase', { action: 'break' }, ctx)).error));
    eq((await call('change_phase', { action: 'end_break' }, ctx)).result.after.phase, 'loss');
    const m = (await call('change_phase', { action: 'maintain' }, ctx)).result;
    eq(m.after.phase, 'maintain');
    eq(tables.profile[0].data.maintainFrom.day, '2026-12-01');
    ok(/only in maintenance/i.test((await call('change_phase', { action: 'break' }, ctx)).error) || /only while losing/.test((await call('change_phase', { action: 'break' }, ctx)).error));
    await call('change_phase', { action: 'light_logging_on' }, ctx);
    eq(tables.profile[0].data.lightLog, true);
    eq((await call('change_phase', { action: 'loss' }, ctx)).result.after.phase, 'loss');
  });

  test('get_family_status: days only, this member first; and who sees them', async () => {
    let asked;
    const row = o => ({ user_id: 'x', me: false, state: null, food: [], move: [], seen: [], last: null, ...o });
    const { ctx, tables } = member({}, { family_status: a => { asked = a; return [
      row({ name: 'الف', state: 'pause' }),
      row({ name: 'ی', me: true, food: ['2026-11-30', '2026-12-01'], move: ['2026-11-30'], seen: ['2026-11-30', '2026-12-01'], last: '2026-12-01' }),
    ]; } });
    const f = (await call('get_family_status', {}, ctx)).result;
    eq(asked, { since: '2026-11-07', day: '2026-12-01' });
    eq(f.members, [
      { name: 'ی', me: true, active_today: true, last_active_day: '2026-12-01', paused: false, active_days: 2, days_in_a_row: 2, food_days: ['2026-11-30', '2026-12-01'], activity_days: ['2026-11-30'] },
      { name: 'الف', me: false, active_today: false, last_active_day: null, paused: true, active_days: 0, days_in_a_row: 0, food_days: [], activity_days: [] },
    ]);
    eq((await call('update_settings', { family_sees_me: false }, ctx)).result.family_sees_me, false);
    eq(tables.profile[0].data.statusHidden, true);
    eq((await call('update_settings', { family_sees_me: true }, ctx)).result.family_sees_me, true);
    eq(tables.profile[0].data.statusHidden, undefined);
  });

  test('set_pause, update_settings and the tip', async () => {
    const { ctx, tables } = member();
    const p = (await call('set_pause', { days: 3 }, ctx)).result;
    eq(p.paused, { from: '2026-12-01', to: '2026-12-03' });
    eq((await call('set_pause', { end: true }, ctx)).result.paused, false);
    ok(/no pause going on/.test((await call('set_pause', { end: true }, ctx)).error));
    ok((await call('set_pause', {}, ctx)).error);
    const s = (await call('update_settings', { log_reminder_at: '22:30', weigh_every_days: 3, tip_of_the_day: false }, ctx)).result;
    eq([s.reminders.log.at, s.reminders.log.auto, s.reminders.weigh.every, s.tip_of_the_day], ['22:30', false, 3, false]);
    eq(tables.profile[0].data.reminders.tz, 'Asia/Tehran', 'the time zone stays');
    eq((await call('get_overview', {}, ctx)).result.tip_of_the_day, undefined);
    delete tables.profile[0].data.reminders;
    ok(/turned on in the app/.test((await call('update_settings', { log_reminder: true }, ctx)).error));
  });

  test('meal hours: set, checked, and used for the shares', async () => {
    const { ctx, tables } = member();
    const set = h => call('update_settings', { meal_hours: h }, ctx);
    eq((await set({ breakfast: '09:00', lunch: '13:00', dinner: '18:00' })).result.meal_hours, { breakfast: '09:00', lunch: '13:00', dinner: '18:00' });
    eq((await set({ dinner: '18:30' })).result.meal_hours.dinner, '18:30', 'one alone, the others stay');
    eq(tables.profile[0].data.mealHours.lunch, '13:00');
    ok(/in order/.test((await set({ lunch: '19:00' })).error));
    ok((await set({ lunch: '1pm' })).error && (await set({})).error && (await set({ snack2: '16:00' })).error);
    eq(tables.profile[0].data.mealHours.lunch, '13:00', 'nothing written');
    // 17:45 in Tehran: an hour before dinner at 18:30 has come
    ctx.now = new Date('2026-12-01T14:15:00Z');
    const o = (await call('get_overview', {}, ctx)).result;
    eq([o.now.meal_now, o.settings.meal_hours.dinner], ['dinner', '18:30']);
    const b = (await call('get_meal_budgets', {}, ctx)).result;
    eq(b.meals.find(m => m.meal === 'snack2').passed, true);
    eq(b.meals.find(m => m.meal === 'dinner').room_kcal, b.remaining_kcal);
  });

  test('«فقط وزن»: on with a weekday, in the overview, off again', async () => {
    const { ctx, tables } = member();
    const s = (await call('update_settings', { weigh_only: 'saturday' }, ctx)).result;
    eq(s.weigh_only, 'saturday');
    eq([tables.profile[0].data.weighOnly.dow, tables.profile[0].data.weighOnly.from], [6, '2026-12-01']);
    eq((await call('get_overview', {}, ctx)).result.settings.weigh_only.day, 'saturday');
    eq((await call('update_settings', { weigh_only: 'off' }, ctx)).result.weigh_only, 'off');
    eq(tables.profile[0].data.weighOnly, undefined);
    tables.profile[0].data.edHistory = 'yes';
    ok(/not for this member/.test((await call('update_settings', { weigh_only: 'monday' }, ctx)).error));
  });

  test('rewards: the list, and picking one', async () => {
    const { ctx, tables } = member();
    const g = (await call('get_rewards', {}, ctx)).result;
    ok(g.rewards.length >= 4 && g.rewards.every(x => x.goal && x.progress), 'every reward with its goal');
    eq(g.working_on, null);
    const c = (await call('choose_reward', { key: 'shab' }, ctx)).result;
    eq([c.working_on.key, c.since], ['shab', '2026-12-01']);
    eq(tables.profile[0].data.rewardsSeen, ['shab']);
    const after = (await call('get_rewards', {}, ctx)).result;
    eq(after.working_on, 'shab');
    ok(after.rewards.find(x => x.key === 'shab').rules, 'the rules of the one worked on');
    tables.profile[0].data.rewards = { parniyan: '2026-11-25' };
    ok(/already theirs/.test((await call('choose_reward', { key: 'parniyan' }, ctx)).error));
  });

  test('a profile changed by the app at the same moment is read again, not overwritten', async () => {
    const { ctx, tables } = member();
    tables.profile[0].updated_at = 'v1';
    const update = ctx.db.update;
    let first = true;
    ctx.db.update = async (t, e, patch) => {
      if (first) { first = false; tables.profile[0].updated_at = 'v2'; tables.profile[0].data.tipOff = true; } // the phone wrote in between
      return update(t, e, patch);
    };
    await call('update_profile', { goal_weight_kg: 62 }, ctx);
    eq([tables.profile[0].data.goalKg, tables.profile[0].data.tipOff], [62, true]);
    ctx.db.update = async () => [];
    ok(/at the same moment/.test((await call('update_profile', { goal_weight_kg: 63 }, ctx)).error));
  });

  test('member_safety rides along with the numbers, not with every call', async () => {
    const { ctx } = member();
    ok((await call('get_day', {}, ctx)).result.member_safety, 'get_day');
    ok((await call('log_food', { items: [{ food_id: 'apple', qty: 1 }] }, ctx)).result.member_safety, 'log_food');
    eq((await call('search_foods', { query: 'سیب' }, ctx)).result.member_safety, undefined);
  });
});

suite('mcp journal', () => {
  test('motivations: an event ahead, a sentence, a change and a delete with its photo', async () => {
    const { ctx, tables } = member({ motivations: [{ id: 'm1', kind: 'image', title: '', note: '', day: null, image_path: 'me/m1.jpg', created_at: '2026-11-01T00:00:00Z' }] });
    const e = (await call('save_motivation', { kind: 'event', title: 'عروسی خواهرم', day: '2027-01-10' }, ctx)).result;
    ok(e.added.id && e.added.day_fa, 'added');
    ok(/needs its title and day/.test((await call('save_motivation', { kind: 'event', title: 'سفر' }, ctx)).error));
    const q = (await call('save_motivation', { kind: 'quote', title: 'هر روز یک قدم' }, ctx)).result.added;
    eq((await call('save_motivation', { id: q.id, title: 'هر روز یک قدم کوچک' }, ctx)).result.changed.title, 'هر روز یک قدم کوچک');
    ok(/cannot change/.test((await call('save_motivation', { id: q.id, kind: 'event' }, ctx)).error));
    const j = (await call('get_journal', { photo_links: true }, ctx)).result;
    eq(j.motivations.length, 3);
    eq(j.motivations.find(m => m.kind === 'event').days_left, 40);
    eq(j.motivations.find(m => m.id === 'm1').photo_link_10_minutes, 'https://files.test/motivation/me/m1.jpg?for=600');
    await call('delete_motivation', { id: 'm1' }, ctx);
    eq(tables.removed_files, ['motivation/me/m1.jpg']);
    eq(tables.motivations.length, 2);
  });

  test('feedback: at most five a day from an assistant, with the app it came from', async () => {
    const recent = [1, 2, 3, 4].map(i => ({ id: `f${i}`, kind: 'idea', body: 'x', created_at: `2026-12-01T0${i}:00:00Z` }));
    const { ctx, tables } = member({ feedback: [{ id: 'old', kind: 'idea', body: 'x', created_at: '2026-11-20T00:00:00Z' }, ...recent] });
    ctx.client = 'client-uuid';
    await call('send_feedback', { kind: 'idea', body: 'پنجمی' }, ctx);
    eq(tables.feedback.at(-1).context, { via: 'mcp', client: 'client-uuid' });
    tables.feedback.at(-1).created_at = '2026-12-01T08:00:00Z';
    ok(/the most from here/.test((await call('send_feedback', { kind: 'idea', body: 'ششمی' }, ctx)).error));
  });

  test('feedback: sent as the app sends it, and read back with its answer', async () => {
    const { ctx, tables } = member({ feedback: [] });
    const s = (await call('send_feedback', { kind: 'bug', body: 'دکمه‌ی ثبت کار نمی‌کند' }, ctx)).result;
    eq(s.sent.kind, 'خرابی');
    eq(tables.feedback[0].context.via, 'mcp');
    eq(tables.feedback[0].status, undefined, 'the database sets new');
    tables.feedback[0].status = 'done';
    tables.feedback[0].answer = 'درست شد';
    tables.feedback[0].created_at = '2026-12-01T09:00:00Z';
    eq((await call('get_feedback', {}, ctx)).result.reports, [{ id: s.sent.id, kind: 'خرابی', body: 'دکمه‌ی ثبت کار نمی‌کند', status: 'انجام شد', answer: 'درست شد', sent: '2026-12-01' }]);
  });
});

suite('mcp prompts', () => {
  test('ready-made requests: listed, filled with the member\'s words, and checked', async () => {
    const init = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, {});
    ok(init.result.capabilities.prompts, 'prompts are offered');
    ok(/suggest_portions/.test(init.result.instructions) && /get_labs/.test(init.result.instructions), 'the instructions cover the new tools');
    const { result } = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'prompts/list' }, {});
    ok(result.prompts.length >= 5 && result.prompts.every(p => p.name && p.title && p.description && Array.isArray(p.arguments) && !('text' in p)), 'each prompt described');
    const g = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { name: 'log_meal', arguments: { what: 'دو کفگیر برنج' } } }, {});
    eq(g.result.messages[0].role, 'user');
    ok(g.result.messages[0].content.text.includes('دو کفگیر برنج') && g.result.messages[0].content.text.includes('search_foods'));
    eq((await handleMessage({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'log_meal', arguments: {} } }, {})).error.code, -32602);
    eq((await handleMessage({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'nope' } }, {})).error.code, -32602);
    ok((await handleMessage({ jsonrpc: '2.0', id: 6, method: 'prompts/get', params: { name: 'today' } }, {})).result.messages[0].content.text.includes('get_day'));
    const tools = new Set(TOOLS.map(t => t.name));
    for (const p of result.prompts) {
      const text = (await handleMessage({ jsonrpc: '2.0', id: 7, method: 'prompts/get', params: { name: p.name, arguments: Object.fromEntries(p.arguments.map(x => [x.name, 'x'])) } }, {})).result.messages[0].content.text;
      for (const w of text.match(/\b[a-z]+_[a-z_]+\b/g) || []) if (!['food_id', 'recipe_id'].includes(w)) ok(tools.has(w), `${p.name}: names a real tool (${w})`);
    }
  });
});

suite('mcp food health', () => {
  test('save_food: health tags and nutrients kept as the app keeps them, and dropped when the food changes', async () => {
    const { ctx, tables } = member();
    const s = (await call('save_food', { name: 'پنیر لیقوان', unit: 'گرم', grams: 1, kcal: 3, protein: 0.2, category: 'dairy', health_tags: ['salty', 'fatty'], carbs_g: 0.04, sodium_mg: 12 }, ctx)).result;
    eq(s.added.health_tags.map(t => t.key).sort(), ['fatty', 'salty']);
    eq(s.added.sodium_mg_per_unit, 12);
    const note = tables.ai_notes.find(n => n.key === 'food_tags');
    eq(note.data[s.added.id].t.sort(), ['fatty', 'salty']);
    const found = (await call('search_foods', { query: 'لیقوان' }, ctx)).result.foods[0];
    eq(found.health_tags.map(t => t.key).sort(), ['fatty', 'salty']);
    ok(found.keep_out_for_conditions, 'salty is kept out with high blood pressure (the member has bp)');
    ok(/together/.test((await call('save_food', { id: s.added.id, carbs_g: 1 }, ctx)).error) === false, 'a kept sodium pairs with new carbs');
    eq((await call('search_foods', { query: 'لیقوان' }, ctx)).result.foods[0].carbs_g_per_unit, 1);
    // a new name is another food: its old tags no longer apply
    await call('save_food', { id: s.added.id, name: 'پنیر دست‌ساز مامان' }, ctx);
    const renamed = (await call('search_foods', { query: 'دست‌ساز' }, ctx)).result.foods[0];
    eq([renamed.health_tags, renamed.carbs_g_per_unit], [undefined, undefined]);
    ok(/together/.test((await call('save_food', { id: s.added.id, carbs_g: 1 }, ctx)).error), 'half a pair is refused');
  });
});

suite('mcp doses', () => {
  test('«دارو و مکمل»: added, marked, changed, deleted, by the member\'s clock', async () => {
    const { ctx, tables } = member(); // Tuesday 2026-12-01, 12:00 in Tehran
    ok((await call('save_dose', { name: 'کراتین' }, ctx)).error, 'a new one needs a time');
    const id = (await call('save_dose', { name: 'کراتین', amount: '۵ گرم', times: ['08:00', '21:30'], days: ['tuesday', 'saturday'] }, ctx)).result.added.id;
    const g = (await call('get_doses', {}, ctx)).result;
    eq(g.items[0].days.sort(), ['saturday', 'tuesday']);
    eq((await call('get_overview', {}, ctx)).result.profile.medicines_and_supplements, [{ name: 'کراتین', amount: '۵ گرم' }]);
    eq(g.today.map(o => [o.at, o.state]), [['21:30', 'open']], '08:00 had passed when it was added');
    const key = g.today[0].key;
    eq((await call('mark_dose', { key }, ctx)).result.state, 'took');
    eq((await call('get_doses', {}, ctx)).result.today[0].state, 'took');
    const rep = (await call('get_dose_report', { days_back: 7 }, ctx)).result;
    eq([rep.items[0].took, rep.items[0].missed, rep.days.map(d => d.day)], [1, 0, ['2026-12-01']]);
    ok((await call('get_dose_report', { id: 'nope' }, ctx)).error);
    await call('mark_dose', { key, state: 'open' }, ctx);
    eq(tables.ai_notes.length, 0);
    ok((await call('mark_dose', { key: key.replace('21:30', '22:30') }, ctx)).error, 'not one of theirs');
    eq((await call('save_dose', { id, alarm: false }, ctx)).result.changed.alarm, false);
    eq((await call('get_overview', {}, ctx)).result.profile.medicines_and_supplements, undefined, 'one turned off is not told');
    ok((await call('save_dose', { id: 'nope', name: 'x' }, ctx)).error);
    eq((await call('delete_dose', { id }, ctx)).result.deleted.name, 'کراتین');
    eq(tables.profile[0].data.doses.list, []);
    eq(tables.profile[0].data.targets.kcal, 1800, 'the rest of the profile stays');
  });
});
