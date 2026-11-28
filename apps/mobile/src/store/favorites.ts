import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Journey } from '../models/transit';

export interface SavedItem {
  id: string;
  kind: 'route' | 'stop';
  label: string;
  detail: string;
  savedAt: number;
}

interface FavoritesState {
  saved: SavedItem[];
  recents: Journey[];
  toggleSaved: (item: Omit<SavedItem, 'savedAt'>) => void;
  removeSaved: (id: string) => void;
  clearSaved: () => void;
  isSaved: (id: string) => boolean;
  addRecent: (journey: Journey) => void;
  clearRecents: () => void;
}

const MAX_RECENTS = 8;

export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set, get) => ({
      saved: [],
      recents: [],
      toggleSaved: (item) => {
        const exists = get().saved.some((s) => s.id === item.id);
        set((state) => ({
          saved: exists
            ? state.saved.filter((s) => s.id !== item.id)
            : [{ ...item, savedAt: Date.now() }, ...state.saved],
        }));
      },
      removeSaved: (id) =>
        set((state) => ({
          saved: state.saved.filter((s) => s.id !== id),
        })),
      clearSaved: () => set({ saved: [] }),
      isSaved: (id) => get().saved.some((s) => s.id === id),
      addRecent: (journey) =>
        set((state) => ({
          recents: [journey, ...state.recents.filter((j) => j.id !== journey.id)].slice(0, MAX_RECENTS),
        })),
      clearRecents: () => set({ recents: [] }),
    }),
    {
      name: 'yatriq.favorites.v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
