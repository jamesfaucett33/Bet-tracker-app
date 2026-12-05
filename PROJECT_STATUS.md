# BetKeyper: Project Status

*Plain-English review of the whole codebase, rewritten Dec 2, 2026. Day-to-day handoff notes: `docs/HANDOFF.md`. Running task list: `docs/TODO.md`.*

---

## 1. Where things stand, in one paragraph

BetKeyper is a working, live bet tracker with a fantasy football tab. People sign up, upload photos of bet slips from any sportsbook or casino (or type bets in), and the app reads every leg, follows the games live, grades each leg from the official box score using the sportsbooks' own rules, and keeps their won / lost / net record. The server side is now fully set up: every database update has been run and every server program is deployed. What's left before the App Store is mostly **App Store requirements and turning the website into a real iPhone app**, not new features.

It runs today as a **website people add to their iPhone home screen**: https://jamesfaucett33.github.io/Bet-tracker-app/. Every code change goes live there automatically within about a minute.

**Size:** about 16,000 lines of app code in 60 files, built over roughly 180 saved changes.

---

## 2. Health check (Dec 2)

| Check | Result |
|---|---|
| Code on GitHub vs. what's live | Identical; latest version went live successfully |
| Code check (type errors) | None |
| Build | Builds cleanly |
| Ticket-wording test (75 real wordings) | 75 / 75 |
| Real-game grading test (39 tickets, Packers–Rams) | 39 / 39 |
| Audit of James's 40 real Caesars slips | Matches the hand-graded results (8 winners, 29 losses, 3 "First Sunday Six") |
| Tour of every tab with real slips loaded | Every tab loads, no errors |
| Server programs (`scan-slip`, `espn-fantasy`) | Both deployed and answering |
| Database tables (bets, plans, uploads, costs, retakes, invites, notifications, fantasy) | All exist and are locked to their owners |

---

## 3. What the app does today

