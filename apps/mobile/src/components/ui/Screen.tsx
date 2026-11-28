import React from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../theme/ThemeProvider';

/** Themed screen container with safe-area padding baked in. */
export function Screen({
  children,
  scroll = false,
  ...rest
}: (ViewProps | ScrollViewProps) & { scroll?: boolean }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const paddingStyle = {
    paddingTop: insets.top + theme.spacing.md,
    paddingBottom: insets.bottom + theme.spacing.md,
  };

  if (scroll) {
    const scrollProps = rest as ScrollViewProps;
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, paddingStyle, scrollProps.contentContainerStyle]}
        style={[styles.fill, { backgroundColor: theme.colors.background }, scrollProps.style]}
        {...scrollProps}
      >
        {children}
      </ScrollView>
    );
  }
  const viewProps = rest as ViewProps;
  return (
    <View style={[styles.fill, styles.block, paddingStyle, { backgroundColor: theme.colors.background }, viewProps.style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  block: { paddingHorizontal: 0 },
  scroll: { paddingHorizontal: 0, paddingBottom: 32 },
});
