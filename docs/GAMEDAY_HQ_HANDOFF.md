# BetKeyper → Game Day HQ: handoff package

Goal: the TV dashboard (**Game Day HQ**, repo `jamesfaucett33/game-day-hq`) shows the tickets that are
in BetKeyper automatically. No more sending slip photos to Claude every Saturday.

How it works, in one line: BetKeyper gets a small read-only "bet feed" web address. Game Day HQ on
the TV computer checks that address every 10 seconds and grades the tickets live like it always has.

| Piece | Where | Status |
|---|---|---|
| Bet feed (`gameday-bets`) | `supabase/functions/gameday-bets/index.ts` in this repo | Written and tested; **needs deploying (step 2)** |
| Reading the feed | Game Day HQ `server.ps1` (`betsUrl` / `betsAuth` in `config.json`) | Already built; nothing to change |
| Ticket format the TV wants | `BETKEEPER-INTEGRATION.md` in the game-day-hq repo | The feed follows it exactly |

---

## For James: set it up (about 10 minutes, on the computer)

You need your Supabase login and the TV computer. **Never paste the password from step 1 into a chat,
an email or GitHub**; it only goes in Supabase and in `config.json` on the TV computer.

### 1. Make a password for the feed
On the TV computer, open **PowerShell** and paste:

```
[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
```

It prints a long jumble of letters and numbers. That's the feed password. Keep the window open.

### 2. Put the feed on Supabase
1. supabase.com → the BetKeyper project → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly `gameday-bets`.
3. Delete the sample code and paste the whole file
   https://github.com/jamesfaucett33/Bet-tracker-app/blob/main/supabase/functions/gameday-bets/index.ts
   (click **Raw**, select all, copy).
4. **Turn OFF "Verify JWT"** (it may be called "Enforce JWT verification"). The TV sends its own
   password, not a BetKeyper sign-in.
5. Click **Deploy**.

### 3. Tell the feed whose bets to show
1. **Authentication** → **Users** → click your account → copy the **User UID**.
2. **Edge Functions** → **Secrets** → add two:
   - `GAMEDAY_USER_ID` = the User UID you just copied
   - `GAMEDAY_KEY` = the password from step 1

### 4. Point the TV at the feed
On the TV computer, open Game Day HQ's `config.json` in Notepad and fill in these two lines (keep the
quotes; `Bearer`, then a space, then the password):

```json
"betsUrl": "https://zielynjbewfhoerigbzm.supabase.co/functions/v1/gameday-bets?all=1",
"betsAuth": "Bearer PASTE-THE-PASSWORD-HERE",
```

Save, then close and restart Game Day HQ.

### 5. Check it
The ticket panel on the right should fill with your BetKeyper tickets, and the header should say
**"All tickets (22)"**, the 22 bets in your account.

After that check, take **`?all=1`** off the end of `betsUrl` and restart. Without it, the TV shows only
**this NFL week's** NFL tickets (Wednesday to the next Tuesday), which is what you want on game day.

If the panel stays empty: the black Game Day HQ window prints "BetKeeper pull failed" with the reason.
- `unauthorized`: the password in `config.json` doesn't match the Supabase secret (check `Bearer ` with
  one space).
- `not configured`: one of the two secrets in step 3 is missing.
- `401` with "JWT": "Verify JWT" is still on (step 2.4).

---

## For the next Claude: technical notes

**Endpoint.** `GET https://zielynjbewfhoerigbzm.supabase.co/functions/v1/gameday-bets`
- Auth: `Authorization: Bearer <GAMEDAY_KEY>` or header `x-gameday-key: <GAMEDAY_KEY>`. Must be deployed
  with JWT verification off.
- Default: NFL tickets with any game day (leg `game.startsAt` / `game.date`, else `bet.date`) in this NFL
  week, Wed–Tue US Pacific. Futures (`betType: 'Future'` or `decidedBy`) are left out.
- `?all=1`: every non-deleted ticket on the account, any sport, any date (used to confirm the count).
- One database read per request (service role, filtered to `GAMEDAY_USER_ID`, `deleted = false`). No
  ESPN or Claude calls: the TV polls every ~10 s.

**Mapping (BetKeyper `Bet` → TV ticket).**
- `id` = BetKeyper bet id (stable across edits, so "CASHED" doesn't re-fire). `ticket` = the printed
  ticket number from notes ("Ticket 0870…"). `payout` = stake + `toWin` (TV wants total return);
  ticket-void → payout = stake, all legs manual push. `card: true` for teasers.
- Legs: moneyline → `ml`, spread → `spread`, game total → `total`, anytime / N+ TD over → `td` (`count`),
  other NFL player stats → `player` with the TV's stat names. Line: BetKeyper stores overs as "N or
  more" (Over 249.5 → 250) and whole lines in `pushAt`; TV line = `pushAt` if set, else `line − 0.5`.
- Sent as `manual` (shown, never auto-graded): team totals, each-quarter props, stats the TV lacks,
  non-NFL legs, legs with no readable market (e.g. First Sunday Six), teams that can't be pinned to one
  NFL team. A manual leg carries BetKeyper's result as `status` when known.
- **Voided / didn't-play legs** (`voided`, `result: 'void'`, market `void`) go out as manual `push`, so
  the TV never grades an inactive player as 0 and busts a live ticket.
- `game` = `AWAY@HOME` with ESPN abbreviations; team text is matched by nickname, unique city or
  abbreviation ("Packers", "Green Bay", "GB", "LA Rams", "WAS" → WSH); ambiguous text ("New York")
  makes the leg manual rather than guessing.

**Testing.** The pure functions (`abbrOf`, `mapLeg`, `mapTicket`, `weekWindow`, `pickTickets`,
`buildDocument`) are exported; strip the `npm:` import line and run under
`node --experimental-strip-types` with sample bets (done Dec 6, 2026: every leg type, void, whole and
half lines, under, multi-TD, non-NFL leg, old ticket, future, NBA ticket, week boundaries).

**Supersedes** the draft `integration/gameday-bets/index.ts` in the game-day-hq repo. This version also
handles didn't-play voids, ticket voids, manual-leg results, Pacific-time weeks, game days from legs,
`?all=1`, and more team spellings. Don't change the game-day-hq repo without asking James.
