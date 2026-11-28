import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';

import { useTheme } from '../../theme/ThemeProvider';

/**
 * Floating +/− zoom buttons for any MapLibre Map/Camera pair.
 */
export function MapZoomControls({
  mapRef,
  cameraRef,
  bottomOffset = 24,
  topOffset,
  inline = false,
}: {
  mapRef: React.RefObject<MapRef | null>;
  cameraRef: React.RefObject<CameraRef | null>;
  bottomOffset?: number;
  topOffset?: number;
  inline?: boolean;
}) {
  const theme = useTheme();

  const step = async (delta: number) => {
    const map = mapRef.current;
    const camera = cameraRef.current;
    if (!map || !camera) return;
    try {
      const zoom = await map.getZoom();
      camera.zoomTo(Math.max(3, Math.min(20, zoom + delta)), { duration: 220 });
    } catch {
      // camera API unavailable before map finishes layout — ignore
    }
  };

  const positioner = inline ? undefined : topOffset !== undefined ? { top: topOffset } : { bottom: bottomOffset };
  const bg = theme.dark ? 'rgba(16,28,23,0.94)' : 'rgba(255,255,255,0.97)';

  return (
    <View style={[inline ? styles.inlineWrap : styles.wrap, positioner, !inline && theme.shadow.card]} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zoom in"
        onPress={() => void step(1)}
        style={({ pressed }) => [styles.btn, { backgroundColor: bg, borderColor: theme.colors.border }, pressed && { opacity: 0.75 }]}
      >
        <Text style={[styles.glyph, { color: theme.colors.text }]}>+</Text>
      </Pressable>
      <View style={{ height: 8 }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zoom out"
        onPress={() => void step(-1)}
        style={({ pressed }) => [styles.btn, { backgroundColor: bg, borderColor: theme.colors.border }, pressed && { opacity: 0.75 }]}
      >
        <Text style={[styles.glyph, { color: theme.colors.text }]}>−</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 18, alignItems: 'center' },
  inlineWrap: { alignItems: 'center' },
  btn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 20, fontWeight: '700', lineHeight: 24 },
});
