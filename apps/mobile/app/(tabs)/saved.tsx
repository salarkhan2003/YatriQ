import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import { Screen } from '../../src/components/ui/Screen';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { useFavoritesStore } from '../../src/store/favorites';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';

/** Saved routes and stops, persisted locally on device. */
export default function SavedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const haptics = useHaptics();
  const saved = useFavoritesStore((s) => s.saved);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Saved</Text>
      </View>

      {saved.length === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          message="Bookmark the routes and stops you ride often and they will live here for quick access."
        />
      ) : (
        <View style={styles.list}>
          {saved.map((item, i) => (
            <Animated.View key={item.id} entering={FadeInUp.delay(i * 60).duration(280)}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.tap();
                  router.push(item.kind === 'route' ? `/route/${item.id}` : `/stop/${item.id}`);
                }}
                style={({ pressed }) => [
                  styles.item,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, ...theme.shadow.card },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[styles.icon, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons
                    name={item.kind === 'route' ? 'bus-outline' : 'business-outline'}
                    size={18}
                    color={theme.colors.mint}
                  />
                </View>
                <View style={styles.itemText}>
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>{item.label}</Text>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>{item.detail}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </Pressable>
            </Animated.View>
          ))}
        </View>
      )}

      <Animated.Text entering={FadeInDown.duration(400)} style={[theme.typography.label, styles.footerNote, { color: theme.colors.textMuted }]}>
        Saved items stay on this device only.
      </Animated.Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    marginBottom: 18,
    gap: 12,
    alignItems: 'flex-start',
  },
  list: { paddingHorizontal: 20, gap: 10 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, gap: 2 },
  footerNote: { textAlign: 'center', marginTop: 24 },
});
