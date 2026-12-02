import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TransitStop } from '../../src/models/transit';
import type { JourneyOption } from '../../src/services/transit/source';
import { getTransitSource, tintForRoute } from '../../src/services/transit/source';
import { FarePill, ServiceTypeBadge } from '../../src/components/transit/FareCard';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { BusLoader } from '../../src/components/ui/Lottie';
import { useSafeTop } from '../../src/components/ui/Screen';
import { formatEtaCountdown, inferStopCategory } from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';
import { useLocation } from '../../src/hooks/use-location';
import { useSettingsStore } from '../../src/store/settings';
import { palette } from '../../src/theme/tokens';

type PickerSide = 'from' | 'to' | null;

const TIME_FILTERS = [
  { id: 'live', label: 'Live now', icon: 'radio-outline' as const },
  { id: 'upcoming', label: 'Upcoming', icon: 'time-outline' as const },
  { id: 'now', label: 'Next 2 h', icon: 'flash-outline' as const },
  { id: 'tomorrow', label: 'Tomorrow', icon: 'calendar-outline' as const },
  { id: 'any', label: 'All', icon: 'layers-outline' as const },
  { id: 'departed', label: 'Departed', icon: 'checkmark-done-outline' as const },
] as const;

const POPULAR_HUB_QUERIES = [
  'Vijayawada',
  'Tirupathi',
  'Visakhapatnam',
  'Guntur Bs',
  'Hyderabad Mgbs',
  'Rjy Hi-Tech Bus Stand',
];

