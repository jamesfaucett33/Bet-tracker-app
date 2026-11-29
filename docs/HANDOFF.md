# BetKeyper: handoff for a new AI

Read this first. It's the complete picture of the project as of **Nov 29, 2026**, written so any Claude (or other AI) can pick up the work. The owner is **James Faucett** (not a developer: explain in plain words, no code talk).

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

## 5. The urgent item right now
The server reader `scan-slip` **is deployed** (the first version, which reads every slip with Opus at about 3.7¢ each).
The **cheaper reader chain** (Haiku first, then Sonnet, and if both fail it asks for a retake that goes to Opus, with the upload refunded) is written and pushed, but **not deployed on Supabase yet**. James declined to give this session a Supabase token, so deploy it from his computer by following `docs/DEPLOY_SCAN_CHAIN.md`:
1. Re-run `supabase/setup-plans.sql`.
2. Redeploy `scan-slip`.
3. Rescan the 4 test tickets and check `scan_costs` to see which model read each one.

After that, stop using any key saved on a device (`docs/TODO.md`).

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
