/**
 * TransitSource — the single seam between the UI and transit data.
 *
 * LiveTransitSource talks to the Yatriq API, which serves the operator's
 * open transit feed (live vehicle positions, schedules, predictions).
 * There is no synthetic fallback: when the feed is unreachable the UI says
 * so instead of inventing data.
 */
import type { Arrival, FareQuote, NextStop, StopArrivals, StopCategory, TransitRoute, TransitStop, Vehicle } from '../../models/transit';
import { deduplicateVehicles } from '../../lib/vehicles';
import { config } from '../config';
// API origin selection lives in services/http (candidate probing); all URLs
// passed to request() are path-only so the winning base is applied there.
import { request } from '../http';

export interface JourneyOption {
  tripId: string;
  routeId: string;
  routeShortName: string;
  routeLongName: string;
  headsign: string;
  serviceNumber: string;
  /** Departure at the origin, epoch seconds. */
  depTime: number;
  /** Scheduled arrival at the destination, epoch seconds. */
  arrTime: number;
  status: 'live' | 'scheduled' | 'completed';
  serviceDay?: 'today' | 'tomorrow';
  /** Live prediction at the destination (epoch seconds) when known. */
  etaAtDest: number | null;
  delaySeconds: number | null;
  vehicle: {
    id: string;
    label: string;
    bearing: number | null;
    speed: number | null;
    latitude: number;
    longitude: number;
    state: string;
  } | null;
  fare?: FareQuote | null;
}

export interface TransitSource {
  readonly id: 'live';
  listRoutes(): Promise<TransitRoute[]>;
  routeDetail(routeId: string): Promise<RouteDetail | null>;
  routeFare(routeId: string, fromStopId?: string, toStopId?: string): Promise<FareQuote | null>;
  listStops(): Promise<TransitStop[]>;
  nearbyStops(latitude: number, longitude: number, limit?: number): Promise<TransitStop[]>;
  listVehicles(): Promise<Vehicle[]>;
  routeVehicles(routeId: string): Promise<Vehicle[]>;
  vehicleDetail(vehicleId: string): Promise<VehicleDetail | null>;
  stopArrivals(stopId: string): Promise<StopArrivals>;
  search(term: string): Promise<{ routes: TransitRoute[]; stops: TransitStop[] }>;
  journeySearch(fromStopId: string, toStopId: string): Promise<{ fromStop: { id: string; name: string }; toStop: { id: string; name: string }; options: JourneyOption[] }>;
  feedStatus(): Promise<FeedStatus | null>;
}

export interface RouteDetail {
  route: TransitRoute;
  stops: Array<TransitStop & { sequence: number; scheduled?: string }>;
  /** Road geometry [[lat, lon], ...] from the GTFS shapes. */
  shape: [number, number][] | null;
  vehicles: Vehicle[];
  fare?: FareQuote | null;
}

export interface VehicleDetail {
  vehicle: Vehicle;
  trip: { tripId: string; headsign?: string; serviceNumber?: string; startDate?: string } | null;
  route: TransitRoute | null;
  stops?: NextStop[];
  nextStops: NextStop[];
  originStop?: NextStop | null;
  destinationStop?: NextStop | null;
  currentLocationName?: string | null;
  progress: number | null;
  /** Road geometry [[lat, lon], ...] when the trip's shape is known. */
  shape?: [number, number][] | null;
  fare?: FareQuote | null;
  freshness?: {
    feedTime?: number;
    ageSeconds?: number | null;
    fresh?: boolean;
  };
}

export interface FeedStatus {
  persistence: string;
  realtime: {
    feedTime?: number;
    ageSeconds?: number | null;
    fresh?: boolean;
    vehicles: number;
    vehiclesMatched: number;
    vehiclesUnmatched: number;
    tripUpdates: number;
    errors: string[];
  };
  source: {
    provider: string;
    licence: string;
    attribution: string;
    repository?: string;
    staticFeedVersion?: string;
  };
}

export class SourceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceUnavailableError';
  }
}

/* ------------------------------------------------------------------ */
/* Shared mapping helpers                                              */
/* ------------------------------------------------------------------ */

const ROUTE_TINTS = ['#3FC98F', '#5BB8E8', '#C9A6F0', '#F0B355', '#F08370', '#6FE3B2', '#8FC7F2'];

