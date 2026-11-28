import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FadeInDown } from 'react-native-reanimated';
import Animated from 'react-native-reanimated';

import type { TransitRoute, TransitStop, Vehicle } from '../../src/models/transit';
import { getTransitSource } from '../../src/services/transit/source';
import { useVehicles } from '../../src/hooks/use-vehicles';
import { config } from '../../src/services/config';
import { useLocation } from '../../src/hooks/use-location';
import { useHaptics } from '../../src/hooks/use-haptics';
import { useFavoritesStore } from '../../src/store/favorites';
import { BottomSheet } from '../../src/components/BottomSheet';
import { BusMarker, StopMarker, distanceFrom } from '../../src/components/map/markers';
import { MapZoomControls } from '../../src/components/map/MapZoomControls';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { RefreshButton } from '../../src/components/ui/RefreshButton';
import { SkeletonRow } from '../../src/components/ui/Skeleton';
import { formatDistance, headingLabel } from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';
import { palette } from '../../src/theme/tokens';

/** Native map markers are expensive — never render more than these at once. */
const MAX_BUS_MARKERS = 120;
const MAX_STOP_MARKERS = 90;
/** Extra viewport margin (fraction of the span) so edge markers don't pop. */
const CULL_MARGIN = 0.6;

const initialRegion = {
  latitude: 16.5062,
  longitude: 80.648,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

/**
 * Home: interactive live transit map with a premium bottom sheet — buses near
 * you, nearby stops with walking distance, a horizontal route rail and recent
 * journeys. Only markers inside the visible viewport are mounted.
 */
export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const mapRef = useRef<MapView>(null);

  const [routes, setRoutes] = useState<TransitRoute[] | null>(null);
  const [stops, setStops] = useState<TransitStop[] | null>(null);
  const [nearby, setNearby] = useState<TransitStop[] | null>(null);
  const [refreshingNearby, setRefreshingNearby] = useState(false);
  const [region, setRegion] = useState<Region | null>(null);
  const regionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userMovedCamera = useRef(false);
  const recents = useFavoritesStore((s) => s.recents);

  const location = useLocation();
  const { vehicles, ageSeconds, error: vehiclesError } = useVehicles(undefined, config.pollIntervalMs);

  useEffect(() => {
    void source.listRoutes().then(setRoutes).catch(() => setRoutes([]));
  }, [source]);

  useEffect(() => {
    if (!location.coords) return;
    void source
      .nearbyStops(location.coords.latitude, location.coords.longitude, 40)
      .then((stops) => {
        setStops(stops);
        setNearby(stops.slice(0, 6));
      })
      .catch(() => {
        setStops([]);
        setNearby([]);
      });
  }, [source, location.coords]);

  /** Route id → tint, built once per routes load (avoids O(n·m) lookups). */
  const routeColors = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of routes ?? []) if (r.color) map.set(r.id, r.color);
    return map;
  }, [routes]);

  const refreshNearby = useCallback(() => {
    if (!location.coords || refreshingNearby) return;
    setRefreshingNearby(true);
    void source
      .nearbyStops(location.coords.latitude, location.coords.longitude, 40)
      .then((stops) => {
        setStops(stops);
        setNearby(stops.slice(0, 6));
      })
      .catch(() => undefined)
      .finally(() => setRefreshingNearby(false));
  }, [source, location.coords, refreshingNearby]);

  const openStop = useCallback(
    (stopId: string) => {
      haptics.tap();
      router.push(`/stop/${stopId}`);
    },
    [router, haptics],
  );

  const openVehicle = useCallback(
    (vehicleId: string) => {
      haptics.tap();
      router.push(`/bus/${vehicleId}`);
    },
    [router, haptics],
  );

  /** Closest buses to the user, for the sheet section. */
  const nearbyBuses = useMemo(() => {
    if (!location.coords) return [];
    const lat = location.coords.latitude;
    const lon = location.coords.longitude;
    return [...vehicles]
      .sort(
        (a, b) =>
          Math.abs(a.latitude - lat) + Math.abs(a.longitude - lon) -
          (Math.abs(b.latitude - lat) + Math.abs(b.longitude - lon)),
      )
      .slice(0, 3);
  }, [vehicles, location.coords]);

  // Gently centre the map on the user once, before they pan themselves.
  useEffect(() => {
    if (location.coords && mapRef.current && !userMovedCamera.current) {
      mapRef.current.animateCamera(
        { center: { latitude: location.coords.latitude, longitude: location.coords.longitude }, zoom: 13.5 },
        { duration: 500 },
      );
    }
  }, [location.coords]);

  const onRegionChangeComplete = useCallback((r: Region) => {
    userMovedCamera.current = true;
    if (regionTimer.current) clearTimeout(regionTimer.current);
    regionTimer.current = setTimeout(() => setRegion(r), 250);
  }, []);

  /**
   * Viewport-culled, capped marker lists. Memoised so map pans don't rebuild
   * React trees and each poll only swaps changed markers.
   */
  const visibleVehicles = useMemo(() => {
    const view = region ?? initialRegion;
    const latSpan = view.latitudeDelta * (1 + CULL_MARGIN);
    const lonSpan = view.longitudeDelta * (1 + CULL_MARGIN);
    const inView = vehicles.filter(
      (v) =>
        Math.abs(v.latitude - view.latitude) <= latSpan / 2 &&
        Math.abs(v.longitude - view.longitude) <= lonSpan / 2,
    );
    return inView.length > MAX_BUS_MARKERS ? inView.slice(0, MAX_BUS_MARKERS) : inView;
  }, [vehicles, region]);

  const visibleStops = useMemo(() => {
    if (!stops) return [];
    const view = region ?? initialRegion;
    const latSpan = view.latitudeDelta * (1 + CULL_MARGIN);
    const lonSpan = view.longitudeDelta * (1 + CULL_MARGIN);
    const inView = stops.filter(
      (s) =>
        Math.abs(s.latitude - view.latitude) <= latSpan / 2 &&
        Math.abs(s.longitude - view.longitude) <= lonSpan / 2,
    );
    return inView.length > MAX_STOP_MARKERS ? inView.slice(0, MAX_STOP_MARKERS) : inView;
  }, [stops, region]);

  const busMarkers = useMemo(
    () =>
      visibleVehicles.map((v: Vehicle) => (
        <BusMarker
          key={v.id}
          vehicle={v}
          color={routeColors.get(v.routeId) ?? palette.mint500}
          onPress={() => openVehicle(v.id)}
        />
      )),
    [visibleVehicles, routeColors, openVehicle],
  );

  const stopMarkers = useMemo(
    () =>
      visibleStops.map((s) => <StopMarker key={s.id} stop={s} onPress={() => openStop(s.id)} />),
    [visibleStops, openStop],
  );

  return (
    <View style={styles.fill}>
      <MapView
        ref={mapRef}
        style={styles.fill}
        initialRegion={initialRegion}
        showsUserLocation={location.phase === 'granted'}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        onRegionChangeComplete={onRegionChangeComplete}
      >
        {stopMarkers}
        {busMarkers}
      </MapView>

      <MapZoomControls mapRef={mapRef} bottomOffset={300} />

      {/* Top chrome: search + live status */}
      <Animated.View entering={FadeInDown.duration(350)} style={[styles.topChrome, { paddingTop: 12 }]}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search routes and stops"
          onPress={() => {
            haptics.tap();
            router.push('/search');
          }}
          style={[styles.searchBar, { backgroundColor: theme.dark ? 'rgba(14, 25, 21, 0.94)' : 'rgba(255,255,255,0.97)', borderColor: theme.colors.border, ...theme.shadow.card }]}
        >
          <Ionicons name="search" size={18} color={theme.colors.textMuted} />
          <Text style={[theme.typography.body, styles.searchPlaceholder]}>
            Where to? Route, stop or journey
          </Text>
        </Pressable>
        <View style={styles.statusRow}>
          <DataSourceBadge ageSeconds={ageSeconds} fresh={!vehiclesError} error={vehiclesError} />
        </View>
      </Animated.View>

      {/* Bottom sheet: premium sections */}
      <BottomSheet snapPoints={[0.4, 0.78]} initialSnap={0}>
        {() => (
        <View style={styles.sheetInner}>
          {/* — Buses near you — */}
          <View style={styles.sectionHead}>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Buses near you</Text>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
              {vehicles.length > 0 ? `${vehicles.length} live on the network` : 'Connecting…'}
            </Text>
          </View>
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            {location.phase !== 'granted' ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  void location.request();
                }}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              >
                <View style={[styles.rowIcon, { backgroundColor: theme.colors.mintSoft }]}>
                  <Ionicons name="location-outline" size={18} color={theme.colors.mint} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                    Use my location
                  </Text>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                    See the closest buses and stops
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
              </Pressable>
            ) : nearbyBuses.length === 0 ? (
              <View style={[styles.row, { opacity: 0.75 }]}>
                <View style={[styles.rowIcon, { backgroundColor: theme.colors.surfacePressed }]}>
                  <Ionicons name="radio-outline" size={18} color={theme.colors.textMuted} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[theme.typography.subheading, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    Nothing close right now
                  </Text>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                    Buses appear as they pass nearby
                  </Text>
                </View>
              </View>
            ) : (
              nearbyBuses.map((v, i) => (
                <Pressable
                  key={v.id}
                  onPress={() => openVehicle(v.id)}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View style={[styles.rowIcon, { backgroundColor: (routeColors.get(v.routeId) ?? palette.mint500) + '26' }]}>
                    <Ionicons name="bus" size={18} color={routeColors.get(v.routeId) ?? palette.mint500} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                      {v.label}
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      {v.headsign ? `To ${v.headsign}` : 'In service'}
                      {' · '}
                      heading {headingLabel(v.bearing)}
                    </Text>
                  </View>
                  <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>
                    {distanceFrom(location.coords, v) ?? ''}
                  </Text>
                </Pressable>
              ))
            )}
          </View>

          {/* — Nearby stops — */}
          <View style={styles.sectionHead}>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Nearby stops</Text>
            <RefreshButton refreshing={refreshingNearby} onPress={refreshNearby} />
          </View>
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            {nearby === null ? (
              <View style={{ gap: 10, paddingVertical: 6 }}>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </View>
            ) : nearby.length === 0 ? (
              <View style={[styles.row, { opacity: 0.75 }]}>
                <View style={[styles.rowIcon, { backgroundColor: theme.colors.surfacePressed }]}>
                  <Ionicons name="business-outline" size={18} color={theme.colors.textMuted} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[theme.typography.subheading, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {location.phase === 'denied' ? 'Location is off' : 'No stops around here'}
                  </Text>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                    {location.phase === 'denied' ? 'Allow location to see stops' : 'Pan the map or refresh'}
                  </Text>
                </View>
              </View>
            ) : (
              nearby.slice(0, 4).map((s, i) => (
                <Pressable
                  key={s.id}
                  onPress={() => openStop(s.id)}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View style={[styles.rowIcon, { backgroundColor: theme.colors.mintSoft }]}>
                    <Ionicons name="business-outline" size={17} color={theme.colors.mint} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      {s.distanceM != null
                        ? `${formatDistance(s.distanceM)} away`
                        : (s.code ?? 'Stop')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </Pressable>
              ))
            )}
          </View>

          {/* — Routes rail — */}
          <View style={styles.sectionHead}>
            <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Routes</Text>
            {routes !== null && routes.length > 0 ? (
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>swipe for more</Text>
            ) : null}
          </View>
          {routes === null ? (
            <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              <SkeletonRow />
            </View>
          ) : routes.length === 0 ? (
            <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>No routes available yet.</Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 9, paddingHorizontal: 2, paddingVertical: 2 }}
            >
              {routes.slice(0, 24).map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => {
                    haptics.tap();
                    router.push(`/route/${r.id}`);
                  }}
                  style={({ pressed }) => [
                    styles.routeCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 },
                  ]}
                >
                  <View style={[styles.routeAccent, { backgroundColor: r.color }]} />
                  <View style={styles.routeCardText}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                      {r.shortName}
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      {r.longName || 'Route'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {/* — Recent journeys — */}
          {recents.length > 0 && (
            <>
              <View style={styles.sectionHead}>
                <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Recent journeys</Text>
                <Pressable onPress={() => useFavoritesStore.getState().clearRecents()} hitSlop={8}>
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>Clear</Text>
                </Pressable>
              </View>
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                {recents.slice(0, 3).map((j, i) => (
                  <Pressable
                    key={j.id}
                    onPress={() => router.push(`/route/${j.routeId}`)}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <View style={[styles.rowIcon, { backgroundColor: theme.colors.mintSoft }]}>
                      <Ionicons name="time-outline" size={16} color={theme.colors.mint} />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                        Route {j.routeId}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
        )}
      </BottomSheet>

      {/* Floating locate button */}
      <Animated.View entering={FadeInDown.delay(300).duration(300)} style={styles.locate}>
        <Pressable
          onPress={() => {
            haptics.tap();
            if (location.phase === 'granted' && location.coords && mapRef.current) {
              mapRef.current.animateCamera({ center: location.coords, zoom: 14 }, { duration: 400 });
            } else {
              void location.request();
            }
          }}
          style={({ pressed }) => [
            styles.locateBtn,
            { backgroundColor: theme.dark ? 'rgba(16,28,23,0.94)' : 'rgba(255,255,255,0.97)', borderColor: theme.colors.border },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="locate" size={20} color={theme.colors.mint} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: palette.ink800 },
  topChrome: { position: 'absolute', left: 0, right: 0, gap: 10, alignItems: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    marginHorizontal: 18,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    height: 50,
  },
  searchPlaceholder: { color: palette.textMuted, flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetInner: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 10, gap: 14 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 4,
  },
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 12 },
  rowIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 1, minWidth: 0 },
  routeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    width: 148,
    paddingLeft: 0,
  },
  routeAccent: { width: 5, alignSelf: 'stretch' },
  routeCardText: { flex: 1, gap: 1, paddingHorizontal: 10, paddingVertical: 11, minWidth: 0 },
  spinner: { paddingVertical: 10 },
  locate: { position: 'absolute', right: 18, bottom: 300 },
  locateBtn: {
    width: 46,
    height: 46,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
