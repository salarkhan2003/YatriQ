import React, { useMemo } from 'react';
import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';

import busAmber from '../../../assets/markers/bus-amber.png';
import busCoral from '../../../assets/markers/bus-coral.png';
import busMint from '../../../assets/markers/bus-mint.png';
import busSelected from '../../../assets/markers/bus-selected.png';
import busSky from '../../../assets/markers/bus-sky.png';
import busSlate from '../../../assets/markers/bus-slate.png';
import busViolet from '../../../assets/markers/bus-violet.png';
import stopDestination from '../../../assets/markers/stop-destination.png';
import stopHub from '../../../assets/markers/stop-hub.png';
import stopOrigin from '../../../assets/markers/stop-origin.png';
import stopPassed from '../../../assets/markers/stop-passed.png';
import stopRegular from '../../../assets/markers/stop-regular.png';
import stopSelected from '../../../assets/markers/stop-selected.png';
import { formatDistance, haversineMeters, inferStopCategory } from '../../lib/geo';
import type { TransitStop, Vehicle } from '../../models/transit';

const MARKER_IMAGES = {
  'bus-amber': busAmber,
  'bus-coral': busCoral,
  'bus-mint': busMint,
  'bus-selected': busSelected,
  'bus-sky': busSky,
  'bus-slate': busSlate,
  'bus-violet': busViolet,
  'stop-destination': stopDestination,
  'stop-hub': stopHub,
  'stop-origin': stopOrigin,
  'stop-passed': stopPassed,
  'stop-regular': stopRegular,
  'stop-selected': stopSelected,
} as const;

type MarkerIconName = keyof typeof MARKER_IMAGES;

/** Mix a hex colour toward white (pct>0) or black (pct<0). */
export function shade(hex: string, pct: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const t = pct < 0 ? 0 : 255;
  const p = Math.abs(pct);
  const mix = (c: number) => Math.round((t - c) * p + c);
  return `#${(0x1000000 + (mix(r) << 16) + (mix(g) << 8) + mix(b)).toString(16).slice(1)}`;
}

function busIconForColor(hex: string, state: Vehicle['state'], isSelected: boolean): MarkerIconName {
  if (isSelected) return 'bus-selected';
  if (state === 'stale') return 'bus-slate';
  const c = (hex || '').toUpperCase();
  if (c.includes('5BB8') || c.includes('8FC7') || c.includes('7CC4')) return 'bus-sky';
  if (c.includes('F0B3')) return 'bus-amber';
  if (c.includes('C9A6') || c.includes('B79B')) return 'bus-violet';
  if (c.includes('F083')) return 'bus-coral';
  return 'bus-mint';
}

function stopIconForPin(
  stop: Pick<TransitStop, 'name' | 'category'>,
  selected: boolean,
  role?: 'origin' | 'middle' | 'destination',
  passed = false,
): { icon: MarkerIconName; sortKey: number } {
  const category = inferStopCategory(stop.name, stop.category);
  const isHub = category === 'bus_stand' || category === 'railway';
  const isEndpoint = role === 'origin' || role === 'destination';

  const icon: MarkerIconName =
    role === 'origin'
      ? 'stop-origin'
      : role === 'destination'
        ? 'stop-destination'
        : passed && !selected
          ? 'stop-passed'
          : selected
            ? 'stop-selected'
            : isHub
              ? 'stop-hub'
              : 'stop-regular';

  const sortKey = isEndpoint ? 600 : selected ? 500 : isHub ? 15 : 8;
  return { icon, sortKey };
}

/** Registers high-DPI bus & stop pin PNGs into the active MapLibre style. */
export function MapMarkerImages() {
  return <Images images={MARKER_IMAGES} />;
}

export interface BusPinItem {
  vehicle: Vehicle;
  color: string;
  selected?: boolean;
}

/** GPU-rendered MapLibre symbol layer for live buses. */
export function BusPinsLayer({
  idPrefix,
  items,
  onPress,
}: {
  idPrefix: string;
  items: BusPinItem[];
  onPress?: (vehicleId: string) => void;
}) {
  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: items.map(({ vehicle, color, selected = false }) => ({
        type: 'Feature',
        id: vehicle.id,
        properties: {
          id: vehicle.id,
          icon: busIconForColor(color, vehicle.state, selected),
          sortKey: selected ? 999 : 25,
        },
        geometry: {
          type: 'Point',
          coordinates: [vehicle.longitude, vehicle.latitude],
        },
      })),
    }),
    [items],
  );

  return (
    <GeoJSONSource
      id={`${idPrefix}-source`}
      data={data}
      onPress={
        onPress
          ? (e) => {
              e.stopPropagation();
              const id = e.nativeEvent.features[0]?.properties?.id;
              if (typeof id === 'string') onPress(id);
            }
          : undefined
      }
    >
      <Layer
        id={`${idPrefix}-layer`}
        type="symbol"
        layout={{
          'icon-image': ['get', 'icon'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'sortKey'],
        }}
      />
    </GeoJSONSource>
  );
}

export interface StopPinItem {
  stop: Pick<TransitStop, 'id' | 'name' | 'latitude' | 'longitude' | 'category'>;
  selected?: boolean;
  role?: 'origin' | 'middle' | 'destination';
  passed?: boolean;
}

/** GPU-rendered MapLibre symbol layer for stops and bus stands. */
export function StopPinsLayer({
  idPrefix,
  stops,
  onPress,
}: {
  idPrefix: string;
  stops: StopPinItem[];
  onPress?: (stopId: string) => void;
}) {
  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: stops.map(({ stop, selected = false, role, passed = false }) => {
        const { icon, sortKey } = stopIconForPin(stop, selected, role, passed);
        return {
          type: 'Feature',
          id: stop.id,
          properties: {
            id: stop.id,
            icon,
            sortKey,
          },
          geometry: {
            type: 'Point',
            coordinates: [stop.longitude, stop.latitude],
          },
        };
      }),
    }),
    [stops],
  );

  return (
    <GeoJSONSource
      id={`${idPrefix}-source`}
      data={data}
      onPress={
        onPress
          ? (e) => {
              e.stopPropagation();
              const id = e.nativeEvent.features[0]?.properties?.id;
              if (typeof id === 'string') onPress(id);
            }
          : undefined
      }
    >
      <Layer
        id={`${idPrefix}-layer`}
        type="symbol"
        layout={{
          'icon-image': ['get', 'icon'],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'sortKey'],
        }}
      />
    </GeoJSONSource>
  );
}

/** "950 m away" helper for nearby-bus tiles. */
export function distanceFrom(
  from: { latitude: number; longitude: number } | null,
  to: { latitude: number; longitude: number },
  unit: 'metric' | 'imperial' = 'metric',
): string | null {
  if (!from) return null;
  return formatDistance(haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude), unit);
}
