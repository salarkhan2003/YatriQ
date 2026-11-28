import React, { useEffect } from 'react';
import {
  Image,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import appLogo from '../assets/logo.png';
import { useOnboardingStore } from '../src/store/onboarding';

const LOGO_BASE_SIZE = 92;
/** Exact size of the logo badge inside Home screen's top-left Yatriq brandPill. */
const HOME_BRAND_ICON_SIZE = 20;

/**
 * Clean BookMyShow-inspired animated Splash:
 * 1. Hides native splash immediately on mount so two logos never overlap.
 * 2. Positions the logo at exact screen center `(width/2, height/2)` via absolute
 *    coordinates so text & footer never shift its starting origin.
 * 3. Smoothly shrinks & glides to the exact top-left Home brandPill icon coordinates
 *    (`x = 36`, `y = topPad + 17`) and rests there briefly before navigating.
 */
export default function Splash() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const completed = useOnboardingStore((s) => s.completed);

  const logoScale = useSharedValue(0.5);
  const logoOpacity = useSharedValue(0);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const textOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(12);
  const rippleScale = useSharedValue(0.7);
  const rippleOpacity = useSharedValue(0);
  const shimmerScale = useSharedValue(0.7);
  const shimmerOpacity = useSharedValue(0);

  const safeTop = Math.max(insets.top, RNStatusBar.currentHeight ?? 24);
  const homeTopPad = safeTop + 8;

  // Center coordinates of Home screen's 20x20 brandPill icon:
  // topChrome paddingHorizontal (16) + brandPill paddingHorizontal (10) + icon/2 (10) = 36
  // homeTopPad + brandPill paddingVertical (7) + icon/2 (10) = homeTopPad + 17
  const targetCenterX = 36;
  const targetCenterY = homeTopPad + 17;
  const targetScale = HOME_BRAND_ICON_SIZE / LOGO_BASE_SIZE;

  const restLeft = (width - LOGO_BASE_SIZE) / 2;
  const restTop = (height - LOGO_BASE_SIZE) / 2;

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);

    const deltaX = targetCenterX - width / 2;
    const deltaY = targetCenterY - height / 2;

    logoOpacity.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) });
    logoScale.value = withSequence(
      withTiming(1.06, { duration: 360, easing: Easing.out(Easing.back(1.4)) }),
      withTiming(1.0, { duration: 160, easing: Easing.out(Easing.quad) }),
      withDelay(
        340,
        withTiming(targetScale, { duration: 540, easing: Easing.inOut(Easing.cubic) }),
      ),
    );

    translateX.value = withDelay(
      860,
      withTiming(deltaX, { duration: 540, easing: Easing.inOut(Easing.cubic) }),
    );
    translateY.value = withDelay(
      860,
      withTiming(deltaY, { duration: 540, easing: Easing.inOut(Easing.cubic) }),
    );

    textOpacity.value = withSequence(
      withDelay(180, withTiming(1, { duration: 280 })),
      withDelay(300, withTiming(0, { duration: 220 })),
    );
    textTranslateY.value = withDelay(
      180,
      withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }),
    );

    rippleOpacity.value = withSequence(
      withDelay(80, withTiming(0.36, { duration: 140 })),
      withTiming(0, { duration: 520, easing: Easing.out(Easing.quad) }),
    );
    rippleScale.value = withDelay(
      80,
      withTiming(2.1, { duration: 660, easing: Easing.out(Easing.cubic) }),
    );

    shimmerOpacity.value = withSequence(
      withDelay(180, withTiming(0.26, { duration: 140 })),
      withTiming(0, { duration: 480, easing: Easing.out(Easing.quad) }),
    );
    shimmerScale.value = withDelay(
      180,
      withTiming(1.8, { duration: 600, easing: Easing.out(Easing.cubic) }),
    );

    // Hold briefly once docked inside the top-left Home logo slot, then navigate
    const navTimer = setTimeout(() => {
      router.replace(completed ? '/(tabs)' : '/onboarding');
    }, 1620);

    return () => clearTimeout(navTimer);
  }, [
    completed,
    height,
    logoOpacity,
    logoScale,
    rippleOpacity,
    rippleScale,
    router,
    shimmerOpacity,
    shimmerScale,
    targetCenterX,
    targetCenterY,
    targetScale,
    textOpacity,
    textTranslateY,
    translateX,
    translateY,
    width,
  ]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: logoScale.value },
    ],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslateY.value }],
  }));

  const rippleStyle = useAnimatedStyle(() => ({
    opacity: rippleOpacity.value,
    transform: [{ scale: rippleScale.value }],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmerOpacity.value,
    transform: [{ scale: shimmerScale.value }],
  }));

  return (
    <View style={styles.fill}>
      <StatusBar style="dark" />
      <LinearGradient
        colors={['#FFFFFF', '#F4FBF7', '#E3F4EC']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.fill}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.rippleRing,
            { left: (width - (LOGO_BASE_SIZE + 18)) / 2, top: (height - (LOGO_BASE_SIZE + 18)) / 2 },
            rippleStyle,
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.rippleRingInner,
            { left: (width - (LOGO_BASE_SIZE + 8)) / 2, top: (height - (LOGO_BASE_SIZE + 8)) / 2 },
            shimmerStyle,
          ]}
        />

        <Animated.View
          style={[
            styles.logoFrame,
            { left: restLeft, top: restTop },
            logoStyle,
          ]}
        >
          <Image
            source={appLogo}
            style={styles.logoImage}
            resizeMode="cover"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.wordmarkBlock,
            { top: restTop + LOGO_BASE_SIZE + 20 },
            textStyle,
          ]}
        >
          <Text style={styles.wordmark}>YATRIQ</Text>
          <Text style={styles.tagline}>Every bus. Every stop. Live.</Text>
        </Animated.View>

        <Animated.View style={[styles.footer, { paddingBottom: insets.bottom + 24 }, textStyle]}>
          <View style={styles.liveDot} />
          <Text style={styles.origin}>Real-Time APSRTC Transit</Text>
        </Animated.View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rippleRing: {
    position: 'absolute',
    width: LOGO_BASE_SIZE + 18,
    height: LOGO_BASE_SIZE + 18,
    borderRadius: (LOGO_BASE_SIZE + 18) / 2,
    borderWidth: 2,
    borderColor: '#2AA876',
    backgroundColor: 'rgba(42, 168, 118, 0.08)',
  },
  rippleRingInner: {
    position: 'absolute',
    width: LOGO_BASE_SIZE + 8,
    height: LOGO_BASE_SIZE + 8,
    borderRadius: (LOGO_BASE_SIZE + 8) / 2,
    backgroundColor: 'rgba(63, 201, 143, 0.16)',
  },
  logoFrame: {
    position: 'absolute',
    width: LOGO_BASE_SIZE,
    height: LOGO_BASE_SIZE,
    borderRadius: 26,
    backgroundColor: '#0D3B28',
    overflow: 'hidden',
    zIndex: 10,
    shadowColor: '#0D3B28',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  logoImage: {
    width: LOGO_BASE_SIZE,
    height: LOGO_BASE_SIZE,
  },
  wordmarkBlock: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    gap: 6,
  },
  wordmark: {
    color: '#0D2118',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 7,
  },
  tagline: {
    color: '#466456',
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#2AA876',
  },
  origin: {
    color: '#527062',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
