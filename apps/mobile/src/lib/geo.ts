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

export function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.round(meters / 50) * 50} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
