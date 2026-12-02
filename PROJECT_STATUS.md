# BetKeyper: Project Status

*Plain-English review of the whole codebase, written Dec 2, 2026. For day-to-day handoff notes see `docs/HANDOFF.md`; for the task list see `docs/TODO.md`.*

---

## 1. What the app is

BetKeyper is a free app for keeping track of sports bets placed at any sportsbook or casino. It never takes bets itself. People take a photo of a bet slip (or type one in), and the app:

- reads every leg of the ticket,
- follows each game live,
- grades every leg from the official box score when the game ends,
- keeps a running record of wins, losses and money won or lost.

It also has a **Fantasy** tab that follows an ESPN fantasy football league next to your bets.

Today it runs as a **website that installs on the iPhone home screen** (https://jamesfaucett33.github.io/Bet-tracker-app/). It updates automatically every time new code is published. It is built with tools that can also produce a real App Store app, but that version has not been built yet.

**Size:** about 16,000 lines of app code across 60 files, built over roughly 180 saved changes.

---

## 2. What it does today (by tab)

| Tab | What you see |
|---|---|
| **Dashboard** | Won / Lost / Net for Today, 7 days, 30 days or all time (tap any to see those tickets). What's "on the table" right now (live and upcoming), recent wins, close calls, bad beats. Fun stats (streak, win rate, biggest hit). Breakdowns by sport, bet type, sportsbook and **number of legs**. |
| **Upcoming** | Tickets whose games haven't started, with kickoff times. |
| **Live** | Tickets in progress: every leg with the player's live stats, a dot for each leg (green hit, orange live, red missed), and the game score. |
| **Past** | Finished tickets by day. Search box that understands how people search ("3 leg sgp", "chiefs ml", a player's name, a ticket number), a Won/Lost/Push bar, and a Filters panel (result, date range, sport, book, bet type, number of legs). "Needs your call" list for the few tickets the app couldn't grade. |
| **Fantasy** | Your ESPN fantasy matchup live: scores, projections, win chance, both lineups with each player's game clock and stat line. Every other matchup (tap to open), standings sortable by power ranking / division / overall, the week's leaders and biggest busts, a scrolling ticker (injuries, big games, close matchups, NFL headlines) and confetti when your players score. |
| **Profile** | Account, plans and upload count, invite friends, notification choices, team color themes, bankroll, sportsbook list, backup / import, Vegas-trip totals, delete data. |

**Adding a bet:**
- **Upload photos.** Up to 25 photos at once, read 3 at a time with a jokes screen while you wait. Before you submit, the app:
  - checks the slip's numbers add up,
  - fixes misread player names using ESPN rosters,
  - flags duplicates (with "save anyway"),
  - grades tickets whose games are already over.
- **Type it in by hand.**

**Grading:** follows the sportsbooks' published rules (`docs/GRADING_RULES.md`):
- pushes on whole numbers,
- overtime counts,
- defensive and return touchdowns count,
- a leg is void only if the player didn't play, taken from ESPN's official game-day inactive list,
- each book's rules for same-game parlays with a void leg,
- "First Sunday Six" and each-quarter props.

**Accounts:** an account is required. Bets sync to it, so they're safe if the phone is lost.

**Sharing:** every ticket can be shared as a picture card ("CASHED!", "BAD BEAT", etc.) with an invite link. Invites give 25 free uploads to both people.

**Plans:** Rookie (free), Starter $0.99, Pro $2.99, All-Pro $5.99, MVP $9.99 a month, plus a $0.99 upload pack. During beta everyone gets 50 uploads a month, and checkout is pretend: it ends with "Upgrades aren't available in beta testing mode".

---

## 3. How it's organized

Think of it as four parts:

1. **The app itself** (`App.tsx` and the `src/` folder). Everything you see and tap.
   - `src/screens/` — one file per tab or page (Dashboard, Live, Past, Fantasy, Profile, the add-bet form, plans, welcome).
   - `src/components/` — reusable pieces (ticket cards, leg dots, share button, ticker, buttons).
   - `src/live.tsx` — the "brain" for games: finds each ticket's game on ESPN, reads box scores, grades legs, settles tickets. The biggest and most important file.
   - `src/markets.ts`, `src/odds.ts` — understanding ticket wording ("Josh Allen 250+ passing yards") and payout math.
   - `src/scan.ts`, `src/cloudScan.ts`, `src/readSlip.ts` — sending photos to be read and turning the result into tickets.
   - `src/store.tsx`, `src/sync.tsx` — saving bets on the phone and syncing them to the account.
   - `src/fantasy.ts` — reading the ESPN fantasy league.
   - `src/plans.ts` — plan prices and upload limits.

2. **The server pieces** (`supabase/`). The online account system (Supabase):
   - accounts and bet storage,
   - upload counting,
   - invite codes,
   - notification choices,
   - three small server programs:
     - `scan-slip` reads slip photos with Claude, using James's Anthropic key so users never need their own,
     - `espn-fantasy` reads private fantasy leagues,
     - the share-card page.

   These are set up by running SQL files and pasting code into the Supabase website, which needs James's login.

3. **Outside services it depends on:**
   - **ESPN:** scores, box scores, rosters, inactive lists, news, fantasy leagues. These are ESPN's free public feeds, not an official partnership.
   - **Anthropic (Claude):** reading slip photos.
   - **Supabase:** accounts and the database.
   - **GitHub Pages:** hosting the website.

4. **Docs** (`docs/`). Handoff notes, the to-do list, grading rules, pricing, marketing plan, App Store submission guide, domain setup guide.

---

## 4. Finished vs. half-built vs. not started

### Finished and live
- Bet tracking, live game tracking, automatic grading (NFL best tested; NBA, MLB, NHL and college supported by the same engine)
- Photo upload with all the accuracy checks above; manual entry
- Dashboard, Past search and filters, stats by legs, trips
- Accounts with bet sync, share cards, invites, team color themes
- Plans screen and upload counting (pretend checkout during beta)
- Fantasy tab for **public** ESPN leagues (fully working)

### Built, but switched off until the Supabase step is done
These are written and saved, but need the "Waiting on the computer" steps in `docs/TODO.md` (James's Supabase login, about 10 minutes):

| Feature | What's missing |
|---|---|
| Cheaper slip reader (cheap model first, best model only when needed) | Redeploy `scan-slip` + run `setup-plans.sql` |
| Casino name on retail tickets ("Spokane Tribe Casino") | Same redeploy |
| Scanner writing official player spellings | Same redeploy |
| **Private** ESPN fantasy leagues (James's league) | Deploy `espn-fantasy` |
| Fantasy league follows you to every device | Run `setup-fantasy.sql` |

### Half-built
- **Phone push notifications.** The app asks for permission and saves each phone's address, but the server program that actually *sends* "CASHED!" alerts doesn't exist yet (plan in `docs/NOTIFICATIONS.md`). Today, alerts only pop up while the app is open.
- **betkeyper.com.** Instructions written (`docs/DOMAIN_SETUP_GODADDY.md`) and the code is ready to move, but the domain isn't connected yet. The app still lives at the GitHub address.
- **Email.** Sign-up works, but confirmation emails, BetKeyper-branded emails and **Forgot password** aren't set up.
- **Payments.** Prices, limits and the upgrade screens exist; real charging (Apple in-app purchase) does not.
- **"Needs your call."** Works, but too many tickets still land there. A list of improvements is in `docs/TODO.md` (biggest one: read each leg's printed game date off the slip).

### Not started
- **App Store version** (see section 5)
- **Sign in with ESPN** in the app (so private leagues connect without codes)
- Sign in with Google / Apple
- Yahoo / Sleeper fantasy leagues
- Marketing launch (plan exists in `docs/marketing/`)

---

## 5. The biggest things standing between this and the App Store

In rough order of how much they block a release:

1. **It has never been built or run as a real iPhone app.** Everything so far has been built and tested as a website. The tools support an App Store build (`eas.json` is there), but nobody has done one. Expect a round of fixes the first time it runs as a native app.

2. **Several settings are saved in a way that only works on the website.** Your bets and account are fine (they use phone-safe storage). But these use browser-only storage, so in the App Store app they'd **reset every time the app opens**:
   - the fantasy league,
   - team color theme,
   - notification choices,
   - invite code,
   - the beta banner,
   - the dashboard's period choice.

   This is a contained fix: switch them to the same storage the bets use.

3. **Apple requirements that are missing:**
   - **Delete account inside the app.** Required because people create accounts in the app. Today "Delete data" only clears bets.
   - **Camera and photo-library permission messages.** Apple rejects apps that ask for the camera or photos without a written reason. `app.json` has none.
   - **Privacy policy and support pages** (web pages Apple links to), plus the privacy "nutrition label" in App Store Connect.
   - **Real in-app purchases.** Apple requires its own payment system for upload plans and packs. That means connecting RevenueCat (or StoreKit), creating the products in App Store Connect, and replacing the pretend checkout. It also means setting the beta's free 50 uploads back to normal (`BETA_SCANS` in `src/plans.ts`).
   - **Age rating and gambling review.** The app tracks bets but doesn't take them, which Apple generally allows. It will still get a 17+ rating, and the listing should be clear that it's a tracker. It should not promote sportsbooks.

4. **The Supabase steps above.** Without them, the cheaper reader isn't on: every upload uses the most expensive model, which hurts the "profitable on every plan" goal. Private fantasy leagues also don't work.

5. **Forgot password and confirmation emails.** People who forget their password currently have no way back in. Reviewers often test this.

6. **Reliance on ESPN's free feeds.** Scores, grading, rosters and fantasy all use ESPN data that isn't officially offered to other apps. It works well today, but ESPN could change or block it without notice. It's not an App Store blocker, but it's the biggest long-term risk. A paid sports-data provider is the usual answer once there's revenue.

7. **iPad.** `app.json` says the app supports iPad, which means Apple will also want iPad screenshots and will test it on an iPad. It's simpler to turn iPad off for version 1.

The step-by-step Mac guide for the actual submission is in `docs/APP_STORE_SUBMISSION.md`.

---

## 6. Smaller cleanups found during the review

- **Leftover code.** The old on-phone text reader (`src/ocr.ts`, `src/slipParser.ts`) and `src/roster.ts` aren't used anymore. The reader's language files (`public/ocr`, about 11 MB) still get published with every update. Removing them makes the app smaller.
- **Old "own API key" path.** The add-bet form can still use an Anthropic key saved on a device (`settings.anthropicApiKey`). The Profile option is gone, but the code path remains, along with the Anthropic library in the app's packages. It should be removed so every upload goes through the server and counts toward the plan.
- **No saved automated tests.** The grading checks used during development live only in temporary session files, not in the project:
  - 39 real-game tickets,
  - 75 ticket wordings,
  - an audit of 40 real Caesars slips.

  They should be added to the project so every future change is checked the same way.
- **Two names in the settings.** The app's internal name is still "bet-tracker" (`com.jamesfaucett.bettracker`). It's invisible to users and fine to keep, but it's permanent once the app is published, so decide before the first App Store build.

---

## 7. Suggested order from here

1. **Supabase steps** (10 minutes, on the computer). Turns on the cheaper reader and private fantasy leagues.
2. **Fix the web-only storage** and **remove the leftovers** (code work, no logins needed).
3. **Save the grading tests into the project.**
4. **Email:** Forgot password, confirmation, branded emails. Needs the domain and email setup.
5. **App Store must-haves:** delete account, permission messages, privacy and support pages, turn off iPad.
6. **First native build → TestFlight** on James's iPhone. Fix whatever shows up.
7. **Real payments** (RevenueCat + App Store products); end the beta's 50 free uploads.
8. **Submit.**

Sign in with ESPN, push notifications and betkeyper.com can be done in parallel or right after launch.