/** Deterministic display tint per route id (visual identity only, not data). */
export function tintForRoute(routeId: string): string {
  let hash = 0;
  for (let i = 0; i < routeId.length; i++) {
    hash = (hash * 31 + routeId.charCodeAt(i)) >>> 0;
  }
  return ROUTE_TINTS[hash % ROUTE_TINTS.length]!;
}

/** Upstream feeds sometimes carry dataset housekeeping phrases in names —
 * strip them so users only ever see human route wording. */
function cleanRouteText(text: string): string {
  return text
    .replace(/from the .{0,40}?community GTFS[^,.]*/gi, '')
    .replace(/not yet seen in our collection/gi, '')
    .replace(/GTFS[^,.]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[-–·,]\s*|\s*[-–·,]\s*$/g, '')
    .trim();
}

export function deriveServiceType(
  desc?: string | null,
  longName?: string | null,
  headsign?: string | null,
  serviceNumber?: string | null,
): string | undefined {
  let scope = 'intercity';
  let rawService = '';
  if (desc) {
    const parts = desc.split('·').map((p) => p.trim());
    if (parts[0]?.toLowerCase() === 'city') scope = 'city';
    if (parts[1]) rawService = parts[1];
  }
  const low = rawService.toLowerCase();
  const hint = [rawService, longName, headsign, serviceNumber].filter(Boolean).join(' ').toLowerCase();

  if (low.includes('city ordinary')) return 'City Ordinary';
  if (low.includes('metro express')) return 'Metro Express';
  if (low.includes('metro luxury')) return 'Metro Luxury A/C';
  if (low.includes('ultra pallevelugu') || hint.includes('ultra palle velugu')) return 'Ultra Pallevelugu';
  if (low.includes('pallevelugu') || hint.includes('palle velugu') || hint.includes('pallevelugu')) return 'Pallevelugu';
  if (low.includes('green saptagiri') || hint.includes('green saptagiri')) return 'Green Saptagiri AC EV';
  if (low.includes('saptagiri express') || hint.includes('saptagiri')) return 'Saptagiri Express';
  if (low.includes('aero express') || hint.includes('aero express')) return 'Aero Express';
  if (hint.includes('non-stop') || hint.includes('non stop') || hint.includes('nonstop')) return 'Non-Stop Express';
  if (low.includes('ultra deluxe') || hint.includes('ultra deluxe')) return 'Ultra Deluxe';
  if (low.includes('super luxury') || hint.includes('super luxury')) return 'Super Luxury';
  if (low.includes('indra') || hint.includes('indra')) return 'Indra AC';
  if (low.includes('garuda') || low.includes('amaravati') || low.includes('vennela') || hint.includes('garuda')) {
    return 'Garuda';
  }
  if (low.includes('express')) return 'Express';
  if (longName) {
    const ll = longName.toLowerCase();
    if (ll.includes('tirumala') && (ll.includes('tirupati') || ll.includes('tirupathi'))) {
      return 'Saptagiri Express';
    }
  }
  if (!desc) return undefined;
  return scope === 'city' ? 'City Bus' : 'Intercity (Mixed)';
}

export function serviceBadgeColors(serviceType?: string): { bg: string; fg: string } {
  const s = (serviceType ?? '').toLowerCase();
  if (s.includes('indra') || s.includes('garuda') || s.includes('metro luxury') || s.includes('aero')) {
    return { bg: 'rgba(139, 92, 246, 0.16)', fg: '#7C3AED' };
  }
  if (s.includes('super luxury') || s.includes('ultra deluxe')) {
    return { bg: 'rgba(245, 158, 11, 0.16)', fg: '#D97706' };
  }
  if (s.includes('non-stop') || s.includes('express') || s.includes('metro express')) {
    return { bg: 'rgba(14, 165, 233, 0.16)', fg: '#0284C7' };
  }
  if (s.includes('saptagiri')) {
    return { bg: 'rgba(249, 115, 22, 0.16)', fg: '#EA580C' };
  }
  if (s.includes('pallevelugu') || s.includes('city ordinary')) {
    return { bg: 'rgba(16, 185, 129, 0.16)', fg: '#059669' };
  }
  return { bg: 'rgba(100, 116, 139, 0.14)', fg: '#64748B' };
}

