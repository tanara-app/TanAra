# TanAra (تن‌آرا): notes for Claude

A Persian weight-loss and food-logging PWA for the owner's family. Plain JS, no build step. Rewritten short on
2026-12-20 (the owner asked for a cleanup); history lives in git, not here.

## Start of every session

1. `git fetch`, `git log --oneline -10`, `git status`. Uncommitted or untracked files you did not make: ask before
   touching them.
2. Read the doc of the area you are about to touch (list below) before changing anything there. Every decision the
   owner made is in those docs; never leave two decisions on the same thing side by side (change or strike the old one).
3. Do **not** look at the member reports (the «گزارش و انتقاد» row in «من») on your own: only when the owner asks
   («هر وقت خودم بهت بگم», 2026-12-27), and then as `FEEDBACK.md` says.
4. Open questions for the owner: the redesign (REDESIGN-2.md) went live on 2026-12-27: ask again whether to write new texts for the
   `last` and `fresh` pushes, which brought nobody back in the first review (BAZGASHT.md, phase 10; on 2026-12-26 the owner said
   not now). Record the answer there and remove this line. Add any reminder the owner asks for here, with its date.
5. From 2027-01-17: the old diet plan's ticks (`slots` in `pick:<day>` notes, all before 2026-11-17) fall outside the 60 days
   `eatingPattern` looks at. Then remove `picksOn` (js/domain/plan.js) and its use in pattern.js, drop `slots` from those
   notes (keep `fast`), and remove this line.
6. From 2027-01-06: drop the empty table `public.reviews` («مرور هفته», removed 2026-12-23). It waits only because an app copy
   not yet updated still reads it when it syncs. Then remove this line.
7. From 2027-01-07: drop the empty table `public.chat` (the chat, removed 2026-12-24), for the same reason as 6. Then remove this line.
8. From 2027-01-11: drop the tables `public.family_week` and `public.family_plot` with the functions `family_board` and
   `family_plots` («سرزمین خانواده», removed 2026-12-28), for the same reason as 6. Not `family_shop`: that is the shopping list.
   Then remove this line.

## Working rules (the owner's)

- **Speak Persian** in every reply, question and closing message, also after a session resumes. Code, commits and the
  docs stay in English or as they are.
- **No question box** (AskUserQuestion): ask in Persian in the message, as a short numbered list. Labels of the next-step
  buttons are Persian and without a zero-width non-joiner (the app drops such a label).
- **Commit, push and deploy finished, checked work on your own** («انقدر از من نپرس… خودت خودکار انجام بده», 2026-11-13;
  deploys too since 2026-11-17). `git add` only your own files, never `-A`; fetch and rebase before pushing.
- **Write each decision and each new finding into the docs as it happens**, with the date: what was decided, what was
  rejected, where the work stands (2026-11-13).
- **Every feature change updates the MCP** (2026-12-01, «هر قابلیتی کم یا زیاد شد حتما MCP آپدیت کنی»): the tool in
  `supabase/functions/mcp/tools.js`, its test in `tests/mcp.test.js`, the two tables in `MCP.md` (a row with the reason when a
  feature stays out), then commit, push and redeploy `mcp`. Check this before calling feature work done.
- **Remove what is truly useless on your own, without asking item by item** (2026-12-21, «دیگه هی نپرس دونه دونه.
  هر چی که واقعا به درد نمیخوره رو پاکش بکن»): dead code, unused CSS and files, stale docs, leftover data of removed
  features. Check first that nothing reads it (code, MCP, Edge Functions, SQL). Members' data is never deleted without a
  copy: move it to the `archive` schema first (not exposed to the API). Report what was removed afterwards.
- **Build only what the owner agreed to.** When a reply could mean more than one of the options offered, ask which.
- **A new screen: mockups first.** Show 2–3 static mockups and let the owner choose before writing app code; build in small
  steps; after each, look at a phone-width screenshot with realistic data (long names, big numbers). Measure icon centering
  and clipped text with `.claude/shot.html?local&scene=centersall`, not only by eye.
- **Text to paste elsewhere** (prompts, instructions): give the whole final text in one block, never «replace X with Y».

## Product rules (the owner's)

- **Little text.** No hint lines or explanations unless asked; a number goes where the member already looks; an action that
  can be an icon is an icon. Before adding any sentence or label, ask whether the screen works without it.
