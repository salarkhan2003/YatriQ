import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Image, Pressable, ScrollView, StyleSheet, Text, View, type NativeSyntheticEvent } from 'react-native';
import type {
  CameraRef,
  MapRef,
  ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { Camera, MapLibreMap, UserLocation } from '../../src/components/map/maplibreBridge';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { StopArrivals, TransitRoute, TransitStop, Vehicle } from '../../src/models/transit';
import { getTransitSource, type VehicleDetail } from '../../src/services/transit/source';
import { useVehicles } from '../../src/hooks/use-vehicles';
import { useLocation } from '../../src/hooks/use-location';
import { useHaptics } from '../../src/hooks/use-haptics';
import { useFavoritesStore } from '../../src/store/favorites';
import { useSettingsStore } from '../../src/store/settings';
import { useRemindersStore } from '../../src/store/reminders';
import { cancelArrivalReminder, scheduleArrivalReminder } from '../../src/services/notifications';
import { BottomSheet } from '../../src/components/ui/BottomSheet';
import { LiveBadge } from '../../src/components/transit/LiveBadge';
import { FareSummaryCard, ServiceTypeBadge } from '../../src/components/transit/FareCard';
import { BusPinsLayer, MapMarkerImages, StopPinsLayer, distanceFrom } from '../../src/components/map/markers';
import { mapStyleFor, regionFromViewState, type Region } from '../../src/components/map/mapStyle';
import { RouteLine } from '../../src/components/map/RouteLine';
import { MapZoomControls } from '../../src/components/map/MapZoomControls';
import { DataSourceBadge } from '../../src/components/ui/DataSourceBadge';
import { RefreshButton, SpinningRefreshIcon } from '../../src/components/ui/RefreshButton';
import { BusLoader } from '../../src/components/ui/Lottie';
import { useSafeTop } from '../../src/components/ui/Screen';
import {
  formatDistance,
  formatEtaCountdown,
  formatSpeed,
  haversineMeters,
  headingLabel,
  inferStopCategory,
} from '../../src/lib/geo';
import { useTheme } from '../../src/theme/ThemeProvider';
import appLogo from '../../assets/logo.png';
import { palette } from '../../src/theme/tokens';

/** Native map markers are expensive — cap rendered markers per viewport. */
const MAX_BUS_MARKERS = 100;
const MAX_STOP_MARKERS = 75;
/** Extra viewport margin (fraction of the span) so edge markers don't pop. */
const CULL_MARGIN = 0.55;

const initialRegion: Region = {
  latitude: 16.5062,
  longitude: 80.648,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

type BusFilter = 'all' | 'live' | 'moving';

function fmtClock(epochSeconds: number | null | undefined): string {
  if (!epochSeconds) return '—';
  return new Date(epochSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Home: flagship live transit map with safe-area search header, non-overlapping
 * map controls, viewport-aware stops, unclipped deduplicated bus markers, and
 * instant in-map selected bus/stop ETA cards.
 */
export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = useSafeTop(8);
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const distanceUnit = useSettingsStore((s) => s.distanceUnit);
  const mapType = useSettingsStore((s) => s.mapType);
  const setMapType = useSettingsStore((s) => s.setMapType);
  const showStopsOnMap = useSettingsStore((s) => s.showStopsOnMap);
  const setShowStopsOnMap = useSettingsStore((s) => s.setShowStopsOnMap);
  const showStaleBuses = useSettingsStore((s) => s.showStaleBuses);

  const [routes, setRoutes] = useState<TransitRoute[] | null>(null);
  const [stops, setStops] = useState<TransitStop[]>([]);
  const [nearby, setNearby] = useState<TransitStop[] | null>(null);
  const [refreshingNearby, setRefreshingNearby] = useState(false);
  const [manualSpin, setManualSpin] = useState(false);
  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [region, setRegion] = useState<Region>(initialRegion);
  const [busFilter, setBusFilter] = useState<BusFilter>('all');

  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<VehicleDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedStopArrivals, setSelectedStopArrivals] = useState<StopArrivals | null>(null);
  const [loadingStopArrivals, setLoadingStopArrivals] = useState(false);

  const regionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userMovedCamera = useRef(false);
  const lastStopsFetchCenter = useRef<{ latitude: number; longitude: number } | null>(null);
  const recents = useFavoritesStore((s) => s.recents);
  const reminders = useRemindersStore((s) => s.reminders);

  const location = useLocation();
  const { vehicles, ageSeconds, error: vehiclesError, refresh: refreshVehicles } = useVehicles(
    undefined,
    pollIntervalSec * 1000,
  );

  useEffect(() => {
    void source.listRoutes().then(setRoutes).catch(() => undefined);
  }, [source]);

  // Retry routes & nearby stops automatically once the live vehicle feed connects
  // (e.g. if initial mount requests timed out while Render was cold-starting).
  useEffect(() => {
    if (vehicles.length === 0) return;
    if ((routes?.length ?? 0) === 0) {
      void source.listRoutes().then(setRoutes).catch(() => undefined);
    }
  }, [source, vehicles.length, routes?.length]);

  const fetchStopsAround = useCallback(
    async (lat: number, lon: number, updateNearbyList: boolean) => {
      try {
        const fetched = await source.nearbyStops(lat, lon, 75);
        lastStopsFetchCenter.current = { latitude: lat, longitude: lon };
        setStops((prev) => {
          const byId = new Map<string, TransitStop>();
          for (const s of prev) byId.set(s.id, s);
          for (const s of fetched) byId.set(s.id, s);
          // Cap cache to keep memory and viewport filtering fast.
          const merged = Array.from(byId.values());
          return merged.length > 350 ? merged.slice(-350) : merged;
        });
        if (updateNearbyList) {
          setNearby(fetched.slice(0, 8));
        }
      } catch {
        if (updateNearbyList) {
          setNearby((curr) => curr ?? []);
        }
      }
    },
    [source],
  );

  // Always load stops for initialRegion immediately so stop points show even without GPS permission.
  useEffect(() => {
    void fetchStopsAround(initialRegion.latitude, initialRegion.longitude, !location.coords);
  }, [fetchStopsAround, location.coords]);

  // Once user GPS is available, load stops around the user and gently centre once.
  useEffect(() => {
    if (!location.coords) return;
    void fetchStopsAround(location.coords.latitude, location.coords.longitude, true);
    if (cameraRef.current && !userMovedCamera.current) {
      cameraRef.current.easeTo({
        center: [location.coords.longitude, location.coords.latitude],
        zoom: 13.5,
        duration: 500,
      });
    }
  }, [location.coords, fetchStopsAround]);

  // Refresh selected bus detail + live ETA on poll cadence.
  useEffect(() => {
    if (!selectedVehicleId) {
      setSelectedDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    const load = () => {
      void source
        .vehicleDetail(selectedVehicleId)
        .then((res) => {
          if (!cancelled) setSelectedDetail(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoadingDetail(false);
        });
    };
    load();
    const timer = setInterval(load, pollIntervalSec * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedVehicleId, source, pollIntervalSec]);

  // Refresh selected stop arrivals when a stop pin is tapped.
  useEffect(() => {
    if (!selectedStopId) {
      setSelectedStopArrivals(null);
      return;
    }
    let cancelled = false;
    setLoadingStopArrivals(true);
    const load = () => {
      void source
        .stopArrivals(selectedStopId)
        .then((res) => {
          if (!cancelled) setSelectedStopArrivals(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoadingStopArrivals(false);
        });
    };
    load();
    const timer = setInterval(load, pollIntervalSec * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedStopId, source, pollIntervalSec]);

  const routeMap = useMemo(() => {
    const map = new Map<string, TransitRoute>();
    for (const r of routes ?? []) map.set(r.id, r);
    return map;
  }, [routes]);

  const refreshNearby = useCallback(() => {
    if (refreshingNearby) return;
    const center = location.coords ?? { latitude: region.latitude, longitude: region.longitude };
    setRefreshingNearby(true);
    void fetchStopsAround(center.latitude, center.longitude, true).finally(() => setRefreshingNearby(false));
  }, [fetchStopsAround, location.coords, region.latitude, region.longitude, refreshingNearby]);

  const handleHeaderRefresh = useCallback(() => {
    haptics.tap();
    setManualSpin(true);
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    spinTimerRef.current = setTimeout(() => setManualSpin(false), 750);
    refreshVehicles();
    refreshNearby();
  }, [haptics, refreshVehicles, refreshNearby]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    };
  }, []);

  const selectBus = useCallback(
    (vehicle: Vehicle) => {
      haptics.tap();
      setSelectedStopId(null);
      setSelectedVehicleId(vehicle.id);
      cameraRef.current?.easeTo({
        center: [vehicle.longitude, vehicle.latitude],
        zoom: 14.2,
        duration: 380,
      });
    },
    [haptics],
  );

  const selectStop = useCallback(
    (stop: TransitStop) => {
      haptics.tap();
      setSelectedVehicleId(null);
      setSelectedStopId(stop.id);
      cameraRef.current?.easeTo({
        center: [stop.longitude, stop.latitude],
        zoom: 14.5,
        duration: 350,
      });
    },
    [haptics],
  );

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

  const onRegionDidChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const { userInteraction } = event.nativeEvent;
      if (userInteraction) {
        userMovedCamera.current = true;
      }
      const r = regionFromViewState(event.nativeEvent);
      if (regionTimer.current) clearTimeout(regionTimer.current);
      regionTimer.current = setTimeout(() => {
        setRegion(r);
        const prev = lastStopsFetchCenter.current;
        const movedFar =
          !prev || haversineMeters(prev.latitude, prev.longitude, r.latitude, r.longitude) > 1500;
        if (movedFar) {
          void fetchStopsAround(r.latitude, r.longitude, !location.coords);
        }
      }, 260);
    },
    [fetchStopsAround, location.coords],
  );

  const movingCount = useMemo(() => vehicles.filter((v) => (v.speed ?? 0) > 1.0).length, [vehicles]);
  const matchedCount = useMemo(() => vehicles.filter((v) => v.tripMatched).length, [vehicles]);

  const filteredVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      if (!showStaleBuses && v.state === 'stale') return false;
      if (busFilter === 'live') return v.state !== 'stale';
      if (busFilter === 'moving') return movingCount > 0 ? (v.speed ?? 0) > 1.0 : Boolean(v.tripMatched);
      return true;
    });
  }, [vehicles, showStaleBuses, busFilter, movingCount]);

  /** Closest buses to the user (or map center when location isn't granted). */
  const nearbyBuses = useMemo(() => {
    const ref = location.coords ?? { latitude: region.latitude, longitude: region.longitude };
    return [...filteredVehicles]
      .sort(
        (a, b) =>
          haversineMeters(ref.latitude, ref.longitude, a.latitude, a.longitude) -
          haversineMeters(ref.latitude, ref.longitude, b.latitude, b.longitude),
      )
      .slice(0, 4);
  }, [filteredVehicles, location.coords, region.latitude, region.longitude]);

  const visibleVehicles = useMemo(() => {
    const latSpan = region.latitudeDelta * (1 + CULL_MARGIN);
    const lonSpan = region.longitudeDelta * (1 + CULL_MARGIN);
    const inView = filteredVehicles.filter(
      (v) =>
        v.id === selectedVehicleId ||
        (Math.abs(v.latitude - region.latitude) <= latSpan / 2 &&
          Math.abs(v.longitude - region.longitude) <= lonSpan / 2),
    );
    return inView.length > MAX_BUS_MARKERS ? inView.slice(0, MAX_BUS_MARKERS) : inView;
  }, [filteredVehicles, region, selectedVehicleId]);

  const visibleStops = useMemo(() => {
    if (!showStopsOnMap) return [];
    const latSpan = region.latitudeDelta * (1 + CULL_MARGIN);
    const lonSpan = region.longitudeDelta * (1 + CULL_MARGIN);
    const inView = stops.filter(
      (s) =>
        s.id === selectedStopId ||
        (Math.abs(s.latitude - region.latitude) <= latSpan / 2 &&
          Math.abs(s.longitude - region.longitude) <= lonSpan / 2),
    );
    // Prioritize Bus Stands / Hubs so major stops are never dropped by the cap.
    inView.sort((a, b) => {
      const aHub = inferStopCategory(a.name, a.category) === 'bus_stand' ? 0 : 1;
      const bHub = inferStopCategory(b.name, b.category) === 'bus_stand' ? 0 : 1;
      return aHub - bHub;
    });
    return inView.length > MAX_STOP_MARKERS ? inView.slice(0, MAX_STOP_MARKERS) : inView;
  }, [stops, region, showStopsOnMap, selectedStopId]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? selectedDetail?.vehicle ?? null,
    [vehicles, selectedVehicleId, selectedDetail],
  );

  const selectedRoute = selectedVehicle ? routeMap.get(selectedVehicle.routeId) ?? selectedDetail?.route ?? null : null;
  const selectedColor = selectedRoute?.color ?? palette.mint500;

  /** Count live vehicles per route so the Routes rail shows active routes first. */
  const liveCountByRoute = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of vehicles) {
      counts.set(v.routeId, (counts.get(v.routeId) ?? 0) + 1);
    }
    return counts;
  }, [vehicles]);

  const activeRoutes = useMemo(() => {
    if (!routes) return null;
    return [...routes]
      .sort((a, b) => (liveCountByRoute.get(b.id) ?? 0) - (liveCountByRoute.get(a.id) ?? 0))
      .slice(0, 24);
  }, [routes, liveCountByRoute]);

  const screenH = Dimensions.get('window').height;
  const controlsBottom = Math.round(screenH * 0.4) + 14;
  const sheetTopInset = topPad + 126;

  const cycleMapType = () => {
    haptics.select();
    const order = ['standard', 'hybrid', 'satellite'] as const;
    const next = order[(order.indexOf(mapType) + 1) % order.length]!;
    setMapType(next);
  };

  const visibleStopMap = useMemo(() => {
    const map = new Map<string, TransitStop>();
    for (const s of visibleStops) map.set(s.id, s);
    return map;
  }, [visibleStops]);

  const visibleVehicleMap = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of visibleVehicles) map.set(v.id, v);
    return map;
  }, [visibleVehicles]);

  const stopPinItems = useMemo(
    () => visibleStops.map((s) => ({ stop: s, selected: s.id === selectedStopId })),
    [visibleStops, selectedStopId],
  );

  const nextStopPinItems = useMemo(
    () =>
      (selectedDetail?.nextStops ?? [])
        .filter((ns) => ns.latitude !== undefined && ns.longitude !== undefined)
        .slice(0, 6)
        .map((ns) => ({
          stop: {
            id: ns.stopId,
            name: ns.name ?? ns.stopId,
            latitude: ns.latitude!,
            longitude: ns.longitude!,
          },
          selected: true,
        })),
    [selectedDetail?.nextStops],
  );

  const busPinItems = useMemo(
    () =>
      visibleVehicles.map((v) => ({
        vehicle: v,
        color: routeMap.get(v.routeId)?.color ?? palette.mint500,
        selected: v.id === selectedVehicleId,
      })),
    [visibleVehicles, routeMap, selectedVehicleId],
  );

  const mapStyle = useMemo(() => mapStyleFor(mapType, theme.dark), [mapType, theme.dark]);

  return (
    <View style={styles.fill}>
      <MapLibreMap
        ref={mapRef}
        style={styles.fill}
        mapStyle={mapStyle}
        compass={false}
        logo={false}
        attributionPosition={{ bottom: 8, left: 8 }}
        onPress={(e) => {
          if ('features' in e.nativeEvent && e.nativeEvent.features.length > 0) return;
          if (selectedVehicleId) setSelectedVehicleId(null);
          if (selectedStopId) setSelectedStopId(null);
        }}
        onRegionDidChange={onRegionDidChange}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: [initialRegion.longitude, initialRegion.latitude],
            zoom: 12.6,
          }}
        />
        <MapMarkerImages />
        {location.phase === 'granted' ? <UserLocation /> : null}

        {/* Selected bus route polyline + upcoming route stops */}
        {selectedDetail?.shape && selectedDetail.shape.length > 1 ? (
          <RouteLine shape={selectedDetail.shape} color={selectedColor} />
        ) : null}

        <StopPinsLayer
          idPrefix="home-stops"
          stops={stopPinItems}
          onPress={(stopId) => {
            const stop = visibleStopMap.get(stopId);
            if (stop) selectStop(stop);
          }}
        />

        {nextStopPinItems.length > 0 ? (
          <StopPinsLayer
            idPrefix="home-next-stops"
            stops={nextStopPinItems}
            onPress={(stopId) => openStop(stopId)}
          />
        ) : null}

        <BusPinsLayer
          idPrefix="home-buses"
          items={busPinItems}
          onPress={(vehicleId) => {
            const vehicle = visibleVehicleMap.get(vehicleId);
            if (vehicle) selectBus(vehicle);
          }}
        />
      </MapLibreMap>

      {/* Subtle top scrim so status bar & header stay legible over any map */}
      <LinearGradient
        pointerEvents="none"
        colors={
          theme.dark
            ? ['rgba(8,16,12,0.86)', 'rgba(8,16,12,0.38)', 'rgba(8,16,12,0)']
            : ['rgba(245,247,246,0.88)', 'rgba(245,247,246,0.36)', 'rgba(245,247,246,0)']
        }
        style={[styles.topScrim, { height: insets.top + 136 }]}
      />

      {/* Unified right-hand map control stack — never overlaps */}
      <Animated.View
        entering={FadeInDown.delay(250).duration(300)}
        style={[styles.mapControls, { bottom: controlsBottom }]}
        pointerEvents="box-none"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Map layer: ${mapType}`}
          onPress={cycleMapType}
          style={({ pressed }) => [
            styles.ctrlBtn,
            {
              backgroundColor: theme.dark ? 'rgba(16,28,23,0.94)' : 'rgba(255,255,255,0.97)',
              borderColor: mapType !== 'standard' ? theme.colors.mint : theme.colors.border,
              ...theme.shadow.card,
            },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons
            name={mapType === 'standard' ? 'layers-outline' : 'layers'}
            size={19}
            color={mapType !== 'standard' ? theme.colors.mint : theme.colors.text}
          />
        </Pressable>

        <MapZoomControls mapRef={mapRef} cameraRef={cameraRef} inline />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Center on my location"
          onPress={() => {
            haptics.tap();
            if (location.phase === 'granted' && location.coords && cameraRef.current) {
              cameraRef.current.easeTo({
                center: [location.coords.longitude, location.coords.latitude],
                zoom: 14,
                duration: 400,
              });
            } else {
              void location.request();
            }
          }}
          style={({ pressed }) => [
            styles.ctrlBtn,
            {
              backgroundColor: theme.dark ? 'rgba(16,28,23,0.94)' : 'rgba(255,255,255,0.97)',
              borderColor: location.phase === 'granted' ? theme.colors.mint : theme.colors.border,
              ...theme.shadow.card,
            },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons
            name={location.phase === 'granted' ? 'locate' : 'locate-outline'}
            size={20}
            color={theme.colors.mint}
          />
        </Pressable>
      </Animated.View>

      {/* Top chrome: properly inset below status bar */}
      <Animated.View
        entering={FadeInDown.duration(350)}
        style={[styles.topChrome, { paddingTop: topPad }]}
        pointerEvents="box-none"
      >
        <View style={styles.brandHeader}>
          <View
            style={[
              styles.brandPill,
              {
                backgroundColor: theme.dark ? 'rgba(14, 25, 21, 0.92)' : 'rgba(255,255,255,0.96)',
                borderColor: theme.colors.border,
                ...theme.shadow.card,
              },
            ]}
          >
            <Image
              source={appLogo}
              style={{ width: 20, height: 20, borderRadius: 6 }}
            />
            <Text style={[theme.typography.label, { color: theme.colors.text, fontWeight: '800' }]}>Yatriq</Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
              {vehicles.length > 0 ? `${vehicles.length} live` : 'Connecting'}
            </Text>
          </View>

          <View style={styles.headerRight}>
            <DataSourceBadge ageSeconds={ageSeconds} fresh={!vehiclesError} error={vehiclesError} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh live positions"
              onPress={handleHeaderRefresh}
              style={({ pressed }) => [
                styles.headerIconBtn,
                {
                  backgroundColor: theme.dark ? 'rgba(14, 25, 21, 0.92)' : 'rgba(255,255,255,0.96)',
                  borderColor: theme.colors.border,
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <SpinningRefreshIcon spinning={manualSpin || refreshingNearby} size={16} color={theme.colors.mint} />
            </Pressable>
          </View>
        </View>

        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search cities, bus stands, routes and stops"
          onPress={() => {
            haptics.tap();
            router.push('/search');
          }}
          style={[
            styles.searchBar,
            {
              backgroundColor: theme.dark ? 'rgba(14, 25, 21, 0.95)' : 'rgba(255,255,255,0.98)',
              borderColor: theme.colors.border,
              ...theme.shadow.card,
            },
          ]}
        >
          <View style={[styles.searchIconBadge, { backgroundColor: theme.colors.mintSoft }]}>
            <Ionicons name="search" size={16} color={theme.colors.mint} />
          </View>
          <Text
            style={[theme.typography.body, { color: theme.colors.textMuted, flex: 1, fontSize: 14 }]}
            numberOfLines={1}
          >
            Search city, bus stand, stop or route…
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open journey planner"
            onPress={(e) => {
              e.stopPropagation();
              haptics.tap();
              router.push('/journey');
            }}
            style={[styles.planShortcut, { backgroundColor: theme.colors.mintSoft }]}
          >
            <Ionicons name="navigate" size={13} color={theme.colors.mint} />
            <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Plan</Text>
          </Pressable>
        </Pressable>

        {/* Quick filter & map-overlay rail */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRail}
        >
          {(
            [
              { id: 'all', label: `All (${vehicles.length})`, icon: 'bus-outline' },
              { id: 'live', label: 'Live GPS', icon: 'radio-outline' },
              {
                id: 'moving',
                label: movingCount > 0 ? `Moving (${movingCount})` : `On Route (${matchedCount})`,
                icon: 'speedometer-outline',
              },
            ] as const
          ).map((f) => {
            const active = busFilter === f.id;
            return (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.select();
                  setBusFilter(f.id);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.colors.mint
                      : theme.dark
                        ? 'rgba(14, 25, 21, 0.9)'
                        : 'rgba(255,255,255,0.95)',
                    borderColor: active ? theme.colors.mint : theme.colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={f.icon}
                  size={13}
                  color={active ? theme.colors.onMint : theme.colors.textSecondary}
                />
                <Text
                  style={[
                    theme.typography.micro,
                    {
                      color: active ? theme.colors.onMint : theme.colors.textSecondary,
                      fontWeight: active ? '700' : '600',
                    },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => {
              haptics.select();
              setShowStopsOnMap(!showStopsOnMap);
            }}
            style={[
              styles.filterChip,
              {
                backgroundColor: showStopsOnMap
                  ? theme.dark
                    ? 'rgba(240, 179, 85, 0.2)'
                    : 'rgba(185, 126, 28, 0.14)'
                  : theme.dark
                    ? 'rgba(14, 25, 21, 0.9)'
                    : 'rgba(255,255,255,0.95)',
                borderColor: showStopsOnMap ? theme.colors.amber : theme.colors.border,
              },
            ]}
          >
            <Ionicons
              name={showStopsOnMap ? 'location' : 'location-outline'}
              size={13}
              color={showStopsOnMap ? theme.colors.amber : theme.colors.textMuted}
            />
            <Text
              style={[
                theme.typography.micro,
                { color: showStopsOnMap ? theme.colors.amber : theme.colors.textMuted },
              ]}
            >
              Stops ({visibleStops.length})
            </Text>
          </Pressable>
        </ScrollView>
      </Animated.View>

      {/* Bottom sheet: selected bus/stop live ETA + nearby buses, stops, routes */}
      <BottomSheet snapPoints={[0.4, 0.78]} initialSnap={0} topInset={sheetTopInset}>
        {() => (
          <View style={styles.sheetInner}>
            {/* — Selected Bus Live ETA Card — */}
            {selectedVehicle ? (
              <Animated.View
                entering={FadeInUp.duration(220)}
                style={[
                  styles.selectedCard,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: selectedColor,
                    ...theme.shadow.card,
                  },
                ]}
              >
                <View style={styles.selectedHead}>
                  <View style={[styles.routePill, { backgroundColor: selectedColor }]}>
                    <Text style={styles.routePillText}>
                      {selectedRoute?.shortName ?? selectedVehicle.serviceNumber ?? 'BUS'}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <ServiceTypeBadge
                        serviceType={
                          selectedVehicle.serviceType ??
                          selectedRoute?.serviceType ??
                          selectedDetail?.fare?.serviceType
                        }
                      />
                      <LiveBadge state={selectedVehicle.state} size="sm" />
                    </View>
                    <Text
                      style={[theme.typography.heading, { color: theme.colors.text, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {selectedRoute?.longName ??
                        (selectedDetail?.trip?.headsign
                          ? `Towards ${selectedDetail.trip.headsign}`
                          : selectedVehicle.headsign
                            ? `Towards ${selectedVehicle.headsign}`
                            : 'APSRTC Bus Service')}
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      Bus {selectedVehicle.label}
                      {selectedVehicle.serviceNumber ? ` · Service #${selectedVehicle.serviceNumber}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close bus preview"
                    onPress={() => setSelectedVehicleId(null)}
                    hitSlop={10}
                    style={[styles.closeBtn, { backgroundColor: theme.colors.surfacePressed }]}
                  >
                    <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                {/* Live telemetry row */}
                <View style={[styles.telemetryGrid, { borderColor: theme.colors.border }]}>
                  <TelemetryCell
                    icon="speedometer-outline"
                    label="Speed"
                    value={formatSpeed(selectedVehicle.speed, distanceUnit) ?? '0 km/h'}
                    theme={theme}
                  />
                  <TelemetryCell
                    icon="compass-outline"
                    label="Heading"
                    value={headingLabel(selectedVehicle.bearing)}
                    theme={theme}
                  />
                  <TelemetryCell
                    icon="navigate-outline"
                    label="Distance"
                    value={distanceFrom(location.coords, selectedVehicle, distanceUnit) ?? 'Map'}
                    theme={theme}
                  />
                  <TelemetryCell
                    icon="analytics-outline"
                    label="Progress"
                    value={
                      selectedDetail?.progress != null
                        ? `${Math.round(selectedDetail.progress * 100)}%`
                        : '—'
                    }
                    theme={theme}
                  />
                </View>

                {/* Primary actions directly below telemetry so they stay visible above the tab bar */}
                <View style={styles.selectedActions}>
                  <Pressable
                    onPress={() => openVehicle(selectedVehicle.id)}
                    style={[styles.primaryAction, { backgroundColor: theme.colors.mint }]}
                  >
                    <Ionicons name="navigate" size={15} color={theme.colors.onMint} />
                    <Text style={[theme.typography.label, { color: theme.colors.onMint, fontWeight: '700' }]}>
                      Full Live Track
                    </Text>
                  </Pressable>
                  {selectedRoute ? (
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        router.push(`/route/${selectedRoute.id}`);
                      }}
                      style={[
                        styles.secondaryAction,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    >
                      <Ionicons name="git-branch-outline" size={15} color={theme.colors.text} />
                      <Text style={[theme.typography.label, { color: theme.colors.text }]}>Route</Text>
                    </Pressable>
                  ) : null}
                </View>

                {selectedDetail?.fare ? (
                  <FareSummaryCard fare={selectedDetail.fare} title="Full Route Fare" compact />
                ) : null}

                {/* Next stops + real ETA */}
                <View style={styles.etaSection}>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 1 }]}>
                    UPCOMING STOPS & LIVE ETA
                  </Text>
                  {loadingDetail && !selectedDetail ? (
                    <BusLoader size={48} />
                  ) : selectedDetail && selectedDetail.nextStops.length > 0 ? (
                    selectedDetail.nextStops.slice(0, 3).map((ns, idx) => {
                      const etaEpoch = ns.predictedTime ?? ns.estimateTime ?? ns.scheduledTime ?? null;
                      const isPredicted = ns.source === 'predicted';
                      const isEstimate = ns.source === 'estimate';
                      return (
                        <Pressable
                          key={`${ns.stopId}-${ns.stopSequence}`}
                          onPress={() => openStop(ns.stopId)}
                          style={[
                            styles.etaStopRow,
                            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                          ]}
                        >
                          <View
                            style={[
                              styles.etaBullet,
                              { backgroundColor: idx === 0 ? selectedColor : theme.colors.surfacePressed },
                            ]}
                          />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                              {ns.name ?? ns.stopId}
                            </Text>
                            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                              {isPredicted
                                ? 'Live prediction'
                                : isEstimate
                                  ? 'Distance estimate'
                                  : 'Scheduled'}
                              {ns.delaySeconds != null && Math.abs(ns.delaySeconds) >= 60
                                ? ` · ${ns.delaySeconds > 0 ? '+' : ''}${Math.round(ns.delaySeconds / 60)} min`
                                : ''}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text
                              style={[
                                theme.typography.subheading,
                                { color: isPredicted ? theme.colors.mint : theme.colors.text },
                              ]}
                            >
                              ETA {fmtClock(etaEpoch)}
                            </Text>
                            <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
                              {formatEtaCountdown(etaEpoch)}
                            </Text>
                          </View>
                          {etaEpoch ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Notify me before bus arrives"
                              onPress={(e) => {
                                e.stopPropagation();
                                const remKey = `bus-${selectedVehicle.id}-${ns.stopId}-${ns.stopSequence}`;
                                const exists = reminders.some((r) => r.key === remKey);
                                if (exists) {
                                  haptics.tap();
                                  void cancelArrivalReminder(remKey);
                                } else {
                                  haptics.success();
                                  void scheduleArrivalReminder({
                                    key: remKey,
                                    routeLabel: `Bus ${selectedRoute?.shortName ?? selectedVehicle.label}`,
                                    stopName: ns.name ?? ns.stopId,
                                    etaEpoch,
                                    targetUrl: `/bus/${selectedVehicle.id}`,
                                  });
                                }
                              }}
                              hitSlop={8}
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 10,
                                backgroundColor: reminders.some(
                                  (r) => r.key === `bus-${selectedVehicle.id}-${ns.stopId}-${ns.stopSequence}`,
                                )
                                  ? theme.colors.mintSoft
                                  : theme.colors.surface,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Ionicons
                                name={
                                  reminders.some(
                                    (r) => r.key === `bus-${selectedVehicle.id}-${ns.stopId}-${ns.stopSequence}`,
                                  )
                                    ? 'notifications'
                                    : 'notifications-outline'
                                }
                                size={15}
                                color={
                                  reminders.some(
                                    (r) => r.key === `bus-${selectedVehicle.id}-${ns.stopId}-${ns.stopSequence}`,
                                  )
                                    ? theme.colors.mint
                                    : theme.colors.textMuted
                                }
                              />
                            </Pressable>
                          ) : null}
                        </Pressable>
                      );
                    })
                  ) : (
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted, paddingVertical: 4 }]}>
                      {selectedVehicle.tripMatched
                        ? 'No remaining scheduled stops reported on this trip.'
                        : 'Trip timetable not linked — live GPS coordinates active.'}
                    </Text>
                  )}
                </View>
              </Animated.View>
            ) : null}

            {/* — Selected Stop Live Arrivals Card — */}
            {selectedStopId ? (
              <Animated.View
                entering={FadeInUp.duration(220)}
                style={[
                  styles.selectedCard,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.amber,
                    ...theme.shadow.card,
                  },
                ]}
              >
                <View style={styles.selectedHead}>
                  <View style={[styles.rowIcon, { backgroundColor: 'rgba(240, 179, 85, 0.18)' }]}>
                    <Ionicons name="business" size={18} color={theme.colors.amber} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[theme.typography.heading, { color: theme.colors.text }]} numberOfLines={1}>
                      {selectedStopArrivals?.stop.name ??
                        stops.find((s) => s.id === selectedStopId)?.name ??
                        'Bus Stop'}
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                      {inferStopCategory(
                        selectedStopArrivals?.stop.name ??
                          stops.find((s) => s.id === selectedStopId)?.name ??
                          '',
                      ) === 'bus_stand'
                        ? 'Bus Stand / Hub'
                        : 'Bus Stop'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close stop preview"
                    onPress={() => setSelectedStopId(null)}
                    hitSlop={10}
                    style={[styles.closeBtn, { backgroundColor: theme.colors.surfacePressed }]}
                  >
                    <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                <View style={styles.selectedActions}>
                  <Pressable
                    onPress={() => openStop(selectedStopId)}
                    style={[styles.primaryAction, { backgroundColor: theme.colors.mint }]}
                  >
                    <Ionicons name="time-outline" size={15} color={theme.colors.onMint} />
                    <Text style={[theme.typography.label, { color: theme.colors.onMint, fontWeight: '700' }]}>
                      Full Arrivals Board
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      haptics.tap();
                      const stopName =
                        selectedStopArrivals?.stop.name ??
                        stops.find((s) => s.id === selectedStopId)?.name ??
                        '';
                      router.push({
                        pathname: '/journey',
                        params: { toStopId: selectedStopId, toName: stopName },
                      });
                    }}
                    style={[
                      styles.secondaryAction,
                      { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                    ]}
                  >
                    <Ionicons name="navigate-outline" size={15} color={theme.colors.text} />
                    <Text style={[theme.typography.label, { color: theme.colors.text }]}>Go Here</Text>
                  </Pressable>
                </View>

                {loadingStopArrivals && !selectedStopArrivals ? (
                  <BusLoader size={48} />
                ) : selectedStopArrivals && selectedStopArrivals.arrivals.length > 0 ? (
                  selectedStopArrivals.arrivals.slice(0, 3).map((a, idx) => {
                    const etaEpoch = a.predicted ?? a.estimate ?? a.scheduled;
                    return (
                      <Pressable
                        key={`${a.tripId}-${a.stopSequence}`}
                        onPress={() =>
                          a.liveVehicleId ? openVehicle(a.liveVehicleId) : openStop(selectedStopId)
                        }
                        style={[
                          styles.etaStopRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                        ]}
                      >
                        <View
                          style={[
                            styles.routePillSm,
                            { backgroundColor: routeMap.get(a.routeId)?.color ?? palette.mint500 },
                          ]}
                        >
                          <Text style={styles.routePillSmText}>
                            {a.serviceNumber ?? routeMap.get(a.routeId)?.shortName ?? 'BUS'}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                            {a.headsign}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <ServiceTypeBadge
                              serviceType={a.serviceType ?? routeMap.get(a.routeId)?.serviceType}
                              compact
                            />
                            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                              {a.source === 'predicted'
                                ? 'Live prediction'
                                : a.source === 'estimate'
                                  ? 'Estimate'
                                  : 'Scheduled'}
                            </Text>
                          </View>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text
                            style={[
                              theme.typography.subheading,
                              { color: a.source === 'predicted' ? theme.colors.mint : theme.colors.text },
                            ]}
                          >
                            ETA {fmtClock(etaEpoch)}
                          </Text>
                          <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
                            {formatEtaCountdown(etaEpoch)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })
                ) : (
                  <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                    No upcoming arrivals in the current timetable window.
                  </Text>
                )}
              </Animated.View>
            ) : null}

            {/* — Network pulse + Quick Actions — */}
            {!selectedVehicle && !selectedStopId ? (
              <Text style={[theme.typography.micro, { color: theme.colors.textMuted, textAlign: 'center' }]}>
                Tap any bus or stop pin on the map to see live ETA & set arrival reminders
              </Text>
            ) : null}
            <View style={styles.pulseStrip}>
              <View style={[styles.pulseTile, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <View style={styles.pulseTopRow}>
                  <Ionicons name="bus" size={14} color={theme.colors.mint} />
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                    {vehicles.length}
                  </Text>
                </View>
                <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
                  Live
                </Text>
              </View>
              <View style={[styles.pulseTile, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <View style={styles.pulseTopRow}>
                  <Ionicons name="navigate-circle" size={14} color={theme.colors.sky} />
                  <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                    {movingCount > 0 ? movingCount : matchedCount}
                  </Text>
                </View>
                <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
                  {movingCount > 0 ? 'Moving' : 'On Route'}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  haptics.tap();
                  router.push('/journey');
                }}
                style={({ pressed }) => [
                  styles.pulseTile,
                  { backgroundColor: theme.colors.mintSoft, borderColor: theme.colors.mint },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons name="compass" size={16} color={theme.colors.mint} />
                <Text style={[theme.typography.micro, { color: theme.colors.mint, fontWeight: '700' }]} numberOfLines={1}>
                  Plan Trip
                </Text>
              </Pressable>
            </View>

            {/* — Buses near you — */}
            <View style={styles.sectionHead}>
              <Text style={[theme.typography.heading, { color: theme.colors.text }]}>
                {location.coords ? 'Buses near you' : 'Nearest live buses'}
              </Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Tap to view ETA on map
              </Text>
            </View>
            <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              {location.phase !== 'granted' && nearbyBuses.length === 0 ? (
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
                      No buses match this filter
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      Try switching back to All buses
                    </Text>
                  </View>
                </View>
              ) : (
                nearbyBuses.map((v, i) => {
                  const route = routeMap.get(v.routeId);
                  const tint = route?.color ?? palette.mint500;
                  const speedText = formatSpeed(v.speed, distanceUnit);
                  const dist = distanceFrom(
                    location.coords ?? { latitude: region.latitude, longitude: region.longitude },
                    v,
                    distanceUnit,
                  );
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => selectBus(v)}
                      style={({ pressed }) => [
                        styles.row,
                        i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <View style={[styles.routePillSm, { backgroundColor: tint }]}>
                        <Text style={styles.routePillSmText} numberOfLines={1}>
                          {route?.shortName ?? 'BUS'}
                        </Text>
                      </View>
                      <View style={styles.rowText}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <ServiceTypeBadge
                            serviceType={v.serviceType ?? route?.serviceType ?? 'APSRTC Bus'}
                          />
                          <Text
                            style={[theme.typography.subheading, { color: theme.colors.text, flexShrink: 1 }]}
                            numberOfLines={1}
                          >
                            {v.headsign ? `To ${v.headsign}` : route?.longName || 'In service'}
                          </Text>
                        </View>
                        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                          Bus {v.label} · {headingLabel(v.bearing)}
                          {speedText ? ` · ${speedText}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>{dist ?? ''}</Text>
                        <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>ETA →</Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>

            {/* — Nearby stops & bus stands — */}
            <View style={styles.sectionHead}>
              <Text style={[theme.typography.heading, { color: theme.colors.text }]}>
                {location.coords ? 'Nearby bus stands & stops' : 'Stops in this area'}
              </Text>
              <RefreshButton refreshing={refreshingNearby} onPress={refreshNearby} />
            </View>
            <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              {nearby === null ? (
                <BusLoader size={84} label="Finding nearby stops…" />
              ) : nearby.length === 0 ? (
                <View style={[styles.row, { opacity: 0.75 }]}>
                  <View style={[styles.rowIcon, { backgroundColor: theme.colors.surfacePressed }]}>
                    <Ionicons name="business-outline" size={18} color={theme.colors.textMuted} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[theme.typography.subheading, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      No stops loaded yet
                    </Text>
                    <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                      Pan the map or tap refresh
                    </Text>
                  </View>
                </View>
              ) : (
                nearby.slice(0, 5).map((s, i) => {
                  const cat = inferStopCategory(s.name, s.category);
                  const isHub = cat === 'bus_stand';
                  const walkMin = s.distanceM != null ? Math.max(1, Math.round(s.distanceM / 80)) : null;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => openStop(s.id)}
                      style={({ pressed }) => [
                        styles.row,
                        i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <View
                        style={[
                          styles.rowIcon,
                          { backgroundColor: isHub ? 'rgba(240, 179, 85, 0.16)' : theme.colors.mintSoft },
                        ]}
                      >
                        <Ionicons
                          name={
                            cat === 'railway'
                              ? 'train-outline'
                              : isHub
                                ? 'bus'
                                : 'location-outline'
                          }
                          size={17}
                          color={isHub ? theme.colors.amber : theme.colors.mint}
                        />
                      </View>
                      <View style={styles.rowText}>
                        <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
                          {s.name}
                        </Text>
                        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                          {isHub ? 'Bus Stand · ' : ''}
                          {s.distanceM != null
                            ? `${formatDistance(s.distanceM, distanceUnit)} · ~${walkMin} min walk`
                            : s.code ?? 'Live arrivals'}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                    </Pressable>
                  );
                })
              )}
            </View>

            {/* — Routes rail — */}
            <View style={styles.sectionHead}>
              <Text style={[theme.typography.heading, { color: theme.colors.text }]}>Live Routes</Text>
              {activeRoutes !== null && activeRoutes.length > 0 ? (
                <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>active buses first</Text>
              ) : null}
            </View>
            {activeRoutes === null ? (
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <BusLoader size={64} label="Loading live routes…" />
              </View>
            ) : activeRoutes.length === 0 ? (
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>No routes available yet.</Text>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 9, paddingHorizontal: 2, paddingVertical: 2 }}
              >
                {activeRoutes.map((r) => {
                  const liveCount = liveCountByRoute.get(r.id) ?? 0;
                  return (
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
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <Text style={[theme.typography.subheading, { color: theme.colors.text, flexShrink: 1 }]} numberOfLines={1}>
                            {r.shortName}
                          </Text>
                          {liveCount > 0 ? (
                            <View style={{ backgroundColor: theme.colors.mintSoft, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                              <Text style={[theme.typography.micro, { color: theme.colors.mint, fontSize: 10 }]}>
                                {liveCount} live
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
                          {r.longName || 'Route'}
                        </Text>
                        <ServiceTypeBadge serviceType={r.serviceType} compact />
                      </View>
                    </Pressable>
                  );
                })}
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
                          Route {routeMap.get(j.routeId)?.shortName ?? j.routeId}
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
    </View>
  );
}

function TelemetryCell({
  icon,
  label,
  value,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <View style={styles.telemetryCell}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name={icon} size={12} color={theme.colors.mint} />
        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>{label}</Text>
      </View>
      <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: palette.ink800 },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0 },
  topChrome: { position: 'absolute', left: 0, right: 0, gap: 10 },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  brandDot: { width: 8, height: 8, borderRadius: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    marginHorizontal: 16,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 10,
    paddingRight: 10,
    height: 50,
  },
  searchIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  filterRail: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 2,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  mapControls: {
    position: 'absolute',
    right: 16,
    alignItems: 'center',
    gap: 10,
    zIndex: 10,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetInner: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 112, gap: 14 },
  selectedCard: {
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 14,
    gap: 12,
  },
  selectedHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  routePill: {
    borderRadius: 11,
    minWidth: 50,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routePillText: { color: '#06120C', fontWeight: '800', fontSize: 13 },
  routePillSm: {
    borderRadius: 10,
    minWidth: 46,
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routePillSmText: { color: '#06120C', fontWeight: '800', fontSize: 11 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  telemetryGrid: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    gap: 6,
  },
  telemetryCell: { flex: 1, gap: 2, minWidth: 0 },
  etaSection: { gap: 6 },
  etaStopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  etaBullet: { width: 9, height: 9, borderRadius: 5 },
  selectedActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    paddingVertical: 11,
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  pulseStrip: { flexDirection: 'row', gap: 8 },
  pulseTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
    paddingHorizontal: 6,
    overflow: 'hidden',
  },
  pulseTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 2,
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
    width: 152,
    paddingLeft: 0,
  },
  routeAccent: { width: 5, alignSelf: 'stretch' },
  routeCardText: { flex: 1, gap: 1, paddingHorizontal: 10, paddingVertical: 11, minWidth: 0 },
});