function mapRoute(raw: Record<string, unknown>): TransitRoute {
  const id = String(raw.id ?? raw.route_id ?? '');
  const rawDesc = raw.desc ?? raw.route_desc;
  const desc = rawDesc ? cleanRouteText(String(rawDesc)) || undefined : undefined;
  const longName = cleanRouteText(String(raw.longName ?? raw.long_name ?? ''));
  const shortName = cleanRouteText(String(raw.shortName ?? raw.short_name ?? id)) || id;
  const serviceType =
    (raw.serviceType ? String(raw.serviceType) : undefined) ??
    deriveServiceType(rawDesc ? String(rawDesc) : undefined, longName, undefined, shortName);
  return {
    id,
    shortName,
    longName,
    desc,
    serviceType,
    color: tintForRoute(id),
  };
}

function mapStop(raw: Record<string, unknown>): TransitStop {
  const cat = raw.category ? String(raw.category) : undefined;
  return {
    id: String(raw.id ?? raw.stop_id ?? ''),
    name: String(raw.name ?? ''),
    code: raw.code ? String(raw.code) : undefined,
    latitude: Number(raw.latitude ?? raw.lat ?? 0),
    longitude: Number(raw.longitude ?? raw.lon ?? 0),
    distanceM:
      raw.distanceM !== undefined && raw.distanceM !== null
        ? Number(raw.distanceM)
        : raw.distance_m !== undefined && raw.distance_m !== null
          ? Number(raw.distance_m)
          : undefined,
    category:
      cat === 'bus_stand' || cat === 'railway' || cat === 'airport' || cat === 'stop'
        ? (cat as StopCategory)
        : undefined,
  };
}

export { deduplicateVehicles };

function mapVehicle(raw: Record<string, unknown>): Vehicle {
  const updatedAt = Number(raw.updatedAt ?? raw.timestamp ?? 0);
  const ageSeconds = updatedAt > 0 ? Date.now() / 1000 - updatedAt : Infinity;
  const backendState = String(raw.state ?? 'stale');
  const stale = ageSeconds > config.staleAfterSeconds;
  return {
    id: String(raw.id ?? raw.vehicle_id ?? ''),
    routeId: String(raw.routeId ?? raw.route_id ?? 'unknown'),
    label: String(raw.label ?? 'Bus'),
    latitude: Number(raw.latitude ?? 0),
    longitude: Number(raw.longitude ?? 0),
    bearing: Number(raw.bearing ?? 0),
    updatedAt,
    state: stale
      ? 'stale'
      : backendState === 'delayed' || backendState === 'live'
        ? backendState
        : 'live',
    source: 'apsrtc-gps' as const,
    speed: raw.speed !== undefined ? Number(raw.speed) : undefined,
    tripId: raw.tripId || raw.trip_id ? String(raw.tripId ?? raw.trip_id) : undefined,
    headsign: raw.headsign ? String(raw.headsign) : undefined,
    serviceNumber: raw.serviceNumber ? String(raw.serviceNumber) : undefined,
    serviceType: raw.serviceType ? String(raw.serviceType) : undefined,
    tripMatched: raw.tripMatched === true || raw.trip_matched === true,
    progress: raw.progress !== undefined && raw.progress !== null ? Number(raw.progress) : undefined,
  };
}

