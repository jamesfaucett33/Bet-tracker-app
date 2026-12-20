# BetKeyper: handoff for a new AI

Read this first. It's the complete picture of the project as of **Nov 29, 2026 (evening)**, written so any Claude (or other AI) can pick up the work. The owner is **James Faucett** (not a developer: explain in plain words, no code talk).

---

## 1. What BetKeyper is
A free app that tracks sports bets people placed at any sportsbook (it never takes bets).
- **Slogan (always exactly):** Every ticket. Every book. One place.
- People snap or screenshot a bet slip (or type it in); the app fills in every leg, tracks the games live from ESPN, grades each leg from the box score, and keeps their won / lost / net record.
- **Live:** https://jamesfaucett33.github.io/Bet-tracker-app/ (moving to **betkeyper.com** on Cloudflare Pages; see section 6).
- Repo: `jamesfaucett33/Bet-tracker-app` (GitHub). Deploys from `main` automatically (GitHub Actions → GitHub Pages).

## 2. How it's built
- **Expo (React Native) SDK 58**, exported to the web (`npm run build:web` → `dist/`); runs as a home-screen web app on iPhone. An App Store build comes later (`docs/APP_STORE_SUBMISSION.md`).
- **Supabase** (project `zielynjbewfhoerigbzm`): accounts, bet sync, plans, upload counting, referrals, notification choices, shared-card storage. SQL setup files in `supabase/` (safe to re-run). Edge Function `scan-slip` (generated from `scripts/build-scan-function.ts` + `src/scanSpec.ts` + `src/plans.ts`) reads slips with Claude on James's Anthropic key.
- **ESPN public feeds** for scores, box scores, play-by-play, rosters (`src/live.tsx`).
- `app.config.js`: `EXPO_ROOT=1` builds for a site root (Cloudflare); otherwise `/Bet-tracker-app` (GitHub Pages).
- `functions/c/[[path]].js`: Cloudflare Pages Function for shared-card link previews.

### Key files
| Area | Files |
|---|---|
| App shell, tabs, header, Add bet button, pop-ups | `App.tsx` |
| Grading, live games, phases | `src/live.tsx`, `src/markets.ts`, `src/odds.ts` |
| Store / sync / accounts | `src/store.tsx`, `src/sync.tsx`, `src/components/AccountCard.tsx`, `src/screens/WelcomeScreen.tsx` |
| Scanning | `src/readSlip.ts`, `src/cloudScan.ts`, `src/scan.ts`, `src/scanSpec.ts`, `supabase/functions/scan-slip/` |
| Plans, uploads, pricing | `src/plans.ts`, `src/scanStatus.tsx`, `src/screens/PlansScreen.tsx`, `src/components/ScanBadge.tsx`, `docs/PRICING.md` |
| Screens | `src/screens/*` (Dashboard, Upcoming, Live, Past = BetsScreen, Profile = SettingsScreen, TicketScreen, BetFormScreen) |
| Sharing, referrals | `src/shareCard.ts`, `src/components/ShareCardButton.tsx`, `src/referral.ts`, `src/components/InviteView.tsx` |
| Pop-ups / notifications | `src/alerts.tsx`, `src/notify.ts`, `src/components/NotificationsView.tsx`, `docs/NOTIFICATIONS.md` |
| Extras | `src/trips.ts`, `src/teamThemes.ts`, `src/lossKind.ts` |
| Brand | `brand/` (logos, link-preview ad `share-banner.html` → `public/og-image.png`), `docs/MARKETING.md` |

