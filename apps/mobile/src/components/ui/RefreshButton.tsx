import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '../../theme/ThemeProvider';

/**
 * Reusable spinning refresh glyph using Reanimated for instant tactile feedback.
 */
export function SpinningRefreshIcon({
  spinning,
  size = 16,
  color,
}: {
  spinning: boolean;
  size?: number;
  color: string;
}) {
  const spin = useSharedValue(0);

  useEffect(() => {
    if (spinning) {
      spin.value = 0;
      spin.value = withRepeat(
        withTiming(360, { duration: 750, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(spin);
      spin.value = 0;
    }
    return () => cancelAnimation(spin);
  }, [spinning, spin]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View style={iconStyle}>
      <Ionicons name="refresh" size={size} color={color} />
    </Animated.View>
  );
}

/**
 * Text action with a spinning glyph while a refresh is in flight.
 */
export function RefreshButton({ refreshing, onPress }: { refreshing: boolean; onPress: () => void }) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={refreshing ? 'Refreshing' : 'Refresh'}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <SpinningRefreshIcon spinning={refreshing} size={13} color={theme.colors.mint} />
      <Text style={[theme.typography.label, { color: theme.colors.mint }]}>
        {refreshing ? 'Updating' : 'Refresh'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
