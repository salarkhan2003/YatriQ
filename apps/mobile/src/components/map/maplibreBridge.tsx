import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  StyleSheet,
  Text,
  TurboModuleRegistry,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { WebView as WebViewType, WebViewMessageEvent } from 'react-native-webview';
import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';

/**
 * True for all native dev/release APK builds (where MapLibre is compiled in).
 * False only inside Expo Go (StoreClient) when MLRNCameraModule is absent,
 * where we render an interactive Leaflet + OpenStreetMap WebView fallback so
 * maps, pins, routes, and all transit/fare screens work in Expo Go too.
 */
const isExpoGo =
  Constants?.appOwnership === 'expo' ||
  Constants?.executionEnvironment === ExecutionEnvironment?.StoreClient;

export const HAS_MAPLIBRE =
  !isExpoGo || TurboModuleRegistry.get('MLRNCameraModule') != null;

type MapLibreModule = typeof import('@maplibre/maplibre-react-native');

let mod: MapLibreModule | null = null;
if (HAS_MAPLIBRE) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('@maplibre/maplibre-react-native') as MapLibreModule;
  } catch {
    mod = null;
  }
}

// Only require react-native-webview lazily in Expo Go (when MapLibre is absent).
// Native release APKs must NEVER evaluate react-native-webview at startup in case
// the package was not compiled into the native PackageList.
let LazyWebView: typeof WebViewType | null = null;
if (!mod) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    LazyWebView = (require('react-native-webview') as { WebView: typeof WebViewType }).WebView;
  } catch {
    LazyWebView = null;
  }
}

interface LeafletContextValue {
  inject: (js: string) => void;
  registerPress: (sourceId: string, handler?: (e: { features: unknown[] }) => void) => void;
}

const LeafletContext = createContext<LeafletContextValue | null>(null);

const LEAFLET_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f1b16; }
    .leaflet-control-attribution { font-size: 9px; opacity: 0.7; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: false }).setView([16.5062, 80.6480], 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    var sources = {};
    window.__yatriqSetSource = function(id, geojson) {
      if (sources[id]) { map.removeLayer(sources[id]); delete sources[id]; }
      if (!geojson || !geojson.features || geojson.features.length === 0) return;
      var layer = L.geoJSON(geojson, {
        style: function(feature) {
          return { color: '#3FC98F', weight: 4, opacity: 0.85 };
        },
        pointToLayer: function(feature, latlng) {
          var isBus = (id || '').indexOf('bus') !== -1 || (feature.properties && feature.properties.icon && String(feature.properties.icon).indexOf('bus') !== -1);
          var isSelected = feature.properties && feature.properties.selected;
          return L.circleMarker(latlng, {
            radius: isBus ? (isSelected ? 8 : 6) : 5,
            color: '#ffffff',
            weight: 1.5,
            fillColor: isBus ? (isSelected ? '#F0B355' : '#3FC98F') : '#5BB8E8',
            fillOpacity: 0.95
          });
        },
        onEachFeature: function(feature, lyr) {
          lyr.on('click', function() {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ sourceId: id, feature: feature }));
            }
          });
        }
      }).addTo(map);
      sources[id] = layer;
    };
    window.__yatriqSetView = function(lon, lat, zoom) {
      if (typeof lat === 'number' && typeof lon === 'number') {
        map.setView([lat, lon], typeof zoom === 'number' ? zoom : map.getZoom());
      }
    };
    window.__yatriqFitBounds = function(ne, sw) {
      if (ne && sw) {
        map.fitBounds([[sw[1], sw[0]], [ne[1], ne[0]]], { padding: [36, 36] });
      }
    };
  </script>
