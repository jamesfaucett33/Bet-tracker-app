// Supabase Edge Function "espn-fantasy".
//
// Reads a PRIVATE ESPN fantasy football league for the BetKeyper Fantasy tab,
// the same way Game Day HQ's server.ps1 does: league settings + teams, then
// the current week's box scores, using the owner's ESPN sign-in cookies
// (espn_s2 + SWID). A browser can't send ESPN's cookies itself, so the app
// sends them here with each request.
//
// Nothing is stored: the cookies arrive with the request and are only passed
// on to ESPN. Only signed-in BetKeyper users can use it.
//
// Deploy: Supabase -> Edge Functions -> Deploy a new function -> Via Editor,
// name `espn-fantasy`, paste this file. No secrets needed.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function espn(url: string, cookie: string, filter?: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'Mozilla/5.0 BetKeyper',
    Cookie: cookie,
  };
  if (filter) headers['x-fantasy-filter'] = filter;
  const res = await fetch(url, { headers });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) return { status: res.status || 502, body: null };
  return { status: 200, body: JSON.parse(text) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  // Signed-in BetKeyper users only.
  const authHeader = req.headers.get('Authorization') ?? '';
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData } = await db.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
  if (!userData?.user) return json({ error: 'auth', status: 401 }, 401);

  let body: { leagueId?: string; season?: number; espnS2?: string; swid?: string; period?: number };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad request', status: 400 }, 400);
  }
  const leagueId = String(body.leagueId ?? '');
  const season = Number(body.season);
  if (!/^\d{1,12}$/.test(leagueId) || !(season > 2000 && season < 2100) || !body.espnS2 || !body.swid)
    return json({ error: 'bad request', status: 400 }, 400);

  const swid = body.swid.trim().startsWith('{') ? body.swid.trim() : `{${body.swid.trim().replace(/[{}]/g, '')}}`;
  const cookie = `espn_s2=${body.espnS2.trim()}; SWID=${swid}`;
  const base = `${BASE}/${season}/segments/0/leagues/${leagueId}`;

  const league = await espn(`${base}?view=mSettings&view=mTeam&view=mStatus`, cookie);
  if (!league.body) return json({ error: 'espn', status: league.status }, 200);
  // Which matchup week: this week, or a past / future one the app asked for.
  const current = league.body.status?.currentMatchupPeriod || league.body.scoringPeriodId;
  const mp = Number.isInteger(body.period) && body.period! > 0 && body.period! < 30 ? body.period! : current;
  const weeksOf = league.body.settings?.scheduleSettings?.matchupPeriods?.[String(mp)];
  const weeks: number[] = Array.isArray(weeksOf) && weeksOf.length ? weeksOf : [mp];
  const week =
    mp === current ? league.body.scoringPeriodId : mp < current ? weeks[weeks.length - 1] : weeks[0];
  const filter = JSON.stringify({ schedule: { filterMatchupPeriodIds: { value: [mp] } } });
  const box = await espn(
    `${base}?view=mMatchupScore&view=mBoxscore&view=mScoreboard&scoringPeriodId=${week}`,
    cookie,
    filter,
  );
  if (!box.body) return json({ error: 'espn', status: box.status }, 200);
  return json({ league: league.body, box: box.body });
});
