/*
  هوشواره — TanAra's AI. One endpoint, a few one-shot modes (JSON in, JSON out):

    estimate  calories / protein / weight of one unit for a food the bank doesn't have
    food_tags    health tags (purine, sugary, fatty…) of the foods they added or wrote as recipes

  The chat (and `title`), `label` and `recipe` were removed on 2026-12-24: the member's own assistant
  does that through the MCP server (MCP.md). Every capability here is listed in HOOSHVAREH.md. The API
  key lives only in this function's secrets (ANTHROPIC_API_KEY).

  Keeping it cheap: only the food bank is sent, as a cached prefix, and only to `estimate`. Each call
  logs its token usage (console) and saves it to ai_usage, so the app can show what Hooshvareh costs.
*/
import Anthropic from "npm:@anthropic-ai/sdk@0.132.1";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const MODEL = "claude-sonnet-5-5";
// Server-side fallback: if a safety classifier declines, the API retries on the model
// Anthropic recommends for that category instead of failing the request.
const BETAS = ["server-side-fallback-2026-07-01"];
const MAX_BODY = 2_000_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/* ---------------- prompt ---------------- */

// Frozen, so it stays a cacheable prefix. Anything that changes goes in the data block.
const SYSTEM = `You are «هوشواره» (Hooshvareh), working inside تن‌آرا (TanAra), a Persian weight-loss and food-logging app used by one person. What the app knows for this task is in <user_data> below.

Language and style
- Always write in natural, warm, everyday Persian (Farsi). Use informal «تو». Never switch to English.
- This is read on a phone: be brief. No emojis.

Nutrition
- Give only well-established, evidence-based nutrition advice.
- Calorie estimates use Iranian household units (کفگیر، کف‌دست، قاشق، لیوان، ...) as in the food bank. Each bank food also has the weight in grams of one unit. Some also have a second household unit («also by نان کامل, 400 g»).
- No guilt, no moralising about food.`;

type Ctx = { today: string; foods?: any[] };

const r1 = (n: unknown) => Math.round(Number(n) * 10) / 10;
// The food bank as compact text, in creation order: a new food goes last, so the cached prefix still holds.
function foodBank(c: Ctx) {
  const foods = [...(c.foods || [])].sort((a, b) => {
    const x = String(a.created_at || ""), y = String(b.created_at || "");
    return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1;
  });
  return `# Their food bank (name | unit | grams in one unit | kcal per unit | protein g per unit | veg | second unit, grams in one | own = they added it themselves)\n${foods.map(f => `${f.name} | ${f.unit} | ${f.grams ? r1(f.grams) : "?"} | ${r1(f.kcal)} | ${r1(f.protein)}${f.is_veg ? " | veg" : ""}${f.unit2 && f.grams2 ? ` | also by ${f.unit2}, ${r1(f.grams2)} g` : ""}${f.own ? " | own" : ""}`).join("\n")}`;
}

// What the «جزو وعده‌ی سبزی» flag means, spelled out wherever the model sets it: left to
// itself it ticks it for anything with a vegetable somewhere in it.
const VEG = { type: "boolean", description: "true ONLY when the food itself is mainly non-starchy vegetables or herbs (salad, سبزی خوردن, raw / cooked / grilled vegetables, a soup that is mostly vegetables), so that one unit holds about 80 g of them. false for everything else, and false when in doubt: mixed dishes where vegetables are a side ingredient (stews, rice dishes, کوکو, omelettes, sandwiches, pizza, pasta, آش), potato, corn, legumes, fruit, juices, pickles, sauces, bread, dairy, meat, sweets and drinks" };

/* ---------------- one-shot modes ---------------- */

