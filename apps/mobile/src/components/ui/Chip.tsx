import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewProps } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { useHaptics } from '../../hooks/use-haptics';

interface ChipProps extends ViewProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tint?: string;
}

/** Compact selection chip used in search filters and route filters. */
export function Chip({ label, selected = false, onPress, tint, ...rest }: ChipProps) {
  const theme = useTheme();
  const haptics = useHaptics();

  const bg = selected ? (tint ?? theme.colors.mint) : theme.colors.surfaceElevated;
  const fg = selected
    ? theme.dark
      ? '#06120C'
      : '#FFFFFF'
    : theme.colors.textSecondary;

  if (!onPress) {
    return (
      <View style={[styles.base, { backgroundColor: bg }, rest.style]}>
        <Text style={[theme.typography.label, { color: fg }]}>{label}</Text>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptics.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg },
        pressed && { opacity: 0.85 },
        rest.style,
      ]}
    >
      <Text style={[theme.typography.label, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
});
