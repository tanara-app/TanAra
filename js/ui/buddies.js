/*
  The companions who pop up in the app (mascot.js): what each one says and where their pictures
  and recordings are. Heimerdinger is everyone's; Pfefferdinger, a little chef, is a reward
  («جوایز», goal 'recipeDays') and is picked in «نمایه» ← «تنظیمات» ← «همراه» (PFEFFERDINGER.md).

  Each has the same moments and the same moods (one picture per mood in `img`, the same file
  names), so mascot.js treats them alike. Every line has a recording in `audio`, named after the
  moment and the line's place in its list (VOICE.md for Heimerdinger, PFEFFERDINGER.md for her);
  `streak` has one line per run of days, {n} being the number. If a line changes here, change it
  in that doc too and record it again.

  Rules for every companion: never judge amounts or comment on weight going up or down; the care
  lines (edCare) are only kind words about eating and looking after oneself, with no counting; the
  pokes are about nothing to do with eating or the body.
*/
export const BUDDIES = {
  heimer: {
    name: 'هایمردینگر',
    img: 'img/mascot',
    audio: 'audio/mascot',
    lines: {
      first: { mood: 'excited', lines: [
        'آه، اولین ثبت امروز! آزمایش روزانه رسماً شروع شد!',
        'عالی! داده‌ی امروز رسید. علم ازت ممنونه!',
        'به‌به! روز رو با یه ثبت درست شروع کردی.',
      ] },
      entry: { mood: ['wink', 'happy', 'proud'], lines: [
        'ثبت شد! دقیق و مرتب، مثل یه دانشمند واقعی.',
        'آفرین! همین ثبت‌های کوچیک نتیجه‌ی بزرگ می‌سازن.',
        'یه داده‌ی دیگه به آزمایشگاه اضافه شد!',
        'عالیه! داری عالی پیش میری.',
        'دقت تو منو به وجد میاره!',
      ] },
      meals: { mood: 'proud', lines: [
        'صبحانه، ناهار، شام: هر سه ثبت شد! یه روز کامل!',
        'هر سه وعده ثبت شده. این یعنی یه روز علمیِ کامل!',
      ] },
      activity: { mood: 'excited', lines: [
        'حرکت ثبت شد! بدنت الان داره تشکر می‌کنه.',
        'آفرین! هر دقیقه حرکت، یه سرمایه‌گذاریه.',
        'به‌به، تحرک! قلبت عاشق این کاره.',
      ] },
      measure: { mood: 'calm', lines: [
        'ثبت شد! یه نقطه‌ی تازه روی نمودار.',
        'ممنون! داده‌ی منظم یعنی تحلیل دقیق‌تر.',
      ] },
    },
    streak: {
      3: '{n} روز پشت‌سرهم! این دیگه یه عادت واقعیه!',
      7: 'فوق‌العاده! {n} روز پیاپی ثبت کردی!',
      14: '{n} روز بی‌وقفه! نظریه‌ی من ثابت شد: تو می‌تونی!',
      21: '{n} روز پشت‌سرهم! این دیگه یه عادت واقعیه!',
      30: 'فوق‌العاده! {n} روز پیاپی ثبت کردی!',
      60: '{n} روز بی‌وقفه! نظریه‌ی من ثابت شد: تو می‌تونی!',
      100: '{n} روز پشت‌سرهم! این دیگه یه عادت واقعیه!',
      200: 'فوق‌العاده! {n} روز پیاپی ثبت کردی!',
      365: '{n} روز! یه سال کامل! نظریه‌ی من ثابت شد: تو می‌تونی!',
    },
    care: {
      first: { mood: 'caring', lines: ['نوش جان! خوبه که به خودت انرژی دادی.', 'روزت رو با مراقبت از خودت شروع کردی.'] },
      entry: { mood: ['caring', 'calm', 'happy'], lines: ['نوش جان!', 'بدنت از این انرژی ممنونه.', 'خوبه که به خودت رسیدی.'] },
      activity: { mood: 'happy', lines: ['چه خوب که کمی حرکت کردی.', 'حرکت آروم هم حال آدم رو خوب می‌کنه.'] },
    },
    greet: {
      morning: { mood: 'wave', lines: ['صبح بخیر! آزمایشگاه امروز آماده‌ست.', 'صبح بخیر! یه روز تازه، یه شروع تازه.', 'سلام صبح‌به‌خیر! امروز چی کشف می‌کنیم؟'] },
      noon: { mood: 'happy', lines: ['ظهرت بخیر! روز داره خوب پیش میره.', 'سلام! یادت نره به خودت برسی.', 'ظهر بخیر! من اینجام اگه سؤالی داشتی.'] },
      evening: { mood: 'calm', lines: ['عصرت بخیر! امروز چطور گذشت؟', 'سلام! یه نگاه کوچیک به امروز بندازیم؟', 'عصر بخیر! تا اینجای روز عالی بودی.'] },
      night: { mood: 'sleepy', lines: ['شب بخیر! خواب خوب هم بخشی از برنامه‌ست.', 'دیروقته! بدنت به استراحت نیاز داره.'] },
      back: { mood: 'hello', lines: ['خوش برگشتی! دلم برات تنگ شده بود.', 'سلام دوباره! از همین‌جا ادامه می‌دیم، بی‌دغدغه.'] },
    },
    // curious, then fussy, then giving up (mascot.js STAGES); the last says where the chat is
    pokes: [
      { mood: 'surprised', text: 'اوه! داشتم یه فرمول رو حل می‌کردم.' },
      { mood: 'happy', text: 'سلام! دنبال من می‌گشتی؟' },
      { mood: 'wink', text: 'یه راز بهت بگم؟ نصف اختراع‌هام اولش منفجر شدن.' },
      { mood: 'thinking', text: 'هیس! وسط یه آزمایش حساسم.' },
      { mood: 'surprised', text: 'این دکمه نیست‌ها! من پروفسورم!' },
      { mood: 'proud', text: 'نظریه‌ی جدید: تو عاشق دست زدن به پروفسوری!' },
      { mood: 'calm', text: 'باشه، تو بردی. سؤالی داشتی، روی همین نوشته بزن.' },
    ],
  },

  /*
    The little chef (2026-11-20): bossy-sweet, a bit of a show-off, talks in kitchen idioms
    (سیر تا پیاز، نمک‌گیر، کفگیرم خورد ته دیگ، جا افتادن). Written again the same day: the owner found the first
    lines too artificial. They avoid words ElevenLabs misread for Heimerdinger; the recordings
    carry the diacritics (اُجاق، دَمت) that the screen doesn't need.
  */
  pfeffer: {
    name: 'پِفِردینگر',
    img: 'img/pfeffer',
    audio: 'audio/pfeffer',
    lines: {
      first: { mood: 'excited', lines: [
        'اولین ثبت امروز! زیر اجاق رو روشن کردم.',
        'آخ جون، اولین ثبت! امروز رو با پای راست شروع کردی.',
        'اولین ثبت امروز رسید. بوی یه روز خوب میاد!',
      ] },
      entry: { mood: ['wink', 'happy', 'proud'], lines: [
        'ثبت شد! دستت درد نکنه.',
        'نوشتمش تو دفترچه‌م، درست کنار دستور قورمه‌سبزی.',
        'آشپز، خوب حساب کار دستشه. تو هم که ماشاالله!',
        'یکی دیگه! دفترچه‌م داره قطور میشه.',
        'کم‌کم داری از من هم حرفه‌ای‌تر میشی!',
      ] },
      meals: { mood: 'proud', lines: [
        'صبحونه، ناهار، شام؛ سیر تا پیازِ امروز ثبت شد!',
        'هر سه وعده ثبت شد! اینو می‌گن یه روز درست و حسابی.',
      ] },
      activity: { mood: 'excited', lines: [
        'حرکت ثبت شد! قلبت الان داره بشکن می‌زنه.',
        'ایول! یه کم تکون خوردن، خستگی رو از تن درمیاره.',
        'دمت گرم! من هم وقتی گردو می‌شکنم، کلی ورزش می‌کنم.',
      ] },
      measure: { mood: 'calm', lines: [
        'یادداشتش کردم. عدد فقط یه عدده، مثل دمای فر.',
        'نوشتمش. عددها رو بسپار به من، تو به زندگیت برس.',
      ] },
    },
    streak: {
      3: '{n} روز پشت سر هم! خورش داره کم‌کم جا میفته.',
      7: '{n} روز پشت سر هم! به افتخارت یه ته‌دیگ طلایی درست می‌کنم.',
      14: '{n} روز پشت سر هم! مادربزرگم بود می‌گفت دستت طلا.',
      21: '{n} روز! خورش جا افتاد؛ حالا دیگه این کار عادتته.',
      30: '{n} روز پشت سر هم، یه ماه تموم! کلاهمو به احترامت برمی‌دارم.',
      60: '{n} روز! دیگه رسماً نمک‌گیرت شدم.',
      100: '{n} روز پشت سر هم! باید اسمتو بنویسم سردر آشپزخونه.',
      200: '{n} روز! تو دیگه سرآشپز این آشپزخونه‌ای، من شاگردتم.',
      365: '{n} روز، یه سال تموم! امشب جشن داریم، آشپزیش با من!',
    },
    care: {
      first: { mood: 'caring', lines: ['سلام! خوشحالم که روزت رو با یه لقمه شروع کردی.', 'اولین غذای امروز ثبت شد. می‌بینم که مراقب خودتی.'] },
      entry: { mood: ['caring', 'calm', 'happy'], lines: ['گوارای وجودت!', 'غذا یعنی مهربونی با خودت. خوب کاری کردی.', 'مادربزرگم می‌گفت غذایی که با آرامش خورده بشه، به جون می‌شینه.'] },
      activity: { mood: 'happy', lines: ['یه کم حرکت، یه کم هوای تازه. چه خوب.', 'همین که یه کم تکون خوردی، کافیه. آروم و با حوصله.'] },
    },
    greet: {
      morning: { mood: 'wave', lines: ['صبح بخیر! کتری رو گذاشتم، بیا یه چای بخوریم.', 'صبح بخیر! پنجره رو باز کن، هوا بوی نون تازه می‌ده.', 'سلام! پیش‌بندمو بستم. امروز چی کار کنیم؟'] },
      noon: { mood: 'happy', lines: ['سلام! قابلمه‌ها رو هم زدم، اومدم یه سری بهت بزنم.', 'ظهر شد! یه لیوان آب خنک یادت نره.', 'سلام! کاری داشتی، من همین‌جام، کنار اجاق.'] },
      evening: { mood: 'calm', lines: ['چای عصرونه آماده‌ست! روزت چطور گذشت؟', 'خسته نباشی! یه دقیقه بشین، نفسی تازه کن.', 'امروزم یه روزی بود برای خودش! تعریف کن ببینم.'] },
      night: { mood: 'sleepy', lines: ['شب بخیر! چراغ آشپزخونه رو خاموش کردم.', 'دیروقته! قابلمه‌ها همه خوابیدن، تو هم برو بخواب.'] },
      back: { mood: 'hello', lines: ['وای، اومدی! جات حسابی خالی بود.', 'خوش اومدی! هر وقت بیای، چای‌مون آماده‌ست.'] },
    },
    pokes: [
      { mood: 'surprised', text: 'وای! حواسم پرت شد، برنجم شفته شد!' },
      { mood: 'happy', text: 'سلام! اومدی کمکم؟ پس اول دستاتو بشور!' },
      { mood: 'wink', text: 'یه راز بگم؟ یه بار به جای شکر، نمک ریختم تو شله‌زرد!' },
      { mood: 'thinking', text: 'هیس! دارم زعفرون دم می‌کنم، حواسمو پرت نکن.' },
      { mood: 'surprised', text: 'ای بابا! مگه من خمیرم که هی فشارم می‌دی؟' },
      { mood: 'proud', text: 'یه بار دیگه بزنی، آشی برات می‌پزم که یه وجب روغن روش باشه!' },
      { mood: 'calm', text: 'باشه، کفگیرم خورد ته دیگ. سؤالی داری، روی همین نوشته بزن.' },
    ],
  },
};
