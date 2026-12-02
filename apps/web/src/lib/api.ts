export type ComponentState = "up" | "down";

export interface ComponentHealth {
  status: ComponentState;
  latency_ms: number | null;
  detail: string | null;
}

export interface ReadinessResponse {
  status: "ready" | "degraded";
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  checks: {
    database: ComponentHealth;
    redis: ComponentHealth;
  };
}

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
export const apiBaseUrl = (configuredBaseUrl || "http://127.0.0.1:8000").replace(/\/$/, "");

export const apkDownloadUrl =
  import.meta.env.VITE_APK_DOWNLOAD_URL?.trim() ||
  "https://github.com/salarkhan2003/YatriQ/releases/latest/download/app-release.apk";

export const releasesPageUrl = "https://github.com/salarkhan2003/YatriQ/releases";

export async function fetchReadiness(signal?: AbortSignal): Promise<ReadinessResponse> {
  const response = await fetch(`${apiBaseUrl}/health/ready`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (response.status !== 200 && response.status !== 503) {
    throw new Error(`Readiness request failed with HTTP ${response.status}.`);
  }

  return (await response.json()) as ReadinessResponse;
}