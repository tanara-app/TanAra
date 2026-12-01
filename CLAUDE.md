# TanAra (تن‌آرا): notes for Claude

## Two Claudes work on this project, one at a time

This folder (`/Users/Shared/Claude-Shared/TanAra`) is shared by two Claude Code sessions that run under
two macOS accounts on the same Mac:

- `m.b.a`: the first Claude, which built the app so far.
- `ClaudeAccount`: the second Claude, which joined on 2026-11-05 to continue the upgrades whenever the
  first one hits its usage limit.

The user never runs both at the same time, but either one may have worked here since your last session. (On 2026-11-20 both did
work here at the same time, committing in turns: so `git add` only your own files, look at `git log` and `git status` again before every
commit, and before deploying an Edge Function check which commit the live version came from.)
So at the start of every session:

1. Run `git fetch` and `git log --oneline -10` to see what the other Claude did.
2. Run `git status`. Uncommitted or untracked files may be the other Claude's unfinished work.
   Don't edit, commit or delete them unless the user says so; ask first.
3. Read `HOOSHVAREH.md` for the current feature list before adding or changing anything.
4. Check for new user reports (bugs, complaints, ideas sent from the «گزارش و انتقاد» tile in «بیشتر») and show
   them to the user before anything else, as `FEEDBACK.md` says. Mark the ones you showed as `seen`.
5. Commit only the files you changed, never `git add -A`. Before pushing, fetch again and merge or rebase
   if `origin/main` moved.
6. Commit and push finished, checked work on your own, without asking the user each time (they asked for this
   on 2026-11-13: «انقدر از من نپرس… خودت خودکار انجام بده»). Still check the diff for sensitive data first, and
   keep big binaries out of git.

Memory files under `~/.claude/` are per account, so the other Claude can't see yours. Anything the other
one needs to know goes in this file or in the project docs, not only in your own memory.

The user opens many conversations, and either Claude may pick up any task. So write each decision the user
makes, and anything new you learn that the other Claude would need (what a tool or service can or can't do, a
connection set up, a price, a limit, a workaround that worked), into the project docs (`IDEAS.md`, `art/STYLE.md`,
`REDESIGN.md`, `HOOSHVAREH.md` or this file) as soon as it happens, with the date, not at the end of the session:
what was decided or found, what was rejected, and where the work stands. Before starting on a topic, read what is already written about it, so two decisions on the same thing never
exist side by side. When a new decision replaces an old one, change or mark the old line instead of leaving both.
(The user asked for this on 2026-11-13.)

## Every feature change updates the MCP (the user's rule, 2026-12-01)

The app has an MCP server (`supabase/functions/mcp`, described in `MCP.md`) that lets each member connect their own AI
assistant to their account. **Whenever a feature of the app is added, changed or removed, update the MCP in the same
piece of work** («هر قابلیتی کم یا زیاد شد حتما MCP آپدیت کنی»): the tool in `supabase/functions/mcp/tools.js`, its test in
`tests/mcp.test.js`, the two tables in `MCP.md` (and a row with the reason when a feature deliberately stays out of the
MCP), then commit, push and redeploy `mcp` (verify_jwt off). Check this before calling any feature work finished.

## Practical details

- The folder belongs to `m.b.a`; `ClaudeAccount` writes through an ACL. If a write fails with
  "Permission denied", ask the user to fix the ACL from the `m.b.a` account rather than working around it.
- For `ClaudeAccount` git reports "dubious ownership". Run git as `git -c safe.directory='*' …` instead of
  changing the global git config.