const str = (d = "") => ({ type: "string", description: d });
// `system`: its own system prompt, with no data; otherwise SYSTEM and the food bank.
type OneShot = { max_tokens?: number; schema: any; prompt: (i: any) => string; system?: string };
const ONE_SHOT: Record<string, OneShot> = {
  // health tags of the foods they added or wrote as a recipe (see js/ai/foodTags.js)
  food_tags: {
    max_tokens: 6000,
    system: "You classify foods for تن‌آرا, a Persian food-logging app, by well-established nutrition facts. Persian dish names are as cooked in Iranian homes.",
    schema: {
      type: "object",
      properties: {
        foods: {
          type: "array",
          items: {
            type: "object",
            properties: {
              n: { type: "integer", description: "the food's n as given" },
              tags: { type: "array", items: { type: "string", enum: ["purine", "sweetDrink", "sugary", "fatty", "salty", "potassium", "phosphorus"] } },
              carbs: { type: "number", description: "grams of carbohydrate (all of it, starch and sugar) in ONE of the food's unit as given" },
              sodium: { type: "number", description: "milligrams of sodium in ONE of the food's unit as given" },
            },
            required: ["n", "tags", "carbs", "sodium"], additionalProperties: false,
          },
        },
      },
      required: ["foods"], additionalProperties: false,
    },
    prompt: (i) => `For each food below give the tags that apply (none is an empty list), judging one usual serving as it is made in Iran (and by its ingredients when given):
- purine: high in purines — organ meats (جگر، دل، قلوه، مغز، زبان، سیرابی، شیردان), کله‌پاچه, anchovy (موتو), sardine, shellfish (میگو), meat extract or stock cubes as a main part. Ordinary meat, chicken, fish, legumes and spinach are NOT purine.
- sweetDrink: soda, any fruit juice (fresh too), شربت, sweetened milk drinks, sweet coffee mixes, malt drinks with sugar. Not unsweetened tea, coffee, milk or دوغ.
- sugary: sweets, pastries, cakes, biscuits, chocolate, ice cream, jam, honey, sugar, حلوا, شله‌زرد, شیربرنج, a dish or breakfast cooked or served with added sugar. Not plain fruit, dates or dried fruit.
- fatty: fried in oil (سرخ‌کرده، سوخاری، کتلت، کوکو), fatty or processed red meat (کوبیده, sausage, کالباس, burger, fatty lamb), کله‌پاچه, butter, cream, سرشیر, cheesy fast food, creamy pastries. Not oil-free or lightly cooked خورش, grilled lean meat, chicken, fish, nuts, olive oil.
- salty: pickles (ترشی، خیارشور), sausage and cured meat, chips and puffs, کشک, دوغ, Iranian white (brined) cheese, instant soups and noodles, salty fast food. Not ordinary home food.
- potassium: 200 mg of potassium or more in one usual serving: banana, orange and orange juice, dates, raisins and dried fruit, pomegranate, melon, tomato, potato (fries too), spinach (بورانی), legume dishes (عدسی، لوبیا، نخود، دال، آش، آبگوشت، قورمه‌سبزی، قیمه), milk and yoghurt, nuts and seeds. Not apple, grapes, watermelon, cucumber, rice, bread.
- phosphorus: dark cola (phosphoric acid), sausage and processed meat, milk, yoghurt, کشک, cheese, ice cream, nuts and seeds, chocolate, pizza and cheesy fast food, foods with phosphate additives.
Also give, for ONE of the food's unit as given (its unit, grams, kcal and protein are there), the grams of carbohydrate (all of it) and the milligrams of sodium, as cooked in an Iranian home with the usual salt (bread from the bakery: about 500 mg of sodium per 100 g; rice and stews about 170–300 mg per 100 g; Iranian white cheese about 1000 mg per 100 g; کشک and دوغ very salty). For a recipe, from its ingredients. Carbohydrate × 4 + protein × 4 must not pass the calories by more than a little (fibre). A unit of grams (گرم) means per gram.
Return every food by its n.

${JSON.stringify((Array.isArray(i.foods) ? i.foods : []).slice(0, 40).map((f: any) => ({ n: Number(f.n), name: String(f.name || "").slice(0, 80), unit: String(f.unit || "").slice(0, 30), grams: Number(f.grams) || null, kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0, ...(Array.isArray(f.ingredients) ? { ingredients: f.ingredients.slice(0, 30).map((x: any) => String(x).slice(0, 60)) } : {}) })))}`,
  },
  estimate: {
    schema: {
      type: "object",
      properties: {
        name: str("cleaned-up Persian name"),
        unit: str("the most natural Iranian household unit for it (or the unit given)"),
        grams: { type: "number", description: "typical weight in grams of one such unit of this food, as served" },
        kcal: { type: "number", description: "per one unit" },
        protein: { type: "number", description: "grams per one unit" },
        category: { type: "string", enum: ["grain", "stew", "protein", "legume", "breakfast", "dairy", "fruit", "veg", "nuts", "drink", "sweet", "other"] },
        is_veg: VEG,
        note: str("one short Persian line on what was assumed (portion size, oil, ...)"),
      },
      required: ["name", "unit", "grams", "kcal", "protein", "category", "is_veg", "note"], additionalProperties: false,
    },
    prompt: (i) => `Estimate calories, protein and the weight in grams for this food, for one household unit${i.unit ? ` (unit: ${i.unit}${i.unit === "گرم" ? " — then grams is 1 and kcal/protein are per gram" : ""})` : ""}, the way it is usually prepared and served in Iran: «${i.name}».${Number(i.grams) > 0 ? ` They say one ${i.unit} of it weighs ${Number(i.grams)} g: use exactly that weight.` : ""}${i.per100 ? ` Its pack label gives ${Number(i.per100.kcal)} kcal and ${Number(i.per100.protein)} g protein per 100 g: use exactly these, only the weight of a unit (if not given) is to estimate.` : ""} Be realistic, slightly conservative-high rather than low. Keep kcal consistent with grams (realistic energy density). Use their food bank for consistency with similar items. is_veg is false unless the food is itself mainly non-starchy vegetables.`,
  },
};

