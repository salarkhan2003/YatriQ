import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useSettingsStore, LANGUAGES } from '../../src/store/settings';
import { useFavoritesStore } from '../../src/store/favorites';
import { useHaptics } from '../../src/hooks/use-haptics';
import { getTransitSource } from '../../src/services/transit/source';
import type { FeedStatus } from '../../src/services/transit/source';

/**
 * Profile — a "rider cockpit" rather than a settings dump: gradient hero with
 * live network pulse, stat tiles, and a grid of quick destinations.
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const haptics = useHaptics();
  const saved = useFavoritesStore((s) => s.saved);
  const recents = useFavoritesStore((s) => s.recents);
  const language = useSettingsStore((s) => s.language);
  const languageName = LANGUAGES.find((l) => l.code === language)?.name ?? 'English';
  const [feed, setFeed] = useState<FeedStatus | null>(null);

  useEffect(() => {
    void getTransitSource().feedStatus().then(setFeed);
  }, []);

  const busesTracked = feed?.realtime.vehicles ?? null;

  return (
    <Screen scroll>
      <Text style={[theme.typography.title, { color: theme.colors.text, paddingHorizontal: 20, marginBottom: 18 }]}>
        Profile
      </Text>

      {/* Hero: gradient rider card with live network pulse */}
      <Animated.View entering={FadeInDown.duration(340)} layout={LinearTransition} style={styles.heroWrap}>
        <LinearGradient
          colors={theme.dark ? ['#123526', '#0B2C1F'] : ['#2AA876', '#1F7A57']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1.1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarGlyph}>Y</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.heroName} numberOfLines={1}>Yatriq rider</Text>
              <Text style={styles.heroSub} numberOfLines={1}>
                {saved.length > 0 ? `${saved.length} saved · ${recents.length} recent` : 'Your journeys, live'}
              </Text>
            </View>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>LIVE</Text>
            </View>
          </View>

          <View style={styles.statRow}>
            <Stat value={busesTracked != null ? String(busesTracked) : '—'} label="buses live" />
            <Stat value={feed ? String(feed.realtime.vehiclesMatched) : '—'} label="on trips" />
            <Stat value={String(saved.length)} label="saved" />
          </View>
        </LinearGradient>
      </Animated.View>

      {/* Quick destinations grid */}
      <View style={styles.gridWrap}>
        <Tile
          theme={theme}
          icon="options-outline"
          tint={theme.colors.mint}
          label="Settings"
          sub="Theme, feedback"
          onPress={() => router.push('/settings')}
        />
        <Tile
          theme={theme}
          icon="language-outline"
          tint={theme.colors.sky ?? theme.colors.mint}
          label="Language"
          sub={languageName}
          onPress={() => router.push('/settings/language')}
        />
        <Tile
          theme={theme}
          icon="bookmark-outline"
          tint={theme.colors.violet ?? theme.colors.mint}
          label="Saved"
          sub="Stops & routes"
          onPress={() => router.push('/(tabs)/saved')}
        />
        <Tile
          theme={theme}
          icon="information-circle-outline"
          tint={theme.colors.amber}
          label="About data"
          sub="Sources & licence"
          onPress={() => router.push('/settings/about')}
        />
      </View>

      {/* Recent journeys */}
      {recents.length > 0 && (
        <View style={styles.section}>
          <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
            RECENT JOURNEYS
          </Text>
          {recents.slice(0, 4).map((j) => (
            <Pressable
              key={j.id}
              onPress={() => {
                haptics.tap();
                router.push(`/route/${j.routeId}`);
              }}
              style={({ pressed }) => [
                styles.recentRow,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[styles.recentDot, { backgroundColor: theme.colors.mintSoft }]}>
                <Ionicons name="time-outline" size={15} color={theme.colors.mint} />
              </View>
              <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                Route {j.routeId}
              </Text>
              <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
            </Pressable>
          ))}
        </View>
      )}

      <Animated.View entering={FadeInUp.duration(300)} style={[styles.footCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Ionicons name="pulse-outline" size={16} color={theme.colors.mint} />
        <Text style={[theme.typography.label, { color: theme.colors.textSecondary, flex: 1 }]}>
          {feed
            ? `Network healthy · ${feed.realtime.vehicles} buses reporting${feed.realtime.vehiclesMatched ? ` · ${feed.realtime.vehiclesMatched} on known trips` : ''}`
            : 'Connecting to the live network…'}
        </Text>
      </Animated.View>

      <Text style={[theme.typography.micro, styles.version, { color: theme.colors.textMuted }]}>
        Yatriq 0.1.0
      </Text>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tile({
  theme,
  icon,
  tint,
  label,
  sub,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: `${tint}22` }]}>
        <Ionicons name={icon} size={19} color={tint} />
      </View>
      <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>{label}</Text>
      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heroWrap: { marginHorizontal: 20, marginBottom: 20 },
  hero: {
    borderRadius: 26,
    padding: 20,
    gap: 18,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarGlyph: { fontSize: 24, fontWeight: '800', color: '#E9FFF4' },
  heroName: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#FFFFFF' },
  heroSub: { fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.78)', marginTop: 2 },
  livePill: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#A8F0D3' },
  liveText: { fontSize: 10, fontWeight: '700', letterSpacing: 1, color: '#A8F0D3' },
  statRow: { flexDirection: 'row', gap: 12 },
  statValue: { fontSize: 20, lineHeight: 25, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 10, letterSpacing: 0.4, color: 'rgba(255,255,255,0.72)', marginTop: 2, textTransform: 'uppercase' },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 24,
  },
  tile: {
    width: '47.6%',
    flexGrow: 1,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
    gap: 8,
  },
  tileIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  section: { paddingHorizontal: 20, marginBottom: 20, gap: 8 },
  sectionTitle: { textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 2 },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  recentDot: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  footCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 13,
  },
  version: { textAlign: 'center', marginTop: 12 },
});
