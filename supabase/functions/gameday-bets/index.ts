// Supabase Edge Function "gameday-bets": a read-only feed of one BetKeyper
// account's tickets, in the exact shape Game Day HQ (the TV dashboard,
// jamesfaucett33/game-day-hq) reads. Schema: BETKEEPER-INTEGRATION.md in that
// repo. Setup steps: docs/GAMEDAY_HQ_HANDOFF.md in this repo.
//
//   GET .../functions/v1/gameday-bets            this NFL week's tickets
//   GET .../functions/v1/gameday-bets?all=1      every ticket on the account
//   Authorization: Bearer <GAMEDAY_KEY>          (or header x-gameday-key)
//
// Deploy: Supabase -> Edge Functions -> Deploy a new function -> Via Editor,
// name `gameday-bets`, paste this file, and turn OFF "Verify JWT" (the TV
// sends its own key, not a sign-in token).
//
// Secrets (Edge Functions -> Secrets):
//   GAMEDAY_KEY      a long random password; the TV sends it with every pull
//   GAMEDAY_USER_ID  the account whose bets to show (Authentication -> Users -> UID)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// The TV polls about every 10 seconds all day, so this is one plain database
// read: no ESPN calls, no Claude calls. It sends the bet *definitions* and lets
// the TV grade them; BetKeyper's own results are only sent for legs the TV
// can't grade (manual legs), so the phone and the TV never disagree.

import { createClient } from 'npm:@supabase/supabase-js@2';

/* ------------------------------------------------------------------ */
/* Teams                                                               */
/* ------------------------------------------------------------------ */

const TEAMS: [abbr: string, full: string][] = [
  ['ARI', 'Arizona Cardinals'], ['ATL', 'Atlanta Falcons'], ['BAL', 'Baltimore Ravens'],
  ['BUF', 'Buffalo Bills'], ['CAR', 'Carolina Panthers'], ['CHI', 'Chicago Bears'],
  ['CIN', 'Cincinnati Bengals'], ['CLE', 'Cleveland Browns'], ['DAL', 'Dallas Cowboys'],
  ['DEN', 'Denver Broncos'], ['DET', 'Detroit Lions'], ['GB', 'Green Bay Packers'],
  ['HOU', 'Houston Texans'], ['IND', 'Indianapolis Colts'], ['JAX', 'Jacksonville Jaguars'],
  ['KC', 'Kansas City Chiefs'], ['LV', 'Las Vegas Raiders'], ['LAC', 'Los Angeles Chargers'],
  ['LAR', 'Los Angeles Rams'], ['MIA', 'Miami Dolphins'], ['MIN', 'Minnesota Vikings'],
  ['NE', 'New England Patriots'], ['NO', 'New Orleans Saints'], ['NYG', 'New York Giants'],
  ['NYJ', 'New York Jets'], ['PHI', 'Philadelphia Eagles'], ['PIT', 'Pittsburgh Steelers'],
  ['SF', 'San Francisco 49ers'], ['SEA', 'Seattle Seahawks'], ['TB', 'Tampa Bay Buccaneers'],
  ['TEN', 'Tennessee Titans'], ['WSH', 'Washington Commanders'],
];
const LEGACY: Record<string, string> = {
  WAS: 'WSH', JAC: 'JAX', LA: 'LAR', OAK: 'LV', ARZ: 'ARI', SD: 'LAC', GNB: 'GB',
  KAN: 'KC', NWE: 'NE', NOR: 'NO', SFO: 'SF', TAM: 'TB', LVR: 'LV',
};
const ABBRS = new Set(TEAMS.map(([a]) => a));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Team as printed on a slip -> ESPN abbreviation. Handles "Green Bay Packers",
 * "Packers", "Green Bay", "GB Packers", "LA Rams", "NY Jets", "GB", "WAS".
 * Ambiguous text ("New York", "Los Angeles") returns null rather than a guess.
 */
export function abbrOf(name: unknown): string | null {
  const raw = String(name ?? '').trim();
  if (!raw) return null;
  const up = raw.toUpperCase();
  if (ABBRS.has(up)) return up;
  if (LEGACY[up]) return LEGACY[up];
  const n = norm(raw);
  // Nickname anywhere in the text ("Packers", "GB Packers", "LA Rams").
  for (const [abbr, full] of TEAMS) {
    const nick = norm(full).split(' ').pop()!;
    if (new RegExp(`\\b${nick}\\b`).test(n)) return abbr;
  }
  // City alone ("Green Bay"), only when it names one team.
  const byCity = TEAMS.filter(([, full]) => norm(full).startsWith(n + ' '));
  if (byCity.length === 1) return byCity[0][0];
  // First word is an abbreviation ("KC Chiefs" is caught above; "SF 49ers" too).
  const first = n.split(' ')[0].toUpperCase();
  if (ABBRS.has(first)) return first;
  return null;
}

function gameKey(game: any): string | null {
  if (!game) return null;
  if (game.league && game.league !== 'NFL') return null;
  const away = abbrOf(game.away);
  const home = abbrOf(game.home);
  return away && home ? `${away}@${home}` : null;
}

