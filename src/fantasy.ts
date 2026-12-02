/**
 * ESPN fantasy football: reads a league's current week the same way Game Day
 * HQ does (league settings + teams, then the week's box scores) and turns it
 * into matchups with live points, projections and win chances.
 *
 * Public leagues are read straight from ESPN (ESPN allows it from the web).
 * Private leagues need the owner's ESPN sign-in cookies (espn_s2 + SWID); a
 * browser can't send those to ESPN, so they go through BetKeyper's
 * `espn-fantasy` relay (supabase/functions/espn-fantasy); the relay keeps nothing.
 * The connection (league, team, sign-in) is also saved to the person's own
 * BetKeyper account (fantasy_connections, owner-only), so every device they
 * sign in on picks it up.
 */
import { getCloudClient } from './sync';

const BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons';
const KEY = 'betkeyper:fantasy';

// ESPN's codes (same tables Game Day HQ uses).
const SLOT_ORDER = [0, 7, 2, 3, 4, 5, 6, 23, 16, 17];
const BENCH = new Set([20, 21, 24]);
const SLOT: Record<number, string> = { 0: 'QB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 16: 'D/ST', 17: 'K', 20: 'BN', 21: 'IR', 23: 'FLEX', 24: 'BN' };
const POS: Record<number, string> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const PRO: Record<number, string> = {
  1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN',
  11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG',
  20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WSH',
  29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU',
};

/** Which league and team this device follows (saved on this device). */
export interface FantasyConfig {
  leagueId: string;
  season: number;
  teamId?: number;
  /** Private leagues only. */
  espnS2?: string;
  swid?: string;
}

export function loadFantasyConfig(): FantasyConfig | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as FantasyConfig) : null;
  } catch {
    return null;
  }
}

export function saveFantasyConfig(c: FantasyConfig | null) {
  try {
    if (c) globalThis.localStorage?.setItem(KEY, JSON.stringify(c));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    // storage unavailable (private browsing): the tab just asks again next time
  }
  void saveToAccount(c);
}

/**
 * Saves the connection to the signed-in BetKeyper account (private to the
 * owner: row-level security), so every device the person signs in on picks it
 * up. Quietly does nothing when signed out or before the table exists.
 */
async function saveToAccount(c: FantasyConfig | null) {
  try {
    const sb = getCloudClient();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) return;
    if (!c) {
      await sb.from('fantasy_connections').delete().eq('user_id', uid);
      return;
    }
    await sb.from('fantasy_connections').upsert(
      {
        user_id: uid,
        provider: 'espn',
        league_id: c.leagueId,
        season: c.season,
        team_id: c.teamId ?? null,
        espn_s2: c.espnS2 ?? null,
        swid: c.swid ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
  } catch {
    // offline: the next save tries again
  }
}

/** The league saved to this person's account (from another device), if any. */
export async function loadFantasyFromAccount(): Promise<FantasyConfig | null> {
  try {
    const sb = getCloudClient();
    if (!sb) return null;
    const { data: s } = await sb.auth.getSession();
    if (!s.session) return null;
    const { data, error } = await sb
      .from('fantasy_connections')
      .select('league_id, season, team_id, espn_s2, swid')
      .maybeSingle();
    if (error || !data?.league_id) return null;
    const c: FantasyConfig = {
      leagueId: String(data.league_id),
      season: Number(data.season) || currentSeason(),
      ...(data.team_id !== null && data.team_id !== undefined ? { teamId: Number(data.team_id) } : {}),
      ...(data.espn_s2 && data.swid ? { espnS2: data.espn_s2, swid: data.swid } : {}),
    };
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(c));
    } catch {
      // keep it in memory only
    }
    return c;
  } catch {
    return null;
  }
}

/** The NFL season a date belongs to (Jan-Feb games are last year's season). */
export function currentSeason(d = new Date()): number {
  return d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
}