</body>
</html>`;

interface FallbackMapProps {
  style?: StyleProp<ViewStyle>;
  onDidFinishLoadingMap?: () => void;
  children?: React.ReactNode;
}

const FallbackMap = forwardRef<MapRef, FallbackMapProps>(function FallbackMap(
  { style, onDidFinishLoadingMap, children },
  ref,
) {
  const webRef = useRef<WebViewType>(null);
  const readyRef = useRef(false);
  const pendingJsRef = useRef<string[]>([]);
  const pressHandlersRef = useRef<Map<string, (e: { features: unknown[] }) => void>>(new Map());

  useImperativeHandle(
    ref,
    () =>
      ({
        getCenter: async () => [80.648, 16.5062],
        getZoom: async () => 12,
      }) as unknown as MapRef,
    [],
  );

  const inject = useCallback((js: string) => {
    if (readyRef.current && webRef.current) {
      webRef.current.injectJavaScript(`${js};true;`);
    } else {
      pendingJsRef.current.push(js);
    }
  }, []);

  const registerPress = useCallback(
    (sourceId: string, handler?: (e: { features: unknown[] }) => void) => {
      if (handler) pressHandlersRef.current.set(sourceId, handler);
      else pressHandlersRef.current.delete(sourceId);
    },
    [],
  );

  const ctxValue = useMemo<LeafletContextValue>(
    () => ({ inject, registerPress }),
    [inject, registerPress],
  );

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        sourceId?: string;
        feature?: unknown;
      };
      if (payload.sourceId && payload.feature) {
        pressHandlersRef.current.get(payload.sourceId)?.({ features: [payload.feature] });
      }
    } catch {
      // ignore malformed messages
    }
  }, []);

  useEffect(() => {
    if (!LazyWebView) {
      onDidFinishLoadingMap?.();
    }
  }, [onDidFinishLoadingMap]);

  return (
    <LeafletContext.Provider value={ctxValue}>
      <View style={[styles.fallbackWrap, style]}>
        {LazyWebView ? (
          <LazyWebView
            ref={webRef}
            originWhitelist={['*']}
            source={{ html: LEAFLET_HTML }}
            style={StyleSheet.absoluteFill}
            javaScriptEnabled
            domStorageEnabled
            onLoadEnd={() => {
              readyRef.current = true;
              for (const js of pendingJsRef.current) {
                webRef.current?.injectJavaScript(`${js};true;`);
              }
              pendingJsRef.current = [];
              onDidFinishLoadingMap?.();
            }}
            onMessage={handleMessage}
          />
        ) : (
          <View style={styles.noMapNotice}>
            <Text style={styles.noMapText}>Map unavailable in this runtime</Text>
          </View>
        )}
        {children}
      </View>
    </LeafletContext.Provider>
  );
});

interface FallbackCameraProps {
  initialViewState?: {
    center?: [number, number];
    zoom?: number;
    bounds?: { ne: [number, number]; sw: [number, number] };
  };
  defaultSettings?: {
    centerCoordinate?: [number, number];
    zoomLevel?: number;
  };
}

const FallbackCamera = forwardRef<CameraRef, FallbackCameraProps>(function FallbackCamera(
  props,
  ref,
) {
  const ctx = useContext(LeafletContext);
  const didInitRef = useRef(false);

  useEffect(() => {
    if (!ctx || didInitRef.current) return;
    didInitRef.current = true;
    const iv = props.initialViewState;
    if (iv?.bounds) {
      ctx.inject(
        `window.__yatriqFitBounds(${JSON.stringify(iv.bounds.ne)}, ${JSON.stringify(iv.bounds.sw)})`,
      );
    } else if (iv?.center) {
      ctx.inject(
        `window.__yatriqSetView(${iv.center[0]}, ${iv.center[1]}, ${iv.zoom ?? 12})`,
      );
    } else if (props.defaultSettings?.centerCoordinate) {
      const [lon, lat] = props.defaultSettings.centerCoordinate;
      ctx.inject(
        `window.__yatriqSetView(${lon}, ${lat}, ${props.defaultSettings.zoomLevel ?? 12})`,
      );
    }
  }, [ctx, props.initialViewState, props.defaultSettings]);

  useImperativeHandle(
    ref,
    () =>
      ({
        setCamera: (opts: { centerCoordinate?: [number, number]; zoomLevel?: number }) => {
          if (ctx && opts?.centerCoordinate) {
            ctx.inject(
              `window.__yatriqSetView(${opts.centerCoordinate[0]}, ${opts.centerCoordinate[1]}, ${opts.zoomLevel ?? 'null'})`,
            );
          }
        },
        easeTo: (opts: { center?: [number, number]; zoom?: number }) => {
          if (ctx && opts?.center) {
            ctx.inject(
              `window.__yatriqSetView(${opts.center[0]}, ${opts.center[1]}, ${opts.zoom ?? 'null'})`,
            );
          }
        },
        flyTo: (center: [number, number]) => {
          if (ctx && Array.isArray(center)) {
            ctx.inject(`window.__yatriqSetView(${center[0]}, ${center[1]}, null)`);
          }
        },
        moveTo: (center: [number, number]) => {
          if (ctx && Array.isArray(center)) {
            ctx.inject(`window.__yatriqSetView(${center[0]}, ${center[1]}, null)`);
          }
        },
        zoomTo: (zoom: number) => {
          if (ctx && typeof zoom === 'number') {
            ctx.inject(`if(window.map) window.map.setZoom(${zoom})`);
          }
        },
        fitBounds: (ne: [number, number], sw: [number, number]) => {
          if (ctx && ne && sw) {
            ctx.inject(`window.__yatriqFitBounds(${JSON.stringify(ne)}, ${JSON.stringify(sw)})`);
          }
        },
      }) as unknown as CameraRef,
    [ctx],
  );
  return null;
});

function FallbackGeoJSONSource({
  id,
  data,
  onPress,
}: {
  id: string;
  data: unknown;
  onPress?: (e: { features: unknown[] }) => void;
}) {
  const ctx = useContext(LeafletContext);

  useEffect(() => {
    if (!ctx) return;
    ctx.registerPress(id, onPress);
    return () => ctx.registerPress(id, undefined);
  }, [ctx, id, onPress]);

  useEffect(() => {
    if (!ctx) return;
    ctx.inject(`window.__yatriqSetSource(${JSON.stringify(id)}, ${JSON.stringify(data)})`);
  }, [ctx, id, data]);

  return null;
}

function FallbackNull(): null {
  return null;
}

export const MapLibreMap: MapLibreModule['Map'] = mod
  ? mod.Map
  : (FallbackMap as unknown as MapLibreModule['Map']);

export const Camera: MapLibreModule['Camera'] = mod
  ? mod.Camera
  : (FallbackCamera as unknown as MapLibreModule['Camera']);

export const UserLocation: MapLibreModule['UserLocation'] = mod
  ? mod.UserLocation
  : (FallbackNull as unknown as MapLibreModule['UserLocation']);

export const GeoJSONSource: MapLibreModule['GeoJSONSource'] = mod
  ? mod.GeoJSONSource
  : (FallbackGeoJSONSource as unknown as MapLibreModule['GeoJSONSource']);

export const Images: MapLibreModule['Images'] = mod
  ? mod.Images
  : (FallbackNull as unknown as MapLibreModule['Images']);

export const Layer: MapLibreModule['Layer'] = mod
  ? mod.Layer
  : (FallbackNull as unknown as MapLibreModule['Layer']);

const styles = StyleSheet.create({
  fallbackWrap: {
    flex: 1,
    backgroundColor: '#101C17',
  },
  noMapNotice: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noMapText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 12,
  },
});
