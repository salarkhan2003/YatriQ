import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import LottieView from 'lottie-react-native';

import busTicketJson from '../../../assets/Bus Ticket.json';
import busLoaderJson from '../../../assets/bus.json';
import { useTheme } from '../../theme/ThemeProvider';

type LottieSource = React.ComponentProps<typeof LottieView>['source'];

// Android hardware-accelerated rendering clips/ghosts these compositions at
// small sizes (flickering overlays); software rendering is the documented fix.

/** "Bus Ticket" lottie (assets/Bus Ticket.json) — empty-state artwork. */
const TICKET_SOURCE = busTicketJson as unknown as LottieSource;

/** Moving-bus lottie (assets/bus.json) — loading indicator. */
const LOADER_SOURCE = busLoaderJson as unknown as LottieSource;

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

/** Moving-bus loading state used instead of generic skeletons/spinners. */
export function BusLoader({ size = 96, label, inline = false, style }: BusLoaderProps) {
  const theme = useTheme();
  return (
    <View style={[styles.loader, inline && styles.loaderInline, style]}>
      <LottieView
        source={LOADER_SOURCE}
        autoPlay
        loop
        renderMode="SOFTWARE"
        style={{ width: size, height: size }}
      />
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
