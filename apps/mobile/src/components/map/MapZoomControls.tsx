import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type MapView from 'react-native-maps';

import { useTheme } from '../../theme/ThemeProvider';

/**
 * Floating +/− zoom buttons for any MapView. Works via the camera API so it
 * behaves identically on the home, route and bus maps. When `inline` is true,
 * renders as a flow-positioned stack for combining with other map controls.
 */
export function MapZoomControls({
  mapRef,
  bottomOffset = 24,
  topOffset,
  inline = false,
}: {
  mapRef: React.RefObject<MapView | null>;
  bottomOffset?: number;
  topOffset?: number;
  inline?: boolean;
}) {
  const theme = useTheme();

  const step = async (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const camera = await map.getCamera();
      await map.animateCamera({ ...camera, zoom: Math.max(3, Math.min(21, (camera.zoom ?? 14) + delta)) }, { duration: 220 });
    } catch {
      // camera API unavailable on this platform build — ignore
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