/* ------------------------------------------------------------------ */
/* Legs                                                                */
/* ------------------------------------------------------------------ */

/** BetKeyper stat -> TV stat. Anything missing here goes out as a manual leg. */
const STAT_MAP: Record<string, string> = {
  passYds: 'passYds', passTd: 'passTD', passCompletions: 'passComp',
  passAttempts: 'passAtt', interceptions: 'int', rushYds: 'rushYds',
  rushAttempts: 'rushAtt', recYds: 'recYds', receptions: 'rec',
  rushRecYds: 'rushRecYds', anyTd: 'anyTD',
};

const fmtOdds = (o: unknown) =>
  typeof o === 'number' && o !== 0 ? (o > 0 ? `+${o}` : String(o)) : undefined;

/**
 * BetKeyper keeps an over as "hits at `line` or more" (Over 249.5 -> line 250)
 * and an under as "hits below `line`" (Under 249.5 -> line 250). A whole-number
 * book line is kept in `pushAt`. The TV's rule is over wins when value > line,
 * so its line is pushAt when there is one, else line - 0.5. Same for unders.
 */
const tvLine = (m: any) => (typeof m.pushAt === 'number' ? m.pushAt : Number(m.line) - 0.5);

/** What BetKeyper already decided about a leg, as the TV's manual status. */
function knownStatus(leg: any): string | undefined {
  if (leg.voided || leg.result === 'void' || leg.market?.kind === 'void') return 'push';
  if (leg.result === 'hit' || leg.result === 'miss' || leg.result === 'push') return leg.result;
  return undefined;
}

function manualLeg(label: string, game: string | null, leg: any) {
  const out: Record<string, unknown> = { type: 'manual', label };
  if (game) out.game = game;
  const status = knownStatus(leg);
  if (status) out.status = status;
  const odds = fmtOdds(leg.odds);
  if (odds) out.odds = odds;
  return out;
}

export function mapLeg(leg: any, fallbackGame: any) {
  const m = leg.market;
  const g = leg.game ?? fallbackGame;
  const game = gameKey(g);
  const label = String(leg.pick ?? '').trim() || 'Leg';

  // Voided (by the book, by hand, or the player didn't play): the stake comes
  // back, so the TV must show a push, never grade it (a DNP would read as 0).
  if (leg.voided || leg.result === 'void' || m?.kind === 'void') return manualLeg(label, game, leg);
  // Not NFL, no game found, or no market BetKeyper could read: show, don't grade.
  if (!m || !game) return manualLeg(label, game, leg);

  const base: Record<string, unknown> = { game, label };
  const odds = fmtOdds(leg.odds);
  if (odds) base.odds = odds;

  switch (m.kind) {
    case 'moneyline': {
      const team = abbrOf(m.team);
      return team ? { type: 'ml', team, ...base } : manualLeg(label, game, leg);
    }
    case 'spread': {
      const team = abbrOf(m.team);
      return team ? { type: 'spread', team, line: Number(m.line), ...base } : manualLeg(label, game, leg);
    }
    case 'total':
      // The TV grades whole-game totals only; a team total stays manual.
      if (m.team) return manualLeg(label, game, leg);
      return { type: 'total', side: m.side === 'under' ? 'under' : 'over', line: Number(m.line), ...base };
    case 'player': {
      // Each-quarter props can't be graded from a final box score.
      if (Array.isArray(m.periods) && m.periods.length) return manualLeg(label, game, leg);
      const stat = STAT_MAP[m.stat];
      if (!stat) return manualLeg(label, game, leg);
      if (stat === 'anyTD' && !m.under) {
        const count = Math.max(1, Math.round(Number(m.line) || 1));
        return { type: 'td', player: m.player, ...(count > 1 ? { count } : {}), ...base };
      }
      return {
        type: 'player', player: m.player, stat,
        side: m.under ? 'under' : 'over', line: tvLine(m), ...base,
      };
    }
    default:
      return manualLeg(label, game, leg);
  }
}

/* ------------------------------------------------------------------ */
/* Tickets                                                             */
/* ------------------------------------------------------------------ */

/** Total returned on a win. BetKeyper's toWin is profit, so the stake goes back on. */
function payoutOf(bet: any): number {
  const stake = Number(bet.stake) || 0;
  let profit: number;
  if (typeof bet.toWin === 'number') profit = bet.toWin;
  else {
    const o = Number(bet.odds) || 0;
    profit = o > 0 ? stake * (o / 100) : o < 0 ? stake * (100 / -o) : 0;
  }
  return Math.round((stake + profit) * 100) / 100;
}

/** The slip's printed ticket number, which BetKeyper keeps in notes as "Ticket 0870...". */
const ticketNo = (bet: any) => /ticket\s*#?\s*([A-Z0-9][A-Z0-9-]{5,})/i.exec(String(bet.notes ?? ''))?.[1];

