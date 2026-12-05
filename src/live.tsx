import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { betChance, legChance } from './chance';
import { betGame, betMarkets, legGame } from './markets';
import { americanToDecimal, decimalToAmerican, isValidAmerican } from './odds';
import { SEASON_LONG } from './recap';
import { useStore } from './store';
import { TEAMS_BY_LEAGUE, LEAGUES } from './teamThemes';
import { Bet, GameRef, LegResult, Market, PlayerStat } from './types';

/**
 * Live game tracking from ESPN's public scoreboard/summary feeds (no key,
 * CORS-enabled). Pending bets are matched to a game, then polled while the
 * app is open so each leg can show a progress bar.
 *
 * ESPN's feed is unofficial: fine for personal use, but a version sold to
 * others should switch to a licensed stats provider (SportsDataIO,
 * Sportradar) behind the same LiveGame shape.
 */

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const LEAGUE_PATHS: Record<string, string> = {
  NFL: 'football/nfl',
  NCAAF: 'football/college-football',
  NBA: 'basketball/nba',
  WNBA: 'basketball/wnba',
  NCAAB: 'basketball/mens-college-basketball',
  MLB: 'baseball/mlb',
  NHL: 'hockey/nhl',
};
const POLL_LIVE_MS = 30_000;
const POLL_IDLE_MS = 5 * 60_000;

export interface TeamScore {
  name: string; // "Green Bay Packers"
  short: string; // "Packers"
  abbr: string; // "GB"
  score: number;
  logo?: string;
  color?: string; // team color, "#204e32"
  hasBall?: boolean;
}

export interface Play {
  text: string;
  clock: string;
  period: number;
  team?: string; // abbreviation of the team with the ball
  scoring?: boolean;
}

export interface LiveGame {
  eventId: string;
  /** Kickoff time (ms), when ESPN gives it. */
  startsAt?: number;
  state: 'pre' | 'in' | 'post';
  detail: string; // "5:29 - 2nd", "Final", "Thu 5:15 PM"
  home: TeamScore;
  away: TeamScore;
  /** normalized player name -> stat group -> label -> value */
  players: Map<string, Record<string, Record<string, string>>>;
  /** Display names as ESPN writes them, keyed like `players`. */
  playerNames: Map<string, string>;
  /** Players ruled Out on the game's injury report (normalized names). */
  outPlayers: Set<string>;
  /** Anyone else on the injury report (questionable / doubtful): may not have played. */
  doubtPlayers: Set<string>;
  /** Both teams' rosters (normalized names), loaded once the game is final. */
  rosterPlayers: Set<string>;
  /**
   * The official game-day lists (ESPN, from the teams' inactives report):
   * who dressed (played, even with zero stats) and who was inactive. Null
   * when ESPN doesn't have them; then nobody is voided on a guess.
   */
  gameDay: { played: Set<string>; dnp: Set<string> } | null;
  /** Per-quarter yards / catches from the play-by-play, keyed "c lamb" (initial + last name). */
  quarterStats: Map<string, { recYds: number[]; rushYds: number[]; receptions: number[] }>;
  league: string;
  period: number;
  /** Seconds left in the current period. */
  clockSecs: number;
  /** Home team's live win probability (0-1), when ESPN provides it. */
  homeWinPct: number | null;
  /** Sportsbook line before the game (ESPN's pick center): home spread, e.g. -3 = home favored by 3. */
  homeSpread: number | null;
  /** Sportsbook over/under before the game. */
  marketTotal: number | null;
  /** Scheduled start, ms since epoch. */
  startTime?: number;
  /** "3rd & 6 at GB 40" */
  downDistance?: string;
  /** Most recent plays, newest first. */
  plays: Play[];
  scoringPlays: Play[];
  updatedAt: number;
}

export type LegState = 'pre' | 'live' | 'hit' | 'miss' | 'push' | 'unknown';

export interface LegProgress {
  current: number | null; // the stat so far (or score margin for team bets)
  target: number | null;
  state: LegState;
  text: string; // "136 / 250", "Up 3", "Final: won by 7"
  /** "In each quarter" props: one part per quarter. */
  parts?: { label: string; value: number; state: LegState }[];
  /** The player didn't play: the books void this leg. */
  dnp?: boolean;
}

/**
 * A player prop where the player isn't in the box score. Inactive on the
 * official game-day list (or not on the game-day roster): the leg is void, as
 * the books grade it. On the active list: he played, so it counts as 0. With
 * no game-day list, it's left for you to check rather than guessed.
 */
function absentPlayer(game: LiveGame, name: string, line: number): LegProgress | null {
  const status = playerStatus(game, name);
  // Inactive on game day (or not on the game-day roster): the books void it.
  if (status === 'dnp')
    return { current: null, target: line, state: 'push', text: "Didn't play: void", dnp: true };
  if (status === 'played' || game.state !== 'post') return null; // played: counts as 0
  if (status === 'unknown')
    return { current: null, target: line, state: 'unknown', text: 'Player not found' };
  return { current: null, target: line, state: 'unknown', text: 'No stats: did he play?' };
}

// ---------- matching helpers ----------

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function teamMatches(team: TeamScore, name: string): boolean {
  const n = norm(name);
  if (!n) return false;
  // Abbreviations must be a whole word ("Minnesota Vikings" contains "ne" but
  // isn't NE). Names can be shortened from the start of a word ("Ohio St").
  const words = (x: string) => ` ${x} `;
  const startsWord = (hay: string, needle: string) => ` ${hay}`.includes(` ${needle}`);
  const abbr = norm(team.abbr);
  if (abbr && (abbr === n || words(n).includes(words(abbr)))) return true;
  return [team.name, team.short]
    .map(norm)
    .filter(Boolean)
    .some(
      (c) =>
        c === n ||
        words(n).includes(words(c)) ||
        words(c).includes(words(n)) ||
        (n.length >= 4 && startsWord(c, n)) ||
        (c.length >= 4 && startsWord(n, c)),
    );
}

export function findTeam(
  game: LiveGame,
  name: string,
): { team: TeamScore; other: TeamScore } | null {
  if (teamMatches(game.home, name)) return { team: game.home, other: game.away };
  if (teamMatches(game.away, name)) return { team: game.away, other: game.home };
  return null;
}

// ---------- ESPN fetchers ----------

function toTeam(c: any): TeamScore {
  const logo = c.team?.logos?.[0]?.href ?? c.team?.logo;
  return {
    name: c.team?.displayName ?? '',
    short: c.team?.shortDisplayName ?? c.team?.name ?? '',
    abbr: c.team?.abbreviation ?? '',
    score: Number(c.score ?? 0) || 0,
    logo: logo || undefined,
    color: c.team?.color ? `#${c.team.color}` : undefined,
    hasBall: c.possession === true,
  };
}

function toPlay(p: any, scoring = false): Play {
  return {
    text: String(p.text ?? p.shortText ?? '').trim(),
    clock: p.clock?.displayValue ?? '',
    period: Number(p.period?.number ?? 0),
    team: p.team?.abbreviation,
    scoring: scoring || !!p.scoringPlay,
  };
}

function clockToSecs(display: string | undefined): number {
  const m = /^(\d+):(\d{2})/.exec(display ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function ymd(iso: string, addDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + addDays);
  return `${dt.getFullYear()}${`${dt.getMonth() + 1}`.padStart(2, '0')}${`${dt.getDate()}`.padStart(2, '0')}`;
}

async function getJSON(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Finds the ESPN event id for a game, looking on the bet date and the next two days. */
const scoreboards = new Map<string, { at: number; data: any }>();

async function scoreboard(path: string, date: string): Promise<any> {
  // College scoreboards only list ranked teams unless asked for every game.
  const all = path.includes('college-football')
    ? '&groups=80&limit=300'
    : path.includes('college-basketball')
      ? '&groups=50&limit=400'
      : '';
  const url = `${ESPN}/${path}/scoreboard?dates=${date}${all}`;
  const hit = scoreboards.get(url);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.data;
  const data = await getJSON(url);
  scoreboards.set(url, { at: Date.now(), data });
  return data;
}

/**
 * Finds the ESPN event for a game from the bet date through the next two
 * weeks (parlays often span several days). Both teams must match when both are
 * known; with only one team, its next game is used.
 */
/**
 * A player who isn't in the game a leg was matched to (a wrong match): find
 * the game he did play in, among that day's games (and the days next to it).
 * Returns the event id, or null.
 */
const playerGameCache = new Map<string, Promise<string | null>>();
export function findPlayersGame(league: string, aroundMs: number, name: string): Promise<string | null> {
  const path = LEAGUE_PATHS[league.toUpperCase()];
  if (!path || !name) return Promise.resolve(null);
  const d = new Date(aroundMs);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const key = `${league}|${day}|${norm(name)}`;
  const hit = playerGameCache.get(key);
  if (hit) return hit;
  const job = (async () => {
    for (const off of [0, -1, 1]) {
      const sb = await scoreboard(path, ymd(day, off));
      for (const ev of sb.events ?? []) {
        if (state(ev.competitions?.[0]?.status?.type ?? ev.status?.type) === 'pre') continue;
        const g = await fetchLiveGame(league, String(ev.id)).catch(() => null);
        if (g && findPlayerKey(g, name)) return String(ev.id);
      }
    }
    return null;
  })().catch(() => null);
  playerGameCache.set(key, job);
  return job;
}

export async function findEventId(
  game: GameRef,
  betDate: string,
  dateGuessed = false,
): Promise<string | null> {
  const path = LEAGUE_PATHS[game.league.toUpperCase()];
  if (!path || (!game.away && !game.home)) return null;
  // The slip printed this game's date ("Event Time"): look there (and the
  // days either side, for late games and time zones) before anything else.
  if (game.date && /^\d{4}-\d{2}-\d{2}$/.test(game.date)) {
    for (const off of [0, 1, -1]) {
      const data = await scoreboard(path, ymd(game.date, off));
      for (const ev of data.events ?? []) {
        const teams = (ev.competitions?.[0]?.competitors ?? []).map(toTeam);
        const ok = (name: string) => !name || teams.some((t: TeamScore) => teamMatches(t, name));
        if (ok(game.away) && ok(game.home)) return String(ev.id);
      }
    }
  }
  // No date on the slip (often a ticket uploaded after the game): take the
  // game nearest that day, looking back a week as well as ahead.
  const offsets = dateGuessed
    ? [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, -1];
  const days = offsets.map((o) => ymd(betDate, o));
  // Backup when nothing turns up (a misread date, or a bet placed weeks
  // early): both teams' game within a week of today, never before the bet date.
  if (game.away && game.home) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const placed = ymd(betDate, 0);
    for (const o of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7]) {
      const day = ymd(today, o);
      if (day >= placed && !days.includes(day)) days.push(day);
    }
  }
  for (const day of days) {
    const data = await scoreboard(path, day);
    for (const ev of data.events ?? []) {
      const teams = (ev.competitions?.[0]?.competitors ?? []).map(toTeam);
      const ok = (name: string) => !name || teams.some((t: TeamScore) => teamMatches(t, name));
      if (ok(game.away) && ok(game.home)) return String(ev.id);
    }
  }
  return null;
}

