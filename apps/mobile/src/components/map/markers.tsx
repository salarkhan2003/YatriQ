import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Callout, Marker } from 'react-native-maps';
import { LinearGradient } from 'expo-linear-gradient';

import type { TransitStop, Vehicle } from '../../models/transit';
import { formatDistance, haversineMeters, headingLabel } from '../../lib/geo';
import { useTheme } from '../../theme/ThemeProvider';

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

/**
 * Live vehicle marker: route-tinted rounded badge with a white bus pictogram
 * (classic transit-map look) built from plain native views — no SVG — so the
 * marker renders completely every time. A bearing needle above the badge
 * shows the direction of travel; the badge re-renders once when the bearing
 * bucket changes, then freezes for performance.
 */
export function BusMarker({
  vehicle,
  color,
  onPress,
}: {
  vehicle: Vehicle;
  color: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const bucket = Math.round((((vehicle.bearing % 360) + 360) % 360) / 30) * 30;
  const prevBucket = useRef<number | null>(null);
  const [hot, setHot] = useState(true);
  useEffect(() => {
    if (prevBucket.current !== bucket) {
      prevBucket.current = bucket;
      setHot(true);
      const t = setTimeout(() => setHot(false), 400);
      return () => clearTimeout(t);
    }
  }, [bucket]);

  const base = color || '#3FC98F';
  const dark = shade(base, -0.45);
  const needleTint = theme.dark ? '#6FE3B2' : '#2AA876';

  return (
    <Marker
      coordinate={{ latitude: vehicle.latitude, longitude: vehicle.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      onPress={onPress}
      tracksViewChanges={hot}
      flat
    >
      <View style={{ width: 48, height: 64, alignItems: 'center', justifyContent: 'flex-end' }}>
        {/* bearing needle — spins in place above the badge */}
        <View
          style={{
            position: 'absolute',
            top: 1,
            width: 14,
            height: 14,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ rotate: `${bucket}deg` }],
          }}
        >
          <View
            style={{
              width: 0,
              height: 0,
              borderLeftWidth: 5.5,
              borderRightWidth: 5.5,
              borderBottomWidth: 8,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderBottomColor: needleTint,
            }}
          />
        </View>

        {/* badge */}
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 14,
            overflow: 'hidden',
            marginBottom: 9,
            backgroundColor: base,
            borderWidth: 2,
            borderColor: '#FFFFFF',
            shadowColor: '#000',
            shadowOpacity: 0.3,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: 2 },
            elevation: 5,
          }}
        >
          {/* gradient depth */}
          <LinearGradient
            colors={[shade(base, 0.22), base, dark]}
            style={{ ...StyleSheet.absoluteFillObject }}
          />
          {/* glass highlight */}
          <View
            style={{
              position: 'absolute',
              top: 3,
              left: 3,
              right: 3,
              height: 16,
              borderRadius: 11,
              backgroundColor: '#FFFFFF',
              opacity: 0.18,
            }}
          />
          {/* bus pictogram (side view) */}
          <View
            style={{
              position: 'absolute',
              top: 16,
              left: 9,
              width: 28,
              height: 14,
              borderRadius: 3.5,
              backgroundColor: '#FFFFFF',
            }}
          >
            <View style={styles.windowRow}>
              <View style={[styles.window, { backgroundColor: dark }]} />
              <View style={[styles.window, { backgroundColor: dark }]} />
              <View style={[styles.window, { backgroundColor: dark }]} />
            </View>
            <View
              style={{
                position: 'absolute',
                bottom: 2,
                left: 0,
                right: 0,
                height: 2.5,
                backgroundColor: dark,
                opacity: 0.3,
              }}
            />
          </View>
          {/* wheels */}
          <View style={[styles.wheel, { left: 12 }]}>
            <View style={[styles.hub, { backgroundColor: '#FFFFFF' }]} />
          </View>
          <View style={[styles.wheel, { right: 12 }]}>
            <View style={[styles.hub, { backgroundColor: '#FFFFFF' }]} />
          </View>
        </View>
      </View>
      <Callout tooltip onPress={onPress}>
        <View style={[styles.callout, { backgroundColor: theme.dark ? '#0E1915' : '#FFFFFF', borderColor: theme.colors.border }]}>
          <Text style={[styles.calloutTitle, { color: theme.colors.text }]} numberOfLines={1}>
            {vehicle.label}
          </Text>
          <Text style={[styles.calloutHint, { color: theme.colors.mint }]}>
            Heading {headingLabel(vehicle.bearing)} · track →
          </Text>
        </View>
      </Callout>
    </Marker>
  );
}

/** Stop marker: ringed dot with a callout that opens the arrivals board. */
export function StopMarker({
  stop,
  selected = false,
  onPress,
}: {
  stop: TransitStop;
  selected?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const size = selected ? 18 : 12;
  return (
    <Marker
      coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      onPress={onPress}
      tracksViewChanges={false}
    >
      <View style={styles.stopWrap}>
        <View
          style={[
            styles.stopOuter,
            selected && styles.stopSelected,
            {
              width: size + 10,
              height: size + 10,
              borderColor: theme.dark ? 'rgba(111, 227, 178, 0.35)' : 'rgba(42, 168, 118, 0.35)',
            },
          ]}
        >
          <View
            style={[
              styles.stopDot,
              {
                width: size,
                height: size,
                backgroundColor: selected ? theme.colors.mint : '#FFFFFF',
                borderColor: selected ? '#0B1512' : theme.colors.mint,
              },
            ]}
          />
        </View>
      </View>
      <Callout tooltip onPress={onPress}>
        <View style={[styles.callout, { backgroundColor: theme.dark ? '#0E1915' : '#FFFFFF', borderColor: theme.colors.border }]}>
          <Text style={[styles.calloutTitle, { color: theme.colors.text }]} numberOfLines={1}>
            {stop.name}
          </Text>
          <Text style={[styles.calloutHint, { color: theme.colors.mint }]}>View arrivals →</Text>
        </View>
      </Callout>
    </Marker>
  );
}

/** "950 m away" helper for nearby-bus tiles. */
export function distanceFrom(
  from: { latitude: number; longitude: number } | null,
  to: { latitude: number; longitude: number },
): string | null {
  if (!from) return null;
  return formatDistance(haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude));
}

const styles = StyleSheet.create({
  windowRow: {
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: 2.5,
    paddingTop: 3,
  },
  window: { width: 6, height: 4.5, borderRadius: 1.2 },
  wheel: {
    position: 'absolute',
    bottom: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#101816',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hub: { width: 2, height: 2, borderRadius: 1 },
  stopWrap: { alignItems: 'center', justifyContent: 'center' },
  stopOuter: {
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 21, 18, 0.25)',
  },
  stopSelected: { transform: [{ scale: 1 }] },
  stopDot: {
    borderRadius: 999,
    borderWidth: 2,
  },
  callout: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    maxWidth: 220,
  },
  calloutTitle: { fontSize: 13, fontWeight: '700' },
  calloutHint: { fontSize: 11, fontWeight: '600' },
});
