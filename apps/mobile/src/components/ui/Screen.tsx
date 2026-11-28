import React from 'react';
import { Platform, ScrollView, StatusBar, StyleSheet, View, type ScrollViewProps, type ViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../theme/ThemeProvider';

/** Compute reliable safe top inset across Android edge-to-edge and iOS. */
export function useSafeTop(extra = 16): number {
  const insets = useSafeAreaInsets();
  const androidBar = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight ?? 0, 36) : 0;
  return Math.max(insets.top, androidBar) + extra;
}

/**
 * Themed screen container with a protective top SafeAreaView (so scrolled
 * content never collides with the status bar) plus comfortable header spacing.
 */
export function Screen({
  children,
  scroll = false,
  ...rest
}: (ViewProps | ScrollViewProps) & { scroll?: boolean }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  if (scroll) {
    const scrollProps = rest as ScrollViewProps;
    return (
      <SafeAreaView
        edges={['top']}
        style={[styles.fill, { backgroundColor: theme.colors.background }]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: 14, paddingBottom: insets.bottom + theme.spacing.md },
            scrollProps.contentContainerStyle,
          ]}
          style={[styles.fill, { backgroundColor: theme.colors.background }, scrollProps.style]}
          {...scrollProps}
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const viewProps = rest as ViewProps;
  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
    >
      <View
        style={[
          styles.fill,
          styles.block,
          {
            paddingTop: 14,
            paddingBottom: insets.bottom + theme.spacing.md,
            backgroundColor: theme.colors.background,
          },
          viewProps.style,
        ]}
      >
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: 0 },
  scroll: { paddingHorizontal: 0, paddingBottom: 32 },
});
