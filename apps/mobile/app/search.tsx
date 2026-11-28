import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TransitRoute, TransitStop } from '../src/models/transit';
import { getTransitSource } from '../src/services/transit/source';
import { EmptyState } from '../src/components/ui/EmptyState';
import { useTheme } from '../src/theme/ThemeProvider';
import { useHaptics } from '../src/hooks/use-haptics';
import { useFavoritesStore } from '../src/store/favorites';

/** Full-screen modal search across routes and stops, with recent journeys. */
export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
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

  return (
    <View style={styles.fill}>
      <View style={[styles.background, { backgroundColor: theme.colors.background }]} />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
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
            placeholder="Route number, stop, city…"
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
          {recents.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>RECENT JOURNEYS</Text>
              {recents.map((j) => (
                <RecentRow key={j.id} theme={theme} label={`Route ${j.routeId}`} onPress={() => router.push(`/route/${j.routeId}`)} />
              ))}
            </View>
          )}
          <View style={styles.section}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>TRY SEARCHING</Text>
            {['Route number — e.g. 10K', 'Stop name — e.g. Kobiampet', 'City — e.g. Vijayawada'].map((hint) => (
              <RecentRow key={hint} theme={theme} label={hint} onPress={() => setTerm('')} muted />
            ))}
          </View>
        </Animated.ScrollView>
      )}

      {searching && (
        <Text style={[theme.typography.label, styles.searching, { color: theme.colors.textMuted }]}>Searching…</Text>
      )}

      {noResults && (
        <EmptyState compact title="No matches" message={`Nothing found for “${term.trim()}”. Try a route number or a stop name.`} />
      )}

      {hasResults && stops.length > 0 && (
        <Animated.View entering={FadeInUp.duration(200)} style={styles.journeyWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Find buses to ${term.trim()}`}
            onPress={() => {
              haptics.tap();
              router.push({
                pathname: '/journey',
                params: { toStopId: stops[0]!.id, toName: stops[0]!.name },
              });
            }}
            style={({ pressed }) => [
              styles.journeyBtn,
              { backgroundColor: theme.colors.mint, borderColor: theme.colors.border },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons name="navigate" size={17} color="#08100C" />
            <Text style={[theme.typography.subheading, { color: '#08100C', flex: 1 }]} numberOfLines={1}>
              Find buses to {stops[0]!.name}
            </Text>
            <Ionicons name="arrow-forward" size={16} color="#08100C" />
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
          {routes.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>ROUTES</Text>
              {routes.map((r) => (
                <ResultRow
                  key={r.id}
                  theme={theme}
                  tint={r.color}
                  icon="bus-outline"
                  label={r.shortName}
                  detail={r.longName}
                  onPress={() => {
                    haptics.tap();
                    router.replace('/');
                    router.push(`/route/${r.id}`);
                  }}
                />
              ))}
            </View>
          )}
          {stops.length > 0 && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>STOPS</Text>
              {stops.map((s) => (
                <ResultRow
                  key={s.id}
                  theme={theme}
                  icon="business-outline"
                  label={s.name}
                  detail={s.code ?? ''}
                  onPress={() => {
                    haptics.tap();
                    router.replace('/');
                    router.push(`/stop/${s.id}`);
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
      <Text style={[theme.typography.body, { color: muted ? theme.colors.textMuted : theme.colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function ResultRow({
  theme,
  label,
  detail,
  icon,
  tint,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  label: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <View style={[styles.resultIcon, { backgroundColor: tint ? `${tint}33` : theme.colors.mintSoft }]}>
        {tint ? <View style={[styles.tintDot, { backgroundColor: tint }]} /> : <Ionicons name={icon} size={16} color={theme.colors.mint} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>{label}</Text>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  resultIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tintDot: { width: 12, height: 12, borderRadius: 6 },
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
