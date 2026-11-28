import { useCallback, useEffect, useRef, useState } from 'react';

import type { Vehicle } from '../models/transit';
import { getTransitSource } from '../services/transit/source';

export interface VehiclesResult {
  vehicles: Vehicle[];
  error: Error | null;
  /** Seconds since the freshest vehicle report; null when unknown. */
  ageSeconds: number | null;
  refresh: () => void;
  loading: boolean;
}

/**
 * Polls vehicle positions on an interval and derives a live/stale signal from
 * the newest feed timestamp so the UI can show honest tracking status.
 */
export function useVehicles(routeId?: string, intervalMs?: number): VehiclesResult {
  const source = getTransitSource();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [ageSeconds, setAgeSeconds] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const mounted = useRef(true);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    async function poll() {
      try {
        const next = routeId ? await source.routeVehicles(routeId) : await source.listVehicles();
        if (cancelled || !mounted.current) return;
        setVehicles(next);
        setError(null);
        const newest = Math.max(0, ...next.map((v) => v.updatedAt));
        setAgeSeconds(next.length > 0 && newest > 0 ? Math.max(0, Date.now() / 1000 - newest) : null);
      } catch (err) {
        if (cancelled || !mounted.current) return;
        setError(err instanceof Error ? err : new Error('Vehicle feed unavailable'));
      } finally {
        if (mounted.current) setLoading(false);
      }
      if (!cancelled && mounted.current) {
        timer = setTimeout(poll, intervalMs);
      }
    }

    setLoading(true);
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [source, routeId, intervalMs, tick]);

  return { vehicles, error, ageSeconds, refresh, loading };
}
