import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ScheduledReminder {
  /** Stable key identifying bus/trip + stop so toggles work cleanly. */
  key: string;
  notificationId: string;
  title: string;
  body: string;
  /** Epoch seconds when the notification is scheduled to fire. */
  fireAt: number;
  /** Epoch seconds of the bus ETA. */
  etaEpoch: number;
  targetUrl: string;
}

interface RemindersState {
  reminders: ScheduledReminder[];
  upsertReminder: (item: ScheduledReminder) => void;
  removeReminder: (key: string) => void;
  pruneExpired: (nowSec?: number) => void;
  clearAll: () => void;
}

export const useRemindersStore = create<RemindersState>()(
  persist(
    (set) => ({
      reminders: [],
      upsertReminder: (item) =>
        set((state) => ({
          reminders: [item, ...state.reminders.filter((r) => r.key !== item.key)],
        })),
      removeReminder: (key) =>
        set((state) => ({
          reminders: state.reminders.filter((r) => r.key !== key),
        })),
      pruneExpired: (nowSec = Date.now() / 1000) =>
        set((state) => ({
          reminders: state.reminders.filter((r) => r.etaEpoch > nowSec - 60),
        })),
      clearAll: () => set({ reminders: [] }),
    }),
    {
      name: 'yatriq.reminders.v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

