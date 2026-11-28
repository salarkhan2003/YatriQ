import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { Button } from '../../src/components/ui/Button';
import { useFavoritesStore } from '../../src/store/favorites';
import { useSettingsStore } from '../../src/store/settings';
import { getTransitSource, tintForRoute } from '../../src/services/transit/source';
import { inferStopCategory } from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';

type SavedFilter = 'all' | 'stop' | 'route';

/**
 * Saved — flagship bookmarks & commute hub showing saved stops/bus stands,
 * saved routes enriched with live active bus counts, and 1-tap journey launch.
 */
export default function SavedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);

  const saved = useFavoritesStore((s) => s.saved);
  const removeSaved = useFavoritesStore((s) => s.removeSaved);
  const clearSaved = useFavoritesStore((s) => s.clearSaved);
  const recents = useFavoritesStore((s) => s.recents);
  const clearRecents = useFavoritesStore((s) => s.clearRecents);
  const homeStop = useSettingsStore((s) => s.homeStop);
  const workStop = useSettingsStore((s) => s.workStop);

  const [filter, setFilter] = useState<SavedFilter>('all');
  const [liveCountByRoute, setLiveCountByRoute] = useState<Map<string, number>>(new Map());
  const [syncing, setSyncing] = useState(false);

  const syncLiveCounts = useCallback(() => {
    setSyncing(true);
    void source
      .listVehicles()
      .then((list) => {
        const counts = new Map<string, number>();
        for (const v of list) {
          counts.set(v.routeId, (counts.get(v.routeId) ?? 0) + 1);
        }
        setLiveCountByRoute(counts);
      })
      .catch(() => undefined)
      .finally(() => setSyncing(false));
  }, [source]);

  useEffect(() => {
    syncLiveCounts();
  }, [syncLiveCounts]);

  const stopCount = useMemo(() => saved.filter((i) => i.kind === 'stop').length, [saved]);
  const routeCount = useMemo(() => saved.filter((i) => i.kind === 'route').length, [saved]);

  const filtered = useMemo(() => {
    if (filter === 'all') return saved;
    return saved.filter((i) => i.kind === filter);
  }, [saved, filter]);

  return (
    <Screen scroll contentContainerStyle={{ paddingBottom: insets.bottom + 115 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Saved</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Your favourite bus stands, stops & routes
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add stop or route"
          onPress={() => {
            haptics.tap();
            router.push('/search');
          }}
          style={({ pressed }) => [
            styles.addBtn,
            { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Ionicons name="add" size={18} color={theme.colors.mint} />
          <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Add</Text>
        </Pressable>
      </View>

      {/* Hero overview card */}
      <Animated.View entering={FadeInDown.duration(300)} style={styles.heroWrap}>
        <LinearGradient
          colors={theme.dark ? ['#143528', '#0C241B'] : ['#2AA876', '#1F7A57']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroNum}>{stopCount}</Text>
              <Text style={styles.heroLbl}>Stops & Hubs</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroNum}>{routeCount}</Text>
              <Text style={styles.heroLbl}>Routes</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroNum}>{recents.length}</Text>
              <Text style={styles.heroLbl}>Recent</Text>
            </View>
          </View>
          <Pressable
            onPress={() => {
              haptics.tap();
              syncLiveCounts();
            }}
            style={styles.syncPill}
          >
            <Ionicons name="pulse-outline" size={14} color="#A8F0D3" />
            <Text style={styles.syncText}>
              {syncing ? 'Refreshing live counts…' : 'Live route counts synced · tap to refresh'}
            </Text>
          </Pressable>
        </LinearGradient>
      </Animated.View>

      {/* Home & Work commute pins */}
      {(homeStop || workStop) && (
        <View style={styles.section}>
          <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
            COMMUTE PINS
          </Text>
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            {homeStop ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push({ pathname: '/journey', params: { toStopId: homeStop.id, toName: homeStop.name } });
                }}
                style={({ pressed }) => [styles.commuteRow, pressed && { opacity: 0.75 }]}
              >
                <View style={[styles.iconBox, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons name="home" size={17} color={theme.colors.mint} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>HOME BUS STAND</Text>
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                    {homeStop.name}
                  </Text>
                </View>
                <View style={[styles.goChip, { backgroundColor: theme.colors.mintSoft }]}>
                  <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Plan →</Text>
                </View>
              </Pressable>
            ) : null}
            {homeStop && workStop ? (
              <View style={[styles.rowDivider, { backgroundColor: theme.colors.border }]} />
            ) : null}
            {workStop ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push({ pathname: '/journey', params: { toStopId: workStop.id, toName: workStop.name } });
                }}
                style={({ pressed }) => [styles.commuteRow, pressed && { opacity: 0.75 }]}
              >
                <View style={[styles.iconBox, { backgroundColor: 'rgba(240, 179, 85, 0.16)' }]}>
                  <Ionicons name="briefcase" size={17} color={theme.colors.amber} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>WORK / COLLEGE STOP</Text>
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                    {workStop.name}
                  </Text>
                </View>
                <View style={[styles.goChip, { backgroundColor: 'rgba(240, 179, 85, 0.16)' }]}>
                  <Text style={[theme.typography.micro, { color: theme.colors.amber }]}>Plan →</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {/* Filter pills + clear */}
      {saved.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0, marginBottom: 14 }}
          contentContainerStyle={styles.filterRow}
        >
          {(
            [
              { id: 'all', label: `All (${saved.length})` },
              { id: 'stop', label: `Stops (${stopCount})` },
              { id: 'route', label: `Routes (${routeCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.select();
                  setFilter(tab.id);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.colors.mint : theme.colors.surface,
                    borderColor: active ? theme.colors.mint : theme.colors.border,
                  },
                  active && theme.shadow.card,
                ]}
              >
                <Text
                  style={[
                    theme.typography.label,
                    {
                      color: active ? theme.colors.onMint : theme.colors.textSecondary,
                      fontWeight: active ? '700' : '600',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => {
              haptics.tap();
              clearSaved();
            }}
            hitSlop={8}
            style={{ paddingHorizontal: 8 }}
          >
            <Text style={[theme.typography.label, { color: theme.colors.coral }]}>Clear all</Text>
          </Pressable>
        </ScrollView>
      )}

      {/* Bookmarks list */}
      {saved.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            compact
            title="No bookmarks yet"
            message="Bookmark bus stands, stops, and routes from Search or Route details to see live bus counts and quick departures here."
          />
          <Button label="Search Bus Stands & Routes" onPress={() => router.push('/search')} />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          title={filter === 'route' ? 'No saved routes' : 'No saved stops'}
          message="Switch filter above or add new items from Search."
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((item, i) => {
            const isRoute = item.kind === 'route';
            const liveBuses = isRoute ? (liveCountByRoute.get(item.id) ?? 0) : 0;
            const cat = !isRoute ? inferStopCategory(item.label) : 'stop';
            const isHub = cat === 'bus_stand';
            const tint = isRoute ? tintForRoute(item.id) : isHub ? theme.colors.amber : theme.colors.mint;

            return (
              <Animated.View key={`${item.kind}-${item.id}`} entering={FadeInUp.delay(i * 45).duration(260)}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    haptics.tap();
                    router.push(isRoute ? `/route/${item.id}` : `/stop/${item.id}`);
                  }}
                  style={({ pressed }) => [
                    styles.item,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, ...theme.shadow.card },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View style={[styles.itemIcon, { backgroundColor: `${tint}22` }]}>
                    <Ionicons
                      name={isRoute ? 'bus' : cat === 'railway' ? 'train-outline' : isHub ? 'business' : 'location-outline'}
                      size={19}
                      color={tint}
                    />
                  </View>

                  <View style={styles.itemText}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text, flexShrink: 1 }]} numberOfLines={1}>
                        {item.label}
                      </Text>
                      {isRoute ? (
                        <View
                          style={[
                            styles.statusTag,
                            { backgroundColor: liveBuses > 0 ? theme.colors.mintSoft : theme.colors.surfacePressed },
                          ]}
                        >
                          <Text
                            style={[
                              theme.typography.micro,
                              { color: liveBuses > 0 ? theme.colors.mint : theme.colors.textMuted },
                            ]}
                          >
                            {liveBuses > 0 ? `${liveBuses} live` : 'Scheduled'}
                          </Text>
                        </View>
                      ) : isHub ? (
                        <View style={[styles.statusTag, { backgroundColor: 'rgba(240, 179, 85, 0.18)' }]}>
                          <Text style={[theme.typography.micro, { color: theme.colors.amber }]}>Bus Stand</Text>
                        </View>
                      ) : null}
                    </View>

                    {item.detail ? (
                      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                        {item.detail}
                      </Text>
                    ) : null}

                    {!isRoute && (
                      <View style={styles.quickActions}>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            haptics.tap();
                            router.push(`/stop/${item.id}`);
                          }}
                          style={[styles.miniBtn, { backgroundColor: theme.colors.surfaceElevated }]}
                        >
                          <Ionicons name="time-outline" size={12} color={theme.colors.text} />
                          <Text style={[theme.typography.micro, { color: theme.colors.text }]}>Arrivals</Text>
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            haptics.tap();
                            router.push({ pathname: '/journey', params: { toStopId: item.id, toName: item.label } });
                          }}
                          style={[styles.miniBtn, { backgroundColor: theme.colors.mintSoft }]}
                        >
                          <Ionicons name="navigate-outline" size={12} color={theme.colors.mint} />
                          <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Go Here</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.label} from saved`}
                    onPress={(e) => {
                      e.stopPropagation();
                      haptics.tap();
                      removeSaved(item.id);
                    }}
                    hitSlop={10}
                    style={styles.removeBtn}
                  >
                    <Ionicons name="bookmark" size={18} color={theme.colors.mint} />
                  </Pressable>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      )}

      {/* Recent journeys */}
      {recents.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
              RECENTLY VIEWED ROUTES
            </Text>
            <Pressable onPress={() => clearRecents()} hitSlop={8}>
              <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Clear</Text>
            </Pressable>
          </View>
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            {recents.slice(0, 4).map((j, idx) => (
              <Pressable
                key={j.id}
                onPress={() => {
                  haptics.tap();
                  router.push(`/route/${j.routeId}`);
                }}
                style={({ pressed }) => [
                  styles.commuteRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons name="time-outline" size={16} color={theme.colors.mint} />
                </View>
                <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                  Route {j.routeId}
                </Text>
                <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Text style={[theme.typography.micro, styles.footerNote, { color: theme.colors.textMuted }]}>
        Saved stops & routes are stored locally on your device.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  heroWrap: { marginHorizontal: 20, marginBottom: 18 },
  hero: { borderRadius: 24, padding: 18, gap: 14 },
  heroStats: { flexDirection: 'row', alignItems: 'center' },
  heroStat: { flex: 1, alignItems: 'center', gap: 2 },
  heroNum: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  heroLbl: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.78)' },
  heroDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.2)' },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  syncText: { fontSize: 11, fontWeight: '600', color: '#E8FFF4' },
  section: { paddingHorizontal: 20, marginTop: 18, gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { letterSpacing: 1.2 },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  commuteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 14 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  goChip: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  emptyWrap: { paddingHorizontal: 20, gap: 10 },
  list: { paddingHorizontal: 20, gap: 10 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  itemIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, gap: 4, minWidth: 0 },
  statusTag: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  quickActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  removeBtn: { padding: 6 },
  footerNote: { textAlign: 'center', marginTop: 22 },
});
