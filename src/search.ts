import { formatOdds } from './odds';
import { Bet, PLAYER_STATS } from './types';

/** Lower case, no accents, no apostrophes or (non-decimal) periods: "Ja'Marr St. Brown" -> "jamarr st brown". */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]|\.(?!\d)/g, ''); // keep decimals: 249.5
}

/**
 * Everything on a ticket as searchable words: picks, every leg, players,
 * teams (and nicknames), book / casino, ticket number, sport, result, odds,
 * amounts and dates, plus the words people type for them ("3 leg", "sgp",
 * "ml", "td", "void").
 */
export function ticketSearchText(b: Bet): string {
  const legs = b.legs ?? [];
  const n = legs.length;
  const teams = [b.game?.away, b.game?.home, ...legs.flatMap((l) => [l.game?.away, l.game?.home])].filter(
    (t): t is string => !!t,
  );
  const games = new Set(
    legs.map((l) => `${l.game?.away ?? b.game?.away ?? ''}@${l.game?.home ?? b.game?.home ?? ''}`),
  );
  const sameGame = n > 1 && (/\bsgp\b|same\s*game/i.test(b.pick) || (games.size === 1 && !games.has('@')));
  const markets = [b.market, ...legs.map((l) => l.market)];
  const words = [
    b.pick,
    ...legs.map((l) => l.pick),
    // Players and stats as the app read them (official spelling).
    ...markets.map((m) => (m?.kind === 'player' ? `${m.player} ${PLAYER_STATS[m.stat] ?? ''}` : '')),
    ...markets.map((m) => (m && 'team' in m && m.team ? m.team : '')),
    b.book,
    b.operator,
    b.sport,
    b.betType,
    b.notes,
    b.notes?.replace(/-/g, ''), // ticket number without dashes
    ...teams,
    ...teams.map((t) => t.split(' ').pop()), // "Chiefs", "49ers"
    b.status,
    b.status === 'pending' ? 'open pending live upcoming' : '',
    b.status === 'won' ? 'win winner cashed' : '',
    b.status === 'lost' ? 'loss loser busted' : '',
    n > 1 ? `parlay ${n}-leg ${n}leg ${n}legs ${n} leg legs` : 'single straight 1-leg',
    sameGame ? 'sgp same game parlay same-game' : '',
    b.betType === 'Teaser' ? 'teaser' : '',
    b.ticketVoid || legs.some((l) => l.voided || l.result === 'void') ? 'void voided dnp' : '',
    b.odds ? formatOdds(b.odds) : '',
    `$${b.stake}`,
    `${b.stake}`,
    b.toWin ? `$${b.toWin}` : '',
    b.date,
    new Date(`${b.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    new Date(`${b.date}T12:00:00`).toLocaleDateString('en-US', { month: 'long' }),
  ]
    .filter(Boolean)
    .join(' ');
  const folded = fold(words);
  // Shorthand people type.
  const extra = [
    /money\s*line|moneyline|\bml\b/.test(folded) ? 'ml moneyline money line' : '',
    /touchdown|\btds?\b/.test(folded) ? 'td tds touchdown touchdowns anytime' : '',
    /receiving|\brec\b/.test(folded) ? 'rec receiving' : '',
    /rushing|\brush\b/.test(folded) ? 'rush rushing' : '',
    /passing|\bpass\b/.test(folded) ? 'pass passing' : '',
    /\byards?\b|\byds\b/.test(folded) ? 'yds yards yard' : '',
    /\bover\b|\bo\d/.test(folded) ? 'over' : '',
    /\bunder\b|\bu\d/.test(folded) ? 'under' : '',
  ].join(' ');
  return `${folded} ${extra}`;
}

/**
 * Does a ticket match what was typed? Every word has to match somewhere
 * ("chiefs ml", "lamb yds", "3 leg sgp"). Short numbers match whole numbers,
 * so "3" finds 3-leg tickets but not +300.
 */
export function matchesSearch(b: Bet, query: string): boolean {
  const q = fold(query)
    .replace(/(\d+)\s*-?\s*legs?\b/g, '$1-leg')
    .replace(/same\s*game(\s*parlay)?/g, 'sgp')
    .trim();
  if (!q) return true;
  const hay = ticketSearchText(b);
  return q.split(/\s+/).every((w) =>
    // Short numbers match whole numbers ("3" = 3-leg or a 3-point line, not +300);
    // longer ones (ticket numbers, amounts) match anywhere.
    /^\d{1,3}$/.test(w) ? new RegExp(`(^|\\D)${w}(?![\\d.])`).test(hay) : hay.includes(w),
  );
}
