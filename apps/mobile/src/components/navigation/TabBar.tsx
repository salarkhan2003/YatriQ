import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter, type Href } from 'expo-router';

import { useTheme } from '../../theme/ThemeProvider';
import { useHaptics } from '../../hooks/use-haptics';

const LEFT_TABS = [
  { segment: '', label: 'Home', icon: 'map-outline' as const, activeIcon: 'map' as const },
  { segment: 'saved', label: 'Saved', icon: 'bookmark-outline' as const, activeIcon: 'bookmark' as const },
] as const;

const RIGHT_TABS = [
  { segment: 'alerts', label: 'Alerts', icon: 'notifications-outline' as const, activeIcon: 'notifications' as const },
  { segment: 'profile', label: 'Profile', icon: 'person-circle-outline' as const, activeIcon: 'person-circle' as const },
] as const;

/**
 * Clean, premium floating glass bottom navigation bar with a signature
 * centered Journey Planner pill (static, aligned on a single baseline).
 */
export function TabBar() {
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();

  const journeyActive = pathname === '/journey';

  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 10 }]} pointerEvents="box-none">
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.dark ? 'rgba(15, 27, 22, 0.94)' : 'rgba(255,255,255,0.97)',
            borderColor: theme.colors.border,
            ...theme.shadow.sheet,
          },
        ]}
      >
        {LEFT_TABS.map((tab) => {
          const active = pathname === `/${tab.segment}` || (tab.segment === '' && pathname === '/');
          return (
            <TabItem
              key={tab.segment || 'home'}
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

        <JourneyCenterTab
          active={journeyActive}
          theme={theme}
          onPress={() => {
            haptics.tap();
            router.navigate('/journey' as Href);
          }}
        />

        {RIGHT_TABS.map((tab) => {
          const active = pathname === `/${tab.segment}`;
          return (
            <TabItem
              key={tab.segment}
              active={active}
              label={tab.label}
              icon={active ? tab.activeIcon : tab.icon}
              theme={theme}
              onPress={() => {
                haptics.select();
                router.navigate(`/${tab.segment}` as Href);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

function JourneyCenterTab({
  active,
  theme,
  onPress,
}: {
  active: boolean;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel="Journey Planner"
      onPress={onPress}
      style={styles.centerItem}
    >
      <LinearGradient
        colors={active ? ['#6FE3B2', '#2AA876'] : ['#3FC98F', '#238F64']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.centerPill,
          {
            borderColor: active ? '#A8F0D3' : 'rgba(255,255,255,0.22)',
          },
        ]}
      >
        <Ionicons name="navigate" size={18} color="#06140E" />
      </LinearGradient>
      <Text
        style={[
          theme.typography.micro,
          {
            color: active ? theme.colors.mint : theme.colors.text,
            fontWeight: '700',
          },
        ]}
      >
        Journey
      </Text>
    </Pressable>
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

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.item}
    >
      <View style={styles.iconWrap}>
        {active ? <View style={[styles.pill, { backgroundColor: theme.colors.mintSoft }]} /> : null}
        <Ionicons name={icon} size={20} color={tint} />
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
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 60,
    gap: 3,
    paddingVertical: 2,
  },
  iconWrap: { height: 28, width: 42, justifyContent: 'center', alignItems: 'center' },
  pill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
  },
  centerItem: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 66,
    gap: 3,
    paddingVertical: 2,
  },
  centerPill: {
    width: 48,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2AA876',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
});
