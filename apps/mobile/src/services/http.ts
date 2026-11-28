import { config } from './config';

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

/**
 * Candidate API origins, probed in order until one answers; the winner is
 * remembered for subsequent requests. This lets one build work across dev
 * topologies without rebuilding:
 *  - Android emulator: `http://10.0.2.2:8000` maps to the host's loopback
 *  - USB device: `adb reverse tcp:8000 tcp:8000` + `http://127.0.0.1:8000`
 *  - Wi-Fi device: the PC's LAN IP (add via EXPO_PUBLIC_API_FALLBACK_URLS)
 */
const candidates = [...new Set([config.apiBaseUrl, ...config.apiFallbackUrls])];
let activeIndex = 0;

/** Origin the last successful request used (null until the first success). */
export function activeBaseUrl(): string | null {
  return candidates[activeIndex] ?? null;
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
  // HTTP errors (4xx/5xx) are real answers — do not rotate hosts for them.
  try {
    return await fetchJsonOnce<T>(absoluteUrl(candidates[activeIndex]!, path), init, config.httpTimeoutMs);
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  for (let i = 0; i < candidates.length; i += 1) {
    const next = (activeIndex + 1 + i) % candidates.length;
    try {
      const result = await fetchJsonOnce<T>(absoluteUrl(candidates[next]!, path), init, config.httpTimeoutMs);
      activeIndex = next;
      return result;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // last candidate failed: fall through and rethrow below
      if (i === candidates.length - 1) throw error;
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
