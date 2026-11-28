import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { palette } from '../src/theme/tokens';
import { Button } from '../src/components/ui/Button';
import { BusIllustration } from '../src/components/BusIllustration';
import { useOnboardingStore } from '../src/store/onboarding';
import { useLocation } from '../src/hooks/use-location';
import { useHaptics } from '../src/hooks/use-haptics';

const SLIDES = [
  {
    title: 'Your city, one map away',
    body: 'Follow APSRTC services across Andhra Pradesh — routes, stops and journeys in one calm, focused view.',
    visual: 'map' as const,
  },
  {
    title: 'Live buses, honest signal',
    body: 'Yatriq shows live positions, next stops and ETAs — and always tells you exactly when data is live or stale.',
    visual: 'live' as const,
  },
  {
    title: 'Stay close to your routine',
    body: 'Save the routes and stops you ride daily, revisit recent journeys and get a quicker start every morning.',
    visual: 'saved' as const,
  },
] as const;

/**
 * Onboarding: three composed slides, then the location-permission step.
 * Denying the permission is fine — the app continues with manual location.
 */
export default function Onboarding() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const location = useLocation();
  const complete = useOnboardingStore((s) => s.complete);
  const markLocationAsked = useOnboardingStore((s) => s.markLocationAsked);

  const [step, setStep] = useState(0);
  const total = SLIDES.length + 1;

  const next = () => {
    haptics.tap();
    if (step < total - 1) setStep((s) => s + 1);
  };

  const finish = async () => {
    markLocationAsked();
    await location.request();
    haptics.success();
    complete();
    router.replace('/(tabs)');
  };

  const isPermissionStep = step === total - 1;

  return (
    <View style={styles.fill}>
      <LinearGradient colors={[palette.ink800, palette.ink900]} style={styles.fill}>
        <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
          <Text style={styles.brand}>YATRIQ</Text>
          <Dots count={total} active={step} />
        </View>

        <Animated.View key={step} style={styles.body} entering={FadeInUp.duration(260)}>
          <SlideVisual kind={isPermissionStep ? 'permission' : SLIDES[step]!.visual} />
          <Text style={styles.title}>
            {isPermissionStep ? 'Find stops near you' : SLIDES[step]!.title}
          </Text>
          <Text style={styles.copy}>
            {isPermissionStep
              ? 'Yatriq uses your location only while the app is open, to show the closest stops and live arrivals. You can continue without it.'
              : SLIDES[step]!.body}
          </Text>
        </Animated.View>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
          <Button
            label={isPermissionStep ? 'Allow location' : 'Continue'}
            onPress={isPermissionStep ? finish : next}
            variant="primary"
            style={{ alignSelf: 'stretch' }}
          />
          <Pressable
            onPress={() => {
              markLocationAsked();
              complete();
              router.replace('/(tabs)');
            }}
            hitSlop={12}
            style={({ pressed }) => [pressed && { opacity: 0.7 }, styles.skip]}
          >
            <Text style={styles.skipText}>{isPermissionStep ? 'Continue without location' : 'Skip'}</Text>
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}

function Dots({ count, active }: { count: number; active: number }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);
  return (
    <View style={styles.dots}>
      {items.map((i) => (
        <Animated.View
          key={i}
          entering={FadeInDown.delay(120 * i).duration(300)}
          style={[styles.dot, i === active && styles.dotActive]}
        />
      ))}
    </View>
  );
}

function SlideVisual({ kind }: { kind: 'map' | 'live' | 'saved' | 'permission' }) {
  switch (kind) {
    case 'map':
      return (
        <View style={styles.visualCard}>
          <BusIllustration width={230} height={140} />
        </View>
      );
    case 'live':
      return (
        <View style={styles.visualCard}>
          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <View style={styles.liveDot} />
              <Text style={styles.badgeText}>Live</Text>
            </View>
            <View style={[styles.badge, styles.badgeStale]}>
              <View style={[styles.liveDot, { backgroundColor: palette.textMuted }]} />
              <Text style={[styles.badgeText, { color: palette.textMuted }]}>Last known</Text>
            </View>
          </View>
          <RouteStrip />
        </View>
      );
    case 'saved':
      return (
        <View style={styles.visualCard}>
          {['EXP-1', 'CITY-7'].map((r, i) => (
            <View key={r} style={[styles.savedRow, i > 0 && { marginTop: 10 }]}>
              <Ionicons name="bookmark" size={16} color={palette.mint400} />
              <Text style={styles.savedLabel}>{r}</Text>
              <Text style={styles.savedDetail}>Sample route</Text>
            </View>
          ))}
        </View>
      );
    case 'permission':
      return (
        <View style={[styles.visualCard, styles.permissionCard]}>
          <Ionicons name="location" size={44} color={palette.mint400} />
        </View>
      );
  }
}

function RouteStrip() {
  return (
    <View style={styles.routeStrip}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={[styles.stripDot, i === 2 && styles.stripDotActive]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  brand: { color: palette.offWhite, fontWeight: '800', letterSpacing: 5, fontSize: 15 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.ink500 },
  dotActive: { width: 18, backgroundColor: palette.mint400 },
  body: { flex: 1, paddingHorizontal: 32, justifyContent: 'center', gap: 14 },
  visualCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 28, 23, 0.7)',
    borderColor: palette.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 26,
    padding: 20,
    marginBottom: 12,
    gap: 14,
  },
  permissionCard: { paddingVertical: 44 },
  badgeRow: { flexDirection: 'row', gap: 10 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(111, 227, 178, 0.12)',
  },
  badgeStale: { backgroundColor: 'rgba(124, 147, 138, 0.14)' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.mint400 },
  badgeText: { color: palette.mint300, fontSize: 12, fontWeight: '600' },
  routeStrip: { flexDirection: 'row', gap: 12, marginTop: 4 },
  stripDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.ink500 },
  stripDotActive: { backgroundColor: palette.mint400 },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: palette.ink700,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minWidth: 240,
  },
  savedLabel: { color: palette.offWhite, fontWeight: '700', fontSize: 15 },
  savedDetail: { color: palette.textMuted, fontSize: 12, marginLeft: 'auto' },
  title: {
    color: palette.offWhite,
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  copy: {
    color: palette.textSecondary,
    fontSize: 15.5,
    lineHeight: 23,
    fontWeight: '400',
  },
  footer: { paddingHorizontal: 24, gap: 14 },
  skip: { alignSelf: 'center', padding: 8 },
  skipText: { color: palette.textMuted, fontWeight: '600', fontSize: 14 },
});
