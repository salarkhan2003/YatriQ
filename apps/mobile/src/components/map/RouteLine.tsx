import React, { useId, useMemo } from 'react';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

/** [[lat, lon], ...] road geometry from the network map. */
export type Shape = [number, number][];

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/./g, (c) => c + c) : clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Highlighted route corridor: soft glow underlay + crisp main stroke.
 */
export function RouteLine({ shape, color }: { shape: Shape; color: string }) {
  const rawId = useId();
  const sourceId = `route-line-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features:
        shape.length >= 2
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: shape.map(([lat, lon]) => [lon, lat]),
                },
              },
            ]
          : [],
    }),
    [shape],
  );

  if (shape.length < 2) return null;

  return (
    <GeoJSONSource id={sourceId} data={data}>
      <Layer
        id={`${sourceId}-glow`}
        type="line"
        paint={{ 'line-color': withAlpha(color, 0.3), 'line-width': 13 }}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      />
      <Layer
        id={`${sourceId}-base`}
        type="line"
        paint={{ 'line-color': 'rgba(11, 21, 18, 0.85)', 'line-width': 8 }}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      />
      <Layer
        id={`${sourceId}-main`}
        type="line"
        paint={{ 'line-color': color, 'line-width': 4.5 }}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
      />
    </GeoJSONSource>
  );
}
