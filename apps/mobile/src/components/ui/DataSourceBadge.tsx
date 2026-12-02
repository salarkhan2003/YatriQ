import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeProvider';

/**
 * Live-status chip: pulse dot + honest connection state. Never names the
 * upstream provider — provenance lives in Settings → About.
 */
export function DataSourceBadge({
  ageSeconds,
  fresh = true,
  error = null,
}: {
  /** Seconds since the freshest vehicle report; null when unknown. */
  ageSeconds?: number | null;
  fresh?: boolean;
  error?: Error | null;
}) {
  const theme = useTheme();
  const degraded = Boolean(error) || !fresh || (ageSeconds != null && ageSeconds > 300);
  const dotColor = degraded ? theme.colors.amber : theme.colors.mint;
  const label = error
    ? 'Reconnecting…'
    : degraded
      ? 'Live · delayed'
      : ageSeconds != null
        ? `Live · ${Math.round(ageSeconds)}s ago`
        : 'Live';
  return (
    <View style={[styles.wrap, { backgroundColor: badgeBg(theme.dark), borderColor: theme.colors.border }]}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <Text style={[theme.typography.micro, { color: degraded ? theme.colors.amber : theme.colors.mint }]}>
        {label}
      </Text>
      {!degraded && <Ionicons name="radio-outline" size={12} color={theme.colors.mint} />}
    </View>
  );
}

const badgeBg = (dark: boolean) => (dark ? 'rgba(22, 36, 29, 0.92)' : 'rgba(255,255,255,0.95)');

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
