import type { LngLatBounds, StyleSpecification, ViewState } from '@maplibre/maplibre-react-native';

import type { MapStyleMode } from '../../store/settings';

export interface Region {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

const OPENFREEMAP_LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';
const OPENFREEMAP_BRIGHT = 'https://tiles.openfreemap.org/styles/bright';
const OPENFREEMAP_DARK = 'https://tiles.openfreemap.org/styles/dark';

const SATELLITE_RASTER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    {
      id: 'esri-world-imagery-layer',
      type: 'raster',
      source: 'esri-world-imagery',
    },
  ],
};

/**
 * Returns a 100% free, keyless MapLibre style (OpenFreeMap OSM vector tiles
 * for map/hybrid and Esri World Imagery raster tiles for satellite).
 */
export function mapStyleFor(mapType: MapStyleMode, dark: boolean): string | StyleSpecification {
  if (mapType === 'satellite') return SATELLITE_RASTER_STYLE;
  if (mapType === 'hybrid') return OPENFREEMAP_BRIGHT;
  return dark ? OPENFREEMAP_DARK : OPENFREEMAP_LIBERTY;
}

export function regionFromViewState(vs: Pick<ViewState, 'center' | 'bounds'>): Region {
  const [west, south, east, north] = vs.bounds;
  return {
    latitude: vs.center[1],
    longitude: vs.center[0],
    latitudeDelta: Math.max(0.002, north - south),
    longitudeDelta: Math.max(0.002, east - west),
  };
}

/** Bounding box `[west, south, east, north]` for `[lat, lon][]` points. */
export function boundsFromPoints(points: [number, number][]): LngLatBounds {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const [lat, lon] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  return [minLon, minLat, maxLon, maxLat];
}
