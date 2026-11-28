import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';
import { getTransitSource } from '../../src/services/transit/source';
import type { FeedStatus } from '../../src/services/transit/source';

/**
 * About — the single place in the app where data provenance, licensing and
 * how live tracking works are documented.
 */
export default function AboutScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [feed, setFeed] = useState<FeedStatus | null>(null);

  useEffect(() => {
    void getTransitSource().feedStatus().then(setFeed);
  }, []);

  const feedVersion = feed?.source.staticFeedVersion;
  const repoUrl = feed?.source.repository ? `https://${feed.source.repository}` : null;

  return (
    <Screen scroll>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>About the data</Text>
      </View>

      <Animated.View entering={FadeInDown.duration(320)} style={styles.heroWrap}>
        <LinearGradient
          colors={theme.dark ? ['#123526', '#0B2C1F'] : ['#2AA876', '#1F7A57']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1.1, y: 1 }}
          style={styles.hero}
        >
          <Ionicons name="git-network-outline" size={26} color="#A8F0D3" />
          <Text style={styles.heroTitle}>Open transit data</Text>
          <Text style={styles.heroBody}>
            Every bus, stop and prediction in Yatriq comes from the operator's
            open live feed — nothing is simulated, sampled or invented.
          </Text>
        </LinearGradient>
      </Animated.View>

      {feed && (
        <View style={[styles.statusCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <StatusRow theme={theme} icon="pulse-outline" label="Buses reporting now" value={String(feed.realtime.vehicles)} />
          <StatusRow theme={theme} icon="checkmark-circle-outline" label="On known trips" value={String(feed.realtime.vehiclesMatched)} />
          <StatusRow theme={theme} icon="map-outline" label="Network map version" value={feedVersion ? feedVersion.slice(0, 8) : '—'} />
          <StatusRow
            theme={theme}
            icon="server-outline"
            label="Feed freshness"
            value={feed.realtime.fresh === false ? 'Delayed' : 'Live'}
          />
        </View>
      )}

      <View style={[styles.block, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Text style={[theme.typography.subheading, { color: theme.colors.text, marginBottom: 6 }]}>How tracking works</Text>
        <Text style={[theme.typography.label, styles.paragraph, { color: theme.colors.textSecondary }]}>
          Buses report GPS positions to the operator's live feed. Yatriq matches
          each bus to its scheduled trip and shows two kinds of times: live
          predictions from the feed, and distance-based estimates when the feed
          hasn't reported a stop time yet. Estimates are always labelled as such.
        </Text>
      </View>

      <View style={[styles.block, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Text style={[theme.typography.subheading, { color: theme.colors.text, marginBottom: 6 }]}>Sources & licence</Text>
        <Text style={[theme.typography.label, styles.paragraph, { color: theme.colors.textSecondary }]}>
          Built on the community APSRTC open-data project by reclaim.city
          (github.com/reclaimchennai/apsrtc), licensed under the Open Database
          Licence (ODbL) 1.0. Attribution is required, and derivative databases
          must be shared under the same licence.
        </Text>
        {repoUrl && (
          <Pressable onPress={() => void Linking.openURL(repoUrl)} style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}>
            <Ionicons name="open-outline" size={14} color={theme.colors.mint} />
            <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Open project repository</Text>
          </Pressable>
        )}
      </View>

      <Text style={[theme.typography.micro, styles.version, { color: theme.colors.textMuted }]}>
        Yatriq 0.1.0
      </Text>
    </Screen>
  );
}

function StatusRow({
  theme,
  icon,
  label,
  value,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.statusRow}>
      <Ionicons name={icon} size={16} color={theme.colors.mint} />
      <Text style={[theme.typography.label, { color: theme.colors.textSecondary, flex: 1 }]}>{label}</Text>
      <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 20 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  heroWrap: { marginHorizontal: 20, marginBottom: 18 },
  hero: { borderRadius: 26, padding: 20, gap: 8 },
  heroTitle: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  heroBody: { fontSize: 13, lineHeight: 20, color: 'rgba(255,255,255,0.82)' },
  statusCard: {
    marginHorizontal: 20,
    marginBottom: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  block: {
    marginHorizontal: 20,
    marginBottom: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  paragraph: { lineHeight: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  version: { textAlign: 'center', marginTop: 8 },
});