### Tabs
| Tab | What you see |
|---|---|
| **Dashboard** | Won / Lost / Net for Today, 7 days, 30 days or all time (tap to see those tickets). Money riding right now and what it could win. Recent wins, close calls, bad beats. Streak, win rate, biggest hit, longest odds cashed. Breakdowns by sport, bet type, sportsbook and **number of legs** (tap a row for its tickets). |
| **Upcoming** | Tickets whose games haven't started, with kickoff times. |
| **Live** | Tickets in progress: every leg with the player's live stats, colored dots per leg, game scores. |
| **Past** | Finished tickets by game day. Search that understands how people search ("3 leg sgp", "chiefs ml", a player, a ticket number); a Won / Lost / Push bar; a Filters panel (result, date range, sport, book, bet type, legs). A "Needs your call" list for tickets the app couldn't grade itself. |
| **Fantasy** | Your ESPN fantasy matchup live (scores, projections, win chance, both lineups with each player's game clock and stat line), **◀ ▶ week arrows** to see past weeks (final scores and lineups) and upcoming matchups, every other matchup (tap to open), standings by Power / Division / Overall, Leaders and Biggest Busts, a scrolling ticker (injuries, big games, close matchups, NFL headlines), and confetti when your players score. |
| **Profile** | Account, plan and uploads left, invite friends, notification choices, team color themes, bankroll and units, sportsbook list, backup / import, Vegas-trip totals, delete data. |

### Adding bets
- **Photo upload:** up to 10 photos at once, read 3 at a time, with a jokes screen while it reads. Reading uses the cheapest Claude model first and only steps up to stronger models when needed; if all fail, it asks for a retake and doesn't charge the upload.
- **Before you submit, every ticket is checked:**
  - the slip's numbers have to add up (catches misread digits),
  - player names are matched to ESPN rosters and misspellings fixed,
  - duplicates are flagged, with a "save anyway" option,
  - tickets for games already played are graded on the spot.
- Retail tickets are filed under the **casino** (e.g. Spokane Tribe Casino), with the sportsbook company kept for its rules.
- **Manual entry** for anything.

### Grading
Follows the sportsbooks' published rules (`docs/GRADING_RULES.md`):
- whole-number lines push, overtime counts, defensive and return touchdowns count;
- a leg is void only if the player didn't play, taken from ESPN's official game-day inactive list;
- each book's own rule for same-game parlays with a void leg;
- each-quarter props and Caesars' "First Sunday Six".
- Edit lets you mark a whole ticket Void.
- Results are filed under the day the game was played, no matter when they were graded.

### Accounts, sharing, plans
- An account is required; bets sync to it and are safe if a phone is lost.
- Every ticket can be shared as a picture card ("CASHED!", "BAD BEAT", …) with an invite link. Invites give 25 free uploads to both people.
- Plans: Rookie (free), Starter $0.99, Pro $2.99, All-Pro $5.99, MVP $9.99 a month, plus a $0.99 upload pack. **Beta:** everyone gets 50 uploads a month and checkout is pretend ("Upgrades aren't available in beta testing mode").

---

## 4. How it's organized

1. **The app** (`App.tsx` and `src/`): everything you see and tap.
   - `src/screens/` — one file per tab or page.
   - `src/components/` — reusable pieces (ticket cards, leg dots, share button, fantasy ticker, buttons).
   - `src/live.tsx` — the game "brain": finds each ticket's game on ESPN, reads box scores, grades legs, settles tickets. The biggest and most important file.
   - `src/markets.ts`, `src/odds.ts`, `src/search.ts` — ticket wording, payout math, search.
   - `src/scan.ts`, `src/cloudScan.ts`, `src/readSlip.ts` — photo upload and reading.
   - `src/store.tsx`, `src/sync.tsx` — saving bets on the phone and syncing to the account.
   - `src/fantasy.ts`, `src/screens/FantasyScreen.tsx`, `src/components/FantasyExtras.tsx` — the Fantasy tab.
   - `src/plans.ts` — plan prices and upload limits.
2. **The server** (`supabase/`, all set up): accounts and bet storage, upload counting and costs, invites, notification choices, the fantasy-league connection, and two server programs: `scan-slip` (reads slips with Claude on James's key) and `espn-fantasy` (reads private ESPN leagues).
3. **Outside services:** ESPN (scores, box scores, rosters, inactives, news, fantasy — free public feeds, not an official partnership), Anthropic / Claude (reading slips), Supabase (accounts and data), GitHub Pages (hosting).
4. **Docs** (`docs/`): handoff notes, to-do list, grading rules, pricing, marketing plan, App Store submission guide, domain setup guide.

Related but separate: **Game Day HQ** (`jamesfaucett33/game-day-hq`), James's TV dashboard, which can pull BetKeyper bets.

---

## 5. Finished vs. half-built vs. not started

### Finished and live
- Bet tracking, live tracking and automatic grading (NFL most tested; NBA, MLB, NHL and college use the same engine)
- Photo upload with the cheaper reader chain and all the accuracy checks; manual entry; casino names
- Dashboard, Past search and filters, stats by legs, trips, Void option
- Accounts with bet sync, share cards and invites, team color themes
- Plans screen and upload counting (pretend checkout during beta)
- Fantasy tab for **public and private** ESPN leagues, with the league following you to every device
- **Server side:** all database updates run, both server programs deployed

### Half-built
- **Phone push notifications.** The app asks permission and saves each phone's address, but nothing *sends* alerts yet (plan in `docs/NOTIFICATIONS.md`). Alerts only show while the app is open.
- **Payments.** Prices, limits and upgrade screens exist; real charging does not.
- **Email and passwords.** Sign-up works; there's no Forgot password, and confirmation / branded emails aren't confirmed working.
- **betkeyper.com.** Code is ready to move and the instructions are written, but the app still lives at the GitHub address; the domain hasn't been confirmed as connected.
- **"Needs your call."** Works, but too many old tickets still land there. Biggest improvement: read each leg's printed game date off the slip.
- **Settings that only save on the website** (see section 6, item 2).

### Not started
- The **App Store version** itself (never built or run as an iPhone app)
- Delete account, privacy policy and support pages
- Sign in with ESPN (connect a private league with no codes)
- Sign in with Google / Apple
- Yahoo / Sleeper fantasy leagues
- Marketing launch (plan exists in `docs/marketing/`)

---

## 6. What stands between this and the App Store

1. **It has never been built or run as a real iPhone app.** Everything has been built and tested as a website. The build tools are in place (`eas.json`), but the first native build will need a round of fixes.
2. **Some settings save only on the website.** Bets and accounts are fine. These use web-only storage and would **reset every time the iPhone app opens**: fantasy league (it does come back from the account), team colors, notification choices, invite code, the beta banner, the dashboard's period. A contained fix.
3. **Apple requirements that are missing:**
   - **Delete account** inside the app (required when accounts are created in the app; "Delete data" today only clears bets).
   - **Camera and photo-library permission messages** (`app.json` has none; Apple rejects without them).
   - **Privacy policy and support pages**, plus the privacy label in App Store Connect.
   - **Real in-app purchases** for plans and packs (RevenueCat or StoreKit, products in App Store Connect), and end the beta's 50 free uploads (`BETA_SCANS` in `src/plans.ts`).
   - **Age rating and review notes:** a bet tracker that doesn't take bets is generally allowed; expect 17+, describe it clearly as a tracker, don't promote sportsbooks.
4. **Forgot password.** Reviewers often test it.
5. **iPad.** `app.json` says iPad is supported, so Apple will want iPad screenshots and will test on iPad. Simpler to turn off for version 1.
6. **Long-term risk (not a blocker): ESPN's free feeds.** Grading, rosters and fantasy all depend on data ESPN doesn't officially offer to other apps. It could change without notice; a paid sports-data provider is the usual fix once there's revenue.

The step-by-step Mac guide for submitting is in `docs/APP_STORE_SUBMISSION.md`.

---

## 7. Cleanups found in the review

- **Leftover code:** the old on-phone text reader (`src/ocr.ts`, `src/slipParser.ts`) and `src/roster.ts` aren't used, but the reader's language files (`public/ocr`, about 11 MB) still ship with every update.
- **Old "own API key" path:** the add-bet form can still read slips with an Anthropic key saved on a device (`settings.anthropicApiKey`), and the Anthropic library is still in the app's packages. Remove so every upload goes through the server and counts toward the plan.
- **No saved automated tests:** the grading tests (39 real-game tickets, 75 wordings, the 40-slip audit) live only in temporary session files. Save them into the project so every change is checked the same way.
- **Brief "needs your call" flash:** while the app is grading a big batch of old tickets for the first time, finished tickets can show as "needs your call" until grading catches up. Confirm on a phone and hide tickets that are still being graded.
- **Internal name:** the app's permanent ID is `com.jamesfaucett.bettracker`. Users never see it, but decide before the first App Store build because it can't change afterward.

---

## 8. To-do list, in order

**Now (no logins needed unless noted)**
1. **Confirm the cheaper reader is live:** upload a few slips, then check the `scan_costs` table in Supabase — the model column should mostly say Haiku. *(James, 5 minutes)*
2. **Redeploy `scan-slip` and `espn-fantasy`** in Supabase (paste the latest code for each): the reader then picks up each leg's printed game date, and private leagues can browse other weeks. *(James, 5 minutes)*
3. **Connect James's private fantasy league** (Fantasy → league ID → "My league is private" → `espn_s2` + `SWID` from Game Day HQ's `config.json`). Team: Cosmic Wolf. *(James, 2 minutes)*
4. **Fix the web-only settings** so they save on a phone too.
5. **Remove the leftovers** (old text reader and its 11 MB of files, the own-key path, unused packages).
6. **Save the grading tests into the project.**
7. **Fewer "needs your call" tickets:** read each leg's printed game date, better game and player matching, grade halves / quarters / first TD, hide the brief flash (full list in `docs/TODO.md`).

**Before the App Store**
8. **Email:** Forgot password, confirmation and branded emails. *(Needs the domain and email setup)*
9. **betkeyper.com:** connect the domain and move the app there. *(James's GoDaddy / Cloudflare logins)*
10. **App Store must-haves:** delete account, permission messages, privacy and support pages, iPad off.
11. **First native build → TestFlight** on James's iPhone; fix whatever shows up. Add **Sign in with ESPN** here, since it only works in the real app. *(Mac + Apple Developer account)*
12. **Real payments:** RevenueCat + App Store products; end the beta's free uploads.
13. **Push notifications:** build the sender so "CASHED!" reaches phones when the app is closed.
14. **Submit to the App Store.**

**After launch**
- Sign in with Google / Apple; Yahoo and Sleeper leagues; more Game Day HQ features (play-by-play alerts, 100-yard milestones); paid sports data; marketing launch.