## 3. Rules James set (don't break these)
**Money and grading**
- **To-win is fixed from the ticket** once saved; never recalculated from odds. A pushed / voided leg recalculates the payout.
- Nothing counts until the game (or quarter) is **final**.
- A ticket is **lost** as soon as any leg misses; it moves to Past, and the other legs keep being graded for the record.
- A player who doesn't play: the leg is **void**, as the books grade it. "Didn't play" comes from ESPN's official game-day roster (sports.core.api.espn.com …/competitors/{team}/roster, `didNotPlay` = the teams' inactives): inactive, or not on the game-day roster at all (injured reserve) → void (single = push, parlay paid at the other legs' odds). Active with zero stats → he played, counts as 0. Hurt during the game → he was active, graded normally. No game-day list from ESPN, or a name not found → "needs your call", never a guess.
- A ticket can **never be saved twice** (duplicate check).
- No win-probability percentages (removed: "not accurate enough").
- **Each-quarter props** are split into Q1–Q4; a quarter goes green only after it ends.
- **Futures** stay open until their "decided by" date; never graded from one game.
- Losses are labeled **BAD BEAT 😩** (every leg hit but one), **BAD BET 🤡** (nothing hit), **BUSTED 💀** (anything else).

**Look and words**
- Dots: green = hit, orange = pending / live, clear ring = not started, red = missed, purple = push.
- Say **"bet uploads"** (never "AI scans" or "slip scans"); manual entry is free and unlimited.
- No mention of API keys or "your own AI key" anywhere; everyone scans on James's key.
- Colors: navy #061733, lime #7BEA2B, sky #3CC4FF; "Bet" white + "Keyper" lime; shield-with-keyhole logo.
- Tabs: Dashboard · Upcoming · Live · Past · **Profile** (not "Settings").
- Green **"＋ Add bet"** button on every tab → Scan photo(s) / Enter bet manually.
- An **account is required** (welcome screen with Create account / Sign in tabs).

**Plans (pretend checkout in beta; nothing is charged)**
- Rookie free · Starter $0.99 / 25 · Pro $2.99 / 75 · All-Pro $5.99 / 200 · MVP $9.99 / 400 bet uploads a month; yearly 15 / 20 / 25 / 30% off ($9.99 / $27.99 / $52.99 / $82.99); upload pack $0.99 / 30.
- **Every paid plan must be profitable even if every upload is used** (needs Claude reads under ~1.5¢ each; `docs/PRICING.md`).
- **Beta:** everyone gets 50 uploads a month (`BETA_SCANS` in `src/plans.ts`; set to 0 at launch).
- Referrals: **Give 25, get 25** (granted by a database trigger after the friend confirms email).

## 4. What's live now
Everything in `docs/SESSION_NOTES.md` "Live now", plus (latest): account required with Create account / Sign in tabs and Show password; "＋ Add bet" pill; Bet details opens the ticket view with an Edit bet button; same-game live slips listed on the Live page; the on-phone reader is **off** (every upload goes to Claude so wrong tickets are never saved); header corner always shows uploads left + Upgrade.

## 5. Status as of Nov 29, 2026 (latest session) — READ THIS FIRST

**Server side is done (verified Dec 2):** every Supabase table exists (incl. `fantasy_connections`, `scan_retakes`) and both Edge Functions (`scan-slip`, `espn-fantasy`) are deployed. Still to confirm: the redeployed `scan-slip` is the new cheaper chain (upload a few slips, check `scan_costs.model`). Current overall status and the ordered to-do list: **`PROJECT_STATUS.md`** at the repo root.

**Dec 7: 8-man NFL pool page.** `public/pool.html` → https://jamesfaucett33.github.io/Bet-tracker-app/pool.html. A stand-alone page (not part of the app) for James's season-long team pool (Google Sheet "Season Long 8-man NFL Team Game"): pulls every 2026 regular-season and playoff score from ESPN in the browser and works out Game 1 (total wins), Game 2 (wins × draft group rank) and Game 3 (playoff wins × rank, a #1 seed's first-round bye counts as a win, from ESPN standings `playoffSeed`; plus Super Bowl winner). James's rules (Dec 7): a tied NFL game counts as half a win and half the rank points (as on his sheet); owners tied for a paid spot split the money. Never use the Google Sheet for game results, only ESPN. Playoff rounds and the Super Bowl are found from ESPN's game labels ("Super Bowl LXI"), not week numbers: ESPN's Super Bowl is postseason week 4 in 2026 but was week 5 in 2025; the Pro Bowl is skipped. Audited Dec 7 (draft = sheet; all 272 games; W-L-T = ESPN standings; page totals = independent recount; prize splits; 2025 playoffs). Tap an owner on any leaderboard (or "Show everyone's teams") to see their 4 teams under the row. The draft (owner, team, rank) is hard-coded at the top of the script; change it there for next season (`?season=` overrides the year). Checked against the sheet through Week 13: all match except the sheet gives the Dolphins a Week 9 win (they lost 19–9 to DET) and was missing the Steelers' Week 13 win.