type Roster = { names: string[]; byId: Map<string, string>; display: Map<string, string> };
const rosters = new Map<string, Promise<Roster>>(); // "path|teamId" -> normalized names

/** A team's roster (normalized names, and by ESPN player id), fetched once per session. */
function teamRoster(path: string, teamId: string): Promise<Roster> {
  if (!teamId) return Promise.resolve({ names: [], byId: new Map(), display: new Map() });
  const k = `${path}|${teamId}`;
  if (!rosters.has(k)) {
    rosters.set(
      k,
      getJSON(`${ESPN}/${path}/teams/${teamId}/roster`)
        .then((d: any) => {
          // Football groups players by unit; other sports list them flat.
          const people: any[] = (d.athletes ?? []).flatMap((a: any) => (a.items ? a.items : [a]));
          const byId = new Map<string, string>();
          const display = new Map<string, string>();
          for (const a of people) {
            const full = String(a.fullName ?? a.displayName ?? '');
            const n = norm(full);
            if (n && a.id) byId.set(String(a.id), n);
            if (n) display.set(n, full);
          }
          return { names: [...display.keys()], byId, display };
        })
        .catch(() => {
          rosters.delete(k);
          return { names: [], byId: new Map<string, string>(), display: new Map<string, string>() };
        }),
    );
  }
  return rosters.get(k)!;
}

const CORE = 'https://sports.core.api.espn.com/v2/sports';
const gameDayCache = new Map<string, { at: number; data: Promise<any> }>();

/**
 * One team's official game-day roster for a game: every player who dressed,
 * with didNotPlay marking the inactives. Kept for good once the game is final.
 */
function gameDayRoster(path: string, eventId: string, teamId: string, final: boolean): Promise<any> {
  const [sport, league] = path.split('/');
  const url = `${CORE}/${sport}/leagues/${league}/events/${eventId}/competitions/${eventId}/competitors/${teamId}/roster`;
  const hit = gameDayCache.get(url);
  if (hit && (final || Date.now() - hit.at < 5 * 60_000)) return hit.data;
  const data = getJSON(url).catch(() => {
    gameDayCache.delete(url);
    return null;
  });
  gameDayCache.set(url, { at: Date.now(), data });
  return data;
}

/** Injury statuses that mean the player sits out. */
const OUT_STATUS = /\bout\b|inactive|injured reserve|\bir\b|suspend|did not play/i;

/** Whether a name is in a set of normalized names: full name, or a unique last name. */
function nameIn(names: Set<string>, name: string): boolean {
  const k = norm(name);
  if (!k) return false;
  if (names.has(k)) return true;
  const last = k.split(' ').pop()!;
  const words = k.split(' ');
  const hits = [...names].filter(
    (n) => n.endsWith(` ${last}`) && (words.length === 1 || n.startsWith(words[0][0])),
  );
  return hits.length === 1;
}

/**
 * Did this player take part in the game?
 * - 'box': has a line in the box score
 * - 'played': on the official game-day active list with no stats: he played
 *   and got nothing (counts as 0)
 * - 'dnp': inactive on game day, or not on the game-day roster at all
 *   (injured reserve, suspended): didn't play, so the books void the leg
 * - 'zero': no game-day list from ESPN; on the roster with no stats (can't tell)
 * - 'unknown': name not found anywhere (maybe misspelled): left for you to decide
 * Someone hurt during the game was active, so he's never 'dnp'.
 */
export function playerStatus(
  game: LiveGame,
  name: string,
): 'box' | 'played' | 'dnp' | 'zero' | 'unknown' {
  if (findPlayerKey(game, name)) return 'box';
  if (game.gameDay) {
    if (nameIn(game.gameDay.dnp, name)) return 'dnp';
    if (nameIn(game.gameDay.played, name)) return 'played';
    if (nameIn(game.rosterPlayers, name)) return 'dnp';
    return 'unknown';
  }
  if (nameIn(game.rosterPlayers, name) || nameIn(game.outPlayers, name)) return 'zero';
  return 'unknown';
}

/** "C.Lamb" / "A.St. Brown" -> "c lamb" / "a st brown"; "CeeDee Lamb" -> "c lamb". */
function shortKey(name: string): string {
  const abbr = /^([A-Za-z])[a-z]?\.\s?(.+)$/.exec(name.trim());
  if (abbr) return `${abbr[1].toLowerCase()} ${norm(abbr[2])}`;
  const words = norm(name).split(' ');
  return words.length > 1 ? `${words[0][0]} ${words.slice(1).join(' ')}` : words[0] ?? '';
}

const PLAYER_ABBR = "[A-Z][a-z]?\\.\\s?[A-Z][\\w'.\\-]*(?: [A-Z][\\w'\\-]*)?";
const RECEIVER = new RegExp(`pass (?:[a-z]+ )*to (${PLAYER_ABBR}?)(?= (?:to|for|ran|pushed|at|out)\\b|[.,(])`);
// The runner is the name right before the run ("B.Corum up the middle", "J.Love scrambles"),
// not whoever a note before it mentions ("D.Quessenberry reported in as eligible.").
const RUSHER = new RegExp(
  `(${PLAYER_ABBR}?) (?=up the middle|(?:left|right) (?:end|tackle|guard)|scrambles|kneels|rushe?d?\\b|to the|for )`,
);

/**
 * Totals each player's receiving yards, rushing yards and catches by quarter
 * from the play-by-play (the box score only has full-game totals).
 */
function quarterStatsFrom(data: any) {
  const out = new Map<string, { recYds: number[]; rushYds: number[]; receptions: number[] }>();
  const plays: any[] = [
    ...(data.drives?.previous ?? []).flatMap((d: any) => d.plays ?? []),
    ...(data.drives?.current?.plays ?? []),
  ];
  const seen = new Set<string>();
  const add = (name: string, stat: 'recYds' | 'rushYds' | 'receptions', q: number, n: number) => {
    const k = shortKey(name);
    const row = out.get(k) ?? { recYds: [0, 0, 0, 0, 0], rushYds: [0, 0, 0, 0, 0], receptions: [0, 0, 0, 0, 0] };
    row[stat][Math.min(q, 5) - 1] += n;
    out.set(k, row);
  };
  for (const p of plays) {
    if (!p || seen.has(String(p.id))) continue;
    seen.add(String(p.id));
    const text = String(p.text ?? '');
    const type = String(p.type?.text ?? '');
    const q = Number(p.period?.number ?? 0);
    if (!q || /no play|nullified/i.test(text)) continue;
    // Penalty plays fold the penalty into the play's yardage; use the gain as written.
    const written = /for (-?\d+) yards?|for (no gain)/.exec(text);
    const yards = p.isPenalty && written
      ? written[2]
        ? 0
        : Number(written[1])
      : Number(p.statYardage ?? 0) || 0;
    if (/pass reception|passing touchdown/i.test(type)) {
      const who = RECEIVER.exec(text)?.[1];
      if (who) {
        add(who, 'recYds', q, yards);
        add(who, 'receptions', q, 1);
      }
    } else if (/^rush|rushing touchdown/i.test(type)) {
      const who = RUSHER.exec(text)?.[1];
      if (who) add(who, 'rushYds', q, yards);
    }
  }
  return out;
}

