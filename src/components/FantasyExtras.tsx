import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { FantasyPlayer, FantasyTeam, FantasyWeek, NflGame, powerScores, statLine } from '../fantasy';
import type { LiveGame } from '../live';
import { colors, radius, space } from '../theme';
import { Card, Segmented } from './ui';

const pts1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const short = (p: FantasyPlayer) => {
  const w = p.name.split(' ');
  return p.pos === 'D/ST' || w.length < 2 ? p.name : `${w[0][0]}. ${w.slice(1).join(' ')}`;
};
const INJ: Record<string, string> = { QUESTIONABLE: 'Questionable', DOUBTFUL: 'Doubtful', OUT: 'OUT', INJURY_RESERVE: 'IR' };

/** Every started player this week with the fantasy team that owns him. */
export function startersWithOwner(week: FantasyWeek) {
  const out: { p: FantasyPlayer; teamId: number }[] = [];
  for (const m of week.matchups)
    for (const s of [m.home, m.away]) for (const p of s.starters) out.push({ p, teamId: s.teamId });
  return out;
}

// ---------- ticker ----------

/**
 * A crawl across the top of the tab: your matchup, the week's leaders, busts,
 * injuries and big lines, like the Game Day HQ ticker.
 */
export function FantasyTicker({ items }: { items: string[] }) {
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  const text = items.join('     •     ');
  useEffect(() => {
    if (!w) return;
    x.setValue(0);
    const loop = Animated.loop(
      Animated.timing(x, { toValue: -w, duration: Math.max(8000, w * 28), easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [w, text, x]);
  if (!items.length) return null;
  return (
    <View style={styles.ticker}>
      <Text style={styles.tickerTag}>LIVE</Text>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
          <Text style={styles.tickerText} numberOfLines={1} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
            {text + '     •     '}
          </Text>
          <Text style={styles.tickerText} numberOfLines={1}>
            {text + '     •     '}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

const nameKey = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * What the ticker says, mixed so news, fantasy and games alternate: your
 * matchup, close fantasy matchups, big games (100-yard / 300-yard / multi-TD
 * days, with who owns the player), close NFL games late, the week's injuries
 * on rostered players, leaders and busts, and ESPN's breaking news.
 */
export function tickerItems(
  week: FantasyWeek,
  myTeamId: number | undefined,
  games: Record<string, NflGame>,
  boxes: Record<string, LiveGame> = {},
  news: string[] = [],
): string[] {
  const team = (id: number) => week.teams[id]?.name ?? 'Team';
  const all = startersWithOwner(week);
  const owner = new Map<string, number>();
  for (const m of week.matchups)
    for (const sd of [m.home, m.away]) for (const p of [...sd.starters, ...sd.bench]) owner.set(nameKey(p.name), sd.teamId);
  const yetToPlay = (sd: { starters: FantasyPlayer[] }) =>
    sd.starters.filter((p) => games[p.team] && games[p.team].state !== 'post').length;

  const fantasy: string[] = [];
  const mine = week.matchups.find((m) => m.home.teamId === myTeamId || m.away.teamId === myTeamId);
  if (mine) {
    const us = mine.home.teamId === myTeamId ? mine.home : mine.away;
    const them = us === mine.home ? mine.away : mine.home;
    const d = us.pts - them.pts;
    fantasy.push(
      `${d >= 0 ? '🟢' : '🔴'} ${team(us.teamId)} ${pts1(us.pts)} – ${pts1(them.pts)} ${team(them.teamId)}${
        Math.abs(d) < 0.05 ? ' · TIED' : d > 0 ? ` · up ${pts1(d)}` : ` · down ${pts1(-d)}`
      }`,
    );
  }
  // Close matchups anywhere in the league, with players still to play.
  for (const m of week.matchups) {
    const d = Math.abs(m.home.pts - m.away.pts);
    const left = yetToPlay(m.home) + yetToPlay(m.away);
    if (d < 12 && (left > 0 || !Object.keys(games).length))
      fantasy.push(
        `😬 CLOSE: ${team(m.away.teamId)} ${pts1(m.away.pts)} – ${pts1(m.home.pts)} ${team(m.home.teamId)}${left ? ` · ${left} still to play` : ''}`,
      );
  }
  for (const { p, teamId } of [...all].sort((a, b) => b.p.pts - a.p.pts).slice(0, 3))
    fantasy.push(`🔥 ${short(p)} ${pts1(p.pts)} pts (${team(teamId)})`);
  for (const { p, teamId } of busts(week, games).slice(0, 3))
    fantasy.push(`🥶 BUST: ${short(p)} ${pts1(p.pts)} on ${pts1(p.proj)} projected (${team(teamId)})`);

  // Big games from the box scores.
  const big: string[] = [];
  for (const box of Object.values(boxes)) {
    for (const [key, groups] of box.players) {
      const n = (g: string, k: string) => Number(String(groups[g]?.[k] ?? '0').split('/')[0]) || 0;
      const tds = n('passing', 'TD') + n('rushing', 'TD') + n('receiving', 'TD');
      const hot = n('passing', 'YDS') >= 300 || n('rushing', 'YDS') >= 100 || n('receiving', 'YDS') >= 100 || n('rushing', 'TD') + n('receiving', 'TD') >= 2 || n('passing', 'TD') >= 4;
      if (!hot) continue;
      const name = box.playerNames.get(key) ?? key;
      const own = owner.get(nameKey(name));
      big.push(`💥 BIG GAME: ${name} ${statLine(groups)}${own !== undefined ? ` (${team(own)})` : tds ? ' (free agent!)' : ''}`);
    }
  }

  // Close NFL games late.
  const nfl: string[] = [];
  const seen = new Set<NflGame>();
  for (const g of Object.values(games)) {
    if (seen.has(g)) continue;
    seen.add(g);
    if (g.state === 'in' && /Q4|4th|OT/i.test(g.detail) && Math.abs(g.away.score - g.home.score) <= 8)
      nfl.push(`🏈 CLOSE GAME: ${g.away.abbr} ${g.away.score} – ${g.home.abbr} ${g.home.score} · ${g.detail.replace(/\s*-\s*/, ' ')}`);
  }

  // The week's injuries on anyone rostered.
  const hurt: string[] = [];
  for (const m of week.matchups)
    for (const sd of [m.home, m.away])
      for (const p of [...sd.starters, ...sd.bench])
        if (INJ[p.inj]) hurt.push(`🚑 ${short(p)} (${p.team}) ${INJ[p.inj]} · ${team(sd.teamId)}`);

  const newsItems = news.slice(0, 8).map((h) => `📰 ${h}`);
  // Deal them out in turn so every kind keeps showing up.
  // Keep one lap of the ticker to a few minutes: most important first in each kind.
  big.sort((a, b) => Number(b.includes(') ') && !b.includes('free agent')) - Number(a.includes(') ') && !a.includes('free agent')));
  const lists = [fantasy.slice(0, 10), big.slice(0, 8), newsItems, hurt.slice(0, 10), nfl.slice(0, 4)];
  const out: string[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

// ---------- leaders & busts ----------

/** Starters whose game is over (or nearly) and scored well under projection, worst first. */
export function busts(week: FantasyWeek, games: Record<string, NflGame>) {
  return startersWithOwner(week)
    .filter(({ p }) => {
      const g = games[p.team];
      const over = g?.state === 'post' || (g?.state === 'in' && /Q4|4th/i.test(g.detail));
      return over && p.proj >= 5 && p.pts < p.proj * 0.6;
    })
    .sort((a, b) => b.p.proj - b.p.pts - (a.p.proj - a.p.pts));
}

export function LeadersBusts({
  week,
  games,
  myTeamId,
}: {
  week: FantasyWeek;
  games: Record<string, NflGame>;
  myTeamId?: number;
}) {
  const [tab, setTab] = useState<'leaders' | 'busts'>('leaders');
  const all = startersWithOwner(week);
  const list =
    tab === 'leaders' ? [...all].sort((a, b) => b.p.pts - a.p.pts).slice(0, 8) : busts(week, games).slice(0, 8);
  return (
    <Card style={{ padding: 0 }}>
      <View style={{ padding: space.sm }}>
        <Segmented<'leaders' | 'busts'>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'leaders', label: '🔥 Leaders' },
            { value: 'busts', label: '🥶 Biggest Busts' },
          ]}
        />
      </View>
      {list.length ? (
        list.map(({ p, teamId }, i) => (
          <View key={`${p.id}-${teamId}`} style={[styles.row, i > 0 && styles.divider, teamId === myTeamId && styles.mine]}>
            <Text style={styles.rank}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {short(p)} <Text style={styles.pos}>{p.pos}</Text>
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {week.teams[teamId]?.name ?? 'Team'} · {p.team}
                {tab !== 'leaders' ? ` · proj ${pts1(p.proj)}` : ''}
              </Text>
            </View>
            <Text style={[styles.big, tab === 'leaders' ? { color: colors.accent } : { color: colors.loss }]}>
              {pts1(p.pts)}
            </Text>
          </View>
        ))
      ) : (
        <Text style={styles.empty}>
          {tab === 'busts' ? 'No busts yet. Players show up here once their game is nearly over.' : 'No games have started yet.'}
        </Text>
      )}
    </Card>
  );
}

// ---------- standings ----------

type Sort = 'power' | 'division' | 'overall';

export function Standings({ week, myTeamId }: { week: FantasyWeek; myTeamId?: number }) {
  const hasDivs = Object.keys(week.divisions).length > 1;
  const [sort, setSort] = useState<Sort>('power');
  const power = useMemo(() => powerScores(week), [week]);
  const teams = Object.values(week.teams);
  const byRecord = (a: FantasyTeam, b: FantasyTeam) =>
    b.wins - a.wins || a.losses - b.losses || b.pointsFor - a.pointsFor;
  const groups: { title?: string; teams: FantasyTeam[] }[] =
    sort === 'power'
      ? [{ teams: [...teams].sort((a, b) => (power[b.id] ?? 0) - (power[a.id] ?? 0)) }]
      : sort === 'division' && hasDivs
        ? Object.entries(week.divisions).map(([id, title]) => ({
            title,
            teams: teams.filter((t) => t.divisionId === Number(id)).sort(byRecord),
          }))
        : [{ teams: [...teams].sort(byRecord) }];
  return (
    <View style={{ gap: space.sm }}>
      <Segmented<Sort>
        value={sort}
        onChange={setSort}
        options={[
          { value: 'power', label: 'Power' },
          ...(hasDivs ? [{ value: 'division' as Sort, label: 'Division' }] : []),
          { value: 'overall', label: 'Overall' },
        ]}
      />
      {groups.map((g, gi) => (
        <Card key={gi} style={{ padding: 0 }}>
          {g.title ? <Text style={styles.divTitle}>{g.title}</Text> : null}
          <View style={[styles.row, styles.head]}>
            <Text style={styles.rank}>#</Text>
            <Text style={[styles.headText, { flex: 1 }]}>Team</Text>
            <Text style={[styles.headText, styles.col]}>W-L</Text>
            <Text style={[styles.headText, styles.colWide]}>{sort === 'power' ? 'Power' : 'PF'}</Text>
          </View>
          {g.teams.map((t, i) => (
            <View key={t.id} style={[styles.row, styles.divider, t.id === myTeamId && styles.mine]}>
              <Text style={styles.rank}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, t.id === myTeamId && { color: colors.accent }]} numberOfLines={1}>
                  {t.name}
                </Text>
                <Text style={styles.sub}>
                  {t.streak ? `${t.streak} · ` : ''}PA {pts1(t.pointsAgainst)}
                </Text>
              </View>
              <Text style={[styles.rec, styles.col]}>
                {t.wins}-{t.losses}
                {t.ties ? `-${t.ties}` : ''}
              </Text>
              <Text style={[styles.rec, styles.colWide]}>
                {sort === 'power' ? (power[t.id] ?? 0).toFixed(1) : pts1(t.pointsFor)}
              </Text>
            </View>
          ))}
        </Card>
      ))}
      {sort === 'power' ? (
        <Text style={styles.note}>Power = points scored per game (55%) + record (35%) + this week's projection (10%).</Text>
      ) : null}
    </View>
  );
}

// ---------- celebrations ----------

export interface Celebration {
  id: number;
  emoji: string;
  title: string;
  sub: string;
  good: boolean;
}

/**
 * Watches your matchup between refreshes: a starter of yours jumping 5.5+
 * points (usually a touchdown), a 100-yard / 20-point day, taking or losing
 * the lead. Returns the newest moment to celebrate.
 */
export function useCelebrations(week: FantasyWeek | null, myTeamId: number | undefined) {
  const prev = useRef<{ pts: Record<string, number>; lead: number } | null>(null);
  const seenBig = useRef(new Set<string>());
  const [moment, setMoment] = useState<Celebration | null>(null);
  useEffect(() => {
    if (!week || myTeamId === undefined) return;
    const m = week.matchups.find((x) => x.home.teamId === myTeamId || x.away.teamId === myTeamId);
    if (!m) return;
    const us = m.home.teamId === myTeamId ? m.home : m.away;
    const them = us === m.home ? m.away : m.home;
    const pts: Record<string, number> = {};
    for (const p of us.starters) pts[`${p.id}`] = p.pts;
    const lead = Math.sign(Math.round((us.pts - them.pts) * 100));
    const before = prev.current;
    prev.current = { pts, lead };
    if (!before) return; // first look: nothing to celebrate yet
    const moments: Celebration[] = [];
    for (const p of us.starters) {
      const was = before.pts[`${p.id}`];
      if (was !== undefined && p.pts - was >= 5.5)
        moments.push({ id: Date.now(), emoji: '🎉', title: `${short(p)} +${pts1(p.pts - was)}!`, sub: `Now ${pts1(p.pts)} pts for ${week.teams[myTeamId]?.name ?? 'you'}`, good: true });
      if (p.pts >= 20 && !seenBig.current.has(`${p.id}`)) {
        seenBig.current.add(`${p.id}`);
        if (was !== undefined && was < 20)
          moments.push({ id: Date.now() + 1, emoji: '🔥', title: `${short(p)} is cooking`, sub: `${pts1(p.pts)} fantasy points and counting`, good: true });
      }
    }
    if (lead && before.lead && lead !== before.lead)
      moments.push(
        lead > 0
          ? { id: Date.now() + 2, emoji: '📈', title: 'You take the lead!', sub: `${pts1(us.pts)} – ${pts1(them.pts)}`, good: true }
          : { id: Date.now() + 2, emoji: '📉', title: 'You fell behind', sub: `${pts1(us.pts)} – ${pts1(them.pts)}`, good: false },
      );
    if (moments.length) setMoment(moments[moments.length - 1]);
  }, [week, myTeamId]);
  return { moment, clear: () => setMoment(null) };
}

const CONFETTI = ['🎉', '🏈', '✨', '💥', '🎊', '🔥'];

/** Full-width pop with falling confetti; taps away, or goes by itself. */
export function CelebrationPop({ moment, onDone }: { moment: Celebration | null; onDone: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!moment) return;
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 3800, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(
      () => onDone(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment?.id]);
  if (!moment) return null;
  const pieces = moment.good ? Array.from({ length: 18 }, (_, i) => i) : [];
  return (
    <Pressable style={styles.popWrap} onPress={onDone} accessibilityRole="button">
      {pieces.map((i) => (
        <Animated.Text
          key={i}
          style={[
            styles.confetti,
            {
              left: `${(i * 53) % 100}%`,
              transform: [
                { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-40, 520 + (i % 5) * 40] }) },
                { rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${(i % 2 ? 1 : -1) * 360}deg`] }) },
              ],
              opacity: a.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            },
          ]}
        >
          {CONFETTI[i % CONFETTI.length]}
        </Animated.Text>
      ))}
      <Animated.View
        style={[
          styles.pop,
          { borderColor: moment.good ? colors.accent : colors.loss },
          { opacity: a.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }) },
        ]}
      >
        <Text style={styles.popEmoji}>{moment.emoji}</Text>
        <Text style={styles.popTitle}>{moment.title}</Text>
        <Text style={styles.popSub}>{moment.sub}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ticker: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    height: 34,
  },
  tickerTag: {
    backgroundColor: colors.loss,
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 8,
    height: 34,
    lineHeight: 34,
  },
  tickerText: { color: colors.text, fontSize: 13, fontWeight: '700', paddingLeft: space.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: 9, gap: space.sm },
  head: { paddingVertical: 6 },
  headText: { color: colors.textFaint, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border + '55' },
  mine: { backgroundColor: colors.accent + '18' },
  rank: { color: colors.textFaint, fontSize: 13, fontWeight: '800', width: 20 },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  pos: { color: colors.sky, fontSize: 11, fontWeight: '900' },
  sub: { color: colors.textFaint, fontSize: 12 },
  big: { fontSize: 17, fontWeight: '900' },
  rec: { color: colors.textDim, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  col: { width: 44, textAlign: 'right' },
  colWide: { width: 54, textAlign: 'right' },
  divTitle: { color: colors.sky, fontSize: 13, fontWeight: '900', padding: space.md, paddingBottom: 4 },
  note: { color: colors.textFaint, fontSize: 12 },
  empty: { color: colors.textDim, fontSize: 14, padding: space.lg, textAlign: 'center' },
  popWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: 140,
    zIndex: 50,
  },
  confetti: { position: 'absolute', top: 0, fontSize: 26 },
  pop: {
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingVertical: space.lg,
    paddingHorizontal: space.xl,
    alignItems: 'center',
    maxWidth: 340,
  },
  popEmoji: { fontSize: 44 },
  popTitle: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: 4 },
  popSub: { color: colors.textDim, fontSize: 15, textAlign: 'center', marginTop: 4 },
});
