/*
  Ready-made requests of TanAra's MCP server (MCP.md, «پرامپت‌ها»): what a member picks from their assistant's
  menu (in Claude, the «+» menu) instead of typing it. Each becomes one message from the member, in Persian, that
  names the tools to use, so every assistant goes about it the app's way. Only the member's own words are filled in.
*/

const ARG = (name, description, required = false) => ({ name, description, required });

export const PROMPTS = [
  {
    name: 'log_meal',
    title: 'ثبت غذا',
    description: 'What you ate, logged in TanAra from your own food bank.',
    arguments: [ARG('what', 'What you ate and how much, e.g. «دو کفگیر برنج و یک سیخ کباب برای ناهار».', true)],
    text: a => `این‌ها را در تن‌آرا برایم ثبت کن: ${a.what}
اول هر غذا را با search_foods در بانک غذای خودم پیدا کن و با food_id ثبت کن (رسپی‌های خودم را با recipe_id). اگر مقدار یا وعده روشن نیست، قبل از ثبت بپرس. بعد بگو چه ثبت شد و چقدر از امروز مانده.`,
  },
  {
    name: 'how_much',
    title: 'چقدر بخورم؟',
    description: 'How much of each food fits this meal now (the app\'s «سهم وعده»).',
    arguments: [ARG('foods', 'The foods of the meal, e.g. «برنج و خورش قیمه و ماست».', true), ARG('meal', 'The meal, if not the one of this hour.')],
    text: a => `می‌خواهم ${a.meal ? `برای ${a.meal} ` : ''}این‌ها را بخورم: ${a.foods}
با suggest_portions (سهم وعده‌ی خود تن‌آرا) بگو از هر کدام چقدر بخورم. غذاها را با search_foods در بانک خودم پیدا کن. هنوز ثبت نکن؛ اگر قبول کردم با همان مقدارها ثبت کن.`,
  },
  {
    name: 'today',
    title: 'جمع‌بندی امروز',
    description: 'Today so far: what you ate, what is left, and one small step for the rest of the day.',
    arguments: [],
    text: () => `امروزم در تن‌آرا چطور بوده؟ با get_overview و get_day و get_meal_budgets بگو چه خورده‌ام، چقدر مانده و برای باقی روز چه چیزی جا دارد. کوتاه بگو و یک قدم کوچک برای ادامه‌ی امروز پیشنهاد کن.`,
  },
  {
    name: 'weekly_review',
    title: 'مرور هفته',
    description: 'A look back at the week with your numbers, and your weekly review written down in the app.',
    arguments: [],
    text: () => `بیا هفته‌ام را مرور کنیم. با get_days هفت روز گذشته، get_body روند وزن و get_journal مرورهای قبلی‌ام را ببین. بگو چه خوب پیش رفت و کجا سخت بود، بعد از من بپرس خودم چه فکر می‌کنم. آخرش یک هدف کوچک برای هفته‌ی بعد پیشنهاد کن و با save_weekly_review، با حرف‌های خودم، در مرور هفته‌ی تن‌آرا بنویس.`,
  },
  {
    name: 'add_lab_results',
    title: 'ثبت آزمایش خون',
    description: 'A blood test you attach (photo or PDF), read and added to «آزمایش خون».',
    arguments: [],
    text: () => `برگه‌ی آزمایش خونی را که فرستادم بخوان و با save_lab_sheet در «آزمایش خون» تن‌آرا ثبت کن: تاریخ نمونه‌گیری، اسم آزمایشگاه، و هر آزمایش با عدد، واحد و محدوده‌ی مرجع، دقیقاً همان‌طور که چاپ شده. بعد آنچه ذخیره نشد یا با بقیه نمی‌خواند را با من مرور کن، و بگو چه چیزهایی را باید با پزشکم در میان بگذارم.`,
  },
  {
    name: 'new_recipe',
    title: 'رسپی تازه',
    description: 'A home dish written down in «رسپی‌ها», so a serving is counted from your own pot.',
    arguments: [ARG('dish', 'The dish and what goes in it, e.g. «قورمه‌سبزی: ۵۰۰ گرم گوشت، ۲۰۰ گرم لوبیا…، ۸ کفگیر».', true)],
    text: a => `این غذا را در «رسپی‌ها»ی تن‌آرا ذخیره کن: ${a.dish}
مواد را با وزن خام برای کل قابلمه بنویس (هر چه در بانک غذای خودم هست با food_id)، و بپرس کل قابلمه چند پیمانه یا پرس می‌شود اگر نگفته‌ام. با save_recipe ذخیره کن و بگو هر پیمانه چند کالری است.`,
  },
];

// prompts/list: everything but the text
export const promptList = () => PROMPTS.map(({ text, ...p }) => p);

// prompts/get: { result } or { error }
export function getPrompt(name, args) {
  const p = PROMPTS.find(x => x.name === name);
  if (!p) return { error: `Unknown prompt: ${typeof name === 'string' ? name.slice(0, 64) : ''}` };
  const a = {};
  for (const x of p.arguments) {
    const v = args?.[x.name];
    if (v != null && typeof v !== 'string') return { error: `arguments.${x.name} must be text` };
    const t = String(v ?? '').trim().slice(0, 2000);
    if (x.required && !t) return { error: `arguments.${x.name} is required` };
    if (t) a[x.name] = t;
  }
  return { result: { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text(a) } }] } };
}
