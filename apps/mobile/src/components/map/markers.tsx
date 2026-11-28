import React from 'react';
import { Marker } from 'react-native-maps';

import busAmber from '../../../assets/markers/bus-amber.png';
import busCoral from '../../../assets/markers/bus-coral.png';
import busMint from '../../../assets/markers/bus-mint.png';
import busSelected from '../../../assets/markers/bus-selected.png';
import busSky from '../../../assets/markers/bus-sky.png';
import busSlate from '../../../assets/markers/bus-slate.png';
import busViolet from '../../../assets/markers/bus-violet.png';
import dirArrowSelected from '../../../assets/markers/dir-arrow-selected.png';
import dirArrow from '../../../assets/markers/dir-arrow.png';
import stopDestination from '../../../assets/markers/stop-destination.png';
import stopHub from '../../../assets/markers/stop-hub.png';
import stopOrigin from '../../../assets/markers/stop-origin.png';
import stopPassed from '../../../assets/markers/stop-passed.png';
import stopRegular from '../../../assets/markers/stop-regular.png';
import stopSelected from '../../../assets/markers/stop-selected.png';
import { formatDistance, haversineMeters, inferStopCategory } from '../../lib/geo';
import type { TransitStop, Vehicle } from '../../models/transit';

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

function busPinForColor(hex: string, state: Vehicle['state'], isSelected: boolean): number {
  if (isSelected) return busSelected;
  if (state === 'stale') return busSlate;
  const c = (hex || '').toUpperCase();
  if (c.includes('5BB8') || c.includes('8FC7') || c.includes('7CC4')) return busSky;
  if (c.includes('F0B3')) return busAmber;
  if (c.includes('C9A6') || c.includes('B79B')) return busViolet;
  if (c.includes('F083')) return busCoral;
  return busMint;
}

/**
 * Live vehicle marker rendered using native high-DPI teardrop PNG assets
 * (`Marker.image`) paired with a flat bearing-rotated direction arrow PNG.
 * Bypassing Fabric View snapshots completely prevents clipped or blank markers
 * on Google Maps Android.
 */
export function BusMarker({
  vehicle,
  color,
  routeCode: _routeCode,
  selected = false,
  alwaysTrack = false,
  onPress,
}: {
  vehicle: Vehicle;
  color: string;
  routeCode?: string;
  selected?: boolean;
  alwaysTrack?: boolean;
  onPress?: () => void;
}) {
  const isHighlighted = selected || alwaysTrack;
  const pinImage = busPinForColor(color, vehicle.state, isHighlighted);
  const bearing = ((vehicle.bearing % 360) + 360) % 360;

  return (
    <>
      {/* Highlighted directional radar cone & chevron rotated along vehicle heading */}
      <Marker
        coordinate={{ latitude: vehicle.latitude, longitude: vehicle.longitude }}
        image={isHighlighted ? dirArrowSelected : dirArrow}
        rotation={bearing}
        flat
        anchor={{ x: 0.5, y: 0.5 }}
        zIndex={isHighlighted ? 995 : 22}
        tracksViewChanges={false}
        onPress={(e) => {
          e.stopPropagation?.();
          onPress?.();
        }}
      />
      {/* Upright teardrop bus pin */}
      <Marker
        coordinate={{ latitude: vehicle.latitude, longitude: vehicle.longitude }}
        image={pinImage}
        anchor={{ x: 0.5, y: 0.94 }}
        zIndex={isHighlighted ? 999 : 25}
        tracksViewChanges={false}
        onPress={(e) => {
          e.stopPropagation?.();
          onPress?.();
        }}
      />
    </>
  );
}

/**
 * High-contrast transit stop pin rendered natively via PNG bitmaps (no clipping).
 */
export function StopMarker({
  stop,
  selected = false,
  role,
  passed = false,
  onPress,
}: {
  stop: TransitStop;
  selected?: boolean;
  role?: 'origin' | 'middle' | 'destination';
  passed?: boolean;
  onPress?: () => void;
}) {
  const category = inferStopCategory(stop.name, stop.category);
  const isHub = category === 'bus_stand' || category === 'railway';
  const isEndpoint = role === 'origin' || role === 'destination';

  const pinImage: number =
    role === 'origin'
      ? stopOrigin
      : role === 'destination'
        ? stopDestination
        : passed && !selected
          ? stopPassed
          : selected
            ? stopSelected
            : isHub
              ? stopHub
              : stopRegular;

  return (
    <Marker
      coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
      image={pinImage}
      anchor={passed && role === 'middle' ? { x: 0.5, y: 0.5 } : { x: 0.5, y: 0.94 }}
      zIndex={isEndpoint ? 600 : selected ? 500 : isHub ? 15 : 8}
      tracksViewChanges={false}
      onPress={(e) => {
        e.stopPropagation?.();
        onPress?.();
      }}
    />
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
