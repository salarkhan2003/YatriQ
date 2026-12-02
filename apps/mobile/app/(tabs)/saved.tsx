import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { Button } from '../../src/components/ui/Button';
import { ServiceTypeBadge } from '../../src/components/transit/FareCard';
import { useFavoritesStore } from '../../src/store/favorites';
import { useSettingsStore } from '../../src/store/settings';
import type { TransitRoute } from '../../src/models/transit';
import { getTransitSource, tintForRoute } from '../../src/services/transit/source';
import { inferStopCategory } from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';

type SavedFilter = 'all' | 'stop' | 'route';

/**
 * Saved — compact, modern bookmarks & commute hub with live route counts
 * and zero wasted vertical space.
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
  const [routeMap, setRouteMap] = useState<Map<string, TransitRoute>>(new Map());
  const [syncing, setSyncing] = useState(false);

  const syncLiveCounts = useCallback(() => {
    setSyncing(true);
    void Promise.allSettled([source.listVehicles(), source.listRoutes()])
      .then(([vehRes, routeRes]) => {
        if (vehRes.status === 'fulfilled') {
          const counts = new Map<string, number>();
          for (const v of vehRes.value) {
            counts.set(v.routeId, (counts.get(v.routeId) ?? 0) + 1);
          }
          setLiveCountByRoute(counts);
        }
        if (routeRes.status === 'fulfilled') {
          const map = new Map<string, TransitRoute>();
          for (const r of routeRes.value) map.set(r.id, r);
          setRouteMap(map);
        }
      })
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
    <Screen scroll contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Saved</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Quick access to your stops & routes
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh live counts"
          onPress={() => {
            haptics.tap();
            syncLiveCounts();
          }}
          style={({ pressed }) => [
            styles.iconCircle,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons
            name={syncing ? 'sync' : 'refresh'}
            size={17}
            color={theme.colors.mint}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add stop or route"
          onPress={() => {
            haptics.tap();
            router.push('/search');
          }}
          style={({ pressed }) => [
            styles.addBtn,
            { backgroundColor: theme.colors.mint },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="add" size={17} color={theme.colors.onMint} />
          <Text style={[theme.typography.label, { color: theme.colors.onMint, fontWeight: '700' }]}>
            Add
          </Text>
        </Pressable>
      </View>

      {/* Compact Stats Strip */}
      <Animated.View
        entering={FadeInDown.duration(240)}
        style={[
          styles.statsStrip,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <View style={styles.statCell}>
          <Text style={[theme.typography.heading, { color: theme.colors.mint }]}>{stopCount}</Text>
          <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Stops</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: theme.colors.border }]} />
        <View style={styles.statCell}>
          <Text style={[theme.typography.heading, { color: theme.colors.sky }]}>{routeCount}</Text>
          <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Routes</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: theme.colors.border }]} />
        <View style={styles.statCell}>
          <Text style={[theme.typography.heading, { color: theme.colors.text }]}>{recents.length}</Text>
          <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Recent</Text>
        </View>
      </Animated.View>

      {/* Daily Commute Shortcuts */}
      {(homeStop || workStop) && (
        <View style={styles.section}>
          <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
            DAILY COMMUTE
          </Text>
          <View style={styles.commuteRowPair}>
            {homeStop ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push({ pathname: '/journey', params: { toStopId: homeStop.id, toName: homeStop.name } });
                }}
                style={({ pressed }) => [
                  styles.commuteTile,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[styles.commuteIcon, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons name="home" size={16} color={theme.colors.mint} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>HOME</Text>
                  <Text style={[theme.typography.label, { color: theme.colors.text, fontWeight: '700' }]} numberOfLines={1}>
                    {homeStop.name}
                  </Text>
                </View>
              </Pressable>
            ) : null}
            {workStop ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push({ pathname: '/journey', params: { toStopId: workStop.id, toName: workStop.name } });
                }}
                style={({ pressed }) => [
                  styles.commuteTile,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[styles.commuteIcon, { backgroundColor: 'rgba(240, 179, 85, 0.16)' }]}>
                  <Ionicons name="briefcase" size={16} color={theme.colors.amber} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>WORK</Text>
                  <Text style={[theme.typography.label, { color: theme.colors.text, fontWeight: '700' }]} numberOfLines={1}>
                    {workStop.name}
                  </Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {/* Filter Bar */}
      {saved.length > 0 && (
        <View style={styles.filterHeader}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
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
          </ScrollView>
          <Pressable
            onPress={() => {
              haptics.tap();
              clearSaved();
            }}
            hitSlop={8}
            style={styles.clearBtn}
          >
            <Text style={[theme.typography.label, { color: theme.colors.coral, fontWeight: '600' }]}>
              Clear
            </Text>
          </Pressable>
        </View>
      )}

      {/* Compact Bookmarks List */}
      {saved.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            compact
            title="No saved stops or routes yet"
            message="Tap the bookmark icon on any stop or route to pin it here."
          />
          <Button label="Browse Bus Stands & Routes" onPress={() => router.push('/search')} />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          title={filter === 'route' ? 'No saved routes' : 'No saved stops'}
          message="Switch filter above or add new items from Search."
        />
      ) : (
        <View style={[styles.listCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          {filtered.map((item, i) => {
            const isRoute = item.kind === 'route';
            const routeMeta = isRoute ? routeMap.get(item.id) : undefined;
            const liveBuses = isRoute ? (liveCountByRoute.get(item.id) ?? 0) : 0;
            const cat = !isRoute ? inferStopCategory(item.label) : 'stop';
            const isHub = cat === 'bus_stand';
            const tint = isRoute
              ? (routeMeta?.color ?? tintForRoute(item.id))
              : isHub
                ? theme.colors.amber
                : theme.colors.mint;

            return (
              <Animated.View key={`${item.kind}-${item.id}`} entering={FadeInUp.delay(i * 30).duration(220)}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    haptics.tap();
                    router.push(isRoute ? `/route/${item.id}` : `/stop/${item.id}`);
                  }}
                  style={({ pressed }) => [
                    styles.itemRow,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <View style={[styles.itemIcon, { backgroundColor: `${tint}20` }]}>
                    <Ionicons
                      name={
                        isRoute
                          ? 'bus'
                          : cat === 'railway'
                            ? 'train-outline'
                            : cat === 'airport'
                              ? 'airplane-outline'
                              : isHub
                                ? 'business'
                                : 'location-outline'
                      }
                      size={18}
                      color={tint}
                    />
                  </View>

                  <View style={styles.itemContent}>
                    <Text
                      style={[theme.typography.subheading, { color: theme.colors.text }]}
                      numberOfLines={1}
                    >
                      {isRoute ? (routeMeta?.longName || item.detail || item.label) : item.label}
                    </Text>

                    <View style={styles.metaRow}>
                      {isRoute ? (
                        <>
                          <ServiceTypeBadge serviceType={routeMeta?.serviceType} compact />
                          <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
                            {item.label}
                          </Text>
                          {liveBuses > 0 ? (
                            <View style={[styles.livePill, { backgroundColor: theme.colors.mintSoft }]}>
                              <View style={styles.liveDot} />
                              <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]}>
                                {liveBuses} live
                              </Text>
                            </View>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <View
                            style={[
                              styles.kindBadge,
                              { backgroundColor: isHub ? 'rgba(240, 179, 85, 0.16)' : theme.colors.mintSoft },
                            ]}
                          >
                            <Text
                              style={[
                                theme.typography.micro,
                                { color: isHub ? theme.colors.amber : theme.colors.mint, fontWeight: '700' },
                              ]}
                            >
                              {cat === 'railway'
                                ? 'Railway'
                                : cat === 'airport'
                                  ? 'Airport'
                                  : isHub
                                    ? 'Bus Stand'
                                    : 'Bus Stop'}
                            </Text>
                          </View>
                          {item.detail ? (
                            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
                              {item.detail}
                            </Text>
                          ) : null}
                        </>
                      )}
                    </View>
                  </View>

                  {/* Compact right action + unsave */}
                  <View style={styles.rightActions}>
                    {!isRoute ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          haptics.tap();
                          router.push({ pathname: '/journey', params: { toStopId: item.id, toName: item.label } });
                        }}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.planPill,
                          { backgroundColor: theme.colors.mintSoft },
                          pressed && { opacity: 0.7 },
                        ]}
                      >
                        <Ionicons name="navigate" size={12} color={theme.colors.mint} />
                        <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]}>
                          Plan
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.label} from saved`}
                      onPress={(e) => {
                        e.stopPropagation();
                        haptics.tap();
                        removeSaved(item.id);
                      }}
                      hitSlop={10}
                      style={({ pressed }) => [styles.bookmarkBtn, pressed && { opacity: 0.6 }]}
                    >
                      <Ionicons name="bookmark" size={18} color={theme.colors.mint} />
                    </Pressable>
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      )}

      {/* Recent routes */}
      {recents.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
              RECENTLY VIEWED
            </Text>
            <Pressable onPress={() => clearRecents()} hitSlop={8}>
              <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Clear</Text>
            </Pressable>
          </View>
          <View style={[styles.listCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            {recents.slice(0, 4).map((j, idx) => {
              const r = routeMap.get(j.routeId);
              return (
                <Pressable
                  key={j.id}
                  onPress={() => {
                    haptics.tap();
                    router.push(`/route/${j.routeId}`);
                  }}
                  style={({ pressed }) => [
                    styles.itemRow,
                    idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <View style={[styles.itemIcon, { backgroundColor: theme.colors.mintSoft }]}>
                    <Ionicons name="time-outline" size={17} color={theme.colors.mint} />
                  </View>
                  <View style={styles.itemContent}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                      {r?.longName || `Route ${j.routeId}`}
                    </Text>
                    <ServiceTypeBadge serviceType={r?.serviceType} compact />
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statsStrip: {
    marginHorizontal: 18,
    marginBottom: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  statCell: { flex: 1, alignItems: 'center', gap: 1 },
  statDivider: { width: StyleSheet.hairlineWidth, height: 24 },
  section: { paddingHorizontal: 18, marginTop: 14, gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { letterSpacing: 1.1 },
  commuteRowPair: { flexDirection: 'row', gap: 8 },
  commuteTile: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  commuteIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 14,
    marginTop: 6,
    marginBottom: 10,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 18,
    paddingRight: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  clearBtn: { paddingHorizontal: 8, paddingVertical: 5 },
  emptyWrap: { paddingHorizontal: 18, gap: 10 },
  listCard: {
    marginHorizontal: 18,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  itemIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemContent: { flex: 1, minWidth: 0, gap: 3 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  kindBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#3FC98F' },
  rightActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  bookmarkBtn: { padding: 4 },
});