/* ---------------- handler ---------------- */

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

// The frozen prompt, then the food bank: cached, because estimates often come several in a row.
const systemBlocks = (bank: string) => [
  { type: "text", text: SYSTEM },
  { type: "text", text: `<user_data>\nOnly the parts of their data that this task needs are included.\n\n${bank}\n</user_data>`, cache_control: { type: "ephemeral" } },
];

// Token use of one request to this function: logged per API call, and saved in one go as rows
// of ai_usage (through the caller's own client, so RLS files them under the right person).
type Use = { add: (mode: string, msg: any) => void; save: () => Promise<void> };
function usageLog(sb: any): Use {
  const rows: any[] = [];
  return {
    add(mode, msg) {
      console.log(JSON.stringify({ mode, stop: msg?.stop_reason, usage: msg?.usage }));
      const u = msg?.usage;
      if (u) rows.push({
        mode, input: u.input_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0,
        output: u.output_tokens || 0, searches: u.server_tool_use?.web_search_requests || 0,
      });
    },
    async save() {
      if (!rows.length) return;
      try {
        const { error } = await sb.from("ai_usage").insert(rows.splice(0));
        if (error) console.error("usage not saved:", error.message);
      } catch (e) { console.error("usage not saved", e); }
    },
  };
}

function refusalText() {
  return "متأسفم، این یکی را نمی‌توانم حساب کنم.";
}

async function runOneShot(mode: string, ctx: Ctx, input: any, use: Use) {
  const m = ONE_SHOT[mode];
  const prompt = m.prompt(input || {});
  const res: any = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: m.max_tokens || 8000,
    betas: BETAS,
    fallbacks: "default",
    system: m.system || systemBlocks(foodBank(ctx)),
    output_config: { effort: "low", format: { type: "json_schema", schema: m.schema } },
    messages: [{ role: "user", content: prompt }],
  } as any);
  use.add(mode, res);
  if (res.stop_reason === "refusal") return json({ error: refusalText() }, 422);
  const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  try { return json({ result: JSON.parse(text) }); } catch { return json({ error: "پاسخ هوشواره ناقص بود؛ دوباره امتحان کن." }, 502); }
}

function errorText(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return "کلید API هوشواره درست نیست.";
  if (e instanceof Anthropic.RateLimitError) return "هوشواره الان شلوغ است؛ چند لحظه بعد دوباره امتحان کن.";
  if (e instanceof Anthropic.APIError && (e.status ?? 0) >= 500) return "سرور هوشواره موقتاً در دسترس نیست.";
  return "هوشواره جواب نداد؛ دوباره امتحان کن.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "کلید API هوشواره هنوز تنظیم نشده." }, 503);

  // Only the signed-in owner, not just anyone holding the public key.
  const auth = req.headers.get("Authorization") || "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!user) return json({ error: "دوباره وارد شو." }, 401);

  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return json({ error: "too large" }, 413);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const ctx: Ctx = body?.ctx;
  if (!ctx?.today || !/^\d{4}-\d{2}-\d{2}$/.test(ctx.today)) return json({ error: "bad ctx" }, 400);

  const use = usageLog(sb);
  try {
    const res = ONE_SHOT[body.mode] ? await runOneShot(body.mode, ctx, body.input, use)
      : json({ error: "unknown mode" }, 400);
    await use.save();
    return res;
  } catch (e) {
    console.error(body.mode, "failed", e);
    await use.save();
    return json({ error: errorText(e) }, 502);
  }
});
