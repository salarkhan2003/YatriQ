import React from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../theme/ThemeProvider';
import { useHaptics } from '../../hooks/use-haptics';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: 'md' | 'lg';
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  disabled = false,
  icon,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const pressed = useSharedValue(0);
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.value * 0.03 }] }));

  const bg =
    variant === 'primary' ? theme.colors.mint
    : variant === 'danger' ? theme.colors.coral
    : variant === 'secondary' ? theme.colors.surfaceElevated
    : 'transparent';
  const fg =
    variant === 'primary' || variant === 'danger'
      ? theme.dark ? '#06120C' : '#FFFFFF'
      : variant === 'secondary' ? theme.colors.text
      : theme.colors.mint;

  return (
    <Animated.View style={[scale, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        onPressIn={() => (pressed.value = withTiming(1, { duration: 90 }))}
        onPressOut={() => (pressed.value = withTiming(0, { duration: 140 }))}
        style={({ pressed }) => [
          styles.base,
          size === 'lg' ? styles.lg : styles.md,
          {
            backgroundColor: disabled ? theme.colors.surfacePressed : bg,
            opacity: disabled ? 0.55 : pressed ? 0.92 : 1,
          },
          variant === 'secondary' && secondaryBorder(theme),
        ]}
      >
        {icon}
        <Text
          style={[
            theme.typography.subheading,
            styles.label,
            { color: fg },
            size === 'lg' ? styles.labelLg : undefined,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  lg: { height: 54, paddingHorizontal: 24 },
  md: { height: 42, paddingHorizontal: 16 },
  label: { letterSpacing: 0.1 },
  labelLg: { fontSize: 16, lineHeight: 21 },
});

const secondaryBorder = (theme: ReturnType<typeof useTheme>) => ({
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: theme.colors.border,
});
