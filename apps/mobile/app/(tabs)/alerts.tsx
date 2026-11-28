import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { SpinningRefreshIcon } from '../../src/components/ui/RefreshButton';
import { SkeletonRow } from '../../src/components/ui/Skeleton';
import { useFavoritesStore } from '../../src/store/favorites';
import { useRemindersStore } from '../../src/store/reminders';
import { cancelAllReminders, cancelArrivalReminder } from '../../src/services/notifications';
import { getTransitSource, tintForRoute, type FeedStatus } from '../../src/services/transit/source';
import type { Vehicle } from '../../src/models/transit';
import { formatSpeed, headingLabel } from '../../src/lib/geo';
import { useSettingsStore } from '../../src/store/settings';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';

type AlertFilter = 'all' | 'routes' | 'telemetry';

export interface ServiceAlert {
  id: string;
  headline: string;
  detail: string;
  severity: 'info' | 'warning';
  publishedAt: string;
}

/**
 * Alerts & Live Network Monitor: transparently reports upstream feed status,
 * live-detected stale/delayed GPS telemetry, and live bus counts for your
 * saved routes — strictly from real pipeline data, never invented alerts.
 */
export default function AlertsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const saved = useFavoritesStore((s) => s.saved);
  const reminders = useRemindersStore((s) => s.reminders);
  const distanceUnit = useSettingsStore((s) => s.distanceUnit);

  const [filter, setFilter] = useState<AlertFilter>('all');
  const [feed, setFeed] = useState<FeedStatus | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [spinPulse, setSpinPulse] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (fromTap = false) => {
    setLoading(true);
    setError(false);
    if (fromTap) {
      setSpinPulse(true);
      setTimeout(() => setSpinPulse(false), 700);
    }
    try {
      const [feedResult, vehiclesResult] = await Promise.allSettled([
        source.feedStatus(),
        source.listVehicles(),
      ]);
      const feedRes = feedResult.status === 'fulfilled' ? feedResult.value : null;
      const vehiclesRes = vehiclesResult.status === 'fulfilled' ? vehiclesResult.value : null;
      if (feedRes) setFeed(feedRes);
      if (vehiclesRes) setVehicles(vehiclesRes);
      if (!feedRes && !vehiclesRes) {
        setError(true);
      }
    } finally {
      setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const list = vehicles ?? [];
    let moving = 0;
    let stationary = 0;
    let stale = 0;
    const staleList: Vehicle[] = [];
    const byRoute = new Map<string, number>();

    for (const v of list) {
      byRoute.set(v.routeId, (byRoute.get(v.routeId) ?? 0) + 1);
      if (v.state === 'stale') {
        stale += 1;
        if (v.tripMatched && staleList.length < 5) staleList.push(v);
      } else if ((v.speed ?? 0) > 1.0) {
        moving += 1;
      } else {
        stationary += 1;
      }
    }
    return { total: list.length, moving, stationary, stale, staleList, byRoute };
  }, [vehicles]);

  const savedRoutes = useMemo(() => saved.filter((s) => s.kind === 'route'), [saved]);

  const isHealthy = Boolean(feed && feed.realtime.fresh !== false && feed.realtime.errors.length === 0 && !error);
  const ageSec = feed?.realtime.ageSeconds != null ? Math.round(feed.realtime.ageSeconds) : null;

  return (
    <Screen scroll contentContainerStyle={{ paddingBottom: insets.bottom + 115 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>Network & Alerts</Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
            Live feed health, GPS telemetry & route watch
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh alerts and network status"
          onPress={() => {
            haptics.tap();
            void load(true);
          }}
          style={({ pressed }) => [
            styles.refreshBtn,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            pressed && { opacity: 0.75 },
          ]}
        >
          <SpinningRefreshIcon spinning={loading || spinPulse} size={18} color={theme.colors.mint} />
        </Pressable>
      </View>

      {/* Hero Network Health Card */}
      <Animated.View entering={FadeInDown.duration(300)} style={styles.heroWrap}>
        <LinearGradient
          colors={
            error
              ? ['#3B1F1B', '#261210']
              : isHealthy
                ? theme.dark
                  ? ['#133527', '#0A2218']
                  : ['#2AA876', '#1E7855']
                : ['#3E2F12', '#261D0B']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroTop}>
            <View style={styles.heroBadge}>
              <Ionicons
                name={error ? 'cloud-offline-outline' : isHealthy ? 'pulse' : 'warning-outline'}
                size={20}
                color="#FFFFFF"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>
                {loading && !feed
                  ? 'Checking live network…'
                  : error
                    ? 'API unreachable'
                    : isHealthy
                      ? 'Network Streaming Live'
                      : 'Feed Latency Advisory'}
              </Text>
              <Text style={styles.heroSub}>
                {error
                  ? 'Could not reach the Yatriq API. Check connection in Settings.'
                  : ageSec != null
                    ? `Last upstream GPS pulse ${ageSec}s ago`
                    : 'Connected to APSRTC live pipeline'}
              </Text>
            </View>
          </View>

          <View style={styles.metricsRow}>
            <Metric value={vehicles ? String(stats.total) : '—'} label="Total Buses" />
            <Metric value={vehicles ? String(stats.moving) : '—'} label="Moving" />
            <Metric value={vehicles ? String(stats.stale) : '—'} label="Stale GPS" />
            <Metric value={feed ? String(feed.realtime.tripUpdates) : '—'} label="Live ETAs" />
          </View>
        </LinearGradient>
      </Animated.View>

      {/* Filter Pills (horizontal scroll, compact, zero overlap) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {(
          [
            { id: 'all', label: 'All Signals' },
            { id: 'routes', label: `Saved Routes (${savedRoutes.length})` },
            { id: 'telemetry', label: `GPS Watch (${stats.stale})` },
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
                numberOfLines={1}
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

      {loading && !vehicles ? (
        <View style={styles.section}>
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </View>
      ) : (
        <Animated.View entering={FadeInUp.duration(260)} style={styles.body}>
          {/* Active Expo Bus Arrival Reminders */}
          {filter === 'all' && (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                  ARRIVAL REMINDERS ({reminders.length})
                </Text>
                {reminders.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      haptics.tap();
                      void cancelAllReminders();
                    }}
                    hitSlop={8}
                  >
                    <Text style={[theme.typography.label, { color: theme.colors.coral }]}>Clear all</Text>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
                    <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Settings</Text>
                  </Pressable>
                )}
              </View>

              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                {reminders.length === 0 ? (
                  <View style={styles.advisoryRow}>
                    <View style={[styles.advisoryIcon, { backgroundColor: theme.colors.mintSoft }]}>
                      <Ionicons name="notifications-outline" size={18} color={theme.colors.mint} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                        No bus reminders set
                      </Text>
                      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                        Tap the bell icon on any bus or stop arrival to get notified before your bus arrives.
                      </Text>
                    </View>
                  </View>
                ) : (
                  reminders.map((rem, idx) => (
                    <Pressable
                      key={rem.key}
                      onPress={() => {
                        haptics.tap();
                        router.push(rem.targetUrl as never);
                      }}
                      style={({ pressed }) => [
                        styles.advisoryRow,
                        idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <View style={[styles.advisoryIcon, { backgroundColor: theme.colors.mintSoft }]}>
                        <Ionicons name="notifications" size={17} color={theme.colors.mint} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                          {rem.title}
                        </Text>
                        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={2}>
                          {rem.body}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel reminder"
                        onPress={(e) => {
                          e.stopPropagation();
                          haptics.tap();
                          void cancelArrivalReminder(rem.key);
                        }}
                        hitSlop={10}
                      >
                        <Ionicons name="close-circle-outline" size={20} color={theme.colors.textMuted} />
                      </Pressable>
                    </Pressable>
                  ))
                )}
              </View>
            </View>
          )}

          {/* Upstream Service Alerts & Errors */}
          {filter === 'all' && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                OPERATOR SERVICE ALERTS
              </Text>
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                {feed && feed.realtime.errors.length > 0 ? (
                  feed.realtime.errors.map((err, idx) => (
                    <View
                      key={`${idx}-${err}`}
                      style={[
                        styles.advisoryRow,
                        idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                      ]}
                    >
                      <View style={[styles.advisoryIcon, { backgroundColor: 'rgba(240, 131, 112, 0.16)' }]}>
                        <Ionicons name="alert-circle" size={18} color={theme.colors.coral} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                          Upstream feed warning
                        </Text>
                        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>{err}</Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <View style={styles.advisoryRow}>
                    <View style={[styles.advisoryIcon, { backgroundColor: theme.colors.mintSoft }]}>
                      <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.mint} />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                        No operator disruptions published
                      </Text>
                      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                        Upstream provides VehiclePositions & TripUpdates only (no GTFS-RT Alerts feed yet). Yatriq never invents fake alerts.
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Saved Routes Watch */}
          {(filter === 'all' || filter === 'routes') && (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                  SAVED ROUTES LIVE WATCH
                </Text>
                <Pressable onPress={() => router.push('/search')} hitSlop={8}>
                  <Text style={[theme.typography.label, { color: theme.colors.mint }]}>+ Watch route</Text>
                </Pressable>
              </View>

              {savedRoutes.length === 0 ? (
                <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                  <Pressable
                    onPress={() => router.push('/search')}
                    style={({ pressed }) => [styles.advisoryRow, pressed && { opacity: 0.75 }]}
                  >
                    <View style={[styles.advisoryIcon, { backgroundColor: theme.colors.mintSoft }]}>
                      <Ionicons name="bookmark-outline" size={18} color={theme.colors.mint} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                        Watch your daily routes
                      </Text>
                      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                        Bookmark any route to monitor active buses & GPS delays here.
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
                  </Pressable>
                </View>
              ) : (
                <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                  {savedRoutes.map((r, idx) => {
                    const activeCount = stats.byRoute.get(r.id) ?? 0;
                    const tint = tintForRoute(r.id);
                    return (
                      <Pressable
                        key={r.id}
                        onPress={() => {
                          haptics.tap();
                          router.push(`/route/${r.id}`);
                        }}
                        style={({ pressed }) => [
                          styles.advisoryRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <View style={[styles.routePill, { backgroundColor: tint }]}>
                          <Text style={styles.routePillText} numberOfLines={1}>
                            {r.label}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                            {r.detail || `Route ${r.label}`}
                          </Text>
                          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                            {activeCount > 0
                              ? `${activeCount} bus${activeCount === 1 ? '' : 'es'} reporting live GPS`
                              : 'No buses reporting live GPS right now'}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: activeCount > 0 ? theme.colors.mintSoft : theme.colors.surfacePressed },
                          ]}
                        >
                          <Text
                            style={[
                              theme.typography.micro,
                              { color: activeCount > 0 ? theme.colors.mint : theme.colors.textMuted },
                            ]}
                          >
                            {activeCount > 0 ? 'ACTIVE' : 'QUIET'}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Stale GPS & Telemetry Watch */}
          {(filter === 'all' || filter === 'telemetry') && (
            <View style={styles.section}>
              <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
                LIVE TELEMETRY & STALE GPS WATCH
              </Text>
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <View style={styles.advisoryRow}>
                  <View style={[styles.advisoryIcon, { backgroundColor: 'rgba(240, 179, 85, 0.16)' }]}>
                    <Ionicons name="radio-outline" size={18} color={theme.colors.amber} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                      {stats.moving} moving · {stats.stationary} parked · {stats.stale} stale
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                      Buses with GPS older than 90s are flagged as stale so you never rely on outdated positions.
                    </Text>
                  </View>
                </View>

                {stats.staleList.map((v) => (
                  <Pressable
                    key={v.id}
                    onPress={() => {
                      haptics.tap();
                      router.push(`/bus/${v.id}`);
                    }}
                    style={({ pressed }) => [
                      styles.advisoryRow,
                      { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <View style={[styles.advisoryIcon, { backgroundColor: theme.colors.surfacePressed }]}>
                      <Ionicons name="bus-outline" size={16} color={theme.colors.amber} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                        {v.label} {v.headsign ? `→ ${v.headsign}` : ''}
                      </Text>
                      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                        Last heading {headingLabel(v.bearing)}
                        {v.speed !== undefined ? ` · ${formatSpeed(v.speed, distanceUnit)}` : ''}
                      </Text>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: 'rgba(240, 179, 85, 0.16)' }]}>
                      <Text style={[theme.typography.micro, { color: theme.colors.amber }]}>STALE</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </Animated.View>
      )}
    </Screen>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={styles.metricVal}>{value}</Text>
      <Text style={styles.metricLbl}>{label}</Text>
    </View>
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
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroWrap: { marginHorizontal: 20, marginBottom: 16 },
  hero: { borderRadius: 24, padding: 18, gap: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  heroSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricVal: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  metricLbl: { fontSize: 10, fontWeight: '600', color: 'rgba(255,255,255,0.74)', textTransform: 'uppercase' },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: 16,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 7,
    flexShrink: 0,        // never compress — chip scrolls horizontally
    alignItems: 'center',
  },
  body: { gap: 18 },
  section: { paddingHorizontal: 20, gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { letterSpacing: 1.2 },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  advisoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  advisoryIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  routePill: {
    borderRadius: 10,
    minWidth: 46,
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routePillText: { color: '#06120C', fontWeight: '800', fontSize: 11 },
  statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
});
