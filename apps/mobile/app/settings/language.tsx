import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useSettingsStore, LANGUAGES } from '../../src/store/settings';
import { useHaptics } from '../../src/hooks/use-haptics';

/** Language preference. UI copy remains English until translations land. */
export default function LanguageScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Language</Text>
      </View>

      <Animated.View entering={FadeInUp.duration(300)} style={styles.list}>
        {LANGUAGES.map((l) => {
          const active = language === l.code;
          return (
            <Pressable
              key={l.code}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => {
                haptics.select();
                setLanguage(l.code);
              }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.colors.surface, borderColor: active ? theme.colors.mint : theme.colors.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]}>{l.name}</Text>
              <View style={[styles.check, active && { backgroundColor: theme.colors.mint }]}>
                {active ? <Ionicons name="checkmark" size={14} color={theme.dark ? '#06120C' : '#FFFFFF'} /> : null}
              </View>
            </Pressable>
          );
        })}
      </Animated.View>

      <Text style={[theme.typography.label, styles.note, { color: theme.colors.textMuted }]}>
        Interface copy is English in this release; selected language prepares localised strings for the next iteration.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 22 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 20, gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { textAlign: 'center', marginTop: 22, paddingHorizontal: 40, lineHeight: 19 },
});
