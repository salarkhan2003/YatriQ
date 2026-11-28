import React, { useCallback, useMemo } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';

export interface BottomSheetProps {
  /** Heights measured as fractions of screen height, ordered bottom→top (e.g. [0.28, 0.55]). */
  snapPoints: number[];
  initialSnap?: number;
  headerTitle?: string;
  children: (args: { height: number }) => React.ReactNode;
  style?: ViewStyle;
}

const SPRING = { damping: 90, mass: 0.9, stiffness: 320 };

/**
 * Gesture-driven draggable bottom sheet with snap points, a grab handle and a
 * spring settle. Children receive the live height so inner layouts can adapt.
 */
export function BottomSheet({ snapPoints, initialSnap = 0, headerTitle, children, style }: BottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const screenH = Dimensions.get('window').height;
  const snaps = useMemo(
    () => snapPoints.map((p) => Math.round(p * screenH)).sort((a, b) => a - b),
    [snapPoints, screenH],
  );

  // translateY: 0 = fully expanded to snaps[i]
  const initialSnapped = snaps[initialSnap] ?? snaps[0]!;
  const translateY = useSharedValue(initialSnapped);
  // Static: children get the height the sheet has at its initial snap. (The
  // live height is only knowable inside worklets — reading the shared value
  // during render is not allowed and logs a Reanimated warning.)
  const initialHeight = Math.max(0, screenH - insets.bottom - initialSnapped);
  const context = useSharedValue({ startY: 0 });

  const pan = Gesture.Pan()
    .activeOffsetY([-12, 12])
    .onBegin(() => {
      context.value = { startY: translateY.value };
    })
    .onUpdate((e) => {
      const next = context.value.startY + e.translationY;
      const min = 0;
      const max = snaps[snaps.length - 1]! + 80;
      translateY.value = Math.min(Math.max(next, min), max);
    })
    .onEnd((e) => {
      const projected = translateY.value + e.velocityY * 0.12;
      let target = snaps[0]!;
      let best = Math.abs(projected - target);
      for (const s of snaps) {
        const d = Math.abs(projected - s);
        if (d < best) {
          best = d;
          target = s;
        }
      }
      translateY.value = withSpring(target, SPRING);
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  /** Tap the handle to toggle between collapsed and expanded. */
  const toggleSnap = useCallback(() => {
    const min = Math.min(...snaps);
    const max = Math.max(...snaps);
    const target = Math.abs(translateY.value - min) < Math.abs(translateY.value - max) ? max : min;
    translateY.value = withSpring(target, SPRING);
  }, [snaps, translateY]);

  return (
    <Animated.View
      style={[
        styles.sheet,
        style,
        {
          backgroundColor: theme.dark ? 'rgba(13, 23, 19, 0.97)' : 'rgba(255,255,255,0.99)',
          borderColor: theme.colors.border,
          ...theme.shadow.sheet,
        },
        sheetStyle,
      ]}
    >
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={toggleSnap}
          style={styles.grabArea}
          accessibilityRole="button"
          accessibilityLabel="Draggable sheet handle — tap to expand or collapse"
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.surfacePressed }]} />
          {headerTitle ? (
            <Text style={[theme.typography.label, styles.title, { color: theme.colors.textMuted }]}>{headerTitle}</Text>
          ) : null}
        </Pressable>
      </GestureDetector>
      <Animated.View style={[styles.content, { paddingBottom: insets.bottom + 96 }]}>
        {/* Content is scrollable: long lists never get clipped or untouchable. */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          bounces
        >
          {children({ height: initialHeight })}
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 0, // height governed by translateY
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  grabArea: { alignItems: 'center', paddingTop: 12, paddingBottom: 10 },
  handle: { width: 44, height: 5, borderRadius: 3 },
  title: { marginTop: 10, textTransform: 'uppercase', letterSpacing: 1.2 },
  content: { flex: 1 },
});