export interface FantasyPlayer {
  id: number;
  name: string;
  pos: string;
  team: string; // NFL team abbreviation, "KC"
  pts: number;
  proj: number;
  inj: string; // ACTIVE, QUESTIONABLE, OUT…
  /** Lineup slot: QB, RB, WR, TE, FLEX, D/ST, K, BN. */
  slot: string;
}

export interface FantasySide {
  teamId: number;
  pts: number;
  proj: number | null;
  win: number | null; // ESPN's win probability (0-1)
  starters: FantasyPlayer[];
  bench: FantasyPlayer[];
}

export interface FantasyTeam {
  id: number;
  name: string;
  abbrev: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  divisionId: number;
  /** "W3" / "L2": current streak. */
  streak: string;
}

export interface FantasyWeek {
  leagueName: string;
  /** The NFL week (scoring period) these stats are for. */
  week: number;
  /** The fantasy matchup week shown. */
  period: number;
  /** This week in the league (the live one). */
  currentPeriod: number;
  /** Last matchup week of the season (regular season + playoffs). */
  lastPeriod: number;
  /** Matchup weeks are over (final) / not started yet. */
  isPast: boolean;
  isFuture: boolean;
  /** Division id → name (empty when the league has no divisions). */
  divisions: Record<number, string>;
  teams: Record<number, FantasyTeam>;
  matchups: { id: number; home: FantasySide; away: FantasySide }[];
}

export class FantasyError extends Error {
  constructor(
    message: string,
    public code: 'private' | 'notFound' | 'network' | 'relay',
  ) {
    super(message);
  }
}

function sideOf(x: any, week: number): FantasySide | null {
  if (!x) return null;
  const entries: any[] = x.rosterForCurrentScoringPeriod?.entries || x.rosterForMatchupPeriod?.entries || [];
  const players = entries.map((e) => {
    const pe = e.playerPoolEntry || {};
    const p = pe.player || {};
    const stats: any[] = p.stats || [];
    const actual = stats.find((s) => s.statSourceId === 0 && s.scoringPeriodId === week)?.appliedTotal;
    const proj = stats.find((s) => s.statSourceId === 1 && s.scoringPeriodId === week)?.appliedTotal ?? 0;
    return {
      slot: e.lineupSlotId as number,
      player: {
        id: e.playerId,
        name: p.fullName || '?',
        pos: POS[p.defaultPositionId] || '',
        team: PRO[p.proTeamId] || '',
        pts: actual ?? pe.appliedStatTotal ?? 0,
        proj,
        inj: p.injuryStatus || 'ACTIVE',
        slot: SLOT[e.lineupSlotId] ?? '',
      } as FantasyPlayer,
    };
  });
  const starters = players
    .filter((p) => !BENCH.has(p.slot))
    .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
    .map((p) => p.player);
  const bench = players.filter((p) => BENCH.has(p.slot)).map((p) => p.player);
  const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
  return {
    teamId: x.teamId,
    pts: num(x.totalPointsLive) ?? num(x.totalPoints) ?? starters.reduce((t, p) => t + p.pts, 0),
    proj: num(x.totalProjectedPointsLive) ?? num(x.totalProjectedPoints),
    win: num(x.winProbability),
    starters,
    bench,
  };
}

/** Turns ESPN's two responses into the week's matchups. */
/** Matchup week -> the NFL weeks (scoring periods) it covers. */
function periodWeeks(league: any, mp: number): number[] {
  const map = league.settings?.scheduleSettings?.matchupPeriods ?? {};
  const w = map[String(mp)];
  return Array.isArray(w) && w.length ? w.map(Number) : [mp];
}

