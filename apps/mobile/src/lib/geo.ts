/** Small geo helpers shared across screens. */

export function haversineMeters(
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const COMPASS = [
  'north',
  'north-east',
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
] as const;

/** Human compass direction for a bearing in degrees. */
export function headingLabel(bearing: number): string {
  const b = ((bearing % 360) + 360) % 360;
  return COMPASS[Math.round(b / 45) % 8] ?? 'north';
}

/** 56px glyph for the compass direction (Ionicons name), for chips. */
export function headingIcon(bearing: number): 'arrow-up' | 'arrow-up' | 'arrow-forward' | 'arrow-down' | 'arrow-back' {
  const b = ((bearing % 360) + 360) % 360;
  if (b < 45 || b >= 315) return 'arrow-up';
  if (b < 135) return 'arrow-forward';
  if (b < 225) return 'arrow-down';
  return 'arrow-back';
}

import type { StopCategory } from '../models/transit';

export function formatDistance(meters: number, unit: 'metric' | 'imperial' = 'metric'): string {
  if (unit === 'imperial') {
    const miles = meters / 1609.344;
    if (miles < 0.2) {
      const feet = Math.round((meters * 3.28084) / 50) * 50;
      return `${Math.max(50, feet)} ft`;
    }
    return `${miles.toFixed(1)} mi`;
  }
  if (meters < 950) return `${Math.round(meters / 50) * 50} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatSpeed(metersPerSecond: number | undefined, unit: 'metric' | 'imperial' = 'metric'): string | null {
  if (metersPerSecond === undefined || Number.isNaN(metersPerSecond)) return null;
  if (unit === 'imperial') {
    return `${Math.round(metersPerSecond * 2.23694)} mph`;
  }
  return `${Math.round(metersPerSecond * 3.6)} km/h`;
}

export function formatEtaCountdown(epochSeconds: number | null | undefined, nowSeconds = Date.now() / 1000): string {
  if (!epochSeconds) return '—';
  const diffMin = Math.round((epochSeconds - nowSeconds) / 60);
  if (diffMin <= 0) return 'Due now';
  if (diffMin < 60) return `in ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `in ${h}h ${m}m` : `in ${h}h`;
}

export function inferStopCategory(name: string, provided?: StopCategory): StopCategory {
  if (provided) return provided;
  const low = name.toLowerCase();
  const words = low.replace(/-/g, ' ').split(/\s+/);
  if (
    low.includes('bus stand') ||
    low.includes('busstand') ||
    low.includes('bustand') ||
    low.includes('bus station') ||
    low.includes('pnbs') ||
    low.includes('mgbs') ||
    low.includes('cbs') ||
    low.includes('o b s') ||
    low.includes('terminal') ||
    low.includes('hi-tech') ||
    low.includes('depot') ||
    words.includes('bs')
  ) {
    return 'bus_stand';
  }
  if (low.includes('railway') || words.includes('rly')) return 'railway';
  if (low.includes('airport') || words.includes('rgia')) return 'airport';
  return 'stop';
}
