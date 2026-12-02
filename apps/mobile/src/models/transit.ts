/**
 * Transit domain models shared by every data source.
 *
 * Live data mirrors the Yatriq API (the operator's open live feed).
 */

export interface TransitRoute {
  id: string;
  /** Public service code / corridor number. */
  shortName: string;
  longName: string;
  /** Optional description (service type + frequency) from the upstream feed. */
  desc?: string;
  /** Normalized APSRTC bus category (Pallevelugu, Express, Super Luxury, etc.). */
  serviceType?: string;
  /** Display colour; live source assigns a stable tint per route id. */
  color?: string;
}

export type StopCategory = 'bus_stand' | 'railway' | 'airport' | 'stop';

export interface TransitStop {
  id: string;
  name: string;
  code?: string;
  latitude: number;
  longitude: number;
  /** Walking distance in metres when the API computed it (nearby queries). */
  distanceM?: number;
  /** Classification derived strictly from the real stop name. */
  category?: StopCategory;
}

export type VehicleState = 'live' | 'delayed' | 'stale';

export interface Vehicle {
  id: string;
  routeId: string;
  label: string;
  latitude: number;
  longitude: number;
  bearing: number;
  /** Feed timestamp (seconds since epoch) of the last position report. */
  updatedAt: number;
  state: VehicleState;
  /** Actual GPS record from the feed; never extrapolated. */
  source: 'apsrtc-gps';
  speed?: number;
  tripId?: string;
  headsign?: string;
  serviceNumber?: string;
  /** Normalized APSRTC bus category (Pallevelugu, Express, Super Luxury, etc.). */
  serviceType?: string;
  /** True when the live trip matched the static GTFS timetable. */
  tripMatched?: boolean;
  /** 0..1 progress along the route geometry, when known. */
  progress?: number;
}

export type ArrivalSource = 'scheduled' | 'predicted' | 'estimate';

export interface Arrival {
  tripId: string;
  routeId: string;
  headsign: string;
  serviceNumber?: string;
  /** Normalized APSRTC bus category (Pallevelugu, Express, Super Luxury, etc.). */
  serviceType?: string;
  stopSequence: number;
  /** Scheduled arrival, epoch seconds (GTFS timetable). */
  scheduled: number;
  /** Real-time prediction from GTFS-RT trip updates, epoch seconds. */
  predicted?: number;
  delaySeconds?: number;
  /** Position-derived estimate (NOT an official prediction), epoch seconds. */
  estimate?: number;
  source: ArrivalSource;
  liveVehicleId?: string;
}

export interface NextStop {
  stopId: string;
  name?: string;
  latitude?: number;
  longitude?: number;
  stopSequence: number;
  scheduledTime?: number;
  predictedTime?: number | null;
  delaySeconds?: number | null;
  estimateTime?: number | null;
  source: 'scheduled' | 'predicted' | 'estimate';
  passed?: boolean;
  isOrigin?: boolean;
  isDestination?: boolean;
}

export interface Journey {
  id: string;
  routeId: string;
  originStopId: string;
  destinationStopId: string;
}

export interface StopArrivals {
  stop: TransitStop;
  arrivals: Arrival[];
  /** True when any arrival uses a live estimate or prediction. */
  freshness?: {
    feedTime?: number;
    ageSeconds?: number | null;
    fresh?: boolean;
  };
}

export interface FareQuote {
  amountInr: number;
  minInr: number;
  maxInr: number;
  currency: 'INR';
  serviceType: string;
  distanceKm: number;
  basis: 'stage_slab' | 'per_km_tariff' | 'special_corridor';
  streeShaktiFree: boolean;
  isAc: boolean;
  note: string;
}
