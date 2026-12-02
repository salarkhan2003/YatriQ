import Constants from 'expo-constants';

/**
 * Environment-based configuration. All values come from Expo public env vars
 * (app.json `extra` or shell `EXPO_PUBLIC_*`), never hard-coded secrets.
 */
function extra(): Record<string, unknown> {
  return ((Constants.expoConfig?.extra ?? {}) as Record<string, unknown>) ?? {};
}

function env(name: string): string | undefined {
  const fromExtra = extra()[name];
  if (typeof fromExtra === 'string' && fromExtra.length > 0) return fromExtra;
  // EXPO_PUBLIC_* variables are inlined by Metro; read them defensively.
  const value = process.env[`EXPO_PUBLIC_${name}`];
  return value && value.length > 0 ? value : undefined;
}

function fallbackUrls(): string[] {
  return (env('API_FALLBACK_URLS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  // Shipped default so installs work with zero configuration; EXPO_PUBLIC_API_BASE_URL
  // can still override it at build time for custom deployments.
  apiBaseUrl: env('API_BASE_URL') ?? 'https://yatriq-api.onrender.com',
  /** Extra origins probed when the primary fails (emulator/USB/LAN topologies). */
  apiFallbackUrls: fallbackUrls(),
  httpTimeoutMs: Number(env('HTTP_TIMEOUT_MS') ?? 45000),
  /** Home/bus map polling interval; the API caches upstream politely. */
  pollIntervalMs: Number(env('POLL_INTERVAL_MS') ?? 12000),
  staleAfterSeconds: 300,
} as const;
