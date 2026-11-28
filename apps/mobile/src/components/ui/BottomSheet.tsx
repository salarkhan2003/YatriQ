import React, { useMemo } from 'react';
import { Dimensions, StyleSheet, Text, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GorhomBottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';

import { useTheme } from '../../theme/ThemeProvider';

export interface BottomSheetProps {
  /** Heights measured as fractions of screen height, ordered bottom→top (e.g. [0.28, 0.55]). */
  snapPoints: number[];
  initialSnap?: number;
  topInset?: number;
  headerTitle?: string;
  children: (args: { height: number }) => React.ReactNode;
  style?: ViewStyle;
}

/**
 * Bottom sheet backed by @gorhom/bottom-sheet — the battle-tested gesture +
 * scrollable-content implementation. Content scrolls freely inside every snap
 * position; dragging the content while it's at the top of its scroll range
 * moves the sheet, exactly as users expect.
 *
 * The children function receives the static height the sheet has at its
 * initial snap (live height is only meaningful inside worklets).
 */
export function BottomSheet({ snapPoints, initialSnap = 0, topInset = 0, headerTitle, children, style }: BottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const screenH = Dimensions.get('window').height;

  const snaps = useMemo(
    () => snapPoints.map((p) => `${Math.round(p * 100)}%`),
    [snapPoints],
  );
  const initialHeight = useMemo(() => {
    const frac = snapPoints[initialSnap] ?? snapPoints[0] ?? 0.4;
    return Math.max(0, Math.round(frac * screenH) - 120);
  }, [snapPoints, initialSnap, screenH]);

  const backgroundStyle = useMemo(
    () => ({
      backgroundColor: theme.dark ? 'rgba(13, 23, 19, 0.97)' : 'rgba(255,255,255,0.99)',
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
      overflow: 'hidden' as const,
    }),
    [theme],
  );

  return (
    <GorhomBottomSheet
      index={initialSnap}
      snapPoints={snaps}
      topInset={topInset}
      animateOnMount
      enablePanDownToClose={false}
      enableContentPanningGesture
      overDragResistanceFactor={3}
      backgroundStyle={backgroundStyle}
      handleIndicatorStyle={{
        backgroundColor: theme.colors.surfacePressed,
        width: 44,
        height: 5,
      }}
      containerStyle={{ zIndex: 30 }}
      style={style}
    >
      <BottomSheetScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 118 }}
        style={styles.scroll}
        nestedScrollEnabled
      >
        {headerTitle ? (
          <Text style={[theme.typography.label, styles.title, { color: theme.colors.textMuted }]}>{headerTitle}</Text>
        ) : null}
        {children({ height: initialHeight })}
      </BottomSheetScrollView>
    </GorhomBottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  title: {
    marginTop: 6,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    paddingHorizontal: 18,
  },
});