export function parseFantasy(league: any, box: any, period?: number): FantasyWeek {
  const currentPeriod = league.status?.currentMatchupPeriod || league.scoringPeriodId;
  const mp = period ?? currentPeriod;
  const weeks = periodWeeks(league, mp);
  // Stats for the current week come from today's scoring period; past and
  // future weeks use the last / first NFL week of that matchup.
  const week =
    mp === currentPeriod ? league.scoringPeriodId : mp < currentPeriod ? weeks[weeks.length - 1] : weeks[0];
  const map = league.settings?.scheduleSettings?.matchupPeriods ?? {};
  const lastPeriod = Math.max(
    currentPeriod,
    ...Object.keys(map).map(Number).filter((n) => !isNaN(n)),
    league.settings?.scheduleSettings?.matchupPeriodCount ?? 0,
  );
  const teams: Record<number, FantasyTeam> = {};
  for (const t of league.teams || []) {
    const o = t.record?.overall ?? {};
    teams[t.id] = {
      id: t.id,
      name: (t.name || `${t.location || ''} ${t.nickname || ''}`).trim() || `Team ${t.id}`,
      abbrev: t.abbrev || '',
      wins: o.wins ?? 0,
      losses: o.losses ?? 0,
      ties: o.ties ?? 0,
      pointsFor: o.pointsFor ?? 0,
      pointsAgainst: o.pointsAgainst ?? 0,
      divisionId: t.divisionId ?? 0,
      streak: o.streakLength ? `${o.streakType === 'WIN' ? 'W' : o.streakType === 'LOSS' ? 'L' : 'T'}${o.streakLength}` : '',
    };
  }
  const matchups = (box.schedule || [])
    .filter((m: any) => m.matchupPeriodId === mp)
    .map((m: any) => ({ id: m.id, home: sideOf(m.home, week)!, away: sideOf(m.away, week)! }))
    .filter((m: any) => m.home && m.away);
  const divisions: Record<number, string> = {};
  for (const d of league.settings?.scheduleSettings?.divisions ?? []) divisions[d.id] = d.name || `Division ${d.id + 1}`;
  return {
    leagueName: league.settings?.name || 'Fantasy League',
    week,
    period: mp,
    currentPeriod,
    lastPeriod,
    isPast: mp < currentPeriod,
    isFuture: mp > currentPeriod,
    divisions,
    teams,
    matchups,
  };
}

async function espnGet(url: string, filter?: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { headers: filter ? { 'x-fantasy-filter': filter } : {} });
  } catch {
    throw new FantasyError("Couldn't reach ESPN. Check your connection.", 'network');
  }
  if (res.status === 401) throw new FantasyError('This league is private.', 'private');
  if (res.status === 404) throw new FantasyError('No ESPN league with that ID this season.', 'notFound');
  if (!res.ok) throw new FantasyError(`ESPN answered ${res.status}. Try again in a minute.`, 'network');
  return res.json();
}

/** Private league: through BetKeyper's relay, with this device's ESPN cookies. */
async function viaRelay(c: FantasyConfig, period?: number): Promise<{ league: any; box: any }> {
  const sb = getCloudClient();
  if (!sb) throw new FantasyError('Sign in to BetKeyper to follow a private league.', 'relay');
  const { data, error } = await sb.functions.invoke('espn-fantasy', {
    body: { leagueId: c.leagueId, season: c.season, espnS2: c.espnS2, swid: c.swid, period },
  });
  if (error || !data?.league) {
    const status = (data as any)?.status;
    if (status === 401)
      throw new FantasyError('ESPN turned down your sign-in cookies. Copy fresh ones and save again.', 'private');
    if (status === 404) throw new FantasyError('No ESPN league with that ID this season.', 'notFound');
    throw new FantasyError(
      "Private leagues need BetKeyper's ESPN relay, which isn't switched on yet. Make the league public in ESPN for now.",
      'relay',
    );
  }
  return data as { league: any; box: any };
}

/** This week in the league: scores, projections, win chances, every lineup. */
/**
 * One matchup week in the league (default: this week): scores, projections,
 * win chances, every lineup. Past weeks come back final; future weeks show
 * who plays whom.
 */
