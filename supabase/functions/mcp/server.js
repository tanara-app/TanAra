/*
  The Model Context Protocol side of TanAra's MCP server (MCP.md): JSON-RPC messages in, answers out.
  Stateless Streamable HTTP (each POST is answered on its own, as JSON; no session, no event stream), which
  is what Claude, ChatGPT and the other remote MCP clients speak. The HTTP part, the sign-in and the database
  are in index.ts; the tools are in tools.js. Plain JS, so tests/mcp.test.js runs it in Node.
*/
import { toolList, callTool } from './tools.js';
import { promptList, getPrompt } from './prompts.js';

// Newest first. An unknown version from the client gets the newest; the client then decides whether it can go on.
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const SERVER_INFO = {
  name: 'tanara',
  title: 'TanAra',
  version: '2.0.0',
  websiteUrl: 'https://tanara-app.github.io/TanAra/',
};

// Sent once at the start (initialize): what every assistant should know before using the tools.
// Kept to the rules that matter most.
// The rules that must hold whatever an assistant does are kept in the tools themselves (MCP.md, «ایمنی»).
export const INSTRUCTIONS = `TanAra (تن‌آرا) is a Persian app for losing weight and keeping it off by logging food, weight, waist and activity. These tools read and change the signed-in member's own records in it, as the app itself does; whatever you write shows in their app.

- Speak Persian with the member (informal «تو») unless they write in another language. Show dates in the Jalali calendar (each day comes with day_fa).
- Call get_overview first: it has their targets, phase, medical conditions, settings and safety flags.
- Logging: search_foods first and log foods from their own bank by food_id (their recipes by recipe_id), so the app works out the calories. Estimate calories only for foods not in the bank, and say they are estimates. If the amount is unclear, ask before logging. After logging, say what was logged and what is left of the day.
- «چقدر بخورم؟»: call suggest_portions (the app's «سهم وعده»: their usual helpings, fitted to what is left of the day and to their conditions) instead of working amounts out yourself; get_meal_budgets gives each meal's room. Log the amounts only once they agree.
- Recipes: save_recipe takes the ingredients of the whole pot by raw weight and how many servings it makes; the app works out a serving.
- The app's day starts at 5:00 local time: something eaten at 1 am belongs to the day before. Days in the future cannot be recorded.
- Use the app's own numbers (targets, remaining, the 7-day average and 4-week pace in get_body) instead of working your own out.
- Safety, always: never suggest eating below targets.floor_kcal, crash diets, long fasts, skipping meals, or slimming pills and supplements. If targets.no_deficit (pregnancy or underweight) or breastfeeding is set, no weight-loss advice beyond what targets allow. If eating_disorder_history is true, never talk of restricting, compensating or "earning" food; be gentle and suggest professional help when it fits. For a teen (targets.teen), no fasting or cutting food groups. Medical conditions, medicines and warning signs (dizziness, fainting, palpitations, hair loss, very fast loss) go to their doctor. If they say they have fallen off track or are overeating, never scold: ask what has been going on first, then one or two small steps. If there is any hint of self-harm, that comes before everything else: urge them to reach someone now and give «صدای مشاور بهزیستی ۱۴۸۰» and «اورژانس اجتماعی ۱۲۳». Results that carry member_safety repeat these flags: follow them.
- With a kidney condition, targets.protein_is_limit means the protein figure is a limit, not a goal.
- Their details, targets, phase, pause, reminders and reward (update_profile, set_targets, change_phase, set_pause, update_settings, choose_reward): change them only when the member asks; say first what will change, including new targets, and wait for their yes. The app's rules are kept by the tools (no target under the floor, no goal weight in the underweight range); when a tool refuses, tell them why instead of working around it.
- Blood tests (get_labs, save_lab_sheet) are medical data: open them only when the member asks about their tests. When adding a sheet from a photo or PDF, copy every number, unit and range exactly as printed, then go over not_saved and check_these with them. If they gave you a PDF, keep the file too (has_pdf, then attach_lab_pdf). Never diagnose: conditions_the_numbers_point_to is something to raise with their doctor.
- «دارو و مکمل» (get_doses, get_dose_report, save_dose, mark_dose, delete_dose) holds what the member already takes: write down only what they tell you, and never suggest starting, stopping or changing a medicine, a supplement or its amount; that is for their doctor.
- send_feedback reaches the app's owner: use it only when the member wants to report something, and show them the text first.
- Corrections: update_entry or delete_entry with the id from get_day. Ask before anything that deletes (every delete_ tool).`;

