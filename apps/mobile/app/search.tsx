import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import type { TransitRoute, TransitStop } from '../src/models/transit';
import { getTransitSource, serviceBadgeColors } from '../src/services/transit/source';
import { EmptyState } from '../src/components/ui/EmptyState';
import { useSafeTop } from '../src/components/ui/Screen';
import { inferStopCategory } from '../src/lib/geo';
import { useTheme } from '../src/theme/ThemeProvider';
import { useHaptics } from '../src/hooks/use-haptics';
import { useFavoritesStore } from '../src/store/favorites';

const CITY_QUICK_CHIPS = [
  'Vijayawada',
  'Tirupati',
  'Visakhapatnam',
  'Guntur',
  'Rajahmundry',
  'Hyderabad',
  'Nellore',
  'Kurnool',
] as const;

const REAL_EXAMPLES = [
  { label: 'Vijayawada (Pnbs, Autonagar…)', query: 'Vijayawada' },
  { label: 'Tirupati (Tirupathi, Bus Stand…)', query: 'Tirupati' },
  { label: 'Visakhapatnam (Vsp Maddilapalem…)', query: 'Visakhapatnam' },
  { label: 'Rajahmundry (Rjy Hi-Tech Bus Stand…)', query: 'Rajahmundry' },
  { label: 'Route 9012 (Vijayawada – Visakhapatnam)', query: '9012' },
] as const;