export async function fetchFantasyWeek(c: FantasyConfig, period?: number): Promise<FantasyWeek> {
  if (c.espnS2 && c.swid) {
    const { league, box } = await viaRelay(c, period);
    // A relay that predates week browsing always answers with this week.
    const got = box?.schedule?.[0]?.matchupPeriodId;
    return parseFantasy(league, box, period !== undefined && got === period ? period : undefined);
  }
  const base = `${BASE}/${c.season}/segments/0/leagues/${encodeURIComponent(c.leagueId)}`;
  const league = await espnGet(`${base}?view=mSettings&view=mTeam&view=mStatus`);
  const current = league.status?.currentMatchupPeriod || league.scoringPeriodId;
  const mp = period ?? current;
  const weeks = periodWeeks(league, mp);
  const week = mp === current ? league.scoringPeriodId : mp < current ? weeks[weeks.length - 1] : weeks[0];
  const box = await espnGet(
    `${base}?view=mMatchupScore&view=mBoxscore&view=mScoreboard&scoringPeriodId=${week}`,
    JSON.stringify({ schedule: { filterMatchupPeriodIds: { value: [mp] } } }),
  );
  return parseFantasy(league, box, mp);
}

/** Win chance for one side: ESPN's own number when given, else from projections. */
export function winChance(us: FantasySide, them: FantasySide): number {
  if (us.win !== null && them.win !== null && us.win + them.win > 0) return us.win / (us.win + them.win);
  const a = us.proj ?? us.pts;
  const b = them.proj ?? them.pts;
  return 1 / (1 + Math.exp((-1.7 * (a - b)) / 20));
}

/** Reads a league ID out of whatever was pasted: the number, or an ESPN league link. */
export function parseLeagueId(text: string): string | null {
  const t = text.trim();
  const m = /leagueId=(\d+)/i.exec(t) ?? /^(\d{3,12})$/.exec(t);
  return m ? m[1] : null;
}

/** Where an NFL team's game stands this week. */
export interface NflGame {
  eventId: string;
  state: 'pre' | 'in' | 'post';
  /** Live: "Q3 5:12"; done: "Final". */
  detail: string;
  /** Kickoff (ms). */
  start: number;
  away: { abbr: string; score: number };
  home: { abbr: string; score: number };
}

const ABBR_FIX: Record<string, string> = { WAS: 'WSH', JAC: 'JAX', LA: 'LAR', OAK: 'LV', SD: 'LAC', ARZ: 'ARI' };

/** This week's NFL games by team abbreviation ("KC" → its game). Teams on a bye are missing. */
export async function fetchNflWeek(nflWeek?: number): Promise<Record<string, NflGame>> {
  const res = await fetch(
    `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard${nflWeek ? `?seasontype=2&week=${nflWeek}` : ''}`,
  );
  if (!res.ok) return {};
  const data = await res.json();
  const out: Record<string, NflGame> = {};
  for (const ev of data.events ?? []) {
    const comp = ev.competitions?.[0];
    const st = comp?.status?.type ?? ev.status?.type ?? {};
    const state: NflGame['state'] = st.state === 'in' ? 'in' : st.state === 'post' && st.completed !== false ? 'post' : 'pre';
    const game: NflGame = {
      eventId: String(ev.id ?? ''),
      state,
      detail: state === 'post' ? 'Final' : String(st.shortDetail ?? st.detail ?? ''),
      start: Date.parse(comp?.date ?? ev.date ?? '') || 0,
      away: { abbr: '', score: 0 },
      home: { abbr: '', score: 0 },
    };
    for (const c of comp?.competitors ?? []) {
      const a = String(c.team?.abbreviation ?? '').toUpperCase();
      game[c.homeAway === 'home' ? 'home' : 'away'] = { abbr: ABBR_FIX[a] ?? a, score: Number(c.score) || 0 };
    }
    for (const c of comp?.competitors ?? []) {
      const a = String(c.team?.abbreviation ?? '').toUpperCase();
      if (a) out[ABBR_FIX[a] ?? a] = game;
    }
  }
  return out;
}

