import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';

export type LocationPhase = 'idle' | 'granted' | 'denied' | 'unavailable';

export interface LocationState {
  phase: LocationPhase;
  coords: { latitude: number; longitude: number } | null;
  request: () => Promise<boolean>;
}

/**
 * Location permission flow. Resolves last-known position immediately when
 * available, then refines with a live foreground GPS fix so nearby bus stops
 * load without waiting on cold GPS lock.
 */
export function useLocation(): LocationState {
  const [phase, setPhase] = useState<LocationPhase>('idle');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setPhase('idle');
        return;
      }
      setPhase('granted');
      try {
        const last = await Location.getLastKnownPositionAsync();
        if (!cancelled && last) {
          setCoords({ latitude: last.coords.latitude, longitude: last.coords.longitude });
        }
      } catch {
        // ignore and try fresh fix below
      }
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled && pos) {
          setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        }
      } catch {
        // keep last-known coords if live fix times out
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const request = useCallback(async (): Promise<boolean> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setPhase('denied');
      return false;
    }
    setPhase('granted');
    try {
      const last = await Location.getLastKnownPositionAsync();
      if (last) {
        setCoords({ latitude: last.coords.latitude, longitude: last.coords.longitude });
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch {
      setPhase((prev) => (prev === 'granted' ? 'granted' : 'unavailable'));
    }
    return true;
  }, []);

  return { phase, coords, request };
}
