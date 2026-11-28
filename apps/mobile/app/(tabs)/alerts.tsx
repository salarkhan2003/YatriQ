import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '../../src/components/ui/Screen';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { SkeletonRow } from '../../src/components/ui/Skeleton';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Ionicons } from '@expo/vector-icons';

export interface ServiceAlert {
  id: string;
  headline: string;
  detail: string;
  severity: 'info' | 'warning';
  /** ISO timestamp of the alert publication. */
  publishedAt: string;
}

/**
 * Service alerts. The operator's live feed does not publish an alerts feed
 * yet, so the screen reports that honestly instead of inventing alerts.
 */
export default function AlertsScreen() {
  const theme = useTheme();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Alerts</Text>
      </View>

      {loading ? (
        <View style={styles.list}>
          <SkeletonRow />
          <SkeletonRow />
        </View>
      ) : (
        <EmptyState
          title="No alerts published"
          message="The operator's live feed doesn't publish service alerts yet. The moment it does, they appear here — Yatriq never invents alerts to fill the space."
        />
      )}

      <View style={[styles.note, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Ionicons name="information-circle-outline" size={18} color={theme.colors.textMuted} />
        <Text style={[theme.typography.label, { color: theme.colors.textSecondary, flex: 1 }]}>
          Never invented: when a service has no alert feed, Yatriq says so rather than showing placeholder alerts.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, marginBottom: 18, gap: 12, alignItems: 'flex-start' },
  list: { paddingHorizontal: 20, gap: 10 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
});