function shortName(bet: any): string {
  const legs = Array.isArray(bet.legs) ? bet.legs.length : 0;
  if (legs > 1) {
    const sgp = /same\s*game|sgp/i.test(`${bet.pick} ${bet.notes ?? ''}`);
    return `${legs}-leg ${sgp ? 'SGP' : bet.betType === 'Teaser' ? 'teaser' : 'parlay'}`;
  }
  const pick = String(bet.pick ?? '').trim() || String(legs ? bet.legs[0].pick : '') || bet.betType || 'Ticket';
  return pick.length <= 22 ? pick : pick.slice(0, 21).trimEnd() + '…';
}

export function mapTicket(bet: any) {
  const legs = Array.isArray(bet.legs) && bet.legs.length
    ? bet.legs.map((l: any) => mapLeg(l, bet.game))
    : [mapLeg({ pick: bet.pick, odds: bet.odds, market: bet.market, game: bet.game }, bet.game)];
  const ticket = ticketNo(bet);
  const odds = fmtOdds(bet.odds);
  return {
    id: String(bet.id), // stable for the life of the ticket (edits keep it)
    name: shortName(bet),
    ...(ticket ? { ticket } : {}),
    ...(odds ? { odds } : {}),
    stake: Number(bet.stake) || 0,
    payout: bet.ticketVoid ? Number(bet.stake) || 0 : payoutOf(bet),
    // Teaser / pleaser cards lose on a push; normal parlays don't.
    ...(bet.betType === 'Teaser' ? { card: true } : {}),
    legs: bet.ticketVoid
      ? legs.map((l: any) => ({ type: 'manual', label: l.label ?? 'Leg', ...(l.game ? { game: l.game } : {}), status: 'push' }))
      : legs,
  };
}

/* ------------------------------------------------------------------ */
/* Which tickets go on the board                                       */
/* ------------------------------------------------------------------ */

/** A date (YYYY-MM-DD) in US Pacific time, where James is. */
function pacificDay(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}

/** This NFL week: Wednesday through the following Tuesday, Pacific time. */
export function weekWindow(nowMs: number): { from: string; to: string } {
  const today = pacificDay(nowMs);
  const d = new Date(`${today}T12:00:00Z`);
  const back = (d.getUTCDay() + 4) % 7; // days since Wednesday
  d.setUTCDate(d.getUTCDate() - back);
  const from = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 6);
  return { from, to: d.toISOString().slice(0, 10) };
}

/** Every game day on a ticket (from the legs' kickoff / printed dates). */
function gameDays(bet: any): string[] {
  const games = [bet.game, ...(Array.isArray(bet.legs) ? bet.legs.map((l: any) => l.game) : [])].filter(Boolean);
  const days = games
    .map((g: any) => (typeof g.startsAt === 'number' ? pacificDay(g.startsAt) : g.date))
    .filter((x: unknown) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x as string));
  return days.length ? days : bet.date ? [bet.date] : [];
}

const isNfl = (bet: any) =>
  bet.sport === 'NFL' ||
  bet.game?.league === 'NFL' ||
  (Array.isArray(bet.legs) && bet.legs.some((l: any) => l.game?.league === 'NFL'));

export function pickTickets(bets: any[], nowMs: number, all: boolean) {
  const { from, to } = weekWindow(nowMs);
  const chosen = all
    ? bets
    : bets.filter(
        (b) =>
          isNfl(b) &&
          b.betType !== 'Future' &&
          !b.decidedBy &&
          gameDays(b).some((d) => d >= from && d <= to),
      );
  const first = (b: any) => gameDays(b).sort()[0] ?? b.date ?? '';
  chosen.sort((a, b) => first(a).localeCompare(first(b)) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
  return { from, to, chosen };
}

export function buildDocument(bets: any[], nowMs: number, all: boolean) {
  const { from, to, chosen } = pickTickets(bets, nowMs, all);
  const books = [...new Set(chosen.map((b) => b.book).filter(Boolean))];
  const md = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return {
    week: all ? `All tickets (${chosen.length})` : `${md(from)} – ${md(to)}`,
    book: books.length === 1 ? books[0] : books.length ? books.join(' · ') : '',
    parlays: chosen.map(mapTicket),
  };
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

/** Compare without leaking timing. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve(async (req: Request) => {
  if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
  const key = Deno.env.get('GAMEDAY_KEY');
  const userId = Deno.env.get('GAMEDAY_USER_ID');
  if (!key || !userId) return json({ error: 'not configured: set GAMEDAY_KEY and GAMEDAY_USER_ID' }, 500);

  const auth = req.headers.get('authorization') ?? '';
  const sent = req.headers.get('x-gameday-key') ?? auth.replace(/^Bearer\s+/i, '');
  if (!same(sent, key)) return json({ error: 'unauthorized' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb
    .from('bets')
    .select('data')
    .eq('user_id', userId)
    .eq('deleted', false);
  if (error) return json({ error: error.message }, 502);

  const bets = (data ?? []).map((r: any) => r.data).filter((b: any) => b && b.id);
  const all = new URL(req.url).searchParams.get('all') === '1';
  return json(buildDocument(bets, Date.now(), all));
});
