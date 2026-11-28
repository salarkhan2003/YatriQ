import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ThemePreference } from '../theme/ThemeProvider';

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'te', name: 'తెలుగు' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'ta', name: 'தமிழ்' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export type DistanceUnit = 'metric' | 'imperial';
export type MapStyleMode = 'standard' | 'hybrid' | 'satellite';
export type PollCadenceSec = 8 | 12 | 20 | 30;
export type ReminderLeadMin = 3 | 5 | 10 | 15;

export interface SavedPlaceStop {
  id: string;
  name: string;
}

interface SettingsState {
  theme: ThemePreference;
  language: LanguageCode;
  hapticsEnabled: boolean;
  notificationsEnabled: boolean;
  autoDigestEnabled: boolean;
  autoDigestNotificationId: string | null;
  reminderLeadMin: ReminderLeadMin;
  pollIntervalSec: PollCadenceSec;
  distanceUnit: DistanceUnit;
  mapType: MapStyleMode;
  showStopsOnMap: boolean;
  showStaleBuses: boolean;
  riderName: string;
  homeStop: SavedPlaceStop | null;
  workStop: SavedPlaceStop | null;
  apiBaseUrlOverride: string | null;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: LanguageCode) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setAutoDigestEnabled: (enabled: boolean) => void;
  setAutoDigestNotificationId: (id: string | null) => void;
  setReminderLeadMin: (minutes: ReminderLeadMin) => void;
  setPollIntervalSec: (sec: PollCadenceSec) => void;
  setDistanceUnit: (unit: DistanceUnit) => void;
  setMapType: (mapType: MapStyleMode) => void;
  setShowStopsOnMap: (show: boolean) => void;
  setShowStaleBuses: (show: boolean) => void;
  setRiderName: (name: string) => void;
  setHomeStop: (stop: SavedPlaceStop | null) => void;
  setWorkStop: (stop: SavedPlaceStop | null) => void;
  setApiBaseUrlOverride: (url: string | null) => void;
  resetDefaults: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'light',
      language: 'en',
      hapticsEnabled: true,
      notificationsEnabled: true,
      autoDigestEnabled: true,
      autoDigestNotificationId: null,
      reminderLeadMin: 5,
      pollIntervalSec: 12,
      distanceUnit: 'metric',
      mapType: 'standard',
      showStopsOnMap: true,
      showStaleBuses: true,
      riderName: 'Yatriq Rider',
      homeStop: null,
      workStop: null,
      apiBaseUrlOverride: null,
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setNotificationsEnabled: (notificationsEnabled) => set({ notificationsEnabled }),
      setAutoDigestEnabled: (autoDigestEnabled) => set({ autoDigestEnabled }),
      setAutoDigestNotificationId: (autoDigestNotificationId) => set({ autoDigestNotificationId }),
      setReminderLeadMin: (reminderLeadMin) => set({ reminderLeadMin }),
      setPollIntervalSec: (pollIntervalSec) => set({ pollIntervalSec }),
      setDistanceUnit: (distanceUnit) => set({ distanceUnit }),
      setMapType: (mapType) => set({ mapType }),
      setShowStopsOnMap: (showStopsOnMap) => set({ showStopsOnMap }),
      setShowStaleBuses: (showStaleBuses) => set({ showStaleBuses }),
      setRiderName: (riderName) => set({ riderName: riderName.trim() || 'Yatriq Rider' }),
      setHomeStop: (homeStop) => set({ homeStop }),
      setWorkStop: (workStop) => set({ workStop }),
      setApiBaseUrlOverride: (apiBaseUrlOverride) =>
        set({ apiBaseUrlOverride: apiBaseUrlOverride?.trim() ? apiBaseUrlOverride.trim().replace(/\/+$/, '') : null }),
      resetDefaults: () =>
        set({
          theme: 'light',
          language: 'en',
          hapticsEnabled: true,
          notificationsEnabled: true,
          autoDigestEnabled: true,
          autoDigestNotificationId: null,
          reminderLeadMin: 5,
          pollIntervalSec: 12,
          distanceUnit: 'metric',
          mapType: 'standard',
          showStopsOnMap: true,
          showStaleBuses: true,
          riderName: 'Yatriq Rider',
          homeStop: null,
          workStop: null,
          apiBaseUrlOverride: null,
        }),
    }),
    {
      name: 'yatriq.settings.v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
