import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView from 'react-native-maps';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getTransitSource } from '../../src/services/transit/source';
import type { NextStop } from '../../src/models/transit';
import type { VehicleDetail } from '../../src/services/transit/source';
import { LiveBadge } from '../../src/components/LiveBadge';
import { BusMarker, StopMarker } from '../../src/components/map/markers';
import { RouteLine } from '../../src/components/map/RouteLine';
import { MapZoomControls } from '../../src/components/map/MapZoomControls';
import { headingLabel } from '../../src/lib/geo';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { SkeletonRow } from '../../src/components/ui/Skeleton';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';
import { BottomSheet } from '../../src/components/BottomSheet';

/**
 * Bus tracking detail fed by the real pipeline: service identity, actual GPS
 * position, route progress and next stops. Predictions come from GTFS-RT trip
 * updates; ETA fallbacks are clearly labelled estimates — never presented as
 * official predictions. Positions refresh at the poll cadence and are never
 * extrapolated between fixes.
 */
export default function BusDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const haptics = useHaptics();
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const source = useMemo(() => getTransitSource(), []);

  const [detail, setDetail] = useState<VehicleDetail | null>(null);
  const [gone, setGone] = useState(false);
  const [ageSeconds, setAgeSeconds] = useState<number | null>(null);
  const updatedAtRef = useRef<number>(0);
  const loadRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await source.vehicleDetail(vehicleId);
        if (cancelled) return;
        if (result === null) {
          setGone(true);
          setDetail(null);
          return;
        }
        setGone(false);
        setDetail(result);
        updatedAtRef.current = result.vehicle.updatedAt;
      } catch {
        if (!cancelled) setGone(true);
      }
    }
    loadRef.current = load;
    void load();
    const pollTimer = setInterval(load, 12000);
    const ageTimer = setInterval(() => {
      setAgeSeconds(updatedAtRef.current > 0 ? Date.now() / 1000 - updatedAtRef.current : null);
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      clearInterval(ageTimer);
    };
  }, [source, vehicleId]);

  /** Frame the whole trip corridor when the shape is known. */
  const mapRegion = useMemo(() => {
    if (detail === null) return null;
    if (detail.shape && detail.shape.length > 1) {
      const lats = detail.shape.map((p) => p[0]);
      const lons = detail.shape.map((p) => p[1]);
      return {
        latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
        longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
        latitudeDelta: Math.max(0.04, (Math.max(...lats) - Math.min(...lats)) * 1.35),
        longitudeDelta: Math.max(0.04, (Math.max(...lons) - Math.min(...lons)) * 1.35),
      };
    }
    return {
      latitude: detail.vehicle.latitude,
      longitude: detail.vehicle.longitude,
      latitudeDelta: 0.045,
      longitudeDelta: 0.045,
    };
  }, [detail]);

  if (detail === null) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: theme.colors.background, paddingTop: insets.top + 24 }]}>
        {gone ? (
          <>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Bus not in the live feed</Text>
            <Text style={[theme.typography.body, styles.copy, { color: theme.colors.textSecondary }]}>
              This vehicle is not reporting right now. It may have gone off duty or left the reporting area.
            </Text>
          </>
        ) : (
          <>
            {Array.from({ length: 3 }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </>
        )}
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Text style={[theme.typography.subheading, { color: theme.colors.mint }]}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const routeColor = detail.route?.color ?? '#3FC98F';

  return (
    <View style={styles.fill}>
      <MapView
        ref={mapRef}
        style={styles.fill}
        initialRegion={mapRegion ?? undefined}
        showsUserLocation={false}
        showsCompass={false}
        toolbarEnabled={false}
      >
        <RouteLine shape={detail.shape ?? []} color={routeColor} />
        {detail.nextStops
          .filter((s) => s.latitude !== undefined)
          .slice(0, 6)
          .map((s) => (
            <StopMarker
              key={s.stopId}
              stop={{ id: s.stopId, name: s.name ?? '', latitude: s.latitude!, longitude: s.longitude! }}
            />
          ))}
        <BusMarker vehicle={detail.vehicle} color={routeColor} onPress={() => undefined} />
      </MapView>

      <MapZoomControls mapRef={mapRef} topOffset={120} />

      <Animated.View entering={FadeInDown.duration(320)} style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => {
            haptics.tap();
            router.back();
          }}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.dark ? 'rgba(16,28,23,0.92)' : 'rgba(255,255,255,0.95)' }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {ageSeconds !== null && (
          <View style={[styles.ageChip, { backgroundColor: theme.dark ? 'rgba(16,28,23,0.92)' : 'rgba(255,255,255,0.95)' }]}>
            <Text style={[theme.typography.micro, { color: detail.vehicle.state === 'stale' ? theme.colors.amber : theme.colors.textSecondary }]}>
              GPS {Math.max(0, Math.round(ageSeconds))}s ago{detail.vehicle.state === 'stale' ? ' · stale' : ''}
            </Text>
          </View>
        )}
      </Animated.View>

      <View style={styles.notice}>
        <DataSourceBadge ageSeconds={ageSeconds} fresh={detail.vehicle.state !== 'stale'} />
      </View>

      <BottomSheet snapPoints={[0.42, 0.8]} initialSnap={0}>
        {() => (
        <Animated.View entering={FadeInUp.delay(80).duration(300)} style={styles.panelInner}>
        <View style={styles.headerRow}>
          <View style={[styles.routeBadge, { backgroundColor: routeColor }]}>
            <Text style={styles.routeBadgeText}>{detail.route?.shortName ?? '—'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]} numberOfLines={1}>
              {detail.vehicle.label}
            </Text>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
              {detail.route?.longName ?? detail.trip?.headsign ?? 'Route details unavailable'}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
              Heading {headingLabel(detail.vehicle.bearing)}
              {detail.vehicle.speed !== undefined && detail.vehicle.speed > 1.4 ? ` · ${Math.round(detail.vehicle.speed * 3.6)} km/h` : ''}
            </Text>
          </View>
          <LiveBadge state={detail.vehicle.state} />
        </View>

        <View style={styles.progressBlock}>
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfacePressed }]}>
            {detail.progress !== null && (
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.max(3, Math.min(100, detail.progress * 100))}%`,
                    backgroundColor: routeColor,
                  },
                ]}
              />
            )}
          </View>
          <View style={styles.progressLabels}>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
              {detail.trip?.headsign ?? detail.vehicle.routeId}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
              {detail.progress !== null ? `${Math.round(detail.progress * 100)}% of route` : 'route position unknown'}
            </Text>
          </View>
        </View>

        <View style={[styles.metaRow, { borderTopColor: theme.colors.border }]}>
          <Meta label="Service" value={detail.trip?.serviceNumber ?? '—'} theme={theme} />
          <Meta label="Towards" value={detail.trip?.headsign ?? '—'} theme={theme} />
          <Meta
            label="Speed"
            value={detail.vehicle.speed !== undefined ? `${Math.round(detail.vehicle.speed * 3.6)} km/h` : '—'}
            theme={theme}
          />
        </View>

        <Text style={[theme.typography.micro, styles.nextTitle, { color: theme.colors.textMuted }]}>NEXT STOPS</Text>
        <View style={styles.nextStops}>
          {detail.nextStops.length === 0 ? (
            <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
              No upcoming stop schedules available for this service right now.
            </Text>
          ) : (
            detail.nextStops.map((s, i) => (
              <Pressable
                key={`${s.stopId}-${s.stopSequence}`}
                onPress={() => {
                  haptics.tap();
                  router.push(`/stop/${s.stopId}`);
                }}
                style={[styles.nextRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}
              >
                <Ionicons name="ellipse" size={8} color={theme.colors.mint} />
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.body, { color: theme.colors.text }]} numberOfLines={1}>
                    {s.name ?? s.stopId}
                  </Text>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                    {formatClock(s.scheduledTime)} · schedule
                  </Text>
                </View>
                <EtaText next={s} theme={theme} />
              </Pressable>
            ))
          )}
        </View>
      </Animated.View>
        )}
      </BottomSheet>
    </View>
  );
}

function formatClock(epochSeconds: number | undefined): string {
  if (!epochSeconds) return '—';
  return new Date(epochSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function EtaText({
  next,
  theme,
}: {
  next: Pick<NextStop, 'predictedTime' | 'estimateTime' | 'source' | 'delaySeconds'>;
  theme: ReturnType<typeof useTheme>;
}) {
  const epoch = next.predictedTime ?? next.estimateTime ?? null;
  if (epoch === null) {
    return <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>—</Text>;
  }
  const isPrediction = next.source === 'predicted';
  const delayLabel =
    isPrediction && next.delaySeconds !== null && next.delaySeconds !== undefined
      ? next.delaySeconds >= 60
        ? `+${Math.round(next.delaySeconds / 60)} min`
        : next.delaySeconds > -60
          ? 'on time'
          : `${Math.ceil(next.delaySeconds / 60)} min early`
      : undefined;
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text
        style={[
          theme.typography.subheading,
          { color: isPrediction ? theme.colors.mint : theme.colors.textSecondary },
        ]}
      >
        {formatClock(epoch)}
      </Text>
      <Text style={[theme.typography.micro, { color: isPrediction ? theme.colors.mint : theme.colors.textMuted }]}>
        {delayLabel ?? (isPrediction ? 'live prediction' : 'estimate')}
      </Text>
    </View>
  );
}

function Meta({ label, value, theme }: { label: string; value: string; theme: ReturnType<typeof useTheme> }) {
  return (
    <View style={styles.meta}>
      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>{label.toUpperCase()}</Text>
      <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  copy: { textAlign: 'center' },
  topBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ageChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: { position: 'absolute', top: 122, alignSelf: 'center' },
  panelInner: { gap: 12, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  routeBadge: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeBadgeText: { color: '#06120C', fontWeight: '800', fontSize: 12 },
  progressBlock: { gap: 6 },
  progressTrack: { height: 10, borderRadius: 6, overflow: 'hidden', justifyContent: 'center' },
  progressFill: { height: '100%', borderRadius: 6, position: 'absolute', left: 0 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 10,
  },
  meta: { flex: 1, gap: 3 },
  nextTitle: { letterSpacing: 1.1, marginTop: 2 },
  nextStops: { paddingBottom: 4 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
});
