import React from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../theme/ThemeProvider';

interface CardProps extends ViewProps {
  onPress?: () => void;
  /** Adds a gentle lift-on-press for interactive cards. */
  interactive?: boolean;
  elevated?: boolean;
}

/** Refined surface card: subtle border, soft ambient shadow, optional press lift. */
export function Card({ onPress, interactive = false, elevated = false, style, children, ...rest }: CardProps) {
  const theme = useTheme();
  const pressed = useSharedValue(0);
  const lift = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.value * 0.012 }, { translateY: -pressed.value * 2 }],
  }));

  const content = (
    <View
      style={[
        styles.base,
        {
          backgroundColor: elevated ? theme.colors.surfaceElevated : theme.colors.surface,
          borderColor: theme.colors.border,
          ...theme.shadow.card,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );

  if (!interactive || !onPress) return content;

  return (
    <Animated.View style={lift}>
      <Pressable
        onPress={onPress}
        onPressIn={() => (pressed.value = withTiming(1, { duration: 100 }))}
        onPressOut={() => (pressed.value = withTiming(0, { duration: 160 }))}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
