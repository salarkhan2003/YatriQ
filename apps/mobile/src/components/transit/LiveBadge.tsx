import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';

import type { VehicleState } from '../../models/transit';
import { useTheme } from '../../theme/ThemeProvider';

const LABELS: Record<VehicleState, string> = {
  live: 'Live',
  delayed: 'Delayed',
  stale: 'Last known',
};

/** Live / delayed / stale tracking indicator with a breathing live dot. */
export function LiveBadge({ state, size = 'md' }: { state: VehicleState; size?: 'sm' | 'md' }) {
  const theme = useTheme();
  const color = state === 'live' ? theme.colors.mint : state === 'delayed' ? theme.colors.amber : theme.colors.textMuted;

  const dot = useAnimatedStyle(() => ({
    opacity: state === 'live' ? withRepeat(withTiming(0.35, { duration: 700 }), -1, true) : 1,
  }));

  return (
    <View style={[styles.wrap, { backgroundColor: theme.dark ? 'rgba(10,19,15,0.72)' : 'rgba(255,255,255,0.85)' }, size === 'sm' && styles.sm]}>
      <Animated.View style={[styles.dot, { backgroundColor: color }, size === 'sm' && styles.dotSm, dot]} />
      <Text
        style={[
          theme.typography.micro,
          size === 'sm' && styles.textSm,
          { color },
        ]}
      >
        {LABELS[state]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotSm: { width: 6, height: 6, borderRadius: 3 },
  sm: { paddingHorizontal: 8, paddingVertical: 3 },
  textSm: { fontSize: 10, lineHeight: 12 },
});
