import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import LottieView from 'lottie-react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import busTicketJson from '../../../assets/Bus Ticket.json';
import { useTheme } from '../../theme/ThemeProvider';

type LottieSource = React.ComponentProps<typeof LottieView>['source'];

/** "Bus Ticket" lottie (assets/Bus Ticket.json) — empty-state artwork (no track mattes). */
const TICKET_SOURCE = busTicketJson as unknown as LottieSource;

interface BusTicketAnimationProps {
  width: number;
  /** Defaults to the artwork's natural aspect ratio. */
  height?: number;
  style?: StyleProp<ViewStyle>;
}

/** Yatriq bus-ticket lottie used across empty states. */
export function BusTicketAnimation({ width, height, style }: BusTicketAnimationProps) {
  return (
    <LottieView
      source={TICKET_SOURCE}
      autoPlay
      loop
      renderMode="SOFTWARE"
      style={[{ width, height: height ?? Math.round(width * (551 / 689)) }, style]}
    />
  );
}

interface BusLoaderProps {
  /** Square size of the animation in px. */
  size?: number;
  label?: string;
  /** No wrapper padding — for embedding inside fixed-height slots (buttons). */
  inline?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Crisp vector + Reanimated bus-in-motion loader. Replaces the multi-matte Lottie
 * composition that rendered diagonal clipping artifacts on Android.
 */
export function BusLoader({ size = 96, label, inline = false, style }: BusLoaderProps) {
  const theme = useTheme();
  const bounce = useSharedValue(0);
  const roadOffset = useSharedValue(0);

  useEffect(() => {
    bounce.value = withRepeat(
      withSequence(
        withTiming(-1.8, { duration: 260, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.8, { duration: 260, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
    roadOffset.value = withRepeat(
      withTiming(-16, { duration: 520, easing: Easing.linear }),
      -1,
      false,
    );
  }, [bounce, roadOffset]);

  const busAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: bounce.value }],
  }));

  const roadAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: roadOffset.value }],
  }));

  const busColor = theme.colors.mint;
  const bodyAccent = theme.dark ? '#173328' : '#E7F7F0';
  const strokeColor = theme.dark ? '#D6F5E8' : '#0B2419';

  return (
    <View style={[styles.loader, inline && styles.loaderInline, style]}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ width: size * 0.78, height: size * 0.62 }, busAnim]}>
          <Svg viewBox="0 0 64 48" width="100%" height="100%">
            {/* Bus body */}
            <Rect x="6" y="8" width="52" height="28" rx="7" fill={busColor} stroke={strokeColor} strokeWidth="2.5" />
            {/* Roof highlight */}
            <Rect x="16" y="4.5" width="32" height="3.5" rx="1.75" fill={strokeColor} />
            {/* Windshield & passenger windows */}
            <Rect x="10.5" y="13" width="12" height="10" rx="2.5" fill={bodyAccent} />
            <Rect x="25.5" y="13" width="12" height="10" rx="2.5" fill={bodyAccent} />
            <Rect x="40.5" y="13" width="13" height="10" rx="2.5" fill={bodyAccent} />
            {/* Headlight & bumper stripe */}
            <Rect x="9" y="27" width="46" height="3" rx="1.5" fill={bodyAccent} opacity={0.65} />
            {/* Wheels */}
            <Circle cx="18" cy="37" r="5.5" fill={strokeColor} />
            <Circle cx="18" cy="37" r="2.2" fill={bodyAccent} />
            <Circle cx="46" cy="37" r="5.5" fill={strokeColor} />
            <Circle cx="46" cy="37" r="2.2" fill={bodyAccent} />
          </Svg>
        </Animated.View>

        {/* Moving dashed road */}
        <View style={{ width: size * 0.86, height: Math.max(4, size * 0.1), overflow: 'hidden', marginTop: -2 }}>
          <Animated.View style={[{ width: size * 1.4, height: '100%' }, roadAnim]}>
            <Svg viewBox="0 0 112 6" width="100%" height="100%">
              <Line
                x1="0"
                y1="3"
                x2="112"
                y2="3"
                stroke={theme.colors.textMuted}
                strokeWidth="2.5"
                strokeDasharray="8 8"
                strokeLinecap="round"
              />
            </Svg>
          </Animated.View>
        </View>
      </View>

      {label ? (
        <Text style={[theme.typography.label, styles.label, { color: theme.colors.textMuted }]}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loader: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  loaderInline: { paddingVertical: 0, gap: 0 },
  label: { textAlign: 'center' },
});
