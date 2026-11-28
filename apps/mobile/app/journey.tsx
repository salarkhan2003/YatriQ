import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TransitStop } from '../src/models/transit';
import type { JourneyOption } from '../src/services/transit/source';
import { getTransitSource, tintForRoute } from '../src/services/transit/source';
import { EmptyState } from '../src/components/ui/EmptyState';
import { SkeletonRow } from '../src/components/ui/Skeleton';
import { useTheme } from '../src/theme/ThemeProvider';
import { useHaptics } from '../src/hooks/use-haptics';
import { useLocation } from '../src/hooks/use-location';
import { palette } from '../src/theme/tokens';

type PickerSide = 'from' | 'to' | null;

const TIME_FILTERS = [
  { id: 'any', label: 'Any time' },
  { id: 'now', label: 'Next 2 h' },
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
] as const;

function fmtClock(epoch: number): string {
  if (!epoch) return '—';
  return new Date(epoch * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function hourBucket(epoch: number): string {
  const h = new Date(epoch * 1000).getHours();
  if (h < 6) return 'evening'; // late night → treat with evening
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

/**
 * Journey planner: pick an origin (defaults to the nearest stop) and a
 * destination, then see today's buses grouped by state — on the road now with
 * live ETA at the destination, scheduled departures, and already-departed
 * services. Never invents data: sections reflect what the feed knows.
 */
export default function JourneyScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const location = useLocation();
  const params = useLocalSearchParams<{ toStopId?: string; toName?: string }>();

  const [fromStop, setFromStop] = useState<TransitStop | null>(null);
  const [toStop, setToStop] = useState<TransitStop | null>(
    params.toStopId ? { id: String(params.toStopId), name: String(params.toName ?? ''), latitude: 0, longitude: 0 } : null,
  );
  const [picker, setPicker] = useState<PickerSide>(null);
  const [term, setTerm] = useState('');
  const [suggestions, setSuggestions] = useState<TransitStop[]>([]);
  const [timeFilter, setTimeFilter] = useState<(typeof TIME_FILTERS)[number]['id']>('any');
  const [options, setOptions] = useState<JourneyOption[] | null>(null);
  const [error, setError] = useState(false);
  const [resolvedNames, setResolvedNames] = useState<{ from: string; to: string }>({ from: '', to: '' });

  // Default origin: the nearest stop to the user.
  useEffect(() => {
    if (fromStop || !location.coords) return;
    void source
      .nearbyStops(location.coords.latitude, location.coords.longitude, 1)
      .then((s) => setFromStop(s[0] ?? null))
      .catch(() => undefined);
  }, [source, location.coords, fromStop]);

  // Suggestions for the open picker.
  useEffect(() => {
    if (!picker) {
      setSuggestions([]);
      return;
    }
    const q = term.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      void source
        .search(q)
        .then((r) => setSuggestions(r.stops.slice(0, 8)))
        .catch(() => setSuggestions([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [picker, term, source]);

  const runSearch = useCallback(async () => {
    if (!fromStop || !toStop) return;
    setOptions(null);
    setError(false);
    try {
      const result = await source.journeySearch(fromStop.id, toStop.id);
      setOptions(result.options);
      setResolvedNames({ from: result.fromStop.name, to: result.toStop.name });
    } catch {
      setError(true);
    }
  }, [source, fromStop, toStop]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const filtered = useMemo(() => {
    if (!options) return null;
    const now = Date.now() / 1000;
    return options.filter((o) => {
      if (timeFilter === 'now') return o.depTime >= now - 120 && o.depTime <= now + 7200;
      if (timeFilter === 'morning') return hourBucket(o.depTime) === 'morning';
      if (timeFilter === 'afternoon') return hourBucket(o.depTime) === 'afternoon';
      if (timeFilter === 'evening') return hourBucket(o.depTime) === 'evening';
      return true;
    });
  }, [options, timeFilter]);

  const groups = useMemo(() => {
    if (!filtered) return null;
    return {
      live: filtered.filter((o) => o.status === 'live'),
      scheduled: filtered.filter((o) => o.status === 'scheduled'),
      completed: filtered.filter((o) => o.status === 'completed'),
    };
  }, [filtered]);

  const pickStop = (s: TransitStop) => {
    haptics.tap();
    if (picker === 'from') setFromStop(s);
    else if (picker === 'to') setToStop(s);
    setPicker(null);
    setTerm('');
  };

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Find buses</Text>
      </View>

      {/* From / To selectors */}
      <View style={[styles.selectors, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Pressable
          onPress={() => {
            haptics.tap();
            setPicker(picker === 'from' ? null : 'from');
            setTerm('');
          }}
          style={({ pressed }) => [styles.selRow, pressed && { opacity: 0.75 }]}
        >
          <View style={[styles.selDot, { backgroundColor: theme.colors.mint }]}>
            <Ionicons name="location" size={12} color="#08100C" />
          </View>
          <View style={styles.selText}>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>FROM</Text>
            <Text style={[theme.typography.subheading, { color: fromStop ? theme.colors.text : theme.colors.textMuted }]} numberOfLines={1}>
              {fromStop?.name ?? (picker === 'from' ? 'Type to search…' : 'Current location')}
            </Text>
          </View>
          {picker === 'from' ? <Ionicons name="close" size={16} color={theme.colors.textMuted} /> : <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />}
        </Pressable>

        <View style={[styles.selDivider, { backgroundColor: theme.colors.border }]} />

        <Pressable
          onPress={() => {
            haptics.tap();
            setPicker(picker === 'to' ? null : 'to');
            setTerm('');
          }}
          style={({ pressed }) => [styles.selRow, pressed && { opacity: 0.75 }]}
        >
          <View style={[styles.selDot, { backgroundColor: theme.colors.amber }]}>
            <Ionicons name="flag" size={12} color="#08100C" />
          </View>
          <View style={styles.selText}>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>TO</Text>
            <Text style={[theme.typography.subheading, { color: toStop ? theme.colors.text : theme.colors.textMuted }]} numberOfLines={1}>
              {toStop?.name ?? (picker === 'to' ? 'Type to search…' : params.toName ? String(params.toName) : 'Choose destination')}
            </Text>
          </View>
          {picker === 'to' ? <Ionicons name="close" size={16} color={theme.colors.textMuted} /> : <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />}
        </Pressable>
      </View>

      {/* Inline picker */}
      {picker && (
        <Animated.View entering={FadeInDown.duration(200)} style={[styles.pickerCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={[styles.inputWrap, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
            <Ionicons name="search" size={16} color={theme.colors.textMuted} />
            <TextInput
              autoFocus
              value={term}
              onChangeText={setTerm}
              placeholder="Stop or area name…"
              placeholderTextColor={theme.colors.textMuted}
              style={[theme.typography.body, styles.input, { color: theme.colors.text }]}
            />
          </View>
          <ScrollView style={styles.suggestionScroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {suggestions.length === 0 ? (
              <Text style={[theme.typography.label, { color: theme.colors.textMuted, padding: 12 }]}>
                {term.trim() ? 'No matching stops — try another name.' : 'Start typing a stop name.'}
              </Text>
            ) : (
              suggestions.map((s) => (
                <Pressable key={s.id} onPress={() => pickStop(s)} style={({ pressed }) => [styles.suggestion, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="business-outline" size={15} color={theme.colors.mint} />
                  <Text style={[theme.typography.body, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                    {s.name}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </Animated.View>
      )}

      {/* Time filters */}
      <View style={styles.filterRow}>
        {TIME_FILTERS.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => {
              haptics.select();
              setTimeFilter(f.id);
            }}
            style={({ pressed }) => [
              styles.filterChip,
              timeFilter === f.id && { backgroundColor: theme.colors.mint, borderColor: theme.colors.mint },
              { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={[theme.typography.label, { color: timeFilter === f.id ? '#08100C' : theme.colors.textSecondary }]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Results */}
      <ScrollView style={styles.results} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {error ? (
          <EmptyState compact title="Search failed" message="Could not reach the journey service. Try again in a moment." />
        ) : filtered === null ? (
          <View style={{ gap: 10, paddingHorizontal: 18, paddingTop: 10 }}>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : filtered.length === 0 ? (
          <EmptyState
            compact
            title="No services for this filter"
            message="Try another time filter, or check the from/to selection."
          />
        ) : (
          <Animated.View entering={FadeInUp.duration(240)} style={{ paddingHorizontal: 18, gap: 14, paddingTop: 8 }}>
            {resolvedNames.from && resolvedNames.to ? (
              <Text style={[theme.typography.label, { color: theme.colors.textMuted, paddingHorizontal: 2 }]}>
                {resolvedNames.from} → {resolvedNames.to}
              </Text>
            ) : null}

            {groups!.live.length > 0 && (
              <Group
                theme={theme}
                title="On the road now"
                tint={theme.colors.mint}
                items={groups!.live}
                toName={toStop?.name ?? ''}
                onPress={(o) => o.vehicle && router.push(`/bus/${o.vehicle.id}`)}
              />
            )}
            {groups!.scheduled.length > 0 && (
              <Group
                theme={theme}
                title="Later today"
                tint={theme.colors.sky}
                items={groups!.scheduled}
                toName={toStop?.name ?? ''}
                onPress={() => undefined}
              />
            )}
            {groups!.completed.length > 0 && (
              <Group
                theme={theme}
                title="Already departed"
                tint={theme.colors.textMuted}
                items={groups!.completed}
                toName={toStop?.name ?? ''}
                onPress={() => undefined}
              />
            )}
          </Animated.View>
        )}
      </ScrollView>
    </View>
  );
}

function Group({
  theme,
  title,
  tint,
  items,
  toName,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  title: string;
  tint: string;
  items: JourneyOption[];
  toName: string;
  onPress: (o: JourneyOption) => void;
}) {
  return (
    <View>
      <View style={styles.groupHead}>
        <View style={[styles.groupDot, { backgroundColor: tint }]} />
        <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>{title}</Text>
        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>{items.length}</Text>
      </View>
      <View style={[styles.groupCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        {items.map((o, i) => (
          <Pressable
            key={`${o.tripId}-${o.depTime}-${i}`}
            onPress={() => onPress(o)}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
              o.status === 'completed' && { opacity: 0.55 },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.routeBadge, { backgroundColor: tintForRoute(o.routeId) }]}>
              <Text style={styles.routeBadgeText}>{o.routeShortName || '—'}</Text>
            </View>
            <View style={styles.rowText}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                {o.headsign}
              </Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                {fmtClock(o.depTime)} → {fmtClock(o.arrTime)}
                {o.status === 'live' && o.etaAtDest ? ` · ETA at ${toName || 'destination'} ${fmtClock(o.etaAtDest)}` : ''}
              </Text>
            </View>
            {o.status === 'live' ? (
              <View style={[styles.statusChip, { backgroundColor: theme.colors.mintSoft }]}>
                <View style={styles.liveDot} />
                <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>LIVE</Text>
              </View>
            ) : o.status === 'scheduled' ? (
              <View style={[styles.statusChip, { backgroundColor: theme.colors.surfacePressed }]}>
                <Text style={[theme.typography.micro, { color: theme.colors.textSecondary }]}>SCHEDULED</Text>
              </View>
            ) : (
              <Ionicons name="checkmark-done" size={16} color={theme.colors.textMuted} />
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 12 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  selectors: {
    marginHorizontal: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  selRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  selDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  selText: { flex: 1, minWidth: 0, gap: 1 },
  selDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 14 },
  pickerCard: {
    marginHorizontal: 18,
    marginTop: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    height: 42,
    margin: 10,
  },
  input: { flex: 1, paddingVertical: 0 },
  suggestionScroll: { maxHeight: 220 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18, paddingTop: 12 },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  results: { flex: 1, marginTop: 4 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  groupCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 12 },
  rowText: { flex: 1, gap: 1, minWidth: 0 },
  routeBadge: {
    borderRadius: 10,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  routeBadgeText: { color: '#06120C', fontWeight: '800', fontSize: 12 },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.mint400 },
});
