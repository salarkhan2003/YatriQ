import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter, type Href } from 'expo-router';

import { useTheme } from '../theme/ThemeProvider';
import { useHaptics } from '../hooks/use-haptics';

const TABS = [
  { name: '(tabs)', segment: '', label: 'Home', icon: 'map' as const, activeIcon: 'map' as const },
  { name: '(tabs)/saved', segment: 'saved', label: 'Saved', icon: 'bookmark-outline' as const, activeIcon: 'bookmark' as const },
  { name: '(tabs)/alerts', segment: 'alerts', label: 'Alerts', icon: 'notifications-outline' as const, activeIcon: 'notifications' as const },
  { name: '(tabs)/profile', segment: 'profile', label: 'Profile', icon: 'person-circle-outline' as const, activeIcon: 'person-circle' as const },
] as const;

/**
 * Premium bottom navigation: floating glass bar, animated active pill,
 * haptic feedback on selection.
 */
export function TabBar() {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();

  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      style={[styles.wrap, { bottom: insets.bottom + 10 }]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.dark ? 'rgba(16, 28, 23, 0.88)' : 'rgba(255,255,255,0.94)',
            borderColor: theme.colors.border,
            ...theme.shadow.sheet,
          },
        ]}
      >
        {TABS.map((tab) => {
          const active = pathname === `/${tab.segment}` || (tab.segment === '' && pathname === '/');
          return (
            <TabItem
              key={tab.segment}
              active={active}
              label={tab.label}
              icon={active ? tab.activeIcon : tab.icon}
              theme={theme}
              onPress={() => {
                haptics.select();
                router.navigate((tab.segment === '' ? '/' : `/${tab.segment}`) as Href);
              }}
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

function TabItem({
  active,
  label,
  icon,
  theme,
  onPress,
}: {
  active: boolean;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}) {
  const tint = active ? theme.colors.mint : theme.colors.textMuted;
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const glow = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: 180 }),
    transform: [{ scale: withSpring(active ? 1 : 0.6) }],
  }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={() => {
        scale.value = withSpring(1.12, { damping: 14 }) ;
        scale.value = withSpring(1, { damping: 14, velocity: 2 });
        onPress();
      }}
      style={styles.item}
    >
      <View style={styles.iconWrap}>
        {active ? <Animated.View style={[styles.pill, { backgroundColor: theme.colors.mintSoft }, glow]} /> : null}
        <Animated.View style={[styles.icon, scaleStyle]}>
          <Ionicons name={icon} size={21} color={tint} />
        </Animated.View>
      </View>
      <Text style={[theme.typography.micro, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  bar: {
    flexDirection: 'row',
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
    overflow: 'hidden',
  },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 78,
    gap: 2,
  },
  iconWrap: { height: 26, justifyContent: 'center' },
  pill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 13,
  },
  icon: { alignItems: 'center', justifyContent: 'center' },
});
