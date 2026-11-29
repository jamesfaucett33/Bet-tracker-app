import { Bet } from './types';

/** American odds -> decimal odds. Returns NaN for invalid input. */
export function americanToDecimal(odds: number): number {
  if (!isValidAmerican(odds)) return NaN;
  return odds > 0 ? 1 + odds / 100 : 1 + 100 / Math.abs(odds);
}

/** Decimal odds -> American odds (rounded to a whole number). */
export function decimalToAmerican(decimal: number): number {
  if (!Number.isFinite(decimal) || decimal <= 1) return NaN;
  return decimal >= 2 ? Math.round((decimal - 1) * 100) : Math.round(-100 / (decimal - 1));
}

export function isValidAmerican(odds: number): boolean {
  return Number.isFinite(odds) && Math.abs(odds) >= 100;
}

/** Combined American odds for a parlay built from American-odds legs. */
export function parlayOdds(legs: number[]): number {
  if (legs.length === 0 || !legs.every(isValidAmerican)) return NaN;
  const dec = legs.reduce((acc, o) => acc * americanToDecimal(o), 1);
  return decimalToAmerican(dec);
}

/** Profit if the bet wins (not including the returned stake). */
export function potentialProfit(stake: number, odds: number): number {
  const dec = americanToDecimal(odds);
  if (!Number.isFinite(dec) || !Number.isFinite(stake)) return 0;
  return stake * (dec - 1);
}

/** Profit if the bet wins: the ticket's printed amount when known, else from the odds. */
export function betToWin(bet: Bet): number {
  return bet.toWin && bet.toWin > 0 ? bet.toWin : potentialProfit(bet.stake, bet.odds);
}

/** Realized profit/loss of a bet. Pending and pushed bets count as 0. */
export function betProfit(bet: Bet): number {
  switch (bet.status) {
    case 'won':
      return betToWin(bet);
    case 'lost':
      return -bet.stake;
    default:
      return 0;
  }
}

/** Implied win probability (0-1) from American odds. */
export function impliedProbability(odds: number): number {
  const dec = americanToDecimal(odds);
  return Number.isFinite(dec) ? 1 / dec : NaN;
}

export function formatOdds(odds: number): string {
  if (!Number.isFinite(odds)) return '—';
  return odds > 0 ? `+${odds}` : `${odds}`;
}

/**
 * Double-checks the numbers read off a slip against each other, so a misread
 * digit is caught before the ticket is saved:
 * - the printed win must match the wager at the ticket's odds;
 * - on a regular parlay with every leg priced, the legs must multiply out to
 *   the ticket's odds (same-game parlays and cards are priced differently).
 * Returns what doesn't add up, or null when everything checks out.
 */
export function slipMathProblem(b: {
  stake: number | null;
  odds: number | null;
  toWin?: number | null;
  pick?: string;
  legs?: { odds: number | null }[];
}): string | null {
  if (!b.stake || !b.odds || !isValidAmerican(b.odds)) return null;
  if (b.toWin && b.toWin > 0) {
    const expect = potentialProfit(b.stake, b.odds);
    if (Math.abs(b.toWin - expect) > Math.max(1, expect * 0.03))
      return `${formatOdds(b.odds)} on $${b.stake} should win about $${expect.toFixed(2)}, but the slip read $${b.toWin.toFixed(2)}`;
  }
  const legs = b.legs ?? [];
  const special = /\bsgp\b|same\s*game|super\s*parlay|card|teaser|pleaser/i.test(b.pick ?? '');
  if (legs.length > 1 && !special && legs.every((l) => l.odds !== null && isValidAmerican(l.odds))) {
    const dec = legs.reduce((acc, l) => acc * americanToDecimal(l.odds as number), 1);
    if (Math.abs(dec - americanToDecimal(b.odds)) / americanToDecimal(b.odds) > 0.04)
      return `The leg odds multiply to ${formatOdds(decimalToAmerican(dec))}, but the ticket read ${formatOdds(b.odds)}`;
  }
  return null;
}
