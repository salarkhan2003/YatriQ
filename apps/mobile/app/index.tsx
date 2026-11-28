import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, {
  FadeInDown,
  FadeInUp,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

import { palette } from '../src/theme/tokens';
import { useOnboardingStore } from '../src/store/onboarding';

/**
 * Animated splash: the Yatriq monogram draws itself in, then the app routes to
 * onboarding (first launch) or straight to the map.
 */
export default function Splash() {
  const router = useRouter();
  const completed = useOnboardingStore((s) => s.completed);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: 900 });
  }, [progress]);

  useEffect(() => {
    const timer = setTimeout(() => {
      router.replace(completed ? '/(tabs)' : '/onboarding');
    }, 1400);
    return () => clearTimeout(timer);
  }, [completed, router]);

  const orbit = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(progress.value, [0, 1], [0, 120])}deg` },
      { scale: interpolate(progress.value, [0, 0.6, 1], [0.8, 1.05, 1]) },
    ],
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 1, 1]),
  }));

  return (
    <View style={styles.fill}>
      <LinearGradient colors={[palette.ink800, palette.ink900]} style={styles.fill}>
        <View style={styles.center}>
          <Animated.View style={orbit} entering={FadeInUp.duration(500)}>
            <SplashMark />
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(500).duration(500)}>
            <Text style={styles.wordmark}>YATRIQ</Text>
            <Text style={styles.tagline}>Every bus. Every stop. Live.</Text>
          </Animated.View>
        </View>
        <Text style={styles.origin}>Live transit · Andhra Pradesh</Text>
      </LinearGradient>
    </View>
  );
}

/** Monogram: a mint orbit ring with route dashes around a dark core. */
function SplashMark() {
  return (
    <Svg width={132} height={132} viewBox="0 0 132 132">
      <Defs>
        <SvgGradient id="ring" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#6FE3B2" />
          <Stop offset="1" stopColor="#2AA876" />
        </SvgGradient>
      </Defs>
      <Circle cx="66" cy="66" r="52" fill="#0F1D17" />
      <Circle
        cx="66"
        cy="66"
        r="52"
        stroke="url(#ring)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="36 18 90 20"
        fill="none"
      />
      <Circle cx="66" cy="66" r="9" fill="#6FE3B2" />
      {/* stylised vehicle silhouette */}
      <Path
        d="M46 74 h40 a5 5 0 0 1 5 5 v2 h-8 a6 6 0 0 1 -12 0 h-10 a6 6 0 0 1 -12 0 h-8 v-2 a5 5 0 0 1 5 -5 Z"
        fill="#F4F7F5"
        opacity="0.92"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22 },
  wordmark: {
    color: palette.offWhite,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 7,
    textAlign: 'center',
  },
  tagline: {
    color: palette.textMuted,
    fontSize: 13,
    letterSpacing: 1.4,
    marginTop: 8,
    textAlign: 'center',
    fontWeight: '500',
  },
  origin: {
    color: palette.textMuted,
    fontSize: 11,
    letterSpacing: 0.6,
    textAlign: 'center',
    paddingBottom: 40,
    opacity: 0.8,
  },
});
