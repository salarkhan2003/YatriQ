import React from 'react';
import { Polyline } from 'react-native-maps';

/** [[lat, lon], ...] road geometry from the network map. */
export type Shape = [number, number][];

/**
 * Highlighted route corridor: soft glow underlay + crisp main stroke,
 * matching the emphasised route style on the reference map.
 */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function RouteLine({ shape, color }: { shape: Shape; color: string }) {
  if (shape.length < 2) return null;
  const coords = shape.map(([lat, lon]) => ({ latitude: lat, longitude: lon }));
  return (
    <>
      {/* glow */}
      <Polyline coordinates={coords} strokeColor={withAlpha(color, 0.3)} strokeWidth={13} lineCap="round" lineJoin="round" />
      {/* corridor base */}
      <Polyline coordinates={coords} strokeColor="rgba(11, 21, 18, 0.85)" strokeWidth={8} lineCap="round" lineJoin="round" />
      {/* main stroke */}
      <Polyline coordinates={coords} strokeColor={color} strokeWidth={4.5} lineCap="round" lineJoin="round" />
    </>
  );
}
