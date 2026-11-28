import React, { createContext, useContext, useMemo } from 'react';
import { StyleSheet, useColorScheme, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';

import { palette, radius as radiusTokens, shadow as shadowTokens, spacing, typography } from './tokens';

export interface Theme {
  dark: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceElevated: string;
    surfacePressed: string;
    border: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    mint: string;
    onMint: string;
    mintSoft: string;
    amber: string;
    coral: string;
    sky: string;
    violet: string;
    scrim: string;
  };
  spacing: typeof spacing;
  radius: typeof radiusTokens;
  typography: typeof typography;
  shadow: typeof shadowTokens;
}

const darkTheme: Theme = {
  dark: true,
  colors: {
    background: palette.ink800,
    surface: palette.ink700,
    surfaceElevated: palette.ink600,
    surfacePressed: palette.ink500,
    border: palette.line,
    text: palette.offWhite,
    textSecondary: palette.textSecondary,
    textMuted: palette.textMuted,
    mint: palette.mint400,
    onMint: '#08100C',
    mintSoft: 'rgba(111, 227, 178, 0.14)',
    amber: palette.amber,
    coral: palette.coral,
    sky: palette.sky,
    violet: palette.violet,
    scrim: 'rgba(4, 8, 6, 0.62)',
  },
  spacing,
  radius: radiusTokens,
  typography,
  shadow: shadowTokens,
};

const lightTheme: Theme = {
  dark: false,
  colors: {
    background: palette.lightBg,
    surface: palette.lightSurface,
    surfaceElevated: palette.lightElevated,
    surfacePressed: palette.lightLine,
    border: palette.lightLine,
    text: palette.lightText,
    textSecondary: palette.lightTextSecondary,
    textMuted: palette.lightTextMuted,
    mint: palette.mint600,
    onMint: '#FFFFFF',
    mintSoft: 'rgba(42, 168, 118, 0.12)',
    amber: '#B97E1C',
    coral: '#C24E38',
    sky: '#3E8FCC',
    violet: '#8F6FE0',
    scrim: 'rgba(18, 33, 27, 0.4)',
  },
  spacing,
  radius: radiusTokens,
  typography,
  shadow: {
    card: { ...shadowTokens.card, shadowOpacity: 0.08, elevation: 2 },
    sheet: { ...shadowTokens.sheet, shadowOpacity: 0.12, elevation: 8 },
  },
};

const ThemeContext = createContext<Theme>(lightTheme);

export type ThemePreference = 'system' | 'dark' | 'light';

export function ThemeProvider({
  preference,
  children,
}: {
  preference: ThemePreference;
  children: React.ReactNode;
}) {
  const system = useColorScheme();
  const dark = preference === 'system' ? system === 'dark' : preference === 'dark';

  const target = dark ? darkTheme : lightTheme;
  // Animated background cross-fade so theme switches feel continuous.
  const progress = useDerivedValue(() => withTiming(dark ? 0 : 1, { duration: 220 }), [dark]);
  const bgStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [darkTheme.colors.background, lightTheme.colors.background]),
    flex: 1,
  }));

  const theme = useMemo<Theme>(() => ({ ...target }), [target]);
  const value = useMemo(() => ({ ...theme, dark } satisfies Theme), [theme, dark]);

  return (
    <ThemeContext.Provider value={value}>
      <Animated.View style={[styles.root, bgStyle]}>{children}</Animated.View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

/** Helper for building themed text styles without repeating StyleSheet calls. */
export function textStyle(theme: Theme, style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  return [{ color: theme.colors.text }, style];
}

export type ThemedStyle<T extends TextStyle | ViewStyle> = (theme: Theme) => StyleProp<T>;
