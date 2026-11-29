# Turn on the cheaper slip reader (Haiku → Sonnet → retake → Opus)

> Also included in this redeploy: the reader writes official player spellings, and retail tickets are logged under the **casino** printed on them (e.g. Spokane Tribe Casino), with the sportsbook company (e.g. Caesars) kept for its grading rules.

**For Claude on James's computer** (browser, logged in to Supabase). About 5 minutes.

1. **Supabase → SQL Editor → New query:** paste all of `supabase/setup-plans.sql` (GitHub → Raw) and **Run**. It's safe to re-run; it adds the `scan_retakes` table. Confirm **Success**.
2. **Supabase → Edge Functions → `scan-slip` → Code:** replace everything with `supabase/functions/scan-slip/index.ts` (GitHub → Raw) and **Deploy**.
3. Tell James it's live.

## Test (James, on his phone)
Rescan the 4 test tickets, one at a time. After each, note whether it read correctly.

Then **Supabase → Table Editor → `scan_costs`**: the newest rows show which model read each ticket (`claude-haiku-5-5`, `claude-sonnet-5-5` or `claude-opus-5-5`) and what it cost. Report back: for each ticket, which model and whether the result was right.
