import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Pre-built action element (e.g. an animated RefreshButton); wins over actionLabel. */
  action?: React.ReactNode;
}

export function SectionHeader({ title, actionLabel, onAction, action }: SectionHeaderProps) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[theme.typography.heading, { color: theme.colors.text }]}>{title}</Text>
      {action ? (
        action
      ) : actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={8}
          style={({ pressed }) => [pressed && { opacity: 0.7 }]}
        >
          <Text style={[theme.typography.label, { color: theme.colors.mint }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
});