function mapArrival(raw: Record<string, unknown>): Arrival {
  return {
    tripId: String(raw.tripId ?? raw.trip_id ?? ''),
    routeId: String(raw.routeId ?? raw.route_id ?? ''),
    headsign: String(raw.headsign ?? ''),
    serviceNumber: raw.serviceNumber ? String(raw.serviceNumber) : undefined,
    serviceType: raw.serviceType ? String(raw.serviceType) : undefined,
    stopSequence: Number(raw.stopSequence ?? raw.stop_sequence ?? 0),
    scheduled: Number(raw.scheduled ?? raw.scheduledTime ?? 0),
    predicted: raw.predicted ? Number(raw.predicted) : raw.predictedTime ? Number(raw.predictedTime) : undefined,
    delaySeconds: raw.delaySeconds !== undefined && raw.delaySeconds !== null ? Number(raw.delaySeconds) : undefined,
    estimate: raw.estimate ? Number(raw.estimate) : raw.estimateTime ? Number(raw.estimateTime) : undefined,
    source: (String(raw.source ?? 'scheduled') as Arrival['source']) ?? 'scheduled',
    liveVehicleId: raw.liveVehicleId ? String(raw.liveVehicleId) : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Live source — Yatriq API over real APSRTC open data                 */
/* ------------------------------------------------------------------ */

function mapNextStop(s: Record<string, unknown>): NextStop {
  return {
    stopId: String(s.stopId ?? ''),
    name: s.name ? String(s.name) : undefined,
    latitude: s.latitude !== undefined && s.latitude !== null ? Number(s.latitude) : undefined,
    longitude: s.longitude !== undefined && s.longitude !== null ? Number(s.longitude) : undefined,
    stopSequence: Number(s.stopSequence ?? 0),
    scheduledTime: s.scheduledTime ? Number(s.scheduledTime) : undefined,
    predictedTime: s.predictedTime ? Number(s.predictedTime) : null,
    delaySeconds: s.delaySeconds !== undefined && s.delaySeconds !== null ? Number(s.delaySeconds) : null,
    estimateTime: s.estimateTime ? Number(s.estimateTime) : null,
    source: (String(s.source ?? 'scheduled') as NextStop['source']) ?? 'scheduled',
    passed: typeof s.passed === 'boolean' ? s.passed : undefined,
    isOrigin: typeof s.isOrigin === 'boolean' ? s.isOrigin : undefined,
    isDestination: typeof s.isDestination === 'boolean' ? s.isDestination : undefined,
  };
}

function mapFare(raw: unknown): FareQuote | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const amountInr = Number(f.amountInr ?? 0);
  if (!Number.isFinite(amountInr) || amountInr <= 0) return null;
  const minInr = Number(f.minInr ?? amountInr);
  const maxInr = Number(f.maxInr ?? amountInr);
  return {
    amountInr,
    minInr: Number.isFinite(minInr) ? minInr : amountInr,
    maxInr: Number.isFinite(maxInr) ? maxInr : amountInr,
    currency: 'INR',
    serviceType: String(f.serviceType ?? 'Intercity'),
    distanceKm: Number(f.distanceKm ?? 0),
    basis: (String(f.basis ?? 'per_km_tariff') as FareQuote['basis']) ?? 'per_km_tariff',
    streeShaktiFree: Boolean(f.streeShaktiFree),
    isAc: Boolean(f.isAc),
    note: String(f.note ?? ''),
  };
}

export function formatFareLabel(fare: FareQuote | null | undefined): string | null {
  if (!fare) return null;
  if (fare.minInr !== fare.maxInr) {
    return `~₹${fare.minInr}–₹${fare.maxInr}`;
  }
  return `~₹${fare.amountInr}`;
}

// Render Free tier sleeps after 15 min idle.  Ping /health/live every 10 min
// so the dyno stays warm while the app is in the foreground.
const KEEPALIVE_INTERVAL_MS = 10 * 60 * 1000; // 10 min

class LiveTransitSource implements TransitSource {
  readonly id = 'live' as const;

  private routesCache: TransitRoute[] | null = null;
  private stopsCache: TransitStop[] | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Start keep-alive immediately so the first real call always hits a warm dyno.
    this._startKeepAlive();
  }

  private _startKeepAlive() {
    if (this.keepAliveTimer !== null) return;
    // Fire once right away (wakes the dyno before the user triggers a real call).
    void this._ping();
    this.keepAliveTimer = setInterval(() => void this._ping(), KEEPALIVE_INTERVAL_MS);
  }

  private async _ping() {
    try {
      await request<unknown>('/health/live');
    } catch {
      // silent — keep-alive failure is not user-visible
    }
  }

  private async get<T>(path: string): Promise<T> {
    return request<T>(path);
  }

  async listRoutes(): Promise<TransitRoute[]> {
    if (this.routesCache) return this.routesCache;
    // Full network list (cached once): route colours and search completeness
    // depend on it — a partial list makes most buses render without their tint.
    const data = await this.get<{ routes: Record<string, unknown>[] }>(`/api/v1/routes?limit=10000`);
    this.routesCache = data.routes.map(mapRoute);
    return this.routesCache;
  }

  async routeDetail(routeId: string): Promise<RouteDetail | null> {
    try {
      const data = await this.get<Record<string, unknown>>(`/api/v1/routes/${encodeURIComponent(routeId)}`);
      const route = mapRoute((data.route ?? {}) as Record<string, unknown>);
      const stops = ((data.stops ?? []) as Record<string, unknown>[]).map((s) => ({
        ...mapStop(s),
        sequence: Number(s.sequence ?? 0),
        scheduled: s.scheduled ? String(s.scheduled) : undefined,
      }));
      const shape = Array.isArray(data.shape) ? (data.shape as [number, number][]) : null;
      const vehicles = ((data.vehicles ?? []) as Record<string, unknown>[]).map((v) => mapVehicle(v));
      const fare = mapFare(data.fare);
      return { route, stops, shape, vehicles, fare };
    } catch (error) {
      if (error instanceof Error && 'status' in error && (error as { status?: number }).status === 404) {
        return null;
      }
      throw error;
    }
  }

  async routeFare(routeId: string, fromStopId?: string, toStopId?: string): Promise<FareQuote | null> {
    const params = new URLSearchParams({ routeId });
    if (fromStopId) params.set('fromStopId', fromStopId);
    if (toStopId) params.set('toStopId', toStopId);
    const data = await this.get<Record<string, unknown>>(`/api/v1/fares?${params.toString()}`);
    return mapFare(data.fare);
  }

  async listStops(): Promise<TransitStop[]> {
    if (this.stopsCache) return this.stopsCache;
    const data = await this.get<{ stops: Record<string, unknown>[] }>(`/api/v1/stops?limit=100`);
    this.stopsCache = data.stops.map(mapStop);
    return this.stopsCache;
  }

  async nearbyStops(latitude: number, longitude: number, limit = 6): Promise<TransitStop[]> {
    const data = await this.get<{ stops: Record<string, unknown>[] }>(
      `/api/v1/stops/nearby?lat=${latitude}&lon=${longitude}&limit=${limit}`,
    );
    return data.stops.map(mapStop);
  }

  async listVehicles(): Promise<Vehicle[]> {
    const data = await this.get<{ vehicles: Record<string, unknown>[] }>(`/api/v1/vehicles?limit=1000`);
    return deduplicateVehicles(data.vehicles.map((v) => mapVehicle(v)));
  }

  async routeVehicles(routeId: string): Promise<Vehicle[]> {
    if (!routeId) return this.listVehicles();
    const data = await this.get<{ vehicles: Record<string, unknown>[] }>(
      `/api/v1/vehicles?routeId=${encodeURIComponent(routeId)}`,
    );
    return deduplicateVehicles(data.vehicles.map((v) => mapVehicle(v)));
  }

  async vehicleDetail(vehicleId: string): Promise<VehicleDetail | null> {
    try {
      const data = await this.get<Record<string, unknown>>(
        `/api/v1/vehicles/${encodeURIComponent(vehicleId)}`,
      );
      const vehicleRaw = (data.vehicle ?? {}) as Record<string, unknown>;
      const vehicle = { ...mapVehicle(vehicleRaw), source: 'apsrtc-gps' as const };
      const tripRaw = (data.trip ?? null) as Record<string, unknown> | null;
      const routeRaw = (data.route ?? null) as Record<string, unknown> | null;
      return {
        vehicle,
        trip: tripRaw
          ? {
              tripId: String(tripRaw.trip_id ?? ''),
              headsign: tripRaw.headsign ? String(tripRaw.headsign) : undefined,
              serviceNumber: tripRaw.short_name ? String(tripRaw.short_name) : undefined,
              startDate: tripRaw.start_date ? String(tripRaw.start_date) : undefined,
            }
          : null,
        route: routeRaw ? mapRoute(routeRaw) : null,
        stops: ((data.stops ?? []) as Record<string, unknown>[]).map(mapNextStop),
        nextStops: ((data.nextStops ?? []) as Record<string, unknown>[]).map(mapNextStop),
        originStop: data.originStop ? mapNextStop(data.originStop as Record<string, unknown>) : null,
        destinationStop: data.destinationStop ? mapNextStop(data.destinationStop as Record<string, unknown>) : null,
        currentLocationName: data.currentLocationName ? String(data.currentLocationName) : null,
        progress: data.progress !== undefined && data.progress !== null ? Number(data.progress) : null,
        shape: Array.isArray(data.shape) ? (data.shape as [number, number][]) : null,
        fare: mapFare(data.fare),
        freshness: (data.freshness ?? undefined) as VehicleDetail['freshness'],
      };
    } catch (error) {
      if (error instanceof Error && 'status' in error && (error as { status?: number }).status === 404) {
        return null;
      }
      throw error;
    }
  }

  async stopArrivals(stopId: string): Promise<StopArrivals> {
    const data = await this.get<Record<string, unknown>>(
      `/api/v1/stops/${encodeURIComponent(stopId)}/arrivals`,
    );
    const stopRaw = (data.stop ?? {}) as Record<string, unknown>;
    return {
      stop: mapStop(stopRaw),
      arrivals: ((data.arrivals ?? []) as Record<string, unknown>[]).map(mapArrival),
      freshness: (data.freshness ?? undefined) as StopArrivals['freshness'],
    };
  }

  async search(term: string): Promise<{ routes: TransitRoute[]; stops: TransitStop[] }> {
    const q = term.trim();
    if (!q) return { routes: [], stops: [] };
    const data = await this.get<{ routes: Record<string, unknown>[]; stops: Record<string, unknown>[] }>(
      `/api/v1/search?q=${encodeURIComponent(q)}&limit=25`,
    );
    return { routes: data.routes.map(mapRoute), stops: data.stops.map(mapStop) };
  }

  async journeySearch(
    fromStopId: string,
    toStopId: string,
  ): Promise<{ fromStop: { id: string; name: string }; toStop: { id: string; name: string }; options: JourneyOption[] }> {
    const data = await this.get<{
      fromStop: { id: string; name: string };
      toStop: { id: string; name: string };
      options: Record<string, unknown>[];
    }>(`/api/v1/journey?from=${encodeURIComponent(fromStopId)}&to=${encodeURIComponent(toStopId)}`);
    return {
      fromStop: data.fromStop,
      toStop: data.toStop,
      options: (data.options ?? []).map((o) => ({
        tripId: String(o.tripId ?? ''),
        routeId: String(o.routeId ?? ''),
        routeShortName: String(o.routeShortName ?? ''),
        routeLongName: String(o.routeLongName ?? ''),
        headsign: String(o.headsign ?? ''),
        serviceNumber: String(o.serviceNumber ?? ''),
        depTime: Number(o.depTime ?? 0),
        arrTime: Number(o.arrTime ?? 0),
        status: (String(o.status ?? 'scheduled') as JourneyOption['status']) ?? 'scheduled',
        serviceDay: o.serviceDay === 'tomorrow' ? 'tomorrow' : 'today',
        etaAtDest: o.etaAtDest != null ? Number(o.etaAtDest) : null,
        delaySeconds: o.delaySeconds != null ? Number(o.delaySeconds) : null,
        vehicle: o.vehicle
          ? {
              id: String((o.vehicle as Record<string, unknown>).id ?? ''),
              label: String((o.vehicle as Record<string, unknown>).label ?? ''),
              bearing: (o.vehicle as Record<string, unknown>).bearing != null ? Number((o.vehicle as Record<string, unknown>).bearing) : null,
              speed: (o.vehicle as Record<string, unknown>).speed != null ? Number((o.vehicle as Record<string, unknown>).speed) : null,
              latitude: Number((o.vehicle as Record<string, unknown>).latitude ?? 0),
              longitude: Number((o.vehicle as Record<string, unknown>).longitude ?? 0),
              state: String((o.vehicle as Record<string, unknown>).state ?? 'live'),
            }
          : null,
        fare: mapFare(o.fare),
      })),
    };
  }

  async feedStatus(): Promise<FeedStatus | null> {
    try {
      return await this.get<FeedStatus>(`/api/v1/feeds/status`);
    } catch {
      return null;
    }
  }
}

let instance: TransitSource | null = null;

export function getTransitSource(): TransitSource {
  if (!instance) {
    instance = new LiveTransitSource();
  }
  return instance;
}
