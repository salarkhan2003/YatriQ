import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../theme/ThemeProvider';

/**
 * Text action with a spinning glyph while a refresh is in flight.
 */
export function RefreshButton({ refreshing, onPress }: { refreshing: boolean; onPress: () => void }) {
  const theme = useTheme();
  const spin = useSharedValue(0);

  useEffect(() => {
    if (refreshing) {
      spin.value = withRepeat(withTiming(360, { duration: 900 }), -1, false);
    } else {
      cancelAnimation(spin);
      spin.value = 0;
    }
    return () => cancelAnimation(spin);
  }, [refreshing, spin]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={refreshing ? 'Refreshing' : 'Refresh'}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <Animated.View style={iconStyle}>
        <Ionicons name="refresh" size={13} color={theme.colors.mint} />
      </Animated.View>
      <Text style={[theme.typography.label, { color: theme.colors.mint }]}>{refreshing ? 'Updating' : 'Refresh'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