- **No emoji in the UI.** Icons are inline SVG like those in `js/ui/kit.js` (`ic`).
- **Mascots:** Heimerdinger and «پِفِردینگر» appear only where they already are. Voice (ElevenLabs): always the newest model, and ask before generating anything.
- **Betas** (`profile.beta`) carry «آزمایشی» next to their name where they are opened, until released to all.
- **No game of our own** (all removed 2026-11-18). The one exception is «تنگاتنگ» (PACKABUNCHAS, js13kGames 2021, MIT, keep its
  `LICENSE`), a downloaded game earned in «جوایز»; a downloaded game must not be on Google Play and must be new to members.
- **Removed, don't bring back unasked:** the «تازه‌ها» page (2026-11-12), the diet plan «رژیم» (unreachable from 2026-11-17,
  code removed 2026-12-20), «حرکت» (home workouts, dropped 2026-12-20 with its Meshy files), the «یکی» meal screen (beta `one`,
  removed 2026-12-20), «برگشت به مسیر», «چه شد؟», «شروع دوباره» and «به یادتم» (2026-12-22, BAZGASHT.md),
  «مرور هفته», «تحلیل روند», «مرور ماهانه‌ی نگهداری» and the occasion plans (2026-12-23, HOOSHVAREH.md),
  the chat with Hooshvareh and its reading of photos, labels and lab PDFs (2026-12-24, HOOSHVAREH.md; the member's own assistant does it
  through the MCP), «سرزمین خانواده» with its weekly family score (2026-12-28, HOOSHVAREH.md).
- **«مجله»:** fixed articles in `js/data/articles.js`, never written through the API (2026-12-22). A new set only when the owner
  asks; how, in HOOSHVAREH.md («مجله»).
- **Rewards** (`js/domain/rewards.js`): every reward has `since` and counts only days from then (2026-11-19). One reward at a
  time: the member picks it (`profile.data.rewardPlan`), only that one fills, a left one keeps its days (2026-11-20). A run's
  mercies: «مکث», «امان» and «ققنوس» (`runsOver`, 2026-11-21). A new reward is announced by «تازه» on «جوایز», a dot on
  «من» and one push (no card on «امروز» since the redesign), so it goes in `REWARDS` *and* in the copy in `supabase/functions/remind/index.ts`,
  which is then deployed again.

## Sensitive data never goes in git

The GitHub repo (`tanara-app/TanAra`) is public. Members' emails, names, family relations, health data, API keys, tokens,
passwords and service_role keys never go in a tracked file, commit message or anything pushed. Check the diff before every
commit. Private files are in `.claude/private/` (git-ignored, owner-only):
- `USERS.md`: who each app account is. Read it when you need a name; never copy it anywhere. When a new account shows up in
  `auth.users`, ask the owner who it is and add a row.
- `feedback-admin-key`: the key `tools/feedback-photos.mjs` uses to fetch report photos.
- `own-food-tags-2026-11-20.mjs`: health tags judged for members' own foods (SAHM.md phase 7).

## Practical details

- **Dev server:** `tanara-static` in `.claude/launch.json` (`python3 -m http.server`). If its port is taken, the preview
  moves to another one; use the address it reports. On `127.0.0.1` the service worker runs and the app reloads itself a moment
  after an edit; `localhost` has no worker and always shows the files as they are. A new app file goes in `SHELL` in `sw.js`
  with a new `CACHE` name. After a push, GitHub's network may give old files for a few minutes; `sw.js` guards against it (`oneDeploy`).
- **A new CSS class:** first `git grep` its name in `js` and `css/app.css`; `css/app.css` is one global file. On 2026-12-27 a new `.strip` for «چه خوردی؟» hit
  the rows of the whole app (`lrow strip`) and pushed them 18 px aside. After a CSS change look at the other pages too, not only the changed one.
- **Local mode:** open with `?local`. To skip the questionnaire set `localStorage['tanara:local:state']` to
  `{"profile":{"user_id":"local","data":{"onboarded":true}}}` and reload.