export async function fetchLiveGame(league: string, eventId: string): Promise<LiveGame> {
  const path = LEAGUE_PATHS[league.toUpperCase()];
  const data = await getJSON(`${ESPN}/${path}/summary?event=${eventId}`);
  const comp = data.header?.competitions?.[0];
  const status = comp?.status?.type ?? {};
  const comps = comp?.competitors ?? [];
  // Who was ruled out, and (for a final game) who was on each team: a player
  // missing from the box score either didn't play or played and got nothing.
  const outPlayers = new Set<string>();
  const doubtPlayers = new Set<string>();
  for (const t of data.injuries ?? [])
    for (const i of t.injuries ?? []) {
      const who = norm(i.athlete?.displayName ?? '');
      if (!who) continue;
      if (OUT_STATUS.test(String(i.status ?? ''))) outPlayers.add(who);
      else doubtPlayers.add(who);
    }
  const rosterPlayers = new Set<string>();
  let gameDay: LiveGame['gameDay'] = null;
  const phase = state(comp?.status?.type ?? {});
  if (phase !== 'pre') {
    const played = new Set<string>();
    const dnp = new Set<string>();
    let complete = comps.length > 0;
    for (const c of comps) {
      const teamId = String(c.team?.id ?? '');
      const r = await teamRoster(path, teamId);
      if (phase === 'post') for (const name of r.names) rosterPlayers.add(name);
      const day = await gameDayRoster(path, String(eventId), teamId, phase === 'post');
      if (!day?.entries?.length) {
        complete = false;
        continue;
      }
      for (const e of day.entries) {
        const name = r.byId.get(String(e.playerId));
        if (name) (e.didNotPlay ? dnp : played).add(name);
      }
    }
    if (complete && (played.size || dnp.size)) gameDay = { played, dnp };
    if (gameDay && phase !== 'post') for (const c of comps) {
      for (const name of (await teamRoster(path, String(c.team?.id ?? ''))).names) rosterPlayers.add(name);
    }
  }
  const home = toTeam(comps.find((c: any) => c.homeAway === 'home') ?? {});
  const away = toTeam(comps.find((c: any) => c.homeAway === 'away') ?? {});

  const players: LiveGame['players'] = new Map();
  const playerNames = new Map<string, string>();
  for (const team of data.boxscore?.players ?? []) {
    for (const group of team.statistics ?? []) {
      const groupName = String(group.name ?? 'stats');
      const labels: string[] = group.labels ?? group.names ?? [];
      for (const a of group.athletes ?? []) {
        const key = norm(a.athlete?.displayName ?? '');
        if (!key) continue;
        const entry = players.get(key) ?? {};
        const row: Record<string, string> = {};
        labels.forEach((label, i) => (row[label.toUpperCase()] = String(a.stats?.[i] ?? '')));
        entry[groupName] = row;
        players.set(key, entry);
        playerNames.set(key, a.athlete?.displayName ?? key);
        // Also index by "first-initial last" so "M. Stafford" style names match.
        const parts = key.split(' ');
        if (parts.length > 1) players.set(`${parts[0][0]} ${parts.slice(1).join(' ')}`, entry);
      }
    }
  }

  // Recent plays: football has drives; other sports list plays directly.
  const drivePlays: any[] = data.drives?.current?.plays ?? [];
  const flatPlays: any[] = data.plays ?? [];
  const recent = (drivePlays.length ? drivePlays : flatPlays)
    .filter((p) => p?.text)
    .slice(-8)
    .reverse()
    .map((p) => toPlay(p));
  const lastPlay = drivePlays[drivePlays.length - 1];
  const line = (data.pickcenter ?? []).find((p: any) => Number.isFinite(Number(p?.spread)));
  const ou = (data.pickcenter ?? []).find((p: any) => Number.isFinite(Number(p?.overUnder)));
  const wp: any[] = data.winprobability ?? [];
  const homeWinPct = wp.length ? Number(wp[wp.length - 1].homeWinPercentage) : NaN;

  // Possession isn't always on the header competitors; fall back to the drive.
  const driveTeam = data.drives?.current?.team?.abbreviation;
  if (state(status) === 'in' && !home.hasBall && !away.hasBall && driveTeam) {
    if (driveTeam === home.abbr) home.hasBall = true;
    else if (driveTeam === away.abbr) away.hasBall = true;
  }
  if (state(status) !== 'in') home.hasBall = away.hasBall = false;

  return {
    eventId,
    startsAt: Date.parse(comp?.date ?? '') || undefined,
    state: state(status),
    detail: status.shortDetail ?? status.detail ?? '',
    home,
    away,
    players,
    playerNames,
    outPlayers,
    doubtPlayers,
    rosterPlayers,
    gameDay,
    quarterStats: quarterStatsFrom(data),
    league: league.toUpperCase(),
    period: Number(comp?.status?.period ?? 0),
    clockSecs: clockToSecs(comp?.status?.displayClock),
    homeWinPct: Number.isFinite(homeWinPct) ? homeWinPct : null,
    startTime: comp?.date ? Date.parse(comp.date) || undefined : undefined,
    homeSpread: line ? Number(line.spread) : null,
    marketTotal: ou ? Number(ou.overUnder) : null,
    downDistance: state(status) === 'in' ? lastPlay?.end?.downDistanceText || undefined : undefined,
    plays: recent,
    scoringPlays: (data.scoringPlays ?? []).map((p: any) => toPlay(p, true)).reverse(),
    updatedAt: Date.now(),
  };
}

/**
 * Game state. Only a completed game is final: ESPN also marks postponed and
 * cancelled games "post", and those must never settle a ticket.
 */
const state = (status: any): LiveGame['state'] => {
  const s = (status?.state as LiveGame['state']) ?? 'pre';
  if (s === 'post' && status?.completed === false) return 'pre';
  return s;
};

// ---------- grading ----------

const num = (v: string | undefined) => {
  if (!v) return 0;
  const first = v.split(/[/-]/)[0]; // "9/14" or "3-7" -> made count
  const n = Number(first);
  return Number.isFinite(n) ? n : 0;
};

function statValue(stats: Record<string, Record<string, string>> | undefined, stat: PlayerStat) {
  if (!stats) return 0;
  const g = (group: string, label: string) => num(stats[group]?.[label]);
  // Basketball box scores use a single group; find it whatever its name.
  const any = (label: string) => {
    for (const row of Object.values(stats)) if (row[label] !== undefined) return num(row[label]);
    return 0;
  };
  // Hockey box scores split skaters into forwards / defense / goalies.
  const hockey = !!(stats.forwards || stats.defenses || stats.skaters || stats.goalies);
  switch (stat) {
    case 'passYds':
      return g('passing', 'YDS');
    case 'rushYds':
      return g('rushing', 'YDS');
    case 'recYds':
      return g('receiving', 'YDS');
    case 'receptions':
      return g('receiving', 'REC');
    case 'passRushYds':
      return g('passing', 'YDS') + g('rushing', 'YDS');
    case 'rushRecYds':
      return g('rushing', 'YDS') + g('receiving', 'YDS');
    case 'passTd':
      return g('passing', 'TD');
    case 'anyTd':
      // Scoring touchdowns: rushing, receiving, defensive (pick-six, fumble
      // return) and kick / punt returns. A QB's passing TDs don't count.
      return (
        g('rushing', 'TD') +
        g('receiving', 'TD') +
        Math.max(g('defensive', 'TD'), g('interceptions', 'TD')) +
        g('kickReturns', 'TD') +
        g('puntReturns', 'TD')
      );
    case 'fgMade':
      return g('kicking', 'FG');
    case 'points':
      return hockey ? any('G') + any('A') : any('PTS');
    case 'rebounds':
      return any('REB');
    case 'assists':
      return hockey ? any('A') : any('AST');
    case 'threes':
      return any('3PT');
    case 'pra':
      return any('PTS') + any('REB') + any('AST');
    case 'passCompletions':
      return g('passing', 'C/ATT'); // "13/22" -> 13
    case 'passAttempts':
      return num(stats.passing?.['C/ATT']?.split('/')[1]);
    case 'rushAttempts':
      return g('rushing', 'CAR');
    case 'interceptions':
      return g('passing', 'INT');
    case 'steals':
      return any('STL');
    case 'blocks':
      return any('BLK');
    case 'sacks': {
      // A defender's sacks (half sacks count, e.g. "1.5"); for a quarterback
      // with no defensive line, the sacks he took ("3-23" -> 3).
      const def = stats.defensive?.SACKS;
      return def !== undefined ? Number(def) || 0 : g('passing', 'SACKS');
    }
    case 'tackles':
      return g('defensive', 'TOT');
    case 'soloTackles':
      return g('defensive', 'SOLO');
    case 'kickingPoints':
      return g('kicking', 'PTS');
    case 'ptsReb':
      return any('PTS') + any('REB');
    case 'ptsAst':
      return any('PTS') + any('AST');
    case 'rebAst':
      return any('REB') + any('AST');
    case 'stealsBlocks':
      return any('STL') + any('BLK');
    case 'turnovers':
      return any('TO');
    case 'goals':
      return any('G');
    case 'shotsOnGoal':
      return any('S'); // NHL "S" = shots on goal ("SOG" there means shootout goals)
    case 'saves':
      return g('goalies', 'SV');
    case 'blockedShots':
      return any('BS');
  }
}