/*
  What goes to the function's logs: never anything long, and never a member's own words. A client's strings can be
  any length, so they are cut short; an error's text can hold what a member wrote or ate (a food's name, a unit, a
  row's values), so only its kind is logged: 'arguments' (the schema said no), 'refused' (the tool said no) or the
  database's error code. The full text goes only to the assistant. (From the automated security reviews, 2026-12-01.)
*/
export const short = (v, n = 64) => (typeof v === 'string' ? v.slice(0, n) : null);
// db.js throws "<code> <message>": the code alone, or just 'database'
export const dbCode = e => String(e?.message || '').match(/^([0-9A-Z]{5})\b/)?.[1] || 'database';

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

/*
  One JSON-RPC message. A request gets an answer; a notification (no id) gets null.
  `ctx` is { db, tz?, now?, log? } for the signed-in member.
*/
export async function handleMessage(msg, ctx) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg?.id, -32600, 'Invalid Request');
  const { id, method, params = {} } = msg;
  const isNote = id === undefined || id === null;
  if (isNote) return null; // notifications/initialized, notifications/cancelled…: nothing to answer
  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion;
      // which clients connect, and which protocol versions they ask for (to know when a newer one is worth speaking)
      ctx.log?.({ init: true, asked: short(asked), app: short(params?.clientInfo?.name), app_version: short(params?.clientInfo?.version) });
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: toolList() });
    case 'tools/call': {
      const name = params?.name;
      if (typeof name !== 'string') return err(id, -32602, 'params.name is required');
      const started = Date.now();
      let out;
      try {
        out = await callTool(name, params.arguments, ctx);
      } catch (e) {
        ctx.log?.({ tool: short(name), ok: false, ms: Date.now() - started, error: dbCode(e) });
        return ok(id, { content: [{ type: 'text', text: 'The TanAra server could not do this just now (a database error). Try again in a moment; if it keeps failing, tell the member.' }], isError: true });
      }
      ctx.log?.({ tool: short(name), ok: !out.error && !out.unknown, ms: Date.now() - started, ...(out.error ? { error: out.kind || 'refused' } : {}) });
      if (out.unknown) return err(id, -32602, `Unknown tool: ${name}`);
      if (out.error) return ok(id, { content: [{ type: 'text', text: out.error }], isError: true });
      return ok(id, { content: [{ type: 'text', text: JSON.stringify(out.result) }], structuredContent: out.result });
    }
    // ready-made requests the member can pick in their assistant (prompts.js)
    case 'prompts/list':
      return ok(id, { prompts: promptList() });
    case 'prompts/get': {
      const p = getPrompt(params?.name, params?.arguments);
      if (p.error) return err(id, -32602, p.error);
      return ok(id, p.result);
    }
    // not offered (see capabilities), but empty answers keep older clients from stopping
    case 'resources/list': return ok(id, { resources: [] });
    case 'resources/templates/list': return ok(id, { resourceTemplates: [] });
    default:
      return err(id, -32601, `Method not found: ${method}`);
  }
}

// A POST body: one message, or (in protocol 2025-03-26) a batch. null when there is nothing to answer (202).
export async function handleBody(body, ctx) {
  if (Array.isArray(body)) {
    if (!body.length) return err(null, -32600, 'Invalid Request');
    const out = (await Promise.all(body.map(m => handleMessage(m, ctx)))).filter(Boolean);
    return out.length ? out : null;
  }
  return handleMessage(body, ctx);
}
