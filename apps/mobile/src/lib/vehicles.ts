import type { Vehicle } from '../models/transit';

/**
 * Collapse duplicate physical buses (same plate/label reporting under both
 * an older trip id and a newly started trip id) keeping the freshest fix.
 */
export function deduplicateVehicles(list: Vehicle[]): Vehicle[] {
  const byKey = new Map<string, Vehicle>();
  for (const v of list) {
    const key = (v.label || v.id).trim().toUpperCase();
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, v);
      continue;
    }
    if (
      v.updatedAt > prev.updatedAt ||
      (v.updatedAt === prev.updatedAt && Boolean(v.tripMatched) && !prev.tripMatched)
    ) {
      byKey.set(key, v);
    }
  }
  return Array.from(byKey.values());
}

