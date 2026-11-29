import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate } from '../format';
import { autoSettle, betPhase, gameLine, useBetLive } from '../live';
import { GameHeader, legsSummary, LiveLegs } from './LiveLegs';
import { Dot, dotCounts, dotForResult } from './LegDots';
import { TicketMoney } from './TicketMoney';
import { formatOdds } from '../odds';
import { useStore } from '../store';
import { confirm } from './ui';
import { colors, radius, space, statusColor } from '../theme';
import { Bet, BetStatus } from '../types';

const STATUS_LABEL: Record<BetStatus, string> = {
  pending: 'PENDING',
  won: 'WON',
  lost: 'LOST',
  push: 'PUSH',
};

export function BetCard({ bet, onPress }: { bet: Bet; onPress: () => void }) {
  const { setStatus } = useStore();
  const { game, legs: liveLegs, legGames, multiGame } = useBetLive(bet);
  const showLive = bet.status === 'pending' && !!game;
  // Overall state across every leg's game (multi-game parlays span several).
  const overall: 'pre' | 'in' | 'post' = legGames.every((g) => g?.state === 'post')
    ? 'post'
    : legGames.some((g) => g?.state === 'in')
      ? 'in'
      : 'pre';
  const summary = showLive ? legsSummary(liveLegs, overall) : null;
  const decision = autoSettle(bet, legGames);
  const phase = betPhase(bet, legGames);
  const review = decision && 'review' in decision ? decision.review : null;
  // Leg-by-leg record once games finish (kept for dead tickets too).
  const legKinds = (bet.legs ?? []).map((l, i) => dotForResult(l.result, legGames[i]?.state));
  const legRecord =
    bet.status !== 'pending' && bet.legs?.some((l) => l.result) ? dotCounts(legKinds, bet.legs.filter((l) => l.result === 'void').length) : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`${bet.pick}, ${STATUS_LABEL[bet.status]}`}
    >
      <View style={[styles.stripe, { backgroundColor: statusColor[bet.status] }]} />
      <View style={styles.body}>
        <View style={styles.row}>
          <Text style={styles.meta} numberOfLines={1}>
            {[bet.sport, bet.betType, bet.book].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[styles.status, { color: statusColor[bet.status] }]}>
            {bet.ticketVoid ? 'VOID' : STATUS_LABEL[bet.status]}
          </Text>
        </View>

        <Text style={styles.pick} numberOfLines={2}>
          {bet.pick || 'Untitled bet'}
        </Text>
        {showLive && game ? (
          <>
            {multiGame ? (
              <Text style={styles.multi}>
                {overall === 'in' ? '🔴 ' : ''}Multi-game parlay ·{' '}
                {legGames.filter((g) => g?.state === 'post').length} of {legGames.length} games
                final
              </Text>
            ) : (
              <GameHeader game={game} />
            )}
            <LiveLegs
              legs={
                multiGame
                  ? liveLegs.map((l) => ({
                      ...l,
                      gameText: l.game ? gameLine(l.game) : 'Game not found yet',
                    }))
                  : liveLegs
              }
              final={overall === 'post'}
            />
            <View style={styles.summaryRow}>
              {summary ? (
                <Text style={[styles.summary, { color: summary.color }]}>{summary.text}</Text>
              ) : null}
            </View>
          </>
        ) : bet.legs && bet.legs.length > 0 ? (
          <>
            {legRecord ? <Text style={styles.legRecord}>{legRecord}</Text> : null}
            <View style={{ marginTop: 4, gap: 3 }}>
              {bet.legs.map((l, i) => (
                <View key={l.id} style={styles.legRow}>
                  <Dot kind={legKinds[i]} size={9} />
                  <Text style={styles.legs} numberOfLines={2}>
                    {l.pick || 'Leg'}
                    {l.odds === null ? '' : ` (${formatOdds(l.odds)})`}
                    {l.result === 'void' ? ' · void, didn’t play' : ''}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {review ? <Text style={styles.review}>{review}</Text> : null}
        {bet.settledBy === 'auto' && bet.status !== 'pending' ? (
          <Text style={styles.auto}>Auto-settled from the final stats · tap to change</Text>
        ) : null}

        {bet.trackerUrl ? (
          <Text
            style={styles.tracker}
            onPress={() => Linking.openURL(bet.trackerUrl!)}
            accessibilityRole="link"
          >
            View ticket on {bet.book || 'sportsbook'} ↗
          </Text>
        ) : null}

        <TicketMoney bet={bet} />
        <Text style={[styles.detail, { marginTop: 6 }]}>Placed {formatDate(bet.date)}</Text>

        {bet.status === 'pending' && phase === 'settle' ? (
          <>
            <Text style={styles.settleLabel}>Games are over. How did it go?</Text>
            <View style={styles.actions}>
              {(['won', 'lost', 'push'] as const).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setStatus(bet.id, s)}
                  accessibilityRole="button"
                  accessibilityLabel={`Mark ${s}`}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    { borderColor: statusColor[s] },
                    pressed && { backgroundColor: statusColor[s] + '33' },
                  ]}
                >
                  <Text style={[styles.actionText, { color: statusColor[s] }]}>
                    {s === 'won' ? 'Mark won' : s === 'lost' ? 'Mark lost' : 'Push'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : bet.status === 'pending' && phase === 'live' ? (
          // A leg can be dead before the app has the final: let them call it.
          <Text
            style={styles.markLost}
            onPress={() =>
              confirm('Mark this ticket lost?', 'Do this if a leg has already missed.', () =>
                setStatus(bet.id, 'lost'),
              'Mark lost')
            }
            accessibilityRole="button"
          >
            A leg already missed? Mark ticket lost
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  settleLabel: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: space.md },
  markLost: { color: colors.textDim, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline', marginTop: space.md, textAlign: 'center' },
  card: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: space.md,
  },
  stripe: { width: 4 },
  body: { flex: 1, padding: space.md },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  meta: { color: colors.textDim, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  status: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  pick: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 4 },
  legRecord: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 4 },
  legs: { color: colors.textDim, fontSize: 13, lineHeight: 18, flex: 1 },
  legRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detail: { color: colors.textDim, fontSize: 13, flexShrink: 1 },
  multi: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: space.sm },
  review: { color: colors.push, fontSize: 13, fontWeight: '600', marginTop: space.sm },
  auto: { color: colors.textFaint, fontSize: 12, marginTop: space.sm },
  tracker: { color: colors.accent, fontSize: 13, fontWeight: '600', marginTop: space.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summary: { fontSize: 13, fontWeight: '700', marginTop: space.sm },
  toWin: { color: colors.pending, fontSize: 13, fontWeight: '700' },
  profit: { fontSize: 15, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  actionBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  actionText: { fontWeight: '700', fontSize: 13 },
});