- **Tests:** `node tests/run.js` (also `tests/index.html`, live at https://tanara-app.github.io/TanAra/tests/index.html).
  `node tools/sanjeh-backtest.mjs` scores it on real logs (private files, SAHM.md). `node tools/sahm-eval.mjs` and `tests/golden.test.js` score «سهم وعده»; run them after any change to the amounts.
  `node tools/energy-eval.mjs` scores the energy estimate. After editing TIPS.md run `node tools/tips.mjs`.
- **When the Browser pane is hidden** it gets no animation frames. Check the DOM with headless Chrome instead:
  `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --user-data-dir=<scratchpad>/chrome
  --window-size=520,1700 --virtual-time-budget=20000 --dump-dom "http://localhost:<port>/.claude/check-sahm.html?local"` and read
  its `RESULT {…}` line (`--screenshot` comes out black). Or the Playwright MCP browser (viewport 375×812, keep each call short,
  delete `.playwright-mcp/` after).
- **Archive:** the schema `archive` (no API access) keeps deleted members' data: `ai_notes_20261221` holds the old
  diet plans (kind `plan`) and the tips Hooshvareh wrote (kind `tip`), removed from `ai_notes` on 2026-12-21;
  `ai_notes_mag_20261222` and `magazine_20261222` hold the magazine articles the API wrote;
  `ai_notes_bazgasht_20261222` the «برگشت به مسیر» check-ins; `reviews_20261223` and `ai_notes_review_20261223` the weekly
  reviews and the AI's analyses of the week, the trend and maintenance; `family_week_20261228` and `family_plot_20261228` the
  scores and plots of «سرزمین خانواده». The conversations
  with Hooshvareh are not kept: the owner had their copy deleted too (2026-12-24).
- **Supabase** project `whmzjvmeyxdoqjtkukix`. Edge Functions deploy from this folder with the CLI (logged in; it may ask for
  Keychain access):
  - `npx supabase functions deploy hooshvareh --project-ref whmzjvmeyxdoqjtkukix --yes` (JWT check on)
  - `npx supabase functions deploy remind --project-ref whmzjvmeyxdoqjtkukix --no-verify-jwt --yes` (the cron call has no JWT;
    without the flag it breaks)
  - `npx supabase functions deploy mcp --project-ref whmzjvmeyxdoqjtkukix --no-verify-jwt --yes`

  Deploy one at a time: two at once lost the login («Access token not provided», 2026-12-25).

  If the CLI has no login: deploy with the Supabase MCP tool a one-line `index.ts` that imports
  `https://raw.githubusercontent.com/tanara-app/TanAra/<full commit hash>/supabase/functions/<name>/index.ts`, with the same
  JWT setting. Check it boots (OPTIONS or GET 200). The `remind` cron (pg_net) waits only 5 s, so `timed_out` in
  `net._http_response` is normal.
- **When «تخمین با هوشواره» stops answering**, look at the `hooshvareh` logs: in Nov 2026 the Anthropic credit ran out
  («credit balance is too low»). Only the owner can add credit (console.anthropic.com).
- **Cloudflare** (Wrangler signed in on this account): the Worker `tanara-mcp` (`workers/mcp/`) gives the MCP the address
  `https://tanara-mcp.tanara.workers.dev/mcp`, because Gemini can't reach the Supabase function's own address. Deploy it with
  `npx wrangler@4 deploy` from `workers/mcp/`, only when the Worker changes.

## Where things are

- Code: `index.html`, `js/app.js`, `js/ui/` (screens), `js/domain/` (pure logic, tested in `tests/`), `js/data/` (local store and
  Supabase sync), `sw.js`. `supabase/`: migrations and the Edge Functions `hooshvareh` (the AI estimate), `remind` (pushes),
  `mcp`. `games/tangatang/`. `tools/`: scripts.
- `HOOSHVAREH.md`: everything the AI and the app do. Keep it current with every feature.
- `MCP.md`: the MCP server: OAuth, tools, which app features are in it, deploy and tests.
- `REDESIGN-2.md`: the redesign of the whole app (six stages, live since 2026-12-27) and how to go back to the design before it (tag
  `old-design`, commit `91a363b`). Read it before any work on layout or look.
- `js/ui/desk*.js` and `css/wide.css`: the layout on a computer, from 1000px on (REDESIGN-2.md, section 20). A new page also needs a line in `DESK`
  (desk.js). After a change to a page's layout, look at it at 1440×790 and 1280×665 too.
- `REDESIGN.md`: the rules behind «امروز» and the meal sheet (its look is REDESIGN-2.md's). Read it before touching the today screen or «سهم وعده».
- `SAHM.md`: «سنجه» (Sanjeh, version 8), the «سهم وعده» algorithm (`learnedAmounts`, `fitUsual`, `mealBudget`) and its decisions.
- `BAZGASHT.md`: members who slacken or leave: states, pushes (`remind`), «فقط وزن», the review.
- `LABS.md`: «آزمایش خون». `TIPS.md`: the daily tips (data of the app). `IDEAS.md`: ideas and which the owner picked.
- `PFEFFERDINGER.md`: the second mascot. `VOICE.md` / `ELEVENLABS.md`: the mascots' lines and recording brief (lines are in
  `js/ui/buddies.js`; when one changes, update these docs).
- `FEEDBACK.md`: reading members' reports. `art/STYLE.md`: the line icons (`ic` in `js/ui/kit.js`) and the app icon.
- `research/`: the clinical review of «سهم وعده», the energy review, the teen-mode report, the evidence for the eating-disorder care mode.