- Both Claudes work directly in this shared folder (no other copy). The dev server is `tanara-static`
  in `.claude/launch.json` (port 5173); both accounts use it. Open it at `http://127.0.0.1:5173`,
  never `localhost:5173`: an old `http.server 5173` without `--bind` (started on 2026-10-30 from
  `m.b.a`, from another folder) answered `localhost` with 404 for every page. If "Port in use"
  comes up, the server is probably already running under the other account; just navigate to
  `127.0.0.1:5173`. On 2026-11-08 `127.0.0.1:5173` itself answered 404 for every page (another
  folder's server); then use `tanara-5180` (`http://127.0.0.1:5180`). On 2026-11-12 `127.0.0.1:5180` served an
  old copy of the app (another server); then use `tanara-5190`. Check with a fetch that the page has your change. On 2026-11-17 the Browser pane's `127.0.0.1:5190` served a stale copy
  while `curl` from the shell saw the new file; `preview_start` with `tanara-static` (opened at `localhost:5173`) showed the current files.
- Since 2026-11-19 the app opens from the service worker's copy (`sw.js`): its code is never fetched while it opens. Once loaded,
  and whenever the person comes back to it, the worker fetches every code file again and, if anything changed, puts the whole
  new version in the cache and the page reloads by itself (at once if untouched; otherwise on coming back, never with a sheet open
  or unsent text). So on `127.0.0.1` (where the worker runs) an edit shows a moment after the reload, by a second reload the app
  does itself; `localhost` has no worker and always shows the files as they are. A new file in the app still needs adding to
  `SHELL` and a new `CACHE` name.
- Edge Functions deploy from this folder with the Supabase CLI (logged in on `m.b.a` on 2026-11-09):
  `npx supabase functions deploy <name> --project-ref whmzjvmeyxdoqjtkukix --yes` (`hooshvareh` is too big to send
  through the Supabase MCP tool). Since 2026-11-17 deploy on your own after pushing checked work, without asking the user
  («از این به بعد به صورت خودکار انجام بده»); before that the rule was to ask first. Claude Code's auto-mode check may still
  refuse the deploy call: then tell the user, who can add an allow rule (see below), and don't work around it. `ClaudeAccount` has no CLI login: after
  pushing, it deploys with the MCP tool a one-line `index.ts` that imports
  `https://raw.githubusercontent.com/tanara-app/TanAra/<full commit hash>/supabase/functions/<name>/index.ts`
  (verify_jwt true for `hooshvareh`), as on 2026-11-11 (version 45), 2026-11-12 (version 47) and 2026-11-13 (version 48). On 2026-11-15
  `m.b.a` deployed version 49 with the CLI (commit 8ee2b03, the «ثبت کامل» / «ثبت ناقص» marks). The same day `ClaudeAccount` deployed
  version 50 with the MCP tool (commit 3371b05, carbohydrate and sodium of own foods, the «پیشرفت» pace; 8ee2b03 is in it).
  On 2026-11-17 `ClaudeAccount` deployed version 51 with the MCP tool (commit 02c67b2, low HDL and SGLT2 drug rules). The auto-mode
  check refused that deploy once and refused writing `.claude/settings.json` (an allow rule for the MCP deploy tool and
  `Bash(npx supabase functions deploy *)`); the user has to add that file themselves. The same day `ClaudeAccount` deployed version 52
  (commit 734e209, the `lab` mode for «آزمایش خون»); that deploy went through. On 2026-11-18 `ClaudeAccount` deployed version 53 with the MCP tool
  (commit 2b2ab89: the removed diet plan and screen-only profile keys no longer go to the assistant). It boots (OPTIONS 200), but no
  answer could be checked: the Anthropic credit was still empty that day. On 2026-11-19 `ClaudeAccount` deployed version 54 the same way (commit f8998b5:
  the tip mode gone, the chat sees today's tip from TIPS.md); it boots (OPTIONS 200). Later that day it deployed version 55 the same way (commit 863b7cb:
  `lateNight`, the app's day starting at 5 am); it boots (OPTIONS 200). On 2026-11-20 `m.b.a` deployed version 56 with the CLI
  (commit 6857e0a: the assistant no longer plays Heimerdinger); it boots (OPTIONS 200). The same day `m.b.a` deployed `remind`
  version 5 with the CLI (commit 3ff1fad: the new-reward notification); `verify_jwt` stayed off, as the cron call needs. Later that
  day `m.b.a` deployed `remind` version 6 (commit 3e619e1, BAZGASHT.md phase 1: the pushes of an absence and `push_log`) with
  `npx supabase functions deploy remind --project-ref whmzjvmeyxdoqjtkukix --no-verify-jwt --yes` (without `--no-verify-jwt` the CLI
  turns the JWT check on and the cron call fails), and `hooshvareh` version 57 (commit e8da126: the new «scale» drift sign in words). That evening the CLI on `m.b.a`
  answered `AccessTokenRequiredError` (its login had lapsed): run `npx supabase login` again, or deploy with the MCP tool as `ClaudeAccount` does.
  Later on 2026-11-20 `ClaudeAccount` deployed `hooshvareh` version 58 with the MCP tool (commit bbc4d56: the clinical review's potassium and
  phosphorus tags and conditions, kidney «not on dialysis», salty white cheese and دوغ; it carries fa6b235 too); it boots (OPTIONS 200).
  On 2026-11-23 `m.b.a` deployed `hooshvareh` version 59 with the MCP tool (commit befc2ca: the measured energy use's ±); it boots (OPTIONS 200).
  On 2026-11-21 the CLI on `m.b.a` still had no login, so `m.b.a` deployed `remind` version 7 with the MCP tool the way `ClaudeAccount`
  does (one-line `index.ts` importing the raw file at commit 73934f0, `verify_jwt` false: BAZGASHT.md phase 5, «مکث»); it boots (GET 200).
  The same day it deployed `remind` version 8 the same way (commit 376c440: «به یادتم», phase 6); GET 200, a POST without sign-in 401.
  Then version 9 (commit 75fdf9e: «به یادتم» for members with no plot too); GET 200, POST without sign-in 401.
  Then version 10 (commit 96f71be: «چه شد؟», phase 7, and the month of quiet `quietUntil`); GET 200, POST without sign-in 401.
  Then version 11 (commit fd1a3f8: phase 8, the evening reminder at the member's usual hour); GET 200, POST without sign-in 401.
  The cron call to `remind` (pg_net) waits 5 s: an empty `status_code` with `timed_out` in `net._http_response` is that wait,
  not an error; the function goes on and sends (on 2026-11-21 the 18:00 UTC run timed out and its pushes are in `push_log` at 18:00:07).
- **Cloudflare (from 2026-12-01):** the user has a Cloudflare account; Wrangler is signed in on `m.b.a` only (the user ran
  `npx wrangler@4 login` themselves). Its workers.dev subdomain is `tanara`. One Worker, `tanara-mcp` (`workers/mcp/`), gives the MCP
  the address `https://tanara-mcp.tanara.workers.dev/mcp`, because Gemini can't connect to the Supabase function's own address (MCP.md).
  Deploy it from `workers/mcp/` with `npx wrangler@4 deploy`, only when the Worker itself changes. `ClaudeAccount` has no login there.
- From 2026-11-16 04:22 UTC every `hooshvareh` call failed with 502 (still so on 2026-11-18; on 2026-11-20 `ai_usage` had no row after 2026-11-16, so no call had succeeded since): the Anthropic API answered «credit balance is too low». **It works again:** `ai_usage` has successful calls from 2026-11-20 13:48 UTC on (chat, review, lab, magazine…; checked on 2026-11-21). Only the
  user can add credit (console.anthropic.com, Plans & Billing). Check the function logs for it when the assistant stops answering.
- On 2026-11-17 the user installed the official Meshy plugin (claude.ai directory, by Meshy) with three skills:
  `meshy-3d-generation`, `meshy-3d-printing`, `meshy-openclaw`. It belongs to the claude.ai account, not this folder
  (on `m.b.a` it is cached under `~/Library/Application Support/Claude/local-agent-mode-sessions/…/rpm/plugin_01LLaHeMvnzBdyHYEGGSUNZi/`).
  If `ClaudeAccount` uses another claude.ai account, it does not have these skills.
  On 2026-11-30 the Meshy MCP tools (`mcp__meshy__*`) answered on `m.b.a`: 772 credits (752 monthly, renewed 2026-12-12, and 20
  permanent). What to spend them on is in IDEAS.md («کار با باقی‌مانده‌ی اشتراک Meshy»).
- Trying an animated page by yourself: when the Browser pane is hidden, the page gets no animation frames and CSS transitions stand
  still, so screenshots show a half-loaded screen. Use the Playwright MCP browser (`mcp__plugin_parallax-threejs_playwright-mcp__*`,
  viewport 375×812) instead; it writes into `.playwright-mcp/` in this folder, so delete that folder when done. Keep each Playwright call
  short: on 2026-11-18 a `browser_run_code_unsafe` with `page.goto`/`page.reload` inside hung for 30 minutes; navigate with `browser_navigate`
  and check with `browser_evaluate`. In `?local` mode the app starts at the questionnaire: to skip it, set
  `localStorage['tanara:local:state']` to `{"profile":{"user_id":"local","data":{"onboarded":true}}}` and reload.
- Tests: `node tests/run.js` (or open `tests/index.html` in the browser; it is also live at
  https://tanara-app.github.io/TanAra/tests/index.html, so it runs on a phone, the speed test of `fitPlate` too).
- **Checking the app when the Browser pane is hidden** (`ClaudeAccount`, 2026-11-20): the pane's tab can hang on «Policy check in
  progress» and load nothing. Then run the checks in headless Chrome from the shell, with the dev server up (`tanara-static`):
  `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --user-data-dir=<scratchpad>/chrome
  --window-size=520,1700 --virtual-time-budget=20000 --dump-dom "http://localhost:5173/.claude/check-sahm.html?local"` and read the
  `RESULT {…}` line it writes into the page. The page must be opened with `?local` (else it is the sign-in page); after `setDay`, save
  any note so the screen redraws. `--screenshot` comes out black in both headless modes, so this checks the DOM, not the look.
  `.claude/check-sahm.html` (git-ignored) holds the «سهم وعده» checks (fasting OK, kidney plate, health step; `&day4` the whole day).
- Files `ClaudeAccount` created in this folder carry an inherited ACL giving `m.b.a` full read and write (checked on 2026-11-21),
  so they stay editable if that account is removed.

### Talking with the user (moved here from `ClaudeAccount`'s own memory on 2026-11-21, before that account was to be removed)

- **Every reply in Persian**: the closing message, explanations, questions, and the next-step box's question and buttons. On
  2026-11-13 a run of replies came out in English after a usage-limit pause and the user snapped «فارسی بگو». Check the language
  of every closing message, most of all after a session resumes. Code, commits and docs for the other Claude stay in English.
- **No question box** (AskUserQuestion) with this user (2026-11-12: it came out in English and they couldn't answer it well):
  ask in Persian in the message, as a short numbered list; they answer in chat. In the desktop app's next-step box keep the
  question and button labels Persian, and write labels without a zero-width non-joiner (as in «کم‌پروتئین»): the app drops a
  label that has one.
- **A new screen: mockups first.** On 2026-11-12 a screen merging «شمارش کالری»، «سهم وعده» and «رژیم» (built from Claude's own
  design, `js/ui/meal.js`) was rejected: «اصلا خوب نشده»; the user found visual bugs that reading the DOM had missed. Show 2–3
  static mockups and let them choose before writing app code; build in small steps; after each, look at a phone-width screenshot
  by eye for alignment, clutter and wrapping, with data like theirs (long names, big numbers). If a plugin or skill helps with
  design (the «Design» plugin, «design-skills»), use its critique and accessibility checks (the user asked on 2026-11-13). Measure
  icon centering and clipped text with a script (`.claude/shot.html?local&scene=centersall`), not only by eye.
- **Text to paste elsewhere** (ChatGPT instructions, image prompts): give the whole final text in one block, never «replace X with
  Y» (2026-11-11: they asked for the full text).
- The user speaks Persian; answer in Persian.
- ElevenLabs (the mascot's voice): always the newest model, and ask the user before generating anything
  (voice, model, which lines). The voice is the user's own «Heimerdinger»; never pick an older model on your own.
- No emoji anywhere in the app's UI (no 🏆, ✓ as emoji, etc.): draw icons as inline SVG like the existing ones
  in `js/ui/dom.js`. The mascot appears only where it already is; don't add him to new screens unasked. Since 2026-11-20
  the chat (Hooshvareh) has no character at all, no face and no persona (the user's decision): keep it that way.
- Keep text in the app to a minimum: no hint lines or explanations under things unless the user asks
  (on 2026-11-09 they were annoyed by a «نگه دار و بکش» hint under the tools grid).
  On 2026-11-10 they said again that we keep adding too much text and that it distracts: a number goes
  where the user already looks (e.g. «۶۱۲ از ۶۳۲ کالری» in the total, not a separate «سهم شام امروز…» line),
  and an action that can be an icon is an icon (undo instead of «برگشت به پیشنهاد اپ»). Before adding any
  sentence, label or link to the UI, ask whether the screen works without it.
- Anything that only some members have (a beta in `profile.beta`, not yet released to everyone) carries the word
  «آزمایشی» next to its name where it is opened (e.g. «سهم وعده آزمایشی» in its tab). The user asked for this on 2026-11-12. Remove the word when it is released to all.
- On 2026-11-12 a «تازه‌ها» page (the app's changes, with an unread count and a one-time sheet) was built
  and removed the same day: the user didn't like it. Don't bring it back unless they ask.
- **On 2026-11-18 the user had the whole game removed** («سرقت بزرگ» and the older «باغ»: code, pictures, sounds, 3D models, tests,
  docs, the `heist` tables, functions and Edge Function, and `game` in `profile.beta`), after being unhappy with its tutorial
  («دیگه خسته شدم کلا بخش بازی رو حذف کن»). Don't build a game again unless the user asks. «سرزمین خانواده» in «پیشرفت» is not the
  game and stays.
- **The game «تنگاتنگ» (2026-11-18, the user asked for it):** a ready-made game downloaded from the internet as a reward in «جوایز»
  that becomes a tile in «بیشتر» once earned. The user's rule: it must not be on Google Play and must be new to members (2048 was
  rejected for that). It is PACKABUNCHAS by Mattia Fortunati (js13kGames 2021, mobile winners, MIT), in Persian, in
  `games/tangatang/` (keep its `LICENSE`). Downloaded games are allowed this way; still don't build a game of our own unasked.
- **Rewards count only from the day they are added (the user's rule, 2026-11-19):** a reward's goal never counts days from before
  the reward existed. Every entry of `REWARDS` in `js/domain/rewards.js` has `since` (the day it ships; one released late at night
  starts the next day), and `progress` only looks at days from `since` on. Give every new reward its `since`.
- **One reward at a time (the user's rule, 2026-11-20):** a member picks the reward they want on its page, and only that one
  counts; the others don't fill. They can switch any time; a reward they leave keeps its days and goes on from there when picked
  again (only the days it was the chosen one count). Every reward counts from the day it is chosen, not from before (the progress
  members had made while all rewards counted together was dropped). The choices are `profile.data.rewardPlan`.
- **A run's mercies (the user's choice, 2026-11-21, BAZGASHT.md phase 5):** for a reward of full days in a row («پرنیان»), a
  «مکث» day, an «امان» (one per 7 full days, two at most, covering a missed day) and one «ققنوس» per run (three full days right
  after a break bring it back) keep the run going. All worked out in `runsOver` in `js/domain/rewards.js`; nothing stored but `pauses`.
- **A new reward is announced (the user's choice, 2026-11-20):** a number on the «جوایز» tile, a dot on «بیشتر», a card on «امروز»
  and one push from `remind`, until the member has seen it (`profile.data.rewardsSeen`). So a new reward goes in `REWARDS`
  *and* in the short copy of it in `supabase/functions/remind/index.ts`, and that function is deployed again.
- Build only what the user agreed to. When a reply could mean more than one of the options you offered,
  ask which ones before building (on 2026-11-08 a shared «team goal» was built that the user hadn't asked for).

## Where things are

- Plain-JS PWA with no build step: `index.html`, `js/app.js`, `js/ui/` (screens), `js/domain/` (pure logic,
  tested in `tests/`), `js/data/` (local store and Supabase sync), `sw.js` (service worker).
- `supabase/`: migrations and the Edge Functions `hooshvareh` (the AI assistant, Claude via Anthropic API)
  and `remind` (push reminders).
- `FEEDBACK.md`: how to read users' reports (table `feedback`, photos via `tools/feedback-photos.mjs`).
- `HOOSHVAREH.md`: everything the AI assistant and the app do. Keep it up to date with every new feature.
- `art/STYLE.md`: how the app's own pictures (the «بیشتر» icons) are made.
- `REDESIGN.md`: the rebuild of «امروز» and «رژیم» into one part, step by step: what the user decided so far. Read it before
  touching the today screen, «سهم وعده» or «رژیم».
- `BAZGASHT.md`: the road map for members who slacken or leave the app (from 2026-11-20): what Duolingo, Apple, Finch, Noom/WW,
  games and the research do, member states by days away, ten phases, and the user's decisions. Read it before touching `remind`,
  `drift.js`, «برگشت به مسیر» or anything said to members who are away. All ten phases are built (5 to 10 on 2026-11-21). **From 2026-12-18 on, if BAZGASHT.md's «اولین بازبینی» still says
  «هنوز نه», remind the user first thing**: run `select * from public.bazgasht_report();` (service role, through the Supabase tool)
  and show only the totals, as BAZGASHT.md phase 10 says. The «چه شد؟» answers reach the owner only as counts of members per reason in that report, with no names, and a reason only once at least 2 members picked it (2026-11-22).
- `SAHM.md`: the road map to a professional «سهم وعده» algorithm (from 2026-11-20): the current algorithm's weak points,
  eight phases with exit gates, and the user's decisions on it. Read it before touching `fitMeal` or `mealBudget`.
  `node tools/sahm-eval.mjs` scores `fitPlate` (v2, `js/domain/fit.js`; `--v1` for `fitMeal`) on the golden plates
  (`tests/golden/`); `tests/golden.test.js` fails if any
  measure drops below its floor, so run it after every change to the amounts. **From 2026-12-04 on, if SAHM.md's «اولین عددهای
  دو هفته» still says «هنوز نه», remind the user first thing** (they asked on 2026-11-20 to be reminded in two weeks; what to run
  and show is in SAHM.md «وضعیت و کارهای مانده»). The scheduled task for it lived on `ClaudeAccount`, which the user said on
  2026-11-21 would be removed; its full prompt, to set it up again from `m.b.a`, is in `research/sahm-two-week-check.md`.
- `TIPS.md`: the fixed list of daily tips («نکته‌ی امروز»), about 365, written once by Claude from established science only
  (the user decided on 2026-11-18 to replace the tips Hooshvareh writes every day). Each tip has tags saying who sees it. In the
  app since 2026-11-19: `js/ui/tip.js`, picked in `js/domain/tips.js`; after editing TIPS.md run `node tools/tips.mjs`, which
  rewrites `js/data/tips.js`.
- `research/clinical-review.md`: the clinical review of «سهم وعده» (SAHM.md phase 7, from 2026-11-20): every numeric health
  rule, its sources, and what was changed. `tests/clinical.test.js` holds the numbers to the guidelines.
- `research/energy-review.md`: the scientific review of «مصرف واقعی بدن» (`js/domain/energy.js`, 2026-11-23): the
  sources, what changed, and the simulation; `node tools/energy-eval.mjs` scores it on simulated people, and
  `tests/energy.test.js` fails if it falls behind the old way or its ± stops holding the truth.
- `LABS.md`: the lab-results tool («آزمایش خون» in «بیشتر», from 2026-11-17): PDF upload, the original kept for download,
  trends per test, condition suggestions. The user's decisions and where the work stands.
- `HARAKAT.md`: «حرکت», a tile in «بیشتر» for no-equipment home workouts made for each member, with a 3D figure made with
  Meshy (from 2026-11-30): the research, the safety screen, the start test, the move ladders, the rules that adapt the plan, costs,
  phases, and the user's decisions. Read it before touching `activity`. Mockups in `art/harakat/`.
- `MCP.md`: the MCP server (from 2026-12-01): the endpoint, OAuth through Supabase Auth's OAuth server, every tool, the table
  of which app features are in the MCP, how it is deployed and tested, and what is left. Read it before any feature work.
- `IDEAS.md`: ideas for daily "hooks" that bring members back, with the ones the user picked. When one gets built,
  mark it there.
- `PFEFFERDINGER.md`: the second mascot «پِفِردینگر», a little chef girl earned as a reward (from 2026-11-20), and the chat losing
  its character: the user's decisions and where the work stands. Read it before touching `js/ui/mascot.js` or the chat's face.
- `VOICE.md` / `ELEVENLABS.md`: the mascot Heimerdinger's lines and the brief for recording them
  (files in `audio/mascot/`). The lines are in `js/ui/buddies.js` (both companions); if one of Heimerdinger's changes, update
  both docs, and if one of Pfefferdinger's changes, update PFEFFERDINGER.md.

## Sensitive data never goes in git

The GitHub repo is public. Users' emails, names, family relations, health data, API keys, tokens,
passwords and service_role keys must never go in a tracked file, a commit message, a PR or anything
pushed. Keep them in git-ignored, permission-restricted files (`.claude/private/`) or in Supabase
secrets, and check the diff for them before every commit.

## App users (private)

Who each account in the app is lives in `.claude/private/USERS.md`, readable only by `m.b.a` and
`ClaudeAccount` and ignored by git. Read it when you need to know who a user is. Never copy its
contents into a tracked file, a commit, the app, or anything published. When a new account shows up
in `auth.users`, ask the user who it is and add a row there.