/**
 * The box-score key for a player as written on a ticket: full name, "J. Smith",
 * or just a last name ("Gibbs", "St. Brown") when only one player matches.
 */
export function findPlayerKey(game: LiveGame, name: string): string | undefined {
  const k = norm(name);
  if (!k) return undefined;
  if (game.players.has(k) && game.playerNames.has(k)) return k;
  const words = k.split(' ');
  if (words.length > 1) {
    const initial = `${words[0][0]} ${words.slice(1).join(' ')}`;
    if (game.players.has(initial)) {
      const full = [...game.playerNames.keys()].find((key) => game.players.get(key) === game.players.get(initial));
      if (full) return full;
    }
  }
  return matchName([...game.playerNames.keys()], k);
}

/**
 * The one name in a list (normalized names) that a typed / scanned name
 * means: full name, a unique last name with the same first initial, or a
 * last name one or two letters off (a misread). Undefined if none or several.
 */
export function matchName(names: string[], name: string): string | undefined {
  const k = norm(name);
  if (!k) return undefined;
  if (names.includes(k)) return k;
  const words = k.split(' ');
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const tail = words.slice(-n).join(' ');
    // Matching on the last name only: the first initial has to match too, so
    // "Josh Allen" never picks up Cyrus Allen.
    const initial = words.length > n ? words[0][0] : '';
    const hits = names.filter(
      (key) => (key === tail || key.endsWith(` ${tail}`)) && (!initial || key === tail || key[0] === initial),
    );
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) break;
  }
  // A misread name ("Konata Mumfield" for Mumpfield): same first name (or
  // initial) and a last name one or two letters off, when only one player fits.
  if (words.length > 1) {
    const last = words.slice(1).join(' ');
    const close = names.filter((key) => {
      const kw = key.split(' ');
      if (kw.length < 2) return false;
      const sameFirst = kw[0] === words[0] || (words[0].length === 1 && kw[0][0] === words[0]);
      const kLast = kw.slice(1).join(' ');
      return sameFirst && last.length >= 4 && editDistance(kLast, last) <= (last.length >= 7 ? 2 : 1);
    });
    if (close.length === 1) return close[0];
  }
  return undefined;
}

/** Letters to add, drop or change to turn one word into another. */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export function gradeMarket(market: Market | undefined, game: LiveGame | undefined): LegProgress {
  if (!market) return { current: null, target: null, state: 'unknown', text: '' };
  // You voided it: dropped from the ticket, like a push.
  if (market.kind === 'void') return { current: null, target: null, state: 'push', text: 'Void' };
  if (!game) {
    const target = market.kind === 'player' ? market.line : null;
    return { current: null, target, state: 'pre', text: 'Game not found yet' };
  }
  const final = game.state === 'post';
  const started = game.state !== 'pre';

  if (market.kind === 'player' && market.periods) {
    // "In each quarter": every quarter has to reach the line on its own.
    const row = game.quarterStats.get(shortKey(market.player));
    if (!row && started && !findPlayerKey(game, market.player)) {
      const absent = absentPlayer(game, market.player, market.line);
      if (absent) return absent;
    }
    const valueIn = (q: number) => {
      if (!row) return 0;
      const i = q - 1;
      if (market.stat === 'recYds') return row.recYds[i];
      if (market.stat === 'rushYds') return row.rushYds[i];
      if (market.stat === 'rushRecYds') return row.recYds[i] + row.rushYds[i];
      return row.receptions[i];
    };
    const parts = market.periods.map((q) => {
      const value = game.state === 'pre' ? 0 : valueIn(q);
      const over = final || game.period > q; // that quarter is finished
      const now = game.state === 'in' && game.period === q;
      // A quarter only counts once it's over: yards can still go backwards.
      const state: LegState = over
        ? value >= market.line
          ? 'hit'
          : 'miss'
        : now
          ? 'live'
          : 'pre';
      return { label: `Q${q}`, value, state };
    });
    const state: LegState = parts.some((x) => x.state === 'miss')
      ? 'miss'
      : parts.every((x) => x.state === 'hit')
        ? 'hit'
        : game.state === 'pre'
          ? 'pre'
          : 'live';
    const done = parts.filter((x) => x.state === 'hit').length;
    return {
      current: done,
      target: parts.length,
      state,
      text: parts.map((x) => `${x.label} ${x.state === 'pre' ? '–' : x.value}`).join(' · '),
      parts,
    };
  }

  if (market.kind === 'player') {
    const key = findPlayerKey(game, market.player);
    // A name the app can't find anywhere in the game (box score, roster,
    // injury report) is never graded as a miss: it's left for you to check.
    if (!key && started) {
      const absent = absentPlayer(game, market.player, market.line);
      if (absent) return absent;
    }
    // Not in the box score counts as 0. If he was inactive, mark the leg void
    // on the ticket (Bet details) and it's dropped instead.
    const stats = key ? game.players.get(key) : undefined;
    const current = started ? statValue(stats, market.stat) : 0;
    const push = final && market.pushAt !== undefined && current === market.pushAt;
    if (market.under) {
      // An under is lost the moment the player passes the line; won at the final.
      const over = current >= market.line;
      return {
        current,
        target: market.line,
        state: over ? 'miss' : push ? 'push' : final ? 'hit' : started ? 'live' : 'pre',
        text: `${current} (under ${market.pushAt ?? market.line - 0.5})`,
      };
    }
    const hit = current >= market.line;
    return {
      current,
      target: market.line,
      state: hit ? 'hit' : push ? 'push' : final ? 'miss' : started ? 'live' : 'pre',
      text: `${current} / ${market.line}`,
    };
  }

  if (market.kind === 'total') {
    let total = game.home.score + game.away.score;
    if (market.team) {
      const side = findTeam(game, market.team);
      if (!side) return { current: null, target: null, state: 'unknown', text: 'Team not found' };
      total = side.team.score;
    }
    const over = total > market.line;
    const under = total < market.line;
    const state: LegState =
      market.side === 'over' && over
        ? 'hit' // can't go back down
        : market.side === 'under' && over
          ? 'miss' // already past the number
          : final
            ? total === market.line
              ? 'push'
              : (market.side === 'over' ? over : under)
                ? 'hit'
                : 'miss'
            : started
              ? 'live'
              : 'pre';
    return {
      current: total,
      target: market.line,
      state,
      text: `${total} pts / ${market.side === 'over' ? 'o' : 'u'}${market.line}`,
    };
  }

  const found = findTeam(game, market.team);
  if (!found) return { current: null, target: null, state: 'unknown', text: 'Team not found' };
  const margin = found.team.score - found.other.score;
  const needed = market.kind === 'spread' ? -market.line : 0; // must win by more than this
  const covering = margin > needed;
  const lead = margin === 0 ? 'Tied' : margin > 0 ? `Up ${margin}` : `Down ${Math.abs(margin)}`;
  // Landing exactly on the number is a push (that leg is voided), not a loss.
  const push = margin === needed;
  return {
    current: margin,
    target: needed,
    state: final ? (push ? 'push' : covering ? 'hit' : 'miss') : started ? 'live' : 'pre',
    text: final ? `Final: ${lead.toLowerCase()}` : started ? lead : 'Not started',
  };
}

/** True when the team in a team market is currently ahead/covering (for bar color). */
export function isCovering(p: LegProgress, market?: Market): boolean {
  if (!market || market.kind === 'player' || market.kind === 'total') return false;
  return p.current !== null && p.target !== null && p.current > p.target;
}

// ---------- auto-settle ----------

export type SettleDecision =
  | { status: 'won' | 'lost' | 'push'; toWin?: number }
  | { review: string }
  | null;

/**
 * Decides a pending ticket from final stats, leg by leg (each leg may be on a
 * different game): a leg that clearly missed in a final game loses the ticket
 * right away; once every leg's game is final and every leg hit, it's won. A
 * missed player prop where the player has no stats at all is left for review
 * (books usually void legs for players who didn't play), as is any leg the app
 * can't grade.
 */
/**
 * When a ticket was decided: about when its last game ended (kickoff + 3.5
 * hours, never later than now), so a ticket graded after the fact lands on
 * its game day, not the day the app got to it.
 */
export function decidedAt(legGames: (LiveGame | undefined)[]): number | undefined {
  const starts = legGames.filter((g) => g?.state === 'post' && g.startsAt).map((g) => g!.startsAt!);
  if (!starts.length) return undefined;
  return Math.min(Date.now(), Math.max(...starts) + 3.5 * 3600_000);
}