/** Full-screen search across real cities, bus stands, stops, and routes. */
export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const topPad = useSafeTop(10);
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const recents = useFavoritesStore((s) => s.recents);

  const [term, setTerm] = useState('');
  const [routes, setRoutes] = useState<TransitRoute[] | null>(null);
  const [stops, setStops] = useState<TransitStop[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!term.trim()) {
      setRoutes(null);
      setStops(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      void source
        .search(term)
        .then((r) => {
          setRoutes(r.routes);
          setStops(r.stops);
        })
        .catch(() => {
          setRoutes([]);
          setStops([]);
        })
        .finally(() => setSearching(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [term, source]);

  const hasResults = routes !== null && stops !== null;
  const noResults = hasResults && routes.length === 0 && stops.length === 0;

  const { busStands, otherStops } = useMemo(() => {
    if (!stops) return { busStands: [] as TransitStop[], otherStops: [] as TransitStop[] };
    const stands: TransitStop[] = [];
    const others: TransitStop[] = [];
    for (const s of stops) {
      const cat = inferStopCategory(s.name, s.category);
      if (cat === 'bus_stand') stands.push(s);
      else others.push(s);
    }
    return { busStands: stands, otherStops: others };
  }, [stops]);

  const primaryStop = busStands[0] ?? stops?.[0] ?? null;

  return (
    <View style={styles.fill}>
      <View style={[styles.background, { backgroundColor: theme.colors.background }]} />
      <View style={[styles.header, { paddingTop: topPad }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close search"
          onPress={() => router.back()}
          hitSlop={10}
          style={({ pressed }) => [styles.back, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <View style={[styles.inputWrap, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
          <Ionicons name="search" size={17} color={theme.colors.textMuted} />
          <TextInput
            autoFocus
            value={term}
            onChangeText={setTerm}
            placeholder="City, bus stand, stop or route…"
            placeholderTextColor={theme.colors.textMuted}
            style={[theme.typography.body, styles.input, { color: theme.colors.text }]}
            returnKeyType="search"
          />
          {term.length > 0 && (
            <Pressable onPress={() => setTerm('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={theme.colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>

      {!hasResults && term.trim() === '' && (
        <Animated.ScrollView
          entering={FadeInDown.duration(280)}
          contentContainerStyle={{ paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.section}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
              POPULAR CITIES & BUS STANDS
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {CITY_QUICK_CHIPS.map((city) => (
                <Pressable
                  key={city}
                  onPress={() => {
                    haptics.select();
                    setTerm(city);
                  }}
                  style={({ pressed }) => [
                    styles.cityChip,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Ionicons name="location-outline" size={13} color={theme.colors.mint} />
                  <Text style={[theme.typography.label, { color: theme.colors.text }]}>{city}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          {recents.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                RECENT JOURNEYS
              </Text>
              {recents.map((j) => (
                <RecentRow
                  key={j.id}
                  theme={theme}
                  label={`Route ${j.routeId}`}
                  onPress={() => router.push(`/route/${j.routeId}`)}
                />
              ))}
            </View>
          )}

          <View style={styles.section}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
              TRY SEARCHING
            </Text>
            {REAL_EXAMPLES.map((hint) => (
              <RecentRow
                key={hint.query}
                theme={theme}
                label={hint.label}
                onPress={() => {
                  haptics.tap();
                  setTerm(hint.query);
                }}
                muted
              />
            ))}
          </View>
        </Animated.ScrollView>
      )}

      {searching && (
        <Text style={[theme.typography.label, styles.searching, { color: theme.colors.textMuted }]}>Searching…</Text>
      )}

      {noResults && (
        <EmptyState
          compact
          title="No matches"
          message={`Nothing found for “${term.trim()}”. Try a city name, bus stand, or route number.`}
        />
      )}

      {hasResults && primaryStop && (
        <Animated.View entering={FadeInUp.duration(200)} style={styles.journeyWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Find buses to ${primaryStop.name}`}
            onPress={() => {
              haptics.tap();
              router.replace({
                pathname: '/journey',
                params: { toStopId: primaryStop.id, toName: primaryStop.name },
              });
            }}
            style={({ pressed }) => [
              styles.journeyBtn,
              { backgroundColor: theme.colors.mint, borderColor: theme.colors.border },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons name="navigate" size={17} color={theme.colors.onMint} />
            <Text style={[theme.typography.subheading, { color: theme.colors.onMint, flex: 1 }]} numberOfLines={1}>
              Find buses to {primaryStop.name}
            </Text>
            <Ionicons name="arrow-forward" size={16} color={theme.colors.onMint} />
          </Pressable>
        </Animated.View>
      )}

      {hasResults && (routes.length > 0 || stops.length > 0) && (
        <Animated.ScrollView
          key={`results-${pathname}`}
          entering={FadeInUp.duration(220)}
          contentContainerStyle={{ paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {busStands.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                BUS STANDS & TERMINALS
              </Text>
              {busStands.map((s) => (
                <ResultRow
                  key={s.id}
                  theme={theme}
                  icon="bus"
                  badge="Bus Stand"
                  badgeTint={theme.colors.amber}
                  label={s.name}
                  detail={s.code ? `Stop code ${s.code} · View live arrivals` : 'View live arrivals & departures'}
                  onPress={() => {
                    haptics.tap();
                    router.replace(`/stop/${s.id}`);
                  }}
                />
              ))}
            </View>
          )}

          {otherStops.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                STOPS & STATIONS
              </Text>
              {otherStops.map((s) => {
                const cat = inferStopCategory(s.name, s.category);
                return (
                  <ResultRow
                    key={s.id}
                    theme={theme}
                    icon={cat === 'railway' ? 'train-outline' : cat === 'airport' ? 'airplane-outline' : 'location-outline'}
                    badge={cat === 'railway' ? 'Railway' : cat === 'airport' ? 'Airport' : undefined}
                    badgeTint={theme.colors.sky}
                    label={s.name}
                    detail={s.code ?? 'Live stop board'}
                    onPress={() => {
                      haptics.tap();
                      router.replace(`/stop/${s.id}`);
                    }}
                  />
                );
              })}
            </View>
          )}

          {routes.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>ROUTES</Text>
              {routes.map((r) => (
                <ResultRow
                  key={r.id}
                  theme={theme}
                  tint={r.color}
                  icon="bus-outline"
                  badge={r.serviceType}
                  badgeTint={serviceBadgeColors(r.serviceType).fg}
                  label={r.shortName}
                  detail={r.longName}
                  onPress={() => {
                    haptics.tap();
                    router.replace(`/route/${r.id}`);
                  }}
                />
              ))}
            </View>
          )}
        </Animated.ScrollView>
      )}
    </View>
  );
}

function RecentRow({
  theme,
  label,
  onPress,
  muted = false,
}: {
  theme: ReturnType<typeof useTheme>;
  label: string;
  onPress: () => void;
  muted?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <Ionicons name={muted ? 'sparkles-outline' : 'time-outline'} size={16} color={theme.colors.textMuted} />
      <Text style={[theme.typography.body, { color: muted ? theme.colors.textMuted : theme.colors.text, flex: 1 }]}>
        {label}
      </Text>
      <Ionicons name="arrow-forward" size={14} color={theme.colors.textMuted} />
    </Pressable>
  );
}

function ResultRow({
  theme,
  label,
  detail,
  icon,
  tint,
  badge,
  badgeTint,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  label: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  badge?: string;
  badgeTint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <View
        style={[
          styles.resultIcon,
          { backgroundColor: tint ? `${tint}33` : badgeTint ? `${badgeTint}22` : theme.colors.mintSoft },
        ]}
      >
        {tint ? (
          <View style={[styles.tintDot, { backgroundColor: tint }]} />
        ) : (
          <Ionicons name={icon} size={17} color={badgeTint ?? theme.colors.mint} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[theme.typography.subheading, { color: theme.colors.text, flexShrink: 1 }]} numberOfLines={1}>
            {label}
          </Text>
          {badge ? (
            <View style={[styles.badge, { backgroundColor: `${badgeTint ?? theme.colors.mint}22` }]}>
              <Text style={[theme.typography.micro, { color: badgeTint ?? theme.colors.mint }]}>{badge}</Text>
            </View>
          ) : null}
        </View>
        {detail.length > 0 && (
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  background: { ...StyleSheet.absoluteFillObject },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  back: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    height: 46,
  },
  input: { flex: 1, paddingVertical: 0 },
  section: { paddingHorizontal: 20, marginTop: 18, gap: 6 },
  sectionTitle: { letterSpacing: 1.2, marginBottom: 4 },
  chipRow: { gap: 8, paddingVertical: 2 },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  resultIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tintDot: { width: 12, height: 12, borderRadius: 6 },
  badge: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2 },
  searching: { textAlign: 'center', marginTop: 30 },
  journeyWrap: { paddingHorizontal: 18, marginTop: 10 },
  journeyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
});
