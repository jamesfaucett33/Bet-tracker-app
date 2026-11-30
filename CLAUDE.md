# BetKeyper — read me first

Owner: James Faucett (not a developer: explain in plain words, show proof with screenshots, deploy every finished change).

1. **Read `docs/HANDOFF.md` first** — section 5 has the current status, what's live, and what's blocked. Then `docs/TODO.md`.
2. Grading rules the app must follow: `docs/GRADING_RULES.md` and HANDOFF section 3 (to-win fixed from the ticket; nothing counts until final; a leg is void only if the player didn't play, from ESPN's game-day inactives).
3. **Deploy = push to `main`** (GitHub Actions → GitHub Pages: https://jamesfaucett33.github.io/Bet-tracker-app/). Work on a branch, then push to `main`. Supabase pieces (SQL files, Edge Functions) need James's Supabase login and are listed under "Waiting on the computer" in `docs/TODO.md`.
4. Before shipping grading changes: `npx tsc --noEmit`, `npm run build:web`, and the regression checks in HANDOFF section 10.
5. Never put secrets (keys, ESPN cookies, passwords) in the repo, chat or email. The repo is public.
6. `jamesfaucett33/game-day-hq` (the TV fantasy/bet dashboard) is a separate repo; don't change it without asking.
7. Keep `docs/HANDOFF.md` section 5 up to date at the end of each session, so the next Claude (phone, web or another computer) knows what's going on.
