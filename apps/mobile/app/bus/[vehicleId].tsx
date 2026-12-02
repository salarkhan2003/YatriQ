import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import { Camera, MapLibreMap } from '../../src/components/map/maplibreBridge';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { getTransitSource } from '../../src/services/transit/source';
import { FareSummaryCard, ServiceTypeBadge } from '../../src/components/transit/FareCard';
import type { NextStop } from '../../src/models/transit';
import type { VehicleDetail } from '../../src/services/transit/source';
import { LiveBadge } from '../../src/components/transit/LiveBadge';
import { BusPinsLayer, MapMarkerImages, StopPinsLayer } from '../../src/components/map/markers';
import { boundsFromPoints, mapStyleFor } from '../../src/components/map/mapStyle';
import { RouteLine } from '../../src/components/map/RouteLine';
import { MapZoomControls } from '../../src/components/map/MapZoomControls';
import { formatEtaCountdown, formatSpeed, headingLabel } from '../../src/lib/geo';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { BusLoader } from '../../src/components/ui/Lottie';
import { useSafeTop } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useHaptics } from '../../src/hooks/use-haptics';
import { useSettingsStore } from '../../src/store/settings';
import { useRemindersStore } from '../../src/store/reminders';
import { cancelArrivalReminder, scheduleArrivalReminder } from '../../src/services/notifications';
import { BottomSheet } from '../../src/components/ui/BottomSheet';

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
  const topPad = useSafeTop(10);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const haptics = useHaptics();
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const source = useMemo(() => getTransitSource(), []);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const distanceUnit = useSettingsStore((s) => s.distanceUnit);
  const mapType = useSettingsStore((s) => s.mapType);
  const reminders = useRemindersStore((s) => s.reminders);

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
    const pollTimer = setInterval(load, pollIntervalSec * 1000);
    const ageTimer = setInterval(() => {
      setAgeSeconds(updatedAtRef.current > 0 ? Date.now() / 1000 - updatedAtRef.current : null);
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      clearInterval(ageTimer);
    };
  }, [source, vehicleId, pollIntervalSec]);

  /** Frame the whole trip corridor when the shape is known. */
  const initialViewState = useMemo(() => {
    if (detail === null) return null;
    if (detail.shape && detail.shape.length > 1) {
      return {
        bounds: boundsFromPoints(detail.shape),
        padding: { top: 96, right: 32, bottom: 260, left: 32 },
      };
    }
    return {
      center: [detail.vehicle.longitude, detail.vehicle.latitude] as [number, number],
      zoom: 13.8,
    };
  }, [detail]);

  if (detail === null) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: theme.colors.background, paddingTop: topPad + 16 }]}>
        {gone ? (
          <>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Bus not in the live feed</Text>
            <Text style={[theme.typography.body, styles.copy, { color: theme.colors.textSecondary }]}>
              This vehicle is not reporting right now. It may have gone off duty or left the reporting area.
            </Text>
          </>
        ) : (
          <BusLoader size={100} label="Tracking this bus…" />
        )}
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Text style={[theme.typography.subheading, { color: theme.colors.mint }]}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const routeColor = detail.route?.color ?? '#209E6B';
  const allStops = detail.stops && detail.stops.length > 0 ? detail.stops : detail.nextStops;
  const originStop = detail.originStop ?? allStops[0] ?? null;
  const destinationStop =
    detail.destinationStop ?? (allStops.length > 0 ? allStops[allStops.length - 1] : null);
  const directionStr = headingLabel(detail.vehicle.bearing);
  const firstAheadIdx = allStops.findIndex((s) => !s.passed);

  // Build map pins: always include origin, destination, and up to 10 evenly sampled middle stops.
  const mapStops = (() => {
    const withCoords = allStops.filter(
      (s) => s.latitude !== undefined && s.longitude !== undefined,
    );
    if (withCoords.length <= 12) return withCoords;
    const first = withCoords[0];
    const last = withCoords[withCoords.length - 1];
    const picked: NextStop[] = first ? [first] : [];
    const inner = withCoords.slice(1, -1);
    const step = Math.max(1, Math.ceil(inner.length / 10));
    for (let i = 0; i < inner.length; i += step) {
      const stop = inner[i];
      if (stop) picked.push(stop);
    }
    if (last) picked.push(last);
    return picked;
  })();

  const stopPinItems = mapStops.map((s, idx) => {
    const role: 'origin' | 'middle' | 'destination' =
      s.isOrigin || (idx === 0 && mapStops.length > 1)
        ? 'origin'
        : s.isDestination || (idx === mapStops.length - 1 && mapStops.length > 1)
          ? 'destination'
          : 'middle';
    return {
      stop: {
        id: s.stopId,
        name: s.name ?? '',
        latitude: s.latitude!,
        longitude: s.longitude!,
      },
      role,
      passed: Boolean(s.passed),
    };
  });

  return (
    <View style={styles.fill}>
      <MapLibreMap
        ref={mapRef}
        style={styles.fill}
        mapStyle={mapStyleFor(mapType, theme.dark)}
        compass={false}
        logo={false}
        attributionPosition={{ bottom: 8, left: 8 }}
      >
        {initialViewState ? <Camera ref={cameraRef} initialViewState={initialViewState} /> : null}
        <MapMarkerImages />
        <RouteLine shape={detail.shape ?? []} color={routeColor} />
        <StopPinsLayer
          idPrefix="bus-stops"
          stops={stopPinItems}
          onPress={(stopId) => {
            haptics.tap();
            router.push(`/stop/${stopId}`);
          }}
        />
        <BusPinsLayer
          idPrefix="bus-vehicle"
          items={[{ vehicle: detail.vehicle, color: routeColor, selected: true }]}
        />
      </MapLibreMap>

      <MapZoomControls mapRef={mapRef} cameraRef={cameraRef} topOffset={120} />

      <Animated.View entering={FadeInDown.duration(320)} style={[styles.topBar, { paddingTop: topPad }]}>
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

      <BottomSheet snapPoints={[0.45, 0.86]} initialSnap={0}>
        {() => (
        <View style={styles.panelInner}>
        <View style={styles.headerRow}>
          <View style={[styles.routeBadge, { backgroundColor: routeColor }]}>
            <Text style={styles.routeBadgeText}>{detail.route?.shortName ?? '—'}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[theme.typography.heading, { color: theme.colors.text }]} numberOfLines={1}>
                {detail.vehicle.label}
              </Text>
              <ServiceTypeBadge
                serviceType={detail.vehicle.serviceType ?? detail.route?.serviceType ?? detail.fare?.serviceType}
                compact
              />
            </View>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
              {detail.route?.longName ?? detail.trip?.headsign ?? 'Route details unavailable'}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.mint }]} numberOfLines={1}>
              Moving {directionStr}
              {destinationStop?.name || detail.trip?.headsign
                ? ` toward ${destinationStop?.name ?? detail.trip?.headsign}`
                : ''}
              {detail.vehicle.speed !== undefined && detail.vehicle.speed > 1.4
                ? ` · ${formatSpeed(detail.vehicle.speed, distanceUnit)}`
                : ''}
            </Text>
          </View>
          <LiveBadge state={detail.vehicle.state} />
        </View>

        {detail.fare ? (
          <View style={{ marginBottom: 10 }}>
            <FareSummaryCard fare={detail.fare} title="Full Route Fare" compact />
          </View>
        ) : null}

        {/* Current live location + corridor direction banner */}
        <View
          style={[
            styles.locationBanner,
            { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.border },
          ]}
        >
          <View style={[styles.locIcon, { backgroundColor: routeColor }]}>
            <Ionicons name="navigate" size={14} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
              CURRENT BUS LOCATION
            </Text>
            <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>
              {detail.currentLocationName ??
                (originStop?.name && destinationStop?.name
                  ? `On corridor ${originStop.name} → ${destinationStop.name}`
                  : `GPS ${detail.vehicle.latitude.toFixed(4)}, ${detail.vehicle.longitude.toFixed(4)}`)}
            </Text>
          </View>
          <View style={styles.dirPill}>
            <Ionicons name="compass-outline" size={13} color={theme.colors.mint} />
            <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]}>
              {directionStr}
            </Text>
          </View>
        </View>

        {/* Origin → Destination visual corridor */}
        {originStop || destinationStop ? (
          <View style={[styles.endpointsBar, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
            <View style={styles.endpointItem}>
              <View style={[styles.endpointDot, { backgroundColor: '#13885A' }]}>
                <Ionicons name="play" size={9} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>START</Text>
                <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>
                  {originStop?.name ?? 'Origin'}
                </Text>
              </View>
            </View>
            <Ionicons name="arrow-forward" size={16} color={theme.colors.textMuted} />
            <View style={[styles.endpointItem, { justifyContent: 'flex-end' }]}>
              <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>
                <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>DESTINATION</Text>
                <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>
                  {destinationStop?.name ?? detail.trip?.headsign ?? 'Destination'}
                </Text>
              </View>
              <View style={[styles.endpointDot, { backgroundColor: '#E04F5F' }]}>
                <Ionicons name="flag" size={10} color="#FFFFFF" />
              </View>
            </View>
          </View>
        ) : null}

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
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, flex: 1, minWidth: 0 }]} numberOfLines={1}>
              {originStop?.name ?? 'Origin'} → {destinationStop?.name ?? detail.trip?.headsign ?? detail.vehicle.routeId}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, flexShrink: 0 }]}>
              {detail.progress !== null ? `${Math.round(detail.progress * 100)}% of route` : 'route position unknown'}
            </Text>
          </View>
        </View>

        <View style={[styles.metaRow, { borderTopColor: theme.colors.border }]}>
          <Meta label="Service" value={detail.trip?.serviceNumber ?? '—'} theme={theme} />
          <Meta label="Towards" value={destinationStop?.name ?? detail.trip?.headsign ?? '—'} theme={theme} />
          <Meta
            label="Speed"
            value={formatSpeed(detail.vehicle.speed, distanceUnit) ?? '—'}
            theme={theme}
          />
        </View>

        <Text style={[theme.typography.micro, styles.nextTitle, { color: theme.colors.textMuted }]}>
          {allStops.length > 0 ? `ROUTE STOPS (${allStops.length})` : 'NEXT STOPS'}
        </Text>
        <View style={styles.nextStops}>
          {allStops.length === 0 ? (
            <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
              No stop schedules available for this service right now.
            </Text>
          ) : (
            allStops.map((s, i) => {
              const isOrigin = Boolean(s.isOrigin || i === 0);
              const isDestination = Boolean(s.isDestination || i === allStops.length - 1);
              const isPassed = Boolean(s.passed);
              const etaEpoch = s.predictedTime ?? s.estimateTime ?? s.scheduledTime ?? null;
              const remKey = `bus-${vehicleId}-${s.stopId}-${s.stopSequence}`;
              const hasReminder = reminders.some((r) => r.key === remKey);
              const showBusIndicatorBefore = firstAheadIdx === i && i > 0;
              return (
                <React.Fragment key={`row-${s.stopId}-${s.stopSequence}-${i}`}>
                  {showBusIndicatorBefore ? (
                    <View
                      style={[
                        styles.busHerePill,
                        { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint },
                      ]}
                    >
                      <Ionicons name="bus" size={13} color={theme.colors.mint} />
                      <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]} numberOfLines={1}>
                        Bus is here · Moving {directionStr}
                        {detail.vehicle.speed && detail.vehicle.speed > 1.4
                          ? ` (${formatSpeed(detail.vehicle.speed, distanceUnit)})`
                          : ''}
                      </Text>
                    </View>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      haptics.tap();
                      router.push(`/stop/${s.stopId}`);
                    }}
                    style={[
                      styles.nextRow,
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                      isPassed && { opacity: 0.65 },
                    ]}
                  >
                    <View style={styles.timelineCol}>
                      {isOrigin ? (
                        <View style={[styles.roleIcon, { backgroundColor: '#13885A' }]}>
                          <Ionicons name="play" size={9} color="#FFFFFF" />
                        </View>
                      ) : isDestination ? (
                        <View style={[styles.roleIcon, { backgroundColor: '#E04F5F' }]}>
                          <Ionicons name="flag" size={10} color="#FFFFFF" />
                        </View>
                      ) : (
                        <Ionicons
                          name={isPassed ? 'checkmark-circle' : 'ellipse'}
                          size={isPassed ? 14 : 9}
                          color={isPassed ? theme.colors.textMuted : theme.colors.mint}
                        />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text
                          style={[
                            theme.typography.body,
                            { color: theme.colors.text, flexShrink: 1 },
                            (isOrigin || isDestination) && { fontWeight: '700' },
                          ]}
                          numberOfLines={1}
                        >
                          {s.name ?? s.stopId}
                        </Text>
                        {isOrigin ? (
                          <Text style={[theme.typography.micro, { color: '#13885A', fontWeight: '700' }]}>START</Text>
                        ) : isDestination ? (
                          <Text style={[theme.typography.micro, { color: '#E04F5F', fontWeight: '700' }]}>END</Text>
                        ) : null}
                      </View>
                      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                        {formatClock(s.scheduledTime)} · {isPassed ? 'passed' : 'schedule'}
                      </Text>
                    </View>
                    {!isPassed ? (
                      <EtaText next={s} theme={theme} />
                    ) : (
                      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Passed</Text>
                    )}
                    {!isPassed && etaEpoch ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={hasReminder ? 'Cancel arrival reminder' : 'Notify me before arrival'}
                        onPress={(e) => {
                          e.stopPropagation();
                          if (hasReminder) {
                            haptics.tap();
                            void cancelArrivalReminder(remKey);
                          } else {
                            haptics.success();
                            void scheduleArrivalReminder({
                              key: remKey,
                              routeLabel: `Bus ${detail.route?.shortName ?? detail.vehicle.label}`,
                              stopName: s.name ?? s.stopId,
                              etaEpoch,
                              targetUrl: `/bus/${vehicleId}`,
                            });
                          }
                        }}
                        hitSlop={8}
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 10,
                          backgroundColor: hasReminder ? theme.colors.mintSoft : theme.colors.surfaceElevated,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons
                          name={hasReminder ? 'notifications' : 'notifications-outline'}
                          size={15}
                          color={hasReminder ? theme.colors.mint : theme.colors.textMuted}
                        />
                      </Pressable>
                    ) : null}
                  </Pressable>
                </React.Fragment>
              );
            })
          )}
        </View>
      </View>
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
        ETA {formatClock(epoch)}
      </Text>
      <Text style={[theme.typography.micro, { color: isPrediction ? theme.colors.mint : theme.colors.textMuted }]}>
        ETA {formatEtaCountdown(epoch)} · {delayLabel ?? (isPrediction ? 'live prediction' : 'estimate')}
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
  locationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  locIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  endpointsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  endpointItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  endpointDot: {
    width: 22,
    height: 22,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busHerePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginVertical: 4,
  },
  timelineCol: { width: 22, alignItems: 'center', justifyContent: 'center' },
  roleIcon: {
    width: 20,
    height: 20,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
