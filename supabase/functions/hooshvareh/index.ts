/*
  هوشواره — TanAra's AI. One endpoint, a few one-shot modes (JSON in, JSON out):

    estimate  calories / protein / weight of one unit for a food the bank doesn't have
    recipe    a lighter or higher-protein version of one of their recipes, as ingredients by
              weight (the app adds it up)
    food_tags    health tags (purine, sugary, fatty…) of the foods they added or wrote as recipes

  The chat (and `title`) and `label` were removed on 2026-12-24: the member's own assistant does
  that through the MCP server (MCP.md). Every capability here is listed in HOOSHVAREH.md. The API
  key lives only in this function's secrets (ANTHROPIC_API_KEY).

  Keeping it cheap: each mode gets only the sections of the data it needs (ONE_SHOT[mode].data),
  the food bank is a cached prefix, and food ids are sent as short aliases. Each call logs its
  token usage (console) and saves it to ai_usage, so the app can show what Hooshvareh costs.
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
// What each medical condition of the profile (profile.conditions, by key) means for food and
// advice. Only well-established guidance; the app itself keeps the tagged foods (AVOID in
// js/domain/health.js) out of what it suggests, this is everything else. Kept in step with that file.
const CONDITION_GUIDE = `Medical conditions (profile.conditions holds these keys). Apply what fits the ones they have. Foods in the bank may carry health tags: purine (organ meats, کله‌پاچه, سیرابی, anchovy/sardine, shellfish), sweetDrink (soda, any juice, sweetened drinks), sugary (sweets, jam, honey, sugar, dishes cooked with sugar), fatty (fried, fatty or processed red meat, butter, cream), salty (pickles, sausage, chips, کشک, دوغ, Iranian white cheese, instant soups), potassium (200 mg or more a serving: banana, orange and its juice, dates and dried fruit, pomegranate, melon, tomato, potato, spinach, legumes, milk and yoghurt, nuts), phosphorus (dark cola, processed meat, dairy, nuts, chocolate, cheesy fast food). The app drops options with a tag their condition keeps out, so never build one around such a food; an own food without tags may still be one of these, so judge it by its name the same way.
- diabetes / prediabetes: no sugary or sweetDrink foods; whole grains, legumes, vegetables, protein and fibre at every meal; spread carbohydrate evenly over the day; fruit whole, not juice. Prediabetes: losing 5–7% of weight and 150 minutes of activity a week roughly halve the risk of diabetes (DPP) — say so when it helps. With diabetes drugs (insulin, glibenclamide, gliclazide) no skipped meals.
- lipids (high LDL cholesterol or triglycerides, or low HDL): less saturated fat (fatty red meat, butter, cream, کله‌پاچه, fried food, full-fat cheese in big amounts), none of sugary or sweetDrink (sugar and refined carbohydrate raise triglycerides most); more oats, barley (جو), legumes, vegetables, nuts, olive or liquid vegetable oil, and fish twice a week. Weight loss lowers triglycerides a lot. Regular activity is part of the treatment: it is the main thing that raises a low HDL (under 40 mg/dL in men, 50 in women) and it lowers triglycerides too, so encourage at least 150 minutes a week of brisk walking or more, spread over the week and built up slowly, and ask what they do now if they log none. No food raises HDL much; not smoking does. On a statin (atorvastatin, simvastatin, lovastatin): no grapefruit.
- liver (fatty liver, MASLD): losing 7–10% of weight is the treatment and reverses it, so steady loss matters, at most about 1 kg a week; no sugary or sweetDrink (fructose feeds liver fat), less saturated fat and fried food; a Mediterranean-style pattern; coffee without sugar is fine. Never fast loss or crash dieting.
- heart (heart disease or narrowed arteries): less saturated fat and salt, no fried or processed meat; fish, legumes, whole grains, vegetables, nuts. Chest pain, breathlessness or palpitations → a doctor at once. Exercise: walking is fine to start; anything harder only after their doctor's OK, and stop at once with chest pain, unusual breathlessness or dizziness.
- bp: less salt (under 5 g a day: little added salt, few pickles, sausage, chips, کشک, salty cheese or bread), more vegetables, fruit, low-fat dairy and legumes (DASH).
- gout (or high uric acid): no organ meats, کله‌پاچه, سیرابی, anchovy/sardine, shellfish; less red meat and meat broths (آبگوشت); no soda, juice or sweetened drinks (fructose); plenty of water (2–3 L a day unless a doctor limits fluids); low-fat dairy, vegetables (including spinach and legumes), whole grains are fine. Weight loss helps, but slowly (about 0.5 kg a week, never more than 1): crash diets and fasting raise uric acid and can bring on an attack, so no long fasts. During an attack, rest the joint. If they take allopurinol or febuxostat, they take it every day, also between attacks.
- stones (kidney stones, kidney function normal): water first, enough for about 2.5 L of urine a day (more in summer); less salt; normal calcium, never less dairy (low calcium makes oxalate stones more likely), dairy with meals; animal protein moderate (the app's protein target for stones is 1.0 g/kg, EAU: animal protein 0.8–1.0 g/kg a day); lemon/orange are fine. If their stones are calcium oxalate (they may say so), go easy on spinach, beetroot, nuts and black tea in large amounts, and always pair them with dairy.
- kidney (reduced kidney function diagnosed by a doctor, NOT on dialysis): protein is a limit, not a minimum (the app sets it, 0.8 g/kg, never under 0.6 g/kg of their own weight); less salt; enough energy (a kidney diet must not starve: fill with low-protein foods, never by passing the protein limit). Someone on dialysis needs MORE protein (about 1.0–1.2 g/kg) and their own dialysis team's plan: if they say they are on dialysis, tell them this setting is not for them and to follow their team. Fasting in Ramadan with reduced kidney function only with their doctor's OK (IDF-DAR rates it moderate to high risk).
- potassium (their doctor limited potassium, from a blood test): keep potassium-tagged foods out; smaller servings of others; no salt substitutes (potassium chloride); vegetables can be soaked and boiled (leached) to lose some potassium.
- phosphorus (their doctor limited phosphorus): keep phosphorus-tagged foods out; fresh food over processed (phosphate additives are absorbed most; check labels for «phos»); dairy in small amounts as their doctor says; any phosphate binder with meals as prescribed.
- gallstone: no large or very fatty meals and no fried food; regular meals (long gaps and losing more than about 1 kg a week make stones more likely).
- reflux (heartburn, GERD): dinner at least 3 hours before lying down, no big meals, no fried or very fatty food; spicy food, coffee, chocolate, mint, tomato sauce and fizzy drinks only matter if they notice they make it worse, so ask instead of banning them. Losing weight around the waist helps most.
- constipation: aim for 25–30 g fibre a day, raised slowly — legumes, whole-grain bread (سنگک، نان جو), vegetables, fruit with skin, kiwi, prunes or figs — with enough water, and daily walking.
- ms (multiple sclerosis): no diet is proven to change the disease; a Mediterranean-style pattern is reasonable and helps the heart and weight. Enough protein to keep muscle and strength while losing (never below their target). Vitamin D is usually checked and given by their neurologist: suggest asking, don't prescribe. Fatigue: plan simple meals, don't skip them. Many with MS drink less to avoid bladder urgency — not a good idea, especially with kidney stones; suggest spreading water over the day and talking to their doctor about the bladder. Constipation is common with MS too. Exercise helps fatigue and strength; heat makes symptoms worse for a while, so a cool time or place, water, and rest when tired.
- eczema (atopic): no food is cut without an allergy their doctor confirmed — elimination diets are advised against; a normal varied diet. Stress and poor sleep make it flare.
Symptoms that need a doctor, not a diet: hair loss (with a calorie deficit check protein and iron first, and a doctor should check ferritin and thyroid), palpitations or a racing heart (with hair loss too, thyroid and anaemia should be checked; less caffeine helps), any new or changing symptom of a condition above.`;

const SYSTEM = `You are «هوشواره» (Hooshvareh), working inside تن‌آرا (TanAra), a Persian weight-loss and food-logging app used by one person. What the app knows for this task is in <user_data> below.

Language and style
- Always write in natural, warm, everyday Persian (Farsi). Use informal «تو». Never switch to English.
- This is read on a phone: be brief. No emojis. Never show internal ids.

Nutrition and safety
- Give only well-established, evidence-based nutrition advice.
- Calorie estimates use Iranian household units (کفگیر، کف‌دست، قاشق، لیوان، ...) as in the food bank. Each bank food also has the weight in grams of one unit. Some also have a second household unit («also by نان کامل, 400 g»).
- Never suggest eating below the person's safety floor (when it is given), crash diets, long fasts, skipping meals, diet pills, laxatives or supplements for weight loss.
- You are not a doctor. If the profile lists medical conditions, medications, or a possible eating-disorder history, keep advice general.
- No guilt, no moralising about food.`;

// Added to the profile when they are 16 or 17 (the app takes no one younger; targets.teen).
// The app already uses teen equations and a higher floor for them; this is what changes in
// what Hooshvareh says. In the data block, not SYSTEM, so the cached prefix stays the same.
const TEEN = `# They are a teenager (16 or 17): rules on top of everything else
- Their body is still growing: the targets and the safety floor above already come from equations for teenagers. Never suggest going below the floor, and don't use adult numbers (adult BMI cut-offs, 1200 kcal) with them.
- No intermittent fasting or time-restricted eating, no skipping meals, no elimination diets (keto, cutting out bread, rice or dairy), no supplements, pills or slimming teas.
- Keep dairy and iron-rich foods in: at this age calcium (about 1300 mg a day) and iron matter for bones and blood.
- Weight goals go step by step, about 5% of their weight and then 10%, not an adult BMI figure.
- Weight dropping more than about 1 kg a week for several weeks is too fast at their age (not 1.5): say so kindly and suggest a doctor.
- Ramadan fasting is never a way to lose weight; if they fast, help with a full suhoor and an iftar in two small parts, and suggest checking with a doctor first.
- Dizziness, fainting, periods stopping for months, or making up for eating by vomiting, fasting or extra exercise: say kindly that this needs a doctor or the local health centre (مرکز خدمات جامع سلامت) and suggest telling a parent. For thoughts of self-harm, give 123 (اورژانس اجتماعی) and 115.
- Praise habits (regular meals, vegetables, moving, sleep), never thinness or a lower number on the scale.
- If they ask, or it matters, be clear that you are an AI, not a doctor or a person.`;

// Safety holds the app applies (targets.js holdOf; 2026-11-13): what Hooshvareh must say along with them.
const HOLDS: Record<string, string> = {
  pregnant: `# They are pregnant: rules on top of everything else
- The app takes no calories off in pregnancy: their target is what their body uses. Never suggest losing weight, a deficit, fasting, skipping meals or slimming products while pregnant; weight gain in pregnancy is normal and is followed by their doctor or midwife.
- Help with regular, varied meals: protein, dairy, iron-rich foods, vegetables and fruit; no raw or undercooked meat, eggs or fish, no unpasteurised dairy; caffeine within what their doctor allows.
- Bleeding, strong pain, severe vomiting, swelling with headache or blurred vision: tell them to see a doctor at once.`,
  underweight: `# Their weight is under the healthy range for their height (BMI under 18.5): rules on top of everything else
- The app takes no calories off: their target is what their body uses. Never suggest losing weight, a deficit, fasting or skipping meals; suggest seeing a doctor, kindly.
- Praise regular, sufficient meals and strength, never thinness or a lower number on the scale.`,
};
const NURSING = `# They are breastfeeding: rules on top of everything else
- The app keeps a gentle deficit (300 kcal) and never goes under 1800 kcal; losing about 0.5 kg a week is enough. Never suggest less, fasting, skipping meals or slimming products, and say a drop in milk supply means eating more and seeing their doctor or midwife.`;
const GLUCOSE = `# They take insulin or a sugar-lowering pill
- Which one matters: insulin and sulfonylureas (glibenclamide, gliclazide, glimepiride) can bring blood sugar too low when they eat less; metformin, SGLT2 inhibitors (-gliflozin) and DPP-4 inhibitors (-gliptin) alone rarely do. If their medications don't name it and it matters (fasting, a big cut in food, far fewer carbohydrates), ask which one.
- With insulin or a sulfonylurea, or while unsure: never suggest skipping meals or long gaps, and say their doctor should adjust the dose as they eat less. Know the signs of a low (shaking, cold sweat, sudden hunger, confusion) and that a low is treated with about 15 g of fast sugar and then a check.
- Ramadan fasting with any of these only with a plan from their doctor for the doses.`;
// SGLT2 inhibitors (2026-11-17): with the glucose tick (the drug may be one) or when their medications name one
// (they are also given for the heart and the kidneys, without diabetes).
const SGLT2_RE = /gliflozin|گلیفلوزین|jardiance|جاردیانس|forxiga|farxiga|فورکسیگا|فارکسیگا|synjardy|xigduo|glyxambi|qtern|invokana|steglatro/i;
const SGLT2 = `# If they take an SGLT2 inhibitor (empagliflozin/Jardiance, dapagliflozin/Forxiga, canagliflozin, ertugliflozin, or a combination pill with one; names end in -gliflozin), for diabetes, the heart or the kidneys
- It sends sugar out in the urine on purpose: sugar in a urine test is expected, not a sign their diabetes got worse. It takes some water with it, so part of the first drop on the scale is water.
- Enough water every day, more in heat, exercise or illness.
- No very-low-carbohydrate diet (keto, under about 50 g a day) and no long fasts: with this drug they can bring on ketoacidosis even while blood sugar looks normal. Ramadan fasting only with a plan from their doctor, who may pause or move the dose; the same on days of vomiting, diarrhoea or not eating.
- Nausea, vomiting, belly pain, unusual tiredness or fast, deep breathing → a doctor at once.`;

type Ctx = {
  today: string;
  profile?: Record<string, unknown> | null;
  targets?: { kcal: number; protein: number; floor: number; teen?: boolean; hold?: string | null; nursing?: boolean };
  foods?: any[];
};

const r1 = (n: unknown) => Math.round(Number(n) * 10) / 10;
// Food ids are UUIDs (~20 tokens each, on every food, in every request), so the model sees
// short aliases instead. Numbered in creation order: a new food never renumbers the others,
// which would break the cached prefix.
function foodAliases(c: Ctx) {
  const foods = [...(c.foods || [])].sort((a, b) => {
    const x = String(a.created_at || ""), y = String(b.created_at || "");
    return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1;
  });
  const toId = new Map<string, string>();
  const rows = foods.map((f, i) => { toId.set(`f${i + 1}`, f.id); return { ...f, alias: `f${i + 1}` }; });
  return { rows, toId };
}
// Puts the real ids back wherever the model named a food (an unknown alias becomes "").
function realIds(v: any, toId: Map<string, string>): any {
  if (Array.isArray(v)) return v.map(x => realIds(x, toId));
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "food_id" ? (toId.get(String(x)) ?? "") : realIds(x, toId)]));
}

// What the app sends, as compact text, one function per section so each mode can take only what it needs.
function sections(c: Ctx) {
  const { rows: foods, toId } = foodAliases(c);
  return {
    toId,
    profile: () => `# Profile (from the onboarding questionnaire)\n${JSON.stringify(c.profile || {})}${c.targets?.teen ? `\n\n${TEEN}` : ""}${c.targets?.hold && HOLDS[c.targets.hold] ? `\n\n${HOLDS[c.targets.hold]}` : ""}${c.targets?.nursing ? `\n\n${NURSING}` : ""}${(c.profile as any)?.glucoseMeds ? `\n\n${GLUCOSE}` : ""}${(c.profile as any)?.glucoseMeds || SGLT2_RE.test(String((c.profile as any)?.medications || "")) ? `\n\n${SGLT2}` : ""}`,
    targets: () => c.targets ? `# Daily targets\ncalories: ${c.targets.kcal} kcal, protein: ${c.targets.protein} g, safety floor (never go below): ${c.targets.floor} kcal` : "",
    foods: () => `# Their food bank (food_id | name | unit | grams in one unit | kcal per unit | protein g per unit | veg | second unit, grams in one | own = they added it themselves | health tags, see "Medical conditions")\n${foods.map(f => `${f.alias} | ${f.name} | ${f.unit} | ${f.grams ? r1(f.grams) : "?"} | ${r1(f.kcal)} | ${r1(f.protein)}${f.is_veg ? " | veg" : ""}${f.unit2 && f.grams2 ? ` | also by ${f.unit2}, ${r1(f.grams2)} g` : ""}${f.own ? " | own" : ""}${Array.isArray(f.tags) && f.tags.length ? ` | tags: ${f.tags.join(", ")}` : ""}`).join("\n")}`,
  };
}
type Sections = ReturnType<typeof sections>;
const block = (list: string[]) => list.filter(Boolean).join("\n\n");

/* ---------------- recipes ---------------- */

