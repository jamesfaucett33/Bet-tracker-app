# BetKeyper: to-do list

Things to add once the core app is fine-tuned.

## Tomorrow: more checks before a ticket lands in "Needs your call"
Goal: "Needs your call" is the last resort, only after every automatic check has failed, and it always says exactly why.

**Finding the right game**
- [ ] Read each leg's **Event Time** from the slip (Caesars prints "Event Time: Nov 15 2026 | 10:00am" on every leg). Add `event_date` per leg to the scan spec and match games by that date first, instead of the placed date.
- [ ] Search by **either team** when only one is known, and by the player's team (from the ESPN roster) when the leg names only a player.
- [ ] Wider window for bets placed weeks early; handle neutral-site / international games and college team names (e.g. "Washington Huskies" vs "Washington").
- [ ] Never pin a leg to the ticket's game on a multi-game parlay (fixed by moving the leg after the fact; stop the wrong pin at the source).

**Finding the player**
- [ ] Name variants: Jr. / Sr. / II / III, hyphens and apostrophes (St. Brown, Smith-Njigba, Ja'Marr), accents, nicknames (e.g. "Hollywood" Brown), initials ("C. Lamb").
- [ ] If not in the box score: check the team's game-day roster and ESPN athlete search before saying "Player not found".
- [ ] Confirm the player's team matches one of the two teams in the game (catches wrong-game matches early).

**Grading more bet types instead of asking**
- [ ] 1st half / 2nd half / quarter spreads, totals and moneylines (ESPN line scores have every quarter).
- [ ] First / last TD scorer (scoring plays), longest reception / rush, double-double, race to X points, team totals by half.
- [ ] Same-game parlay with a void leg and no per-leg odds: estimate the reduced payout and mark it "estimated" instead of asking.
- [ ] Teasers with a pushed leg (per-book rule from GRADING_RULES.md).

**Second opinion before asking**
- [ ] Send the leg text + that game's box score to a cheap Claude model (Haiku) to grade any leg the rules couldn't; use its answer only when it's confident and it agrees with the stats, else ask.

**Visibility**
- [ ] Every "Needs your call" ticket shows the one reason (game not found / player not found / bet type not supported / void needs payout), and the app logs counts by reason so we can fix the biggest bucket first.
- [ ] A debug view (staff only) listing each needs-your-call ticket with what the app tried.
- [ ] Re-run the 40-slip audit (scratchpad `audit.ts` + slips) after every grading change; add the Allen/Cyrus Allen and wrong-game cases to the regression suite.

## Waiting on the computer (James's logins)
**Done Dec 2:** all Supabase SQL files run and `scan-slip` + `espn-fantasy` deployed (verified). Remaining below: domain / email.
- [ ] **Redeploy `scan-slip`** (paste the latest `supabase/functions/scan-slip/index.ts`, Deploy) so the reader picks up each leg's printed game date ("Event Time"); until then tickets are matched from the placed date only.
- [ ] **Game Day HQ bet feed:** deploy `gameday-bets` (JWT check off), add secrets `GAMEDAY_KEY` + `GAMEDAY_USER_ID`, put `betsUrl` / `betsAuth` in Game Day HQ's `config.json`. Step by step: `docs/GAMEDAY_HQ_HANDOFF.md`. Check it shows "All tickets (22)", then drop `?all=1`.
- [ ] **Redeploy `espn-fantasy`** (paste the latest `supabase/functions/espn-fantasy/index.ts`, Deploy) so private leagues can browse past and upcoming weeks in the Fantasy tab. Until then a private league shows this week only.
Hand `docs/DEPLOY_SCAN_CHAIN.md` (and `docs/COMPUTER_TASKS.md`) to Claude on the computer, or connect it to a session (Claude desktop app → Settings → Claude Code → Remote Control, pick the BetKeyper folder):
- [ ] Re-run `supabase/setup-plans.sql` and redeploy `scan-slip`: turns on the cheaper reader (Haiku → Sonnet → retake → Opus) and logging retail tickets under the casino (e.g. Spokane Tribe Casino). Then rescan 4 tickets and check `scan_costs`.
- [ ] Domain / Cloudflare, Resend email, Supabase login URLs (COMPUTER_TASKS.md).
- [ ] Run `supabase/setup-fantasy.sql` (saves each person's fantasy league + ESPN sign-in to their account, owner-only, so connecting on one device connects all).
- [ ] Deploy the `espn-fantasy` Edge Function (Supabase → Edge Functions → Deploy a new function → Via Editor, name `espn-fantasy`, paste `supabase/functions/espn-fantasy/index.ts`; no secrets). Needed only for **private** ESPN leagues in the Fantasy tab; public leagues already work.

## Domain & email (start with these)
- [ ] **Buy betkeyper.com + betkeyper.app** on GoDaddy and host on Cloudflare Pages (see `DOMAIN_SETUP_GODADDY.md`).
- [ ] **Move the app to betkeyper.com** (Cloudflare Pages, built with EXPO_ROOT=1 so it serves from the root), update the Supabase Site URL and redirect URLs, forward the old github.io link. Remind testers to sign in first (bets saved only in the browser don't carry over).
- [ ] **Email verification**: Supabase → Confirm email ON. Send through Resend (free) from `noreply@betkeyper.com`; Resend's DNS records go in GoDaddy. The app already shows "check your email" after sign-up.
- [ ] **BetKeyper-branded email templates** (confirm email, reset password).
- [ ] **Forgot password** link on the sign-in screen (needs the email setup above).
- [ ] Add the Resend + Supabase steps to the GoDaddy instructions so Claude on the computer can do them.
- [ ] **Sign in with Google + Sign in with Apple** through Supabase (free). Apple requires its own sign-in if Google is offered; it comes with the $99/yr Apple Developer account. Google needs a free Google Cloud OAuth client.

## App Store
- [ ] **Fantasy: "Sign in with ESPN" (main way to connect).** In the installed app, open ESPN's login in a web view, read the espn_s2 + SWID cookies it sets, and call ESPN directly from the app (no relay, no codes). Use the SWID to list the user's leagues so they just tap theirs (no league ID). Later: same idea for Yahoo (official sign-in) and Sleeper (open, username only). Keep paste-the-codes as a hidden fallback. Note: ESPN's fantasy feed is unofficial and can change.
- [ ] In-app **Delete account** (Supabase Edge Function). Apple requires it.
- [ ] Camera / photo permission messages in `app.json`.
- [ ] **Privacy policy** and **support** pages (could live on betkeyper.com).
- [ ] Hand `APP_STORE_SUBMISSION.md` to Dad's Claude on the Mac.

## Plans & payments
- [ ] Once the server scanner (scan-slip) is live: stop using any Anthropic key saved on a device (src/readSlip.ts / BetFormScreen use `settings.anthropicApiKey`), so every scan counts as an upload. The Profile option is already gone.
- [ ] Run `supabase/setup-cards.sql` (storage for shared card links). Card links switch on automatically on betkeyper.com.
- [ ] Run `supabase/setup-referrals.sql` (invite codes + Give 25 / Get 25 rewards). Needs Confirm email ON to stop fake-account farming.
- [ ] Point invite links at betkeyper.com once the domain is live (src/referral.ts appUrl).
- [ ] **At launch:** set `BETA_SCANS` to 0 in `src/plans.ts` (beta gives every account 50 bet uploads a month), re-run the scan-function build script and redeploy.
- [ ] Run `supabase/setup-plans.sql` and redeploy the `scan-slip` function (plan limits). Set your own account to `staff`.
- [ ] Test a smaller, cheaper scan model on real tickets (target about 1¢ a scan).
- [ ] Hook up payments: RevenueCat + Apple in-app purchase (+ Google Play, Stripe for web). Upgrade buttons currently run a pretend checkout ending in "not available in beta testing mode"; testers' picks are saved in `upgrade_interest`.
- [x] Built the Pro perks: NBA/MLB/NHL team colors, share cards, trip view.
- [ ] Turn on Pro-only gating at launch (all-league team colors already lock when the beta ends).
- [ ] Sync trips and team choice to the account (they're saved on the device for now).

## Notifications
- [ ] Run `supabase/setup-notifications.sql`.
- [ ] Build the push sender (Edge Function on a 2-minute schedule) and add the APNs key at launch — plan in `docs/NOTIFICATIONS.md`.

## Features
- [x] **Stats by number of legs**: Dashboard → Breakdown → Legs (record, win rate, ROI, profit; tap a row for its tickets, wins first) + Legs filter on Past.
- [ ] **Free AI scanning** for signed-in users: Anthropic API key, saved as a Supabase secret, deploy the scan function.
- [ ] Save the chosen team to the account, so it follows you to other devices.

## Marketing (owner: the marketing-manager agent, plan in docs/marketing/PLAN.md)
- [ ] **Facebook / Instagram and TikTok ads**: creative pack + copy sets before launch; small test campaigns at launch.
- [ ] **Launch ads** on Reddit, Facebook / Instagram, TikTok and Apple Search Ads (and more once those work).
- [ ] Check each platform's gambling-related ad rules and approvals before spending.
- [ ] **BetKeyper landing page** on betkeyper.com.

## Cleanup
- [ ] Remove old test accounts from Supabase.
