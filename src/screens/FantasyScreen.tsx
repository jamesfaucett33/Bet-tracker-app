import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Field, SectionTitle, notify } from '../components/ui';
import {
  currentSeason,
  fetchFantasyWeek,
  FantasyConfig,
  FantasyError,
  FantasyPlayer,
  FantasySide,
  FantasyWeek,
  fetchNflWeek,
  fetchNflNews,
  gameLabel,
  statLine,
  NflGame,
  loadFantasyConfig,
  loadFantasyFromAccount,
  parseLeagueId,
  saveFantasyConfig,
  winChance,
} from '../fantasy';
import { betMarkets } from '../markets';
import { CelebrationPop, FantasyTicker, LeadersBusts, Standings, tickerItems, useCelebrations } from '../components/FantasyExtras';
import { fetchLiveGame, findPlayerKey, LiveGame } from '../live';
import { useStore } from '../store';
import { colors, radius, space } from '../theme';

const pts = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const pts1 = (n: number | null) => (n === null ? '—' : (Math.round(n * 10) / 10).toFixed(1));
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** This week's NFL games by team, for each player's game status. */
const GamesCtx = createContext<Record<string, NflGame>>({});
/** Box scores by ESPN event id, for each player's stat line. */
const BoxCtx = createContext<Record<string, LiveGame>>({});
const finals = new Map<string, LiveGame>(); // finished games never change

/** Box scores for every live or finished game with a player from these matchups. */
async function loadBoxes(week: FantasyWeek, games: Record<string, NflGame>): Promise<Record<string, LiveGame>> {
  const teams = new Set<string>();
  for (const m of week.matchups)
    for (const side of [m.home, m.away]) for (const p of [...side.starters, ...side.bench]) if (p.team) teams.add(p.team);
  const ids = new Set<string>();
  for (const t of teams) {
    const g = games[t];
    if (g && g.state !== 'pre' && g.eventId) ids.add(g.eventId);
  }
  const out: Record<string, LiveGame> = {};
  await Promise.all(
    [...ids].map(async (id) => {
      const cached = finals.get(id);
      if (cached) {
        out[id] = cached;
        return;
      }
      const g = await fetchLiveGame('NFL', id).catch(() => null);
      if (!g) return;
      out[id] = g;
      if (g.state === 'post') finals.set(id, g);
    }),
  );
  return out;
}

const INJ: Record<string, string> = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'OUT', INJURY_RESERVE: 'IR', SUSPENSION: 'SUS' };

/**
 * Fantasy: follow your ESPN fantasy football league inside BetKeyper. Your
 * matchup (live score, projection, win chance, both lineups), the rest of the
 * league and the standings. Players who are also on your open bets get a 🎟️.
 */
