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

export interface LatestApkRelease {
  version: string;
  downloadUrl: string;
  releaseUrl: string;
  assetName: string | null;
  sizeMb: string | null;
  publishedAt: string | null;
}

const GITHUB_OWNER = "salarkhan2003";
const GITHUB_REPO = "YatriQ";

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
export const apiBaseUrl = (configuredBaseUrl || "http://127.0.0.1:8000").replace(/\/$/, "");

const configuredApkUrl = import.meta.env.VITE_APK_DOWNLOAD_URL?.trim();

export const apkDownloadUrl =
  configuredApkUrl ||
  `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/app-release.apk`;

export const releasesPageUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

const latestReleaseApiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

interface GitHubReleaseAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export async function fetchLatestApkRelease(
  signal?: AbortSignal,
): Promise<LatestApkRelease | null> {
  if (configuredApkUrl) {
    return {
      version: "Latest",
      downloadUrl: configuredApkUrl,
      releaseUrl: releasesPageUrl,
      assetName: "app-release.apk",
      sizeMb: null,
      publishedAt: null,
    };
  }

  const response = await fetch(latestReleaseApiUrl, {
    method: "GET",
    headers: { Accept: "application/vnd.github+json" },
    signal,
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as GitHubReleasePayload;
  const apkAsset = data.assets?.find(
    (asset) =>
      typeof asset.name === "string" &&
      asset.name.toLowerCase().endsWith(".apk") &&
      typeof asset.browser_download_url === "string",
  );

  const sizeMb =
    typeof apkAsset?.size === "number" && apkAsset.size > 0
      ? `${(apkAsset.size / (1024 * 1024)).toFixed(1)} MB`
      : null;

  return {
    version: data.tag_name?.trim() || "Latest",
    downloadUrl: apkAsset?.browser_download_url || apkDownloadUrl,
    releaseUrl: data.html_url?.trim() || releasesPageUrl,
    assetName: apkAsset?.name || null,
    sizeMb,
    publishedAt: data.published_at || null,
  };
}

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
