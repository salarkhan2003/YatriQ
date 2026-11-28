import React from 'react';
import Svg, { Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

interface BusIllustrationProps {
  width?: number;
  height?: number;
}

/**
 * Tasteful 3D-inspired Yatriq vehicle illustration: a low-poly single-deck bus
 * in gentle perspective with a layered ground shadow. Pure vector, no runtime
 * cost, used in onboarding and empty states.
 */
export function BusIllustration({ width = 190, height = 118 }: BusIllustrationProps) {
  return (
    <Svg width={width} height={height} viewBox="0 0 190 118">
      <Defs>
        <LinearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2E5C4A" />
          <Stop offset="1" stopColor="#16241E" />
        </LinearGradient>
        <LinearGradient id="glassGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#9FDCC5" />
          <Stop offset="1" stopColor="#3E7A62" />
        </LinearGradient>
        <LinearGradient id="shadowGrad" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#6FE3B2" stopOpacity="0.5" />
          <Stop offset="1" stopColor="#6FE3B2" stopOpacity="0" />
        </LinearGradient>
      </Defs>

      {/* ground shadow */}
      <Ellipse cx="95" cy="104" rx="62" ry="8" fill="#000000" opacity="0.35" />

      {/* body — slight perspective: roof narrower than base */}
      <Path d="M40 42 L138 42 L146 92 L32 92 Z" fill="url(#bodyGrad)" />
      {/* roof cap */}
      <Path d="M46 34 L132 34 L138 42 L40 42 Z" fill="#22382E" />
      {/* windshield */}
      <Path d="M50 50 L128 50 L132 66 L46 66 Z" fill="url(#glassGrad)" opacity="0.92" />
      {/* cabin band */}
      <Rect x="46" y="70" width="86" height="12" rx="4" fill="#0E1F18" opacity="0.9" />
      {/* headlight */}
      <Path d="M126 84 L140 84 L142 90 L128 90 Z" fill="#6FE3B2" />
      {/* lower skirt */}
      <Path d="M32 92 L146 92 L144 98 L34 98 Z" fill="#0B1512" />
      {/* wheels */}
      <Ellipse cx="58" cy="98" rx="9" ry="5" fill="#060B09" />
      <Ellipse cx="118" cy="98" rx="9" ry="5" fill="#060B09" />

      {/* motion streaks */}
      <Rect x="146" y="56" width="26" height="4" rx="2" fill="url(#shadowGrad)" />
      <Rect x="146" y="68" width="18" height="4" rx="2" fill="url(#shadowGrad)" />

      {/* mint accent stripe */}
      <Path d="M40 44 L138 44 L139 48 L39 48 Z" fill="#3FC98F" opacity="0.55" />
    </Svg>
  );
}
