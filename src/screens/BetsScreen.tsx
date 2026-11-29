import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CompactBet } from '../components/CompactBet';
import { DotLegend } from '../components/LegDots';
import { Chip, SectionTitle, Segmented } from '../components/ui';
import { formatAmount, formatDate } from '../format';
import { betEventIds, useBetPhases, useLive, useRecentGames } from '../live';
import { betProfit } from '../odds';
import { daysAgoISO, settledDay, settledOrder } from '../recap';
import { useStore } from '../store';
import { colors, profitColor, radius, space } from '../theme';
import { Bet } from '../types';
import { matchesSearch } from '../search';
import { GameCast, GameEntry, GameRow, TicketList } from './LiveScreen';

type View_ = 'recent' | 'history';
type ResultFilter = 'all' | 'won' | 'lost' | 'push';
type Row = { kind: 'day'; date: string; profit: number } | { kind: 'bet'; bet: Bet };

const RECENT_DAYS = 7;

/** The filter choices on All history (only values your own tickets have are shown). */
const WHEN = ['Any time', 'Last 7 days', 'Last 30 days', 'Last 90 days'] as const;
const WHEN_DAYS: Record<string, number> = { 'Last 7 days': 7, 'Last 30 days': 30, 'Last 90 days': 90 };
const TYPES = ['Any type', 'Singles', 'Parlays', 'Same game parlays', 'Props', 'Teasers', 'Futures', 'Voided legs'] as const;
const LEGS = ['Any legs', '2 legs', '3 legs', '4 legs', '5+ legs'] as const;
const legCount = (b: Bet) => b.legs?.length ?? 1;
function typeOf(b: Bet): string {
  if (b.betType === 'Future') return 'Futures';
  if (b.betType === 'Teaser') return 'Teasers';
  if (legCount(b) > 1) return 'Parlays';
  if (b.betType === 'Prop') return 'Props';
  return 'Singles';
}
function legsOf(b: Bet): string {
  const n = legCount(b);
  return n >= 5 ? '5+ legs' : n >= 2 ? `${n} legs` : 'Single';
}

/** Tickets grouped under the day they were decided, newest first. */
function byDay(list: Bet[]): Row[] {
  const out: Row[] = [];
  let day: Extract<Row, { kind: 'day' }> | null = null;
  for (const b of [...list].sort((a, c) => settledOrder(c, a))) {
    const d = settledDay(b);
    if (!day || day.date !== d) {
      day = { kind: 'day', date: d, profit: 0 };
      out.push(day);
    }
    day.profit += betProfit(b);
    out.push({ kind: 'bet', bet: b });
  }
  return out;
}

/**
 * Past: "Recent" is the last week (tickets that need your call, the games you
 * had action on with their final stats, and recent results); "History" is
 * every ticket ever, with search and filters.
 */