export function FantasyScreen() {
  const { bets } = useStore();
  const [cfg, setCfg] = useState<FantasyConfig | null>(() => loadFantasyConfig());
  const [week, setWeek] = useState<FantasyWeek | null>(null);
  const [error, setError] = useState<FantasyError | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  // Matchup week being viewed (undefined = this week).
  const [period, setPeriod] = useState<number | undefined>(undefined);
  const [weekNote, setWeekNote] = useState('');
  const [pickingTeam, setPickingTeam] = useState(false);
  const [games, setGames] = useState<Record<string, NflGame>>({});
  const [boxes, setBoxes] = useState<Record<string, LiveGame>>({});
  const [news, setNews] = useState<string[]>([]);
  // Headlines for the ticker, every 10 minutes.
  useEffect(() => {
    const get = () => fetchNflNews().then(setNews).catch(() => {});
    get();
    const t = setInterval(get, 10 * 60_000);
    return () => clearInterval(t);
  }, []);
  // Connected on another device? Pick it up from the account.
  const [checkingAccount, setCheckingAccount] = useState(!cfg);
  useEffect(() => {
    if (cfg) return;
    let live = true;
    loadFantasyFromAccount().then((c) => {
      if (!live) return;
      if (c) setCfg(c);
      setCheckingAccount(false);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async (c: FantasyConfig, period?: number) => {
    setLoading(true);
    try {
      const w = await fetchFantasyWeek(c, period);
      // Another week's NFL games for past / future weeks; this week's otherwise.
      const g = await fetchNflWeek(w.period === w.currentPeriod ? undefined : w.week).catch(() => null);
      setWeek(w);
      setWeekNote(
        period !== undefined && w.period !== period
          ? 'Other weeks of a private league need the latest espn-fantasy server update. Showing this week.'
          : '',
      );
      if (g) {
        setGames(g);
        loadBoxes(w, g).then(setBoxes).catch(() => {});
      }
      setError(null);
    } catch (e) {
      setError(e instanceof FantasyError ? e : new FantasyError('Something went wrong.', 'network'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh every minute while the tab is open (scores move during games).
  useEffect(() => {
    if (!cfg || editing) return;
    load(cfg, period);
    // Only this week changes; past weeks are final.
    if (period !== undefined) return;
    const t = setInterval(() => load(cfg), 60_000);
    return () => clearInterval(t);
  }, [cfg, editing, load, period]);

  // Players on open bets (for the 🎟️ marker).
  const betPlayers = useMemo(() => {
    const s = new Set<string>();
    for (const b of bets) {
      if (b.status !== 'pending') continue;
      for (const m of betMarkets(b)) if (m.market?.kind === 'player') s.add(norm(m.market.player));
    }
    return s;
  }, [bets]);

  const isNow = !!week && week.period === week.currentPeriod;
  // Celebrate this week only, never while browsing other weeks.
  const { moment, clear } = useCelebrations(isNow ? week : null, cfg?.teamId);

  if (!cfg && checkingAccount)
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );

  if (!cfg || editing)
    return (
      <ConnectView
        initial={cfg}
        onCancel={cfg ? () => setEditing(false) : undefined}
        onConnected={(c, w) => {
          saveFantasyConfig(c);
          setCfg(c);
          setWeek(w);
          setError(null);
          setEditing(false);
        }}
      />
    );

  if (!week)
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <Text style={styles.errTitle}>Couldn't load your league</Text>
            <Text style={styles.errText}>{error.message}</Text>
            <Button title="Try again" onPress={() => load(cfg)} style={{ marginTop: space.lg }} />
            <Button title="Change league" variant="secondary" onPress={() => setEditing(true)} style={{ marginTop: space.sm }} />
          </>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );

  // No team picked yet (or it left the league): pick one.
  if (pickingTeam || cfg.teamId === undefined || !week.teams[cfg.teamId])
    return (
      <TeamPicker
        week={week}
        current={cfg.teamId}
        onPick={(id) => {
          const next = { ...cfg, teamId: id };
          saveFantasyConfig(next);
          setCfg(next);
          setPickingTeam(false);
        }}
      />
    );

  const mine = week.matchups.find((m) => m.home.teamId === cfg.teamId || m.away.teamId === cfg.teamId);
  const others = week.matchups.filter((m) => m !== mine);
  const onBet = (p: FantasyPlayer) => betPlayers.has(norm(p.name));

  return (
    <GamesCtx.Provider value={games}>
    <BoxCtx.Provider value={boxes}>
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(cfg)} tintColor={colors.accent} />}
    >
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.league} numberOfLines={1}>
            🏈 {week.leagueName}
          </Text>
          <Text style={styles.weekText}>
            {isNow ? 'This week' : week.isPast ? 'Final' : 'Coming up'} · ESPN
          </Text>
          <Pressable onPress={() => setPickingTeam(true)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.youText}>
              You: <Text style={{ color: colors.text }}>{week.teams[cfg.teamId]?.name}</Text>
              <Text style={styles.link}>  · Switch team</Text>
            </Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.link}>Change</Text>
        </Pressable>
      </View>
      {error ? <Text style={styles.stale}>⚠️ {error.message} Showing the last scores.</Text> : null}
      <View style={styles.weekNav}>
        <Pressable
          onPress={() => setPeriod(Math.max(1, week.period - 1))}
          disabled={week.period <= 1 || loading}
          accessibilityRole="button"
          accessibilityLabel="Previous week"
          hitSlop={10}
          style={[styles.weekArrow, week.period <= 1 && { opacity: 0.3 }]}
        >
          <Text style={styles.weekArrowText}>◀</Text>
        </Pressable>
        <View style={{ alignItems: 'center', flex: 1 }}>
          <Text style={styles.weekBig}>Week {week.period}</Text>
          {!isNow ? (
            <Pressable onPress={() => setPeriod(undefined)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>Back to this week</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setPeriod(Math.min(week.lastPeriod, week.period + 1))}
          disabled={week.period >= week.lastPeriod || loading}
          accessibilityRole="button"
          accessibilityLabel="Next week"
          hitSlop={10}
          style={[styles.weekArrow, week.period >= week.lastPeriod && { opacity: 0.3 }]}
        >
          <Text style={styles.weekArrowText}>▶</Text>
        </Pressable>
      </View>
      {weekNote ? <Text style={styles.stale}>{weekNote}</Text> : null}
      {isNow ? <FantasyTicker items={tickerItems(week, cfg.teamId, games, boxes, news)} /> : null}

      {mine ? (
        <MatchupCard
          week={week}
          us={mine.home.teamId === cfg.teamId ? mine.home : mine.away}
          them={mine.home.teamId === cfg.teamId ? mine.away : mine.home}
          onBet={onBet}
          startOpen
          mine
        />
      ) : (
        <Card>
          <Text style={styles.errText}>
            No matchup for your team {isNow ? 'this week' : `in week ${week.period}`} (bye week or out of the playoffs).
          </Text>
        </Card>
      )}

      {others.length ? <SectionTitle>Around the league</SectionTitle> : null}
      {others.map((m) => (
        <MatchupCard key={m.id} week={week} us={m.away} them={m.home} onBet={onBet} />
      ))}

      <SectionTitle>This week</SectionTitle>
      <LeadersBusts week={week} games={games} myTeamId={cfg.teamId} />

      <SectionTitle>Standings</SectionTitle>
      <Standings week={week} myTeamId={cfg.teamId} />
      <Text style={styles.foot}>Updates every minute · pull down to refresh</Text>
    </ScrollView>
    <CelebrationPop moment={moment} onDone={clear} />
    </BoxCtx.Provider>
    </GamesCtx.Provider>
  );
}

function MatchupCard({
  week,
  us,
  them,
  onBet,
  startOpen = false,
  mine = false,
}: {
  week: FantasyWeek;
  us: FantasySide;
  them: FantasySide;
  onBet: (p: FantasyPlayer) => boolean;
  startOpen?: boolean;
  mine?: boolean;
}) {
  // Tap the score to show or hide the lineups.
  const [open, setOpen] = useState(startOpen);
  const p = winChance(us, them);
  const phase: 'past' | 'now' | 'future' = week.isPast ? 'past' : week.isFuture ? 'future' : 'now';
  const me = week.teams[us.teamId];
  const opp = week.teams[them.teamId];
  const rows = Math.max(us.starters.length, them.starters.length);
  // Open the bench when one of your benched players is on a bet.
  const [bench, setBench] = useState(() => us.bench.some(onBet));
  return (
    <Card style={[{ padding: 0, overflow: 'hidden' }, mine && { borderColor: colors.accent }]}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Hide lineups' : 'Show lineups'}
      >
      <View style={styles.score}>
        <Side name={me?.name} rec={me} side={us} lead={us.pts >= them.pts} phase={phase} />
        <Text style={styles.vs}>VS</Text>
        <Side name={opp?.name} rec={opp} side={them} lead={them.pts > us.pts} right phase={phase} />
      </View>
      {phase === 'future' ? null : week.isPast ? (
        <Text style={[styles.finalText, { color: us.pts > them.pts ? colors.accent : us.pts < them.pts ? colors.loss : colors.textDim }]}>
          FINAL · {us.pts === them.pts ? 'Tie' : `${(us.pts > them.pts ? me : opp)?.name ?? 'Team'} won by ${pts1(Math.abs(us.pts - them.pts))}`}
        </Text>
      ) : (
        <View style={styles.wp}>
          <Text style={styles.wpText}>WIN {Math.round(p * 100)}%</Text>
          <View style={styles.wpBar}>
            <View style={[styles.wpFill, { width: `${Math.max(2, p * 100)}%` }]} />
          </View>
          <Text style={styles.wpText}>{Math.round((1 - p) * 100)}%</Text>
        </View>
      )}
      <Text style={styles.toggle}>
        {rows === 0
          ? 'Lineups show here once they\'re set'
          : open
            ? 'Hide lineups ▴'
            : `Show lineups ▾${[...us.starters, ...us.bench, ...them.starters, ...them.bench].some(onBet) ? '  🎟️' : ''}`}
      </Text>
      </Pressable>
      {open && rows > 0 ? (
      <>
      {Array.from({ length: rows }, (_, i) => {
        const a = us.starters[i];
        const b = them.starters[i];
        return (
          <View key={i} style={[styles.lineRow, i % 2 === 1 && { backgroundColor: colors.surfaceAlt + '55' }]}>
            <PlayerCell p={a} onBet={a ? onBet(a) : false} />
            <Text style={styles.slot}>{a?.slot || b?.slot || ''}</Text>
            <PlayerCell p={b} onBet={b ? onBet(b) : false} right />
          </View>
        );
      })}
      <Pressable onPress={() => setBench((v) => !v)} accessibilityRole="button" style={styles.benchBtn}>
        <Text style={styles.link}>{bench ? 'Hide bench ▴' : `Bench (${us.bench.length}) ▾`}</Text>
      </Pressable>
      {bench
        ? Array.from({ length: Math.max(us.bench.length, them.bench.length) }, (_, i) => {
            const a = us.bench[i];
            const b = them.bench[i];
            return (
              <View key={`b${i}`} style={[styles.lineRow, { opacity: 0.75 }]}>
                <PlayerCell p={a} onBet={a ? onBet(a) : false} />
                <Text style={styles.slot}>BN</Text>
                <PlayerCell p={b} onBet={b ? onBet(b) : false} right />
              </View>
            );
          })
        : null}
      </>
      ) : null}
    </Card>
  );
}

function Side({
  name,
  rec,
  side,
  lead,
  right,
  phase = 'now',
}: {
  name?: string;
  rec?: { wins: number; losses: number; ties: number };
  side: FantasySide;
  lead: boolean;
  right?: boolean;
  phase?: 'past' | 'now' | 'future';
}) {
  return (
    <View style={{ flex: 1, alignItems: right ? 'flex-end' : 'flex-start' }}>
      <Text style={styles.teamName} numberOfLines={2}>
        {name ?? 'Team'}
      </Text>
      {rec ? (
        <Text style={styles.teamRec}>
          {rec.wins}-{rec.losses}
          {rec.ties ? `-${rec.ties}` : ''}
        </Text>
      ) : null}
      {phase === 'future' ? (
        side.proj ? <Text style={styles.proj}>proj {pts1(side.proj)}</Text> : null
      ) : (
        <Text style={[styles.bigPts, lead && { color: colors.accent }]}>{pts(side.pts)}</Text>
      )}
      {phase === 'now' ? (
        <>
          <Text style={styles.proj}>proj {pts1(side.proj)}</Text>
          <PlayCounts side={side} />
        </>
      ) : null}
    </View>
  );
}

/** "2 in play · 5 yet to play" for one team's starters. */
function PlayCounts({ side }: { side: FantasySide }) {
  const games = useContext(GamesCtx);
  if (!Object.keys(games).length) return null;
  const inPlay = side.starters.filter((p) => games[p.team]?.state === 'in').length;
  const yet = side.starters.filter((p) => games[p.team]?.state === 'pre').length;
  return (
    <Text style={styles.counts}>
      <Text style={inPlay ? { color: colors.toPlay } : undefined}>{inPlay} in play</Text> · {yet} yet to play
    </Text>
  );
}

function PlayerCell({ p, onBet, right }: { p?: FantasyPlayer; onBet: boolean; right?: boolean }) {
  const games = useContext(GamesCtx);
  const boxes = useContext(BoxCtx);
  if (!p) return <View style={{ flex: 1 }} />;
  const g = p.team ? games[p.team] : undefined;
  const box = g ? boxes[g.eventId] : undefined;
  const key = box && p.pos !== 'D/ST' ? findPlayerKey(box, p.name) : undefined;
  const line = key ? statLine(box!.players.get(key)) : '';
  const known = Object.keys(games).length > 0;
  const inj = INJ[p.inj];
  const parts = p.name.split(' ');
  const short = p.pos === 'D/ST' || parts.length < 2 ? p.name : `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
  return (
    <View style={[styles.cell, right && { flexDirection: 'row-reverse' }]}>
      <View style={{ flex: 1, alignItems: right ? 'flex-end' : 'flex-start' }}>
        <Text style={styles.pName} numberOfLines={1}>
          {onBet ? '🎟️ ' : ''}
          {short}
          {inj ? <Text style={styles.inj}> {inj}</Text> : null}
        </Text>
        <Text style={styles.pTeam} numberOfLines={1}>
          {p.team || '—'}
          {known ? (
            <Text style={g?.state === 'in' ? styles.live : undefined}> · {gameLabel(g)}</Text>
          ) : null}
          {g?.state === 'post' ? '' : ` · proj ${pts1(p.proj)}`}
        </Text>
        {line ? (
          <Text style={[styles.statLine, right && { textAlign: 'right' }]} numberOfLines={2}>
            {line}
          </Text>
        ) : null}
      </View>
      <Text style={styles.pPts}>{pts1(p.pts)}</Text>
    </View>
  );
}

function TeamPicker({ week, current, onPick }: { week: FantasyWeek; current?: number; onPick: (id: number) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.league}>🏈 {week.leagueName}</Text>
      <Text style={[styles.weekText, { marginBottom: space.lg }]}>Which team is yours?</Text>
      {Object.values(week.teams).map((t) => (
        <Pressable
          key={t.id}
          onPress={() => onPick(t.id)}
          accessibilityRole="button"
          style={[styles.pickRow, t.id === current && { borderColor: colors.accent }]}
        >
          <Text style={styles.standName}>{t.id === current ? '✓ ' : ''}{t.name}</Text>
          <Text style={styles.standRec}>
            {t.wins}-{t.losses}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function ConnectView({
  initial,
  onConnected,
  onCancel,
}: {
  initial: FantasyConfig | null;
  onConnected: (c: FantasyConfig, w: FantasyWeek) => void;
  onCancel?: () => void;
}) {
  const [idText, setIdText] = useState(initial?.leagueId ?? '');
  const [priv, setPriv] = useState(!!initial?.espnS2);
  const [s2, setS2] = useState(initial?.espnS2 ?? '');
  const [swid, setSwid] = useState(initial?.swid ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const connect = async () => {
    const leagueId = parseLeagueId(idText);
    if (!leagueId) {
      setErr('Paste your league ID (the number after leagueId= in the ESPN link), or the whole link.');
      return;
    }
    if (priv && (!s2.trim() || !swid.trim())) {
      setErr('A private league needs both espn_s2 and SWID.');
      return;
    }
    const c: FantasyConfig = {
      leagueId,
      season: currentSeason(),
      teamId: initial?.leagueId === leagueId ? initial.teamId : undefined,
      ...(priv ? { espnS2: s2.trim(), swid: swid.trim() } : {}),
    };
    setBusy(true);
    setErr('');
    try {
      onConnected(c, await fetchFantasyWeek(c));
    } catch (e) {
      const fe = e instanceof FantasyError ? e : null;
      if (fe?.code === 'private' && !priv) {
        setPriv(true);
        setErr(
          'That league is private. Either make it public in ESPN (League → Settings → Basic Settings → "Make League Viewable to Public"), or add your ESPN sign-in below.',
        );
      } else setErr(fe?.message ?? 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.connectTitle}>🏈 Follow your fantasy league</Text>
      <Text style={styles.connectText}>
        See your ESPN fantasy football matchup live, right next to your bets. Players who are also on your open
        tickets get a 🎟️.
      </Text>
      <Field
        label="ESPN league ID or link"
        value={idText}
        onChangeText={setIdText}
        placeholder="e.g. 12345678 or the league's web address"
        autoCapitalize="none"
        autoCorrect={false}
        hint="Paste the whole link or just the number. Not sure where it is? See below."
      />
      <Card style={{ marginBottom: space.md }}>
        <Text style={styles.howTitle}>How to find your league ID</Text>
        {[
          ['1', 'Tap "Open ESPN Fantasy" below. It opens in your browser (Safari), not the ESPN app.'],
          ['2', 'Sign in to ESPN if it asks, then tap your league so its page is showing.'],
          ['3', 'Tap the web address at the top of the screen and copy it. It has leagueId= in it, for example …league?leagueId=12345678'],
          ['4', 'Come back here and paste it in the box above. BetKeyper finds the ID in the link for you.'],
        ].map(([n, t]) => (
          <View key={n} style={styles.step}>
            <Text style={styles.stepNum}>{n}</Text>
            <Text style={styles.stepText}>{t}</Text>
          </View>
        ))}
        <Text style={styles.stepNote}>
          On a computer: open your league on fantasy.espn.com. The ID is the number after leagueId= in the address bar.
        </Text>
        <Button
          title="Open ESPN Fantasy"
          variant="secondary"
          onPress={() => Linking.openURL('https://fantasy.espn.com/football/')}
          style={{ marginTop: space.md }}
        />
      </Card>
      <Pressable onPress={() => setPriv((v) => !v)} accessibilityRole="button" style={{ marginBottom: space.md }}>
        <Text style={styles.link}>{priv ? '▾ Private league sign-in' : '▸ My league is private'}</Text>
      </Pressable>
      {priv ? (
        <Card style={{ marginBottom: space.md }}>
          <Text style={styles.connectText}>
            Easiest: make the league public in ESPN (League → Settings → Basic Settings → "Make League Viewable to
            Public"), and leave these blank.{'\n\n'}Or, on a computer signed in to fantasy.espn.com, copy the{' '}
            <Text style={{ fontWeight: '800' }}>espn_s2</Text> and <Text style={{ fontWeight: '800' }}>SWID</Text>{' '}
            cookies (browser settings → site data). They're saved to your BetKeyper account, private to you, so your
            other devices connect too. They're only ever used to read your league.
          </Text>
          <Field label="espn_s2" value={s2} onChangeText={setS2} autoCapitalize="none" autoCorrect={false} />
          <Field label="SWID" value={swid} onChangeText={setSwid} autoCapitalize="none" autoCorrect={false} placeholder="{XXXXXXXX-XXXX-…}" />
        </Card>
      ) : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      <Button title={busy ? 'Connecting…' : 'Connect league'} onPress={connect} disabled={busy} />
      {onCancel ? (
        <Button title="Cancel" variant="secondary" onPress={onCancel} style={{ marginTop: space.sm }} />
      ) : null}
      {initial ? (
        <Pressable
          onPress={() => {
            saveFantasyConfig(null);
            notify('League removed', 'Your fantasy league was disconnected from this phone.');
            onCancel?.();
            globalThis.location?.reload?.();
          }}
          accessibilityRole="button"
          style={{ marginTop: space.lg, alignSelf: 'center' }}
        >
          <Text style={[styles.link, { color: colors.loss }]}>Disconnect league</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.lg, paddingBottom: 140, gap: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  league: { color: colors.text, fontSize: 20, fontWeight: '900' },
  weekText: { color: colors.textDim, fontSize: 14, fontWeight: '700', marginTop: 2 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  stale: { color: colors.toPlay, fontSize: 13 },
  score: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.sm },
  vs: { color: colors.textFaint, fontSize: 13, fontWeight: '900' },
  teamName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  teamRec: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  bigPts: { color: colors.text, fontSize: 30, fontWeight: '900', marginTop: 4 },
  proj: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  wp: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  wpText: { color: colors.textDim, fontSize: 12, fontWeight: '800' },
  wpBar: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.loss + '88', overflow: 'hidden' },
  wpFill: { height: 8, backgroundColor: colors.accent },
  lineRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: 7 },
  slot: { width: 38, textAlign: 'center', color: colors.sky, fontSize: 11, fontWeight: '900' },
  cell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  pTeam: { color: colors.textFaint, fontSize: 11 },
  pPts: { color: colors.text, fontSize: 14, fontWeight: '900', minWidth: 34, textAlign: 'center' },
  inj: { color: colors.loss, fontSize: 11, fontWeight: '900' },
  miniRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  miniName: { flex: 1, color: colors.textDim, fontSize: 15, fontWeight: '600' },
  miniPts: { color: colors.textDim, fontSize: 16, fontWeight: '900' },
  miniWp: { color: colors.textFaint, fontSize: 12, marginTop: 4 },
  standRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: 10, gap: space.sm },
  meRow: { backgroundColor: colors.accent + '18' },
  divider: { borderTopWidth: 1, borderTopColor: colors.border + '55' },
  rank: { color: colors.textFaint, fontSize: 13, fontWeight: '800', width: 20 },
  standName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  standRec: { color: colors.textDim, fontSize: 14, fontWeight: '800' },
  standPf: { color: colors.textFaint, fontSize: 13, width: 56, textAlign: 'right' },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: space.md,
    marginBottom: space.sm,
  },
  finalText: { fontSize: 14, fontWeight: '900', textAlign: 'center', paddingBottom: space.sm },
  weekNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 6,
    paddingHorizontal: space.sm,
  },
  weekArrow: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  weekArrowText: { color: colors.accent, fontSize: 20, fontWeight: '900' },
  weekBig: { color: colors.text, fontSize: 18, fontWeight: '900' },
  youText: { color: colors.textDim, fontSize: 14, fontWeight: '700', marginTop: 4 },
  counts: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginTop: 2 },
  statLine: { color: colors.sky, fontSize: 11, fontWeight: '700' },
  live: { color: colors.toPlay, fontWeight: '800' },
  toggle: { color: colors.accent, fontSize: 14, fontWeight: '800', textAlign: 'center', paddingBottom: space.md },
  benchBtn: { alignItems: 'center', paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border + '55' },
  howTitle: { color: colors.text, fontSize: 16, fontWeight: '900', marginBottom: space.sm },
  step: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent,
    color: colors.bg,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 22,
    overflow: 'hidden',
  },
  stepText: { flex: 1, color: colors.textDim, fontSize: 14, lineHeight: 20 },
  stepNote: { color: colors.textFaint, fontSize: 13, lineHeight: 18, marginTop: space.xs },
  foot: { color: colors.textFaint, fontSize: 12, textAlign: 'center', marginTop: space.sm },
  connectTitle: { color: colors.text, fontSize: 22, fontWeight: '900' },
  connectText: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  err: { color: colors.loss, fontSize: 14, fontWeight: '700', marginBottom: space.sm },
  errTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  errText: { color: colors.textDim, fontSize: 14, textAlign: 'center', marginTop: space.sm },
});
