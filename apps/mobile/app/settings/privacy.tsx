import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';

const SECTIONS = [
  {
    title: '1. No Account & Minimal Data',
    body: 'Yatriq does not require sign-up, login, phone numbers, or email addresses. There are no advertising SDKs, third-party analytics trackers, or data-broker integrations in the app.',
  },
  {
    title: '2. Location Information',
    body: 'If you grant foreground location permission, your device coordinates are used solely to centre the map and query nearby bus stands, stops, and close buses from the Yatriq API while the app is open. Location is never tracked in the background and never stored as a user profile.',
  },
  {
    title: '3. Local On-Device Storage',
    body: 'Your saved stops and routes, Home/Work commute pins, recent route history, theme, map style, units, rider display name, and scheduled arrival reminders are stored locally on your device using AsyncStorage. You can clear them anytime from Settings.',
  },
  {
    title: '4. Notifications',
    body: 'When you tap the bell icon on a bus or stop arrival, Yatriq schedules a local on-device reminder via Expo Notifications before your bus arrives. No remote push token or personal identifier is required or transmitted for local arrival alerts.',
  },
  {
    title: '5. Network Requests & Logs',
    body: 'Requests sent to the Yatriq transit API contain only the transit query parameters (such as stop ID, route ID, search term, or map coordinates) needed to return live buses, arrivals, and journey options.',
  },
] as const;

export default function PrivacyScreen() {
  const theme = useTheme();
  const router = useRouter();

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.circle,
            { backgroundColor: theme.colors.surfaceElevated },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Privacy Policy</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Last updated November 2026
          </Text>
        </View>
      </View>

      <Animated.View entering={FadeInDown.duration(260)} style={styles.list}>
        <View style={[styles.highlight, { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint }]}>
          <Ionicons name="shield-checkmark" size={20} color={theme.colors.mint} />
          <Text style={[theme.typography.label, { color: theme.colors.text, flex: 1, lineHeight: 19 }]}>
            Your data stays on your device. No accounts, no ad tracking, and foreground-only location.
          </Text>
        </View>

        {SECTIONS.map((sec) => (
          <View
            key={sec.title}
            style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
          >
            <Text style={[theme.typography.subheading, { color: theme.colors.text, marginBottom: 6 }]}>
              {sec.title}
            </Text>
            <Text style={[theme.typography.label, styles.body, { color: theme.colors.textSecondary }]}>
              {sec.body}
            </Text>
          </View>
        ))}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 18 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 20, gap: 12, paddingBottom: 24 },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  body: { lineHeight: 20, fontWeight: '400' },
});

