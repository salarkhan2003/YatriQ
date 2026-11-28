import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface OnboardingState {
  completed: boolean;
  locationAsked: boolean;
  complete: () => void;
  markLocationAsked: () => void;
  reset: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      completed: false,
      locationAsked: false,
      complete: () => set({ completed: true }),
      markLocationAsked: () => set({ locationAsked: true }),
      reset: () => set({ completed: false, locationAsked: false }),
    }),
    {
      name: 'yatriq.onboarding.v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
