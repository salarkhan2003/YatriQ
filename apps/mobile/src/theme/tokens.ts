import type { ViewStyle } from 'react-native';

/**
 * Yatriq design tokens.
 *
 * The identity is a deep "midnight green" system: near-black green surfaces,
 * off-white typography and a single mint accent used sparingly for live state
 * and primary actions. Delayed/stale states use amber and coral.
 */

export const palette = {
  ink900: '#040806',
  ink800: '#08100C', // app background
  ink700: '#0E1915', // surface
  ink600: '#15241E', // elevated surface
  ink500: '#1E3129', // border-strong / pressed
  line: '#27382F',

  mint300: '#A8F0D3',
  mint400: '#6FE3B2',
  mint500: '#3FC98F',
  mint600: '#2AA876',

  offWhite: '#F4F7F5',
  textSecondary: '#B7CCC1',
  textMuted: '#87A093',

  amber: '#F0B355',
  coral: '#F08370',
  violet: '#B79BF2',
  sky: '#7CC4F5',

  // Light theme counterparts
  lightBg: '#F5F7F6',
  lightSurface: '#FFFFFF',
  lightElevated: '#FFFFFF',
  lightLine: '#E1E8E4',
  lightText: '#12211B',
  lightTextSecondary: '#4A5E55',
  lightTextMuted: '#7A8C83',
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 44,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const;

export const typography = {
  display: { fontSize: 34, lineHeight: 40, letterSpacing: -0.8, fontWeight: '800' as const, fontFamily: fontFamily.extrabold },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.5, fontWeight: '700' as const, fontFamily: fontFamily.bold },
  heading: { fontSize: 18, lineHeight: 24, letterSpacing: -0.3, fontWeight: '700' as const, fontFamily: fontFamily.bold },
  subheading: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600' as const, fontFamily: fontFamily.semibold },
  body: { fontSize: 15, lineHeight: 22, letterSpacing: 0, fontWeight: '400' as const, fontFamily: fontFamily.regular },
  label: { fontSize: 13, lineHeight: 18, letterSpacing: 0.2, fontWeight: '600' as const, fontFamily: fontFamily.semibold },
  micro: { fontSize: 11, lineHeight: 14, letterSpacing: 0.4, fontWeight: '600' as const, fontFamily: fontFamily.semibold },
} as const;

export const shadow = {/* widened for theme overrides */
  /** Soft ambient elevation used for floating panels and markers. */
  card: {
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  /** Higher elevation for sheets and the tab bar. */
  sheet: {
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 12,
  },
} satisfies Record<'card' | 'sheet', ViewStyle>;

export const gradients = {
  screen: [palette.ink800, palette.ink700] as const,
  brand: [palette.mint500, palette.mint600] as const,
  surface: [palette.ink700, palette.ink600] as const,
};

export const easing = {
  /** Standard iOS-like curve. */
  standard: [0.32, 0.72, 0, 1] as const,
  /** Gentle decelerate for entrances. */
  enter: [0.16, 1, 0.3, 1] as const,
  /** Snappy exits. */
  exit: [0.4, 0, 1, 1] as const,
};

export const duration = {
  fast: 160,
  base: 260,
  slow: 420,
} as const;