**Dec 20: Search every bet.** A "🔍 Search bets" bar under the header on every tab opens `src/screens/SearchScreen.tsx`: searches all tickets (open + finished) with `matchesSearch` (`src/search.ts`), results split Open / Finished with the finished record and net, quick-pick chips of the players/teams on the most tickets. Tapping Bet details opens the ticket; closing it returns to the search with the words kept. `src/search.ts` now also searches the app-read player/team names and ignores accents, apostrophes and periods ("jamarr" finds Ja'Marr, "st brown" finds St. Brown); Past tab search gets this too.

**Dec 6: Game Day HQ bet feed.** New Edge Function `supabase/functions/gameday-bets` serves James's tickets to the TV dashboard (game-day-hq) in its `BETKEEPER-INTEGRATION.md` format (this NFL week by default, `?all=1` for every ticket). Tested offline; **not deployed yet**: James does the steps in `docs/GAMEDAY_HQ_HANDOFF.md` (deploy with JWT check off, 2 secrets, `config.json` on the TV PC). Nothing changed in the game-day-hq repo. Claude couldn't read the account's 22 bets directly (owner-only data); `?all=1` will confirm the count.

**Shipped in this session (all live on GitHub Pages):**
- Grading accuracy: each-quarter props; game names in picks stripped; player not found never graded a miss; players matched to the right game (searches that day's games when a leg was pinned to the wrong game); first-initial required for last-name matches (Josh Allen ≠ Cyrus Allen); misread names tolerated (Mumfield → Mumpfield).
- Didn't-play = VOID from ESPN's official game-day inactives (sports.core.api.espn.com roster `didNotPlay`); active with 0 stats = 0; hurt mid-game graded normally.
- Book rules (docs/GRADING_RULES.md, researched): defensive/return TDs count for anytime TD; per-book SGP void handling (BetMGM / ESPN BET void whole SGP; DraftKings drops a DNP leg, voids SGP on other voids; others drop the leg).
- Caesars wording "Player to Score a Touchdown / 2+"; "First Sunday Six" graded (player with the fastest TD of that Sunday, most time left on the clock).
- Uploads: grade-before-save for finished games; Submit N bets summary; Cancel upload; 25-photo cap; 3 photos read at a time; joke screen while reading; ESPN-roster spelling fix at upload; slip-math check (payout vs odds, parlay legs vs total) flags misreads; duplicates allowed on purpose ("Save it anyway"); duplicate check tolerates 1–2 misread ticket digits.
- Dates: results file under their game day (kickoff saved on legs), whoever settles them; Riding/Could win = Live + Upcoming only; game bets with no game found ask after 3 days, season-long bets after 16.
- Past tab: search (anything on a ticket, shorthand like "3 leg sgp", "chiefs ml", ticket #); Filters panel (Result, When, Sport, Book, Type incl. SGP / voided legs, Legs); Won/Lost/Push bar.
- Dashboard: Breakdown → Legs (stats by number of legs); tap any breakdown row for its tickets.
- Edit bet: Void result (stake back, shows VOID).
- **Fantasy tab (new, ESPN):** `src/fantasy.ts` + `src/screens/FantasyScreen.tsx`, ported from Game Day HQ (`jamesfaucett33/game-day-hq`, a separate repo — another session was editing it; don't change it without asking). Public leagues read straight from ESPN (CORS allowed); private leagues go through the `espn-fantasy` relay (not deployed yet). Shows my matchup (live, proj, ESPN win %), lineups by slot + bench, other matchups, standings, 🎟️ on players in open bets. Connect page explains how to find the league ID. Plan for App Store build: "Sign in with ESPN" web view (no codes, list the user's leagues) — in TODO.

- **Fantasy tab additions (Nov 30):** player game status (time left / kickoff / Final / BYE) + in play / yet to play counts, live stat lines from ESPN box scores, every matchup opens/closes, "You: team · Switch team", ticker, Leaders / Losers / Busts, standings by Power / Division / Overall, celebrations (TD jumps, 20-pt days, lead changes). League + ESPN sign-in sync to the account once `supabase/setup-fantasy.sql` is run. James's team: **Cosmic Wolf**. Ideas still to port from Game Day HQ: play-by-play alerts with points, 100-yard milestones, in-game injury news from the play-by-play, a notifications feed.

**Next up (docs/TODO.md):** "Tomorrow: more checks before Needs your call" (read each leg's printed Event Time from the slip — biggest win; better game/player finding; grade halves/quarters/first TD etc.; Haiku second opinion; reason shown on every needs-your-call ticket). Then App Store items, payments, Sign in with ESPN.

**Testing kit (rebuild each session):** `npx tsc --noEmit`, `npm run build:web`; serve `dist/` at `127.0.0.1:8766/Bet-tracker-app/`; Playwright iPhone 14 with a faked Supabase session in localStorage and ESPN routed through curl. Regression: 39-ticket grading suite (real Packers–Rams game), 75 ticket wordings, and a hand-audited set of James's 40 real Caesars slips (all must grade the same: 8 wins incl. Smack/Corum/Mumpfield +$115, McCaffrey/Walker-void +$18.30).

## 6. Setup still to do (needs James's logins)
All in **`docs/COMPUTER_TASKS.md`**, in order (give it to a Claude with browser access on James's computer):
1. Buy betkeyper.com + .app (GoDaddy), host on Cloudflare Pages (`docs/DOMAIN_SETUP_GODADDY.md`).
2. Run the 5 Supabase SQL files.
3. Supabase login URLs for betkeyper.com.
4. Resend email + Confirm email ON + branded templates (`supabase/email-templates/`).
5. Anthropic key + deploy `scan-slip`.
6. James's account → `staff`.

After that, code side: point invite links / og:image at betkeyper.com, add Forgot password, test a cheaper scan model (target ≤1¢ an upload), verify the tappable card preview in iMessage.

## 7. Later (see `docs/TODO.md`)
App Store (Delete account, permission text, privacy / support pages, dad submits on the Mac) · RevenueCat payments + Pro locks · phone push sender (`docs/NOTIFICATIONS.md`) · Sign in with Google / Apple · sync trips / team / settings to the account · marketing launch (`docs/marketing/PLAN.md`, agent `.claude/agents/marketing-manager.md`).

## 8. Known small issues
- A failed Claude read still uses an upload (reserved before reading).
- Share-card previews upload before Share is tapped; card links include the account ID.
- Editing a parlay leg's odds doesn't recalc a saved to-win.
- Store app: pop-ups can sit behind open screens; toast position ignores the notch.

## 9. How to work with James
- He tests on his iPhone and sends screenshots; read them carefully, fix exactly what he points at, and show proof (a screenshot from the built app).
- Explain results in plain words: what changed, what he'll see, what he needs to do. No code, file paths only when he must find something.
- **Deploy every finished change:** commit on branch `claude/mobile-bet-tracker-app-11th1l`, push it, and push to `main` (that's the live site). Commit messages end with the session attribution lines the environment provides.
- Ask before anything that costs money or publishes outside the app; never put secrets in the repo, chat or email.
- Keep his personal and financial life out of this project (that's his separate personal assistant).

## 10. Testing
- `npx tsc --noEmit` (and `--noUnusedLocals` to catch leftovers), `npm run build:web`.
- Serve `dist/` under `/Bet-tracker-app/` and drive it with Playwright (iPhone 14 viewport). Fake a signed-in account by putting a Supabase session in localStorage (`sb-zielynjbewfhoerigbzm-auth-token`) and routing `*.supabase.co`; route ESPN through `curl` for real game data.
- Regression suites used so far: live grading against real ESPN games (39/39) and ticket-wording parsing (75/75); keep them passing when touching grading or parsing.