function fmtClock(epoch: number): string {
  if (!epoch) return '—';
  return new Date(epoch * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Journey planner: shows live buses on the road now, next upcoming departures
 * today, tomorrow's early/scheduled services, and recent departed trips.
 */
export default function JourneyScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = useSafeTop(8);
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const location = useLocation();
  const homeStop = useSettingsStore((s) => s.homeStop);
  const workStop = useSettingsStore((s) => s.workStop);
  const params = useLocalSearchParams<{ toStopId?: string; toName?: string; fromStopId?: string; fromName?: string }>();

  const [fromStop, setFromStop] = useState<TransitStop | null>(
    params.fromStopId
      ? { id: String(params.fromStopId), name: String(params.fromName ?? ''), latitude: 0, longitude: 0 }
      : null,
  );
  const [toStop, setToStop] = useState<TransitStop | null>(
    params.toStopId ? { id: String(params.toStopId), name: String(params.toName ?? ''), latitude: 0, longitude: 0 } : null,
  );
  const [picker, setPicker] = useState<PickerSide>(null);
  const [term, setTerm] = useState('');
  const [suggestions, setSuggestions] = useState<TransitStop[]>([]);
  const [searchingStops, setSearchingStops] = useState(false);
  const [nearbyChoices, setNearbyChoices] = useState<TransitStop[]>([]);
  const [timeFilter, setTimeFilter] = useState<(typeof TIME_FILTERS)[number]['id']>('upcoming');
  const [options, setOptions] = useState<JourneyOption[] | null>(null);
  const [error, setError] = useState(false);
  const [resolvedNames, setResolvedNames] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const didAutoFillFromRef = useRef(false);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    if (params.toStopId) {
      setToStop({
        id: String(params.toStopId),
        name: String(params.toName ?? ''),
        latitude: 0,
        longitude: 0,
      });
    }
    if (params.fromStopId) {
      didAutoFillFromRef.current = true;
      setFromStop({
        id: String(params.fromStopId),
        name: String(params.fromName ?? ''),
        latitude: 0,
        longitude: 0,
      });
    }
  }, [params.toStopId, params.toName, params.fromStopId, params.fromName]);

  useEffect(() => {
    if (!location.coords) return;
    void source
      .nearbyStops(location.coords.latitude, location.coords.longitude, 6)
      .then((list) => {
        setNearbyChoices(list);
        if (!didAutoFillFromRef.current && !fromStop && list[0]) {
          didAutoFillFromRef.current = true;
          setFromStop(list[0]);
        }
      })
      .catch(() => undefined);
  }, [source, location.coords, fromStop]);

  useEffect(() => {
    if (!picker) {
      setSuggestions([]);
      setSearchingStops(false);
      return;
    }
    const q = term.trim();
    if (!q) {
      setSuggestions(nearbyChoices);
      setSearchingStops(false);
      return;
    }
    setSearchingStops(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      void source
        .search(q)
        .then((r) => {
          if (!cancelled) setSuggestions(r.stops.slice(0, 15));
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingStops(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [picker, term, source, nearbyChoices]);

  const runSearch = useCallback(async () => {
    if (!fromStop || !toStop) {
      searchSeqRef.current += 1;
      setOptions(null);
      setError(false);
      return;
    }
    const seq = ++searchSeqRef.current;
    setOptions(null);
    setError(false);
    try {
      const result = await source.journeySearch(fromStop.id, toStop.id);
      if (searchSeqRef.current !== seq) return;
      setOptions(result.options);
      setResolvedNames({ from: result.fromStop.name, to: result.toStop.name });
    } catch {
      if (searchSeqRef.current !== seq) return;
      setError(true);
      setOptions([]);
    }
  }, [source, fromStop, toStop]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const filtered = useMemo(() => {
    if (!options) return null;
    const now = Date.now() / 1000;
    return options.filter((o) => {
      if (timeFilter === 'live') return o.status === 'live';
      if (timeFilter === 'upcoming') return o.status === 'live' || o.status === 'scheduled';
      if (timeFilter === 'now') {
        return o.status === 'live' || (o.status === 'scheduled' && o.depTime >= now - 180 && o.depTime <= now + 7200);
      }
      if (timeFilter === 'tomorrow') return o.serviceDay === 'tomorrow';
      if (timeFilter === 'departed') return o.status === 'completed';
      return true;
    });
  }, [options, timeFilter]);

  const groups = useMemo(() => {
    if (!filtered) return null;
    return {
      live: filtered.filter((o) => o.status === 'live'),
      today: filtered.filter((o) => o.status === 'scheduled' && o.serviceDay !== 'tomorrow'),
      tomorrow: filtered.filter((o) => o.status === 'scheduled' && o.serviceDay === 'tomorrow'),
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

  const swapStops = () => {
    if (!fromStop && !toStop) return;
    haptics.select();
    const prevFrom = fromStop;
    const prevTo = toStop;
    setFromStop(prevTo);
    setToStop(prevFrom);
  };

  const clearSide = (side: 'from' | 'to') => {
    haptics.tap();
    searchSeqRef.current += 1;
    setOptions(null);
    setError(false);
    setResolvedNames({ from: '', to: '' });
    if (side === 'from') {
      didAutoFillFromRef.current = true;
      setFromStop(null);
    } else {
      setToStop(null);
    }
    setPicker(side);
    setTerm('');
  };

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        {router.canGoBack() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
          </Pressable>
        ) : (
          <View style={[styles.circle, { backgroundColor: theme.colors.mintSoft }]}>
            <Ionicons name="trail-sign" size={20} color={theme.colors.mint} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Journey Planner</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Live buses, schedules & estimated APSRTC fares
          </Text>
        </View>
      </View>

      {/* From / To selectors with clear X and Swap button */}
      <View style={[styles.selectors, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, ...theme.shadow.card }]}>
        <View style={{ flex: 1 }}>
          <Pressable
            onPress={() => {
              haptics.tap();
              setPicker(picker === 'from' ? null : 'from');
              setTerm('');
            }}
            style={({ pressed }) => [styles.selRow, pressed && { opacity: 0.78 }]}
          >
            <View style={[styles.selDot, { backgroundColor: theme.colors.mint }]}>
              <Ionicons name="location" size={12} color="#08100C" />
            </View>
            <View style={styles.selText}>
              <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 0.6 }]}>FROM</Text>
              <Text style={[theme.typography.subheading, { color: fromStop ? theme.colors.text : theme.colors.textMuted }]} numberOfLines={1}>
                {fromStop?.name ?? (picker === 'from' ? 'Type city or bus stand…' : 'Choose origin stop')}
              </Text>
            </View>
            {fromStop ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear origin stop"
                onPress={(e) => {
                  e.stopPropagation();
                  clearSide('from');
                }}
                hitSlop={10}
                style={({ pressed }) => [styles.clearStopBtn, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.65 }]}
              >
                <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
              </Pressable>
            ) : (
              <Ionicons name={picker === 'from' ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.textMuted} />
            )}
          </Pressable>

          <View style={[styles.selDivider, { backgroundColor: theme.colors.border }]} />

          <Pressable
            onPress={() => {
              haptics.tap();
              setPicker(picker === 'to' ? null : 'to');
              setTerm('');
            }}
            style={({ pressed }) => [styles.selRow, pressed && { opacity: 0.78 }]}
          >
            <View style={[styles.selDot, { backgroundColor: theme.colors.amber }]}>
              <Ionicons name="flag" size={12} color="#08100C" />
            </View>
            <View style={styles.selText}>
              <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 0.6 }]}>TO</Text>
              <Text style={[theme.typography.subheading, { color: toStop ? theme.colors.text : theme.colors.textMuted }]} numberOfLines={1}>
                {toStop?.name ?? (picker === 'to' ? 'Type city or bus stand…' : params.toName ? String(params.toName) : 'Choose destination')}
              </Text>
            </View>
            {toStop ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear destination stop"
                onPress={(e) => {
                  e.stopPropagation();
                  clearSide('to');
                }}
                hitSlop={10}
                style={({ pressed }) => [styles.clearStopBtn, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.65 }]}
              >
                <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
              </Pressable>
            ) : (
              <Ionicons name={picker === 'to' ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.textMuted} />
            )}
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Swap origin and destination"
          onPress={swapStops}
          style={({ pressed }) => [
            styles.swapBtn,
            { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name="swap-vertical" size={18} color={theme.colors.mint} />
        </Pressable>
      </View>

      {/* Compact Home/Work quick shortcuts (flexGrow: 0 prevents vertical stretching!) */}
      {(homeStop || workStop) && !picker ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.savedChipScroll}
          contentContainerStyle={styles.savedChipRow}
        >
          {homeStop ? (
            <Pressable
              accessibilityState={{ selected: toStop?.id === homeStop.id }}
              onPress={() => {
                haptics.tap();
                setToStop({ id: homeStop.id, name: homeStop.name, latitude: 0, longitude: 0 });
              }}
              style={[
                styles.placeChip,
                {
                  backgroundColor: toStop?.id === homeStop.id ? theme.colors.mint : theme.colors.surface,
                  borderColor: toStop?.id === homeStop.id ? theme.colors.mint : theme.colors.border,
                },
              ]}
            >
              <Ionicons
                name="home-outline"
                size={13}
                color={toStop?.id === homeStop.id ? theme.colors.onMint : theme.colors.mint}
              />
              <Text
                style={[
                  theme.typography.label,
                  { color: toStop?.id === homeStop.id ? theme.colors.onMint : theme.colors.text },
                ]}
                numberOfLines={1}
              >
                To {homeStop.name}
              </Text>
            </Pressable>
          ) : null}
          {workStop ? (
            <Pressable
              accessibilityState={{ selected: toStop?.id === workStop.id }}
              onPress={() => {
                haptics.tap();
                setToStop({ id: workStop.id, name: workStop.name, latitude: 0, longitude: 0 });
              }}
              style={[
                styles.placeChip,
                {
                  backgroundColor: toStop?.id === workStop.id ? theme.colors.mint : theme.colors.surface,
                  borderColor: toStop?.id === workStop.id ? theme.colors.mint : theme.colors.border,
                },
              ]}
            >
              <Ionicons
                name="briefcase-outline"
                size={13}
                color={toStop?.id === workStop.id ? theme.colors.onMint : theme.colors.amber}
              />
              <Text
                style={[
                  theme.typography.label,
                  { color: toStop?.id === workStop.id ? theme.colors.onMint : theme.colors.text },
                ]}
                numberOfLines={1}
              >
                To {workStop.name}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}

      {/* Inline picker */}
      {picker && (
        <Animated.View entering={FadeInDown.duration(200)} style={[styles.pickerCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={[styles.inputWrap, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
            <Ionicons name="search" size={16} color={theme.colors.textMuted} />
            <TextInput
              autoFocus
              value={term}
              onChangeText={setTerm}
              placeholder="City, bus stand, or stop name…"
              placeholderTextColor={theme.colors.textMuted}
              style={[theme.typography.body, styles.input, { color: theme.colors.text }]}
            />
            {term.length > 0 ? (
              <Pressable onPress={() => setTerm('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {!term.trim() ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.hubHintRow}>
              {POPULAR_HUB_QUERIES.map((hub) => (
                <Pressable
                  key={hub}
                  onPress={() => setTerm(hub)}
                  style={[styles.hubChip, { backgroundColor: theme.colors.mintSoft }]}
                >
                  <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>{hub}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <ScrollView style={styles.suggestionScroll} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {searchingStops ? (
              <Text style={[theme.typography.label, { color: theme.colors.mint, padding: 12 }]}>
                Searching cities & bus stands…
              </Text>
            ) : suggestions.length === 0 ? (
              <Text style={[theme.typography.label, { color: theme.colors.textMuted, padding: 12 }]}>
                {term.trim() ? 'No matching stops — try another city or bus stand name.' : 'Start typing a city or bus stand name.'}
              </Text>
            ) : (
              suggestions.map((s) => {
                const cat = inferStopCategory(s.name, s.category);
                const isHub = cat === 'bus_stand';
                return (
                  <Pressable key={s.id} onPress={() => pickStop(s)} style={({ pressed }) => [styles.suggestion, pressed && { opacity: 0.7 }]}>
                    <Ionicons
                      name={cat === 'railway' ? 'train-outline' : isHub ? 'bus' : 'business-outline'}
                      size={15}
                      color={isHub ? theme.colors.amber : theme.colors.mint}
                    />
                    <Text style={[theme.typography.body, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                      {s.name}
                    </Text>
                    {isHub ? (
                      <View style={[styles.hubBadge, { backgroundColor: 'rgba(240, 179, 85, 0.18)' }]}>
                        <Text style={[theme.typography.micro, { color: theme.colors.amber }]}>Bus Stand</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Animated.View>
      )}

      {/* Time filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {TIME_FILTERS.map((f) => {
          const active = timeFilter === f.id;
          return (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptics.select();
                setTimeFilter(f.id);
              }}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: active ? theme.colors.mint : theme.colors.surface,
                  borderColor: active ? theme.colors.mint : theme.colors.border,
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons
                name={f.icon}
                size={14}
                color={active ? theme.colors.onMint : theme.colors.textSecondary}
              />
              <Text
                style={[
                  theme.typography.label,
                  {
                    color: active ? theme.colors.onMint : theme.colors.textSecondary,
                    fontWeight: active ? '700' : '600',
                  },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Results */}
      <ScrollView
        style={styles.results}
        contentContainerStyle={{ paddingBottom: insets.bottom + 116 }}
        showsVerticalScrollIndicator={false}
      >
        {!fromStop || !toStop ? (
          <EmptyState
            compact
            title="Select your origin & destination"
            message="Tap FROM and TO above (or search a city / bus stand) to see live and upcoming buses."
          />
        ) : error ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <EmptyState compact title="Search failed" message="Could not reach the journey service. Try again in a moment." />
            <Pressable
              onPress={() => void runSearch()}
              style={({ pressed }) => [
                styles.retryBtn,
                { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="refresh" size={15} color={theme.colors.mint} />
              <Text style={[theme.typography.label, { color: theme.colors.mint, fontWeight: '700' }]}>Retry Search</Text>
            </Pressable>
          </View>
        ) : filtered === null ? (
          <BusLoader size={100} label="Finding buses…" style={{ marginTop: 32 }} />
        ) : filtered.length === 0 ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <EmptyState
              compact
              title={options && options.length > 0 ? 'No buses in this time filter' : 'No direct services found'}
              message={
                options && options.length > 0
                  ? 'Tap Show All Times below to see upcoming and tomorrow buses.'
                  : 'Try selecting the main city stop or bus stand (e.g. Vijayawada, Guntur, Pnbs).'
              }
            />
            {options && options.length > 0 && timeFilter !== 'any' ? (
              <Pressable
                onPress={() => setTimeFilter('any')}
                style={({ pressed }) => [
                  styles.retryBtn,
                  { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Ionicons name="layers-outline" size={15} color={theme.colors.mint} />
                <Text style={[theme.typography.label, { color: theme.colors.mint, fontWeight: '700' }]}>
                  Show All ({options.length})
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Animated.View entering={FadeInUp.duration(240)} style={{ paddingHorizontal: 18, gap: 14, paddingTop: 8 }}>
            {resolvedNames.from && resolvedNames.to ? (
              <Text style={[theme.typography.label, { color: theme.colors.textMuted, paddingHorizontal: 2 }]}>
                {resolvedNames.from} → {resolvedNames.to}
              </Text>
            ) : null}

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderRadius: 12,
                backgroundColor: theme.colors.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: theme.colors.border,
              }}
            >
              <Ionicons name="information-circle-outline" size={16} color={theme.colors.mint} />
              <Text style={[theme.typography.micro, { color: theme.colors.textSecondary, flex: 1, lineHeight: 16 }]}>
                Estimated APSRTC fares by route distance & bus class. Confirm exact ticket price with conductor or at apsrtconline.in.
              </Text>
            </View>

            {groups!.live.length > 0 && (
              <Group
                theme={theme}
                title="On the road now"
                tint={theme.colors.mint}
                items={groups!.live}
                toName={toStop?.name ?? ''}
                onPress={(o) => (o.vehicle ? router.push(`/bus/${o.vehicle.id}`) : router.push(`/route/${o.routeId}`))}
              />
            )}
            {groups!.today.length > 0 && (
              <Group
                theme={theme}
                title="Upcoming today"
                tint={theme.colors.sky}
                items={groups!.today}
                toName={toStop?.name ?? ''}
                onPress={(o) => router.push(`/route/${o.routeId}`)}
              />
            )}
            {groups!.tomorrow.length > 0 && (
              <Group
                theme={theme}
                title="Tomorrow's schedule"
                tint={theme.colors.violet}
                items={groups!.tomorrow}
                toName={toStop?.name ?? ''}
                onPress={(o) => router.push(`/route/${o.routeId}`)}
              />
            )}
            {groups!.completed.length > 0 && (
              <Group
                theme={theme}
                title="Recently departed"
                tint={theme.colors.textMuted}
                items={groups!.completed}
                toName={toStop?.name ?? ''}
                onPress={(o) => router.push(`/route/${o.routeId}`)}
              />
            )}
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, paddingHorizontal: 4, paddingBottom: 8 }]}>
              Estimated APSRTC fares based on distance & service class. Confirm exact ticket price with the conductor or at apsrtconline.in.
            </Text>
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
        {items.map((o, i) => {
          const destEta = o.etaAtDest ?? o.arrTime;
          const isTomorrow = o.serviceDay === 'tomorrow';
          return (
            <Pressable
              key={`${o.tripId}-${o.depTime}-${i}`}
              onPress={() => onPress(o)}
              style={({ pressed }) => [
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                o.status === 'completed' && { opacity: 0.6 },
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
                {o.fare ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    <ServiceTypeBadge serviceType={o.fare.serviceType} compact />
                    <Text style={[theme.typography.micro, { color: theme.colors.textSecondary }]}>
                      {o.fare.distanceKm} km
                    </Text>
                    {o.fare.streeShaktiFree ? (
                      <Text style={[theme.typography.micro, { color: '#059669', fontWeight: '700' }]}>
                        · Stree Shakti FREE
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                  Dep {fmtClock(o.depTime)} · ETA {fmtClock(destEta)}
                  {o.status === 'live' ? ` (${formatEtaCountdown(destEta)})` : ''}
                </Text>
                {o.status === 'live' && toName ? (
                  <Text style={[theme.typography.micro, { color: theme.colors.mint }]} numberOfLines={1}>
                    Live ETA at {toName}: {fmtClock(destEta)}
                  </Text>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 5 }}>
                <FarePill fare={o.fare} />
                {o.status === 'live' ? (
                  <View style={[styles.statusChip, { backgroundColor: theme.colors.mintSoft }]}>
                    <View style={styles.liveDot} />
                    <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>LIVE</Text>
                  </View>
                ) : o.status === 'scheduled' ? (
                  <View style={[styles.statusChip, { backgroundColor: theme.colors.surfacePressed }]}>
                    <Text style={[theme.typography.micro, { color: isTomorrow ? theme.colors.violet : theme.colors.textSecondary }]}>
                      {isTomorrow ? 'TOMORROW' : formatEtaCountdown(o.depTime)}
                    </Text>
                  </View>
                ) : (
                  <Ionicons name="checkmark-done" size={16} color={theme.colors.textMuted} />
                )}
              </View>
            </Pressable>
          );
        })}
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
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 10,
  },
  selRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  selDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  selText: { flex: 1, minWidth: 0, gap: 1 },
  selDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 14 },
  swapBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  clearStopBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  savedChipScroll: { flexGrow: 0, flexShrink: 0, marginTop: 10 },
  savedChipRow: { paddingHorizontal: 18, gap: 8, alignItems: 'center' },
  placeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: 230,
  },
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
  hubHintRow: { paddingHorizontal: 12, paddingBottom: 8, gap: 6 },
  hubChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  suggestionScroll: { maxHeight: 230 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11 },
  hubBadge: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  filterScroll: { flexGrow: 0, flexShrink: 0, marginTop: 10 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingBottom: 4, alignItems: 'center' },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  rowText: { flex: 1, gap: 2, minWidth: 0 },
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
