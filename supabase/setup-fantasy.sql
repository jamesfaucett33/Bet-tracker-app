-- BetKeyper Fantasy: each person's connected fantasy league, saved to their
-- account so connecting on one device connects all of them.
-- Run once in the Supabase SQL editor (safe to re-run).
--
-- Private to the owner: row-level security lets only the signed-in owner read
-- or change their own row. The ESPN sign-in (espn_s2 / SWID) is only ever
-- read back by its owner's own devices.

create table if not exists public.fantasy_connections (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  provider text not null default 'espn',
  league_id text not null,
  season integer not null,
  team_id integer,
  espn_s2 text,
  swid text,
  updated_at timestamptz not null default now()
);
alter table public.fantasy_connections enable row level security;
drop policy if exists "own fantasy read" on public.fantasy_connections;
create policy "own fantasy read" on public.fantasy_connections for select using (auth.uid() = user_id);
drop policy if exists "own fantasy insert" on public.fantasy_connections;
create policy "own fantasy insert" on public.fantasy_connections for insert with check (auth.uid() = user_id);
drop policy if exists "own fantasy update" on public.fantasy_connections;
create policy "own fantasy update" on public.fantasy_connections for update using (auth.uid() = user_id);
drop policy if exists "own fantasy delete" on public.fantasy_connections;
create policy "own fantasy delete" on public.fantasy_connections for delete using (auth.uid() = user_id);
grant select, insert, update, delete on public.fantasy_connections to authenticated;
