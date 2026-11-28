import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { BusIllustration } from '../transit/BusIllustration';

interface EmptyStateProps {
  title: string;
  message: string;
  action?: React.ReactNode;
  compact?: boolean;
}

/** Elegant empty state with the Yatriq vehicle illustration. */
export function EmptyState({ title, message, action, compact = false }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View style={[styles.wrap, compact && styles.compact]}>
      <BusIllustration width={compact ? 120 : 190} height={compact ? 74 : 118} />
      <Text style={[theme.typography.heading, styles.title, { color: theme.colors.text }]}>{title}</Text>
      <Text style={[theme.typography.body, styles.message, { color: theme.colors.textSecondary }]}>
        {message}
      </Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 48,
    paddingHorizontal: 32,
  },
  compact: { paddingVertical: 24 },
  title: { textAlign: 'center' },
  message: { textAlign: 'center', maxWidth: 280 },
});
