import { config } from './config';

// Render Free tier sleeps after 15 min idle; cold-start + DB cache warm-up
// can take 60-90s. Remote HTTPS hosts get a generous wake-up timeout, while
// local/LAN hosts fail fast so unreachable dev IPs don't stall the app.
const REMOTE_PROBE_TIMEOUT_MS = 90_000;
const REMOTE_REQUEST_TIMEOUT_MS = Math.max(config.httpTimeoutMs, 45_000);
const LOCAL_PROBE_TIMEOUT_MS = 2_800;

function probeTimeoutFor(origin: string): number {
  return origin.startsWith('https://') ? REMOTE_PROBE_TIMEOUT_MS : LOCAL_PROBE_TIMEOUT_MS;
}

function requestTimeoutFor(origin: string): number {
  return origin.startsWith('https://') ? REMOTE_REQUEST_TIMEOUT_MS : config.httpTimeoutMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableHttpError(error: unknown): boolean {
  return error instanceof HttpError && error.status >= 500;
}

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

/** Ordered list of candidate API origins, with any build-time override first. */
export function candidateBaseUrls(): string[] {
  return [...new Set([config.apiBaseUrl, ...config.apiFallbackUrls].filter((u): u is string => Boolean(u && u.trim())))];
}

/** Origin the last successful request used (null until the first success). */
export function activeBaseUrl(): string | null {
  return cachedOrigin ?? candidateBaseUrls()[0] ?? null;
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

  // Try the remembered healthy host first, retrying once on transient/cold-start errors.
  const preferred = cachedOrigin && origins.includes(cachedOrigin) ? cachedOrigin : origins[0]!;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const timeout =
        attempt === 0 && cachedOrigin
          ? requestTimeoutFor(preferred)
          : probeTimeoutFor(preferred);
      const res = await fetchJsonOnce<T>(absoluteUrl(preferred, path), init, timeout);
      cachedOrigin = preferred;
      return res;
    } catch (error) {
      if (error instanceof HttpError && !isRetryableHttpError(error)) throw error;
      if (attempt === 0 && preferred.startsWith('https://')) {
        await sleep(1500);
        continue;
      }
    }
  }

  // Probe remaining hosts so unreachable subnets fail fast while remote hosts can wake.
  const others = origins.filter((o) => o !== preferred);
  for (let i = 0; i < others.length; i += 1) {
    const host = others[i]!;
    try {
      const result = await fetchJsonOnce<T>(absoluteUrl(host, path), init, probeTimeoutFor(host));
      cachedOrigin = host;
      return result;
    } catch (error) {
      if (error instanceof HttpError && !isRetryableHttpError(error)) throw error;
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