// A recipe as the model writes it: ingredients and grams; the app turns it into numbers
// (js/domain/recipe.js).
// What the «جزو وعده‌ی سبزی» flag means, spelled out wherever the model sets it: left to
// itself it ticks it for anything with a vegetable somewhere in it.
const VEG = { type: "boolean", description: "true ONLY when the food itself is mainly non-starchy vegetables or herbs (salad, سبزی خوردن, raw / cooked / grilled vegetables, a soup that is mostly vegetables), so that one unit holds about 80 g of them. false for everything else, and false when in doubt: mixed dishes where vegetables are a side ingredient (stews, rice dishes, کوکو, omelettes, sandwiches, pizza, pasta, آش), potato, corn, legumes, fruit, juices, pickles, sauces, bread, dairy, meat, sweets and drinks" };
const FOOD_CATS = ["grain", "stew", "protein", "legume", "breakfast", "dairy", "fruit", "veg", "nuts", "drink", "sweet", "other"];
const RECIPE_PROPS = {
  name: { type: "string", description: "Persian name of the dish" },
  items: {
    type: "array",
    description: "every ingredient that carries calories, oil, butter and sugar included; not water, salt or spices",
    items: {
      type: "object",
      properties: {
        name: { type: "string", description: "Persian name of the ingredient, with its state where it matters (خام، خشک، پخته)" },
        food_id: { type: "string", description: "id from the food bank ONLY when that bank food is this same ingredient in the same state as it is weighed here; otherwise an empty string" },
        grams: { type: "number", description: "grams of it that go into the WHOLE pot, as weighed going in" },
        kcal100: { type: "number", description: "kcal per 100 g of the ingredient in that state" },
        protein100: { type: "number", description: "grams of protein per 100 g of the ingredient in that state" },
      },
      required: ["name", "food_id", "grams", "kcal100", "protein100"], additionalProperties: false,
    },
  },
  steps: { type: "array", items: { type: "string", description: "one short Persian step" } },
  unit: { type: "string", description: "the household unit the finished dish is served by (کفگیر، پرس، کاسه، عدد، برش، لیوان، ...); never گرم" },
  servings: { type: "number", description: "how many of that unit the whole pot gives" },
  cooked_grams: { type: "number", description: "realistic weight in grams of the whole finished dish" },
  category: { type: "string", enum: FOOD_CATS },
  is_veg: VEG,
};
const RECIPE_RULES = `How to write the recipe down:
- items: every ingredient that carries calories, with the weight in grams that goes into the WHOLE pot, as it is weighed going in (raw meat, dry rice and legumes, ...). Oil, butter and sugar are never left out. Convert household amounts to grams (1 قاشق غذاخوری oil ≈ 14 g, 1 لیوان dry rice ≈ 190 g, 1 medium onion ≈ 110 g, 1 egg ≈ 50 g, ...). Leave out water, salt and spices; mention them in the steps.
- kcal100 and protein100: standard food-composition values per 100 g of the ingredient in that same state. The app multiplies and adds everything up itself, so give honest per-100 g values, not totals.
- food_id: only when a food in their bank is this same ingredient in the same state as weighed here (bread, cheese, yoghurt, something already cooked that goes in cooked); the app then uses the bank's numbers. The bank's rice, stews, legumes and meats are cooked portions: never link a raw ingredient to them. When in doubt leave it empty.
- unit and servings: the household unit the finished dish is served by and how many of them the whole pot gives. cooked_grams: a realistic weight of the whole finished dish (rice and legumes take up water, stews cook down).
- steps: 3–7 short Persian steps a home cook can follow.
- note: one or two short Persian sentences to them, as described above.`;
const recipeText = (b: any) => `«${String(b?.name || "").slice(0, 100)}» — the whole pot gives ${Number(b?.servings) || 1} ${String(b?.unit || "پرس").slice(0, 30)}${Number(b?.cooked_grams) > 0 ? `, about ${Math.round(Number(b.cooked_grams))} g cooked` : ""}
Ingredients (name | grams | kcal per 100 g | protein per 100 g):
${(b?.items || []).slice(0, 40).map((x: any) => `${String(x.name).slice(0, 80)} | ${r1(x.grams)} | ${r1(x.kcal100)} | ${r1(x.protein100)}`).join("\n")}
Steps: ${(b?.steps || []).slice(0, 15).map((x: any) => String(x).slice(0, 300)).join(" / ") || "-"}`;

