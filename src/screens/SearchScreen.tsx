import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CompactBet } from '../components/CompactBet';
import { Chip } from '../components/ui';
import { formatAmount } from '../format';
import { betProfit } from '../odds';
import { settledDay } from '../recap';
import { matchesSearch } from '../search';
import { useStore } from '../store';
import { colors, profitColor, radius, space } from '../theme';
import { Bet } from '../types';

type Row =
  | { kind: 'title'; key: string; text: string; sub?: string; subColor?: string }
  | { kind: 'bet'; key: string; bet: Bet; past: boolean };

/**
 * Search every ticket (open, live and finished) for a player, team, book,
 * ticket number or anything else on it. Open from the 🔍 in the header.
 */
export function SearchScreen({
  query,
  onQuery,
  onClose,
  onOpenBet,
}: {
  query: string;
  onQuery: (q: string) => void;
  onClose: () => void;
  onOpenBet: (b: Bet) => void;
}) {
  const { bets, settings } = useStore();
  const [focused, setFocused] = useState(false);
  const money = (n: number, sign = false) => formatAmount(n, settings, { sign });

  // Quick picks: the players and teams on the most tickets.
  const suggestions = useMemo(() => {
    const count = new Map<string, number>();
    const add = (s?: string) => {
      const v = s?.trim();
      if (v) count.set(v, (count.get(v) ?? 0) + 1);
    };
    for (const b of bets) {
      const seen = new Set<string>();
      for (const m of [b.market, ...(b.legs ?? []).map((l) => l.market)]) {
        if (m?.kind === 'player') seen.add(m.player);
        else if (m && 'team' in m && m.team) seen.add(m.team.split(' ').pop()!);
      }
      seen.forEach(add);
    }
    return [...count.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([v]) => v);
  }, [bets]);

  const q = query.trim();
  const rows: Row[] = useMemo(() => {
    if (!q) return [];
    const hits = bets.filter((b) => matchesSearch(b, q));
    const open = hits
      .filter((b) => b.status === 'pending')
      .sort((a, b) => a.date.localeCompare(b.date));
    const done = hits
      .filter((b) => b.status !== 'pending')
      .sort((a, b) => settledDay(b).localeCompare(settledDay(a)) || (b.settledAt ?? 0) - (a.settledAt ?? 0));
    const out: Row[] = [];
    if (open.length) {
      out.push({ kind: 'title', key: 't-open', text: `Open (${open.length})` });
      open.forEach((b) => out.push({ kind: 'bet', key: b.id, bet: b, past: false }));
    }
    if (done.length) {
      const won = done.filter((b) => b.status === 'won').length;
      const lost = done.filter((b) => b.status === 'lost').length;
      const push = done.length - won - lost;
      const net = done.reduce((s, b) => s + betProfit(b), 0);
      out.push({
        kind: 'title',
        key: 't-done',
        text: `Finished (${done.length})`,
        sub: `${won}-${lost}${push ? `-${push}` : ''} · ${money(net, true)}`,
        subColor: profitColor(net),
      });
      done.forEach((b) => out.push({ kind: 'bet', key: b.id, bet: b, past: true }));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bets, q, settings]);
  const found = rows.filter((r) => r.kind === 'bet').length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Search bets</Text>
        <Pressable onPress={onClose} hitSlop={16} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <View style={styles.inputWrap}>
        <TextInput
          value={query}
          onChangeText={onQuery}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          placeholder="Player, team, book, ticket #, 3 leg sgp…"
          placeholderTextColor={colors.textFaint}
          style={[styles.input, focused && { borderColor: colors.accent }]}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="Search bets"
        />
        {query ? (
          <Pressable onPress={() => onQuery('')} hitSlop={10} style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear search">
            <Text style={styles.clearText}>✕</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          q ? (
            <Text style={styles.count}>
              {found ? `${found} ticket${found === 1 ? '' : 's'} with “${q}”` : ''}
            </Text>
          ) : (
            <View style={{ gap: space.md }}>
              <Text style={styles.hint}>
                Searches every ticket: open, live and finished. Try a player (“Gibbs”), a team
                (“Chiefs ml”), a book, a ticket number, or “3 leg sgp”.
              </Text>
              {suggestions.length ? (
                <>
                  <Text style={styles.section}>On your tickets most</Text>
                  <View style={styles.chips}>
                    {suggestions.map((s) => (
                      <Chip key={s} label={s} onPress={() => onQuery(s)} />
                    ))}
                  </View>
                </>
              ) : null}
            </View>
          )
        }
        renderItem={({ item }) =>
          item.kind === 'title' ? (
            <View style={styles.groupRow}>
              <Text style={styles.section}>{item.text}</Text>
              {item.sub ? <Text style={[styles.groupSub, { color: item.subColor }]}>{item.sub}</Text> : null}
            </View>
          ) : (
            <CompactBet
              bet={item.bet}
              variant={item.past ? 'past' : 'upcoming'}
              onEdit={() => onOpenBet(item.bet)}
            />
          )
        }
        ListEmptyComponent={
          q ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No tickets with “{q}”</Text>
              <Text style={styles.emptyText}>
                Try just a last name or a team nickname, or fewer words.
              </Text>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  close: { color: colors.textDim, fontSize: 22, fontWeight: '700' },
  inputWrap: { paddingHorizontal: space.lg, paddingBottom: space.sm, justifyContent: 'center' },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingRight: 40,
    paddingVertical: 12,
    fontSize: 17,
    // No browser focus ring on the web (the lime border shows focus).
    ...({ outlineStyle: 'none' } as object),
  },
  clear: { position: 'absolute', right: space.lg + 12 },
  clearText: { color: colors.textFaint, fontSize: 18, fontWeight: '700' },
  list: { paddingHorizontal: space.lg, paddingBottom: 60, gap: space.sm },
  hint: { color: colors.textDim, fontSize: 14, lineHeight: 20, marginTop: space.sm },
  section: { color: colors.textDim, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  count: { color: colors.textDim, fontSize: 13, marginBottom: space.xs },
  groupRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: space.md,
  },
  groupSub: { fontSize: 14, fontWeight: '800' },
  empty: { alignItems: 'center', paddingVertical: 40, gap: space.sm },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: colors.textDim, fontSize: 14, textAlign: 'center' },
});
