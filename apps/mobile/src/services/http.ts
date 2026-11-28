import { config } from './config';
import { useSettingsStore } from '../store/settings';

// Render Free tier sleeps after 15 min idle; cold-start takes ~50 s.
// Use a generous probe timeout so the first request wakes the dyno.
const PROBE_TIMEOUT_MS = 55_000;

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

let cachedOrigin: string | null = null;

/** Ordered list of candidate API origins, with any user override first. */
export function candidateBaseUrls(): string[] {
  const override = useSettingsStore.getState().apiBaseUrlOverride;
  return [...new Set([override, config.apiBaseUrl, ...config.apiFallbackUrls].filter((u): u is string => Boolean(u && u.trim())))];
}

/** Origin the last successful request used (null until the first success). */
export function activeBaseUrl(): string | null {
  return cachedOrigin ?? candidateBaseUrls()[0] ?? null;
}

/** Clear cached active host after changing custom server settings. */
export function resetActiveBaseUrl(): void {
  cachedOrigin = null;
}

function absoluteUrl(base: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

async function fetchJsonOnce<T>(url: string, init: RequestInit | undefined, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { Accept: 'application/json', ...init?.headers },
    });
    if (!response.ok) {
      throw new HttpError(response.status, `Request failed with status ${response.status}`);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new NetworkError(error instanceof Error ? error.message : 'Network request failed');
  } finally {
    clearTimeout(timer);
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const origins = candidateBaseUrls();
  if (origins.length === 0) {
    throw new NetworkError('No API base URL configured');
  }

  // Try the remembered healthy host first with the full request timeout.
  const preferred = cachedOrigin && origins.includes(cachedOrigin) ? cachedOrigin : origins[0]!;
  try {
    const res = await fetchJsonOnce<T>(
      absoluteUrl(preferred, path),
      init,
      cachedOrigin ? config.httpTimeoutMs : PROBE_TIMEOUT_MS,
    );
    cachedOrigin = preferred;
    return res;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }

  // Probe remaining hosts with a short timeout so unreachable subnets fail fast.
  const others = origins.filter((o) => o !== preferred);
  for (let i = 0; i < others.length; i += 1) {
    const host = others[i]!;
    try {
      const result = await fetchJsonOnce<T>(absoluteUrl(host, path), init, PROBE_TIMEOUT_MS);
      cachedOrigin = host;
      return result;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (i === others.length - 1) throw error;
    }
  }
  throw new NetworkError('Network request failed');
}

/** Fetch a binary payload (e.g. GTFS-Realtime protobuf) as bytes. */
export async function requestBinary(url: string): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.httpTimeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new HttpError(response.status, `Feed request failed with status ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new NetworkError(error instanceof Error ? error.message : 'Feed request failed');
  } finally {
    clearTimeout(timer);
  }
}
