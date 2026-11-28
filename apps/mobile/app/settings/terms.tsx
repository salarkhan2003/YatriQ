import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';

const SECTIONS = [
  {
    title: '1. Transit Information & Accuracy',
    body: 'Yatriq displays public APSRTC schedules, stop locations, live GPS vehicle positions, and arrival predictions/estimates sourced from open transit feeds. Real-time GPS signals may be delayed or temporarily unavailable due to network conditions, hardware status, or depot operations. Distance-based estimates are clearly labelled and are not official operator guarantees.',
  },
  {
    title: '2. Rider Responsibility',
    body: 'Always allow reasonable buffer time when catching intercity or city buses and confirm boarding platforms, destination boards, and service numbers at the bus stand. Yatriq is an informational aid and does not issue tickets or guarantee seat availability.',
  },
  {
    title: '3. Open Data & Attribution',
    body: 'Static timetable and live GTFS-Realtime feeds are built upon the community APSRTC open-data project (reclaim.city) licensed under the Open Database Licence (ODbL) 1.0. Map tiles and geocoding components remain subject to their respective map provider terms.',
  },
  {
    title: '4. Acceptable Use',
    body: 'You agree to use Yatriq for lawful personal transit planning and not to attempt to disrupt, overload, scrape at abusive rates, or reverse-engineer backend transit APIs.',
  },
  {
    title: '5. Disclaimer & Limitation of Liability',
    body: 'Yatriq is provided on an "as-is" and "as-available" basis without warranties of uninterrupted availability or exact arrival accuracy. To the maximum extent permitted by law, Yatriq and its contributors are not liable for missed connections, schedule changes, or travel delays.',
  },
] as const;

export default function TermsScreen() {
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
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Terms & Conditions</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Last updated November 2026
          </Text>
        </View>
      </View>

      <Animated.View entering={FadeInDown.duration(260)} style={styles.list}>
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
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  body: { lineHeight: 20, fontWeight: '400' },
});