export function BetsScreen({ onEditBet }: { onEditBet: (bet: Bet) => void }) {
  const { bets, settings } = useStore();
  const { games, legGames } = useLive();
  const phaseOf = useBetPhases();
  const recentGames = useRecentGames(RECENT_DAYS);
  const [view, setView] = useState<View_>('recent');
  const [openGame, setOpenGame] = useState<string | null>(null);
  const [result, setResult] = useState<ResultFilter>('all');
  const [sport, setSport] = useState('All');
  const [book, setBook] = useState('All');
  const [when, setWhen] = useState<string>('Any time');
  const [type, setType] = useState<string>('Any type');
  const [legs, setLegs] = useState<string>('Any legs');
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const money = (n: number, sign = false) => formatAmount(n, settings, { sign });

  const past = useMemo(() => bets.filter((b) => b.status !== 'pending'), [bets]);
  const since = daysAgoISO(RECENT_DAYS - 1);
  const recent = useMemo(() => past.filter((b) => settledDay(b) >= since), [past, since]);
  // Finished, but the app couldn't settle them: they wait here for a Won / Lost / Push tap.
  const toSettle = bets.filter((b) => phaseOf(b) === 'settle');

  // Each recent game with the tickets that had a leg in it.
  const gameEntries: GameEntry[] = useMemo(
    () =>
      recentGames.map((game) => {
        const entry: GameEntry = { game, single: [], parlays: [] };
        for (const b of bets) {
          const perLeg = legGames.get(b.id) ?? (games.get(b.id) ? [games.get(b.id)] : undefined);
          const ids = betEventIds(b, perLeg);
          if (!ids.includes(game.eventId)) continue;
          if (new Set(ids.filter(Boolean)).size > 1) entry.parlays.push(b);
          else entry.single.push(b);
        }
        return entry;
      }),
    [recentGames, bets, games, legGames],
  );

  // Values your tickets actually have, most used first.
  const byUse = (pick: (b: Bet) => string) => {
    const n = new Map<string, number>();
    for (const b of past) {
      const v = pick(b);
      if (v) n.set(v, (n.get(v) ?? 0) + 1);
    }
    return [...n.entries()].sort((a, c) => c[1] - a[1]);
  };
  const sports = useMemo(() => byUse((b) => b.sport), [past]);
  const books = useMemo(() => byUse((b) => b.book.trim()), [past]);
  const sinceFor = (w: string) => (WHEN_DAYS[w] ? daysAgoISO(WHEN_DAYS[w] - 1) : '');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const from = sinceFor(when);
    return past.filter((b) => {
      if (result !== 'all' && b.status !== result) return false;
      if (sport !== 'All' && b.sport !== sport) return false;
      if (book !== 'All' && b.book.trim() !== book) return false;
      if (from && settledDay(b) < from) return false;
      if (type === 'Voided legs') {
        if (!b.legs?.some((l) => l.voided || l.result === 'void')) return false;
      } else if (type === 'Same game parlays') {
        if (!matchesSearch(b, 'sgp')) return false;
      } else if (type === 'Parlays') {
        if (legCount(b) < 2) return false;
      } else if (type !== 'Any type' && typeOf(b) !== type) return false;
      if (legs !== 'Any legs' && legsOf(b) !== legs) return false;
      if (q && !matchesSearch(b, q)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [past, result, sport, book, when, type, legs, query]);

  const active: [string, () => void][] = [
    ...(result !== 'all'
      ? [[result === 'won' ? 'Won' : result === 'lost' ? 'Lost' : 'Push', () => setResult('all')] as [string, () => void]]
      : []),
    ...(when !== 'Any time' ? [[when, () => setWhen('Any time')] as [string, () => void]] : []),
    ...(sport !== 'All' ? [[sport, () => setSport('All')] as [string, () => void]] : []),
    ...(book !== 'All' ? [[book, () => setBook('All')] as [string, () => void]] : []),
    ...(type !== 'Any type' ? [[type, () => setType('Any type')] as [string, () => void]] : []),
    ...(legs !== 'Any legs' ? [[legs, () => setLegs('Any legs')] as [string, () => void]] : []),
  ];
  const clearAll = () => {
    setResult('all');
    setWhen('Any time');
    setSport('All');
    setBook('All');
    setType('Any type');
    setLegs('Any legs');
  };
  const group = (
    title: string,
    options: readonly string[] | [string, number][],
    value: string,
    set: (v: string) => void,
    all: string,
  ) => {
    const opts: [string, number | null][] = (options as any[]).map((o) =>
      Array.isArray(o) ? [o[0], o[1]] : [o, null],
    );
    if (opts.filter(([o]) => o !== all).length < 1) return null;
    return (
      <View style={styles.fGroup}>
        <Text style={styles.fTitle}>{title}</Text>
        <View style={styles.fChips}>
          {(opts[0]?.[0] === all ? opts : ([[all, null], ...opts] as [string, number | null][])).map(
            ([o, n]) => (
              <Chip
                key={o}
                label={n ? `${o} (${n})` : o}
                selected={value === o}
                onPress={() => set(value === o && o !== all ? all : o)}
              />
            ),
          )}
        </View>
      </View>
    );
  };

  // ---- one game opened: final score, your players' final stats, your tickets ----
  const opened = openGame ? gameEntries.find((e) => e.game.eventId === openGame) : undefined;
  if (opened) {
    const tickets = [...opened.single, ...opened.parlays];
    const open = tickets.filter((b) => b.status === 'pending');
    const done = tickets.filter((b) => b.status !== 'pending');
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={() => setOpenGame(null)} style={styles.back} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.backText}>‹ Past</Text>
        </Pressable>
        <GameCast
          game={opened.game}
          gameBets={opened.single}
          parlayBets={opened.parlays}
          onEditBet={onEditBet}
          tickets={
            <>
              {open.length ? (
                <TicketList
                  title={`Still open (${open.length})`}
                  bets={open}
                  showGameLines
                  onEditBet={onEditBet}
                />
              ) : null}
              {done.length ? (
                <>
                  <SectionTitle>Your tickets on this game ({done.length})</SectionTitle>
                  {done.map((b) => (
                    <CompactBet key={b.id} bet={b} variant="past" onEdit={() => onEditBet(b)} />
                  ))}
                </>
              ) : null}
            </>
          }
        />
      </ScrollView>
    );
  }

  const recentShown = result === 'all' ? recent : recent.filter((b) => b.status === result);
  const shown = view === 'recent' ? recentShown : filtered;
  const rows = byDay(shown);
  const total = shown.reduce((s, b) => s + betProfit(b), 0);
  const pool = view === 'recent' ? recent : past;
  const count = (s: ResultFilter) => pool.filter((b) => b.status === s).length;
  const resultFilter = (
    <Segmented<ResultFilter>
      value={result}
      onChange={setResult}
      options={[
        { value: 'all', label: `All (${pool.length})` },
        { value: 'won', label: `Won (${count('won')})` },
        { value: 'lost', label: `Lost (${count('lost')})` },
        { value: 'push', label: `Push (${count('push')})` },
      ]}
    />
  );

  const header = (
    <View style={{ gap: space.md, marginBottom: space.md }}>
      <Segmented<View_>
        value={view}
        onChange={setView}
        options={[
          { value: 'recent', label: `Last ${RECENT_DAYS} days` },
          { value: 'history', label: `All history (${past.length})` },
        ]}
      />

      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={(t) => {
            setQuery(t);
            // Search covers every ticket, so it shows All history.
            if (t.trim() && view === 'recent') setView('history');
          }}
          placeholder="Search team, player, 3 leg sgp…"
          placeholderTextColor={colors.textFaint}
          style={[styles.search, { flex: 1, minWidth: 0 }]}
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        <Pressable
          onPress={() => {
            // Filters work on every ticket (All history).
            setShowFilters((v) => (view === 'recent' ? true : !v));
            setView('history');
          }}
          style={[styles.filterBtn, (showFilters || active.length > 0) && styles.filterBtnOn]}
          accessibilityRole="button"
          accessibilityLabel="Filters"
        >
          <Text style={[styles.filterBtnText, (showFilters || active.length > 0) && { color: colors.bg }]}>
            Filters{active.length ? ` (${active.length})` : ''}
          </Text>
        </Pressable>
      </View>
      {view === 'recent' ? (
        <>
          {toSettle.length ? (
            <View>
              <TicketList
                title={`✍️ Needs your call (${toSettle.length})`}
                bets={toSettle}
                showGameLines
                onEditBet={onEditBet}
              />
              <Text style={styles.note}>
                The games are over but the app couldn't grade these (usually a player who didn't
                play, or a half / quarter bet). Check your ticket and tap Won, Lost or Push.
              </Text>
            </View>
          ) : null}
          {gameEntries.length ? (
            <View>
              <SectionTitle>
                Recent games ({gameEntries.length}) · tap for final stats
              </SectionTitle>
              {gameEntries.map((e) => (
                <GameRow key={e.game.eventId} entry={e} onPress={() => setOpenGame(e.game.eventId)} />
              ))}
            </View>
          ) : null}
          <SectionTitle>Recent tickets</SectionTitle>
          {resultFilter}
        </>
      ) : (
        <>
          {resultFilter}
          {showFilters ? (
            <View style={styles.fPanel}>
              {group(
                'Result',
                [
                  ['Won', count('won')],
                  ['Lost', count('lost')],
                  ...(count('push') ? [['Push', count('push')] as [string, number]] : []),
                ] as [string, number][],
                result === 'all' ? 'Any result' : result === 'won' ? 'Won' : result === 'lost' ? 'Lost' : 'Push',
                (v) => setResult(v === 'Won' ? 'won' : v === 'Lost' ? 'lost' : v === 'Push' ? 'push' : 'all'),
                'Any result',
              )}
              {group('When', WHEN, when, setWhen, 'Any time')}
              {group('Sport', sports, sport, setSport, 'All')}
              {group('Book', books, book, setBook, 'All')}
              {group('Type', TYPES, type, setType, 'Any type')}
              {group('Legs', LEGS, legs, setLegs, 'Any legs')}
              <View style={styles.fFooter}>
                {active.length ? (
                  <Pressable onPress={clearAll} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.fClear}>Clear all</Text>
                  </Pressable>
                ) : (
                  <View />
                )}
                <Pressable onPress={() => setShowFilters(false)} accessibilityRole="button" style={styles.fDone}>
                  <Text style={styles.fDoneText}>Show {filtered.length} ticket{filtered.length === 1 ? '' : 's'}</Text>
                </Pressable>
              </View>
            </View>
          ) : active.length ? (
            <View style={styles.fChips}>
              {active.map(([label, off]) => (
                <Pressable key={label} onPress={off} style={styles.activeChip} accessibilityRole="button">
                  <Text style={styles.activeChipText}>{label} ✕</Text>
                </Pressable>
              ))}
              <Pressable onPress={clearAll} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.fClear}>Clear all</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      )}
      <DotLegend />
      {shown.length ? (
        <Text style={styles.total}>
          {shown.length} ticket{shown.length === 1 ? '' : 's'} ·{' '}
          <Text style={{ color: profitColor(total) }}>{money(total, true)}</Text>
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => (r.kind === 'day' ? `d-${r.date}` : r.bet.id)}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      renderItem={({ item }) =>
        item.kind === 'day' ? (
          <View style={styles.day}>
            <Text style={styles.dayText}>{formatDate(item.date)}</Text>
            <Text style={[styles.dayText, { color: profitColor(item.profit) }]}>
              {money(item.profit, true)}
            </Text>
          </View>
        ) : (
          <CompactBet bet={item.bet} variant="past" onEdit={() => onEditBet(item.bet)} />
        )
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>
            {view === 'recent'
              ? result !== 'all' && recent.length
                ? `No ${result === 'won' ? 'wins' : result === 'lost' ? 'losses' : 'pushes'} in the last ${RECENT_DAYS} days`
                : `Nothing settled in the last ${RECENT_DAYS} days`
              : past.length === 0
                ? 'No finished tickets yet'
                : 'No matching tickets'}
          </Text>
          <Text style={styles.emptyText}>
            {view === 'recent'
              ? 'Older tickets are under All history.'
              : past.length === 0
                ? 'Tickets land here once they win, lose or push.'
                : 'Try a different filter or search.'}
          </Text>
          {view === 'recent' && past.length ? (
            <Pressable onPress={() => setView('history')} accessibilityRole="button">
              <Text style={[styles.backText, { marginTop: space.md }]}>See all history ›</Text>
            </Pressable>
          ) : null}
        </View>
      }
      ListFooterComponent={
        view === 'recent' && rows.length && past.length > recent.length ? (
          <Pressable onPress={() => setView('history')} style={styles.more} accessibilityRole="button">
            <Text style={styles.moreText}>
              See all history ({past.length - recent.length} older ticket
              {past.length - recent.length === 1 ? '' : 's'}) ›
            </Text>
          </Pressable>
        ) : undefined
      }
    />
  );
}


const styles = StyleSheet.create({
  container: { padding: space.lg, paddingBottom: 120 },
  back: { marginBottom: space.sm },
  backText: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  search: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 16,
  },
  note: { color: colors.textFaint, fontSize: 12, lineHeight: 17, marginTop: -space.xs },
  searchRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  filterBtn: {
    flexShrink: 0,
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 12,
  },
  filterBtnOn: { backgroundColor: colors.accent },
  filterBtnText: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  fPanel: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: space.md,
    gap: space.md,
  },
  fGroup: { gap: 6 },
  fTitle: { color: colors.textDim, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  fChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  fFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fClear: { color: colors.loss, fontSize: 14, fontWeight: '800' },
  fDone: { backgroundColor: colors.accent, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: 10 },
  fDoneText: { color: colors.bg, fontSize: 15, fontWeight: '900' },
  activeChip: {
    backgroundColor: colors.accent + '22',
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  activeChipText: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  total: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  day: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: space.sm,
    marginBottom: 6,
  },
  dayText: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  more: {
    marginTop: space.md,
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  empty: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  emptyText: { color: colors.textDim, fontSize: 14, marginTop: 6 },
});