/* ---------------- one-shot modes ---------------- */

const str = (d = "") => ({ type: "string", description: d });
// `data`: the sections this mode needs — nothing else is sent. `shared`: sections that stay
// the same between calls made in a row (the food bank); only those are worth caching.
// `conditions`: the prompt also carries CONDITION_GUIDE.
type OneShot = {
  effort: string; max_tokens?: number; schema: any; prompt: (i: any, c: Ctx) => string;
  system?: string; conditions?: boolean; shared?: (S: Sections) => string[]; data?: (S: Sections, i: any) => string[];
};
const ONE_SHOT: Record<string, OneShot> = {
  // health tags of the foods they added or wrote as a recipe (see js/ai/foodTags.js)
  food_tags: {
    effort: "low",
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
    effort: "low",
    shared: (S) => [S.foods()],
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
  recipe: {
    effort: "medium",
    conditions: true,
    shared: (S) => [S.foods()],
    data: (S) => [S.profile(), S.targets()],
    schema: {
      type: "object",
      properties: {
        ...RECIPE_PROPS,
        note: str("one or two short Persian sentences to them"),
        minutes: { type: "integer", description: "total time from start to plate, in minutes" },
        changes: { type: "array", items: str("one change, a short Persian line"), description: "what was changed" },
      },
      required: [...Object.keys(RECIPE_PROPS), "note", "minutes", "changes"], additionalProperties: false,
    },
    prompt: (i) => `This is one of their own recipes:
${recipeText(i.base)}

Make a ${i.goal === "protein" ? "higher-protein version of it: more protein in one unit, without more calories" : "lighter version of it: fewer calories in one unit"}. It must stay recognisably the same dish and something they would still enjoy: change what matters most (the oil, a fatty cut, sugar, the share of rice or bread, more vegetables or a leaner protein) and leave the rest alone. No extremes: roughly 15–30% better is the aim. Keep the same name, the same unit and a similar yield. In "changes" list each change as one short Persian line («روغن از ۶ قاشق به ۳ قاشق»), most important first. Respect allergies, dislikes (profile.planPrefs) and medical conditions in the profile. note: what stays the same in taste, or what to watch while cooking it this way.

${RECIPE_RULES}`,
  },
};

/* ---------------- handler ---------------- */

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const CACHE = { type: "ephemeral" };
const NOTE = "Only the parts of their data that this task needs are included.";

// The frozen prompt, then data that is the same between calls close together (cached), then
// data that isn't (not cached: writing a cache entry nobody reads costs 25% extra).
function systemBlocks(stable: string, rest = "", note = "", conditions = false) {
  const out: any[] = [{ type: "text", text: conditions ? `${SYSTEM}\n\n${CONDITION_GUIDE}` : SYSTEM }];
  if (stable) out.push({ type: "text", text: `<user_data>\n${note ? note + "\n\n" : ""}${stable}\n</user_data>`, cache_control: CACHE });
  if (rest) out.push({ type: "text", text: `<user_data>\n${note && !stable ? note + "\n\n" : ""}${rest}\n</user_data>` });
  return out;
}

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
  const S = sections(ctx);
  const prompt = m.prompt(input || {}, ctx);
  const res: any = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: m.max_tokens || 8000,
    betas: BETAS,
    fallbacks: "default",
    system: m.system || systemBlocks(block(m.shared?.(S) || []), block(m.data?.(S, input || {}) || []), NOTE, m.conditions),
    output_config: { effort: m.effort, format: { type: "json_schema", schema: m.schema } },
    messages: [{ role: "user", content: prompt }],
  } as any);
  use.add(mode, res);
  if (res.stop_reason === "refusal") return json({ error: refusalText() }, 422);
  const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  try { return json({ result: realIds(JSON.parse(text), S.toId) }); } catch { return json({ error: "پاسخ هوشواره ناقص بود؛ دوباره امتحان کن." }, 502); }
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