export function autoSettle(bet: Bet, legGames: (LiveGame | undefined)[]): SettleDecision {
  if (bet.status !== 'pending' || !legGames.some(Boolean)) return null;
  const legs = betMarkets(bet);
  let missed = false;
  let allFinal = true;
  let ungradeable = false;
  let noStats: string | null = null;
  const pushed: number[] = [];
  const pushedNotDnp: number[] = []; // landed on the number (not a player who sat out)
  legs.forEach((l, i) => {
    const game = legGames[i];
    if (l.market?.kind === 'void') {
      pushed.push(i);
      return;
    }
    if (!l.market) {
      ungradeable = true;
      if (!game || game.state !== 'post') allFinal = false;
      return;
    }
    if (!game) {
      allFinal = false;
      return;
    }
    const p = gradeMarket(l.market, game);
    // A leg can be lost before its game ends (an under passed, for example).
    if (p.state === 'miss' && game.state !== 'post' && !(l.market.kind === 'player' && !l.market.under)) {
      missed = true;
      return;
    }
    if (game.state !== 'post') {
      allFinal = false;
      return;
    }
    // No stats and not ruled out: did he play? Ask rather than guess.
    if (p.state === 'unknown' && l.market.kind === 'player' && p.text.startsWith('No stats'))
      noStats = l.market.player;
    else if (p.state === 'unknown') ungradeable = true;
    else if (p.state === 'miss') missed = true;
    else if (p.state === 'push') {
      pushed.push(i);
      if (!p.dnp) pushedNotDnp.push(i);
    }
  });
  if (missed) return { status: 'lost' }; // one leg lost: the parlay is dead
  if (!allFinal) return null;
  if (noStats) {
    return {
      review: `Final — ${noStats} has no stats in the box score. If he didn't play, the book voids that leg: open Bet details → Edit bet and void it. If he played, that leg missed.`,
    };
  }
  if (ungradeable)
    return { review: "Final — some legs can't be graded automatically. Mark it Won or Lost." };
  if (pushed.length === legs.length) return { status: 'push' };
  if (pushed.length && legs.length > 1) {
    // Same-game parlays follow each book's own rule (docs/GRADING_RULES.md):
    // BetMGM and ESPN BET / theScore void the whole ticket; DraftKings drops a
    // leg for a player who didn't play but voids the ticket for any other void.
    const ids = legGames.map((g) => g?.eventId);
    const sameGame = ids.every((id) => id && id === ids[0]);
    const book = (bet.operator || bet.book || '').toLowerCase();
    if (sameGame) {
      if (/betmgm|\bmgm\b|espn|thescore/.test(book)) return { status: 'push' };
      if (/draft\s*kings|^dk$/.test(book) && pushedNotDnp.length) return { status: 'push' };
    }
  }
  if (pushed.length) {
    // Books drop a pushed leg and pay the rest at the remaining legs' odds.
    const rest = (bet.legs ?? []).filter((_, i) => !pushed.includes(i)).map((l) => l.odds);
    if (bet.legs?.length && rest.every((o) => o !== null && isValidAmerican(o))) {
      const dec = rest.reduce<number>((acc, o) => acc * americanToDecimal(o as number), 1);
      return { status: 'won', toWin: Math.round(bet.stake * (dec - 1) * 100) / 100 };
    }
    return {
      review: `Final — every leg hit except ${pushed.length} that ${pushed.length === 1 ? 'was' : 'were'} voided or pushed (a player who didn't play is voided). The book drops ${pushed.length === 1 ? 'that leg' : 'those legs'} and pays the rest at lower odds: mark it Won and enter what it paid.`,
    };
  }
  return { status: 'won' };
}

/**
 * How each leg finished, for legs whose game is final. Used to keep a record
 * of every leg after the ticket is decided (a busted parlay still shows which
 * legs hit). 'void' = a player with no recorded stats.
 */
export function gradeLegs(
  bet: Bet,
  legGames: (LiveGame | undefined)[],
): (LegResult | undefined)[] {
  return betMarkets(bet).map((l, i) => {
    const game = legGames[i];
    if (!game || game.state !== 'post' || !l.market) return undefined;
    const p = gradeMarket(l.market, game);
    if (l.market.kind === 'void' || p.dnp) return 'void';
    if (p.state === 'hit') return 'hit';
    if (p.state === 'push') return 'push';
    if (p.state !== 'miss') return undefined;
    return 'miss';
  });
}

/** Settled tickets whose legs are still being checked for the record. */
const LEG_CHECK_DAYS = 14;
function needsLegCheck(b: Bet): boolean {
  if (b.status === 'pending') return false;
  const age = (Date.now() - new Date(b.date + 'T12:00:00').getTime()) / 86400000;
  if (age > LEG_CHECK_DAYS) return false;
  // Graded by the app: keep re-checking, so a wrong call gets corrected.
  if (b.settledBy === 'auto') return true;
  if (!b.legs?.length) return false;
  return !b.legs.every((l) => l.result);
}

// ---------- which game each leg is on ----------

/**
 * The game for every leg of a bet. Single-game tickets share the bet's game;
 * multi-game parlays use each leg's own game (stored from a scan, or read from
 * the leg text, e.g. "Denver Broncos ML at Pittsburgh Steelers").
 */
export function betLegRefs(bet: Bet): (GameRef | undefined)[] {
  const markets = betMarkets(bet);
  const whole = withLeague(unpinIfWrongDay(betGame(bet)));
  return markets.map((m, i) => {
    const stored = withLeague(unpinIfWrongDay(bet.legs?.[i]?.game));
    // A leg's own game only when it names both teams; otherwise the ticket's game.
    if (stored && stored.away && stored.home) return stored;
    const fromLeg = withLeague(legGame(m.label, m.market, bet.sport));
    if (fromLeg && fromLeg.away && fromLeg.home) return fromLeg; // leg names its own game
    return whole ?? stored ?? fromLeg;
  });
}

/**
 * A game whose league isn't one ESPN knows by that name ("Football", "Pro
 * Football", "Other"): work it out from the sport word, else from the teams.
 */
/**
 * A leg matched to a game on a different day than the slip printed (e.g. last
 * week's game, from a misread placed date): forget that match so the right
 * game is found again.
 */
function unpinIfWrongDay(g: GameRef | undefined): GameRef | undefined {
  if (!g?.eventId || !g.date || !g.startsAt) return g;
  const [y, m, d] = g.date.split('-').map(Number);
  const printed = new Date(y, m - 1, d, 12).getTime();
  if (Math.abs(g.startsAt - printed) <= 36 * 3600_000) return g;
  const { eventId: _e, startsAt: _s, ...rest } = g;
  return rest;
}

/** Is this one of the pro league's teams (by full name, abbreviation or nickname)? */
function proTeam(lg: (typeof LEAGUES)[number], name: string): boolean {
  const n = norm(name);
  return TEAMS_BY_LEAGUE[lg].some((t) => {
    const full = norm(t.name);
    const nick = full.split(' ').pop()!;
    return n === full || n === norm(t.abbr) || ` ${n} `.includes(` ${nick} `);
  });
}

/**
 * Slips print "Football" for the NFL and college alike (Caesars), and a reader
 * can call a college game "NFL": when none of the named teams is an NFL / NBA
 * team, it's the college game (Miami Hurricanes, Indiana Hoosiers…).
 */
function collegeIfNotPro(g: GameRef): GameRef {
  const L = g.league?.toUpperCase?.();
  const named = [g.away, g.home].filter(Boolean);
  if (!named.length) return g;
  if (L === 'NFL' && !named.some((n) => proTeam('NFL', n))) return { ...g, league: 'NCAAF' };
  if (L === 'NBA' && !named.some((n) => proTeam('NBA', n))) return { ...g, league: 'NCAAB' };
  return g;
}

function withLeague(g0: GameRef | undefined): GameRef | undefined {
  if (!g0) return g0;
  const g = collegeIfNotPro(g0);
  if (LEAGUE_PATHS[g.league?.toUpperCase?.() ?? '']) return g;
  const sport = String(g.league ?? '').toLowerCase();
  const word = /college|ncaa/.test(sport)
    ? /basket/.test(sport) ? 'NCAAB' : /foot/.test(sport) ? 'NCAAF' : ''
    : /foot/.test(sport) ? 'NFL'
    : /basket/.test(sport) ? 'NBA'
    : /base/.test(sport) ? 'MLB'
    : /hockey/.test(sport) ? 'NHL'
    : '';
  if (word) return collegeIfNotPro({ ...g, league: word });
  // By team: the one league both named teams play in.
  const hits = LEAGUES.filter((lg) =>
    [g.away, g.home]
      .filter(Boolean)
      .every((name) =>
        TEAMS_BY_LEAGUE[lg].some((t) => {
          const n = norm(name);
          const full = norm(t.name);
          const nick = full.split(' ').pop()!;
          return n === full || n === norm(t.abbr) || ` ${n} `.includes(` ${nick} `);
        }),
      ),
  );
  return hits.length === 1 ? { ...g, league: hits[0] } : g;
}

// ---------- provider ----------

interface LiveCtx {
  /** bet id -> the game to headline (a live one first) */
  games: Map<string, LiveGame>;
  /** bet id -> each leg's game, in leg order */
  legGames: Map<string, (LiveGame | undefined)[]>;
  refreshing: boolean;
  lastError: string | null;
  refresh: () => void;
}

const LiveContext = createContext<LiveCtx>({
  games: new Map(),
  legGames: new Map(),
  refreshing: false,
  lastError: null,
  refresh: () => {},
});

