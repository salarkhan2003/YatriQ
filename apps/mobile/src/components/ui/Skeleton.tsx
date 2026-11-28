import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '../../theme/ThemeProvider';

/** Animated loading skeleton with a soft opacity pulse. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [progress]);

  const pulse = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.4, 0.85]),
  }));

  return <Animated.View style={[styles.base, { backgroundColor: theme.colors.surfacePressed }, pulse, style]} />;
}

/** Pre-composed row skeleton for lists. */
export function SkeletonRow() {
  const theme = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <Skeleton style={{ width: 46, height: 46, borderRadius: 14 }} />
      <View style={styles.lines}>
        <Skeleton style={{ width: '58%', height: 14 }} />
        <Skeleton style={{ width: '40%', height: 12 }} />
      </View>
      <Skeleton style={{ width: 44, height: 18, borderRadius: 9 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lines: { flex: 1, gap: 8 },
});
