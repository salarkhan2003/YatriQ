import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, ScrollView } from 'react-native';
import { Camera, Map as MapLibreMap, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import type { Vehicle } from '../../src/models/transit';
import type { RouteDetail } from '../../src/services/transit/source';
import { formatFareLabel, getTransitSource } from '../../src/services/transit/source';
import { useFavoritesStore } from '../../src/store/favorites';
import { useHaptics } from '../../src/hooks/use-haptics';
import { LiveBadge } from '../../src/components/transit/LiveBadge';
import { BusPinsLayer, MapMarkerImages, StopPinsLayer } from '../../src/components/map/markers';
import { boundsFromPoints, mapStyleFor } from '../../src/components/map/mapStyle';
import { RouteLine } from '../../src/components/map/RouteLine';
import { MapZoomControls } from '../../src/components/map/MapZoomControls';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { BusLoader } from '../../src/components/ui/Lottie';
import { EmptyState } from '../../src/components/ui/EmptyState';
import { useSafeTop } from '../../src/components/ui/Screen';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useSettingsStore } from '../../src/store/settings';
import { palette } from '../../src/theme/tokens';

/** Route details: real route geometry, real stops, vehicles currently on it. */
export default function RouteDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const topPad = useSafeTop(10);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const didFitRef = useRef(false);
  const haptics = useHaptics();
  const { routeId } = useLocalSearchParams<{ routeId: string }>();
  const source = useMemo(() => getTransitSource(), []);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const mapType = useSettingsStore((s) => s.mapType);

  const [detail, setDetail] = useState<RouteDetail | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [notFound, setNotFound] = useState(false);
  const saved = useFavoritesStore((s) => s.saved.some((i) => i.id === routeId));
  const toggleSaved = useFavoritesStore((s) => s.toggleSaved);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await source.routeDetail(routeId);
        if (cancelled) return;
        if (result === null) setNotFound(true);
        else {
          setDetail(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err : new Error('Route unavailable'));
      }
    }
    void load();
    const timer = setInterval(load, pollIntervalSec * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [source, routeId, pollIntervalSec]);

  /** Frame the whole corridor: prefer the road shape, fall back to stops. */
  const corridorBounds = useMemo(() => {
    const pts: [number, number][] =
      detail?.shape && detail.shape.length > 1
        ? detail.shape
        : (detail?.stops ?? []).map((s) => [s.latitude, s.longitude]);
    if (pts.length === 0) return null;
    return boundsFromPoints(pts);
  }, [detail?.shape, detail?.stops]);

  useEffect(() => {
    if (!corridorBounds || didFitRef.current || !cameraRef.current) return;
    try {
      cameraRef.current.fitBounds(corridorBounds, {
        padding: { top: 96, right: 32, bottom: 220, left: 32 },
        duration: 350,
      });
      didFitRef.current = true;
    } catch {
      // Camera ref not attached until map finishes layout; onDidFinishLoadingMap will retry.
    }
  }, [corridorBounds]);

  const openVehicle = (vehicle: Vehicle) => {
    haptics.tap();
    router.push(`/bus/${vehicle.id}`);
  };

  const routeColor = detail?.route.color ?? palette.mint500;

  const stopPinItems = useMemo(
    () => (detail?.stops ?? []).map((s) => ({ stop: s })),
    [detail?.stops],
  );

  const busPinItems = useMemo(
    () => (detail?.vehicles ?? []).map((v) => ({ vehicle: v, color: routeColor })),
    [detail?.vehicles, routeColor],
  );

  const vehicleById = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of detail?.vehicles ?? []) map.set(v.id, v);
    return map;
  }, [detail?.vehicles]);

  if (notFound) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: theme.colors.background }]}>
        <EmptyState
          title="Route not found"
          message="This route is not present in the current APSRTC dataset."
        />
        <Pressable onPress={() => router.back()} style={styles.backLink}>
          <Text style={[theme.typography.subheading, { color: theme.colors.mint }]}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <MapLibreMap
        ref={mapRef}
        style={styles.fill}
        mapStyle={mapStyleFor(mapType, theme.dark)}
        compass={false}
        logo={false}
        attributionPosition={{ bottom: 8, left: 8 }}
        onDidFinishLoadingMap={() => {
          if (corridorBounds && !didFitRef.current && cameraRef.current) {
            try {
              cameraRef.current.fitBounds(corridorBounds, {
                padding: { top: 96, right: 32, bottom: 220, left: 32 },
                duration: 300,
              });
              didFitRef.current = true;
            } catch {
              // ignore
            }
          }
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: [
              detail?.stops[0]?.longitude || 80.648,
              detail?.stops[0]?.latitude || 16.5062,
            ],
            zoom: 12.2,
          }}
        />
        <MapMarkerImages />
        <RouteLine shape={detail?.shape ?? []} color={routeColor} />
        <StopPinsLayer
          idPrefix="route-stops"
          stops={stopPinItems}
          onPress={(stopId) => router.push(`/stop/${stopId}`)}
        />
        <BusPinsLayer
          idPrefix="route-buses"
          items={busPinItems}
          onPress={(vehicleId) => {
            const v = vehicleById.get(vehicleId);
            if (v) openVehicle(v);
          }}
        />
      </MapLibreMap>

      <MapZoomControls mapRef={mapRef} cameraRef={cameraRef} topOffset={120} />

      <Animated.View entering={FadeInDown.duration(320)} style={[styles.topBar, { paddingTop: topPad }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.dark ? 'rgba(16,28,23,0.92)' : 'rgba(255,255,255,0.95)' }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <View style={[styles.routeHeader, { backgroundColor: theme.dark ? 'rgba(16,28,23,0.92)' : 'rgba(255,255,255,0.95)' }]}>
          <View style={[styles.routeBadge, { backgroundColor: routeColor }]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>
              {detail ? detail.route.shortName : routeId}
            </Text>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={2}>
              {detail?.route.longName ?? 'Loading route…'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remove from saved' : 'Save route'}
            onPress={() => {
              haptics.success();
              toggleSaved({
                id: routeId,
                kind: 'route',
                label: detail?.route.shortName ?? routeId,
                detail: detail?.route.longName ?? '',
              });
            }}
            hitSlop={10}
            style={({ pressed }) => [styles.circle, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={saved ? theme.colors.mint : theme.colors.textSecondary} />
          </Pressable>
        </View>
      </Animated.View>

      <View style={styles.notice}>
        <DataSourceBadge />
      </View>

      <Animated.View
        entering={FadeInUp.delay(120).duration(320)}
        style={[styles.panel, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, ...theme.shadow.sheet }]}
      >
        <View style={styles.panelHead}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 1.1 }]}>
              {detail ? `${detail.vehicles.length} BUSES ON ROUTE` : '…'}
            </Text>
            {detail?.fare ? (
              <View style={{ backgroundColor: theme.colors.mintSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]}>
                  {formatFareLabel(detail.fare)} · {detail.fare.serviceType} ({detail.fare.distanceKm} km)
                </Text>
              </View>
            ) : null}
          </View>
          {detail?.fare?.streeShaktiFree ? (
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, marginTop: 4 }]}>
              Stree Shakti: Free for eligible women passengers · Est. fare; confirm at counter or apsrtconline.in
            </Text>
          ) : detail?.fare ? (
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, marginTop: 4 }]}>
              Estimated APSRTC fare; confirm exact ticket price at counter or apsrtconline.in.
            </Text>
          ) : null}
        </View>

        <ScrollView style={styles.panelScroll} nestedScrollEnabled showsVerticalScrollIndicator={false}>
          {error ? (
            <EmptyState
              compact
              title="Route unavailable"
              message="Could not reach the Yatriq API. Pull back and try again in a moment."
            />
          ) : detail === null ? (
            <BusLoader size={64} label="Finding live buses…" />
          ) : detail.vehicles.length === 0 ? (
            <EmptyState
              compact
              title="No buses on route right now"
              message="Positions appear the moment the live feed reports a bus on this corridor."
            />
          ) : (
            detail.vehicles.map((v, idx) => (
              <Pressable key={`veh-${v.id}-${idx}`} onPress={() => openVehicle(v)} style={({ pressed }) => [styles.vehicleRow, pressed && { opacity: 0.75 }]}>
                <View style={[styles.vehicleIcon, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons name="bus" size={17} color={theme.colors.mint} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>{v.label}</Text>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                    {v.headsign ?? 'Towards…'} · {v.serviceNumber ?? ''}
                  </Text>
                </View>
                <LiveBadge state={v.state} size="sm" />
              </Pressable>
            ))
          )}
        </ScrollView>

        <View style={[styles.stopsHead, { borderTopColor: theme.colors.border }]}>
          <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 1.1 }]}>
            STOPS{detail ? ` · ${detail.stops.length}` : ''}
          </Text>
        </View>
        <ScrollView style={styles.panelScroll} nestedScrollEnabled showsVerticalScrollIndicator={false}>
          {detail === null ? (
            <BusLoader size={56} />
          ) : (
            detail.stops.map((s, i, all) => (
              <Pressable key={`row-${s.id}-${s.sequence}-${i}`} onPress={() => router.push(`/stop/${s.id}`)} style={({ pressed }) => [styles.stopRow, pressed && { opacity: 0.7 }]}>
                <View style={styles.stopLine}>
                  <View style={[styles.stopDot, { borderColor: routeColor }]} />
                  {i < all.length - 1 && <View style={[styles.stopConnect, { backgroundColor: theme.colors.border }]} />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[theme.typography.body, { color: theme.colors.text }]} numberOfLines={1}>
                    {s.name}
                  </Text>
                  {s.scheduled ? (
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>dep. {s.scheduled}</Text>
                  ) : null}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  backLink: { padding: 10 },
  topBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeHeader: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  routeBadge: { width: 10, height: 34, borderRadius: 5 },
  notice: { position: 'absolute', top: 128, alignSelf: 'center' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    maxHeight: 470,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  panelScroll: { paddingHorizontal: 20, gap: 4, maxHeight: 170 },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  vehicleIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  stopsHead: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 10, paddingTop: 12, paddingHorizontal: 20 },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  stopLine: { alignItems: 'center', width: 14 },
  stopDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2.5, backgroundColor: 'transparent' },
  stopConnect: { position: 'absolute', top: 11, width: 2, height: 22 },
});
