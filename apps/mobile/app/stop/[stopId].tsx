import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Arrival, StopArrivals } from '../../src/models/transit';
import { getTransitSource } from '../../src/services/transit/source';
import { useFavoritesStore } from '../../src/store/favorites';
import { useRemindersStore } from '../../src/store/reminders';
import { cancelArrivalReminder, scheduleArrivalReminder } from '../../src/services/notifications';
import { useHaptics } from '../../src/hooks/use-haptics';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { ServiceTypeBadge } from '../../src/components/transit/FareCard';
import { BusLoader } from '../../src/components/ui/Lottie';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { useSafeTop } from '../../src/components/ui/Screen';
import { formatEtaCountdown } from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';

/** Stop details: arrivals board distinguishing predicted, estimated and scheduled times. */
export default function StopDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = useSafeTop(10);
  const haptics = useHaptics();
  const { stopId } = useLocalSearchParams<{ stopId: string }>();
  const source = useMemo(() => getTransitSource(), []);
  const [data, setData] = useState<StopArrivals | null>(null);
  const [error, setError] = useState(false);
  const [ageSeconds, setAgeSeconds] = useState<number | null>(null);

  const saved = useFavoritesStore((s) => s.saved.some((i) => i.id === stopId));
  const toggleSaved = useFavoritesStore((s) => s.toggleSaved);
  const reminders = useRemindersStore((s) => s.reminders);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const next = await source.stopArrivals(stopId);
        if (cancelled) return;
        setData(next);
        setError(false);
        setAgeSeconds(next.freshness?.ageSeconds ?? null);
      } catch {
        if (!cancelled) setError(true);
      }
    }
    void load();
    const timer = setInterval(load, 12000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [source, stopId]);

  const anyLiveETA = data?.arrivals.some((a) => a.source !== 'scheduled') ?? false;

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <Animated.View entering={FadeInDown.duration(280)} style={[styles.header, { paddingTop: topPad }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[theme.typography.heading, { color: theme.colors.text }]} numberOfLines={1}>
            {data?.stop.name ?? 'Stop'}
          </Text>
          <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
            {data?.stop.code ?? stopId}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Plan journey to this stop"
          onPress={() => {
            haptics.tap();
            router.push({ pathname: '/journey', params: { toStopId: stopId, toName: data?.stop.name ?? '' } });
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="navigate-outline" size={18} color={theme.colors.mint} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved' : 'Save stop'}
          onPress={() => {
            haptics.success();
            toggleSaved({
              id: stopId,
              kind: 'stop',
              label: data?.stop.name ?? stopId,
              detail: data?.stop.code ?? '',
            });
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={saved ? theme.colors.mint : theme.colors.textSecondary} />
        </Pressable>
      </Animated.View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
      >
      <View style={styles.noticeWrap}>
        <DataSourceBadge ageSeconds={ageSeconds} fresh={!error} error={error ? new Error() : null} />
      </View>

      <Animated.View
        entering={FadeInUp.delay(80).duration(300)}
        style={[styles.board, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
      >
        <Text style={[theme.typography.micro, styles.boardTitle, { color: theme.colors.textMuted }]}>UPCOMING ARRIVALS</Text>

        {data === null && !error ? (
          <BusLoader size={72} label="Loading arrivals…" />
        ) : error ? (
          <EmptyState
            compact
            title="Arrivals unavailable"
            message="Could not reach the arrivals service. Try again in a moment."
          />
        ) : (data?.arrivals.length ?? 0) === 0 ? (
          <EmptyState
            compact
            title="No arrivals scheduled"
            message="No upcoming services are scheduled at this stop in the current timetable."
          />
        ) : (
          data!.arrivals.map((a: Arrival, i: number) => {
            const etaEpoch = a.predicted ?? a.estimate ?? a.scheduled;
            const remKey = `stop-${stopId}-${a.tripId}-${a.stopSequence}`;
            const hasReminder = reminders.some((r) => r.key === remKey);
            return (
              <Pressable
                key={`${a.tripId}-${a.stopSequence}-${i}`}
                onPress={
                  a.liveVehicleId
                    ? () => {
                        haptics.tap();
                        router.push(`/bus/${a.liveVehicleId}`);
                      }
                    : undefined
                }
                style={({ pressed }) => [
                  styles.arrivalRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={styles.arrivalTopRow}>
                  <View style={[styles.routeBadge, { backgroundColor: tintFor(a.routeId) }]}>
                    <Text style={styles.routeBadgeText} numberOfLines={1}>{serviceLabel(a)}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text
                      style={[theme.typography.subheading, styles.arrivalHeadsign, { color: theme.colors.text }]}
                      numberOfLines={1}
                    >
                      {a.headsign}
                    </Text>
                    <ServiceTypeBadge serviceType={a.serviceType} compact />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={hasReminder ? 'Cancel arrival reminder' : 'Notify me before arrival'}
                    onPress={(e) => {
                      e.stopPropagation();
                      if (hasReminder) {
                        haptics.tap();
                        void cancelArrivalReminder(remKey);
                      } else if (etaEpoch) {
                        haptics.success();
                        void scheduleArrivalReminder({
                          key: remKey,
                          routeLabel: `Bus ${serviceLabel(a)}`,
                          stopName: data?.stop.name ?? stopId,
                          etaEpoch,
                          targetUrl: a.liveVehicleId ? `/bus/${a.liveVehicleId}` : `/stop/${stopId}`,
                        });
                      }
                    }}
                    hitSlop={8}
                    style={[
                      styles.reminderBtn,
                      { backgroundColor: hasReminder ? theme.colors.mintSoft : theme.colors.surfaceElevated },
                    ]}
                  >
                    <Ionicons
                      name={hasReminder ? 'notifications' : 'notifications-outline'}
                      size={16}
                      color={hasReminder ? theme.colors.mint : theme.colors.textMuted}
                    />
                  </Pressable>
                </View>

                <View style={styles.arrivalBottomRow}>
                  <Text
                    style={[theme.typography.label, styles.arrivalSched, { color: theme.colors.textMuted }]}
                    numberOfLines={1}
                  >
                    Scheduled {formatClock(a.scheduled)}
                  </Text>
                  <EtaCell a={a} theme={theme} />
                </View>
              </Pressable>
            );
          })
        )}
      </Animated.View>

      <Text style={[theme.typography.micro, styles.dwell, { color: theme.colors.textMuted }]}>
        {anyLiveETA
          ? 'Times marked “live prediction” come from the operator\u2019s live feed; “estimate” is distance-based and not an official prediction.'
          : 'Scheduled times from the APSRTC timetable; live predictions appear once the trip-updates feed reports for these services.'}
      </Text>
      </ScrollView>
    </View>
  );
}

function tintFor(routeId: string): string {
  const TINTS = ['#3FC98F', '#5BB8E8', '#C9A6F0', '#F0B355', '#F08370', '#6FE3B2', '#8FC7F2'];
  let hash = 0;
  for (let i = 0; i < routeId.length; i++) hash = (hash * 31 + routeId.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length]!;
}

function serviceLabel(a: Arrival): string {
  return a.serviceNumber ?? a.routeId.slice(0, 12);
}

function formatClock(epochSeconds: number | undefined): string {
  if (!epochSeconds) return '—';
  return new Date(epochSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function EtaCell({ a, theme }: { a: Arrival; theme: ReturnType<typeof useTheme> }) {
  const epoch = a.predicted ?? a.estimate;
  if (a.source === 'predicted' && epoch) {
    const late = (a.delaySeconds ?? 0) >= 60;
    return (
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={[theme.typography.heading, { color: theme.colors.mint }]}>ETA {formatClock(epoch)}</Text>
        <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
          {formatEtaCountdown(epoch)} · {late ? `+${Math.round((a.delaySeconds ?? 0) / 60)} min` : 'live prediction'}
        </Text>
      </View>
    );
  }
  if (a.source === 'estimate' && epoch) {
    return (
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={[theme.typography.heading, { color: theme.colors.textSecondary }]}>ETA {formatClock(epoch)}</Text>
        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
          {formatEtaCountdown(epoch)} · estimate
        </Text>
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'flex-end', gap: 3 }}>
      <Text style={[theme.typography.heading, { color: theme.colors.text }]}>{formatClock(a.scheduled)}</Text>
      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
        {formatEtaCountdown(a.scheduled)} · schedule
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
  },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeWrap: { paddingHorizontal: 18, marginTop: 14, alignItems: 'flex-start' },
  board: {
    marginHorizontal: 18,
    marginTop: 16,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 4,
  },
  boardTitle: { letterSpacing: 1.2 },
  arrivalRow: {
    gap: 8,
    paddingVertical: 13,
  },
  arrivalTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  arrivalHeadsign: {
    flex: 1,
    minWidth: 0,
  },
  arrivalBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  arrivalSched: {
    flexShrink: 1,
  },
  reminderBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  routeBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexShrink: 0,
  },
  routeBadgeText: { color: '#06120C', fontWeight: '800', fontSize: 12 },
  dwell: { textAlign: 'center', marginTop: 18, paddingHorizontal: 40, lineHeight: 16 },
});