/** What to show for a player's game: time left, kickoff, Final or BYE. */
export function gameLabel(g: NflGame | undefined): string {
  if (!g) return 'BYE';
  if (g.state === 'post') return 'Final';
  if (g.state === 'in') return g.detail.replace(/\s*-\s*/, ' ').replace(/(\d)(st|nd|rd|th)\b/, 'Q$1').replace(/^(\d+:\d+) (Q\d)$/, '$2 $1') || 'Live';
  const d = new Date(g.start);
  if (!g.start) return g.detail;
  const day = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  return `${day} ${time}`;
}

/** A player's line from a box score, e.g. "18/27 242 pass 2TD · 4-21 rush". */
export function statLine(groups: Record<string, Record<string, string>> | undefined): string {
  if (!groups) return '';
  const n = (g: string, k: string) => Number(String(groups[g]?.[k] ?? '0').split('/')[0]) || 0;
  const td = (g: string) => (n(g, 'TD') ? ` ${n(g, 'TD')}TD` : '');
  const parts: string[] = [];
  if (groups.passing) {
    const ca = groups.passing['C/ATT'] ?? '';
    const int = n('passing', 'INT');
    parts.push(`${ca} ${n('passing', 'YDS')} pass${td('passing')}${int ? ` ${int}INT` : ''}`.trim());
  }
  if (groups.rushing) parts.push(`${n('rushing', 'CAR')}-${n('rushing', 'YDS')} rush${td('rushing')}`);
  if (groups.receiving) parts.push(`${n('receiving', 'REC')}-${n('receiving', 'YDS')} rec${td('receiving')}`);
  if (groups.kicking) {
    const fg = groups.kicking.FG;
    const xp = groups.kicking.XP;
    parts.push([fg ? `${fg} FG` : '', xp ? `${xp} XP` : ''].filter(Boolean).join(' '));
  }
  // A receiver with nothing to show crowds out a QB's or back's real line.
  const shown = parts.length > 1 ? parts.filter((x) => x !== '0-0 rec' && x !== '0-0 rush') : parts;
  return shown.filter(Boolean).join(' · ');
}

/**
 * Power ranking score: mostly how many points a team scores (the best sign of
 * a strong roster), plus its record and this week's projection.
 */
export function powerScores(w: FantasyWeek): Record<number, number> {
  const teams = Object.values(w.teams);
  const games = (t: FantasyTeam) => Math.max(1, t.wins + t.losses + t.ties);
  const ppg = teams.map((t) => t.pointsFor / games(t));
  const lo = Math.min(...ppg);
  const hi = Math.max(...ppg);
  const proj: Record<number, number> = {};
  for (const m of w.matchups) for (const s of [m.home, m.away]) proj[s.teamId] = s.proj ?? s.pts;
  const pv = Object.values(proj);
  const plo = pv.length ? Math.min(...pv) : 0;
  const phi = pv.length ? Math.max(...pv) : 0;
  const out: Record<number, number> = {};
  teams.forEach((t, i) => {
    const scoring = hi > lo ? (ppg[i] - lo) / (hi - lo) : 0.5;
    const record = (t.wins + t.ties / 2) / games(t);
    const now = proj[t.id] !== undefined && phi > plo ? (proj[t.id] - plo) / (phi - plo) : 0.5;
    out[t.id] = Math.round((scoring * 0.55 + record * 0.35 + now * 0.1) * 1000) / 10;
  });
  return out;
}

/** Latest NFL headlines from ESPN (breaking news, injuries, recaps). */
export async function fetchNflNews(): Promise<string[]> {
  const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=15');
  if (!res.ok) return [];
  const data = await res.json();
  return (data.articles ?? [])
    .filter((a: any) => a.headline && a.type !== 'Media')
    .map((a: any) => String(a.headline));
}
