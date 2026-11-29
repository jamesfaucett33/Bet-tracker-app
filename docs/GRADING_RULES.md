# Bet Grading Rules (US Sportsbooks)

Reference for grading tickets the way the books do. Researched Nov 2026.

**How this was sourced.** The books' house-rule pages (sportsbook.draftkings.com, fanduel.com, caesars.com, sportsbook.fanatics.com) and the Massachusetts Gaming Commission's copies of the filed rules (massgaming.com) could not be opened directly from the research environment. Everything below comes from search excerpts of those filed rulebooks and the books' state rule pages, plus reputable secondary coverage (Action Network, Covers, LSR, CBS). Each line is tagged:
- **[HR]**: house-rules text (filed PDF or state rules page) quoted in a search excerpt.
- **[2nd]**: secondary source describing the book's rule.
- **[verify]**: sources conflict or are old. Confirm against the current rulebook before hard-coding.

**House rules vary by state and change often.** Store `book` and `state` on every ticket. Where a rule can't be resolved, grade from the result the slip shows.

---

## Where the app stands (Nov 29, 2026)

**Follows the rule now**
- Slip result wins: a ticket uploaded already Won / Lost / Push keeps that result (#1).
- Didn't play = void, decided from ESPN's official game-day inactives list; active with zero stats = graded 0; hurt mid-game = graded normally (#2–4).
- Whole-number lines push; NFL moneyline tie pushes (#6–7). Full-game markets include OT; "each quarter" props use Q1–Q4 only (#8–9).
- Regular parlay: void / push legs removed, paid at the other legs' odds (asks for the paid amount when the slip has no per-leg odds) (#11).
- Same-game parlay with a void leg: BetMGM and ESPN BET / theScore void the whole ticket; DraftKings drops a did-not-play leg and voids the ticket for any other void; FanDuel and others drop the leg (#12). A losing leg still loses the ticket.
- Anytime TD counts rushing, receiving, defensive and kick / punt return TDs, never a QB's passing TDs (#14).
- A player the app can't find, or no game-day list, is never graded on a guess: it asks.

- Caesars "First Sunday Six": wins if the player scored that Sunday's fastest touchdown (most time left on the clock, across all of that Sunday's NFL games); settled once every game that day is final. A tie for fastest asks you.

**Not graded automatically yet (asks you)**
- First / last TD scorer, half and quarter lines (other than "each quarter" props), teasers, race-to, double-doubles, futures.
- 4th-quarter / 2nd-half overtime rules per book (#10); Caesars same-game parlay voids (state rules); MLB batter "must start" rules (#5).
- Stat corrections after settlement; postponed / moved games (#9 in sections).

---

## Rules the app must follow (checklist)

1. If the sportsbook's own slip shows a result (Won/Lost/Void/Push/Cashed Out), that result wins over the app's own grade. The app grades only pending tickets, and the book always overrides.
2. A player prop is void (stake refunded) only if the player never got into the game. One NFL snap (offense, defense or special teams), one NBA second or one NHL shift is enough for the prop to have action.
3. A player who gets hurt and leaves early is graded on his final stats. Overs usually lose and unders usually win. Book injury programs refund as a separate credit and don't regrade the ticket (BetMGM BetDefense is the exception; see #11).
4. A player who plays but records zero stats is still graded: the over loses and the under wins. That is not a void.
5. For MLB batter props, voiding depends on the book. FanDuel needs 1 plate appearance; BetMGM and Caesars need the player to start; DraftKings needs a start for straight props but only 1 plate appearance inside an SGP.
6. A stat landing exactly on a whole-number line, spread or total is a push (stake returned). Half-point lines can't push.
7. A two-way NFL moneyline on a game that ends tied is a push/void. A three-way moneyline with a tie wins on "Tie" and loses on both teams.
8. Overtime counts for full-game sides, totals, team totals and player props unless the market says otherwise.
9. 1st-quarter, 2nd-quarter, 3rd-quarter and 1st-half markets never include OT.
10. Whether 4th-quarter and 2nd-half markets include OT depends on the book. DraftKings includes OT in both. FanDuel excludes OT from 4th-quarter markets and includes it in 2nd-half markets (most states). Store an `includesOT` flag per market and book.
11. For a regular parlay with a void or push leg, remove the leg and recalculate the odds from the remaining legs (or pay the remaining legs at their stated price). If every leg is void or push, refund the stake.
12. For an SGP with a void leg, use a per-book rule (Section 2). FanDuel recalculates. DraftKings recalculates when the void is a non-participating player and voids the whole SGP for other voids. BetMGM voids the whole SGP. Caesars depends on the state. ESPN BET/theScore voids the whole SGP.
13. A teaser leg that pushes is removed and the teaser drops to the next smaller teaser's payout. A 2-team teaser with a push follows a per-book rule (refund or straight-bet price) [verify].
14. A touchdown scorer is the player who carries or catches the ball into the end zone. A QB's passing TDs never count toward his own TD-scorer bet; his rushing and receiving TDs do. Defensive and return TDs count for the player credited with them.
15. A first-TD-scorer bet on a player who never plays is void. If he plays and someone else scores first, it loses, even if he entered after the first TD. If nobody scores a TD, every player selection loses ("No TD" wins if offered).
16. Grade with the official league stats as they stand at settlement. Assume later stat corrections don't regrade, except Fanatics, which upgrades a loss to a win if a correction flips it.
17. A postponed game that isn't played within the book's window (DraftKings: same NFL week, Thu–Wed; FanDuel: 48 hours; Caesars: often 7 days) is void. Markets already decided before the stoppage still stand.
18. An NFL game abandoned before 55 minutes of play is void, except for markets already decided.
19. For a venue change, DraftKings keeps bets as action unless home and away flip. FanDuel, BetMGM and Caesars voided bets placed before a relocation (Bills–Browns 2022).
20. For promos like Early Win/Early Payout, injury refunds and cash-outs, record what the slip says. Early Win shows as a Win even if the team later lost. Injury refunds usually leave the ticket graded as a loss and add a bonus-bet credit. A cash-out is settled at the cash-out amount.

---

## 1. Player props: didn't play vs. played vs. hurt early

| Book | NFL rule | Notes |
|---|---|---|
| DraftKings | Player must play at least one snap. Bets are void if the player is "inactive" or "did not play". TD scorer: must "participate in at least one (1) play (including special teams)". [HR] | MLB straight props: must start; in an SGP: 1 plate appearance. [2nd] |
| FanDuel | "NFL player props are settled as normal if the player is active and plays at least one snap. If the player is inactive, or active but does not play a snap, applicable player prop bets are void." / "Only when a player does not play a snap in that game are the selections voided. All other bets will stand." [HR] | NBA/NCAAB: "All bets stand once a player takes the court, irrespective of game time played... Should a player not take any part, all bets will be void." MLB batters: at least 1 plate appearance. MLB pitcher props: must start. [HR] |
| BetMGM | "If a player does not participate in a match, selections specific to that player (and therefore the entire bet) will be cancelled." [HR, MA rules 2023, repeated 3/28/25]. Players ruled out are usually removed from the board. | MLB: player must start. [2nd] |
| Caesars | "For game and season-long player wagers, players must play in a game for a wager to be action. If the named player does not play, the wager will be void. Note: this does not apply to Same Game Parlay or some Super Parlay wagers." [HR]. Some older state pages say the player must be "suited up". [verify] | Basketball: action if the player "takes any part in the game". MLB: player must start. [2nd] |
| Fanatics | Standard play-to-have-action rule. Basketball: "must play at least 1 second of game time". Fair Play may void props on an early injury exit (see 11). [HR] | |
| ESPN BET / theScore Bet | Standard play-to-have-action rule. [2nd] | |

**Injured mid-game:** At every book the bet stands and is graded on final stats; FanDuel's example is a WR hurt after one drive, graded on that drive's line. [2nd] Separately, books now run injury-refund programs; see Section 11.

**QB-specific markets:** Some books require the named QB to *start* for certain QB markets. [2nd, verify]

Sources: Action Network prop rules; FanDuel injured-props article; Caesars state house rules; BetMGM MA house rules; Fanatics OH house rules.

## 2. Same Game Parlays when a leg voids

| Book | Rule |
|---|---|
| FanDuel | Recalculates: "If a selection within the wager is voided, the wager odds will be re-calculated using the remaining legs." Applies to SGP and SGP+. [HR] Action Network (2023) called FanDuel "the only major American sportsbook that recalculates odds on SGPs should one or more legs void". [2nd] |
| DraftKings | Split rule: "In the event a Same Game Parlay contains at least one (1) selection, other than a selection containing a Non-Participating Player, which is settled as void, then the whole Same Game Parlay will be settled as void." [HR, quoted by Action Network] So a **DNP leg is removed and the SGP repriced**, while **any other void (including, per Action Network, a push) voids the whole SGP**. Live SGPs are repriced "based on the odds available... at the time of bet". If all selections void, the bet is void. [HR] SGPx: same approach [verify]. |
| BetMGM | Whole SGP void: "If any leg in a SGP is void or cancelled, then the entire SGP is void." [HR, MA 2023]. No evidence of a later change. [verify] |
| Caesars | Depends on the state. Some versions (MA, older retail): "If any leg of the Same-Game Parlay wager is made void or settles as a push, then the whole wager would become a void or a push." Others (IL, WA-Spokane): "the odds will be recalculated based on the remaining valid legs." [HR]. Super Parlay: remaining legs at SGP odds or true odds. |
| ESPN BET / theScore Bet (PENN) | The whole SGP voids if any leg voids or pushes. Action Network reports that in practice it voided *winning* SGPs with a push leg while losing tickets still lost. [2nd] |
| Fanatics | Fair Play injury voids drop the leg and reprice the rest. Rule for a pregame DNP not confirmed. [2nd, verify] |

**Legs pushing inside an SGP:** At DraftKings, BetMGM and Caesars, a push leg historically voided the whole SGP: Action Network says you "could go 0-for-4 with one push and you'd still get your money back". At FanDuel the push leg is dropped and the odds recalculated. [2nd]

**Multi-game SGP (SGP+/SGPx):** Each SGP block follows the SGP rule above. A void inside one block changes that block (reprice or void), and the other legs/blocks stay live. FanDuel SGP+ recalculates from the remaining legs. [HR/2nd]

**Pre-packaged boosted parlays (FanDuel Odds Boost):** One void selection cancels the whole bet. [2nd]

## 3. Regular parlays: void, push and tie legs

- **All books:** Void and push legs are removed and the parlay pays on the remaining legs at their original prices. Caesars: "the number of selections in the parlay is reduced by the number of voids or pushes." DraftKings: "the individual selection will be excluded from the parlay bet, and the odds of the parlay bet will be recalculated to reflect the remaining selections." [HR]
- **Math:** payout = stake × product(decimal odds of the legs still graded). If every remaining leg is void or push, refund the stake.
- **Single remaining leg:** It becomes a straight bet at that leg's odds.
- **A losing leg still loses the whole parlay** even if other legs are void.

## 4. Pushes and ties

- **Spread or total exactly on the number:** push, stake returned. [HR, all books]
- **Player prop on a whole-number line (e.g. 4 receptions on 4.0):** push/void, stake returned. [2nd] Most props use .5 lines, so this is rare.
- **NFL two-way moneyline, game ends tied:** push/void and refund. DraftKings: "Where 'Tie' is not offered as a selection, if the selections tie, bets will be settled as Push." BetMGM: "a tie would result in a voided bet". Caesars: two-way markets are void "unless odds are quoted for the tie". [HR]
- **Three-way moneyline:** a tie is a real outcome, so both team sides lose. DraftKings: regular-season 3-way includes OT; playoff 3-way is regulation only. [HR]
- **Half/quarter moneyline tied:** void unless a tie price was offered (Caesars IL). [HR]
- **Dead heats** (tied "most X" or "first X" props): stake divided by the number tied. DraftKings: "Dead Heat rules apply". [HR]

## 5. Overtime

| Market | OT included? |
|---|---|
| Full-game moneyline, spread, total, team total | **Yes**, all books ("OT counts in all markets unless otherwise stated": DraftKings, FanDuel, Caesars IL, BetMGM). [HR] |
| Player props (game) | **Yes** (FanDuel NBA: "All totals are inclusive of overtime"). [HR] |
| Anytime TD | **Yes** |
| 1Q, 2Q, 3Q, 1H, any quarter-specific player prop | **No** |
| **4th quarter** | **DraftKings: yes** ("bets on 4th Quarter Markets and 2nd Half Markets include overtime statistics"). **FanDuel: no** ("overtime does not count on fourth quarter specific markets"). Others: check the market. [HR] |
| **2nd half** | **DraftKings: yes. FanDuel: yes** in most states; Ontario's page contradicts itself. **BetMGM/MGM: yes** ("Overtime periods are counted in the Second Half score"). Caesars: some older state pages exclude OT from "specific halves or quarters". [HR, verify for Caesars] |
| NHL moneyline | Includes OT and shootout. NHL +1.5 puck line wins if the game goes to OT. [2nd] |
| NHL player props | Include OT but **not shootout** stats (DraftKings). [HR] |
| NHL totals and shootout | Usually the shootout winner adds 1 goal to the final score. [verify per book] |
| Double Result (HT/FT) | DraftKings: full time includes OT in some versions. [HR] |

## 6. Quarter and half markets

- The period must be **fully completed** for bets to stand (FanDuel VT: "the entire period must be played"). If the game is abandoned mid-period, that period's markets are void unless already decided. [HR]
- 1H = Q1+Q2, no OT. For 2nd half and 4th quarter, see the OT table.
- **"X+ yards in each quarter"** style props: every quarter must be completed. OT treatment follows the book's 4th-quarter rule (DraftKings includes it, FanDuel excludes it). [inferred, verify]
- **1st-quarter player props:** count only 1Q stats. The player must take part in the game; a player who plays only in later quarters is graded (0 in 1Q), not voided, at most books. [2nd, verify]
- Some MGM retail rules define H1 and Q1–Q4 as "points scored in those periods" only. [HR]

## 7. Touchdown scorer markets

- **Who scored:** "A touchdown scorer is defined as the player in possession of the ball in the opposing end zone (a touchdown scorer is not the player who throws the touchdown)." (DraftKings) FanDuel and Caesars say the same. [HR]
  - QB passing TDs **don't count** for the QB. QB rushing TDs, and a QB catching a TD, do.
  - **Defensive, fumble-return and kick/punt-return TDs count** for the credited player at the major books. "Team Defense / Special Teams" selections are separate; FanDuel's "Team Defense" excludes special teams. [HR/2nd]
  - Two-point conversions and extra points never count. [HR]
  - OT TDs count (anytime, last TD). [HR]
- **Anytime TD:** void if the player takes no snap. If he plays, it's win or lose.
- **First TD scorer:**
  - Player never plays: **void**. [HR]
  - Player plays but someone else scores first: **loss**, including when he enters after the first TD. DraftKings and FanDuel key only on participation. [HR/2nd]
  - An unlisted player scores first: FanDuel treats First TD as "all-in", so every listed selection loses. One DraftKings rulebook version has the wording "In the event one or more non-listed player scores a touchdown before a listed player scores a touchdown, the first listed player to score a touchdown will be settled as the winner." [HR, verify which applies today]
  - No TD in the game: all player selections lose; "No Touchdown Scorer" wins if it was offered.
- **Last TD scorer:** includes OT. If the game is abandoned, First TD stands if a TD was already scored, and Last TD is void (DraftKings). [HR]
- **2+ / 3+ TDs:** count all TDs credited to the player, OT included; void only if he didn't play.

## 8. Stat definitions and settlement source

- **Source:** the league's official stats or official game book. DraftKings: settlement "will match official scoring statistics of the sport, league, or governing body". FanDuel names NBA.com for NBA props and Statcast for MLB HR distance. Fanatics uses the "official provider". [HR] Use NFL GSIS / game book stats, NBA.com, MLB Gameday/Statcast and NHL.com.
- **Corrections after settlement:**
  - **DraftKings:** "Any subsequent stat changes after these markets are settled will not result in a re-settlement." [HR]
  - **FanDuel:** settles on "the official result declared by the relevant governing body at the time of settlement, regardless of any subsequent... amendment". It may reverse a settlement for errors or a different official result, subject to regulators (PA). [HR]
  - **BetMGM:** may reverse a settlement if the official result differs or the market was settled in error, and may debit the account. [HR]
  - **Fanatics:** a post-game stat amendment upgrades a loss to a win; a winner stays a winner. [HR]
  - **theScore Bet:** for live stat changes, bets placed between the original stat and the correction are void. [HR]
  - **App rule:** grade on the official stats at final whistle and don't regrade on later corrections unless the book's slip changes.
- **Receiving and rushing yards:** official box score yards. Laterals: no book rule found, so the official NFL stat crediting governs. On a completed pass, yards gained after a lateral are generally credited as receiving yards to the player who gains them; only the original catcher gets the reception. On a run, they're credited as rushing yards. [verify against the game book]
- **Rush + Rec yards:** the sum of the two official stats.
- **Longest reception or rush:** the single longest official play, OT included. 0 if none (graded, not void).
- **Sacks:** official stats credit half sacks (0.5). A half sack doesn't clear Over 0.5. Some books grade "to record a sack" as a win on a half sack and others don't. [2nd, verify per book]
- **Tackles + assists:** official NFL stats (solo + assisted). The book's data feed can differ from team stat sheets. [2nd]
- **Interceptions thrown, completions, attempts:** official passing stats. A 2-point-conversion pass isn't a completion. [inferred]
- **Kicking points:** 3 per FG plus 1 per PAT; OT included. [inferred]
- **Settlement timing:** books settle at final whistle. "Early settlement" for customer care can be reversed if the official result differs (BetMGM). [HR]

## 9. Postponed, suspended and abandoned games; venue changes

- **Postponed (NFL):**
  - DraftKings: "Games must start in the same scheduling week of the league (Thursday-Wednesday, local stadium time, for NFL) for bets to have action." [HR, quoted]
  - FanDuel: "if the game is played within 48 hours of its original time, all bets will stand. Otherwise, bets will be void." (OH) [HR]
  - Caesars: "All events must be held within seven (7) days of the scheduled date" (older text). [HR, verify]
  - BetMGM: not found. [verify]
- **Abandoned or suspended:** an NFL or college football game needs **55 minutes of play** for full-game bets to have action. Otherwise they're void **unless the market is already decided** (e.g. 1Q result, first TD scored, an over already cleared). [HR/2nd] For the Bills–Bengals 2023 no-contest, most books voided bets except markets already settled. [2nd] Basketball commonly needs 43 minutes (NBA) or 35 (college). [HR, Paragon/others]
- **Parlays with a void game:** the leg is removed (Section 3).
- **Venue change:** DraftKings keeps bets as action unless home and away flip. FanDuel, BetMGM and Caesars voided bets placed before the Bills–Browns move to Detroit (2022). Caesars' own wording conflicts across states. [2nd/HR]
- **Neutral site listed at bet time:** action.
- **MLB:** official game after 5 innings, or 4.5 if the home team leads. Run line and total need 9 innings, or 8.5 if the home team leads (Caesars). Listed-pitcher bets are void if the listed starter doesn't start. DraftKings defaults to "Action". [HR/2nd]

## 10. Teasers, alternates, team totals, specials and futures

- **Teasers:** each leg uses the teased number. A leg that pushes is removed and the bet drops to the next smaller teaser at that payout. If a single leg remains, Caesars pays it at the straight-bet teaser price. A 2-team teaser with a push: refund at most books; some (Caesars on some teaser types) grade it a loss. [HR/2nd, verify]
- **Alternate spreads and totals:** graded exactly like the main line (OT included, pushes on whole numbers).
- **Team totals:** include OT.
- **Double-double / triple-double:** official stats including OT. If the player plays, it's win or lose; void only on DNP. [2nd]
- **Race to X points:** if neither team reaches X, bets are **void** at most books (or "Neither" wins if offered). OT counts toward reaching X. [verify per book]
- **Winning margin:** includes OT. A tie on a market without a "Tie/Draw" option is void. [verify]
- **Futures (win totals):** regular season only; playoffs excluded. Most books need the full schedule (17 NFL games) for action. A shortened season can void (a 16-game Bengals 2022 example). [2nd, verify per book]
- **Futures (awards):** settled on the official award announcement; no dead-heat issue unless the award is shared. Bets on a player who never plays still stand at most books (futures are "all in"). [verify]

## 11. Cash-out, early payout and injury programs

These change the slip, not the game result. **Grade from the slip.**

- **Early Win / Early Payout:**
  - FanDuel Early Win token (2026): a pre-live straight moneyline "settles as an instant win once the team takes a 7-point lead, even if it later loses."
  - DraftKings has run up-7 and up-10 NFL Early Win (2022–23).
  - bet365 Early Payout: NBA up 20, MLB up 5 runs, NHL up 3 goals.
  - In parlays, only the qualifying leg is settled early.
  - **App:** if the slip shows Won with an Early Win/Early Payout badge, treat it as a win and don't regrade from the final score.
- **Injury programs:**
  - DraftKings Early Exit: straight props refunded as bonus bets. In parlays and SGPs the leg is removed and the bet repriced.
  - FanDuel Bet Protect: NFL props, injury in 1Q, bonus bets. "The wager will still be settled as a loss under My Bets". Paused for the 2026 playoffs. Paid Bet Protect+ (3%) refunds cash, and in parlays the leg is removed and repriced.
  - BetMGM BetDefense: NFL 1Q injury; stake refunded on over-type props. "Under" or "Fewer" wagers are settled as winning.
  - Caesars Injury Protection: refund in FanCash.
  - Fanatics Fair Play: NFL 1st half, NBA 1st quarter. Prop voided; parlay leg dropped and repriced.
  - **App:** keep the ticket's graded result as the slip shows it (often a Loss) and record the refund as a separate credit (bonus or cash) so profit and loss isn't double-counted.
- **Cash out:** the ticket is settled at the cash-out amount, whatever the game does afterwards. Store `cashOutAmount`. Profit = cashOut − stake.

## 12. Things trackers commonly get wrong

1. Grading a DNP prop as a loss instead of a void, or voiding a player who played one snap and got hurt.
2. Recalculating every SGP the FanDuel way. DraftKings, BetMGM, Caesars (some states) and ESPN/theScore void the whole SGP in some cases.
3. Assuming a push leg kills a regular parlay. It doesn't; it's removed.
4. Counting a QB's passing TDs toward his anytime-TD bet.
5. Leaving OT out of full-game totals or props, or adding OT to 1H/quarter bets. Also applying one 4th-quarter/2nd-half OT rule to every book.
6. Grading a two-way NFL moneyline tie as a loss.
7. Regrading after stat corrections the book ignores, or missing the upgrade Fanatics gives.
8. Overriding an Early Win or cash-out with the final score.
9. Counting injury refunds as a void, which double-counts the bonus credit.
10. MLB: treating a pitcher scratch the same at every book (Action vs Listed), and the start vs. 1-PA difference between books.
11. Half-sack and "to record a sack" differences between books.
12. Dead heats on "most X" or "first X" props: pay at stake ÷ number tied, not full or void.
13. A teaser push treated as a loss (most books reduce the teaser).
14. Promo-boosted or pre-packaged parlays (FanDuel Odds Boost) with a void leg cancel the whole bet, unlike user-built parlays.
15. Ignoring state: the same book's rules differ by state (Caesars SGP rules, FanDuel 2nd-half OT in Ontario).

---

## Sources

Primary (house rules, as quoted in search excerpts):
- DraftKings MA House Rules (2023–2026 versions): https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-10.7.26.pdf ; https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-8.18.25.pdf ; https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-8.1.24.pdf ; https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-6.1.23.pdf ; https://massgaming.com/wp-content/uploads/DraftKings-House-Rules-9.21.23.pdf
- DraftKings retail/digital rules (WA, LA): https://www.everythingtulalip.com/wp-content/uploads/2026/10/WA-TGO-DraftKings-Digital-House-Rules-V12-090226.pdf ; https://www.goldennugget.com/globalassets/lake-charles/_pdfs/draftkings-gnlc-retail-house-rules.pdf
- DraftKings Early Exit: https://support.draftkings.com/dk/en-us/early-exit-program-early-exit-protected?id=kb_article_view&sysparm_article=KB0012036
- FanDuel house rules: https://www.fanduel.com/fanduel-sportsbook-house-rules-ma ; https://www.fanduel.com/fanduel-sportsbook-house-rules-oh ; https://www.fanduel.com/fanduel-sportsbook-house-rules-vt ; https://www.fanduel.com/fanduel-sportsbook-house-rules-ct ; https://www.fanduel.com/fanduel-sportsbook-house-rules-pa ; https://www.fanduel.com/fanduel-sportsbook-house-rules-on ; https://www.fanduel.com/fanduel-clubhouse-house-rules ; https://massgaming.com/wp-content/uploads/FanDuel-House-Rules-3.27.25.pdf ; https://massgaming.com/wp-content/uploads/FanDuel-House-Rules-2.11.25.pdf
- FanDuel support: https://support.fanduel.com/s/article/What-happens-to-my-prop-bet-if-a-player-is-inactive-or-injured ; https://support.fanduel.com/s/article/Touchdown-props ; https://support.fanduel.com/s/article/Betting-football-with-FanDuel
- Caesars house rules: https://www.caesars.com/sportsbook-and-casino/oh/support/house-rules ; https://www.caesars.com/sportsbook-and-casino/il/support/house-rules/ ; https://www.caesars.com/sportsbook-and-casino/wa-sk/support/house-rules/ ; https://massgaming.com/wp-content/uploads/Caesars-House-Rules-3.8.23.pdf ; https://massgaming.com/wp-content/uploads/Caesars-House-Rules-6.18.26.pdf
- BetMGM house rules: https://massgaming.com/wp-content/uploads/BetMGM-House-Rules-3.28.25.pdf ; https://massgaming.com/wp-content/uploads/BetMGM-House-Rules-8.10.23.pdf ; https://massgaming.com/wp-content/uploads/MGM-House-Rules-8.27.25.pdf ; BetMGM tie blog: https://sports.betmgm.com/en/blog/nfl/what-happens-in-nfl-betting-for-a-tie-game-bm06/ ; BetDefense: https://sports.betmgm.com/en/blog/betdefense-1st-quarter-football-injury-protection-bm03/
- Fanatics house rules: https://sportsbook.fanatics.com/legal/oh/house-rules/ ; https://sportsbook.fanatics.com/legal/pa/house-rules/
- theScore Bet (ex-ESPN BET) NJ rules: https://thescorebethelp.zendesk.com/hc/en-us/articles/41417169591565-House-Rules-New-Jersey ; ESPN BET NY: https://espnbet.zendesk.com/hc/en-us/articles/29255655496717-House-Rules-New-York

Secondary:
- https://www.actionnetwork.com/education/prop-betting-rules-what-happens-if-player-doesnt-play
- https://www.actionnetwork.com/general/why-espn-bet-has-worse-rules-for-sgps-than-fanduel-draftkings-caesars-betmgm
- https://www.actionnetwork.com/mlb/props-parlays-sgps-if-the-player-isnt-in-the-lineup
- https://www.actionnetwork.com/education/does-fanduel-void-injured-player-props
- https://www.actionnetwork.com/education/do-anytime-touchdown-bets-include-passing-tds-rules
- https://www.actionnetwork.com/nfl/nfl-betting-rules-canceled-postponed-games-what-happens-my-bet
- https://www.actionnetwork.com/nfl/bills-bengals-bets-void
- https://www.actionnetwork.com/mlb/mlb-betting-rules-for-scratched-pitchers-action-vs-listed
- https://www.actionnetwork.com/nhl/nhl-betting-rules-overtimes-shootouts
- https://www.sportsline.com/insiders/browns-vs-bills-moved-to-detroit-how-different-sportsbooks-handle-change-of-venue-for-nfl-games/
- https://oddsjam.com/betting-education/game-postponement-voided-bet
- https://www.scoresandstats.com/guides/anytime-touchdown-scorer/
- https://www.covers.com/industry/a-guide-to-online-sports-betting-injury-insurance-nfl-refunds-october-2026
- https://www.covers.com/industry/fanduel-introduces-bet-protect-prior-to-start-of-nfl-season-sept-2-2025
- https://www.cbssports.com/betting/news/draftkings-launches-new-refund-feature-for-player-injuries-called-early-exit-ahead-of-2025-nfl-season
- https://www.legalsportsreport.com/238659/draftkings-launches-early-exit-injury-refund-program/
- https://sbcamericas.com/2026/04/20/fanduel-program-injury-protect-charge/
- https://www.fanduel.com/research/fanduel-nfl-promo-early-win-for-falcons-vs-packers-on-september-24-2026
- https://www.actionnetwork.com/nfl/nfl-week-2-up-7-up-10-early-win-promotion-what-does-draftkings-envision-for-promos-future
- https://news.bet365.com/en-us/article/bet365-early-payouts-rules-for-nfl-nhl-nba-ncaaf-ncaab-soccer/2025111918544324796
- https://statz.ai/nfl/betting/sacks-props
- https://www.caesars.com/sportsbook-and-casino/ky/how-to-bet/baseball/
