import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';

export type LocationPhase = 'idle' | 'granted' | 'denied' | 'unavailable';

export interface LocationState {
  phase: LocationPhase;
  coords: { latitude: number; longitude: number } | null;
  request: () => Promise<boolean>;
}

/**
 * Location permission flow. `phase` drives the permission screens; when granted
 * we resolve a single foreground position for nearby-stop queries.
 */
export function useLocation(): LocationState {
  const [phase, setPhase] = useState<LocationPhase>('idle');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (cancelled) return;
      if (status === 'granted') {
        setPhase('granted');
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled && pos) {
          setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        }
      } else {
        setPhase('idle');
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
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch {
      setPhase('unavailable');
    }
    return true;
  }, []);

  return { phase, coords, request };
}
