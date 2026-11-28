import * as Haptics from 'expo-haptics';
import { useCallback } from 'react';

import { useSettingsStore } from '../store/settings';

/** Themed haptic feedback honouring the user's settings toggle. */
export function useHaptics() {
  const enabled = useSettingsStore((s) => s.hapticsEnabled);

  const tap = useCallback(() => {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [enabled]);

  const select = useCallback(() => {
    if (enabled) void Haptics.selectionAsync();
  }, [enabled]);

  const success = useCallback(() => {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [enabled]);

  return { tap, select, success };
}
