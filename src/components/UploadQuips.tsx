import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

/** Jokes that rotate while tickets are being read. */
const QUIPS: [string, string][] = [
  ['💰', 'Counting your winners… this could take a second.'],
  ['😩', 'Locating every bad beat. Brace yourself.'],
  ['🔍', 'Finding the one leg that always misses…'],
  ['🚀', 'Checking if that +2500 long shot actually hit.'],
  ['🙈', "Pretending we didn't see the 9-leg parlay."],
  ['📏', 'Measuring how close you were. Painfully close.'],
  ['😅', 'Sorting the sweats from the sure things.'],
  ['🦵', 'Asking the kicker what happened on that extra point.'],
  ['📊', 'Converting tears into data.'],
  ['🚪', 'Looking for backdoor covers…'],
  ['🗑️', 'Reviewing garbage-time touchdowns. Some were beautiful.'],
  ['📈', 'Counting how many unders went over.'],
  ['🔥', 'Tallying heaters, long shots and heartbreakers.'],
  ['🤡', "Separating the legends from the 'what was I thinking.'"],
  ['⏱️', 'Overtime? We count that too.'],
  ['🤑', "Finding your best cash of the month."],
  ['😏', 'Your sportsbook hates this one trick.'],
  ['🧾', 'Reading the fine print so you never have to.'],
  ['🎯', 'One leg away? We keep track of those too.'],
  ['🔐', 'Locking every ticket in the vault.'],
  ['🏈', 'Re-watching every snap. Okay, not every snap.'],
  ['🍀', 'Rubbing the lucky rabbit foot on the next one.'],
  ['🧮', 'Doing the parlay math your group chat never does.'],
  ['📣', "Every ticket. Every book. One place. Almost there…"],
];

/**
 * The fun screen while photos are read: a rotating joke, a progress bar and
 * the count. Starts at a random joke so repeat uploads don't feel the same.
 */
export function UploadQuips({ done, total, note }: { done: number; total: number; note?: string }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * QUIPS.length));
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const t = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => {
        setI((n) => (n + 1) % QUIPS.length);
        Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }).start();
      });
    }, 3200);
    return () => clearInterval(t);
  }, [fade]);
  const [emoji, line] = QUIPS[i];
  const pct = total ? Math.min(1, done / total) : 0;
  return (
    <View style={styles.box}>
      <Animated.View style={{ opacity: fade, alignItems: 'center' }}>
        <Text style={styles.emoji}>{emoji}</Text>
        <Text style={styles.line}>{line}</Text>
      </Animated.View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(4, pct * 100)}%` }]} />
      </View>
      <Text style={styles.count}>
        {note ?? `${done} of ${total} photo${total === 1 ? '' : 's'} read`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.accent + '66',
    padding: space.xl,
    marginBottom: space.lg,
    alignItems: 'center',
  },
  emoji: { fontSize: 54, marginBottom: space.md },
  line: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    minHeight: 52,
  },
  track: {
    alignSelf: 'stretch',
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.surfaceAlt,
    marginTop: space.lg,
    overflow: 'hidden',
  },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
  count: { color: colors.textDim, fontSize: 14, fontWeight: '700', marginTop: space.sm },
});
