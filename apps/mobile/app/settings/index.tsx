import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme, type ThemePreference } from '../../src/theme/ThemeProvider';
import { useSettingsStore } from '../../src/store/settings';
import { useFavoritesStore } from '../../src/store/favorites';
import { useHaptics } from '../../src/hooks/use-haptics';
import { getTransitSource } from '../../src/services/transit/source';
import type { FeedStatus } from '../../src/services/transit/source';

const THEME_OPTIONS: { id: ThemePreference; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'system', label: 'Auto', icon: 'contrast-outline' },
  { id: 'dark', label: 'Dark', icon: 'moon-outline' },
  { id: 'light', label: 'Light', icon: 'sunny-outline' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const themePref = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore((s) => s.setHapticsEnabled);
  const clearRecents = useFavoritesStore((s) => s.clearRecents);
  const recents = useFavoritesStore((s) => s.recents);
  const [feed, setFeed] = useState<FeedStatus | null>(null);

  useEffect(() => {
    void getTransitSource().feedStatus().then(setFeed);
  }, []);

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
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Settings</Text>
      </View>

      <Animated.View entering={FadeInDown.duration(300)}>
        <GroupLabel theme={theme}>Appearance</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={[styles.segmentRow, { backgroundColor: theme.colors.surfacePressed, borderRadius: 15 }]}>
            {THEME_OPTIONS.map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => {
                  haptics.select();
                  setTheme(opt.id);
                }}
                style={({ pressed }) => [
                  styles.segment,
                  themePref === opt.id && [
                    styles.segmentActive,
                    {
                      backgroundColor: theme.colors.mint,
                      shadowColor: theme.colors.mint,
                      shadowOpacity: 0.4,
                      shadowRadius: 10,
                      shadowOffset: { width: 0, height: 3 },
                      elevation: 4,
                    },
                  ],
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons
                  name={opt.icon}
                  size={16}
                  color={themePref === opt.id ? '#08100C' : theme.colors.textMuted}
                />
                <Text
                  style={[
                    theme.typography.label,
                    { color: themePref === opt.id ? '#08100C' : theme.colors.textMuted },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <GroupLabel theme={theme}>Feedback</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Haptic feedback</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Subtle taps on navigation and selection.
              </Text>
            </View>
            <Switch
              value={hapticsEnabled}
              onValueChange={(v) => {
                setHapticsEnabled(v);
                if (v) void haptics.success();
              }}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        <GroupLabel theme={theme}>Live network</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: feed?.realtime.fresh === false ? theme.colors.amber : theme.colors.mint }]} />
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                {feed
                  ? feed.realtime.fresh === false
                    ? 'Live data · delayed'
                    : 'Live data · streaming'
                  : 'Connecting…'}
              </Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                {feed
                  ? `${feed.realtime.vehicles} buses reporting${feed.realtime.tripUpdates ? ` · ${feed.realtime.tripUpdates} trip updates` : ''}`
                  : 'Fetching network status…'}
              </Text>
            </View>
            <Ionicons name="radio-outline" size={17} color={theme.colors.mint} />
          </View>
        </View>

        <GroupLabel theme={theme}>Data & storage</GroupLabel>
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <MenuRow
            theme={theme}
            icon="information-circle-outline"
            label="About the data"
            onPress={() => router.push('/settings/about')}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="time-outline"
            label="Clear recent journeys"
            value={recents.length > 0 ? `${recents.length} stored` : 'Empty'}
            onPress={() => {
              haptics.tap();
              clearRecents();
            }}
          />
        </View>
      </Animated.View>

      <Text style={[theme.typography.micro, styles.version, { color: theme.colors.textMuted }]}>
        Yatriq 0.1.0
      </Text>
    </Screen>
  );
}

function GroupLabel({ theme, children }: { theme: ReturnType<typeof useTheme>; children: React.ReactNode }) {
  return (
    <Text style={[theme.typography.micro, styles.groupLabel, { color: theme.colors.textMuted }]}>{children}</Text>
  );
}

function MenuRow({
  theme,
  icon,
  label,
  value,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon} size={18} color={theme.colors.mint} />
      <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]}>{label}</Text>
      {value ? <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 20 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  groupLabel: {
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    paddingHorizontal: 20,
    marginBottom: 8,
    marginTop: 18,
  },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
    padding: 14,
    marginBottom: 4,
  },
  segmentRow: { flexDirection: 'row', gap: 4, padding: 4 },
  segment: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  segmentActive: {},
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  version: { textAlign: 'center', marginTop: 14 },
});