const gameKey = (g: GameRef, date: string) => `${g.league}|${norm(g.away)}|${norm(g.home)}|${g.date ?? date}`;

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const { bets, saveBet } = useStore();
  const [games, setGames] = useState<Map<string, LiveGame>>(new Map());
  const [legGamesMap, setLegGames] = useState<Map<string, (LiveGame | undefined)[]>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const eventIds = useRef(new Map<string, string | null>()); // gameKey -> eventId (null = not found)
  const notFoundAt = useRef(new Map<string, number>());
  const betsRef = useRef(bets);
  betsRef.current = bets;

  const tracked = useMemo(
    () =>
      bets.filter(
        (b) =>
          (b.status === 'pending' || needsLegCheck(b)) &&
          betLegRefs(b).some(Boolean) &&
          betMarkets(b).some((m) => m.market),
      ),
    [bets],
  );
  const trackedKey = tracked.map((b) => `${b.id}:${b.updatedAt ?? 0}`).join(',');

  useEffect(() => {
    if (!tracked.length) {
      setGames(new Map());
      setLegGames(new Map());
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      setRefreshing(true);
      const byEvent = new Map<string, LiveGame>();
      const headline = new Map<string, LiveGame>();
      const perLeg = new Map<string, (LiveGame | undefined)[]>();
      let anyLive = false;
      try {
        for (const bet of tracked) {
          const refs = betLegRefs(bet);
          const legGames: (LiveGame | undefined)[] = [];
          const found: (string | null)[] = [];
          const pinRefs = [...refs]; // the game each found leg was matched on
          const relocated = new Set<number>(); // legs moved off a wrong game
          for (const [ri, ref] of refs.entries()) {
            if (!ref) {
              legGames.push(undefined);
              found.push(null);
              continue;
            }
            const k = gameKey(ref, bet.date) + (bet.dateGuessed ? '~' : '');
            let eventId = ref.eventId ?? eventIds.current.get(k);
            const missedAt = notFoundAt.current.get(k) ?? 0;
            if (eventId === undefined || (eventId === null && Date.now() - missedAt > 10 * 60_000)) {
              // Not found yet: look again every 10 minutes (ESPN lists games late sometimes).
              eventId = await findEventId(ref, bet.date, !!bet.dateGuessed);
              eventIds.current.set(k, eventId);
              if (eventId === null) notFoundAt.current.set(k, Date.now());
            }
            // A leg's game that can't be found: try the ticket's game instead.
            let league = ref.league;
            const whole = withLeague(betGame(bet));
            if (!eventId && whole && gameKey(whole, bet.date) !== gameKey(ref, bet.date)) {
              const wk = gameKey(whole, bet.date) + (bet.dateGuessed ? '~' : '');
              let wid = eventIds.current.get(wk);
              if (wid === undefined) {
                wid = await findEventId(whole, bet.date, !!bet.dateGuessed);
                eventIds.current.set(wk, wid);
              }
              if (wid) {
                eventId = wid;
                league = whole.league;
                pinRefs[ri] = whole;
              }
            }
            found.push(eventId ?? null);
            if (!eventId) {
              legGames.push(undefined);
              continue;
            }
            let live = byEvent.get(eventId);
            if (!live) {
              live = await fetchLiveGame(league, eventId);
              byEvent.set(eventId, live);
            }
            // Player not in this game at all (matched to the wrong game): find his game.
            const mk = betMarkets(bet)[ri]?.market;
            if (
              mk?.kind === 'player' &&
              live.state === 'post' &&
              !findPlayerKey(live, mk.player) &&
              playerStatus(live, mk.player) === 'unknown'
            ) {
              const other = await findPlayersGame(league, live.startsAt ?? Date.now(), mk.player);
              if (other && other !== eventId) {
                let g = byEvent.get(other);
                if (!g) {
                  g = await fetchLiveGame(league, other);
                  byEvent.set(other, g);
                }
                live = g;
                eventId = other;
                found[found.length - 1] = other;
                pinRefs[ri] = { league, away: g.away.name, home: g.home.name };
                relocated.add(ri);
              }
            }
            if (live.state === 'in') anyLive = true;
            legGames.push(live);
          }
          const latest = betsRef.current.find((b) => b.id === bet.id);
          if (!latest) continue;
          // Record how each finished leg went, even on a dead ticket, so the
          // ticket keeps a full leg-by-leg record.
          const results = gradeLegs(latest, legGames);
          if (latest.status !== 'pending') {
            perLeg.set(bet.id, legGames); // its cards still show which legs are left to play
            // Dead or cashed tickets stay off the Live tab; only their legs
            // keep being checked until every game is final.
            let fixed: Bet = latest;
            if (latest.legs?.length) {
              const legs = latest.legs.map((l, i) =>
                results[i] && l.result !== results[i] ? { ...l, result: results[i] } : l,
              );
              if (legs.some((l, i) => l !== latest.legs![i])) fixed = { ...latest, legs };
            }
            // Remember each game's kickoff, so the ticket files under its game day.
            if (fixed.legs?.length && fixed.legs.some((l, i) => l.game && !l.game.startsAt && legGames[i]?.startsAt))
              fixed = {
                ...fixed,
                legs: fixed.legs.map((l, i) =>
                  l.game && !l.game.startsAt && legGames[i]?.startsAt ? { ...l, game: { ...l.game, startsAt: legGames[i]!.startsAt } } : l,
                ),
              };
            else if (!fixed.legs?.length && legGames[0]?.startsAt && !fixed.game?.startsAt)
              fixed = {
                ...fixed,
                game: { ...(fixed.game ?? pinRefs[0]!), eventId: legGames[0]!.eventId, startsAt: legGames[0]!.startsAt },
              };
            if (relocated.size && fixed.legs?.length)
              fixed = {
                ...fixed,
                legs: fixed.legs.map((l, i) =>
                  relocated.has(i) ? { ...l, game: { ...pinRefs[i]!, eventId: found[i]!, startsAt: legGames[i]?.startsAt } } : l,
                ),
              };
            // The app graded this one itself: grade it again from the final
            // stats and fix the result if it comes out different.
            if (latest.settledBy === 'auto') {
              // Leg results as they grade now (a leg it can't be sure of is cleared).
              if (latest.legs?.length && latest.legs.some((l, i) => l.result !== results[i]))
                fixed = {
                  ...fixed,
                  legs: latest.legs.map((l, i) =>
                    l.result === results[i] ? l : { ...l, result: results[i] },
                  ),
                };
              const again = autoSettle({ ...fixed, status: 'pending' }, legGames);
              // No longer sure how it ended: back to open, so it asks for your call.
              if (again && 'review' in again)
                fixed = { ...fixed, status: 'pending', settledBy: undefined };
              else if (again && 'status' in again && again.status !== latest.status)
                fixed = {
                  ...fixed,
                  status: again.status,
                  ...(again.toWin
                    ? {
                        toWin: again.toWin,
                        odds: decimalToAmerican(1 + again.toWin / latest.stake) || latest.odds,
                      }
                    : {}),
                };
            }
            // Graded on a later day than the game: file it under the game day.
            const when = decidedAt(legGames);
            if (
              latest.settledBy === 'auto' &&
              fixed.status !== 'pending' &&
              when &&
              Math.abs((fixed.settledAt ?? 0) - when) > 12 * 3600_000
            )
              fixed = { ...fixed, settledAt: when };
            if (fixed !== latest) saveBet(fixed);
            continue;
          }
          perLeg.set(bet.id, legGames);
          const top = legGames.find((g) => g?.state === 'in') ?? legGames.find(Boolean);
          if (top) headline.set(bet.id, top);

          // Remember matched games on the bet so later lookups are quick, and
          // settle it once the final stats decide it.
          let updated: Bet | null = null;
          if (latest.legs?.length) {
            const legs = latest.legs.map((l, i) => {
              let leg = l;
              if (found[i] && pinRefs[i] && (!l.game?.eventId || relocated.has(i)))
                leg = { ...leg, game: { ...pinRefs[i]!, eventId: found[i]!, startsAt: legGames[i]?.startsAt } };
              else if (leg.game?.eventId && !leg.game.startsAt && legGames[i]?.startsAt)
                leg = { ...leg, game: { ...leg.game, startsAt: legGames[i]!.startsAt } };
              if (results[i] && l.result !== results[i]) leg = { ...leg, result: results[i] };
              return leg;
            });
            if (legs.some((l, i) => l !== latest.legs![i])) updated = { ...latest, legs };
          } else if (found[0] && pinRefs[0] && !latest.game?.eventId) {
            updated = { ...latest, game: { ...pinRefs[0]!, eventId: found[0], startsAt: legGames[0]?.startsAt } };
          }
          const decision = autoSettle(latest, legGames);
          if (decision && 'status' in decision) {
            const when = decidedAt(legGames);
            updated = {
              ...(updated ?? latest),
              status: decision.status,
              settledBy: 'auto',
              ...(when ? { settledAt: when } : {}),
              ...(decision.toWin
                ? {
                    toWin: decision.toWin,
                    // Paid at the remaining legs' odds; keep the odds in step with the money.
                    odds: decimalToAmerican(1 + decision.toWin / latest.stake) || latest.odds,
                  }
                : {}),
            };
          }
          if (updated) saveBet(updated);
        }
        if (!cancelled) {
          setGames(headline);
          setLegGames(perLeg);
          setLastError(null);
        }
      } catch (e) {
        if (!cancelled) setLastError(e instanceof Error ? e.message : 'Live update failed');
      } finally {
        if (!cancelled) {
          setRefreshing(false);
          timer = setTimeout(run, anyLive ? POLL_LIVE_MS : POLL_IDLE_MS);
        }
      }
    };

    run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        clearTimeout(timer);
        run();
      } else clearTimeout(timer);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackedKey, tick]);

  // "First Sunday Six" tickets: settle once that Sunday's games are all final.
  const fastestKey = bets
    .filter((b) => b.status === 'pending' && isFastestTdBet(b))
    .map((b) => b.id)
    .join(',');
  // Graded on the wrong day before this fix: move to its Sunday.
  useEffect(() => {
    for (const b of bets) {
      if (b.settledBy !== 'auto' || b.status === 'pending' || !isFastestTdBet(b)) continue;
      const when = fastestTdDecidedAt(b);
      if (Math.abs((b.settledAt ?? 0) - when) > 12 * 3600_000) saveBet({ ...b, settledAt: when });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bets]);
  useEffect(() => {
    if (!fastestKey) return;
    let cancelled = false;
    (async () => {
      for (const b of betsRef.current.filter((x) => x.status === 'pending' && isFastestTdBet(x))) {
        const d = await settleFastestTd(b).catch(() => null);
        if (cancelled) return;
        if (d && 'status' in d)
          saveBet({ ...b, status: d.status, settledBy: 'auto', settledAt: fastestTdDecidedAt(b) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fastestKey, tick]);

  const value = useMemo(
    () => ({
      games,
      legGames: legGamesMap,
      refreshing,
      lastError,
      refresh: () => setTick((t) => t + 1),
    }),
    [games, legGamesMap, refreshing, lastError],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}

/** Short score line for one game, e.g. "DEN 17–14 PIT · 5:12 - 3rd". */
export function gameLine(g: LiveGame): string {
  const score = `${g.away.abbr} ${g.away.score}–${g.home.score} ${g.home.abbr}`;
  if (g.state === 'post') return `${score} · Final`;
  if (g.state === 'pre') return `${g.away.abbr} @ ${g.home.abbr} · ${g.detail}`;
  return `● LIVE · ${score} · ${g.detail}`;
}

/** Live progress for every leg of a bet, each against its own game. */
export function useBetLive(bet: Bet) {
  const { games, legGames } = useLive();
  const game = games.get(bet.id);
  const perLeg = legGames.get(bet.id) ?? [];
  const legs = betMarkets(bet).map((m, i) => {
    const g = perLeg[i] ?? (perLeg.length ? undefined : game);
    const progress = gradeMarket(m.market, g);
    const odds = bet.legs?.length ? bet.legs[i]?.odds : bet.odds;
    return { ...m, game: g, progress, chance: legChance(m.market, progress, g, odds) };
  });
  const eventIds = new Set(legs.map((l) => l.game?.eventId).filter(Boolean));
  return {
    game,
    legs,
    legGames: legs.map((l) => l.game),
    multiGame: eventIds.size > 1,
    chance: game ? betChance(legs.map((l) => l.chance)) : null,
  };
}

/**
 * Where a ticket belongs:
 * - 'upcoming' until any of its games starts,
 * - 'live' (current) once a game has started and the ticket is still open,
 *   including a parlay waiting on its next game,
 * - 'settle' when every game is over but the app couldn't decide it,
 * - 'past' once it's won, lost or pushed.
 */
export type BetPhase = 'upcoming' | 'live' | 'settle' | 'past';
export function betPhase(bet: Bet, legGames?: (LiveGame | undefined)[]): BetPhase {
  if (bet.status !== 'pending') return 'past';
  // Futures stay open until the day they're decided, then ask to be settled.
  if (bet.betType === 'Future' && !bet.legs?.length) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return bet.decidedBy && today > bet.decidedBy ? 'settle' : 'upcoming';
  }
  const found = (legGames ?? []).filter(Boolean) as LiveGame[];
  if (found.some((g) => g.state === 'in')) return 'live';
  const daysOld = (Date.now() - new Date(`${bet.date}T12:00:00`).getTime()) / 86400000;
  // Every game the app could find is over (any others were never found):
  // it can't settle itself, so it needs your call.
  if (found.length && found.every((g) => g.state === 'post')) return 'settle';
  if (found.some((g) => g.state === 'post')) return 'live';
  // No game found at all: a season-long bet (division, MVP, win total…)
  // waits up to 16 days; an ordinary game bet is over after 3 days, so it
  // asks for your call instead of sitting in Upcoming.
  if (!found.length && daysOld > (SEASON_LONG.test(`${bet.pick} ${bet.legs?.map((l) => l.pick).join(' ') ?? ''}`) ? 16 : 3))
    return 'settle';
  return 'upcoming';
}

/** Phase for every bet, from the live data the provider already has. */
export function useBetPhases(): (bet: Bet) => BetPhase {
  const { games, legGames } = useLive();
  return (bet: Bet) => {
    const perLeg = legGames.get(bet.id);
    const g = games.get(bet.id);
    return betPhase(bet, perLeg?.length ? perLeg : g ? [g] : undefined);
  };
}

// ---------- recent finished games (for the Past tab) ----------

const finishedGames = new Map<string, LiveGame>(); // eventId -> final game (never changes)

/** The ESPN game each leg of a bet is on, as far as the app knows. */
export function betEventIds(bet: Bet, perLeg?: (LiveGame | undefined)[]): (string | undefined)[] {
  const markets = betMarkets(bet);
  return markets.map((_, i) => {
    if (perLeg?.[i]) return perLeg[i]!.eventId;
    const stored = bet.legs?.length ? bet.legs[i]?.game?.eventId : bet.game?.eventId;
    return stored;
  });
}

/**
 * Finished games you had a ticket on within the last `days` days, newest
 * first. Uses what the live tracker already has, and fetches the final box
 * score for anything else (once; final games don't change).
 */
export function useRecentGames(days = 7): LiveGame[] {
  const { bets } = useStore();
  const { legGames, games } = useLive();
  const [list, setList] = useState<LiveGame[]>([]);
  const since = (() => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
  })();
  const refs = new Map<string, string>(); // eventId -> league
  for (const b of bets) {
    if (b.date < since && (b.settledAt ?? 0) < Date.parse(since)) continue;
    const league = (b.sport || 'NFL').toUpperCase();
    b.legs?.forEach((l) => l.game?.eventId && refs.set(l.game.eventId, l.game.league || league));
    if (b.game?.eventId) refs.set(b.game.eventId, b.game.league || league);
    for (const g of legGames.get(b.id) ?? []) if (g) refs.set(g.eventId, g.league);
    const g = games.get(b.id);
    if (g) refs.set(g.eventId, g.league);
  }
  // Live tracker data first: anything it already has as final.
  for (const g of [...games.values(), ...[...legGames.values()].flat()])
    if (g && g.state === 'post') finishedGames.set(g.eventId, g);
  const key = [...refs.keys()].sort().join(',');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const [eventId, league] of refs) {
        if (finishedGames.has(eventId)) continue;
        try {
          const g = await fetchLiveGame(league, eventId);
          if (g.state === 'post') finishedGames.set(eventId, g);
        } catch {
          // offline or unknown league: skip
        }
      }
      if (!cancelled)
        setList(
          [...refs.keys()]
            .map((id) => finishedGames.get(id))
            .filter((g): g is LiveGame => !!g)
            .sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0)),
        );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return list;
}

/**
 * Grades a ticket whose games are already over, before it's saved: a bet
 * entered after the fact goes straight in as won / lost / push. Tickets with
 * games still to play (or that can't be graded yet) come back unchanged.
 * `note` explains a finished ticket the app couldn't decide on its own.
 */
export async function gradeIfFinished(bet: Bet): Promise<{ bet: Bet; note?: string }> {
  if (bet.status !== 'pending' || bet.betType === 'Future') return { bet };
  if (isFastestTdBet(bet)) {
    const d = await settleFastestTd(bet).catch(() => null);
    if (d && 'status' in d)
      return { bet: { ...bet, status: d.status, settledBy: 'auto', settledAt: fastestTdDecidedAt(bet) } };
    return { bet, note: d && 'review' in d ? d.review : undefined };
  }
  const refs = betLegRefs(bet);
  if (!refs.some(Boolean) || !betMarkets(bet).some((m) => m.market)) return { bet };
  try {
    const byId = new Map<string, LiveGame>();
    const ids: (string | null)[] = [];
    const games: (LiveGame | undefined)[] = [];
    for (const ref of refs) {
      const id = ref ? (ref.eventId ?? (await findEventId(ref, bet.date, !!bet.dateGuessed))) : null;
      ids.push(id);
      if (!ref || !id) {
        games.push(undefined);
        continue;
      }
      if (!byId.has(id)) byId.set(id, await fetchLiveGame(ref.league, id));
      let g = byId.get(id)!;
      // Player not in this game (wrong match): use the game he played in.
      const mk = betMarkets(bet)[games.length]?.market;
      if (mk?.kind === 'player' && g.state === 'post' && !findPlayerKey(g, mk.player) && playerStatus(g, mk.player) === 'unknown') {
        const other = await findPlayersGame(ref.league, g.startsAt ?? Date.now(), mk.player);
        if (other) {
          if (!byId.has(other)) byId.set(other, await fetchLiveGame(ref.league, other));
          g = byId.get(other)!;
          ids[ids.length - 1] = other;
        }
      }
      games.push(g);
    }
    if (!games.some((g) => g && g.state !== 'pre')) return { bet };
    // Remember which game each leg is on, and how each finished leg went.
    const results = gradeLegs(bet, games);
    let next: Bet = { ...bet };
    if (bet.legs?.length)
      next.legs = bet.legs.map((l, i) => ({
        ...l,
        ...(ids[i] && refs[i] && !l.game?.eventId
          ? { game: { league: refs[i]!.league, away: games[i]?.away.name ?? refs[i]!.away, home: games[i]?.home.name ?? refs[i]!.home, eventId: ids[i]!, startsAt: games[i]?.startsAt } }
          : {}),
        ...(results[i] ? { result: results[i] } : {}),
      }));
    else if (ids[0] && refs[0] && !bet.game?.eventId) next.game = { ...refs[0], eventId: ids[0], startsAt: games[0]?.startsAt };
    const decision = autoSettle(next, games);
    if (decision && 'status' in decision) {
      const when = decidedAt(games);
      next = {
        ...next,
        status: decision.status,
        settledBy: 'auto',
        ...(when ? { settledAt: when } : {}),
        ...(decision.toWin
          ? {
              toWin: decision.toWin,
              odds: decimalToAmerican(1 + decision.toWin / bet.stake) || bet.odds,
            }
          : {}),
      };
      return { bet: next };
    }
    return { bet: next, note: decision && 'review' in decision ? decision.review : undefined };
  } catch {
    return { bet }; // offline or ESPN hiccup: the live tracker grades it later
  }
}


// ---------- "First Sunday Six" (fastest touchdown of the Sunday) ----------

const FASTEST_TD = /first\s*sunday\s*six/i;

/** A Caesars "First Sunday Six" ticket: the player who scores the Sunday's fastest TD. */
export function isFastestTdBet(bet: Bet): boolean {
  return FASTEST_TD.test(bet.pick) || (bet.legs?.length === 1 && FASTEST_TD.test(bet.legs[0].pick));
}

/** "Emmett Johnson - First Sunday Six (2026 NFL Week 11 First Sunday Six)" -> "Emmett Johnson". */
function fastestTdPlayer(bet: Bet): string {
  const text = bet.legs?.length === 1 ? bet.legs[0].pick : bet.pick;
  return text
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b\d{4}\s*NFL\s*Week\s*\d+\b/gi, ' ')
    .replace(new RegExp(FASTEST_TD.source, 'gi'), ' ')
    .replace(/[-–:|,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The Sunday on or after a date, as YYYY-MM-DD. */
function sundayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + ((7 - dt.getDay()) % 7));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

const fastestCache = new Map<string, Promise<{ scorers: string[]; text: string } | null>>();

/**
 * The Sunday's fastest touchdown (most time left on the clock, earliest
 * quarter first), once every game that day is final. Null until then.
 */
function fastestTd(sunday: string): Promise<{ scorers: string[]; text: string } | null> {
  const hit = fastestCache.get(sunday);
  if (hit) return hit;
  const job = (async () => {
    const day = await scoreboard('football/nfl', sunday.replace(/-/g, ''));
    const events: any[] = day.events ?? [];
    if (!events.length || events.some((e) => state(e.competitions?.[0]?.status?.type ?? e.status?.type) !== 'post'))
      return null;
    let best = Infinity;
    let scorers: string[] = [];
    let text = '';
    for (const e of events) {
      const s = await getJSON(`${ESPN}/football/nfl/summary?event=${e.id}`);
      const td = (s.scoringPlays ?? []).find((p: any) => /touchdown/i.test(String(p.type?.text ?? '')));
      if (!td) continue;
      const [mm, ss] = String(td.clock?.displayValue ?? '0:00').split(':').map(Number);
      const elapsed = (Number(td.period?.number ?? 1) - 1) * 900 + (900 - (mm * 60 + (ss || 0)));
      const who = /^(.+?)\s+\d+\s+Yd/i.exec(String(td.text ?? ''))?.[1]?.trim() ?? '';
      if (elapsed < best) {
        best = elapsed;
        scorers = who ? [who] : [];
        text = `${td.text} (Q${td.period?.number} ${td.clock?.displayValue}, ${e.shortName})`;
      } else if (elapsed === best && who) scorers.push(who);
    }
    return scorers.length ? { scorers, text } : null;
  })().catch(() => {
    fastestCache.delete(sunday);
    return null;
  });
  fastestCache.set(sunday, job);
  // Not decided yet (games still on): look again next time.
  job.then((r) => {
    if (!r) fastestCache.delete(sunday);
  });
  return job;
}

/** Won / lost for a "First Sunday Six" ticket once its Sunday is over (null = not yet). */
export async function settleFastestTd(bet: Bet): Promise<SettleDecision> {
  if (bet.status !== 'pending' || !isFastestTdBet(bet)) return null;
  const player = fastestTdPlayer(bet);
  const result = await fastestTd(sundayOf(bet.date));
  if (!result || !player) return null;
  // Two players scoring at the very same second: books dead-heat it, so ask.
  if (result.scorers.length > 1)
    return { review: `Final — two touchdowns tied for fastest: ${result.text}. Check how the book paid it.` };
  return { status: nameIn(new Set(result.scorers.map(norm)), player) ? 'won' : 'lost' };
}

/** Sunday night (8 pm local) of a "First Sunday Six" ticket: when it was decided. */
export function fastestTdDecidedAt(bet: Bet): number {
  const [y, m, d] = sundayOf(bet.date).split('-').map(Number);
  return Math.min(Date.now(), new Date(y, m - 1, d, 20).getTime());
}


/**
 * Fixes misread player names on a just-scanned ticket: every player in a leg
 * is checked against both teams' ESPN rosters and spelled the way ESPN does
 * ("Konata Mumfield" -> "Konata Mumpfield"). Returns the ticket and what
 * was changed. Names that fit no roster player are left as read.
 */
export async function fixPlayerNames(bet: Bet): Promise<{ bet: Bet; fixes: string[] }> {
  const fixes: string[] = [];
  try {
    const refs = betLegRefs(bet);
    const markets = betMarkets(bet);
    const rosterFor = new Map<string, Promise<Roster[]>>();
    const rostersOf = (ref: GameRef) => {
      const path = LEAGUE_PATHS[ref.league?.toUpperCase?.() ?? ''];
      if (!path) return Promise.resolve([] as Roster[]);
      const key = `${path}|${ref.eventId ?? ''}|${ref.away}|${ref.home}`;
      if (!rosterFor.has(key))
        rosterFor.set(
          key,
          (async () => {
            const id = ref.eventId ?? (await findEventId(ref, bet.date, !!bet.dateGuessed));
            if (!id) return [];
            const sum = await getJSON(`${ESPN}/${path}/summary?event=${id}`);
            const comps: any[] = sum.header?.competitions?.[0]?.competitors ?? [];
            return Promise.all(comps.map((c) => teamRoster(path, String(c.team?.id ?? ''))));
          })().catch(() => []),
        );
      return rosterFor.get(key)!;
    };
    const fixName = async (ref: GameRef | undefined, name: string): Promise<string | null> => {
      if (!ref || !name) return null;
      const rosters = await rostersOf(ref);
      const display = new Map<string, string>();
      for (const r of rosters) r.display.forEach((v, k) => display.set(k, v));
      const hit = matchName([...display.keys()], name);
      const proper = hit ? display.get(hit) : undefined;
      return proper && norm(proper) !== norm(name) ? proper : null;
    };
    const swap = (text: string, from: string, to: string) =>
      text.includes(from) ? text.replace(from, to) : text;
    if (bet.legs?.length) {
      const legs = [...bet.legs];
      for (let i = 0; i < legs.length; i++) {
        const m = markets[i]?.market;
        if (m?.kind !== 'player') continue;
        const proper = await fixName(refs[i], m.player);
        if (!proper) continue;
        fixes.push(`${m.player} → ${proper}`);
        legs[i] = {
          ...legs[i],
          pick: swap(legs[i].pick, m.player, proper),
          ...(legs[i].market?.kind === 'player' ? { market: { ...legs[i].market!, player: proper } as Market } : {}),
        };
      }
      return { bet: fixes.length ? { ...bet, legs } : bet, fixes };
    }
    const m = markets[0]?.market;
    if (m?.kind === 'player') {
      const proper = await fixName(refs[0], m.player);
      if (proper) {
        fixes.push(`${m.player} → ${proper}`);
        return {
          bet: {
            ...bet,
            pick: swap(bet.pick, m.player, proper),
            ...(bet.market?.kind === 'player' ? { market: { ...bet.market, player: proper } as Market } : {}),
          },
          fixes,
        };
      }
    }
  } catch {
    // offline or ESPN hiccup: keep the names as read
  }
  return { bet, fixes };
}
